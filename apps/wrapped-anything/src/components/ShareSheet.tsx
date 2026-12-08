import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Deck } from "../../shared/api";
import { paper, paperUrl, type PaperId } from "../lib/paper";
import { downloadBlob, renderShareImage } from "../lib/shareImage";
import { TornSheet } from "./Paper";
import { Icon } from "./Shell";

export interface SharePreview {
  kicker: string;
  title: string;
  line?: string;
  paper: PaperId;
}

export interface ShareSheetProps {
  open: boolean;
  onClose: () => void;
  /** Sheet heading, e.g. "Share this wrapped". */
  heading?: string;
  /** Absolute canonical link. */
  url: string;
  /** Message without the link. */
  text: string;
  /** Used as the email subject and the native share title. */
  title: string;
  preview: SharePreview;
  /** When given, "Save image" renders the summary card for this deck. */
  deck?: Deck;
}

const svg = (children: ReactNode, fill = false) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

/** Small original glyphs (not the official logos). */
const G = {
  share: svg(<><path d="M12 15V4M8 8l4-4 4 4" /><path d="M5 12v6.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V12" /></>),
  whatsapp: svg(<><path d="M4.5 19.5l1.2-4A8 8 0 1 1 9 18.6z" /><path d="M9.2 9c.2 2.6 2.6 5 5.6 5.8l1-1.4-2-1-.9.7c-.8-.4-1.6-1.2-2-2l.7-.9-1-2z" /></>),
  x: svg(<><path d="M5 4.5l14 15" /><path d="M19 4.5L5 19.5" strokeWidth="1.3" /></>),
  linkedin: svg(<><rect x="4" y="4" width="16" height="16" rx="2.5" /><path d="M8.5 10.5v5.5M8.5 7.9v.1M12 16v-5.5M12 13a2.6 2.6 0 0 1 5 0V16" /></>),
  facebook: svg(<path d="M14 20v-7h2.6l.4-3H14V8.4c0-.9.3-1.4 1.5-1.4H17V4.3C16.6 4.2 15.7 4 14.800 4 12.600 4 11 5.300 11 7.800V10H8.500v3H11v7z" />),
  telegram: svg(<><path d="M20.500 4.500L3.800 11l5.300 2 2 6 2.600-3.500 4.200 3z" /><path d="M9.100 13l11.400-8.500" /></>),
  email: svg(<><rect x="3.500" y="5.500" width="17" height="13" rx="2" /><path d="M4 7.500l8 6 8-6" /></>),
  image: svg(<><path d="M12 4v10M8 10.500l4 4 4-4" /><path d="M5 15v3.500A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500V15" /></>),
  link: svg(<><path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1" /><path d="M14 10a4 4 0 0 0-5.700 0l-3 3a4 4 0 0 0 5.700 5.700l1-1" /></>),
};

const FOCUSABLE = 'a[href], button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])';

export function ShareSheet(props: ShareSheetProps) {
  const { open, onClose } = props;
  // Stay mounted through the exit animation.
  const [mounted, setMounted] = useState(open);
  useEffect(() => { if (open) setMounted(true); }, [open]);
  useEffect(() => {
    if (open || !mounted) return;
    const id = setTimeout(() => setMounted(false), 380); // fallback if animationend never fires
    return () => clearTimeout(id);
  }, [open, mounted]);
  if (!mounted) return null;
  return createPortal(<SheetBody {...props} closing={!open} onClosed={() => { if (!open) setMounted(false); }} onClose={onClose} />, document.body);
}

function SheetBody({ closing, onClosed, onClose, heading = "Share this wrapped", url, text, title, preview, deck }: ShareSheetProps & { closing: boolean; onClosed: () => void }) {
  const hid = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const copyBtn = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const p = paper(preview.paper);

  // Remember what had focus, move focus in, and give it back on close.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    copyBtn.current?.focus({ preventScroll: true });
    return () => { prev?.focus?.({ preventScroll: true }); };
  }, []);

  // Lock page scroll (compare page) without shifting layout.
  useEffect(() => {
    const el = document.documentElement;
    const gap = window.innerWidth - el.clientWidth;
    const old = { o: el.style.overflow, p: el.style.paddingRight };
    el.style.overflow = "hidden";
    if (gap > 0) el.style.paddingRight = `${gap}px`;
    return () => { el.style.overflow = old.o; el.style.paddingRight = old.p; };
  }, []);

  // Esc closes (and never reaches the deck's own keys); Tab stays inside.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== "Tab" || !root.current) return;
      const els = [...root.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
      if (!els.length) return;
      const first = els[0]!, last = els[els.length - 1]!;
      const a = document.activeElement;
      if (!root.current.contains(a)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const copy = useCallback(async () => {
    let ok = false;
    try { await navigator.clipboard.writeText(url); ok = true; } catch {
      try { input.current?.select(); ok = document.execCommand("copy"); } catch { /* ignore */ }
    }
    if (ok) { setCopied(true); setNote(""); } else { input.current?.select(); setNote("Press Ctrl+C (or hold the link) to copy it."); }
  }, [url]);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 2200);
    return () => clearTimeout(id);
  }, [copied]);

  const nativeShare = async () => {
    try { await navigator.share({ title, text, url }); onClose(); }
    catch (e) { if ((e as Error).name !== "AbortError") setNote("Sharing did not work here. Copy the link instead."); }
  };
  const saveImage = async () => {
    if (!deck) return;
    setBusy(true); setNote("");
    try { downloadBlob(await renderShareImage(deck), `wrapped-${deck.slug}.png`); setNote("Image saved."); }
    catch { setNote("Sorry, I could not make the image."); }
    finally { setBusy(false); }
  };

  const q = encodeURIComponent;
  const targets = useMemo(() => [
    { key: "whatsapp", label: "WhatsApp", icon: G.whatsapp, href: `https://wa.me/?text=${q(`${text} ${url}`)}` },
    { key: "x", label: "X", icon: G.x, href: `https://twitter.com/intent/tweet?text=${q(text)}&url=${q(url)}` },
    { key: "linkedin", label: "LinkedIn", icon: G.linkedin, href: `https://www.linkedin.com/sharing/share-offsite/?url=${q(url)}` },
    { key: "facebook", label: "Facebook", icon: G.facebook, href: `https://www.facebook.com/sharer/sharer.php?u=${q(url)}` },
    { key: "telegram", label: "Telegram", icon: G.telegram, href: `https://t.me/share/url?url=${q(url)}&text=${q(text)}` },
    { key: "email", label: "Email", icon: G.email, href: `mailto:?subject=${q(title)}&body=${q(`${text}\n\n${url}`)}`, internal: true },
  ], [text, url, title, q]);

  return (
    <div className="share-root" data-closing={closing} ref={root}
      onAnimationEnd={(e) => { if (closing && e.target === e.currentTarget.querySelector(".share-panel")) onClosed(); }}>
      <div className="share-backdrop" onClick={onClose} aria-hidden="true" />
      <div className="share-panel" role="dialog" aria-modal="true" aria-labelledby={hid}>
        <TornSheet seed={31}>
          <div className="share-body">
            <div className="share-head">
              <h2 id={hid} className="share-title">{heading}</h2>
              <button type="button" className="icon-btn share-x" onClick={onClose} aria-label="Close">{Icon.close}</button>
            </div>

            <div className="share-preview" style={{ backgroundColor: p.bg, backgroundImage: paperUrl(preview.paper), backgroundSize: `${p.tile * 0.7}px` }}>
              <div className="share-preview-label">
                <span className="share-kicker">{preview.kicker}</span>
                <span className="share-preview-title">{preview.title}</span>
                {preview.line && <span className="share-preview-line">{preview.line}</span>}
              </div>
            </div>

            <label className="share-linklabel" htmlFor={`${hid}-url`}>Link</label>
            <div className="share-link">
              <span className="share-link-icon" aria-hidden="true">{G.link}</span>
              <input ref={input} id={`${hid}-url`} className="field share-input" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
              <button ref={copyBtn} type="button" className="btn btn-primary share-copy" data-done={copied} onClick={copy}>
                {copied ? <>{Icon.check}<span>Copied</span></> : <span>Copy</span>}
              </button>
            </div>

            <ul className="share-grid" aria-label="Share to">
              {canShare && (
                <li><button type="button" className="share-opt" onClick={nativeShare}><span className="share-ico">{G.share}</span><span>Share…</span></button></li>
              )}
              {targets.map((t) => (
                <li key={t.key}>
                  <a className="share-opt" href={t.href} {...(t.internal ? {} : { target: "_blank", rel: "noopener noreferrer" })}>
                    <span className="share-ico">{t.icon}</span><span>{t.label}</span>
                    {!t.internal && <span className="sr-only"> (opens in a new tab)</span>}
                  </a>
                </li>
              ))}
              {deck && (
                <li><button type="button" className="share-opt" onClick={saveImage} disabled={busy}><span className="share-ico">{G.image}</span><span>{busy ? "Making…" : "Save image"}</span></button></li>
              )}
            </ul>
            <p className="share-note" role="status" aria-live="polite">{copied ? "Link copied to your clipboard." : note}</p>
          </div>
        </TornSheet>
      </div>
    </div>
  );
}
