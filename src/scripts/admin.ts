import { editor } from "./section-editor";
import type { Section } from "./sections";
import { collection, doc, getDocs, serverTimestamp, writeBatch } from "firebase/firestore";
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { getDownloadURL, ref as storageRef, uploadBytes } from "firebase/storage";
import {
  ADMIN_EMAIL,
  ALT_MAX,
  cleanText,
  CONTENT_PAGES,
  IMAGE_MAX_BYTES,
  isFieldId,
  isPublishedImageUrl,
  plainText,
  TEXT_MAX,
  type ContentPageId,
} from "../config/content";
import { siteAuth, siteStorage } from "./firebase-auth";
import { firebaseConfigured, firestore } from "./firebase-core";

interface Draft {
  id: string;
  kind: "text" | "image";
  label: string;
  fallbackText: string;
  fallbackSrc: string;
  fallbackAlt: string;
  savedText: string | null;
  savedSrc: string | null;
  savedAlt: string | null;
  existed: boolean;
}

const IMAGE_TYPES: Record<string, { ext: string; contentType: string }> = {
  "image/jpeg": { ext: "jpg", contentType: "image/jpeg" },
  "image/jpg": { ext: "jpg", contentType: "image/jpeg" },
  "image/png": { ext: "png", contentType: "image/png" },
  "image/webp": { ext: "webp", contentType: "image/webp" },
  "image/gif": { ext: "gif", contentType: "image/gif" },
  "image/avif": { ext: "avif", contentType: "image/avif" },
};

const gate = document.querySelector<HTMLElement>("#admin-gate");
const app = document.querySelector<HTMLElement>("#admin-app");
const userLine = document.querySelector<HTMLElement>("#admin-user");
const pageNav = document.querySelector<HTMLElement>("#admin-pages");
const viewLink = document.querySelector<HTMLAnchorElement>("#admin-view");
const form = document.querySelector<HTMLFormElement>("#admin-form");
const fieldsRoot = document.querySelector<HTMLElement>("#admin-fields");
const status = document.querySelector<HTMLElement>("#admin-status");
const publish = document.querySelector<HTMLButtonElement>("#admin-publish");

let active: ContentPageId = "home";
let dirty = false;
let loading = false;
let opened = false;
let layoutChanges: (() => Section[] | null) | undefined;
const layoutRoot = document.querySelector<HTMLElement>("#layout-editor")!;

function setStatus(message: string, error = false): void {
  if (!status) return;
  status.textContent = message;
  status.classList.toggle("is-error", error);
}

function errorCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string") return error.code;
  return "";
}

function allowed(user: User): boolean {
  return user.email?.toLowerCase() === ADMIN_EMAIL && user.emailVerified;
}

const extraPages = new Map<ContentPageId,string>();
function extraPage(id:ContentPageId) {
  return {id,label:extraPages.get(id) || id.slice(6),path:"/page/?p="+id.slice(6)};
}
function pageById(id: ContentPageId) {
  if (id.startsWith("extra-")) return extraPage(id);
  return CONTENT_PAGES.find((page) => page.id === id) ?? CONTENT_PAGES[0];
}

function fieldsFromHtml(html: string, pageId: ContentPageId): Draft[] {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const seen = new Set<string>();
  const drafts: Draft[] = [];
  parsed.querySelectorAll(`[data-cms-page="${pageId}"]`).forEach((node) => {
    const id = node.getAttribute("data-cms") ?? "";
    if (!isFieldId(id) || seen.has(id)) return;
    seen.add(id);
    const label = node.getAttribute("data-cms-label") || id;
    if (node.getAttribute("data-cms-kind") === "image" && node instanceof HTMLImageElement) {
      drafts.push({
        id,
        kind: "image",
        label,
        fallbackText: "",
        fallbackSrc: node.getAttribute("src") || "",
        fallbackAlt: (node.getAttribute("alt") || "").trim(),
        savedText: null,
        savedSrc: null,
        savedAlt: null,
        existed: false,
      });
      return;
    }
    drafts.push({
      id,
      kind: "text",
      label,
      fallbackText: plainText(node.textContent || ""),
      fallbackSrc: "",
      fallbackAlt: "",
      savedText: null,
      savedSrc: null,
      savedAlt: null,
      existed: false,
    });
  });
  return drafts;
}

function applySaved(drafts: Draft[], records: { id: string; data: Record<string, unknown> }[]): void {
  const byId = new Map(records.map((record) => [record.id, record.data]));
  for (const draft of drafts) {
    const data = byId.get(draft.id);
    if (!data) continue;
    if (draft.kind === "text" && data.kind === "text" && typeof data.text === "string" && data.text.length <= TEXT_MAX) {
      draft.savedText = data.text;
      draft.existed = true;
    }
    if (
      draft.kind === "image" &&
      data.kind === "image" &&
      typeof data.src === "string" &&
      typeof data.alt === "string" &&
      data.alt.length <= ALT_MAX &&
      (data.src === "" || isPublishedImageUrl(data.src))
    ) {
      draft.savedSrc = data.src;
      draft.savedAlt = data.alt;
      draft.existed = true;
    }
  }
}

function renderFields(drafts: Draft[]): void {
  if (!fieldsRoot) return;
  fieldsRoot.replaceChildren();
  dirty = false;
  for (const draft of drafts) {
    const block = document.createElement("div");
    block.className = "admin-field";
    block.dataset.field = draft.id;
    block.dataset.kind = draft.kind;
    block.dataset.existed = draft.existed ? "true" : "false";
    const inputId = `field-${draft.id}`;
    if (draft.kind === "text") {
      const label = document.createElement("label");
      label.htmlFor = inputId;
      label.textContent = draft.label;
      const area = document.createElement("textarea");
      area.id = inputId;
      area.maxLength = TEXT_MAX;
      area.value = draft.savedText ?? draft.fallbackText;
      area.dataset.fallback = draft.fallbackText;
      area.addEventListener("input", () => {
        dirty = true;
      });
      const restore = document.createElement("button");
      restore.type = "button";
      restore.className = "admin-restore";
      restore.textContent = "Restore the original text";
      restore.addEventListener("click", () => {
        area.value = draft.fallbackText;
        dirty = true;
      });
      block.append(label, area, restore);
    } else {
      const title = document.createElement("p");
      title.className = "admin-label";
      title.textContent = draft.label;
      const preview = document.createElement("img");
      preview.className = "admin-preview";
      preview.alt = "";
      preview.src = draft.savedSrc || draft.fallbackSrc;
      const fileLabel = document.createElement("label");
      const fileId = `${inputId}-file`;
      fileLabel.htmlFor = fileId;
      fileLabel.textContent = "Replacement picture";
      const file = document.createElement("input");
      file.id = fileId;
      file.type = "file";
      file.accept = "image/jpeg,image/png,image/webp,image/gif,image/avif";
      const altLabel = document.createElement("label");
      const altId = `${inputId}-alt`;
      altLabel.htmlFor = altId;
      altLabel.textContent = "Picture description";
      const alt = document.createElement("input");
      alt.id = altId;
      alt.type = "text";
      alt.maxLength = ALT_MAX;
      alt.value = draft.savedAlt ?? draft.fallbackAlt;
      alt.dataset.fallback = draft.fallbackAlt;
      alt.dataset.saved = draft.savedAlt ?? "";
      block.dataset.savedSrc = draft.savedSrc ?? "";
      block.dataset.fallbackSrc = draft.fallbackSrc;
      block.dataset.restore = "false";
      file.addEventListener("change", () => {
        block.dataset.restore = "false";
        dirty = true;
        const chosen = file.files?.[0];
        if (!chosen) return;
        const next = URL.createObjectURL(chosen);
        if (preview.src.startsWith("blob:")) URL.revokeObjectURL(preview.src);
        preview.src = next;
      });
      alt.addEventListener("input", () => {
        dirty = true;
      });
      const restore = document.createElement("button");
      restore.type = "button";
      restore.className = "admin-restore";
      restore.textContent = "Use the original picture";
      restore.addEventListener("click", () => {
        block.dataset.restore = "true";
        file.value = "";
        if (preview.src.startsWith("blob:")) URL.revokeObjectURL(preview.src);
        preview.src = draft.fallbackSrc;
        alt.value = draft.fallbackAlt;
        dirty = true;
      });
      block.append(title, preview, fileLabel, file, altLabel, alt, restore);
    }
    fieldsRoot.append(block);
  }
}

async function loadPage(pageId: ContentPageId): Promise<void> {
  if (!fieldsRoot || !viewLink || !publish) return;
  if (loading || form?.hasAttribute("aria-busy")) return;
  if (dirty && !window.confirm("Leave this page without publishing?")) return;
  layoutChanges = undefined;
  layoutRoot.replaceChildren();
  active = pageId;
  loading = true;
  publish.disabled = true;
  pageNav?.querySelectorAll("button").forEach((button) => {
    const selected = button.dataset.page === pageId;
    button.setAttribute("aria-current", selected ? "page" : "false");
  });
  const page = pageById(pageId);
  viewLink.href = page.path;
  viewLink.textContent = pageId === "site" ? "View the footer on the home page" : "View this page";
  setStatus("Loading the page.");
  try {
    const response = await fetch(page.path, { cache: "no-store" });
    if (!response.ok) throw new Error("load");
    const source = await response.text();
    const html = pageId.startsWith("extra-") ? source.replaceAll('data-cms-page="extra"', 'data-cms-page="'+pageId+'"') : source;
    const drafts = fieldsFromHtml(html, pageId);
    const db = firestore();
    if (!db) throw new Error("config");
    const snap = await getDocs(collection(db, "pages", pageId, "fields"));
    applySaved(
      drafts,
      snap.docs.map((item) => ({ id: item.id, data: item.data() })),
    );
    renderFields(drafts);
    if (pageId !== "site") {
      const saved = snap.docs.find(item => item.id === "section-layout")?.data().sections;
      layoutChanges = editor(layoutRoot,html,Array.isArray(saved)?saved:[],()=>{dirty=true;});
    }
    setStatus(drafts.length ? "" : "This page has no editable text or pictures.");
  } catch (error) {
    const code = errorCode(error);
    fieldsRoot.replaceChildren();
    dirty = false;
    if (code === "permission-denied") setStatus("Saved text could not be read.", true);
    else if (!firebaseConfigured()) setStatus("Editing is not configured in this build.", true);
    else setStatus("Saved text could not be loaded. The live page still shows its original copy.", true);
  } finally {
    loading = false;
    publish.disabled = false;
  }
}

async function uploadImage(pageId: ContentPageId, fieldId: string, file: File): Promise<string> {
  const chosen = IMAGE_TYPES[file.type];
  if (!chosen) throw new Error("Use a JPEG, PNG, WebP, GIF, or AVIF picture.");
  if (file.size <= 0 || file.size > IMAGE_MAX_BYTES) throw new Error("Use a picture smaller than 5 MB.");
  const storage = siteStorage();
  if (!storage) throw new Error("Picture upload is not configured.");
  const stored = storageRef(storage, `page-images/${pageId}/${fieldId}.${chosen.ext}`);
  await uploadBytes(stored, file, { contentType: chosen.contentType });
  const url = await getDownloadURL(stored);
  if (!isPublishedImageUrl(url)) throw new Error("The uploaded picture address was not accepted.");
  return url;
}

async function publishPage(event: Event): Promise<void> {
  event.preventDefault();
  if (form?.hasAttribute("aria-busy") || loading || !fieldsRoot || !publish) return;
  const db = firestore();
  if (!db) {
    setStatus("Editing is not configured in this build.", true);
    return;
  }
  const blocks = [...fieldsRoot.querySelectorAll<HTMLElement>(".admin-field")];
  const writes: { id: string; kind: "set" | "delete"; body?: Record<string, unknown> }[] = [];
  const uploads: { id: string; file: File }[] = [];

  try {
    for (const block of blocks) {
      const id = block.dataset.field ?? "";
      if (!isFieldId(id)) continue;
      const existed = block.dataset.existed === "true";
      if (block.dataset.kind === "text") {
        const area = block.querySelector("textarea");
        if (!area) continue;
        const value = cleanText(area.value);
        if (value === null) throw new Error(`${block.querySelector("label")?.textContent || "A field"} is too long.`);
        const fallback = area.dataset.fallback ?? "";
        if (value === fallback) {
          if (existed) writes.push({ id, kind: "delete" });
        } else {
          writes.push({ id, kind: "set", body: { kind: "text", text: value } });
        }
        continue;
      }

      const file = block.querySelector<HTMLInputElement>('input[type="file"]')?.files?.[0];
      const altInput = block.querySelector<HTMLInputElement>('input[type="text"]');
      if (!altInput) continue;
      const alt = cleanText(altInput.value);
      if (alt === null || alt.length > ALT_MAX) throw new Error("Picture descriptions must be 300 characters or fewer.");
      const savedAlt = altInput.dataset.saved ?? "";
      const savedSrc = block.dataset.savedSrc ?? "";
      const fallbackAlt = altInput.dataset.fallback ?? "";
      if (block.dataset.restore === "true" && !file) {
        if (existed) writes.push({ id, kind: "delete" });
        continue;
      }
      if (file) {
        uploads.push({ id, file });
        writes.push({ id, kind: "set", body: { kind: "image", src: "", alt } });
        continue;
      }
      if (!existed && alt === fallbackAlt) continue;
      if (existed && alt === savedAlt) continue;
      const src = existed ? savedSrc : "";
      if (!existed && !src && alt === fallbackAlt) continue;
      writes.push({ id, kind: "set", body: { kind: "image", src, alt } });
    }

    const sections = layoutChanges?.();
    if (sections) writes.push({id:"section-layout",kind:"set",body:{kind:"layout",sections}});
    if (!writes.length) {
      setStatus("Nothing new to publish.");
      dirty = false;
      return;
    }

    publish.disabled = true;
    form?.setAttribute("aria-busy", "true");
    setStatus("Publishing.");
    for (const upload of uploads) {
      const url = await uploadImage(active, upload.id, upload.file);
      const write = writes.find((item) => item.id === upload.id && item.kind === "set");
      if (write?.body) write.body.src = url;
    }

    const batch = writeBatch(db);
    const extraTitle = fieldsRoot.querySelector<HTMLTextAreaElement>("#field-page-title")?.value.trim();
    if (active.startsWith("extra-")) {
      if (!extraTitle || extraTitle.length > 100) throw Error("Enter a page title of up to 100 characters.");
      batch.set(doc(db,"pages","site","fields",active),{kind:"text",text:extraTitle,updatedAt:serverTimestamp()});
    }
    for (const write of writes) {
      const ref = doc(db, "pages", active, "fields", write.id);
      if (write.kind === "delete") batch.delete(ref);
      else batch.set(ref, { ...write.body, updatedAt: serverTimestamp() });
    }
    await batch.commit();
    if (active.startsWith("extra-") && extraTitle) {
      extraPages.set(active,extraTitle);
      renderPages();
    }
    form?.removeAttribute("aria-busy");
    dirty = false;
    setStatus("Published. Reload the live page to see it.");
    await loadPage(active);
    setStatus("Published. Reload the live page to see it.");
  } catch (error) {
    const code = errorCode(error);
    if (error instanceof Error && error.message && !code) setStatus(error.message, true);
    else if (code === "permission-denied") setStatus("This account cannot publish.", true);
    else if (code === "unavailable" || code === "not-found" || code === "failed-precondition") {
      setStatus("The site database is not available yet.", true);
    } else setStatus("Could not publish. Try again.", true);
  } finally {
    publish.disabled = false;
    form?.removeAttribute("aria-busy");
  }
}

function renderPages(): void {
  if (!pageNav) return;
  pageNav.replaceChildren();
  for (const page of [...CONTENT_PAGES,...Array.from(extraPages.keys(),extraPage)]) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.page = page.id;
    button.textContent = page.label;
    button.setAttribute("aria-current", page.id === active ? "page" : "false");
    button.addEventListener("click", () => {
      if (page.id !== active) void loadPage(page.id);
    });
    pageNav.append(button);
  }
  const create = document.createElement("button");
  create.type = "button";
  create.textContent = "+ New page";
  create.onclick = () => {
    const slug = prompt("Choose a short page address such as volunteer or news. Publishing will add it to the footer.")?.trim().toLowerCase();
    if (!slug) return;
    if (!/^[a-z0-9-]{1,48}$/.test(slug)) return alert("Use up to 48 letters, numbers or hyphens.");
    const id: ContentPageId = `extra-${slug}`;
    if (extraPages.has(id)) return alert("That page already exists. Select it to edit.");
    void loadPage(id);
  };
  pageNav.append(create);
}

function signOutButton(): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "admin-restore";
  button.textContent = "Sign out";
  button.addEventListener("click", () => {
    if (dirty && !window.confirm("Sign out without publishing?")) return;
    const auth = siteAuth();
    if (auth) void signOut(auth);
  });
  return button;
}

function showSignedOut(): void {
  if (!gate || !app) return;
  app.hidden = true;
  dirty = false;
  opened = false;
  gate.replaceChildren();
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-teal";
  button.textContent = "Sign in with Google";
  button.addEventListener("click", () => {
    void signIn();
  });
  gate.append(button);
  setStatus("");
}

async function signIn(): Promise<void> {
  const auth = siteAuth();
  if (!auth) {
    setStatus("Editing is not configured in this build.", true);
    return;
  }
  try {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await signInWithPopup(auth, provider);
  } catch (error) {
    const code = errorCode(error);
    if (code === "auth/popup-blocked" || code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      setStatus("The Google sign-in window did not finish. Allow pop-ups and try again.", true);
    } else if (code === "auth/unauthorized-domain" || code === "auth/operation-not-allowed" || code === "auth/configuration-not-found") {
      setStatus("Google sign-in is not turned on for this site yet.", true);
    } else setStatus("Google sign-in did not complete.", true);
  }
}

function showSignedIn(user: User): void {
  if (!gate || !app || !userLine) return;
  if (!allowed(user)) {
    app.hidden = true;
    gate.replaceChildren();
    const message = document.createElement("p");
    message.textContent = `This Google account cannot edit the site. Sign in as ${ADMIN_EMAIL}.`;
    gate.append(message, signOutButton());
    setStatus("");
    return;
  }
  gate.replaceChildren();
  app.hidden = false;
  userLine.replaceChildren();
  const name = document.createElement("span");
  name.textContent = user.email ?? ADMIN_EMAIL;
  userLine.append(name, signOutButton());
  if (opened) return;
  opened = true;
  renderPages();
  const db = firestore();
  if (db) void getDocs(collection(db,"pages","site","fields")).then(snapshot=>{
    for (const item of snapshot.docs) {
      if (/^extra-[a-z0-9-]{1,48}$/.test(item.id)) extraPages.set(item.id as ContentPageId,item.data().text);
    }
    renderPages();
  }).catch(()=>setStatus("Could not list custom pages.",true));
  void loadPage(active);
}

function start(): void {
  if (!firebaseConfigured() || !gate) {
    if (gate) gate.textContent = "Editing is not configured in this build.";
    return;
  }
  const auth = siteAuth();
  const db = firestore();
  if (!auth || !db) {
    gate.textContent = "Editing is not configured in this build.";
    return;
  }
  form?.addEventListener("submit", (event) => {
    void publishPage(event);
  });
  window.addEventListener("beforeunload", (event) => {
    if (!dirty) return;
    event.preventDefault();
  });
  onAuthStateChanged(auth, (user) => {
    if (!user) showSignedOut();
    else showSignedIn(user);
  });
}

start();
