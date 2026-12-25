import assert from "node:assert/strict";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

export const projectId = "demo-currio";
assert.equal(process.env.CURRIO_TEST, "1");
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, "127.0.0.1:9099");
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, "127.0.0.1:8089");
const admin = getApps()[0] ?? initializeApp({ projectId });
export const users = getAuth(admin);
export const store = getFirestore(admin);
export async function account(verified = true) {
  const email = crypto.randomUUID() + "@example.test";
  const password = crypto.randomUUID();
  const { uid } = await users.createUser({
    email,
    password,
    emailVerified: verified,
  });
  return { uid, email, password };
}
