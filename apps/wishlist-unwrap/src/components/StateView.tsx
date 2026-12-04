import type { ReactNode } from "react";

/** A centered message used for empty, error and gate screens. */
export function StateView({ emoji, title, children, actions, compact }: { emoji: string; title: string; children?: ReactNode; actions?: ReactNode; compact?: boolean }) {
  return (
    <section className={`mx-auto flex max-w-md flex-col items-center gap-4 text-center ${compact ? "py-6" : "py-16"}`}>
      <div className="text-6xl" aria-hidden="true">
        {emoji}
      </div>
      {compact ? <h2 className="text-2xl">{title}</h2> : <h1 className="text-3xl">{title}</h1>}
      {children && <p className="text-ink-soft">{children}</p>}
      {actions && <div className="mt-2 flex flex-wrap justify-center gap-3">{actions}</div>}
    </section>
  );
}
