import { useTitle } from "../lib/hooks";
import { PaperBand } from "./Paper";

export function LoadingScreen({ label = "Loading" }: { label?: string }) {
  useTitle(label);
  return (
    <div className="page" role="status" aria-live="polite">
      <PaperBand side="top" />
      <div className="grid flex-1 place-items-center px-6 text-center">
        <div>
          <p className="wordmark foil pulse" style={{ animation: "pulse 1.8s ease-in-out infinite" }} aria-hidden="true">wrapped anything</p>
          <p className="tagline">{label}…</p>
        </div>
      </div>
      <PaperBand side="bottom" />
    </div>
  );
}
