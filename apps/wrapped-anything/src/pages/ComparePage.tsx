import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { Link, useParams } from "react-router";
import type { CompareResponse, Deck } from "../../shared/api";
import { ErrorScreen } from "../components/ErrorScreen";
import { LoadingScreen } from "../components/LoadingScreen";
import { Page } from "../components/Shell";
import { PaperFill, TornSheet } from "../components/Paper";
import { ShareSheet } from "../components/ShareSheet";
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
  const [shareOpen, setShareOpen] = useState(false);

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

  const label = (d: Deck) => d.name || d.story.persona.name;
  const shareText = `${label(da)} vs ${label(db)} — who had the better ${da.stats.year} in ${t.name}?`;

  return (
    <Page>
      <div style={vars}>
        <p className="reveal eyebrow text-center">{t.name} · {da.stats.year}{da.stats.year !== db.stats.year ? ` vs ${db.stats.year}` : ""} · head to head</p>

        <section className="reveal relative mt-5 overflow-hidden rounded-[4px] p-3 shadow-[0_1px_2px_rgba(60,38,15,.3),0_14px_24px_-12px_rgba(60,38,15,.4)] sm:p-6" style={{ ...d(80), containerType: "inline-size" }} aria-labelledby="verdict-h">
          <PaperFill id={t.paper} tile={26} />
          <TornSheet seed={3}>
            <div className="px-5 pb-8 pt-3 sm:px-12 sm:pb-10">
              <p className="eyebrow">The verdict{verdict.fallback ? "" : " · by AI"}</p>
              <h1 id="verdict-h" className="mt-3 max-w-3xl font-display text-[clamp(2rem,6.4vw,4.2rem)] font-light leading-[1.04] tracking-[-.015em]">{verdict.headline}</h1>
              <hr className="rule mt-5" />
              <ul className="mt-5 grid max-w-3xl gap-3 text-lg leading-snug sm:text-xl">
                {verdict.lines.map((l, i) => (
                  <li key={i} className="flex gap-3"><span className="mt-[.6em] h-2 w-2 shrink-0 rotate-45" style={{ background: t.pop }} aria-hidden="true" /><span>{l}</span></li>
                ))}
              </ul>
            </div>
          </TornSheet>
        </section>

        <section className="mt-8 grid gap-5 md:grid-cols-2" aria-label="The two decks">
          {[[da, na, "a"], [db, nb, "b"]].map(([deck, nm, side]) => {
            const dk = deck as Deck;
            const score = side === "a" ? scoreA : scoreB;
            const win = side === "a" ? scoreA > scoreB : scoreB > scoreA;
            return (
              <TornSheet as="article" key={dk.slug} className="reveal" style={d(160)} seed={side === "a" ? 14 : 27}>
                <div className="flex flex-col px-5 pb-6 pt-3 sm:px-7">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="font-display text-3xl font-normal tracking-tight">{String(nm)}</h2>
                    <span className="rounded-full px-3.5 py-1.5 text-xs font-medium uppercase tracking-[.16em]" style={{ background: win ? t.accent : "transparent", color: win ? "#fff" : "var(--ink)", border: win ? "1.5px solid transparent" : "1.5px solid var(--ink)" }}>
                      {score} {score === 1 ? "win" : "wins"}
                    </span>
                  </div>
                  <p className="mt-4 font-display text-xl font-medium" style={{ color: side === "a" ? t.accent : "var(--gold-ink)" }}>{dk.story.persona.name}</p>
                  <p className="mt-1 muted">{dk.story.persona.line}</p>
                  <Link to={`/w/${dk.slug}`} className="link mt-2 inline-flex min-h-11 w-fit items-center gap-2">Watch {String(nm) === "You" ? "your" : "their"} deck &rarr;</Link>
                </div>
              </TornSheet>
            );
          })}
        </section>

        <TornSheet as="section" className="reveal mt-7" style={d(240)} seed={19} aria-labelledby="duel-h">
          <div className="px-4 pb-6 pt-3 sm:px-9">
            <h2 id="duel-h" className="sr-only">Stat duel</h2>
            <div className="mb-2 grid grid-cols-[1fr_auto_1fr] items-end gap-3 text-sm font-medium uppercase tracking-[.16em]">
              <span className="truncate" style={{ color: t.accent }}>{na}</span><span aria-hidden="true" className="muted">vs</span><span className="truncate text-right" style={{ color: "var(--gold-ink)" }}>{nb}</span>
            </div>
            <ul className="divide-y divide-[#e4dccb]">
              {rows.map((r, i) => {
                const max = Math.max(1e-9, r.av ?? 0, r.bv ?? 0);
                const wa = r.winner === "a", wb = r.winner === "b";
                return (
                  <li key={r.key} className="reveal py-4" style={d(300 + i * 50)}>
                    <p className="mb-2 text-center text-xs font-medium uppercase tracking-[.2em] muted">{r.label}</p>
                    <div className="grid grid-cols-2 gap-4">
                      <div className="min-w-0">
                        <p className={`font-display text-xl leading-tight [overflow-wrap:anywhere] sm:text-3xl ${wa ? "font-medium" : "font-light"}`}>
                          {r.a}{wa && <span className="ml-2 align-middle text-xs" style={{ color: t.accent }}><span className="sr-only">ahead</span><span aria-hidden="true">▲</span></span>}
                        </p>
                        {r.av !== undefined && <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#eee7d8]"><div className="hbar h-full" style={{ ...d(400 + i * 50), width: `${(r.av / max) * 100}%`, background: wa ? t.accent : "#b9ad99" }} /></div>}
                      </div>
                      <div className="min-w-0 text-right">
                        <p className={`font-display text-xl leading-tight [overflow-wrap:anywhere] sm:text-3xl ${wb ? "font-medium" : "font-light"}`}>
                          {wb && <span className="mr-2 align-middle text-xs" style={{ color: "var(--gold-ink)" }}><span className="sr-only">ahead</span><span aria-hidden="true">▲</span></span>}{r.b}
                        </p>
                        {r.bv !== undefined && <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#eee7d8]"><div className="ml-auto h-full rounded-full" style={{ width: `${(r.bv / max) * 100}%`, background: wb ? "#85580e" : "#b9ad99", transformOrigin: "right", animation: "growX .9s cubic-bezier(.2,.8,.2,1) both", animationDelay: `${400 + i * 50}ms` }} /></div>}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </TornSheet>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button type="button" className="btn btn-primary" onClick={() => setShareOpen(true)} aria-haspopup="dialog">Share</button>
          <Link to="/" className="btn btn-ghost">Make another</Link>
        </div>
      </div>
      <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} heading="Share this showdown" url={`${location.origin}/c/${a}/${b}`} text={shareText} title={verdict.headline}
        preview={{ kicker: `Head to head · ${t.name} · ${da.stats.year}`, title: `${label(da)} vs ${label(db)}`, line: verdict.headline, paper: t.paper }} />
    </Page>
  );
}
