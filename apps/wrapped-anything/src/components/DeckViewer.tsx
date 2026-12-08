import { startTransition, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as RPointerEvent } from "react";
import { useNavigate } from "react-router";
import type { Deck, StoryCard } from "../../shared/api";
import { deleteDeck, errorMessage, forgetDeleteKey, getDeleteKey } from "../lib/api";
import { useReducedMotion, useTitle } from "../lib/hooks";
import { downloadBlob, renderShareImage } from "../lib/shareImage";
import { ShareSheet } from "./ShareSheet";
import { useStore } from "../lib/store";
import { paper, paperUrl, stripShape } from "../lib/paper";
import { THEMES, themeVars } from "../lib/themes";
import { CardView, SlideActive, type CardCtx } from "./CardView";
import { PaperBand, PaperFill, TornPanel } from "./Paper";
import { Icon } from "./Shell";

const DUR: Record<StoryCard["kind"], number> = { intro: 5000, number: 6000, top: 7500, months: 7000, rhythm: 7500, streak: 7000, highlight: 6500, persona: 7000, outro: 6000 };

/** The sheet tears in two across the middle and the halves slide away, revealing the first card. */
function Unwrap({ id }: { id: ReturnType<typeof paper>["id"] }) {
  const p = paper(id);
  const top = useMemo(() => stripShape(41, "bottom", false, 12, 6), []);
  const bottom = useMemo(() => stripShape(57, "top", false, 12, 6), []);
  const bgStyle = (sh: { paper: string }) => ({ clipPath: `polygon(${sh.paper})`, backgroundColor: p.bg, backgroundImage: paperUrl(id), backgroundSize: "22cqw" });
  return (
    <div className="unwrap" aria-hidden="true">
      <div className="unwrap-half top"><div className="unwrap-art"><div className="strip-rim" style={{ clipPath: `polygon(${top.rim})` }} /><div style={bgStyle(top)} /></div></div>
      <div className="unwrap-half bottom"><div className="unwrap-art"><div className="strip-rim" style={{ clipPath: `polygon(${bottom.rim})` }} /><div style={bgStyle(bottom)} /></div></div>
    </div>
  );
}

const isInteractive = (t: EventTarget | null) => t instanceof Element && !!t.closest("button, a, input, select, textarea, summary, [data-nonav]");

export function DeckViewer({ deck }: { deck: Deck }) {
  const { stats, story } = deck;
  const nav = useNavigate();
  const reduced = useReducedMotion();
  const { setCompareWith } = useStore();
  const theme = THEMES[stats.domain];
  const n = story.cards.length;
  const [i, setI] = useState(0);
  const [dir, setDir] = useState<"next" | "prev">("next");
  // The card that is on its way out (it stays mounted until its exit animation ends) and the neighbours
  // that are mounted early, paused and hidden, so that turning a card is a class flip and not a mount.
  const [leave, setLeave] = useState<{ i: number; dir: "next" | "prev" } | null>(null);
  const [warm, setWarm] = useState<number[]>([]);
  const iRef = useRef(0);
  const leaveRef = useRef<{ i: number; dir: "next" | "prev" } | null>(null);
  const gen = useRef<Record<number, number>>({});
  const [manualPause, setManualPause] = useState(false);
  const [held, setHeld] = useState(false);
  const [grid, setGrid] = useState(false);
  const [gridClosing, setGridClosing] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [opening, setOpening] = useState(true);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareMode, setShareMode] = useState<"deck" | "challenge">("deck");
  useEffect(() => {
    const id = setTimeout(() => setOpening(false), reduced ? 420 : 1100);
    return () => clearTimeout(id);
  }, [reduced]);
  const deleteKey = useMemo(() => getDeleteKey(deck.slug), [deck.slug]);
  const owner = deleteKey !== null;
  const card = story.cards[i]!;
  useTitle(story.title);

  const paused = manualPause || held || (grid && !gridClosing) || hidden || opening || shareOpen;
  const go = useCallback((to: number) => {
    const cur = iRef.current;
    const nx = Math.max(0, Math.min(n - 1, to));
    if (nx === cur) return;
    const d = nx > cur ? "next" : "prev";
    // Turning back to a card that is still leaving: mount it fresh so its reveal plays again.
    if (leaveRef.current?.i === nx) gen.current[nx] = (gen.current[nx] ?? 0) + 1;
    iRef.current = nx;
    leaveRef.current = { i: cur, dir: d };
    setDir(d);
    setLeave(leaveRef.current);
    setWarm([]);
    setI(nx);
  }, [n]);
  const next = useCallback(() => go(iRef.current + 1), [go]);
  const prev = useCallback(() => go(iRef.current - 1), [go]);
  const closeGrid = useCallback(() => setGridClosing(true), []);
  const toggleGrid = useCallback(() => { if (grid) setGridClosing(true); else setGrid(true); }, [grid]);

  // Mount the next card once this one has finished its entrance (so the work never lands mid-animation) (and the previous one later still), during idle time.
  useEffect(() => {
    if (opening) return;
    const idle = (f: () => void) => { const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }; if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 1500 }); else setTimeout(f, 1); };
    const t1 = setTimeout(() => idle(() => { if (i + 1 < n) startTransition(() => setWarm((w) => (w.includes(i + 1) ? w : [...w, i + 1]))); }), 1900);
    const t2 = setTimeout(() => idle(() => { if (i > 0) startTransition(() => setWarm((w) => (w.includes(i - 1) ? w : [...w, i - 1]))); }), 3500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [i, opening, n]);

  // Keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || shareOpen) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
      if (e.key === "Escape") { toggleGrid(); return; }
      if (grid || typing) return;
      if (e.key === "ArrowRight") { e.preventDefault(); next(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
      else if (e.key === " " && !(t && t.closest("button, a, summary"))) { e.preventDefault(); setManualPause((p) => !p); }
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(n - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [grid, next, prev, go, n, toggleGrid, shareOpen]);

  useEffect(() => {
    const on = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);

  // Pointer: tap zones, swipe, hold to pause
  const ptr = useRef<{ x: number; y: number; t: number; hold: ReturnType<typeof setTimeout> | null; held: boolean; skip: boolean } | null>(null);
  const onDown = (e: RPointerEvent<HTMLDivElement>) => {
    const skip = isInteractive(e.target);
    const st = { x: e.clientX, y: e.clientY, t: Date.now(), hold: null as ReturnType<typeof setTimeout> | null, held: false, skip };
    if (!skip) st.hold = setTimeout(() => { st.held = true; setHeld(true); }, 220);
    ptr.current = st;
  };
  const finish = () => {
    const st = ptr.current;
    if (st?.hold) clearTimeout(st.hold);
    setHeld(false);
  };
  const onUp = (e: RPointerEvent<HTMLDivElement>) => {
    const st = ptr.current;
    if (!st) return;
    finish();
    ptr.current = null;
    if (st.skip) return;
    const dx = e.clientX - st.x, dy = e.clientY - st.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) { dx < 0 ? next() : prev(); return; }
    if (st.held || Math.abs(dy) > 24) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientX - r.left < r.width * 0.3) prev(); else next();
  };
  const onCancel = () => { finish(); ptr.current = null; };

  const autoplay = !reduced && i < n - 1;
  const segDur = DUR[card.kind];

  // Actions
  const url = `${location.origin}/w/${deck.slug}`;
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const flash = (m: string) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? "" : t)), 3500); };
  const openShare = (mode: "deck" | "challenge") => { setShareMode(mode); setShareOpen(true); };
  const shareText = shareMode === "challenge"
    ? `Think you had a better ${stats.year}? Make yours, then tap "Make mine and compare" on my deck.`
    : owner ? `My ${stats.year} in ${theme.name}: ${story.persona.name}. Think you can beat it?` : story.title;
  const saveImage = async () => {
    setBusy(true);
    try { downloadBlob(await renderShareImage(deck), `wrapped-${deck.slug}.png`); flash("Image saved."); }
    catch { flash("Sorry, I could not make the image."); }
    finally { setBusy(false); }
  };
  const [confirmDel, setConfirmDel] = useState(false);
  const onDelete = async () => {
    if (!deleteKey) return;
    setBusy(true);
    try {
      await deleteDeck(deck.slug, deleteKey);
      forgetDeleteKey(deck.slug);
      nav("/", { replace: true });
    } catch (e) { setBusy(false); setConfirmDel(false); flash(errorMessage(e)); }
  };

  const ctx: CardCtx = { stats, story, name: deck.name };
  const vars = themeVars(stats.domain) as CSSProperties;
  const slideList = [...new Set([i, ...(leave ? [leave.i] : []), ...warm])].sort((a, b) => a - b);
  const announce = `Card ${i + 1} of ${n}. ${card.headline}. ${card.body}`;

  return (
    <div className="deck-wrap" style={vars}>
      <div className="deck-backdrop" aria-hidden="true"><PaperBand side="top" /><PaperBand side="bottom" /></div>
      <div className="deck-frame">
        <div className="deck-card" data-opening={opening} role="region" aria-roledescription="story" aria-label={story.title}
          onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={onCancel} onPointerLeave={() => { if (ptr.current?.hold) finish(); }}>
          <PaperFill id={theme.paper} tile={22} />
          <TornPanel seed={4 + (stats.domain.length % 3)} />

          <div className="deck-progress" aria-hidden="true" data-nonav>
            {story.cards.map((c, k) => (
              <div key={k} className="seg" data-state={k < i ? "done" : k === i ? "active" : "idle"} data-static={String(!autoplay)}>
                <i key={k === i ? `a${i}` : "x"}
                  style={{ ["--dur" as string]: `${segDur}ms`, animationPlayState: paused ? "paused" : "running" }}
                  onAnimationEnd={(e) => { if (k === i && e.animationName === "fill" && autoplay) next(); }} />
              </div>
            ))}
          </div>
          <div className="deck-head" data-nonav>
            <span className="deck-brand">wrapped anything</span>
            <div className="flex items-center gap-[2cqw]">
              {autoplay && (
                <button type="button" className="icon-btn" onClick={() => setManualPause((p) => !p)} aria-label={manualPause ? "Resume the story" : "Pause the story"} aria-pressed={manualPause}>
                  {manualPause ? Icon.play : Icon.pause}
                </button>
              )}
              <button type="button" className="icon-btn" onClick={() => openShare("deck")} aria-label="Share this wrapped" aria-haspopup="dialog">{Icon.share}</button>
              <button type="button" className="icon-btn" onClick={() => { setGridClosing(false); setGrid(true); }} aria-label="Show all cards" aria-haspopup="dialog">{Icon.grid}</button>
              <button type="button" className="icon-btn" onClick={() => nav("/")} aria-label="Leave the story">{Icon.close}</button>
            </div>
          </div>

          {slideList.map((k) => {
            const role = k === i ? "current" : leave?.i === k ? "leaving" : "idle";
            const c = story.cards[k]!;
            return (
              <div key={`${k}.${gen.current[k] ?? 0}`} className={`slide ${c.kind === "outro" ? "scroll" : ""}`} data-state={role}
                data-dir={role === "leaving" ? leave!.dir : dir} data-kind={c.kind} aria-hidden={role === "current" ? undefined : true} inert={role !== "current"}
                onAnimationEnd={role === "leaving" ? (e) => { if (e.target === e.currentTarget) { leaveRef.current = null; setLeave(null); } } : undefined}>
                <SlideActive.Provider value={role === "current"}>
                  {c.kind === "outro" ? (
                    <OutroCard ctx={ctx} card={c} deck={deck} owner={owner} busy={busy} confirmDel={confirmDel} setConfirmDel={setConfirmDel}
                      onShare={() => openShare("deck")}
                      onSave={saveImage} onDelete={onDelete}
                      onChallenge={() => openShare("challenge")}
                      onMake={() => { setCompareWith(owner ? null : deck.slug); nav("/"); }} toast={toast} />
                  ) : (
                    <CardView ctx={ctx} card={c} />
                  )}
                </SlideActive.Provider>
              </div>
            );
          })}

          <Unwrap id={theme.paper} />
        </div>
        <button type="button" className="nav-edge prev" onClick={prev} disabled={i === 0} aria-label="Previous card">{Icon.left}</button>
        <button type="button" className="nav-edge next" onClick={next} disabled={i === n - 1} aria-label="Next card">{Icon.right}</button>
      </div>

      <h1 className="sr-only-live">{deck.story.title}</h1>
      <div className="sr-only-live" aria-live="polite" aria-atomic="true">{announce}</div>
      {paused && !grid && !hidden && manualPause && <p className="sr-only-live" role="status">Paused</p>}

      <ShareSheet open={shareOpen} onClose={() => setShareOpen(false)} url={url} text={shareText} title={story.title} deck={deck}
        heading={shareMode === "challenge" ? "Challenge a friend" : "Share this wrapped"}
        preview={{ kicker: `${theme.name} · ${stats.year}`, title: story.title, line: story.persona.name, paper: theme.paper }} />

      {grid && <GridOverlay deck={deck} current={i} closing={gridClosing}
        onPick={(k) => { go(k); closeGrid(); }} onClose={closeGrid} onClosed={() => { setGrid(false); setGridClosing(false); }} />}
    </div>
  );
}

function GridOverlay({ deck, current, closing, onPick, onClose, onClosed }: { deck: Deck; current: number; closing: boolean; onPick: (i: number) => void; onClose: () => void; onClosed: () => void }) {
  const p = paper(THEMES[deck.stats.domain].paper);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => { first.current?.focus(); }, []);
  return (
    <div className="grid-overlay" role="dialog" aria-modal="true" aria-label="All cards" data-closing={closing}
      onAnimationEnd={(e) => { if (closing && e.target === e.currentTarget) onClosed(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="mx-auto max-w-5xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-2xl font-light">{deck.story.title}</h2>
          <button ref={first} type="button" className="btn btn-ghost" onClick={onClose}>Back <span className="text-xs opacity-80">Esc</span></button>
        </div>
        <ol className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
          {deck.story.cards.map((c, k) => (
            <li key={k}>
              <button type="button" className="tile w-full" aria-current={k === current} onClick={() => onPick(k)}
                style={{ backgroundColor: p.bg, backgroundImage: paperUrl(p.id), backgroundSize: `${p.tile * 0.7}px` }}>
                <span className="tile-label">
                  <span className="text-[10px] font-medium uppercase tracking-[.16em] text-[color:var(--gold-ink)]">{k + 1} · {c.kind}</span>
                  <span className="font-display text-[clamp(.8rem,2.4vw,1rem)] font-medium leading-tight [overflow-wrap:anywhere]" style={{ display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{c.headline}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function OutroCard({ ctx, card, deck, owner, busy, confirmDel, setConfirmDel, onShare, onSave, onDelete, onChallenge, onMake, toast }: {
  ctx: CardCtx; card: StoryCard; deck: Deck; owner: boolean; busy: boolean; confirmDel: boolean;
  setConfirmDel: (v: boolean) => void; onShare: () => void; onSave: () => void; onDelete: () => void; onChallenge: () => void; onMake: () => void; toast: string;
}) {
  const { stats } = ctx;
  const d = (ms: number): CSSProperties => ({ ["--d" as string]: ms });
  return (
    <>
      <p className="kicker reveal" style={d(0)}>{THEMES[stats.domain].name} · {stats.year} · the end</p>
      <h2 className="h-card reveal mt-[4cqw]" style={{ ...d(120), fontSize: "max(26px, 8.6cqw)" }}>{card.headline}</h2>
      <hr className="rule reveal mt-[4cqw]" style={d(200)} />
      <p className="p-card reveal mt-[4cqw]" style={d(250)}>{card.body}</p>
      <div className="reveal mt-[6cqw] flex flex-col gap-[2.6cqw]" style={d(400)} data-nonav>
        <button type="button" className="outro-btn primary" onClick={onShare}>Share</button>
        <button type="button" className="outro-btn" onClick={onSave} disabled={busy}>Save as image</button>
        {owner ? (
          <button type="button" className="outro-btn" onClick={onChallenge}>Compare with a friend</button>
        ) : (
          <button type="button" className="outro-btn primary" onClick={onMake}>Make mine and compare</button>
        )}
        {owner ? (
          <a className="outro-btn" href="/">Make another</a>
        ) : (
          <a className="outro-btn" href="/">Make your own</a>
        )}
      </div>
      {owner && (
        <div className="reveal mt-[5cqw]" style={d(650)} data-nonav>
          {confirmDel ? (
            <div role="alertdialog" aria-label="Confirm delete" className="rounded-[3cqw] border-[1.5px] border-[color:var(--red)] bg-[#fbe9e7] p-[4cqw]">
              <p className="p-card text-[color:var(--ink)]">Delete this deck for good?</p>
              <div className="mt-[3cqw] flex gap-[2.4cqw]">
                <button type="button" className="outro-btn danger" onClick={onDelete} disabled={busy}>{busy ? "Deleting…" : "Yes, delete"}</button>
                <button type="button" className="outro-btn" onClick={() => setConfirmDel(false)}>Keep it</button>
              </div>
            </div>
          ) : (
            <button type="button" className="outro-btn danger" onClick={() => setConfirmDel(true)}>Delete this deck</button>
          )}
        </div>
      )}
      <p role="status" className="mt-[3cqw] min-h-[6cqw] text-[max(13px,3.8cqw)] font-medium text-[color:var(--ink)]">{toast}</p>
      <p className="sr-only">{deck.name ? `${deck.name}'s deck` : "Deck"} at /w/{deck.slug}</p>
    </>
  );
}
