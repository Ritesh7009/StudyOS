import {
  connectFirestoreEmulator,
  initializeFirestore,
} from "firebase/firestore";
import { app, emulator, firebaseMeta } from "./firebase";

export const db = initializeFirestore(
  app,
  typeof window !== "undefined" ? { experimentalForceLongPolling: true } : {},
  firebaseMeta.firestoreDatabaseId,
);
if (emulator) connectFirestoreEmulator(db, "127.0.0.1", 8089);
