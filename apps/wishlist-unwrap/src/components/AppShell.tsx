import { useState } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { HeroSlot } from "./Hero";
import { GiftMark } from "./Logo";
import { MusicToggle } from "./MusicToggle";
import { Fx, Hill, Lights, Pines } from "./Scene";

export function AppShell() {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  // The unwrap screen is the signature moment: the whole page becomes the night sky.
  const night = /\/unwrap\/?$/.test(useLocation().pathname);
  return (
    <HeroSlot.Provider value={slot}>
      <div className={`uw-shell flex min-h-dvh flex-col${night ? " is-night uw-dark" : ""}`}>
        <div className="uw-sky uw-dark">
          <Fx />
          <Lights />
          <header className="uw-sky__bar mx-auto flex w-full max-w-5xl items-center px-4 pb-2 pt-10 sm:px-6">
            <Link to="/" className="inline-flex min-h-11 items-center gap-2 no-underline" aria-label="Wishlist Unwrap home">
              <GiftMark />
              <span className="font-display text-xl font-bold text-ink">Wishlist Unwrap</span>
            </Link>
            <MusicToggle />
          </header>
          <div ref={setSlot} className="uw-sky__hero" />
          <Hill />
        </div>
        <main className="relative z-[2] mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-2 sm:px-6">
          <Outlet />
        </main>
        <footer className="uw-footer relative z-[1]">
          <p className="px-4 pb-2 text-center text-sm text-ink-soft">Made with a lot of tape, a little snow and Netlify Server.</p>
          <Pines />
        </footer>
      </div>
    </HeroSlot.Provider>
  );
}
