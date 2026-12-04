import { decodeHtml, escapeHtml } from "../../server/html.ts";

function appendToHead(html: string, tag: string): string {
  return html.replace(/<\/head\s*>/i, (closing) => `${tag}\n  ${closing}`);
}

function setMeta(html: string, key: string, update: (current?: string) => string | undefined): string {
  const attribute = key.startsWith("og:") ? "property" : "name";
  let found = false;
  const updated = html.replace(/<meta(?=[\s/>])(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi, (tag) => {
    const attributes = [...tag.matchAll(/\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)];
    const valueOf = (match?: RegExpMatchArray) => match?.[2] ?? match?.[3] ?? match?.[4];
    if (!attributes.some((match) => match[1]?.toLowerCase() === attribute && valueOf(match) === key)) return tag;
    found = true;
    const content = attributes.find((match) => match[1]?.toLowerCase() === "content");
    const value = update(valueOf(content));
    if (value === undefined) return tag;

    const replacement = ` content="${escapeHtml(value)}"`;
    if (content?.index === undefined) return tag.replace(/\s*\/?>$/, (closing) => replacement + closing);
    return tag.slice(0, content.index) + replacement + tag.slice(content.index + content[0].length);
  });
  if (found) return updated;
  const value = update();
  return value === undefined ? html : appendToHead(html, `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`);
}

export function genericShell(html: string, url: URL): string {
  return setMeta(html, "og:image", (content) => {
    const image = content && decodeHtml(content).trim();
    if (!image || /^[a-z][a-z\d+.-]*:/i.test(image)) return;
    const base = new URL(url);
    base.protocol = "https:";
    return URL.parse(image, base)?.href;
  });
}

export function shareShell(html: string, url: URL, title: string, ownerName: string): string {
  const titleTag = `<title>${escapeHtml(title)} · Wishlist Unwrap</title>`;
  const existingTitle = /<title\b[^>]*>[\s\S]*?<\/title\s*>/i;
  const shell = existingTitle.test(html) ? html.replace(existingTitle, () => titleTag) : appendToHead(html, titleTag);
  const description = `Claim a gift from ${ownerName}'s wishlist \u2014 secretly. ${ownerName} won't see who's giving what until unwrap day.`;

  return Object.entries({
    description,
    "og:description": description,
    "og:title": title,
    "og:url": url.href,
    "og:image": `https://${url.host}/og-image.png`,
    "twitter:card": "summary_large_image",
  }).reduce((result, [key, value]) => setMeta(result, key, () => value), shell);
}
