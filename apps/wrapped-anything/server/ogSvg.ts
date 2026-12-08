// Builds the 1200x630 share-image SVG for a deck or a comparison. Pure string building: the
// rasteriser lives in netlify/server/og.ts. Paper patterns and torn-edge geometry are the same
// ones the app uses (src/lib/paper.ts), so link previews look like the cards.
import type { DeckStats } from "../shared/api.ts";
import { FOIL_STOPS, panelLoops, paper } from "../src/lib/paper.ts";
import type { Pt } from "../src/lib/paper.ts";
import { THEMES } from "../src/lib/themes.ts";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

const INK = "#2a2118";
const MUTED = "#6b5a44";
const GOLD_DEEP = "#85580e";
const CREAM = "#fbf9f4";
const FONT = `Jost, "Century Gothic", sans-serif`;

export type OgStats = Pick<DeckStats, "domain" | "year" | "unit" | "count" | "longestStreak" | "measure">;
export interface OgDeck { slug: string; name: string | null; title: string; persona: string; stats: OgStats }

/** XML-escape user text and drop characters XML 1.0 forbids. */
export function xml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    .replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Cut to `max` characters at a word boundary where possible, ending with an ellipsis. */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:!-]+$/, "")}…`;
}

/** Greedy word wrap to at most `lines` lines of `maxChars`; overflow ends the last line with an ellipsis. */
export function wrap(text: string, maxChars: number, lines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const out: string[] = [];
  let line = "";
  let i = 0;
  for (; i < words.length; i++) {
    const word = words[i]!;
    const next = line ? `${line} ${word}` : word;
    if (next.length <= maxChars) { line = next; continue; }
    if (line) { out.push(line); line = ""; if (out.length === lines) break; i--; continue; }
    out.push(word.slice(0, maxChars)); // a single word longer than a line
    if (out.length === lines) { i++; break; }
  }
  if (line && out.length < lines) { out.push(line); i = words.length; }
  if (i < words.length && out.length) out[out.length - 1] = clip(`${out[out.length - 1]!} ${words.slice(i).join(" ")}`, maxChars);
  return out.length ? out : [""];
}

function formatNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (n >= 100) return Math.round(n).toLocaleString("en-US");
  return String(Math.round(n * 10) / 10);
}

/** The one number the image is about, with its label. */
export function heroFor(s: OgStats): { value: string; label: string } {
  if ((s.domain === "code" || s.domain === "games") && s.longestStreak.days >= 14) return { value: String(s.longestStreak.days), label: "day streak" };
  if (s.domain === "fitness" && s.measure && s.measure.total > 0) return { value: formatNumber(s.measure.total), label: clip(s.measure.unitLabel || s.measure.name, 12) };
  return { value: formatNumber(s.count), label: clip(s.count === 1 ? s.unit.singular : s.unit.plural, 14) };
}

const seedOf = (text: string) => [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7) % 9973 + 1;

const poly = (pts: Pt[]) => `M${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join("L")}Z`;

function defs(paperId: Parameters<typeof paper>[0]): string {
  const p = paper(paperId);
  const inner = p.svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  const stops = FOIL_STOPS.map((c, i) => `<stop offset="${((i / (FOIL_STOPS.length - 1)) * 100).toFixed(0)}%" stop-color="${c}"/>`).join("");
  return `<defs>
<pattern id="paper" width="${p.tile}" height="${p.tile}" patternUnits="userSpaceOnUse" patternTransform="scale(1.5) rotate(-4)">${inner}</pattern>
<linearGradient id="foil" x1="0" y1="0" x2="1" y2="0">${stops}</linearGradient>
<linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#281808" stop-opacity=".0"/><stop offset="1" stop-color="#281808" stop-opacity=".18"/></linearGradient>
<filter id="lift" x="-5%" y="-5%" width="110%" height="115%"><feDropShadow dx="0" dy="9" stdDeviation="11" flood-color="#281808" flood-opacity=".42"/></filter>
</defs>`;
}

const PANEL = { x: 56, y: 50, w: 1088, h: 530 };

function frame(paperId: Parameters<typeof paper>[0], seed: number, body: string): string {
  const { panel, rim } = panelLoops(seed, PANEL.w, PANEL.h, 7, 5, 7);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_WIDTH}" height="${OG_HEIGHT}" viewBox="0 0 ${OG_WIDTH} ${OG_HEIGHT}">
${defs(paperId)}
<rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="${paper(paperId).bg}"/>
<rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#paper)"/>
<rect width="${OG_WIDTH}" height="${OG_HEIGHT}" fill="url(#shade)"/>
<g transform="translate(${PANEL.x} ${PANEL.y})" filter="url(#lift)"><path d="${poly(rim)}" fill="#ffffff"/></g>
<g transform="translate(${PANEL.x} ${PANEL.y})"><path d="${poly(panel)}" fill="${CREAM}"/></g>
${body}
</svg>`;
}

const L = 128; // content left edge
const R = 1072; // content right edge
const text = (x: number, y: number, size: number, content: string, extra = "") =>
  `<text x="${x}" y="${y}" font-family="${xml(FONT)}" font-size="${size}" ${extra}>${content}</text>`;

function wordmark(y = 150): string {
  return text(R, y, 36, "wrapped anything", `text-anchor="end" font-weight="400" fill="url(#foil)"`);
}
function kicker(content: string, y = 148): string {
  return text(L, y, 25, xml(content.toUpperCase()), `font-weight="500" letter-spacing="5" fill="${GOLD_DEEP}"`);
}
function rule(y: number): string {
  return `<rect x="${L}" y="${y}" width="${R - L}" height="2.5" rx="1.2" fill="url(#foil)"/>`;
}
function star(cx: number, cy: number, r: number): string {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const rr = i % 2 ? r * 0.45 : r;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    return `${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`;
  });
  return `<polygon points="${pts.join(" ")}" fill="#fff"/>`;
}

/** Gold-rimmed pill with a seal, holding the persona name. */
function pill(x: number, cy: number, name: string, accent: string, size = 30, maxChars = 26): string {
  const label = clip(name, maxChars);
  const w = Math.round(label.length * size * 0.5 + 110);
  const h = 66;
  return `<g><rect x="${x}" y="${cy - h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${accent}" stroke="url(#foil)" stroke-width="4"/>
<circle cx="${x + 38}" cy="${cy}" r="19" fill="url(#foil)"/>${star(x + 38, cy, 12)}
${text(x + 70, cy + size * 0.35, size, xml(label), `font-weight="500" fill="#ffffff"`)}</g>`;
}

/** Number and label on one baseline, right aligned. */
function hero(x: number, y: number, value: string, label: string, accent: string, anchor: "end" | "start", big = true): string {
  const size = big ? (value.length <= 4 ? 128 : value.length <= 6 ? 104 : 84) : value.length <= 4 ? 88 : 70;
  const lab = big ? 38 : 30;
  return text(x, y, size, `${xml(value)}<tspan font-size="${lab}" font-weight="400" fill="${MUTED}" dx="14">${xml(label)}</tspan>`, `text-anchor="${anchor}" font-weight="500" fill="${accent}"`);
}

function titleBlock(title: string, y1: number, maxWidth = R - L): string {
  const big = (size: number) => Math.floor(maxWidth / (size * 0.5));
  if (title.length <= big(76)) return text(L, y1 + 22, 76, xml(title), `font-weight="500" fill="${INK}"`);
  const lines = wrap(title, big(62), 2);
  return lines.map((line, i) => text(L, y1 + i * 72, 62, xml(line), `font-weight="500" fill="${INK}"`)).join("\n");
}

const kickerFor = (s: OgStats) => `${THEMES[s.domain].name} · ${s.year}`;

/** The per-deck image: title, persona seal, one hero number. */
export function deckSvg(d: OgDeck): string {
  const theme = THEMES[d.stats.domain];
  const h = heroFor(d.stats);
  return frame(theme.paper, seedOf(d.slug), [
    kicker(kickerFor(d.stats)), wordmark(),
    titleBlock(d.title, 238),
    rule(352),
    pill(L, 462, d.persona, theme.accent),
    hero(R, 512, h.value, h.label, theme.accent, "end"),
  ].join("\n"));
}

const subject = (d: OgDeck) => clip(d.name?.trim() || "Someone", 11);

/** The compare image: both people, their numbers, and the cached verdict headline when there is one. */
export function compareSvg(a: OgDeck, b: OgDeck, headline: string | null): string {
  const theme = THEMES[a.stats.domain];
  const names = `${subject(a)} vs ${subject(b)}`;
  const ha = heroFor(a.stats);
  const hb = heroFor(b.stats);
  const sub = wrap(headline ? `“${headline}”` : "Two years in review, side by side.", 52, 2);
  const col = (x: number, d: OgDeck, h: { value: string; label: string }) => [
    text(x, 442, 28, xml(clip(d.persona, 24)), `font-weight="500" fill="${theme.accent}"`),
    hero(x, 530, h.value, h.label, theme.accent, "start", false),
  ].join("\n");
  return frame(theme.paper, seedOf(a.slug + b.slug), [
    kicker(`${a.stats.year} in ${theme.name}`), wordmark(),
    text(L, 236, 66, xml(names), `font-weight="500" fill="${INK}"`),
    sub.map((line, i) => text(L, 296 + i * 42, 34, xml(line), `font-weight="400" fill="${MUTED}"`)).join("\n"),
    rule(378),
    col(L, a, ha),
    `<rect x="598" y="404" width="2" height="136" fill="${theme.pop}" opacity=".6"/>`,
    col(640, b, hb),
  ].join("\n"));
}

/** A tiny stand-in (plain paper and wordmark) used when a deck cannot be read. */
export function plainSvg(): string {
  return frame("trees", 11, [kicker("Your year, unwrapped"), text(600, 340, 96, "wrapped anything", `text-anchor="middle" font-weight="400" fill="url(#foil)"`)].join("\n"));
}
