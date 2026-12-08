import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router";
import { DOMAINS, type ColumnMapping, type Domain } from "../../shared/api";
import { Icon, Page } from "../components/Shell";
import { TornSheet } from "../components/Paper";
import { MakingScreen } from "../components/MakingScreen";
import { ApiClientError, createDeck, errorMessage, mapColumns, saveDeleteKey } from "../lib/api";
import { dayKey } from "../lib/dates";
import { fmtInt, fmtMeasure } from "../lib/format";
import { useTitle } from "../lib/hooks";
import { applyMapping, guessMapping } from "../lib/parse/mapped";
import type { Detected } from "../lib/parse/detect";
import { computeStats, defaultYear, totalOf, yearsOf } from "../lib/stats";
import { PROVIDERS } from "../lib/providers";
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
      <label htmlFor={id} className="label">{label}</label>
      <select id={id} className="field" value={value && headers.includes(value) ? value : ""} onChange={(e) => onChange(e.target.value || undefined)}>
        {optional ? <option value="">(none)</option> : !value || !headers.includes(value) ? <option value="">Pick a column</option> : null}
        {headers.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
      {hint && <p className="mt-1 text-xs muted">{hint}</p>}
    </div>
  );
}

function ReadInner({ detected }: { detected: Detected }) {
  useTitle(detected.kind === "parsed" && detected.parsed.connect ? "Check your account" : "Check your file");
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

  const years = useMemo(() => (parsed ? yearsOf(parsed.rows, parsed) : []), [parsed]);
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => {
    if (!parsed) return;
    setYear((y) => (y !== null && years.some((x) => x.year === y) ? y : defaultYear(years)));
  }, [parsed, years]);

  const conn = parsed?.connect;
  const [name, setName] = useState("");
  const nameFor = useRef<string | null>(null);
  // Prefill the name from the provider profile once, first name only; never overwrite what the user typed.
  useEffect(() => {
    const key = conn ? `${conn.provider}:${conn.username}` : null;
    if (!conn || nameFor.current === key) return;
    nameFor.current = key;
    const first = conn.displayName?.trim().split(/\s+/)[0]?.slice(0, 40);
    if (first) setName((n) => n || first);
  }, [conn]);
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
  const foundCount = parsed ? totalOf(parsed, parsed.rows) : 0;
  const canMake = !!parsed && parsed.rows.length > 0 && year !== null;
  const yearCount = years.find((y) => y.year === year)?.count ?? 0;

  return (
    <Page narrow>
      <div className="reveal">
        <Link to="/" className="link inline-flex min-h-11 items-center text-sm">&larr; {conn ? "Choose something else" : "Choose a different file"}</Link>
        <h1 className="mt-2 font-display text-[2.1rem] font-light leading-tight sm:text-5xl">
          {conn ? <>Your {PROVIDERS[conn.provider].name}, </> : "Your file, "}<span className="foil-flat font-normal">{conn ? "fetched" : "read"}</span>
        </h1>
      </div>

      {compareWith && (
        <p className="reveal notice notice-note mt-4" role="status">You will land on the comparison with your friend&apos;s deck.</p>
      )}

      <TornSheet className="reveal mt-7" style={{ ["--d" as string]: 80 }} seed={13} aria-live="polite">
        <div className="px-5 pb-6 pt-3 sm:px-8">
          {phase === "loading" ? (
            <div className="flex items-center gap-4" role="status">
              <span className="h-9 w-9 shrink-0 rounded-full border-4 border-[#e4dccb] border-t-[#b8862b]" style={{ animation: "spin 0.9s linear infinite" }} aria-hidden="true" />
              <p className="font-display text-xl">Reading your columns…</p>
            </div>
          ) : parsed ? (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <span className="grid h-12 w-12 place-items-center rounded-full text-white" style={{ background: theme.accent }}>{Icon.check}</span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-2xl font-normal leading-tight">
                  {detected.kind === "parsed" ? parsed.formatLabel : "Read by AI"}
                </p>
                {detected.kind !== "parsed" && mapping?.note && (
                  <p className="mt-1 text-sm muted">{mapping.note}</p>
                )}
                {conn ? (
                  <p className="mt-1.5">
                    <span className="provider-badge">{PROVIDERS[conn.provider].icon}<span className="truncate">@{conn.username}</span></span>
                  </p>
                ) : (
                  <p className="truncate text-sm muted">{detected.fileName}</p>
                )}
              </div>
              <div className="basis-full sm:basis-auto sm:text-right">
                <p className="big-num text-5xl">{fmtInt(foundCount)}</p>
                <p className="text-sm muted">{foundCount === 1 ? parsed.unit.singular : parsed.unit.plural} found</p>
              </div>
            </div>
          ) : (
            <p>I could not make sense of this file.</p>
          )}
          {conn && (conn.partial || conn.note) && (
            <p className="notice notice-note mt-4" role="note">{conn.note ?? "Some activity was left out because the provider limits what we can fetch."}</p>
          )}
          {parsed && !conn && parsed.skipped > 0 && phase !== "loading" && (
            <p className="mt-3 text-sm muted">{fmtInt(parsed.skipped)} {parsed.skipped === 1 ? "row was" : "rows were"} left out ({detected.kind === "parsed" && parsed.source === "goodreads" ? "not on your read shelf or missing a date" : detected.kind === "parsed" && parsed.source === "spotify" ? "plays under 30 seconds" : "no usable date or amount"}).</p>
          )}
          {phase === "guess" && (
            <p className="notice notice-note mt-3">Best guess from the column names. Please check the columns below.</p>
          )}
        </div>
      </TornSheet>

      {table && mapping && phase !== "loading" && (
        <TornSheet as="section" className="reveal mt-6" style={{ ["--d" as string]: 140 }} seed={21} aria-labelledby="map-h">
          <div className="px-5 pb-7 pt-3 sm:px-8">
            <h2 id="map-h" className="font-display text-2xl font-normal">Columns</h2>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <ColSelect id="m-date" label="Date column" value={mapping.date} headers={headers} onChange={(v) => v && upd({ date: v })} />
              <div>
                <label htmlFor="m-fmt" className="label">Date format</label>
                <select id="m-fmt" className="field" value={mapping.dateFormat} onChange={(e) => upd({ dateFormat: e.target.value as ColumnMapping["dateFormat"] })}>
                  {DATE_FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
              <ColSelect id="m-label" label="Name of each row" value={mapping.label} headers={headers} onChange={(v) => v && upd({ label: v })} />
              <ColSelect id="m-group" label="Group by" value={mapping.group} headers={headers} optional onChange={(v) => upd({ group: v })} />
              <ColSelect id="m-amt" label="Amount or quantity" value={mapping.measure?.column} headers={headers} optional
                onChange={(v) => upd({ measure: v ? { column: v, name: mapping.measure?.name ?? (mapping.domain === "spending" ? "spent" : "total"), unitLabel: mapping.measure?.unitLabel ?? "" } : undefined })} />
              {mapping.measure && (
                <div>
                  <label htmlFor="m-sign" className="label">Amounts are stored as</label>
                  <select id="m-sign" className="field" value={mapping.amountSign ?? "abs"} onChange={(e) => upd({ amountSign: e.target.value as ColumnMapping["amountSign"] })}>
                    <option value="positive">Spending is a positive number</option>
                    <option value="negative">Spending is a negative number</option>
                    <option value="abs">Ignore the sign</option>
                  </select>
                </div>
              )}
            </div>

            <details className="mt-5">
              <summary className="link inline-flex min-h-11 cursor-pointer items-center text-sm">More options</summary>
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="m-domain" className="label">This is about</label>
                  <select id="m-domain" className="field" value={mapping.domain} onChange={(e) => upd({ domain: e.target.value as Domain })}>
                    {DOMAINS.map((dm) => <option key={dm} value={dm}>{THEMES[dm].name}</option>)}
                  </select>
                </div>
                <ColSelect id="m-time" label="Time column" value={mapping.time} headers={headers} optional onChange={(v) => upd({ time: v })} />
                <div>
                  <label htmlFor="m-unit1" className="label">One row is a…</label>
                  <input id="m-unit1" className="field" value={mapping.unit.singular} maxLength={30} onChange={(e) => upd({ unit: { ...mapping.unit, singular: e.target.value } })} />
                </div>
                <div>
                  <label htmlFor="m-unit2" className="label">Many rows are…</label>
                  <input id="m-unit2" className="field" value={mapping.unit.plural} maxLength={30} onChange={(e) => upd({ unit: { ...mapping.unit, plural: e.target.value } })} />
                </div>
                {mapping.measure && (
                  <>
                    <div>
                      <label htmlFor="m-mname" className="label">What the amount measures</label>
                      <input id="m-mname" className="field" value={mapping.measure.name} maxLength={30} onChange={(e) => upd({ measure: { ...mapping.measure!, name: e.target.value } })} />
                    </div>
                    <div>
                      <label htmlFor="m-munit" className="label">Unit or currency symbol</label>
                      <input id="m-munit" className="field" value={mapping.measure.unitLabel} maxLength={12} onChange={(e) => upd({ measure: { ...mapping.measure!, unitLabel: e.target.value } })} />
                    </div>
                  </>
                )}
                <ColSelect id="m-rating" label="Rating column" value={mapping.rating?.column} headers={headers} optional
                  onChange={(v) => upd({ rating: v ? { column: v, max: mapping.rating?.max ?? 5 } : undefined })} />
                {mapping.group && (
                  <div>
                    <label htmlFor="m-gname" className="label">Group is called</label>
                    <input id="m-gname" className="field" value={mapping.groupName ?? ""} maxLength={30} placeholder="e.g. merchants" onChange={(e) => upd({ groupName: e.target.value || undefined })} />
                  </div>
                )}
              </div>
            </details>

            {parsed && parsed.rows.length > 0 && (
              <div className="mt-6 overflow-x-auto rounded-lg border border-[#d8cfbd]">
                <table className="w-full min-w-[17rem] text-left text-sm">
                  <caption className="sr-only">Preview of the first rows as I will read them</caption>
                  <thead className="bg-[#f3ecde] text-xs uppercase tracking-wider text-[color:var(--ink-2)]">
                    <tr><th scope="col" className="px-3 py-2 font-medium">Date</th><th scope="col" className="px-3 py-2 font-medium">Name</th><th scope="col" className="px-3 py-2 text-right font-medium">Amount</th></tr>
                  </thead>
                  <tbody>
                    {parsed.rows.slice(0, 4).map((r, i) => (
                      <tr key={i} className="border-t border-[#e4dccb]">
                        <td className="whitespace-nowrap px-3 py-2">{dayKey(r.date)}</td>
                        <td className="max-w-[9rem] truncate sm:max-w-[14rem] px-3 py-2">{r.label}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{r.measure !== undefined && parsed.measure ? fmtMeasure(r.measure, parsed.measure) : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {parsed && parsed.rows.length === 0 && (
              <p className="notice notice-error mt-5">With these settings I could not read a single row. Check the date column and the date format.</p>
            )}
          </div>
        </TornSheet>
      )}

      {parsed && parsed.rows.length > 0 && (
        <TornSheet as="section" className="reveal mt-6" style={{ ["--d" as string]: 200 }} seed={31} aria-labelledby="year-h">
          <div className="px-5 pb-7 pt-3 sm:px-8">
            <h2 id="year-h" className="font-display text-2xl font-normal">Which year?</h2>
            <div className="mt-4 flex flex-wrap gap-3" role="group" aria-label="Year">
              {years.slice(0, 8).map((y) => (
                <button key={y.year} type="button" className="pill" aria-pressed={y.year === year} onClick={() => setYear(y.year)}>
                  {y.year} <span className="opacity-80">· {fmtInt(y.count)}</span>
                </button>
              ))}
            </div>

            <div className="mt-6">
              <label htmlFor="deck-name" className="label">Your name (optional)</label>
              <input id="deck-name" className="field sm:max-w-sm" value={name} maxLength={40} placeholder="Asha" onChange={(e) => setName(e.target.value)} autoComplete="given-name" />
            </div>

            <div role="alert">{error && <p className="notice notice-error mt-5">{error}</p>}</div>

            <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
              <button type="button" className="btn btn-primary" disabled={!canMake} onClick={make}>
                Make my Wrapped
              </button>
              <p className="flex items-center gap-2 text-[.82rem] muted">{Icon.lock} {fmtInt(yearCount)} {yearCount === 1 ? parsed.unit.singular : parsed.unit.plural}, summarised on your device</p>
            </div>
          </div>
        </TornSheet>
      )}
    </Page>
  );
}
