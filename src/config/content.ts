/** Keep verified website editors in sync with Firestore and Storage rules. */
export const ADMIN_EMAILS = ["mjdk98@gmail.com", "max@estaya.ngo"];

export const TEXT_MAX = 4000;
export const ALT_MAX = 300;
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export const CONTENT_PAGES = [
  { id: "home", path: "/", label: "Home" },
  { id: "about", path: "/about/", label: "About" },
  { id: "how-it-works", path: "/how-it-works/", label: "How It Works" },
  { id: "give-supplies", path: "/give-supplies/", label: "Donate Medical Supplies" },
  { id: "for-nonprofits", path: "/for-nonprofits/", label: "For Nonprofits" },
  { id: "support", path: "/support/", label: "Support Estaya" },
  { id: "contact", path: "/contact/", label: "Contact" },
  { id: "privacy", path: "/privacy/", label: "Privacy" },
  { id: "impact", path: "/impact/", label: "Impact" },
  { id: "site", path: "/", label: "Footer" },
] as const;

export type ContentPageId = (typeof CONTENT_PAGES)[number]["id"] | `extra-${string}`;

const FIELD_ID = /^[a-z0-9-]{1,64}$/;

const IMAGE_URLS = [
  /^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/estaya\.firebasestorage\.app\/o\/page-images%2F[A-Za-z0-9%._-]+\?alt=media&token=[A-Za-z0-9_-]+$/,
  /^http:\/\/127\.0\.0\.1:9199\/v0\/b\/estaya\.firebasestorage\.app\/o\/page-images%2F[A-Za-z0-9%._-]+(?:\?alt=media(?:&token=[A-Za-z0-9_-]+)?)?$/,
  /^http:\/\/localhost:9199\/v0\/b\/estaya\.firebasestorage\.app\/o\/page-images%2F[A-Za-z0-9%._-]+(?:\?alt=media(?:&token=[A-Za-z0-9_-]+)?)?$/,
];

export function isContentPageId(value: string): value is ContentPageId {
  return CONTENT_PAGES.some((page) => page.id === value);
}

export function isFieldId(value: string): boolean {
  return FIELD_ID.test(value);
}

export function cleanText(value: string): string | null {
  const text = value.replace(/\r\n/g, "\n").trim();
  if (text.length > TEXT_MAX) return null;
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)) return null;
  return text;
}

export function isPublishedImageUrl(src: string): boolean {
  return IMAGE_URLS.some((pattern) => pattern.test(src));
}

export function plainText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}
