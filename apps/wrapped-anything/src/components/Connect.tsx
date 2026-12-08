import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate } from "react-router";
import type { Provider } from "../../shared/api";
import { ApiClientError, connect, connectErrorMessage } from "../lib/api";
import { paper, paperUrl } from "../lib/paper";
import { parseConnect } from "../lib/parse/connect";
import { PROVIDERS, PROVIDER_LIST } from "../lib/providers";
import { useReducedMotion } from "../lib/hooks";
import { useStore } from "../lib/store";
import { THEMES } from "../lib/themes";
import { TornSheet } from "./Paper";

const d = (ms: number): CSSProperties => ({ ["--d" as string]: ms });
const THIS_YEAR = new Date().getFullYear();
const YEARS = [THIS_YEAR, THIS_YEAR - 1, THIS_YEAR - 2, THIS_YEAR - 3];

/** "or connect": tag buttons for GitHub, Last.fm and Chess.com, and the inline username form for the chosen one. */
export function Connect() {
  const nav = useNavigate();
  const { setLoaded } = useStore();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState<Provider | null>(null);
  const [names, setNames] = useState<Record<Provider, string>>({ github: "", lastfm: "", chess: "" });
  const [year, setYear] = useState(THIS_YEAR);
  const [busy, setBusy] = useState(false);
  const [line, setLine] = useState(0);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);

  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => {
    if (!busy || reduced) return;
    const id = setInterval(() => setLine((x) => x + 1), 1600);
    return () => clearInterval(id);
  }, [busy, reduced]);

  const info = open ? PROVIDERS[open] : null;
  const username = open ? names[open] : "";

  async function run(provider: Provider, y: number) {
    const name = names[provider].trim().replace(/^@/, "");
    if (!name || busy) return;
    setError(null);
    setLine(0);
    setBusy(true);
    try {
      const res = await connect(provider, name, y);
      const parsed = parseConnect(res, y);
      if (!parsed.rows.length) throw new ApiClientError(422, "empty");
      if (!alive.current) return;
      setLoaded({ kind: "parsed", parsed, fileName: `${PROVIDERS[provider].name} · @${res.username}` });
      nav("/new");
    } catch (e) {
      if (!alive.current) return;
      setBusy(false);
      setError(connectErrorMessage(e, provider, y));
    }
  }

  const submit = (e: FormEvent) => { e.preventDefault(); if (open) void run(open, year); };

  return (
    <section className="connect reveal mt-8" style={d(300)} aria-labelledby="connect-h">
      <h2 id="connect-h" className="or-rule"><span>or connect</span></h2>
      <ul className="tags mt-9">
        {PROVIDER_LIST.map((id) => {
          const p = paper(THEMES[PROVIDERS[id].domain].paper);
          return (
            <li key={id}>
              <button
                type="button" className="tag" aria-expanded={open === id} aria-pressed={open === id} disabled={busy}
                onClick={() => { setOpen(open === id ? null : id); setError(null); }}
                style={{ ["--tag-bg" as string]: p.bg, ["--tag-img" as string]: paperUrl(p.id) }}
              >
                <span className="tag-art" aria-hidden="true"><span className="tag-shape" /></span>
                <span className="tag-string" aria-hidden="true" />
                <span className="tag-hole" aria-hidden="true" />
                <span className="tag-label inline-flex items-center gap-2">{PROVIDERS[id].icon}{PROVIDERS[id].name}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {open && info && (
        <TornSheet className="connect-form mx-auto mt-6 w-full max-w-xl" seed={open === "github" ? 15 : open === "lastfm" ? 19 : 23} key={open}>
          <form className="px-5 pb-6 pt-3 sm:px-7" onSubmit={submit} noValidate>
            <div className="grid gap-3 sm:grid-cols-[1fr_7.5rem] sm:gap-4">
              <div>
                <label htmlFor="connect-user" className="label">{info.label}</label>
                <input
                  id="connect-user" ref={input} className="field" value={username} maxLength={60} placeholder={info.placeholder}
                  autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" enterKeyHint="go" disabled={busy}
                  onChange={(e) => { const v = e.target.value; setNames((n) => ({ ...n, [open]: v })); setError(null); }}
                />
              </div>
              <div>
                <label htmlFor="connect-year" className="label">Year</label>
                <select id="connect-year" className="field" value={year} disabled={busy} onChange={(e) => { setYear(Number(e.target.value)); setError(null); }}>
                  {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <button type="submit" className="btn btn-primary" disabled={busy || !username.trim()}>{busy ? "Fetching…" : "Fetch"}</button>
              <div role="status" aria-live="polite" className="min-h-6 min-w-0 flex-1">
                {busy && (
                  <p className="flex items-center gap-3 font-display text-lg">
                    <span className="h-5 w-5 shrink-0 rounded-full border-[3px] border-[#e4dccb] border-t-[#b8862b]" style={reduced ? undefined : { animation: "spin 0.9s linear infinite" }} aria-hidden="true" />
                    <span key={line % info.loading.length} style={reduced ? undefined : { animation: "rise .5s ease both" }}>{info.loading[line % info.loading.length]}</span>
                  </p>
                )}
              </div>
            </div>

            {error && !busy && (
              <div role="alert" className="notice notice-error mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>{error.message}</span>
                {error.code === "empty" && year > 2005 && (
                  <button type="button" className="link min-h-11 whitespace-nowrap" onClick={() => { setYear(year - 1); void run(open, year - 1); }}>Try {year - 1}</button>
                )}
              </div>
            )}
          </form>
        </TornSheet>
      )}
    </section>
  );
}
