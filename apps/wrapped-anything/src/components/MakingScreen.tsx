import { useEffect, useState } from "react";
import type { Domain } from "../../shared/api";
import { useReducedMotion, useTitle } from "../lib/hooks";
import { THEMES } from "../lib/themes";

export function MakingScreen({ domain, plural }: { domain: Domain; plural: string }) {
  useTitle("Making your Wrapped");
  const t = THEMES[domain];
  const reduced = useReducedMotion();
  const lines = [
    `Counting your ${plural}…`,
    "Hunting for your longest streak…",
    "Finding the day you went all in…",
    "Asking the AI to name your persona…",
    "Double-checking every number…",
    "Teaching it to be funny (but kind)…",
    "Polishing the cards…",
  ];
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((x) => Math.min(x + 1, lines.length - 1)), 1700);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fixed inset-0 grid place-items-center overflow-hidden px-6 text-center text-white" style={{ background: `linear-gradient(160deg, ${t.a}, ${t.b} 55%, ${t.c})` }}>
      <div className="deck-blob" style={{ width: "60vmax", height: "60vmax", left: "-20vmax", top: "-15vmax", background: `radial-gradient(circle, ${t.accent}55, transparent 65%)`, animationDuration: "9s" }} aria-hidden="true" />
      <div className="deck-blob" style={{ width: "50vmax", height: "50vmax", right: "-18vmax", bottom: "-14vmax", background: `radial-gradient(circle, ${t.pop}55, transparent 65%)`, animationDuration: "11s" }} aria-hidden="true" />
      <div className="deck-grain" aria-hidden="true" />
      <div className="relative max-w-md" role="status" aria-live="polite">
        <div className="mx-auto mb-10 grid h-32 w-32 place-items-center" aria-hidden="true">
          <svg viewBox="0 0 120 120" className="h-full w-full" style={reduced ? undefined : { animation: "spin 6s linear infinite" }}>
            {Array.from({ length: 24 }, (_, k) => (
              <rect key={k} x="57" y="4" width="6" height={k % 3 === 0 ? 24 : 14} rx="3" fill={k % 2 ? t.accent : t.pop} transform={`rotate(${k * 15} 60 60)`} opacity={0.35 + (k / 24) * 0.65} />
            ))}
          </svg>
        </div>
        <h1 className="font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">Making your {t.name === "Anything" ? "Wrapped" : t.name + " Wrapped"}</h1>
        <p key={i} className="mt-5 text-xl font-medium text-white/90" style={reduced ? undefined : { animation: "rise .5s ease both" }}>{lines[i]}</p>
        <p className="mt-8 text-sm text-white/75">This takes a few seconds. Please keep this tab open.</p>
      </div>
    </div>
  );
}
