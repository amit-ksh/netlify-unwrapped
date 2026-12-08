import { useTitle } from "../lib/hooks";

export function LoadingScreen({ label = "Loading" }: { label?: string }) {
  useTitle(label);
  return (
    <div className="fixed inset-0 grid place-items-center" role="status" aria-live="polite">
      <div className="aurora" aria-hidden="true" />
      <div className="skeleton h-[min(80dvh,860px)] w-[min(92vw,484px)] rounded-[28px]" aria-hidden="true" />
      <p className="sr-only">{label}…</p>
    </div>
  );
}
