import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, connectAuthEmulator } from "firebase/auth";

import productionConfig from "../../firebase-applet-config.json";

export const emulator = import.meta.env?.MODE === "emulator" ||
  (typeof window === "undefined" && (globalThis as { process?: { env: Record<string, string> } }).process?.env.CURRIO_TEST === "1");
if (emulator && typeof window !== "undefined" && location.hostname !== "127.0.0.1") {
  throw new Error("Test builds must run on loopback.");
}
const firebaseConfig = emulator ? {
  projectId: "demo-currio", apiKey: "demo-only", authDomain: "localhost", firestoreDatabaseId: "(default)",
} : productionConfig;
export const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
if (emulator) {
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
}
export const googleProvider = new GoogleAuthProvider();

export const firebaseMeta = {
  projectId: firebaseConfig.projectId,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
};

export const OperationType = {
  CREATE: "create",
  UPDATE: "update",
  DELETE: "delete",
  LIST: "list",
  GET: "get",
  WRITE: "write",
} as const;

export type OperationTypeValue =
  (typeof OperationType)[keyof typeof OperationType];

export function handleFirestoreError(error: unknown, _operation: OperationTypeValue, _path: string | null): never {
  const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
  throw Object.assign(new Error(parseFriendlyError(error)), { code });
}

export function parseFriendlyError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  const lower = raw.toLowerCase();
  if (lower.includes("missing or insufficient permissions")) {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      return "Please verify your email address before saving changes.";
    }
    return "Permission denied by Firestore security rules.";
  }
  if (
    lower.includes("client is offline") ||
    lower.includes("could not reach cloud firestore") ||
    lower.includes("unavailable")
  ) {
    return "Unable to reach Cloud Firestore. Check your connection or disable blockers/firewalls affecting firestore.googleapis.com, then refresh.";
  }
  return raw;
}
