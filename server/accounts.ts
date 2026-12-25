import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import type { Router, Request } from "express";

export function recentLogin(seconds: number, now = Date.now()) {
  const age = Math.floor(now / 1000) - seconds;
  return Number.isInteger(seconds) && age >= 0 && age <= 300;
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
    const parents = await db
      .collection("users")
      .doc(user.uid)
      .collection("practice")
      .listDocuments();
    const attempts = [];
    for (const parent of parents) {
      const snapshot = await parent
        .collection("attempts")
        .where("ownerId", "==", user.uid)
        .get();
      for (const doc of snapshot.docs)
        attempts.push({ ...doc.data(), id: doc.id, practiceId: parent.id });
    }
    return res.json({ available: true, attempts });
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
    const job = db.collection("accountCleanup").doc(user.uid);
    const profile = db.collection("users").doc(user.uid);
    let phase = "lock";
    try {
      // The rules block new writes until completion. Repeating a partial traversal is safe.
      await job.set({ phase: "data" });
      phase = "data";
      await db.recursiveDelete(profile);
      if (
        (await profile.get()).exists ||
        (await profile.listCollections()).length
      ) {
        throw new Error("Account cleanup is incomplete");
      }
      await job.set({ phase: "login" });
      phase = "login";
      await auth.deleteUser(user.uid);
      phase = "finalize";
      await job.delete();
      return res.json({ ok: true });
    } catch {
      const detail = {
        lock: "Could not start deletion. Check your connection and retry.",
        data: "Some data may have been deleted. Writes are paused. Reauthenticate and retry to finish cleanup.",
        login:
          "Workspace removed. Login deletion was not confirmed. If you can still sign in, retry deletion.",
        finalize:
          "Workspace and login removed. A cleanup marker still needs operator attention.",
      }[phase];
      return res.status(503).json({ phase, detail });
    }
  });
}
