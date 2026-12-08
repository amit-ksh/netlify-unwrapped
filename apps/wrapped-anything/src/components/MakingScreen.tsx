import { useEffect, useState } from "react";
import type { Domain } from "../../shared/api";
import { useReducedMotion, useTitle } from "../lib/hooks";
import { THEMES } from "../lib/themes";
import { PaperFill, TornSheet } from "./Paper";

export function MakingScreen({ domain, plural }: { domain: Domain; plural: string }) {
  useTitle("Making your Wrapped");
  const t = THEMES[domain];
  const reduced = useReducedMotion();
  const lines = [
    `Counting your ${plural}…`,
    "Hunting for your longest streak…",
    "Finding your busiest day…",
    "Naming your persona…",
    "Double-checking every number…",
    "Polishing the cards…",
  ];
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((x) => Math.min(x + 1, lines.length - 1)), 1700);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className="fixed inset-0 grid place-items-center overflow-hidden px-5" style={{ containerType: "size" }}>
      <PaperFill id={t.paper} tile={22} />
      <TornSheet className="w-full max-w-md" seed={5}>
        <div className="px-6 pb-10 pt-6 text-center" role="status" aria-live="polite">
          <div className="mx-auto mb-6 grid h-24 w-24 place-items-center" aria-hidden="true">
            <svg viewBox="0 0 120 120" className="h-full w-full" style={reduced ? undefined : { animation: "spin 7s linear infinite" }}>
              <defs><linearGradient id="mk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7a5210" /><stop offset=".5" stopColor="#c9983a" /><stop offset="1" stopColor="#8a5a10" /></linearGradient></defs>
              {Array.from({ length: 16 }, (_, k) => (
                <rect key={k} x="57.5" y="6" width="5" height={k % 2 ? 14 : 22} rx="2.5" fill="url(#mk)" transform={`rotate(${k * 22.5} 60 60)`} opacity={0.3 + (k / 16) * 0.7} />
              ))}
            </svg>
          </div>
          <h1 className="foil-flat font-display text-[2rem] font-light leading-tight sm:text-4xl">making your wrapped</h1>
          <p key={i} className="mt-4 min-h-[1.6em] text-lg muted" style={reduced ? undefined : { animation: "rise .5s ease both" }}>{lines[i]}</p>
        </div>
      </TornSheet>
    </div>
  );
}
