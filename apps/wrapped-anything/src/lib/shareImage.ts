import type { Deck } from "../../shared/api";
import { fmtInt, fmtIso, fmtMeasureTotal } from "./format";
import { THEMES } from "./themes";

const DISPLAY = '"Bricolage Grotesque", "Arial Black", system-ui, sans-serif';
const TEXT = '"Instrument Sans", system-ui, sans-serif';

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

/** Renders the shareable 9:16 summary card (1080x1920) with the persona badge. */
export async function renderShareImage(deck: Deck): Promise<Blob> {
  try { await Promise.all([document.fonts.load(`800 80px ${DISPLAY}`), document.fonts.load(`600 40px ${TEXT}`)]); } catch { /* fonts optional */ }
  const { stats, story } = deck;
  const t = THEMES[stats.domain];
  const W = 1080, H = 1920;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;

  const g = ctx.createLinearGradient(0, 0, W * 0.6, H);
  g.addColorStop(0, t.a); g.addColorStop(0.55, t.b); g.addColorStop(1, t.c);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  for (const [x, y, r, col] of [[920, 260, 620, t.accent], [120, 1500, 700, t.pop]] as const) {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col + "55"); rg.addColorStop(1, col + "00");
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
  }

  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = t.accent; ctx.font = `700 40px ${TEXT}`;
  ctx.fillText(`${t.name.toUpperCase()}  ·  ${stats.year}`.split("").join(" "), 90, 140);

  ctx.fillStyle = "#fff"; ctx.font = `800 92px ${DISPLAY}`;
  wrap(ctx, story.title, W - 180, 3).forEach((l, i) => ctx.fillText(l, 90, 290 + i * 100));

  // Big count
  ctx.fillStyle = t.accent; ctx.font = `800 360px ${DISPLAY}`;
  ctx.fillText(fmtInt(stats.count), 82, 820);
  ctx.fillStyle = "#fff"; ctx.font = `700 70px ${DISPLAY}`;
  ctx.fillText(stats.count === 1 ? stats.unit.singular : stats.unit.plural, 90, 910);

  // Badge
  const cx = W / 2, cy = 1260, R = 330;
  ctx.beginPath();
  const n = 22;
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? R * 0.9 : R;
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
    i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
  }
  ctx.closePath(); ctx.fillStyle = t.accent; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.8, 0, Math.PI * 2); ctx.fillStyle = t.pop; ctx.fill();
  ctx.beginPath(); ctx.arc(cx, cy, R * 0.73, 0, Math.PI * 2); ctx.setLineDash([4, 12]); ctx.strokeStyle = "#12082e99"; ctx.lineWidth = 3; ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = "#12082e"; ctx.textAlign = "center";
  let fs = 82;
  ctx.font = `800 ${fs}px ${DISPLAY}`;
  let lines = wrap(ctx, story.persona.name, R * 1.35, 4);
  while (lines.length > 3 && fs > 44) { fs -= 8; ctx.font = `800 ${fs}px ${DISPLAY}`; lines = wrap(ctx, story.persona.name, R * 1.35, 4); }
  lines.forEach((l, i) => ctx.fillText(l, cx, cy - ((lines.length - 1) * fs * 0.95) / 2 + i * fs * 0.95 + fs * 0.33));

  // Facts
  ctx.textAlign = "left";
  const facts: [string, string][] = [];
  if (stats.top[0]) facts.push([`Top ${stats.topName ?? "pick"}`, stats.top[0].label]);
  facts.push(["Longest streak", `${stats.longestStreak.days} day${stats.longestStreak.days === 1 ? "" : "s"}`]);
  if (stats.measure) facts.push([stats.measure.name, fmtMeasureTotal(stats)]);
  else facts.push(["Busiest day", fmtIso(stats.busiestDay.date)]);
  const colW = (W - 180 - 40) / 3;
  facts.slice(0, 3).forEach(([k, v], i) => {
    const x = 90 + i * (colW + 20);
    ctx.fillStyle = "rgba(0,0,0,.28)"; ctx.beginPath(); ctx.roundRect(x, 1640, colW, 150, 28); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,.85)"; ctx.font = `600 26px ${TEXT}`;
    ctx.fillText(k.length > 16 ? k.slice(0, 15) + "…" : k, x + 24, 1685);
    ctx.fillStyle = "#fff"; ctx.font = `800 40px ${DISPLAY}`;
    wrap(ctx, v, colW - 44, 2).forEach((l, j) => ctx.fillText(l, x + 24, 1735 + j * 44));
  });

  ctx.fillStyle = "rgba(255,255,255,.9)"; ctx.font = `600 32px ${TEXT}`; ctx.textAlign = "center";
  ctx.fillText("Make yours at wrapped-anything.netlify.app", W / 2, 1870);

  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not make the image."))), "image/png"));
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
