import { prefersReducedMotion } from "./format";

const COLORS = ["#b3263e", "#1f4d3a", "#d9a441", "#fbf6ee", "#e8788a"];

/** Burst confetti from the centre of an element. No-op with reduced motion. canvas-confetti loads on demand. */
export async function burstFrom(el: Element | null) {
  if (prefersReducedMotion()) return;
  const { default: confetti } = await import("canvas-confetti");
  const rect = el?.getBoundingClientRect();
  const origin = rect
    ? { x: (rect.left + rect.width / 2) / window.innerWidth, y: (rect.top + rect.height / 2) / window.innerHeight }
    : { x: 0.5, y: 0.6 };
  confetti({ particleCount: 90, spread: 75, startVelocity: 38, origin, colors: COLORS, ticks: 220, zIndex: 70 });
  confetti({ particleCount: 30, spread: 120, startVelocity: 20, scalar: 0.8, origin, colors: COLORS, shapes: ["circle"], zIndex: 70 });
}
