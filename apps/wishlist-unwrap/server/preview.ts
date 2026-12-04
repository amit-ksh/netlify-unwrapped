import { lookup } from "node:dns/promises";
import { addAbortListener } from "node:events";
import { request as httpRequest } from "node:http";
import type { IncomingMessage } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import type { PreviewResponse } from "../shared/api.ts";

const maxBytes = 1_000_000;
const globalIPv6 = ipaddr.IPv6.parse("2000::");

export function webUrl(value: string): URL | null {
  if (!/^https?:\/\//i.test(value) || /[\u0000-\u001f\u007f]/u.test(value)) return null;
  const url = URL.parse(value);
  return url && !url.username && !url.password ? url : null;
}

function publicAddress(address: string): boolean {
  const parsed = ipaddr.process(address);
  return parsed.range() === "unicast" && (parsed instanceof ipaddr.IPv4 || parsed.match(globalIPv6, 3));
}

async function requestPage(url: URL, signal: AbortSignal): Promise<IncomingMessage> {
  signal.throwIfAborted();
  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const family = isIP(hostname);
  const addresses = family ? [{ address: hostname, family }] : await lookup(hostname, { all: true });
  signal.throwIfAborted();
  const [pinned] = addresses;
  if (!pinned || addresses.some(({ address }) => !publicAddress(address))) throw new Error("Preview requires a public address");

  // Keep the original Host and TLS server name while connecting to the validated DNS answer.
  return new Promise((resolve, reject) => {
    const request = url.protocol === "https:" ? httpsRequest : httpRequest;
    const outgoing = request(url, {
      agent: false,
      signal,
      headers: { Accept: "text/html, application/xhtml+xml", "Accept-Encoding": "identity", "User-Agent": "WishlistUnwrap/1.0" },
      lookup: (_hostname, options, done) => {
        if (options.all) done(null, [pinned]);
        else done(null, pinned.address, pinned.family);
      },
    }, resolve);
    outgoing.once("error", reject);
    outgoing.end();
  });
}

async function loadPage(initialUrl: string, signal: AbortSignal) {
  let url = webUrl(initialUrl);
  for (let redirects = 0; url; redirects++) {
    const response = await requestPage(url, signal);
    try {
      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
        if (redirects >= 3) throw new Error("Too many preview redirects");
        const destination = URL.parse(response.headers.location, url);
        url = destination && webUrl(destination.href);
        continue;
      }
      const { "content-type": type, "content-encoding": encoding, "content-length": length } = response.headers;
      if (status < 200 || status >= 300 || (encoding && encoding !== "identity") ||
        (type && !/^(text\/html|application\/xhtml\+xml)(\s*;|$)/i.test(type))) {
        throw new Error("Preview did not return HTML");
      }
      if (Number(length) > maxBytes) throw new Error("Preview is too large");
      let bytes = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of response as AsyncIterable<Buffer>) {
        bytes += chunk.length;
        if (bytes > maxBytes) throw new Error("Preview is too large");
        chunks.push(chunk);
      }
      return { html: Buffer.concat(chunks).toString("utf8"), url };
    } finally {
      response.destroy();
    }
  }
  throw new Error("Preview requires an HTTP or HTTPS URL");
}

const entities = new Map(Object.entries({ amp: "&", apos: "'", gt: ">", lt: "<", nbsp: " ", quot: "\"" }));

function decode(value: string): string {
  // shortcut: common named entities and numeric entities only, use an HTML parser if previews need full entity or charset support.
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (original: string, entity: string) => {
    if (!entity.startsWith("#")) return entities.get(entity.toLowerCase()) ?? original;
    const point = /^#x/i.test(entity) ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : "\ufffd";
  });
}

function attributes(tag: string) {
  const result = new Map<string, string>();
  for (const [, name, double, single, bare] of tag.matchAll(/([^\s=/'"<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s'"=<>`]+))/g)) {
    if (name) result.set(name.toLowerCase(), decode(double ?? single ?? bare ?? "").trim());
  }
  return result;
}

function productPrice(json: unknown): string | null {
  if (Array.isArray(json)) {
    for (const entry of json) {
      const price = productPrice(entry);
      if (price) return price;
    }
    return null;
  }
  if (!json || typeof json !== "object") return null;
  const product = json as Record<string, unknown>;
  const types = [product["@type"]].flat();
  if (types.some((type) => typeof type === "string" && /(^|\/)Product$/.test(type))) {
    for (const offer of [product.offers].flat()) {
      if (!offer || typeof offer !== "object" || !("price" in offer)) continue;
      if (typeof offer.price !== "number" && typeof offer.price !== "string") continue;
      const amount = String(offer.price).trim();
      const currency = "priceCurrency" in offer && typeof offer.priceCurrency === "string" ? offer.priceCurrency.trim() : "";
      if (amount) return currency ? `${currency} ${amount}` : amount;
    }
  }
  return productPrice(product["@graph"]);
}

function previewMetadata(html: string, url: URL): PreviewResponse {
  const metadata = new Map<string, string>();
  let fallbackTitle: string | undefined;
  let structuredPrice: string | null = null;
  const tags = /<!--|<(meta|script|style|title)(?=[\s/>])/gi;
  const opening = /((?:[^"'<>]|"[^"]*"|'[^']*')*)>/y;
  for (let tag = tags.exec(html); tag; tag = tags.exec(html)) {
    const name = tag[1]?.toLowerCase();
    if (!name) {
      const end = html.indexOf("-->", tags.lastIndex);
      if (end === -1) break;
      tags.lastIndex = end + 3;
      continue;
    }
    opening.lastIndex = tags.lastIndex;
    const attrs = opening.exec(html)?.[1];
    if (attrs === undefined) continue;
    tags.lastIndex = opening.lastIndex;
    if (name === "meta") {
      const meta = attributes(attrs);
      const property = (meta.get("property") ?? meta.get("name"))?.toLowerCase();
      const content = meta.get("content");
      if (property && content && !metadata.has(property)) metadata.set(property, content);
      continue;
    }
    const closing = new RegExp(`</${name}\\s*>`, "gi");
    closing.lastIndex = tags.lastIndex;
    const end = closing.exec(html);
    if (!end) break;
    const content = html.slice(tags.lastIndex, end.index);
    tags.lastIndex = closing.lastIndex;
    if (name === "title") {
      fallbackTitle ??= decode(content).trim();
    } else if (name === "script" && !structuredPrice && attributes(attrs).get("type")?.toLowerCase() === "application/ld+json") {
      try {
        structuredPrice = productPrice(JSON.parse(content));
      } catch {
        // Ignore malformed structured data and keep looking for metadata.
      }
    }
  }
  const title = (metadata.get("og:title") ?? fallbackTitle)?.slice(0, 120) || null;
  const candidate = metadata.get("og:image");
  const image = candidate ? URL.parse(candidate, url) : null;
  const imageUrl = image && image.href.length <= 2048 ? webUrl(image.href)?.href ?? null : null;
  const amount = metadata.get("product:price:amount");
  const currency = metadata.get("product:price:currency");
  const price = amount ? (currency ? `${currency} ${amount}` : amount) : structuredPrice;
  const priceText = price?.slice(0, 30) || null;
  if (!title && !imageUrl && !priceText) throw new Error("No product metadata found");
  return { title, imageUrl, priceText };
}

export async function fetchPreview(initialUrl: string): Promise<PreviewResponse> {
  const signal = AbortSignal.timeout(5000);
  const aborted = Promise.withResolvers<never>();
  using listener = addAbortListener(signal, () => aborted.reject(signal.reason));
  const { html, url } = await Promise.race([loadPage(initialUrl, signal), aborted.promise]);
  return previewMetadata(html, url);
}
