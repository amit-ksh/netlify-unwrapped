import type { ReactNode } from "react";
import { Link } from "react-router";
import { Page } from "./Shell";

export function ErrorScreen({ title, message, onRetry, children }: { title: string; message: string; onRetry?: () => void; children?: ReactNode }) {
  return (
    <Page narrow>
      <div className="reveal mt-10 text-center sm:mt-20" role="alert">
        <p className="font-display text-[clamp(5rem,26vw,11rem)] font-extrabold leading-none grad-text" aria-hidden="true">:(</p>
        <h1 className="mt-4 font-display text-3xl font-extrabold tracking-tight sm:text-5xl">{title}</h1>
        <p className="mx-auto mt-4 max-w-md text-lg text-[color:var(--color-muted)]">{message}</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {onRetry && <button type="button" className="btn btn-ghost" onClick={onRetry}>Try again</button>}
          <Link to="/" className="btn btn-primary">Make your own Wrapped</Link>
        </div>
        {children}
      </div>
    </Page>
  );
}
