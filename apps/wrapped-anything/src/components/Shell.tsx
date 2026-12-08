import type { ReactNode } from "react";
import { Link } from "react-router";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link to="/" className={`inline-flex min-h-11 items-center gap-2.5 font-display text-lg font-extrabold tracking-tight no-underline text-white ${className}`} aria-label="Wrapped Anything, home">
      <svg viewBox="0 0 64 64" width="30" height="30" aria-hidden="true">
        <defs><linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffd166" /><stop offset=".5" stopColor="#ff6bd6" /><stop offset="1" stopColor="#7df3ff" /></linearGradient></defs>
        <rect x="8" y="4" width="48" height="56" rx="12" fill="url(#lg)" />
        <path d="M22 42V22l10 12 10-12v20" fill="none" stroke="#0c0a14" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Wrapped Anything
    </Link>
  );
}

export function Page({ children, narrow = false }: { children: ReactNode; narrow?: boolean }) {
  return (
    <div className="relative min-h-dvh">
      <div className="aurora" aria-hidden="true" />
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <a className="inline-flex min-h-11 items-center text-sm font-semibold text-[color:var(--color-muted)] underline-offset-4 hover:text-white hover:underline" href="/#how">How it works</a>
      </header>
      <main id="main" className={`mx-auto w-full px-5 pb-20 sm:px-8 ${narrow ? "max-w-3xl" : "max-w-6xl"}`}>{children}</main>
      <footer className="page-footer mx-auto max-w-6xl px-5 pb-10 text-sm text-[color:var(--color-muted)] sm:px-8">
        Built for Netlify Unwrapped. AI Gateway writes the story, Netlify Database keeps the decks. Your raw file stays on your device.
      </footer>
    </div>
  );
}

export const Icon = {
  pause: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2" /><rect x="14" y="5" width="4" height="14" rx="1.2" /></svg>,
  play: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>,
  grid: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.6" /><rect x="13" y="4" width="7" height="7" rx="1.6" /><rect x="4" y="13" width="7" height="7" rx="1.6" /><rect x="13" y="13" width="7" height="7" rx="1.6" /></svg>,
  close: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  left: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>,
  right: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>,
  lock: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>,
  upload: <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>,
  check: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>,
};
