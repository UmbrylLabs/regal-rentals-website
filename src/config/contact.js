/**
 * Single central social media and local-contact configuration for Regal Rentals.
 *
 * Future-proof usage:
 * - Paste a platform's full https:// URL into `socials.<platform>.url` below to
 *   display it automatically in the site-wide Footer (/ and /planner) and the
 *   homepage Quote section.
 * - Leave `url: ""` to keep that platform hidden everywhere.
 * - Leave `phoneRaw: ""` or `email: ""` to hide those contact lines automatically.
 */

export const PLATFORM_KEYS = [
  "instagram",
  "facebook",
  "tiktok",
  "google",
  "nextdoor",
  "youtube"
];

export const CONTACT_CONFIG = {
  serviceArea: "Serving Cameron Park, El Dorado Hills & Folsom, CA",
  email: "bookings@regal.rentals",
  phoneDisplay: "(916) 287-0848",
  phoneRaw: "+19162870848",
  socials: {
    instagram: { label: "Instagram", url: "https://www.instagram.com/rentregal" },
    facebook: { label: "Facebook", url: "https://www.facebook.com/rentregal" },
    tiktok: { label: "TikTok", url: "https://www.tiktok.com/@rentregal" },
    google: { label: "Google Reviews", url: "" },
    nextdoor: { label: "Nextdoor", url: "" },
    youtube: { label: "YouTube", url: "" }
  }
};

/**
 * Crisp 24x24 inline SVG icons for all six event-rental platforms.
 * All paths use `currentColor` so they inherit theme colors cleanly on both
 * light-surface pills and dark-footer icon buttons.
 */
export const SOCIAL_ICONS = {
  instagram:
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true" focusable="false">' +
    '<rect x="3.25" y="3.25" width="17.5" height="17.5" rx="5" stroke="currentColor" stroke-width="1.9"/>' +
    '<circle cx="12" cy="12" r="4.1" stroke="currentColor" stroke-width="1.9"/>' +
    '<circle cx="17.35" cy="6.65" r="1.15" fill="currentColor"/>' +
    "</svg>",

  facebook:
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false">' +
    '<path d="M13.65 20.5v-7.45h2.5l.38-2.9h-2.88V8.3c0-.84.24-1.41 1.44-1.41h1.54V4.3a20.6 20.6 0 0 0-2.24-.12c-2.22 0-3.74 1.35-3.74 3.84v2.13H8.15v2.9h2.5v7.45h3Z"/>' +
    "</svg>",

  tiktok:
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false">' +
    '<path d="M16.6 5.82A4.28 4.28 0 0 1 15.04 3h-2.8v11.42a2.55 2.55 0 1 1-1.82-2.44V9.12a5.36 5.36 0 1 0 4.62 5.3V8.76a7.08 7.08 0 0 0 4.11 1.32V7.33a4.3 4.3 0 0 1-2.55-1.51Z"/>' +
    "</svg>",

  google:
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false">' +
    '<path d="M20.4 12.2c0-.63-.06-1.24-.16-1.83H12v3.46h4.72a4.04 4.04 0 0 1-1.75 2.65v2.2h2.83c1.66-1.52 2.6-3.77 2.6-6.48ZM12 20.75c2.36 0 4.35-.78 5.8-2.12l-2.83-2.2c-.79.53-1.8.85-2.97.85-2.28 0-4.22-1.54-4.91-3.61H4.17v2.27A8.75 8.75 0 0 0 12 20.75ZM7.09 13.67a5.26 5.26 0 0 1 0-3.34V8.06H4.17a8.76 8.76 0 0 0 0 7.88l2.92-2.27ZM12 6.72c1.29 0 2.44.44 3.35 1.31l2.51-2.51A8.42 8.42 0 0 0 12 3.25a8.75 8.75 0 0 0-7.83 4.81l2.92 2.27c.69-2.07 2.63-3.61 4.91-3.61Z"/>' +
    "</svg>",

  nextdoor:
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false">' +
    '<path d="M12 4.1 3.3 11.15l1.45 1.78L6.5 11.5V19a1 1 0 0 0 1 1h3.2v-5.1a1.3 1.3 0 0 1 2.6 0V20h3.2a1 1 0 0 0 1-1v-7.5l1.75 1.43 1.45-1.78-3.2-2.6V5.5h-2.3v1.22L12 4.1Z"/>' +
    "</svg>",

  youtube:
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false">' +
    '<path d="M21.18 7.52a2.65 2.65 0 0 0-1.86-1.88C17.68 5.2 12 5.2 12 5.2s-5.68 0-7.32.44a2.65 2.65 0 0 0-1.86 1.88C2.4 9.17 2.4 12 2.4 12s0 2.83.42 4.48c.24.9.95 1.62 1.86 1.88 1.64.44 7.32.44 7.32.44s5.68 0 7.32-.44a2.65 2.65 0 0 0 1.86-1.88c.42-1.65.42-4.48.42-4.48s0-2.83-.42-4.48ZM10.1 14.9V9.1l5.02 2.9-5.02 2.9Z"/>' +
    "</svg>"
};

function sanitizeExternalUrl(rawUrl) {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    // Ignore malformed URLs safely
  }
  return "";
}

/**
 * Returns only platforms from `config.socials` that have a valid non-empty URL,
 * paired with their pre-built inline SVG icon.
 */
export function getActiveSocials(config = CONTACT_CONFIG) {
  const socials = config?.socials || {};
  const active = [];
  for (const key of PLATFORM_KEYS) {
    const entry = socials[key];
    if (!entry) continue;
    const url = sanitizeExternalUrl(entry.url);
    if (!url) continue;
    const label = String(entry.label || key).trim();
    const svg = SOCIAL_ICONS[key] || "";
    if (!label || !svg) continue;
    active.push({ key, label, url, svg });
  }
  return active;
}

/**
 * Returns normalized `{ raw, display }` phone details when `phoneRaw` is non-blank,
 * or `null` when `phoneRaw` is blank so callers skip rendering phone lines cleanly.
 */
export function getCleanPhone(config = CONTACT_CONFIG) {
  const rawTrimmed = String(config?.phoneRaw ?? "").trim();
  if (!rawTrimmed) return null;
  const raw = rawTrimmed.replace(/[^+0-9]/g, "");
  if (!raw) return null;
  const display = String(config?.phoneDisplay ?? "").trim() || raw;
  return { raw, display };
}

/**
 * Returns a trimmed valid email string when configured, or `""` if blank.
 */
export function getCleanEmail(config = CONTACT_CONFIG) {
  const trimmed = String(config?.email ?? "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : "";
}

export default CONTACT_CONFIG;
