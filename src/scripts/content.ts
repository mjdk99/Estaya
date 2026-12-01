import { collection, getDocs } from "firebase/firestore";
import { ALT_MAX, isFieldId, isPublishedImageUrl, TEXT_MAX } from "../config/content";
import { firestore } from "./firebase-core";

function apply(pageId: string, id: string, data: Record<string, unknown>): void {
  if (!isFieldId(pageId) || !isFieldId(id)) return;
  const nodes = document.querySelectorAll(`[data-cms-page="${pageId}"][data-cms="${id}"]`);
  nodes.forEach((node) => {
    if (node.getAttribute("data-cms-kind") === "image") {
      if (!(node instanceof HTMLImageElement)) return;
      if (data.kind !== "image" || typeof data.src !== "string" || typeof data.alt !== "string") return;
      if (data.alt.length > ALT_MAX) return;
      if (data.src && !isPublishedImageUrl(data.src)) return;
      if (data.src) {
        node.closest("picture")?.querySelectorAll("source").forEach((source) => source.remove());
        node.removeAttribute("srcset");
        node.src = data.src;
        if (node.classList.contains("hero-media")) {
          document.querySelector('link[rel="preload"][as="image"]')?.remove();
        }
      }
      node.alt = data.alt;
      return;
    }
    if (data.kind !== "text" || typeof data.text !== "string" || data.text.length > TEXT_MAX) return;
    node.textContent = data.text;
  });
}

async function load(pageId: string): Promise<void> {
  const db = firestore();
  if (!db) return;
  try {
    const snap = await getDocs(collection(db, "pages", pageId, "fields"));
    snap.forEach((item) => apply(pageId, item.id, item.data()));
  } catch {
    // Firestore is optional. The HTML already has the current copy.
  }
}

const page = document.body.dataset.page;
if (page && isFieldId(page)) {
  const jobs = [load(page)];
  if (page !== "site" && document.querySelector('[data-cms-page="site"]')) jobs.push(load("site"));
  void Promise.all(jobs);
}
