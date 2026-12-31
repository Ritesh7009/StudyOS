import crypto from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import type { Router, Request } from "express";

export function recentLogin(seconds: number, now = Date.now()) {
  const age = Math.floor(now / 1000) - seconds;
  return Number.isInteger(seconds) && age >= 0 && age <= 300;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const count = Math.min(limit, items.length);
  await Promise.all(
    Array.from({ length: count }, async () => {
      while (true) {
        const i = cursor++;
        if (i >= items.length) break;
        results[i] = await worker(items[i]);
      }
    }),
  );
  return results;
}

// UID and database come exclusively from trusted server configuration and a verified token.
export function accountRoutes(
  router: Router,
  projectId: string,
  databaseId: string,
) {
  const app = initializeApp({ projectId });
  const auth = getAuth(app);
  const db = getFirestore(app, databaseId);
  const enabled = process.env.ACCOUNT_ERASURE === "erase-all";
  const adminReads = enabled || process.env.ACCOUNT_EXPORT === "enabled";

  // Require operator review of the deployed rules as well as live service and IAM checks.
  // No destructive probes. Coalesce health checks so the public endpoint cannot fan out.
  const emulator = projectId === "demo-currio" && process.env.CURRIO_TEST === "1";
  async function probe() {
    if (!enabled || (!emulator && process.env.ACCOUNT_RULES_REVIEWED !== "3.1.3")) return false;
    const probeId = crypto.randomUUID();
    await Promise.all([
      db.collection("accountCleanup").doc(probeId).get(),
      auth.getUser(probeId).catch(error => {
        if (error.code !== "auth/user-not-found") throw error;
      }),
    ]);
    if (emulator) return true;
    const permissions = [
      "firebaseauth.users.get", "firebaseauth.users.delete", "datastore.databases.get",
      "datastore.entities.get", "datastore.entities.list", "datastore.entities.create",
      "datastore.entities.update", "datastore.entities.delete",
    ];
    const token = await app.options.credential?.getAccessToken();
    if (!token) return false;
    const response = await fetch(
      "https://cloudresourcemanager.googleapis.com/v1/projects/" + projectId + ":testIamPermissions",
      {
        method: "POST", signal: AbortSignal.timeout(3000),
        headers: { Authorization: "Bearer " + token.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ permissions }),
      },
    );
    if (!response.ok) return false;
    const result = await response.json() as { permissions?: string[] };
    return permissions.every(p => result.permissions?.includes(p));
  }

  let check: Promise<boolean> | undefined;
  let expires = 0;
  function ready(force = false) {
    if (!check || force || Date.now() >= expires) {
      expires = Date.now() + 60_000;
      check = new Promise<boolean>(resolve => {
        const timer = setTimeout(() => resolve(false), 5000);
        probe().catch(() => false).then(resolve).finally(() => clearTimeout(timer));
      });
    }
    return check;
  }

  async function identify(req: Request) {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) throw new Error("Sign in required");
    const identity = await auth.verifyIdToken(token, true);
    if (!/^[\w-]{1,128}$/.test(identity.uid))
      throw new Error("Invalid identity");
    return identity;
  }

  // listDocuments includes missing parent documents with surviving subcollections.
  router.get("/account/attempts", async (req, res) => {
    if (!adminReads) return res.json({ available: false });
    const user = await identify(req).catch(() => null);
    if (!user) return res.sendStatus(401);
    try {
      const parents = await db
        .collection("users")
        .doc(user.uid)
        .collection("practice")
        .listDocuments();
      const grouped = await mapWithConcurrency(parents, 5, async (parent) => {
        const snapshot = await parent
          .collection("attempts")
          .where("ownerId", "==", user.uid)
          .get();
        return snapshot.docs.map((doc) => ({
          ...doc.data(),
          id: doc.id,
          practiceId: parent.id,
        }));
      });
      return res.json({ available: true, attempts: grouped.flat() });
    } catch {
      const ref = crypto.randomUUID().slice(0, 8);
      console.error(`[Currio Account Attempts Error ref=${ref}] Failed to query practice attempts.`);
      return res.status(503).json({
        detail: `Could not load historical practice attempts (ref: ${ref}).`,
      });
    }
  });

  router.delete("/account", async (req, res) => {
    if (!enabled)
      return res
        .status(503)
        .json({
          detail: "Account deletion is unavailable. No data was removed.",
        });
    const user = await identify(req).catch(() => null);
    if (!user || !recentLogin(user.auth_time)) {
      return res
        .status(401)
        .json({
          detail:
            "Sign in again before deleting your account. Nothing was deleted by this request.",
        });
    }
    if (!await ready(true)) {
      return res.status(503).json({ detail: "Account deletion unavailable. Retry later or request manual deletion." });
    }
    const job = db.collection("accountCleanup").doc(user.uid);
    const profile = db.collection("users").doc(user.uid);
    const guard = db.collection("accountErased").doc(user.uid);
    const lease = crypto.randomUUID();
    let phase = "lock";
    try {
      // The rules block new writes until completion. Repeating a partial traversal is safe.
      const claimed = await db.runTransaction(async tx => {
        const [prior, erased] = await tx.getAll(job, guard);
        if (erased.exists || prior.get("until") > Date.now()) return false;
        tx.set(job, { phase: "data", lease, until: Date.now() + 300_000 });
        return true;
      });
      if (!claimed) return res.status(409).json({ detail: "Deletion already started. Check again in five minutes." });
      phase = "data";
      // The SDK pages descendants and issues bounded BulkWriter batches, including
      // descendants of missing documents. A rejected traversal never removes Auth.
      const writer = db.bulkWriter({ throttling: { initialOpsPerSecond: 100, maxOpsPerSecond: 400 } });
      try {
        await db.recursiveDelete(profile, writer);
      } finally {
        await writer.close();
      }
      if (
        (await profile.get()).exists ||
        (await profile.listCollections()).length
      ) {
        throw new Error("Account cleanup is incomplete");
      }
      await db.runTransaction(async tx => {
        if ((await tx.get(job)).get("lease") !== lease) throw Error("Lease lost");
        tx.update(job, { phase: "login", until: Date.now() + 300_000 });
      });
      phase = "login";
      await auth.deleteUser(user.uid);
      phase = "finalize";
      // Auth deletion does not invalidate already issued ID tokens in Firestore.
      // Atomically replace the lock with a TTL guard beyond their lifetime.
      await db.batch().set(guard, {
        expiresAt: Timestamp.fromMillis(Date.now() + 2 * 60 * 60 * 1000),
      }).delete(job).commit();
      return res.json({ ok: true });
    } catch {
      const ref = crypto.randomUUID().slice(0, 8);
      console.error(`[Currio Account Deletion Error ref=${ref} phase=${phase}]`);
      if (phase !== "lock" && phase !== "finalize") {
        await db.runTransaction(async tx => {
          if ((await tx.get(job)).get("lease") === lease) tx.update(job, { until: 0 });
        }).catch(() => { /* A crashed worker's lease also expires automatically. */ });
      }
      if (phase === "finalize") return res.json({ ok: true, cleanupPending: true });
      const detail = {
        lock: `Could not start deletion (ref: ${ref}). Check your connection and retry.`,
        data: `Some data may have been deleted (ref: ${ref}). Writes are paused. Reauthenticate and retry to finish cleanup.`,
        login:
          `Workspace removed. Login deletion was not confirmed (ref: ${ref}). If you can still sign in, retry deletion.`,
        finalize:
          `Workspace and login removed. A cleanup marker still needs operator attention (ref: ${ref}).`,
      }[phase];
      return res.status(503).json({ phase, detail, ref });
    }
  });
  return ready;
}
