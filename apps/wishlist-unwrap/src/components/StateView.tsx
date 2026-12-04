import type { ReactNode } from "react";

/** A centered message used for empty, error and gate screens. */
export function StateView({ emoji, title, children, actions }: { emoji: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
      <div className="text-6xl" aria-hidden="true">
        {emoji}
      </div>
      <h1 className="text-3xl">{title}</h1>
      {children && <p className="text-ink-soft">{children}</p>}
      {actions && <div className="mt-2 flex flex-wrap justify-center gap-3">{actions}</div>}
    </section>
  );
}
