import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { DOMAINS, type ColumnMapping, type Domain } from "../../shared/api";
import { Icon, Page } from "../components/Shell";
import { MakingScreen } from "../components/MakingScreen";
import { ApiClientError, createDeck, errorMessage, mapColumns, saveDeleteKey } from "../lib/api";
import { dayKey } from "../lib/dates";
import { fmtInt, fmtMeasure } from "../lib/format";
import { useTitle } from "../lib/hooks";
import { applyMapping, guessMapping } from "../lib/parse/mapped";
import type { Detected } from "../lib/parse/detect";
import { computeStats, defaultYear, yearsOf } from "../lib/stats";
import { useStore } from "../lib/store";
import { THEMES } from "../lib/themes";
import type { Parsed } from "../lib/types";

export function Read() {
  const { loaded } = useStore();
  if (!loaded) return <Navigate to="/" replace />;
  return <ReadInner detected={loaded} />;
}

type MapPhase = "idle" | "loading" | "ai" | "guess";

const DATE_FORMATS: [ColumnMapping["dateFormat"], string][] = [
  ["iso", "2026-03-14 (year first)"],
  ["dmy", "14/03/2026 (day first)"],
  ["mdy", "03/14/2026 (month first)"],
  ["ymd", "2026/03/14"],
  ["unix", "Unix timestamp"],
];

function ColSelect({ id, label, value, headers, optional, onChange, hint }: {
  id: string; label: string; value: string | undefined; headers: string[]; optional?: boolean; onChange: (v: string | undefined) => void; hint?: string;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      <select id={id} className="field" value={value && headers.includes(value) ? value : ""} onChange={(e) => onChange(e.target.value || undefined)}>
        {optional ? <option value="">(none)</option> : !value || !headers.includes(value) ? <option value="">Pick a column</option> : null}
        {headers.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
      {hint && <p className="mt-1 text-xs text-[color:var(--color-muted)]">{hint}</p>}
    </div>
  );
}

function ReadInner({ detected }: { detected: Detected }) {
  useTitle("Check your file");
  const nav = useNavigate();
  const { compareWith, setCompareWith, deckCache } = useStore();
  const table = detected.kind === "needs-mapping" ? detected.table : null;

  const [mapping, setMapping] = useState<ColumnMapping | null>(null);
  const [phase, setPhase] = useState<MapPhase>(table ? "loading" : "idle");
  const started = useRef(false);

  useEffect(() => {
    if (!table || started.current) return;
    started.current = true;
    const sample = table.records.slice(0, 5).map((r) => table.headers.map((h) => (r[h] ?? "").slice(0, 200)));
    mapColumns({ fileName: detected.fileName.slice(0, 120), headers: table.headers.slice(0, 60).map((h) => h.slice(0, 80)), sample })
      .then((res) => { setMapping(res.mapping); setPhase("ai"); })
      .catch(() => { setMapping(guessMapping(table)); setPhase("guess"); });
  }, [table, detected.fileName]);

  const parsed: Parsed | null = useMemo(() => {
    if (detected.kind === "parsed") return detected.parsed;
    return table && mapping ? applyMapping(table, mapping) : null;
  }, [detected, table, mapping]);

  const years = useMemo(() => (parsed ? yearsOf(parsed.rows) : []), [parsed]);
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => {
    if (!parsed) return;
    setYear((y) => (y !== null && years.some((x) => x.year === y) ? y : defaultYear(years)));
  }, [parsed, years]);

  const [name, setName] = useState("");
  const [making, setMaking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const theme = THEMES[parsed?.domain ?? "other"];

  const upd = (patch: Partial<ColumnMapping>) => setMapping((m) => (m ? { ...m, ...patch } : m));

  async function make() {
    if (!parsed || year === null) return;
    setError(null);
    let stats;
    try {
      stats = computeStats(parsed, parsed.rows, year);
    } catch (e) {
      setError(e instanceof Error ? e.message : "I could not work out the numbers.");
      return;
    }
    setMaking(true);
    const started = Date.now();
    try {
      const res = await createDeck({ name: name.trim() || undefined, stats });
      saveDeleteKey(res.slug, res.deleteKey);
      deckCache.set(res.slug, res.deck);
      // Let the loading screen be seen for a beat, even when the server is quick.
      const wait = 1600 - (Date.now() - started);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      const other = compareWith;
      setCompareWith(null);
      nav(other ? `/c/${other}/${res.slug}` : `/w/${res.slug}`);
    } catch (e) {
      setMaking(false);
      setError(errorMessage(e instanceof ApiClientError || e instanceof Error ? e : new Error("Something went wrong.")));
    }
  }

  if (making && parsed) return <MakingScreen domain={parsed.domain} plural={parsed.unit.plural} />;

  const headers = table?.headers ?? [];
  const canMake = !!parsed && parsed.rows.length > 0 && year !== null;
  const yearCount = years.find((y) => y.year === year)?.count ?? 0;

  return (
    <Page narrow>
      <div className="reveal">
        <Link to="/" className="inline-flex min-h-11 items-center text-sm font-semibold text-[color:var(--color-muted)] underline-offset-4 hover:text-white hover:underline">&larr; Choose a different file</Link>
        <h1 className="mt-4 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">Here is what I found</h1>
      </div>

      {compareWith && (
        <p className="reveal mt-5 rounded-2xl border border-[#7df3ff]/40 bg-[#7df3ff]/10 px-4 py-3 text-sm" role="status">
          After this you will land on the comparison with your friend&apos;s deck.
        </p>
      )}

      <section className="glass reveal mt-6 rounded-3xl p-5 sm:p-7" style={{ ["--d" as string]: 80 }} aria-live="polite">
        {phase === "loading" ? (
          <div className="flex items-center gap-4" role="status">
            <span className="h-9 w-9 shrink-0 rounded-full border-4 border-white/20 border-t-[#ffd166]" style={{ animation: "spin 0.9s linear infinite" }} aria-hidden="true" />
            <div>
              <p className="font-display text-xl font-bold">Reading your columns…</p>
              <p className="text-sm text-[color:var(--color-muted)]">An AI looks at the header row and five sample rows. Nothing else.</p>
            </div>
          </div>
        ) : parsed ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <span className="grid h-14 w-14 place-items-center rounded-2xl text-[#12082e]" style={{ background: `linear-gradient(135deg, ${theme.accent}, ${theme.pop})` }}>{Icon.check}</span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-2xl font-extrabold leading-tight">
                {detected.kind === "parsed" ? parsed.formatLabel : "Read by AI"}
              </p>
              {detected.kind !== "parsed" && mapping?.note && (
                <p className="mt-1 text-sm text-[color:var(--color-muted)]">{mapping.note}</p>
              )}
              <p className="truncate text-sm text-[color:var(--color-muted)]">{detected.fileName}</p>
            </div>
            <div className="basis-full sm:basis-auto sm:text-right">
              <p className="font-display text-4xl font-extrabold leading-none" style={{ color: theme.accent }}>{fmtInt(parsed.rows.length)}</p>
              <p className="text-sm text-[color:var(--color-muted)]">{parsed.rows.length === 1 ? parsed.unit.singular : parsed.unit.plural} found</p>
            </div>
          </div>
        ) : (
          <p>I could not make sense of this file.</p>
        )}
        {parsed && parsed.skipped > 0 && phase !== "loading" && (
          <p className="mt-3 text-sm text-[color:var(--color-muted)]">{fmtInt(parsed.skipped)} {parsed.skipped === 1 ? "row was" : "rows were"} left out ({detected.kind === "parsed" && parsed.source === "goodreads" ? "not on your read shelf or missing a date" : detected.kind === "parsed" && parsed.source === "spotify" ? "plays under 30 seconds" : "no usable date or amount"}).</p>
        )}
        {phase === "guess" && (
          <p className="mt-3 rounded-xl bg-amber-300/15 px-3 py-2 text-sm text-amber-100">The AI helper is unavailable right now, so this is a best guess from the column names. Please check the columns below.</p>
        )}
      </section>

      {table && mapping && phase !== "loading" && (
        <section className="glass reveal mt-5 rounded-3xl p-5 sm:p-7" style={{ ["--d" as string]: 140 }} aria-labelledby="map-h">
          <h2 id="map-h" className="font-display text-2xl font-extrabold">Is this how I should read it?</h2>
          <p className="mt-1 text-sm text-[color:var(--color-muted)]">{phase === "ai" ? "The AI picked these columns. Change any that look wrong." : "Pick the right columns."}</p>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <ColSelect id="m-date" label="Date column" value={mapping.date} headers={headers} onChange={(v) => v && upd({ date: v })} />
            <div>
              <label htmlFor="m-fmt" className="mb-1.5 block text-sm font-semibold">Date format</label>
              <select id="m-fmt" className="field" value={mapping.dateFormat} onChange={(e) => upd({ dateFormat: e.target.value as ColumnMapping["dateFormat"] })}>
                {DATE_FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <ColSelect id="m-label" label="Name of each row" value={mapping.label} headers={headers} onChange={(v) => v && upd({ label: v })} hint="A title, merchant, track or subject." />
            <ColSelect id="m-group" label="Group by (for the top list)" value={mapping.group} headers={headers} optional onChange={(v) => upd({ group: v })} />
            <ColSelect id="m-amt" label="Amount or quantity" value={mapping.measure?.column} headers={headers} optional
              onChange={(v) => upd({ measure: v ? { column: v, name: mapping.measure?.name ?? (mapping.domain === "spending" ? "spent" : "total"), unitLabel: mapping.measure?.unitLabel ?? "" } : undefined })} />
            {mapping.measure && (
              <div>
                <label htmlFor="m-sign" className="mb-1.5 block text-sm font-semibold">How are amounts stored?</label>
                <select id="m-sign" className="field" value={mapping.amountSign ?? "abs"} onChange={(e) => upd({ amountSign: e.target.value as ColumnMapping["amountSign"] })}>
                  <option value="positive">Spending is a positive number</option>
                  <option value="negative">Spending is a negative number</option>
                  <option value="abs">Ignore the sign</option>
                </select>
              </div>
            )}
          </div>

          <details className="mt-5">
            <summary className="cursor-pointer text-sm font-bold underline-offset-4 hover:underline">More options</summary>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="m-domain" className="mb-1.5 block text-sm font-semibold">This is about</label>
                <select id="m-domain" className="field" value={mapping.domain} onChange={(e) => upd({ domain: e.target.value as Domain })}>
                  {DOMAINS.map((d) => <option key={d} value={d}>{THEMES[d].name}</option>)}
                </select>
              </div>
              <ColSelect id="m-time" label="Time column" value={mapping.time} headers={headers} optional onChange={(v) => upd({ time: v })} hint="Only if the time is in its own column." />
              <div>
                <label htmlFor="m-unit1" className="mb-1.5 block text-sm font-semibold">One row is a…</label>
                <input id="m-unit1" className="field" value={mapping.unit.singular} maxLength={30} onChange={(e) => upd({ unit: { ...mapping.unit, singular: e.target.value } })} />
              </div>
              <div>
                <label htmlFor="m-unit2" className="mb-1.5 block text-sm font-semibold">Many rows are…</label>
                <input id="m-unit2" className="field" value={mapping.unit.plural} maxLength={30} onChange={(e) => upd({ unit: { ...mapping.unit, plural: e.target.value } })} />
              </div>
              {mapping.measure && (
                <>
                  <div>
                    <label htmlFor="m-mname" className="mb-1.5 block text-sm font-semibold">What the amount measures</label>
                    <input id="m-mname" className="field" value={mapping.measure.name} maxLength={30} onChange={(e) => upd({ measure: { ...mapping.measure!, name: e.target.value } })} />
                  </div>
                  <div>
                    <label htmlFor="m-munit" className="mb-1.5 block text-sm font-semibold">Unit or currency symbol</label>
                    <input id="m-munit" className="field" value={mapping.measure.unitLabel} maxLength={12} onChange={(e) => upd({ measure: { ...mapping.measure!, unitLabel: e.target.value } })} />
                  </div>
                </>
              )}
              <ColSelect id="m-rating" label="Rating column" value={mapping.rating?.column} headers={headers} optional
                onChange={(v) => upd({ rating: v ? { column: v, max: mapping.rating?.max ?? 5 } : undefined })} />
              {mapping.group && (
                <div>
                  <label htmlFor="m-gname" className="mb-1.5 block text-sm font-semibold">Group is called</label>
                  <input id="m-gname" className="field" value={mapping.groupName ?? ""} maxLength={30} placeholder="e.g. merchants" onChange={(e) => upd({ groupName: e.target.value || undefined })} />
                </div>
              )}
            </div>
          </details>

          {parsed && parsed.rows.length > 0 && (
            <div className="mt-6 overflow-x-auto rounded-2xl border border-white/15">
              <table className="w-full min-w-[22rem] text-left text-sm">
                <caption className="sr-only">Preview of the first rows as I will read them</caption>
                <thead className="bg-white/8 text-xs uppercase tracking-wider text-[color:var(--color-muted)]">
                  <tr><th scope="col" className="px-3 py-2">Date</th><th scope="col" className="px-3 py-2">Name</th><th scope="col" className="px-3 py-2 text-right">Amount</th></tr>
                </thead>
                <tbody>
                  {parsed.rows.slice(0, 4).map((r, i) => (
                    <tr key={i} className="border-t border-white/10">
                      <td className="whitespace-nowrap px-3 py-2">{dayKey(r.date)}</td>
                      <td className="max-w-[14rem] truncate px-3 py-2">{r.label}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{r.measure !== undefined && parsed.measure ? fmtMeasure(r.measure, parsed.measure) : "–"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {parsed && parsed.rows.length === 0 && (
            <p className="mt-5 rounded-xl bg-red-500/15 px-4 py-3 text-sm text-red-100">With these settings I could not read a single row. Check the date column and the date format.</p>
          )}
        </section>
      )}

      {parsed && parsed.rows.length > 0 && (
        <section className="glass reveal mt-5 rounded-3xl p-5 sm:p-7" style={{ ["--d" as string]: 200 }} aria-labelledby="year-h">
          <h2 id="year-h" className="font-display text-2xl font-extrabold">Which year?</h2>
          <div className="mt-4 flex flex-wrap gap-2.5" role="group" aria-label="Year">
            {years.slice(0, 8).map((y) => (
              <button key={y.year} type="button" className="pill" aria-pressed={y.year === year} onClick={() => setYear(y.year)}>
                {y.year} <span className="opacity-75">· {fmtInt(y.count)}</span>
              </button>
            ))}
          </div>

          <div className="mt-6">
            <label htmlFor="deck-name" className="mb-1.5 block text-sm font-semibold">Your name (optional)</label>
            <input id="deck-name" className="field sm:max-w-sm" value={name} maxLength={40} placeholder="Shown as “Asha’s 2026 in Books”" onChange={(e) => setName(e.target.value)} autoComplete="given-name" />
          </div>

          <div role="alert">{error && <p className="mt-5 rounded-xl border border-red-300/40 bg-red-500/15 px-4 py-3 text-sm font-medium text-red-100">{error}</p>}</div>

          <div className="mt-7 flex flex-wrap items-center gap-4">
            <button type="button" className="btn btn-primary text-lg" disabled={!canMake} onClick={make}>
              Make my Wrapped
            </button>
            <p className="flex items-center gap-2 text-sm text-[color:var(--color-muted)]">{Icon.lock} {fmtInt(yearCount)} {yearCount === 1 ? parsed.unit.singular : parsed.unit.plural} summarised on your device. Only the totals are sent.</p>
          </div>
        </section>
      )}
    </Page>
  );
}
