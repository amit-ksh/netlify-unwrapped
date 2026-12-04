import type { ReactNode } from "react";

/** A centered message used for empty, error and gate screens, in a frosted card under a snow cap. */
export function StateView({ emoji, art, title, children, actions, compact }: { emoji: string; art?: ReactNode; title: string; children?: ReactNode; actions?: ReactNode; compact?: boolean }) {
  return (
    <section className={`uw-card uw-card--cap mx-auto flex max-w-md flex-col items-center gap-4 text-center ${compact ? "my-2 px-6 py-8" : "mt-10 px-6 py-10 sm:px-10"}`}>
      {art ? (
        <div className="-mb-1">{art}</div>
      ) : (
        <div className="text-6xl" aria-hidden="true">
          {emoji}
        </div>
      )}
      {compact ? <h2 className="text-2xl">{title}</h2> : <h1 className="text-3xl">{title}</h1>}
      {children && <p className="text-ink-soft">{children}</p>}
      {actions && <div className="mt-2 flex flex-wrap justify-center gap-3">{actions}</div>}
    </section>
  );
}
