import { readFileSync } from "node:fs";
import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential, signOut } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { getFirestore } from "firebase/firestore";
import { connectStorageEmulator, getDownloadURL, getStorage, ref, uploadBytes } from "firebase/storage";

const email = readFileSync(new URL("../src/config/content.ts", import.meta.url), "utf8").match(/ADMIN_EMAIL = "([^"]+)"/)?.[1];
const firestoreRules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
const storageRules = readFileSync(new URL("../storage.rules", import.meta.url), "utf8");

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (email !== "mjdk98@gmail.com") fail(`Unexpected admin email: ${email}`);
if (!firestoreRules.includes(`request.auth.token.email == "${email}"`)) fail("Firestore rules do not allowlist the owner email.");
if (!storageRules.includes(`request.auth.token.email == "${email}"`)) fail("Storage rules do not allowlist the owner email.");
for (const id of ["home", "about", "how-it-works", "give-supplies", "for-nonprofits", "support", "contact", "privacy", "site"]) {
  if (!firestoreRules.includes(`"${id}"`)) fail(`Firestore rules are missing page ${id}.`);
}

function unsignedJwt(payload) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${encode({ alg: "none", typ: "JWT" })}.${encode(payload)}.`;
}

function emulatorHost(name, fallback) {
  const value = process.env[name];
  if (!value) return fallback;
  return value.startsWith("http") ? value : `http://${value}`;
}

const config = {
  apiKey: "demo-api-key",
  authDomain: "localhost",
  projectId: "estaya",
  appId: "1:1004630519922:web:cd8b78a34994b2eb21d2eb",
  messagingSenderId: "1004630519922",
  storageBucket: "estaya.firebasestorage.app",
};

function client(name) {
  const app = initializeApp(config, name);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const storage = getStorage(app);
  connectAuthEmulator(auth, emulatorHost("FIREBASE_AUTH_EMULATOR_HOST", "http://127.0.0.1:9099"), { disableWarnings: true });
  const firestoreHost = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080").split(":");
  connectFirestoreEmulator(db, firestoreHost[0], Number(firestoreHost[1] || 8080));
  const storageHost = (process.env.FIREBASE_STORAGE_EMULATOR_HOST || "127.0.0.1:9199").replace(/^https?:\/\//, "").split(":");
  connectStorageEmulator(storage, storageHost[0], Number(storageHost[1] || 9199));
  return { auth, db, storage };
}

async function signIn(auth, address, verified = true) {
  const jwt = unsignedJwt({
    iss: "https://accounts.google.com",
    aud: "estaya",
    sub: address,
    email: address,
    email_verified: verified,
  });
  await signInWithCredential(auth, GoogleAuthProvider.credential(jwt));
}

async function expectDeny(promise, label) {
  try {
    await promise;
  } catch (error) {
    if (String(error?.code || "").includes("permission-denied") || String(error?.code || "").includes("storage/unauthorized")) return;
    fail(`${label} failed with ${error?.code || error?.message || error}`);
  }
  fail(`${label} was allowed.`);
}

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const admin = client("admin");
const other = client("other");
const guest = client("guest");

await signIn(admin.auth, email);
await signIn(other.auth, "max@matter.ngo");

const textRef = doc(admin.db, "pages", "home", "fields", "hero-title");
await setDoc(textRef, {
  kind: "text",
  text: "Round trip heading",
  updatedAt: serverTimestamp(),
});
const saved = await getDoc(textRef);
if (saved.data()?.text !== "Round trip heading") fail("Admin write did not round-trip.");
const guestRead = await getDoc(doc(guest.db, "pages", "home", "fields", "hero-title"));
if (guestRead.data()?.text !== "Round trip heading") fail("Public read of published text failed.");

await expectDeny(
  setDoc(doc(other.db, "pages", "home", "fields", "hero-title"), {
    kind: "text",
    text: "Not allowed",
    updatedAt: serverTimestamp(),
  }),
  "Non-owner write",
);
await expectDeny(
  setDoc(doc(admin.db, "pages", "home", "fields", "hero-title"), {
    kind: "text",
    text: "Missing timestamp",
  }),
  "Write without a server timestamp",
);
await expectDeny(
  setDoc(doc(admin.db, "secret", "note"), { text: "no" }),
  "Write outside page content",
);

const stored = ref(admin.storage, "page-images/home/hero-image.png");
await uploadBytes(stored, png, { contentType: "image/png" });
const url = await getDownloadURL(stored);
console.log(`Uploaded image URL: ${url}`);
await setDoc(doc(admin.db, "pages", "home", "fields", "hero-image"), {
  kind: "image",
  src: url,
  alt: "Round trip photo",
  updatedAt: serverTimestamp(),
});
const image = await getDoc(doc(guest.db, "pages", "home", "fields", "hero-image"));
if (image.data()?.src !== url || image.data()?.alt !== "Round trip photo") fail("Image address did not round-trip.");

const productionUrl = "https://firebasestorage.googleapis.com/v0/b/estaya.firebasestorage.app/o/page-images%2Fhome%2Fhero-image.png?alt=media&token=66bbaec3-d1a9-47b3-bf2f-4d4fe7d54736";
await setDoc(doc(admin.db, "pages", "home", "fields", "hero-image"), {
  kind: "image",
  src: productionUrl,
  alt: "Production photo",
  updatedAt: serverTimestamp(),
});
const production = await getDoc(doc(guest.db, "pages", "home", "fields", "hero-image"));
if (production.data()?.src !== productionUrl) fail("Production storage address was rejected.");

await expectDeny(
  setDoc(doc(admin.db, "pages", "home", "fields", "hero-image"), {
    kind: "image",
    src: "https://example.com/pixel.png",
    alt: "Outside storage",
    updatedAt: serverTimestamp(),
  }),
  "Image address outside Storage",
);
await expectDeny(
  uploadBytes(ref(other.storage, "page-images/home/other.png"), png, { contentType: "image/png" }),
  "Non-owner picture upload",
);
await expectDeny(
  uploadBytes(ref(admin.storage, "page-images/home/notes.txt"), new Uint8Array([1, 2, 3]), { contentType: "text/plain" }),
  "Non-image upload",
);

await signOut(admin.auth);
await signOut(other.auth);
console.log("Content admin round-trip passed.");
