import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Icon, Page } from "../components/Shell";
import { useReducedMotion, useTitle } from "../lib/hooks";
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
  { file: "bank-statement.csv", label: "Bank CSV (needs AI)", domain: "spending" },
];

const WORDS = ["books", "films", "runs", "playlists", "meetings", "spending", "anything"];

function RotatingWord({ reduced }: { reduced: boolean }) {
  const [i, setI] = useState(WORDS.length - 1);
  useEffect(() => {
    if (reduced) { setI(WORDS.length - 1); return; }
    setI(0);
    const t = setInterval(() => setI((x) => (x + 1) % WORDS.length), 1900);
    return () => clearInterval(t);
  }, [reduced]);
  return (
    <span aria-hidden="true" className="relative inline-block">
      <span key={i} className="grad-text inline-block" style={reduced ? undefined : { animation: "rise .5s cubic-bezier(.2,.8,.2,1) both" }}>{WORDS[i]}</span>
    </span>
  );
}

function MiniCard({ domain, n, label, rot, delay }: { domain: Domain; n: string; label: string; rot: number; delay: number }) {
  const t = THEMES[domain];
  return (
    <div aria-hidden="true" style={{ transform: `rotate(${rot}deg)` }}>
    <div
      className="reveal relative flex aspect-[9/16] w-[9.5rem] flex-col justify-between overflow-hidden rounded-3xl p-4 shadow-2xl ring-1 ring-white/20 sm:w-44"
      style={{ background: `linear-gradient(160deg, ${t.a}, ${t.b} 60%, ${t.c})`, ["--d" as string]: delay }}
    >
      <span className="text-[10px] font-bold uppercase tracking-[.16em]" style={{ color: t.accent }}>{t.name} · 2026</span>
      <div>
        <div className="font-display text-5xl font-extrabold leading-none tracking-tight" style={{ color: t.accent }}>{n}</div>
        <div className="mt-1 font-display text-lg font-bold leading-tight text-white">{label}</div>
      </div>
    </div>
    </div>
  );
}

interface GalleryItem { slug: string; title: string; domain: Domain; persona?: string }

export function Home() {
  useTitle("Your year, as a story");
  const nav = useNavigate();
  const reduced = useReducedMotion();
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
      const d = detectAndParse(files);
      setLoaded(d);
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
    <Page>
      <section className="grid items-center gap-10 pt-4 lg:grid-cols-[1.25fr_1fr] lg:pt-10">
        <div>
          <p className="reveal mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-3.5 py-1.5 text-xs font-bold uppercase tracking-[.16em] text-[color:var(--color-muted)]" style={{ ["--d" as string]: 0 }}>
            Year in review · any export
          </p>
          <h1 className="reveal font-display text-[clamp(2.7rem,9.4vw,6.4rem)] font-extrabold leading-[.95] tracking-[-.035em]" style={{ ["--d" as string]: 80 }}>
            <span className="sr-only">Wrapped, for anything.</span>
            <span aria-hidden="true">Wrapped,<br />for <RotatingWord reduced={reduced} />.</span>
          </h1>
          <p className="reveal mt-6 max-w-xl text-lg leading-relaxed text-[color:var(--color-muted)] sm:text-xl" style={{ ["--d" as string]: 180 }}>
            Drop in your Goodreads, Letterboxd, Strava, Spotify, calendar or bank export. Get a swipeable story of your 2026 to share, and a friend to beat.
          </p>

          {compareWith && (
            <div className="reveal mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-[#7df3ff]/40 bg-[#7df3ff]/10 px-4 py-3 text-sm" role="status">
              <span>You are making a deck to compare with a friend&apos;s. Use the same kind of export as theirs.</span>
              <Link className="font-bold underline underline-offset-4" to={`/w/${compareWith}`}>See their deck</Link>
              <button type="button" className="font-bold underline underline-offset-4" onClick={() => setCompareWith(null)}>Never mind</button>
            </div>
          )}

          <div
            className="dropzone reveal mt-8 p-6 sm:p-8"
            data-over={over}
            style={{ ["--d" as string]: 260 }}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(e.dataTransfer.files); }}
          >
            <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:gap-6 sm:text-left">
              <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/10 text-[#ffd166]">{Icon.upload}</span>
              <div className="flex-1">
                <p className="font-display text-xl font-bold sm:text-2xl">Drop your export here</p>
                <p className="mt-1 text-sm text-[color:var(--color-muted)]">.csv, .json, .ics. Spotify has several files? Drop them all together.</p>
              </div>
              <button type="button" className="btn btn-primary" onClick={() => input.current?.click()} disabled={!!busy}>
                {busy ? "Reading…" : "Choose a file"}
              </button>
              <input
                ref={input} type="file" multiple hidden accept=".csv,.json,.ics,.txt,text/csv,application/json,text/calendar"
                onChange={(e) => { if (e.target.files) onFiles(e.target.files); e.target.value = ""; }}
                aria-label="Choose an export file"
              />
            </div>
            <p className="mt-5 flex items-center justify-center gap-2 text-sm text-[color:var(--color-muted)] sm:justify-start">
              {Icon.lock}
              <span>Your file never leaves your device. Only totals are sent.</span>
            </p>
          </div>

          <div role="status" aria-live="polite" className="min-h-6">
            {error && <p className="mt-4 rounded-xl border border-red-300/40 bg-red-500/15 px-4 py-3 text-sm font-medium text-red-100">{error}</p>}
          </div>

          <div className="reveal mt-4" style={{ ["--d" as string]: 340 }}>
            <p className="mb-3 text-sm font-semibold text-[color:var(--color-muted)]">No export handy? Try a sample:</p>
            <ul className="flex flex-wrap gap-2.5">
              {SAMPLES.map((s) => (
                <li key={s.file}>
                  <button type="button" className="chip" onClick={() => onSample(s.file)} disabled={!!busy}>
                    <span className="dot" style={{ background: `linear-gradient(135deg, ${THEMES[s.domain].accent}, ${THEMES[s.domain].c})` }} aria-hidden="true" />
                    {s.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="relative hidden h-[30rem] lg:block" aria-hidden="true">
          <div className="absolute left-2 top-10"><MiniCard domain="books" n="58" label="books read" rot={-9} delay={300} /></div>
          <div className="absolute left-36 top-0 z-10"><MiniCard domain="music" n="2am" label="was your hour" rot={4} delay={450} /></div>
          <div className="absolute left-60 top-24"><MiniCard domain="fitness" n="14" label="days in a row" rot={11} delay={600} /></div>
        </div>
      </section>

      <section id="how" className="mt-24 scroll-mt-8">
        <h2 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">How it works</h2>
        <ol className="mt-8 grid gap-4 md:grid-cols-3">
          {[
            ["1", "Drop a file", "Your browser reads it and does the maths. Unknown CSV? An AI reads just the header and five sample rows to map the columns, and you can fix anything it gets wrong."],
            ["2", "We write the story", "Only totals go to the server. AI Gateway turns them into headlines and a persona, and the server throws away any sentence with a number it cannot verify."],
            ["3", "Share and compare", "Your deck lives at a link, stored in Netlify Database. A friend makes theirs and an AI verdict declares who had the better year."],
          ].map(([n, t, d]) => (
            <li key={n} className="glass rounded-3xl p-6">
              <span className="font-display text-5xl font-extrabold grad-text">{n}</span>
              <h3 className="mt-3 text-xl font-bold">{t}</h3>
              <p className="mt-2 leading-relaxed text-[color:var(--color-muted)]">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      {gallery.length > 0 && (
        <section className="mt-20" aria-labelledby="gallery-h">
          <h2 id="gallery-h" className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">See some finished decks</h2>
          <p className="mt-2 max-w-xl text-[color:var(--color-muted)]">Real decks, made from the sample files. Tap one to watch it.</p>
          <ul className="mt-7 grid grid-cols-2 gap-3.5 sm:gap-5 lg:grid-cols-3">
            {gallery.map((g) => {
              const t = THEMES[g.domain] ?? THEMES.other;
              return (
                <li key={g.slug}>
                  <Link
                    to={`/w/${g.slug}`}
                    className="group relative flex h-full min-h-[14rem] flex-col justify-between overflow-hidden rounded-3xl p-4 text-white no-underline ring-1 ring-white/20 transition duration-200 hover:-translate-y-1 hover:ring-white/50 sm:min-h-[16rem] sm:p-6"
                    style={{ background: `linear-gradient(155deg, ${t.a}, ${t.b} 58%, ${t.c})` }}
                    aria-label={`${g.title}${g.persona ? `, ${g.persona}` : ""}, ${t.name} deck`}
                  >
                    <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full opacity-40 blur-2xl" style={{ background: `radial-gradient(circle, ${t.pop}, transparent 70%)` }} />
                    <span className="relative text-[11px] font-bold uppercase tracking-[.16em]" style={{ color: t.accent }}>{t.name} · 2026</span>
                    <span className="relative mt-6 block">
                      <span className="block font-display text-xl font-extrabold leading-[1.08] tracking-tight [text-wrap:balance] sm:text-2xl">{g.title}</span>
                      {g.persona && (
                        <span className="mt-2.5 inline-block rounded-full px-2.5 py-1 text-[12px] font-bold leading-tight text-[#14102e] sm:text-[13px]" style={{ background: t.accent }}>{g.persona}</span>
                      )}
                      <span className="mt-3 block text-sm font-semibold opacity-90">Watch the deck <span aria-hidden="true">&rarr;</span></span>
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
