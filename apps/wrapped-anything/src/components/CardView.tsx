import { createContext, useContext, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import type { DeckStats, Story, StoryCard } from "../../shared/api";
import { MONTH_NAMES, WEEKDAY_NAMES, dayNumOfIso } from "../lib/dates";
import { fmtDec, fmtInt, fmtIso, fmtMeasure, monthInitial } from "../lib/format";
import { useReducedMotion } from "../lib/hooks";
import { formatNumberView, resolveNumber } from "../lib/refs";
import { THEMES } from "../lib/themes";

const d = (ms: number): CSSProperties => ({ ["--d" as string]: ms });
const lang = (n: number) => (n === 1 ? "" : "s");

/** False while a card waits, mounted but hidden, for its turn. Count-ups start when it turns true. */
export const SlideActive = createContext(true);

export interface CardCtx {
  stats: DeckStats;
  story: Story;
  name: string | null;
}

function Kicker({ stats, extra }: { stats: DeckStats; extra?: string }) {
  return <p className="kicker reveal" style={d(0)}>{THEMES[stats.domain].name} · {stats.year}{extra ? ` · ${extra}` : ""}</p>;
}

function Title({ children, size = 8.4, delay = 120 }: { children: ReactNode; size?: number; delay?: number }) {
  return <h2 className="h-card reveal" style={{ ...d(delay), fontSize: `max(${Math.round(size * 2.9)}px, ${size}cqw)` }}>{children}</h2>;
}

function Body({ children, delay = 400 }: { children: ReactNode; delay?: number }) {
  return <p className="p-card reveal" style={d(delay)}>{children}</p>;
}

/** Big number that counts up. The animated text is hidden from assistive tech; the final value is read instead.
 *  The count writes straight to one text node (no React render per frame), over a hidden copy of the final
 *  value so the box never changes size while it counts. */
export function CountUp({ view, delay = 200, maxSize = 46 }: { view: ReturnType<typeof resolveNumber>; delay?: number; maxSize?: number }) {
  const reduced = useReducedMotion();
  const active = useContext(SlideActive);
  const target = view.value ?? 0;
  const final = formatNumberView(view, target);
  const live = useRef<HTMLSpanElement>(null);
  const counting = view.value !== null;
  useLayoutEffect(() => {
    const el = live.current;
    if (!el || !counting) return;
    const at = (n: number) => formatNumberView(view, view.decimals > 0 ? Math.round(n * 10 ** view.decimals) / 10 ** view.decimals : Math.round(n));
    if (reduced) { el.textContent = final; return; }
    el.textContent = at(0);
    if (!active) return;
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 1500);
      el.textContent = at(p === 1 ? target : target * (1 - Math.pow(2, -10 * p)) * (1 / (1 - Math.pow(2, -10))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [view, target, final, reduced, active, counting]);
  const len = final.length;
  let size: number;
  if (view.value === null) size = len <= 5 ? 26 : len <= 8 ? 19 : len <= 12 ? 13 : 9.5;
  else size = len <= 2 ? 46 : len === 3 ? 40 : len === 4 ? 34 : len === 5 ? 29 : len === 6 ? 25 : len === 7 ? 22 : len === 8 ? 19 : 16;
  size = Math.min(size, maxSize);
  return (
    <div className="reveal" style={d(delay)}>
      {/* Height cap too: the 9:16 desktop/tablet card is shorter relative to its width than a phone screen. */}
      <div className="big-num" style={{ fontSize: `min(${size}cqw, ${(size * 0.42).toFixed(1)}cqh)`, ...(view.value === null ? { lineHeight: 1, letterSpacing: "-.03em", textWrap: "balance" } : {}) }}>
        {counting ? (
          <span className="num-stack" aria-hidden="true"><span className="num-sizer">{final}</span><span className="num-live" ref={live} /></span>
        ) : (
          <span aria-hidden="true">{final}</span>
        )}
        <span className="sr-only">{final}</span>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ intro
function Intro({ ctx, card }: { ctx: CardCtx; card: StoryCard }) {
  const { stats } = ctx;
  return (
    <>
      <Kicker stats={stats} extra={ctx.name ? ctx.name : undefined} />
      <div className="flex flex-1 flex-col justify-center">
        <div className="reveal-fade big-num" style={{ ...d(150), fontSize: "34cqw", lineHeight: 0.9, letterSpacing: "-.045em" }} aria-hidden="true">
          {stats.year}
        </div>
        <hr className="rule reveal mt-[5cqw]" style={d(250)} />
        <div className="mt-[5cqw]"><Title size={9} delay={300}>{card.headline}</Title></div>
      </div>
      <Body delay={600}>{card.body}</Body>
    </>
  );
}

// ------------------------------------------------------------------ number
function NumberCard({ ctx, card }: { ctx: CardCtx; card: StoryCard }) {
  const view = useMemo(() => resolveNumber(ctx.stats, card.ref, card.pick), [ctx.stats, card.ref, card.pick]);
  return (
    <>
      <Kicker stats={ctx.stats} />
      <div className="flex flex-1 flex-col justify-center gap-[3cqw]">
        <CountUp view={view} />
        <p className="cap reveal" style={d(500)}>{view.caption}</p>
      </div>
      <Title size={6.8} delay={700}>{card.headline}</Title>
      <div className="mt-[3cqw]"><Body delay={850}>{card.body}</Body></div>
    </>
  );
}

// ------------------------------------------------------------------ top
function TopCard({ ctx, card }: { ctx: CardCtx; card: StoryCard }) {
  const { stats } = ctx;
  const rows = stats.top.slice(0, 7);
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <>
      <Kicker stats={stats} extra={stats.topName} />
      <div className="mt-[3cqw]"><Title size={7.4}>{card.headline}</Title></div>
      <ol className="mt-[4cqw] flex flex-col gap-[2cqw]" aria-label={`Top ${stats.topName ?? "picks"}`}>
        {rows.map((r, i) => (
          <li key={r.label + i} className="relative flex min-h-[11.4cqw] items-center overflow-hidden rounded-[2cqw]">
            <div className="absolute inset-0 hbar" style={{ ...d(250 + i * 90), width: `${Math.max(14, (r.count / max) * 100)}%`, background: i === 0 ? "var(--accent)" : "color-mix(in srgb, var(--accent) 13%, #fff)" }} aria-hidden="true" />
            <span className="reveal-fade relative flex w-full items-center gap-[3cqw] px-[3cqw] py-[1.4cqw]" style={d(400 + i * 90)}>
              <span className="font-display text-[6.2cqw] font-light tabular-nums" style={{ color: i === 0 ? "#fff" : "var(--accent)", minWidth: "5cqw" }}>{i + 1}</span>
              <span className="min-w-0 flex-1 text-[max(15px,4.8cqw)] font-medium leading-tight [overflow-wrap:anywhere]" style={{ color: i === 0 ? "#fff" : "var(--ink)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{r.label}</span>
              <span className="text-[max(13px,3.8cqw)] font-medium tabular-nums" style={{ color: i === 0 ? "#fff" : "var(--ink)" }}>{r.count}&times;</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-auto pt-[4cqw]"><Body delay={900}>{card.body}</Body></div>
    </>
  );
}

// ------------------------------------------------------------------ months
function MonthsCard({ ctx, card }: { ctx: CardCtx; card: StoryCard }) {
  const { stats } = ctx;
  const vals = stats.monthly;
  const max = Math.max(1, ...vals);
  const peak = vals.indexOf(Math.max(...vals));
  return (
    <>
      <Kicker stats={stats} />
      <div className="mt-[3cqw]"><Title size={7.4}>{card.headline}</Title></div>
      <div className="mt-[4cqw] flex flex-1 flex-col justify-center">
        <div role="img" aria-label={`${stats.unit.plural} per month: ${vals.map((v, i) => `${MONTH_NAMES[i]} ${v}`).join(", ")}`}>
          <div className="relative grid h-[min(74cqw,32cqh)] grid-cols-12 gap-[1.6cqw]" aria-hidden="true">
            {vals.map((v, i) => (
              <div key={i} className="bar-col">
                {i === peak && <span className="reveal-fade mb-[1.2cqw] font-display text-[5cqw] font-medium leading-none text-[color:var(--accent)]" style={d(1100)}>{fmtInt(v)}</span>}
                <div className="bar" data-peak={i === peak} style={{ ...d(150 + i * 60), height: `${Math.max(2.5, (v / max) * 100)}%`, minHeight: "1.2cqw" }} />
              </div>
            ))}
          </div>
          <div className="mt-[2cqw] grid grid-cols-12 gap-[1.6cqw] text-center text-[max(11px,3.4cqw)] font-medium" aria-hidden="true">
            {vals.map((_, i) => <span key={i} style={{ color: i === peak ? "var(--accent)" : "var(--ink-2)", fontWeight: i === peak ? 600 : 500 }}>{monthInitial(i)}</span>)}
          </div>
        </div>
        <p className="reveal mt-[4cqw] font-display text-[max(16px,5.2cqw)] font-medium" style={d(1000)}>
          {MONTH_NAMES[peak]}: {fmtInt(vals[peak]!)} {vals[peak] === 1 ? stats.unit.singular : stats.unit.plural}
        </p>
      </div>
      <Body delay={1100}>{card.body}</Body>
    </>
  );
}

// ------------------------------------------------------------------ rhythm
function HourRing({ hours }: { hours: number[] }) {
  const max = Math.max(1, ...hours);
  const peak = hours.indexOf(Math.max(...hours));
  const night = (h: number) => h >= 22 || h < 5;
  const label = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "am" : "pm"}`;
  return (
    <svg viewBox="-34 -20 268 240" className="mx-auto block w-[min(74cqw,30cqh)]" role="img" aria-label={`Activity by hour of day, peaking at ${label(peak)}`}>
      <circle cx="100" cy="100" r="50" fill="#f6efe0" />
      {hours.map((v, h) => {
        const len = 6 + (v / max) * 40;
        return (
          <g key={h} transform={`rotate(${h * 15} 100 100)`}>
            <rect className="ring-bar" x="97.5" y={100 - 56 - len} width="5" height={len} rx="2.5"
              fill={h === peak ? "var(--accent)" : night(h) ? "#85580e" : "color-mix(in srgb, var(--accent) 30%, #fff)"} style={d(200 + h * 35)} />
          </g>
        );
      })}
      <text x="100" y="98" textAnchor="middle" fill="#2a2420" fontSize="26" fontWeight="400" fontFamily="var(--font-display)">{label(peak)}</text>
      <text x="100" y="116" textAnchor="middle" fill="#4a3f37" fontSize="10.5">peak hour</text>
      {[[0, "12am", 100, -6, "middle"], [6, "6am", 210, 103, "start"], [12, "12pm", 100, 218, "middle"], [18, "6pm", -10, 103, "end"]].map(([h, t, x, y, a]) => (
        <text key={String(h)} x={Number(x)} y={Number(y)} textAnchor={a as "start"} fill="#4a3f37" fontSize="10" fontWeight="500">{String(t)}</text>
      ))}
    </svg>
  );
}

function WeekdayBars({ weekday, tall }: { weekday: number[]; tall: boolean }) {
  const max = Math.max(1, ...weekday);
  const peak = weekday.indexOf(Math.max(...weekday));
  return (
    <div role="img" aria-label={`By weekday: ${weekday.map((v, i) => `${WEEKDAY_NAMES[i]} ${v}`).join(", ")}`}>
      <div className="grid grid-cols-7 gap-[2.4cqw]" style={{ height: tall ? "min(58cqw,26cqh)" : "min(26cqw,12cqh)" }} aria-hidden="true">
        {weekday.map((v, i) => (
          <div key={i} className="bar-col">
            {i === peak && <span className="reveal-fade mb-[1cqw] font-display text-[4.4cqw] font-medium leading-none text-[color:var(--accent)]" style={d(1200)}>{fmtInt(v)}</span>}
            <div className="bar" data-peak={i === peak} style={{ ...d(300 + i * 70), height: `${Math.max(3, (v / max) * 100)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-[1.6cqw] grid grid-cols-7 gap-[2.4cqw] text-center text-[max(11px,3.5cqw)] font-medium" aria-hidden="true">
        {WEEKDAY_NAMES.map((n, i) => <span key={n} style={{ color: i === peak ? "var(--accent)" : "var(--ink-2)", fontWeight: i === peak ? 600 : 500 }}>{n.slice(0, 3)}</span>)}
      </div>
    </div>
  );
}

function RhythmCard({ ctx, card }: { ctx: CardCtx; card: StoryCard }) {
  const { stats } = ctx;
  return (
    <>
      <Kicker stats={stats} />
      <div className="mt-[3cqw]"><Title size={7.4}>{card.headline}</Title></div>
      <div className="mt-[3cqw] flex flex-1 flex-col justify-center gap-[5cqw]">
        {stats.hours && <HourRing hours={stats.hours} />}
        <WeekdayBars weekday={stats.weekday} tall={!stats.hours} />
      </div>
      <Body delay={1200}>{card.body}</Body>
    </>
  );
}

// ------------------------------------------------------------------ streak
const MONTH_DAYS = (year: number, m: number) => new Date(year, m + 1, 0).getDate();

function YearMatrix({ stats, span, kind }: { stats: DeckStats; span: { start: string; end: string }; kind: "streak" | "gap" }) {
  const a = dayNumOfIso(span.start), b = dayNumOfIso(span.end);
  let idx = 0;
  return (
    <div role="img" aria-label={`Calendar of ${stats.year} with the ${kind === "streak" ? "longest streak" : "longest break"} highlighted, ${fmtIso(span.start)} to ${fmtIso(span.end)}`}>
      <div className="flex flex-col gap-[min(1.5cqw,.8cqh)]" aria-hidden="true">
        {Array.from({ length: 12 }, (_, m) => (
          <div key={m} className="flex items-center gap-[1.2cqw]">
            <span className="w-[7.4cqw] shrink-0 text-[max(11px,3.3cqw)] font-medium leading-none text-[color:var(--ink-2)]">{MONTH_NAMES[m]!.slice(0, 3)}</span>
            <div className="grid flex-1 grid-cols-[repeat(31,minmax(0,1fr))] gap-[.35cqw]">
              {Array.from({ length: 31 }, (_, k) => {
                if (k + 1 > MONTH_DAYS(stats.year, m)) return <i key={k} />;
                const n = Math.round(Date.UTC(stats.year, m, k + 1) / 86400000);
                const on = n >= a && n <= b;
                const delay = on ? 500 + (idx++) * Math.min(40, 1600 / Math.max(1, b - a + 1)) : 0;
                return (
                  <i key={k} className={on ? "cell" : ""} style={{
                    height: "min(5cqw,2.05cqh)", borderRadius: "32%", ...(on ? d(delay) : {}),
                    background: on ? (kind === "streak" ? "var(--accent)" : "#85580e") : "#ece4d3",
                  }} />
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function StreakCard({ ctx, card }: { ctx: CardCtx; card: StoryCard }) {
  const { stats } = ctx;
  const gap = card.ref === "longestGap";
  const span = gap ? stats.longestGap : stats.longestStreak;
  const view = { prefix: "", value: span.days, decimals: 0, suffix: "", caption: "" };
  return (
    <>
      <Kicker stats={stats} extra={gap ? "the quiet stretch" : "the streak"} />
      <div className="mt-[3cqw]"><Title size={7.4}>{card.headline}</Title></div>
      <div className="mt-[3cqw] flex items-end gap-[3cqw]">
        <CountUp view={{ ...view }} delay={150} maxSize={32} />
        <div className="reveal pb-[1cqw]" style={d(400)}>
          <p className="cap">{gap ? `day${lang(span.days)} off` : `day${lang(span.days)} in a row`}</p>
          <p className="mt-[1cqw] text-[max(13px,3.9cqw)] font-medium text-[color:var(--ink-2)]">{fmtIso(span.start)} &rarr; {fmtIso(span.end)}</p>
        </div>
      </div>
      <div className="mt-[5cqw] flex-1"><YearMatrix stats={stats} span={span} kind={gap ? "gap" : "streak"} /></div>
      <div className="pt-[4cqw]"><Body delay={1000}>{card.body}</Body></div>
    </>
  );
}

// ------------------------------------------------------------------ highlight
const HL_CAPTION: Record<string, string> = {
  first: "The first one of the year", last: "The latest one", biggest: "The biggest of them all", longest: "The longest of them all",
  highestRated: "Your top-rated pick", lowestRated: "The one that let you down",
};

function HighlightCard({ ctx, card }: { ctx: CardCtx; card: StoryCard }) {
  const { stats } = ctx;
  const idx = Math.min(Math.max(0, Number.parseInt(card.pick ?? "0", 10) || 0), Math.max(0, stats.highlights.length - 1));
  const h = stats.highlights[idx];
  if (!h) return <NumberCard ctx={ctx} card={card} />;
  const rated = h.kind === "highestRated" || h.kind === "lowestRated";
  const len = h.label.length;
  const size = len <= 14 ? 12 : len <= 28 ? 9.6 : len <= 56 ? 7.6 : 6;
  return (
    <>
      <Kicker stats={stats} extra={h.kind.replace(/([A-Z])/g, " $1").toLowerCase()} />
      <div className="flex flex-1 flex-col justify-center">
        <p className="cap reveal" style={d(150)}>{HL_CAPTION[h.kind] ?? "A standout"}</p>
        <div aria-hidden="true" className="reveal-fade big-num" style={{ ...d(250), fontSize: "30cqw", height: "17cqw", marginTop: "4cqw", fontWeight: 400 }}>&ldquo;</div>
        <p className="font-display font-normal leading-[1.04] tracking-[-.02em] reveal [overflow-wrap:anywhere]" style={{ ...d(350), fontSize: `max(22px, ${size}cqw)`, textWrap: "balance" }}>{h.label}</p>
        <div className="reveal mt-[5cqw] flex flex-wrap items-center gap-[2.4cqw]" style={d(700)}>
          {h.value !== undefined && (
            <span className="rounded-full bg-[color:var(--accent)] px-[4cqw] py-[1.8cqw] font-display text-[max(15px,4.6cqw)] font-medium text-white">
              {rated ? `★ ${fmtDec(h.value, 1)}${stats.rating ? ` / ${stats.rating.max}` : ""}` : stats.measure ? fmtMeasure(h.value, stats.measure) : fmtDec(h.value)}
            </span>
          )}
          {h.date && <span className="rounded-full border-[1.5px] border-[color:var(--ink)] px-[4cqw] py-[1.5cqw] text-[max(13px,4cqw)] font-medium">{fmtIso(h.date, { year: true })}</span>}
        </div>
      </div>
      <Title size={6} delay={850}>{card.headline}</Title>
      <div className="mt-[3cqw]"><Body delay={950}>{card.body}</Body></div>
    </>
  );
}

// ------------------------------------------------------------------ persona
export function Badge({ name, size = "70cqw" }: { name: string; size?: string }) {
  const pts = useMemo(() => {
    const n = 24;
    return Array.from({ length: n * 2 }, (_, i) => {
      const r = i % 2 ? 91 : 100;
      const a = (i / (n * 2)) * Math.PI * 2;
      return `${(100 + Math.cos(a) * r).toFixed(1)},${(100 + Math.sin(a) * r).toFixed(1)}`;
    }).join(" ");
  }, []);
  const len = name.length;
  const fs = len <= 12 ? 10.5 : len <= 20 ? 8.6 : len <= 30 ? 7 : 5.6;
  return (
    <div className="badge-pop relative mx-auto" style={{ width: size, aspectRatio: "200 / 232" }}>
      <svg viewBox="0 0 200 232" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <defs>
          <linearGradient id="seal-a" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f3d98a" /><stop offset=".28" stopColor="#b8862b" /><stop offset=".52" stopColor="#e9c76b" /><stop offset=".78" stopColor="#9c6b1a" /><stop offset="1" stopColor="#d9b252" /></linearGradient>
          <linearGradient id="seal-b" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fbeab0" /><stop offset=".5" stopColor="#e6c25f" /><stop offset="1" stopColor="#f2d684" /></linearGradient>
        </defs>
        <path d="M70 150L52 226l24-13 14 18 14-70z" fill="#b3262e" />
        <path d="M130 150l18 76-24-13-14 18-14-70z" fill="#971f27" />
      </svg>
      <div className="badge-spin" aria-hidden="true">
        <svg viewBox="0 0 200 200" className="block h-full w-full">
          <polygon points={pts} fill="url(#seal-a)" stroke="#8a5a10" strokeWidth=".8" strokeLinejoin="round" />
        </svg>
      </div>
      <svg viewBox="0 0 200 232" className="absolute inset-0 h-full w-full" aria-hidden="true">
        <circle cx="100" cy="100" r="80" fill="url(#seal-a)" stroke="#8a5a10" strokeWidth=".8" />
        <circle cx="100" cy="100" r="72" fill="url(#seal-b)" stroke="#9c6b1a" strokeWidth="1.2" />
        <circle cx="100" cy="100" r="66" fill="none" stroke="#8a5a10" strokeWidth="1" strokeDasharray="1.5 3.5" strokeLinecap="round" />
      </svg>
      <div className="absolute inset-x-0 top-0 grid place-items-center px-[18%] text-center" style={{ height: "86.2%" }}>
        <span className="font-display font-medium leading-[1.02] tracking-[-.01em] text-[#2a1a04]" style={{ fontSize: `max(15px, ${fs}cqw)`, textWrap: "balance" }}>{name}</span>
      </div>
    </div>
  );
}

function PersonaCard({ ctx, card }: { ctx: CardCtx; card: StoryCard }) {
  const { stats, story } = ctx;
  return (
    <>
      <Kicker stats={stats} extra="your persona" />
      <div className="flex flex-1 flex-col justify-center gap-[4cqw]">
        <Badge name={story.persona.name} />
      </div>
      <Title size={6.4} delay={700}>{card.headline}</Title>
      <div className="mt-[3cqw]"><Body delay={850}>{card.body && card.body !== story.persona.line ? card.body : story.persona.line}</Body></div>
    </>
  );
}

export function CardView({ ctx, card }: { ctx: CardCtx; card: StoryCard }) {
  switch (card.kind) {
    case "intro": return <Intro ctx={ctx} card={card} />;
    case "number": return <NumberCard ctx={ctx} card={card} />;
    case "top": return ctx.stats.top.length ? <TopCard ctx={ctx} card={card} /> : <NumberCard ctx={ctx} card={card} />;
    case "months": return <MonthsCard ctx={ctx} card={card} />;
    case "rhythm": return <RhythmCard ctx={ctx} card={card} />;
    case "streak": return <StreakCard ctx={ctx} card={card} />;
    case "highlight": return <HighlightCard ctx={ctx} card={card} />;
    case "persona": return <PersonaCard ctx={ctx} card={card} />;
    default: return <NumberCard ctx={ctx} card={card} />;
  }
}
