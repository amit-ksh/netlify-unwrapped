import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { Link, useParams } from "react-router";
import type { CompareResponse, Deck } from "../../shared/api";
import { ErrorScreen } from "../components/ErrorScreen";
import { LoadingScreen } from "../components/LoadingScreen";
import { Page } from "../components/Shell";
import { compareDecks, errorMessage, getDeleteKey } from "../lib/api";
import { MONTH_NAMES } from "../lib/dates";
import { fmtDec, fmtExtra, fmtInt, fmtMeasure } from "../lib/format";
import { useTitle } from "../lib/hooks";
import { THEMES, themeVars } from "../lib/themes";

interface Row { key: string; label: string; a: string; b: string; av?: number; bv?: number; winner: "a" | "b" | "tie" | "none" }

function duel(label: string, key: string, a: number, b: number, fa: string, fb: string, lowerWins = false): Row {
  const winner = a === b ? "tie" : (a > b) !== lowerWins ? "a" : "b";
  return { key, label, a: fa, b: fb, av: a, bv: b, winner };
}

function buildRows(a: Deck, b: Deck): Row[] {
  const sa = a.stats, sb = b.stats;
  const rows: Row[] = [];
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  rows.push(duel(cap(sa.unit.plural), "count", sa.count, sb.count, fmtInt(sa.count), fmtInt(sb.count)));
  rows.push(duel("Active days", "active", sa.activeDays, sb.activeDays, fmtInt(sa.activeDays), fmtInt(sb.activeDays)));
  if (sa.measure && sb.measure) rows.push(duel(cap(sa.measure.name), "measure", sa.measure.total, sb.measure.total, fmtMeasure(sa.measure.total, sa.measure), fmtMeasure(sb.measure.total, sb.measure)));
  rows.push(duel("Longest streak", "streak", sa.longestStreak.days, sb.longestStreak.days, `${sa.longestStreak.days} days`, `${sb.longestStreak.days} days`));
  rows.push(duel("Longest break", "gap", sa.longestGap.days, sb.longestGap.days, `${sa.longestGap.days} days`, `${sb.longestGap.days} days`, true));
  rows.push(duel("Busiest day", "busy", sa.busiestDay.count, sb.busiestDay.count, `${sa.busiestDay.count} in a day`, `${sb.busiestDay.count} in a day`));
  if (sa.rating && sb.rating) rows.push(duel("Average rating", "rating", sa.rating.avg / sa.rating.max, sb.rating.avg / sb.rating.max, `${fmtDec(sa.rating.avg, 2)} / ${sa.rating.max}`, `${fmtDec(sb.rating.avg, 2)} / ${sb.rating.max}`));
  const pm = (s: Deck["stats"]) => MONTH_NAMES[s.monthly.indexOf(Math.max(...s.monthly))]!;
  rows.push({ key: "month", label: "Peak month", a: pm(sa), b: pm(sb), winner: "none" });
  if (sa.top[0] && sb.top[0]) rows.push({ key: "top", label: `Top ${sa.topName ?? "pick"}`, a: sa.top[0].label, b: sb.top[0].label, winner: "none" });
  for (const e of sa.extras) {
    const f = sb.extras.find((x) => x.key === e.key);
    if (!f || typeof e.value !== "number" || typeof f.value !== "number" || rows.length >= 14) continue;
    rows.push({ key: `x-${e.key}`, label: e.label.charAt(0).toUpperCase() + e.label.slice(1), a: fmtExtra(e, sa), b: fmtExtra(f, sb), av: e.value, bv: f.value, winner: "none" });
  }
  return rows;
}

export function ComparePage() {
  const { a = "", b = "" } = useParams();
  const [data, setData] = useState<CompareResponse | null>(null);
  const [err, setErr] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);
  const [copied, setCopied] = useState(false);

  const load = useCallback(() => {
    setErr(null); setData(null);
    let live = true;
    compareDecks(a, b).then((r) => { if (live) setData(r); }, (e) => { if (live) setErr(e); });
    return () => { live = false; };
  }, [a, b]);
  useEffect(() => load(), [load, attempt]);
  useTitle(data ? data.verdict.headline : "Head to head");

  if (err) {
    const code = (err as { code?: string }).code;
    return <ErrorScreen title={code === "different_domains" ? "Apples and oranges" : "Could not compare these decks"} message={errorMessage(err)} onRetry={code === "different_domains" || code === "not_found" ? undefined : () => setAttempt((x) => x + 1)} />;
  }
  if (!data) return <LoadingScreen label="Settling the score" />;

  const { a: da, b: db, verdict } = data;
  const t = THEMES[da.stats.domain];
  const owned = (d: Deck) => getDeleteKey(d.slug) !== null;
  const nameOf = (d: Deck, other: Deck, side: "A" | "B") => d.name || (owned(d) ? "You" : owned(other) ? "Your friend" : `Player ${side}`);
  const na = nameOf(da, db, "A"), nb = nameOf(db, da, "B");
  const rows = buildRows(da, db);
  const scoreA = rows.filter((r) => r.winner === "a").length, scoreB = rows.filter((r) => r.winner === "b").length;
  const vars = themeVars(da.stats.domain) as CSSProperties;
  const d = (ms: number): CSSProperties => ({ ["--d" as string]: ms });

  const copy = async () => {
    try { await navigator.clipboard.writeText(location.href); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* ignore */ }
  };

  return (
    <Page>
      <div style={vars}>
        <p className="reveal text-xs font-bold uppercase tracking-[.16em]" style={{ color: t.accent }}>{t.name} · {da.stats.year}{da.stats.year !== db.stats.year ? ` vs ${db.stats.year}` : ""} · head to head</p>

        <section className="reveal relative mt-4 overflow-hidden rounded-[2rem] p-7 sm:p-12" style={{ ...d(80), background: `linear-gradient(150deg, ${t.a}, ${t.b} 55%, ${t.c})` }} aria-labelledby="verdict-h">
          <div className="deck-blob" style={{ width: "30rem", height: "30rem", right: "-8rem", top: "-10rem", background: `radial-gradient(circle, ${t.accent}55, transparent 68%)` }} aria-hidden="true" />
          <div className="deck-grain" aria-hidden="true" />
          <p className="relative text-xs font-bold uppercase tracking-[.18em]" style={{ color: t.accent }}>The verdict{verdict.fallback ? "" : " · by AI"}</p>
          <h1 id="verdict-h" className="relative mt-3 max-w-3xl font-display text-[clamp(2.2rem,7vw,4.6rem)] font-extrabold leading-[1] tracking-[-.03em]">{verdict.headline}</h1>
          <ul className="relative mt-6 grid max-w-3xl gap-3 text-lg leading-snug sm:text-xl">
            {verdict.lines.map((l, i) => (
              <li key={i} className="flex gap-3"><span className="mt-2.5 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: t.accent }} aria-hidden="true" /><span>{l}</span></li>
            ))}
          </ul>
        </section>

        <section className="mt-8 grid gap-4 md:grid-cols-2" aria-label="The two decks">
          {[[da, na, "a"], [db, nb, "b"]].map(([deck, nm, side]) => {
            const dk = deck as Deck;
            const win = (side === "a" ? scoreA > scoreB : scoreB > scoreA);
            return (
              <article key={dk.slug} className="glass reveal flex flex-col rounded-3xl p-6" style={d(160)}>
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display text-3xl font-extrabold tracking-tight">{String(nm)}</h2>
                  <span className="rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider" style={{ background: win ? t.accent : "rgba(255,255,255,.12)", color: win ? "#12082e" : "#fff" }}>
                    {side === "a" ? scoreA : scoreB} {side === "a" ? (scoreA === 1 ? "win" : "wins") : (scoreB === 1 ? "win" : "wins")}
                  </span>
                </div>
                <p className="mt-4 font-display text-xl font-bold" style={{ color: t.pop }}>{dk.story.persona.name}</p>
                <p className="mt-1 text-[color:var(--color-muted)]">{dk.story.persona.line}</p>
                <Link to={`/w/${dk.slug}`} className="mt-3 inline-flex min-h-11 w-fit items-center gap-2 font-bold underline decoration-2 underline-offset-4">Watch {String(nm) === "You" ? "your" : "their"} deck &rarr;</Link>
              </article>
            );
          })}
        </section>

        <section className="glass reveal mt-6 rounded-3xl p-4 sm:p-8" style={d(240)} aria-labelledby="duel-h">
          <h2 id="duel-h" className="sr-only">Stat duel</h2>
          <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-end gap-3 text-sm font-bold uppercase tracking-wider">
            <span className="truncate" style={{ color: t.accent }}>{na}</span><span aria-hidden="true" className="opacity-60">vs</span><span className="truncate text-right" style={{ color: t.pop }}>{nb}</span>
          </div>
          <ul className="divide-y divide-white/10">
            {rows.map((r, i) => {
              const max = Math.max(1e-9, r.av ?? 0, r.bv ?? 0);
              const wa = r.winner === "a", wb = r.winner === "b";
              return (
                <li key={r.key} className="reveal py-4" style={d(300 + i * 50)}>
                  <p className="mb-2 text-center text-xs font-bold uppercase tracking-[.14em] text-[color:var(--color-muted)]">{r.label}</p>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="min-w-0">
                      <p className="font-display text-xl font-extrabold leading-tight [overflow-wrap:anywhere] sm:text-3xl" style={{ color: wa ? t.accent : "#fff" }}>
                        {r.a}{wa && <span className="ml-2 align-middle text-xs font-bold uppercase tracking-wider"><span className="sr-only">ahead</span><span aria-hidden="true">▲</span></span>}
                      </p>
                      {r.av !== undefined && <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white/10"><div className="hbar h-full" style={{ ...d(400 + i * 50), width: `${(r.av / max) * 100}%`, background: wa ? t.accent : "rgba(255,255,255,.55)", marginLeft: 0 }} /></div>}
                    </div>
                    <div className="min-w-0 text-right">
                      <p className="font-display text-xl font-extrabold leading-tight [overflow-wrap:anywhere] sm:text-3xl" style={{ color: wb ? t.pop : "#fff" }}>
                        {wb && <span className="mr-2 align-middle text-xs font-bold uppercase tracking-wider"><span className="sr-only">ahead</span><span aria-hidden="true">▲</span></span>}{r.b}
                      </p>
                      {r.bv !== undefined && <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full ml-auto" style={{ width: `${(r.bv / max) * 100}%`, background: wb ? t.pop : "rgba(255,255,255,.55)", transformOrigin: "right", animation: "growX .9s cubic-bezier(.2,.8,.2,1) both", animationDelay: `${400 + i * 50}ms` }} /></div>}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-primary" onClick={copy}>{copied ? "Link copied" : "Copy this comparison link"}</button>
          <Link to="/" className="btn btn-ghost">Make another Wrapped</Link>
          <span role="status" className="sr-only">{copied ? "Link copied to your clipboard" : ""}</span>
        </div>
      </div>
    </Page>
  );
}
