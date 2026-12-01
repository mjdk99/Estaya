import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import { connectStorageEmulator, getStorage, type FirebaseStorage } from "firebase/storage";
import { firebaseApp } from "./firebase-core";

let auth: Auth | null = null;
let bucket: FirebaseStorage | null = null;
let authEmulator = false;
let storageEmulator = false;

export function siteAuth(): Auth | null {
  const app = firebaseApp();
  if (!app) return null;
  if (!auth) auth = getAuth(app);
  if (!authEmulator && import.meta.env.PUBLIC_USE_FIREBASE_EMULATOR === "true") {
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    authEmulator = true;
  }
  return auth;
}

export function siteStorage(): FirebaseStorage | null {
  const app = firebaseApp();
  if (!app || !import.meta.env.PUBLIC_FIREBASE_STORAGE_BUCKET) return null;
  if (!bucket) bucket = getStorage(app);
  if (!storageEmulator && import.meta.env.PUBLIC_USE_FIREBASE_EMULATOR === "true") {
    connectStorageEmulator(bucket, "127.0.0.1", 9199);
    storageEmulator = true;
  }
  return bucket;
}
