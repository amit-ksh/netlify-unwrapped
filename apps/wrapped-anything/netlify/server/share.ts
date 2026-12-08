import { escapeHtml } from "../../server/html.ts";

function setMeta(html: string, key: string, value: string): string {
  const attribute = key.startsWith("og:") ? "property" : "name";
  const tag = `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`;
  const existing = new RegExp(`<meta\s[^>]*?(?:property|name)=["']${key.replace(":", "\:")}["'][^>]*>`, "i");
  if (existing.test(html)) return html.replace(existing, () => tag);
  return html.replace(/<\/head\s*>/i, (closing) => `  ${tag}\n  ${closing}`);
}

/** The SPA shell with per-page title and Open Graph tags. Every value is HTML-escaped. */
export function pageShell(html: string, url: URL, title: string, description: string): string {
  const titleTag = `<title>${escapeHtml(title)}</title>`;
  const shell = /<title\b[^>]*>[\s\S]*?<\/title\s*>/i.test(html)
    ? html.replace(/<title\b[^>]*>[\s\S]*?<\/title\s*>/i, () => titleTag)
    : html.replace(/<\/head\s*>/i, (closing) => `  ${titleTag}\n  ${closing}`);
  return Object.entries({
    description,
    "og:title": title,
    "og:description": description,
    "og:url": url.href,
    "og:type": "website",
    "twitter:card": "summary",
  }).reduce((result, [key, value]) => setMeta(result, key, value), shell);
}
