import { prefersReducedMotion } from "./format";

// Snow-white, gold, cranberry and ice-blue.
const COLORS = ["#ffffff", "#f6c760", "#d9314d", "#9fd0f7", "#eaf3fb"];

/** Burst confetti from the centre of an element. No-op with reduced motion. canvas-confetti loads on demand. */
export async function burstFrom(el: Element | null) {
  if (prefersReducedMotion()) return;
  const { default: confetti } = await import("canvas-confetti");
  const rect = el?.getBoundingClientRect();
  const origin = rect
    ? { x: (rect.left + rect.width / 2) / window.innerWidth, y: (rect.top + rect.height / 2) / window.innerHeight }
    : { x: 0.5, y: 0.6 };
  const flake = confetti.shapeFromText({ text: "❄", scalar: 2, color: "#ffffff" });
  confetti({ particleCount: 70, spread: 75, startVelocity: 38, origin, colors: COLORS, shapes: ["square", "circle", "star"], ticks: 220, zIndex: 70 });
  confetti({ particleCount: 24, spread: 120, startVelocity: 20, scalar: 2, origin, colors: COLORS, shapes: [flake], flat: true, ticks: 260, zIndex: 70 });
  confetti({ particleCount: 30, spread: 120, startVelocity: 20, scalar: 0.8, origin, colors: COLORS, shapes: ["circle"], zIndex: 70 });
}
