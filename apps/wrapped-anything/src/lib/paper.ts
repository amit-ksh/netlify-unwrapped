// Original wrapping-paper patterns and torn-edge geometry. Pure functions, no DOM:
// the same geometry feeds CSS clip-paths (PaperBand, panels) and the share-image canvas.

export type PaperId = "trees" | "snow" | "baubles" | "kraft" | "plaid" | "gift" | "candy" | "code" | "chess";

export interface Paper { id: PaperId; bg: string; tile: number; svg: string }

const CREAM = "#f6ead2";
const GOLD = "#d8b25f";

function tree(cx: number, cy: number, s: number, fill: string): string {
  return `<g transform="translate(${cx} ${cy}) scale(${s})" fill="${fill}"><path d="M0-17L8-5H4L11 6H4.5L13 17H-13L-4.5 6H-11L-4-5H-8Z"/><rect x="-2" y="17" width="4" height="4"/></g>`;
}

function flake(cx: number, cy: number, r: number, stroke: string, w = 2): string {
  const arm = `M${-r} 0H${r}M${(r * 0.55).toFixed(1)} 0l${(r * 0.24).toFixed(1)} ${(-r * 0.24).toFixed(1)}M${(r * 0.55).toFixed(1)} 0l${(r * 0.24).toFixed(1)} ${(r * 0.24).toFixed(1)}M${(-r * 0.55).toFixed(1)} 0l${(-r * 0.24).toFixed(1)} ${(-r * 0.24).toFixed(1)}M${(-r * 0.55).toFixed(1)} 0l${(-r * 0.24).toFixed(1)} ${(r * 0.24).toFixed(1)}`;
  return `<g transform="translate(${cx} ${cy})" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" fill="none">${[0, 60, 120].map((a) => `<path transform="rotate(${a})" d="${arm}"/>`).join("")}</g>`;
}

function bauble(cx: number, cy: number, r: number, color: string): string {
  return `<g><path d="M${cx} ${cy - r - 4}v-5" stroke="${GOLD}" stroke-width="1.2" fill="none"/><rect x="${cx - 3}" y="${cy - r - 4.5}" width="6" height="4.5" rx="1" fill="${GOLD}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}"/><path d="M${cx - r * 0.95} ${cy + r * 0.12}Q${cx} ${cy + r * 0.55} ${cx + r * 0.95} ${cy + r * 0.12}" stroke="${GOLD}" stroke-width="1.5" fill="none"/><path d="M${cx - r * 0.62} ${cy - r * 0.15}A${r * 0.66} ${r * 0.66} 0 0 1 ${cx - r * 0.12} ${cy - r * 0.68}" stroke="#fff" stroke-opacity=".55" stroke-width="1.6" stroke-linecap="round" fill="none"/></g>`;
}

function star(cx: number, cy: number, R: number): string {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? R * 0.45 : R;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    return `${(cx + Math.cos(a) * r).toFixed(1)},${(cy + Math.sin(a) * r).toFixed(1)}`;
  });
  return `<polygon points="${pts.join(" ")}"/>`;
}

const CREAM_CHESS = "#f4e6c4";

/** Pixel snowflake: a 7x7 grid of tiny squares, centred on cx,cy. */
function pixelFlake(cx: number, cy: number, px: number, fill: string): string {
  const cells = [[3, 0], [3, 1], [2, 2], [3, 2], [4, 2], [1, 1], [5, 1], [0, 3], [1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 3], [2, 4], [3, 4], [4, 4], [1, 5], [5, 5], [3, 5], [3, 6]];
  const o = 3 * px;
  return `<g fill="${fill}">${cells.map(([x, y]) => `<rect x="${(cx - o + x! * px).toFixed(1)}" y="${(cy - o + y! * px).toFixed(1)}" width="${px}" height="${px}"/>`).join("")}</g>`;
}

/** The "</>" mark drawn as three strokes. */
function codeMark(cx: number, cy: number, s: number, stroke: string): string {
  return `<g transform="translate(${cx} ${cy}) scale(${s})" stroke="${stroke}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M-8-7L-15 0L-8 7"/><path d="M8-7L15 0L8 7"/><path d="M3-10L-3 10"/></g>`;
}

/** A chess knight, about 26 units tall, centred on cx,cy. */
function knight(cx: number, cy: number, s: number, fill: string): string {
  return `<g transform="translate(${cx} ${cy}) scale(${s})" fill="${fill}"><path d="M-9 14V11Q-8 6 -4 2Q-9 3 -11 7Q-13 3 -9 -1L-5 -9L-6 -13L-1 -10Q6 -12 9 -3Q10 6 9 11V14Z"/><circle cx="-1.6" cy="-6.2" r="1.2" fill="${CREAM_CHESS}"/></g>`;
}

function pawn(cx: number, cy: number, s: number, fill: string): string {
  return `<g transform="translate(${cx} ${cy}) scale(${s})" fill="${fill}"><circle cy="-8" r="4.6"/><path d="M-3-4H3L5 3H-5Z"/><path d="M-9 11Q-8 5 -5 3H5Q8 5 9 11Z"/><rect x="-10.5" y="11" width="21" height="3.4" rx="1.4"/></g>`;
}

function checks(x: number, y: number, c: number, fill: string): string {
  return `<g fill="${fill}"><rect x="${x}" y="${y}" width="${c}" height="${c}"/><rect x="${x + c}" y="${y + c}" width="${c}" height="${c}"/></g>`;
}

const wrap = (size: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${body}</svg>`;

const SVGS: Record<PaperId, { bg: string; size: number; body: string }> = {
  trees: {
    bg: "#b3262e", size: 80,
    body: `<rect width="80" height="80" fill="#b3262e"/>${tree(20, 24, 0.95, CREAM)}${tree(60, 64, 0.95, CREAM)}<g fill="${CREAM}"><circle cx="60" cy="22" r="1.8"/><circle cx="20" cy="66" r="1.8"/><circle cx="40" cy="44" r="1.3"/><circle cx="4" cy="44" r="1.3"/><circle cx="76" cy="44" r="1.3"/><circle cx="40" cy="4" r="1.3"/><circle cx="40" cy="76" r="1.3"/></g>`,
  },
  snow: {
    bg: "#c3e5ec", size: 80,
    body: `<rect width="80" height="80" fill="#c3e5ec"/>${flake(22, 22, 10, "#fff", 2.2)}${flake(60, 24, 5.5, "#fff", 1.8)}${flake(20, 66, 5.5, "#fff", 1.8)}<g transform="translate(60 56)"><circle cx="0" cy="6" r="9" fill="#fff"/><circle cx="0" cy="-8" r="6.2" fill="#fff"/><circle cx="-2.2" cy="-9.4" r="1" fill="#2a2420"/><circle cx="2.2" cy="-9.4" r="1" fill="#2a2420"/><path d="M0-7.4L6-6.2L0-5.2Z" fill="#e8892b"/><rect x="-6.2" y="-3" width="12.4" height="2.8" rx="1.3" fill="#b3262e"/><rect x="2.4" y="-1" width="2.6" height="5" rx="1" fill="#b3262e"/><circle cx="0" cy="4" r="1" fill="#2a2420"/><circle cx="0" cy="8" r="1" fill="#2a2420"/></g><g fill="#4b98ae"><circle cx="42" cy="40" r="1.7"/><circle cx="6" cy="44" r="1.5"/><circle cx="40" cy="8" r="1.5"/><circle cx="38" cy="72" r="1.5"/><circle cx="74" cy="6" r="1.4"/></g><g fill="#fff"><circle cx="8" cy="8" r="1.8"/><circle cx="42" cy="22" r="1.6"/><circle cx="76" cy="40" r="1.6"/></g>`,
  },
  baubles: {
    bg: "#f6ecd8", size: 80,
    body: `<rect width="80" height="80" fill="#f6ecd8"/>${bauble(22, 38, 10, "#b3262e")}${bauble(60, 64, 10, "#2f6b4f")}<path d="M60 14l3 5.5-3 5.5-3-5.5z" fill="${GOLD}"/><path d="M22 66l2 3.6-2 3.6-2-3.6z" fill="${GOLD}"/><g fill="#b3262e"><circle cx="62" cy="38" r="2.2"/><circle cx="6" cy="64" r="1.6"/></g><g fill="#2f6b4f"><path d="M54 36q4-5 8 2q-5 3-8-2z"/><path d="M70 36q-4-5-8 2q5 3 8-2z"/></g>`,
  },
  kraft: {
    bg: "#b98a58", size: 80,
    body: `<rect width="80" height="80" fill="#b98a58"/><g stroke="#fdf6e7" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round">${star(20, 22, 9).replace("<polygon", "<polygon fill=\"none\"")}${star(22, 64, 5).replace("<polygon", "<polygon fill=\"none\"")}<path d="M44 72Q56 58 71 48"/><path d="M49 67q-1-7 6-8q0 7-6 8zM56 61q0-7 7-7q-1 7-7 7zM62 56q3-6 9-3q-3 6-9 3zM52 66q4 5 9 2q-3-6-9-2z"/><path d="M52 25H68L60 37Z"/><path d="M54 25L50 14M50 14L46 12M51.4 19L47 18M66 25L70 14M70 14L74 12M68.6 19L73 18"/><circle cx="60" cy="36" r=".6"/></g><g fill="#fdf6e7"><circle cx="44" cy="40" r="1.4"/><circle cx="8" cy="42" r="1.4"/><circle cx="40" cy="6" r="1.4"/></g>`,
  },
  plaid: {
    bg: "#1f4a3a", size: 80,
    body: `<rect width="80" height="80" fill="#1f4a3a"/><rect x="22" width="16" height="80" fill="${GOLD}" opacity=".2"/><rect y="22" width="80" height="16" fill="${GOLD}" opacity=".2"/><g stroke="${GOLD}" fill="none"><path d="M8 0V80M54 0V80" stroke-width="1.2"/><path d="M0 8H80M0 54H80" stroke-width="1.2"/><path d="M30 0V80M0 30H80" stroke-width=".6" stroke-dasharray="2 3" opacity=".8"/></g><g fill="${GOLD}"><circle cx="30" cy="30" r="2.2"/><circle cx="8" cy="8" r="1.6"/><circle cx="54" cy="54" r="1.6"/><circle cx="8" cy="54" r="1.6"/><circle cx="54" cy="8" r="1.6"/></g>`,
  },
  gift: {
    bg: "#17274a", size: 80,
    body: `<rect width="80" height="80" fill="#17274a"/><g stroke="${GOLD}" fill="none"><path d="M-10 10L10 -10M-10 90L90 -10M70 90L90 70" stroke-width="3.2"/><path d="M-10 50L50 -10M30 90L90 30" stroke-width="1"/></g><g transform="translate(40 40)"><rect x="-11" y="-6" width="22" height="16" rx="1.5" fill="#17274a" stroke="${GOLD}" stroke-width="1.6"/><path d="M0-6V10M-11 1H11" stroke="${GOLD}" stroke-width="1.6"/><path d="M0-6q-9-9-10-2q1 5 10 2q9 3 10-2q-1-7-10 2" fill="#17274a" stroke="${GOLD}" stroke-width="1.5" stroke-linejoin="round"/></g><g fill="${GOLD}"><circle cx="16" cy="40" r="1.6"/><circle cx="64" cy="40" r="1.6"/><circle cx="40" cy="14" r="1.6"/><circle cx="40" cy="66" r="1.6"/></g>`,
  },
  candy: {
    bg: "#fbf3e2", size: 40,
    body: `<rect width="40" height="40" fill="#fbf3e2"/><g stroke="#b3262e" stroke-width="9" fill="none"><path d="M-5 25L25 -5"/><path d="M15 45L45 15"/></g>`,
  },
  code: {
    bg: "#12353b", size: 80,
    body: `<rect width="80" height="80" fill="#12353b"/>${codeMark(22, 24, 0.95, GOLD)}${pixelFlake(60, 62, 3, "#cfe9e2")}<g fill="${GOLD}">${star(60, 22, 5.2)}${star(8, 58, 3)}</g><g stroke="${GOLD}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M14 60L20 65L14 70"/></g><rect x="24" y="68.6" width="8" height="2.4" rx="1" fill="${GOLD}"/><g fill="#7fc3b6"><circle cx="42" cy="44" r="1.5"/><circle cx="4" cy="42" r="1.4"/><circle cx="40" cy="6" r="1.4"/><circle cx="76" cy="42" r="1.4"/><circle cx="42" cy="74" r="1.4"/></g>`,
  },
  chess: {
    bg: "#f4e6c4", size: 80,
    body: `<rect width="80" height="80" fill="#f4e6c4"/>${knight(22, 24, 0.95, "#7a1f3d")}${pawn(60, 62, 0.9, "#7a1f3d")}${checks(52, 12, 6, "#c79a3b")}${checks(12, 60, 5, "#c79a3b")}<g fill="#7a1f3d"><circle cx="42" cy="44" r="1.5"/><circle cx="6" cy="42" r="1.4"/><circle cx="42" cy="6" r="1.4"/><circle cx="76" cy="40" r="1.4"/><circle cx="40" cy="74" r="1.4"/></g>`,
  },
};

export const PAPER_IDS = Object.keys(SVGS) as PaperId[];

export function paper(id: PaperId): Paper {
  const p = SVGS[id];
  return { id, bg: p.bg, tile: p.size, svg: wrap(p.size, p.body) };
}

const urlCache = new Map<PaperId, string>();
/** CSS `url(...)` for a paper tile. */
export function paperUrl(id: PaperId): string {
  let u = urlCache.get(id);
  if (!u) { u = `url("data:image/svg+xml,${encodeURIComponent(paper(id).svg)}")`; urlCache.set(id, u); }
  return u;
}

// ------------------------------------------------------------------ geometry

function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rough tear profile in 0..1: slow undulation + fine jitter + the odd bite. */
export function tearProfile(seed: number, n: number): number[] {
  const r = rng(seed);
  const ctrl = Array.from({ length: Math.ceil(n / 6) + 3 }, () => r());
  return Array.from({ length: n }, (_, i) => {
    const t = i / 6, k = Math.floor(t), f = t - k;
    const s = (1 - Math.cos(f * Math.PI)) / 2;
    const smooth = ctrl[k]! * (1 - s) + ctrl[k + 1]! * s;
    const jit = r();
    const bite = r() < 0.1 ? r() * 0.55 : 0;
    return Math.min(1, smooth * 0.5 + jit * 0.36 + bite * 0.5);
  });
}

export interface StripShape { paper: string; rim: string }

const N = 56;
const f1 = (n: number) => (Math.round(n * 10) / 10).toString();

/**
 * clip-path polygon bodies for a strip torn along one long edge. Y values use `var(--u)` multiples,
 * so the tear scales with the band. `edge` is the side that faces the page centre.
 */
export function stripShape(seed: number, edge: "bottom" | "top", endsTorn: boolean, amp = 9, rimBase = 6): StripShape {
  const prof = tearProfile(seed, N), prof2 = tearProfile(seed + 77, N);
  const R = rimBase + 1;
  const dist = prof.map((v) => R + amp * v);
  const rimDist = dist.map((d, i) => Math.max(0.5, d - (1.6 + 4.2 * prof2[i]!)));
  const yOf = (d: number) => (edge === "bottom" ? `calc(100% - var(--u) * ${f1(d)})` : `calc(var(--u) * ${f1(d)})`);
  const build = (ds: number[], grow: number): string => {
    const pts: string[] = [];
    const outer = edge === "bottom" ? "0" : "100%";
    const endR = prof2.slice(0, 6), endL = prof.slice(10, 16);
    if (edge === "bottom") pts.push(`${-grow}% 0`, `${100 + grow}% 0`); else pts.push(`${-grow}% 100%`, `${100 + grow}% 100%`);
    if (endsTorn) {
      for (let k = 1; k <= 4; k++) {
        const y = edge === "bottom" ? `${k * 20 - 4}%` : `${100 - (k * 20 - 4)}%`;
        pts.push(`${f1(100 - endR[k]! * 1.6 + grow)}% ${y}`);
      }
    }
    for (let i = N - 1; i >= 0; i--) pts.push(`${f1((i / (N - 1)) * 100 + (i === 0 ? -grow : i === N - 1 ? grow : 0))}% ${yOf(ds[i]!)}`);
    if (endsTorn) {
      for (let k = 4; k >= 1; k--) {
        const y = edge === "bottom" ? `${k * 20 - 4}%` : `${100 - (k * 20 - 4)}%`;
        pts.push(`${f1(endL[k]! * 1.6 - grow)}% ${y}`);
      }
    }
    void outer;
    return pts.join(", ");
  };
  return { paper: build(dist, 0), rim: build(rimDist, 0.5) };
}

export interface Pt { x: number; y: number }

/**
 * A closed loop of points around a W x H box, torn on all four sides, with a larger "rim" loop.
 * Coordinates are in the box's own pixel space; the loop sits inside `inset` so the rim never leaves the box.
 */
export function panelLoops(seed: number, W: number, H: number, amp: number, rim: number, step = 7): { panel: Pt[]; rim: Pt[] } {
  const inset = amp + rim + 1;
  const mk = (s: number, r: number, jitterScale: number): Pt[] => {
    const out: Pt[] = [];
    const sides: { n: number; at: (t: number, d: number) => Pt }[] = [
      { n: Math.round((W - inset * 2) / step), at: (t, d) => ({ x: inset + t * (W - inset * 2), y: inset + d }) },
      { n: Math.round((H - inset * 2) / step), at: (t, d) => ({ x: W - inset - d, y: inset + t * (H - inset * 2) }) },
      { n: Math.round((W - inset * 2) / step), at: (t, d) => ({ x: W - inset - t * (W - inset * 2), y: H - inset - d }) },
      { n: Math.round((H - inset * 2) / step), at: (t, d) => ({ x: inset + d, y: H - inset - t * (H - inset * 2) }) },
    ];
    sides.forEach((side, si) => {
      const prof = tearProfile(s + si * 13, side.n);
      for (let i = 0; i < side.n; i++) out.push(side.at(i / side.n, (prof[i]! * amp - r) * jitterScale));
    });
    return out;
  };
  return { panel: mk(seed, 0, 1), rim: mk(seed + 41, rim, 1) };
}

/** Turn a pixel loop into a CSS polygon body in percentages of W x H. */
export function loopToPolygon(pts: Pt[], W: number, H: number): string {
  return pts.map((p) => `${((p.x / W) * 100).toFixed(2)}% ${((p.y / H) * 100).toFixed(2)}%`).join(", ");
}

// ------------------------------------------------------------------ foil

export const FOIL_STOPS = ["#7a5210", "#b8862b", "#946416", "#b8862b", "#6f4a0e", "#a8761f"];
