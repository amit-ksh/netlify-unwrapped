import { useEffect, useState } from "react";

function parts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(total / 86400), hours: Math.floor((total % 86400) / 3600), minutes: Math.floor((total % 3600) / 60), seconds: total % 60 };
}

/** Ticks once a second. Calls `onDone` once when the target time arrives. */
export function Countdown({ to, onDone }: { to: string; onDone?: () => void }) {
  const target = new Date(to).getTime();
  const [now, setNow] = useState(() => Date.now());
  const done = now >= target;

  useEffect(() => {
    if (done) {
      onDone?.();
      return;
    }
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
    // onDone is intentionally not a dependency: it fires once when `done` flips.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  if (done) return <p className="font-display text-xl font-bold text-kicker">Unwrap day is here! 🎉</p>;
  const { days, hours, minutes, seconds } = parts(target - now);
  const cells: Array<[number, string]> = [
    [days, "days"],
    [hours, "hrs"],
    [minutes, "min"],
    [seconds, "sec"],
  ];
  return (
    <div role="timer" aria-label={`${days} days, ${hours} hours and ${minutes} minutes until unwrap day`} className="flex gap-2">
      {cells.map(([value, label]) => (
        <div key={label} className="uw-count">
          <b>{String(value).padStart(2, "0")}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}
