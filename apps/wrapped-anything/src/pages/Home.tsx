import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useNavigate } from "react-router";
import { Icon, Page } from "../components/Shell";
import { Connect } from "../components/Connect";
import { TornSheet } from "../components/Paper";
import { useTitle } from "../lib/hooks";
import { paper, paperUrl } from "../lib/paper";
import { detectAndParse, type InputFile } from "../lib/parse/detect";
import { useStore } from "../lib/store";
import { THEMES } from "../lib/themes";
import type { Domain } from "../../shared/api";

const SAMPLES: { file: string; label: string; domain: Domain }[] = [
  { file: "goodreads.csv", label: "Goodreads", domain: "books" },
  { file: "letterboxd-diary.csv", label: "Letterboxd", domain: "movies" },
  { file: "strava-activities.csv", label: "Strava", domain: "fitness" },
  { file: "spotify-streaming-history.json", label: "Spotify", domain: "music" },
  { file: "calendar.ics", label: "Calendar", domain: "meetings" },
  { file: "bank-statement.csv", label: "Bank CSV", domain: "spending" },
];

interface GalleryItem { slug: string; title: string; domain: Domain; persona?: string }

const d = (ms: number): CSSProperties => ({ ["--d" as string]: ms });

export function Home() {
  useTitle("Your year, unwrapped");
  const nav = useNavigate();
  const { setLoaded, compareWith, setCompareWith } = useStore();
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);

  useEffect(() => {
    fetch("/gallery.json").then((r) => r.json()).then((g: unknown) => {
      if (Array.isArray(g)) setGallery(g.filter((x): x is GalleryItem => !!x && typeof x.slug === "string" && typeof x.title === "string").slice(0, 6));
    }).catch(() => undefined);
  }, []);

  const run = useCallback(async (label: string, getFiles: () => Promise<InputFile[]>) => {
    setError(null);
    setBusy(label);
    try {
      const files = await getFiles();
      const parsed = detectAndParse(files);
      setLoaded(parsed);
      nav("/new");
    } catch (e) {
      setError(e instanceof Error ? e.message : "I could not read that file.");
      setBusy(null);
    }
  }, [nav, setLoaded]);

  const onFiles = (list: FileList | File[]) => {
    const files = Array.from(list);
    if (!files.length) return;
    if (files.some((f) => f.size > 80 * 1024 * 1024)) { setError("That file is over 80 MB. Try a single year or a smaller export."); return; }
    void run(files[0]!.name, () => Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() }))));
  };

  const onSample = (file: string) =>
    void run(file, async () => {
      const res = await fetch(`/samples/${file}`);
      if (!res.ok) throw new Error("Could not load the sample file.");
      return [{ name: file, text: await res.text() }];
    });

  return (
    <Page bare>
      <div className="mx-auto flex max-w-5xl flex-col items-stretch pt-2 sm:pt-6">
        <h1 className="wordmark foil reveal-fade" style={d(0)}>wrapped anything</h1>
        <p className="tagline reveal" style={d(120)}>Your year, unwrapped</p>

        {compareWith && (
          <div className="reveal notice notice-note mt-7 flex flex-wrap items-center gap-x-4 gap-y-1" role="status" style={d(200)}>
            <span>Making a deck to compare with a friend&apos;s. Use the same kind of export.</span>
            <Link className="link inline-flex min-h-11 items-center" to={`/w/${compareWith}`}>See their deck</Link>
            <button type="button" className="link min-h-11" onClick={() => setCompareWith(null)}>Never mind</button>
          </div>
        )}

        <TornSheet
          className="dropzone reveal mx-auto mt-9 w-full max-w-3xl sm:mt-11"
          style={d(240)}
          seed={9}
          data-over={String(over)}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(e.dataTransfer.files); }}
        >
          <div className="dropzone-inner flex flex-col items-center gap-5 px-5 py-8 text-center sm:flex-row sm:justify-between sm:gap-6 sm:px-9 sm:py-9 sm:text-left">
            <div className="flex flex-col items-center gap-3 sm:flex-row sm:gap-5">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-2 border-[#b8862b] text-[color:var(--gold-ink)]">{Icon.upload}</span>
              <p className="font-display text-[1.28rem] font-normal leading-snug sm:text-[1.45rem]">Drop your export <span className="whitespace-nowrap muted">(.csv, .json, .ics)</span></p>
            </div>
            <button type="button" className="btn btn-primary shrink-0" onClick={() => input.current?.click()} disabled={!!busy}>
              {busy ? "Reading…" : "Choose a file"}
            </button>
            <input
              ref={input} type="file" multiple hidden accept=".csv,.json,.ics,.txt,text/csv,application/json,text/calendar"
              onChange={(e) => { if (e.target.files) onFiles(e.target.files); e.target.value = ""; }}
              aria-label="Choose an export file"
            />
          </div>
        </TornSheet>
        <p className="mt-4 flex items-center justify-center gap-2 text-center text-[.82rem] tracking-wide text-[color:var(--ink-2)]">
          {Icon.lock}<span>Stays on your device — only totals are sent</span>
        </p>

        <div role="status" aria-live="polite" className="min-h-2">
          {error && <p className="notice notice-error mt-3">{error}</p>}
        </div>

        <Connect />

        <ul className="tags reveal mt-11" style={d(340)} aria-label="Try a sample">
          {SAMPLES.map((s) => {
            const p = paper(THEMES[s.domain].paper);
            return (
              <li key={s.file}>
                <button type="button" className="tag" onClick={() => onSample(s.file)} disabled={!!busy} aria-label={`Try the ${s.label} sample`}
                  style={{ ["--tag-bg" as string]: p.bg, ["--tag-img" as string]: paperUrl(p.id) }}>
                  <span className="tag-art" aria-hidden="true"><span className="tag-shape" /></span>
                  <span className="tag-string" aria-hidden="true" />
                  <span className="tag-hole" aria-hidden="true" />
                  <span className="tag-label">{s.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {gallery.length > 0 && (
        <section className="mx-auto mt-14 max-w-5xl sm:mt-16" aria-labelledby="gallery-h">
          <h2 id="gallery-h" className="eyebrow mb-5 text-center">Sample decks</h2>
          <ul className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
            {gallery.map((g) => {
              const t = THEMES[g.domain] ?? THEMES.other;
              const p = paper(t.paper);
              return (
                <li key={g.slug}>
                  <Link
                    to={`/w/${g.slug}`}
                    className="deck-tile"
                    style={{ ["--tile-bg" as string]: p.bg, ["--tile-img" as string]: paperUrl(p.id), ["--tile-size" as string]: p.tile }}
                    aria-label={`${g.title}${g.persona ? `, ${g.persona}` : ""}, ${t.name} deck`}
                  >
                    <span className="deck-tile-label">
                      <span className="deck-tile-title">{g.title}</span>
                      {g.persona && <span className="deck-tile-persona">{g.persona}</span>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </Page>
  );
}
