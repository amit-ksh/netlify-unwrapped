import { useEffect, useState } from "react";
import { pageTitle } from "./format";

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

export function useTitle(...parts: string[]) {
  const t = pageTitle(parts.filter(Boolean));
  useEffect(() => { document.title = t; }, [t]);
}

/** Animated number: eases from 0 to `to` once `run` is true. Returns the final value under reduced motion. */
export function useCountUp(to: number, run: boolean, reduced: boolean, ms = 1400): number {
  const [v, setV] = useState(reduced ? to : 0);
  useEffect(() => {
    if (reduced || !run) { setV(to); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(to * (1 - Math.pow(2, -10 * p)) * (p === 1 ? 1 : 1 / (1 - Math.pow(2, -10))));
      if (p < 1) raf = requestAnimationFrame(tick);
      else setV(to);
    };
    setV(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, run, reduced, ms]);
  return v;
}
