import type { Deck } from "../../shared/api";
import { fmtInt, fmtIso, fmtMeasureTotal } from "./format";
import { FOIL_STOPS, paper, panelLoops, type Pt } from "./paper";
import { THEMES } from "./themes";

const DISPLAY = 'Jost, "Century Gothic", "Avenir Next", system-ui, sans-serif';
const INK = "#2a2420";
const INK2 = "#4a3f37";
const GOLD_INK = "#85580e";

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines = 4): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] += "…"; }
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error("image"));
    img.src = src;
  });
}

function pathOf(ctx: CanvasRenderingContext2D, pts: Pt[], dx = 0, dy = 0) {
  ctx.beginPath();
  pts.forEach((p, i) => (i ? ctx.lineTo(p.x + dx, p.y + dy) : ctx.moveTo(p.x + dx, p.y + dy)));
  ctx.closePath();
}

function foil(ctx: CanvasRenderingContext2D, x0: number, x1: number, y0: number, y1: number): CanvasGradient {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  FOIL_STOPS.forEach((c, i) => g.addColorStop(i / (FOIL_STOPS.length - 1), c));
  return g;
}

function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, track: number, align: "left" | "center" = "left") {
  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + track * (chars.length - 1);
  let cx = align === "center" ? x - total / 2 : x;
  const prev = ctx.textAlign;
  ctx.textAlign = "left";
  chars.forEach((c, i) => { ctx.fillText(c, cx, y); cx += widths[i]! + track; });
  ctx.textAlign = prev;
}

/** Renders the shareable 9:16 summary card (1080x1920): wrapping paper, a torn white panel, gold foil and a seal. */
export async function renderShareImage(deck: Deck): Promise<Blob> {
  try { await Promise.all([document.fonts.load(`300 80px ${DISPLAY}`), document.fonts.load(`400 40px ${DISPLAY}`), document.fonts.load(`500 40px ${DISPLAY}`)]); } catch { /* fonts optional */ }
  const { stats, story } = deck;
  const t = THEMES[stats.domain];
  const W = 1080, H = 1920;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.textBaseline = "alphabetic";

  // Wrapping paper
  const pp = paper(t.paper);
  ctx.fillStyle = pp.bg; ctx.fillRect(0, 0, W, H);
  try {
    const img = await loadImage(`data:image/svg+xml,${encodeURIComponent(pp.svg)}`);
    const pat = ctx.createPattern(img, "repeat");
    if (pat) {
      const k = (W * 0.22) / pp.tile;
      pat.setTransform(new DOMMatrix().scale(k));
      ctx.fillStyle = pat; ctx.fillRect(0, 0, W, H);
    }
  } catch { /* plain colour is fine */ }

  // Torn white panel with a paper-fibre rim and a soft shadow
  const BX = 22, BY = 30, BW = W - 44, BH = H - 60;
  const loops = panelLoops(4, BW, BH, 9, 10, 15);
  ctx.save();
  ctx.shadowColor = "rgba(40,24,8,.4)"; ctx.shadowBlur = 36; ctx.shadowOffsetY = 14;
  pathOf(ctx, loops.rim, BX, BY); ctx.fillStyle = "#fff"; ctx.fill();
  ctx.restore();
  pathOf(ctx, loops.panel, BX, BY); ctx.fillStyle = "#fffdf9"; ctx.fill();

  const L = 118, R = W - 118;
  ctx.textAlign = "left";
  ctx.fillStyle = GOLD_INK; ctx.font = `500 34px ${DISPLAY}`;
  spaced(ctx, `${t.name.toUpperCase()} · ${stats.year}`, L, 150, 9);

  ctx.fillStyle = INK; ctx.font = `400 92px ${DISPLAY}`;
  const titleLines = wrap(ctx, story.title, R - L, 3);
  titleLines.forEach((l, i) => ctx.fillText(l, L, 268 + i * 100));
  const ty = 268 + (titleLines.length - 1) * 100 + 54;
  ctx.fillStyle = foil(ctx, L, L + 240, 0, 0); ctx.fillRect(L, ty, 240, 4);

  // Big count in gold foil
  const countText = fmtInt(stats.count);
  let fs = 360;
  ctx.font = `300 ${fs}px ${DISPLAY}`;
  while (ctx.measureText(countText).width > R - L && fs > 160) { fs -= 12; ctx.font = `300 ${fs}px ${DISPLAY}`; }
  const cw = ctx.measureText(countText).width;
  const cy = ty + 60 + fs * 0.74;
  ctx.fillStyle = foil(ctx, L, L + cw, cy - fs, cy);
  ctx.fillText(countText, L - 6, cy);
  ctx.fillStyle = INK; ctx.font = `400 64px ${DISPLAY}`;
  ctx.fillText(stats.count === 1 ? stats.unit.singular : stats.unit.plural, L, cy + 84);

  // Gold foil seal with ribbon tails
  const cx = W / 2, sy = 1245, SR = 270;
  ctx.fillStyle = "#b3262e";
  ctx.beginPath(); ctx.moveTo(cx - 70, sy + SR * 0.55); ctx.lineTo(cx - 150, sy + SR * 1.18); ctx.lineTo(cx - 100, sy + SR * 1.05); ctx.lineTo(cx - 62, sy + SR * 1.22); ctx.lineTo(cx - 12, sy + SR * 0.6); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#971f27";
  ctx.beginPath(); ctx.moveTo(cx + 70, sy + SR * 0.55); ctx.lineTo(cx + 150, sy + SR * 1.18); ctx.lineTo(cx + 100, sy + SR * 1.05); ctx.lineTo(cx + 62, sy + SR * 1.22); ctx.lineTo(cx + 12, sy + SR * 0.6); ctx.closePath(); ctx.fill();
  const sealG = (x0: number, y0: number, x1: number, y1: number, stops: [number, string][]) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    stops.forEach(([o, col]) => g.addColorStop(o, col));
    return g;
  };
  const n = 24;
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? SR * 0.91 : SR;
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(a) * r, y = sy + Math.sin(a) * r;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = sealG(cx - SR, sy - SR, cx + SR, sy + SR, [[0, "#f3d98a"], [0.28, "#b8862b"], [0.52, "#e9c76b"], [0.78, "#9c6b1a"], [1, "#d9b252"]]);
  ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#8a5a10"; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, sy, SR * 0.8, 0, Math.PI * 2); ctx.fillStyle = sealG(cx - SR, sy - SR, cx + SR, sy + SR, [[0, "#f3d98a"], [0.3, "#b8862b"], [0.55, "#e9c76b"], [1, "#9c6b1a"]]); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, sy, SR * 0.72, 0, Math.PI * 2); ctx.fillStyle = sealG(cx - SR, sy - SR, cx + SR, sy + SR, [[0, "#fbeab0"], [0.5, "#e6c25f"], [1, "#f2d684"]]); ctx.fill();
  ctx.beginPath(); ctx.arc(cx, sy, SR * 0.66, 0, Math.PI * 2); ctx.setLineDash([3, 10]); ctx.strokeStyle = "#8a5a10"; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);

  ctx.fillStyle = "#2a1a04"; ctx.textAlign = "center";
  let pf = 70;
  ctx.font = `500 ${pf}px ${DISPLAY}`;
  let lines = wrap(ctx, story.persona.name, SR * 0.98, 4);
  while (lines.length > 3 && pf > 44) { pf -= 8; ctx.font = `500 ${pf}px ${DISPLAY}`; lines = wrap(ctx, story.persona.name, SR * 0.98, 4); }
  lines.forEach((l, i) => ctx.fillText(l, cx, sy - ((lines.length - 1) * pf * 0.98) / 2 + i * pf * 0.98 + pf * 0.32));

  // Facts
  ctx.textAlign = "left";
  const facts: [string, string][] = [];
  if (stats.top[0]) facts.push([`Top ${stats.topName ?? "pick"}`, stats.top[0].label]);
  facts.push(["Longest streak", `${stats.longestStreak.days} day${stats.longestStreak.days === 1 ? "" : "s"}`]);
  if (stats.measure) facts.push([stats.measure.name, fmtMeasureTotal(stats)]);
  else facts.push(["Busiest day", fmtIso(stats.busiestDay.date)]);
  const gap = 18, colW = (R - L - gap * 2) / 3, fy = 1630, fh = 156;
  facts.slice(0, 3).forEach(([k, v], i) => {
    const x = L + i * (colW + gap);
    ctx.beginPath(); ctx.roundRect(x, fy, colW, fh, 8); ctx.lineWidth = 2.5; ctx.strokeStyle = INK; ctx.stroke();
    ctx.fillStyle = INK2; ctx.font = `500 25px ${DISPLAY}`;
    ctx.fillText(k.length > 18 ? k.slice(0, 17) + "…" : k, x + 22, fy + 42);
    ctx.fillStyle = INK; ctx.font = `500 38px ${DISPLAY}`;
    wrap(ctx, v, colW - 40, 2).forEach((l, j) => ctx.fillText(l, x + 22, fy + 94 + j * 40));
  });

  ctx.textAlign = "center";
  ctx.font = `300 44px ${DISPLAY}`;
  const brand = "wrapped anything";
  const bw = ctx.measureText(brand).width;
  ctx.fillStyle = foil(ctx, cx - bw / 2, cx + bw / 2, 0, 0);
  ctx.fillText(brand, cx, 1838);

  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not make the image."))), "image/png"));
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
