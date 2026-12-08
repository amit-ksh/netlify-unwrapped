import type { ReactNode } from "react";
import { Link } from "react-router";
import { Page } from "./Shell";

export function ErrorScreen({ title, message, onRetry, mark = "oh no", children }: { title: string; message: string; onRetry?: () => void; mark?: string; children?: ReactNode }) {
  return (
    <Page narrow>
      <div className="reveal mt-6 text-center sm:mt-14" role="alert">
        <p className="foil font-display text-[clamp(4.5rem,24vw,9.5rem)] font-light lowercase leading-none" aria-hidden="true">{mark}</p>
        <h1 className="mx-auto mt-5 max-w-xl font-display text-[1.7rem] font-normal leading-tight sm:text-4xl">{title}</h1>
        <p className="mx-auto mt-3 max-w-md text-lg muted">{message}</p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {onRetry && <button type="button" className="btn btn-ghost" onClick={onRetry}>Try again</button>}
          <Link to="/" className="btn btn-primary">Make your own</Link>
        </div>
        {children}
      </div>
    </Page>
  );
}
