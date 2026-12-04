import { Link, Outlet } from "react-router";
import { GiftMark } from "./Logo";

export function AppShell() {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center px-4 py-3 sm:px-6">
        <Link to="/" className="inline-flex min-h-11 items-center gap-2 no-underline" aria-label="Wishlist Unwrap home">
          <GiftMark />
          <span className="font-display text-xl font-bold text-ink">Wishlist Unwrap</span>
        </Link>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-2 sm:px-6">
        <Outlet />
      </main>
      <footer className="px-4 pb-6 text-center text-sm text-ink-soft">Made with a lot of tape and a little Netlify Server.</footer>
    </div>
  );
}
