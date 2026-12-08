import type { ReactNode } from "react";
import { Link } from "react-router";
import { PaperBand } from "./Paper";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link to="/" className={`inline-flex min-h-11 items-center no-underline ${className}`} aria-label="Wrapped Anything, home">
      <span className="foil font-display text-[1.6rem] font-normal lowercase leading-none tracking-[.01em]">wrapped anything</span>
    </Link>
  );
}

/** Page chrome: torn paper bands top and bottom around the content. `bare` drops the small logo header (Home shows the wordmark itself). */
export function Page({ children, narrow = false, bare = false }: { children: ReactNode; narrow?: boolean; bare?: boolean }) {
  return (
    <div className="page">
      <PaperBand side="top" />
      {!bare && (
        <header className="mx-auto flex w-full max-w-6xl justify-center px-5 pt-1 sm:px-8">
          <Logo />
        </header>
      )}
      <main id="main" className={`page-main mx-auto w-full flex-1 px-5 pb-6 pt-4 sm:px-8 ${narrow ? "max-w-3xl" : "max-w-5xl"}`}>{children}</main>
      <PaperBand side="bottom" />
    </div>
  );
}

export const Icon = {
  pause: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2" /><rect x="14" y="5" width="4" height="14" rx="1.2" /></svg>,
  play: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>,
  grid: <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="4" y="4" width="7" height="7" rx="1.2" /><rect x="13" y="4" width="7" height="7" rx="1.2" /><rect x="4" y="13" width="7" height="7" rx="1.2" /><rect x="13" y="13" width="7" height="7" rx="1.2" /></svg>,
  close: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>,
  share: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 15V4M8 8l4-4 4 4" /><path d="M5 12v6.5A1.5 1.5 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500V12" /></svg>,
  left: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>,
  right: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>,
  lock: <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>,
  upload: <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></svg>,
  check: <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>,
};
