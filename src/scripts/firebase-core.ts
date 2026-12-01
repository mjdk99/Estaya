import { initializeApp, type FirebaseApp } from "firebase/app";
import { connectFirestoreEmulator, getFirestore, type Firestore } from "firebase/firestore";

let app: FirebaseApp | null = null;
let database: Firestore | null = null;
let emulatorsConnected = false;

export function firebaseConfigured(): boolean {
  const env = import.meta.env;
  return Boolean(
    env.PUBLIC_FIREBASE_API_KEY &&
      env.PUBLIC_FIREBASE_AUTH_DOMAIN &&
      env.PUBLIC_FIREBASE_PROJECT_ID &&
      env.PUBLIC_FIREBASE_APP_ID &&
      env.PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  );
}

export function firebaseApp(): FirebaseApp | null {
  if (app) return app;
  if (!firebaseConfigured()) return null;
  const env = import.meta.env;
  app = initializeApp({
    apiKey: env.PUBLIC_FIREBASE_API_KEY,
    authDomain: env.PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: env.PUBLIC_FIREBASE_PROJECT_ID,
    appId: env.PUBLIC_FIREBASE_APP_ID,
    messagingSenderId: env.PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    storageBucket: env.PUBLIC_FIREBASE_STORAGE_BUCKET || undefined,
  });
  return app;
}

export function firestore(): Firestore | null {
  const firebase = firebaseApp();
  if (!firebase) return null;
  if (!database) database = getFirestore(firebase);
  if (!emulatorsConnected && import.meta.env.PUBLIC_USE_FIREBASE_EMULATOR === "true") {
    connectFirestoreEmulator(database, "127.0.0.1", 8080);
    emulatorsConnected = true;
  }
  return database;
}
