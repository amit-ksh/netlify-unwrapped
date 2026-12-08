import { escapeHtml } from "../../server/html.ts";

// One meta tag, attributes in any order, quoted values may contain ">".
const META_TAG = /<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const KEY_ATTRIBUTE = /\b(?:property|name)[ \t\r\n]*=[ \t\r\n]*(?:"([^"]*)"|'([^']*)')/i;

function metaKey(tag: string): string | undefined {
  const m = KEY_ATTRIBUTE.exec(tag);
  return (m?.[1] ?? m?.[2])?.toLowerCase();
}

/** Sets one meta tag: the first existing tag for `key` is replaced and any duplicates are removed. */
export function setMeta(html: string, key: string, value: string | undefined): string {
  const attribute = key.startsWith("og:") ? "property" : "name";
  const tag = value === undefined ? undefined : `<meta ${attribute}="${key}" content="${escapeHtml(value)}" />`;
  const wanted = key.toLowerCase();
  let placed = false;
  const result = html.replace(META_TAG, (existing) => {
    if (metaKey(existing) !== wanted) return existing;
    if (placed) return "";
    placed = true;
    return tag ?? existing; // no value given: keep the first tag as it is, still dropping duplicates
  });
  if (tag === undefined) return result;
  return placed ? result : result.replace(/<\/head[ \t\r\n]*>/i, (closing) => `    ${tag}\n  ${closing}`);
}

export interface PageMeta {
  /** Page title; the browser tab gets "<title> · Wrapped Anything" unless it already says so. */
  title?: string;
  description?: string;
  /** Absolute URL of the 1200x630 share image. */
  image?: string;
  imageAlt?: string;
}

/**
 * The SPA shell with per-page title and Open Graph / Twitter tags. Every value is HTML-escaped.
 * Tags that are not given keep index.html's defaults; the ones given replace them (never duplicate).
 */
export function pageShell(html: string, url: URL, meta: PageMeta = {}): string {
  let shell = html;
  if (meta.title !== undefined) {
    const full = meta.title === "Wrapped Anything" ? meta.title : `${meta.title} · Wrapped Anything`;
    const titleTag = `<title>${escapeHtml(full)}</title>`;
    const existing = /<title\b[^>]*>[\s\S]*?<\/title[ \t\r\n]*>/i;
    shell = existing.test(shell) ? shell.replace(existing, () => titleTag) : shell.replace(/<\/head[ \t\r\n]*>/i, (closing) => `  ${titleTag}\n  ${closing}`);
  }
  const canonical = `${url.origin}${url.pathname}`;
  const tags: [string, string | undefined][] = [
    ["description", meta.description],
    ["og:title", meta.title],
    ["og:description", meta.description],
    ["og:url", canonical],
    ["og:type", "website"],
    ["og:site_name", "Wrapped Anything"],
    ["og:image", meta.image],
    ["og:image:width", meta.image ? "1200" : undefined],
    ["og:image:height", meta.image ? "630" : undefined],
    ["og:image:alt", meta.imageAlt],
    ["twitter:card", "summary_large_image"],
    ["twitter:title", meta.title],
    ["twitter:description", meta.description],
    ["twitter:image", meta.image],
    ["twitter:image:alt", meta.imageAlt],
    ["theme-color", "#f8f6f1"],
  ];
  return tags.reduce((result, [key, value]) => setMeta(result, key, value), shell);
}
