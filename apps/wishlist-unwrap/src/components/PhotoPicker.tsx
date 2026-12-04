import { useId, useRef, useState } from "react";
import type { DragEvent } from "react";
import { Input } from "@unwrapped/ui";
import { errorMessage, uploadImage } from "../lib/api";
import { prepareImage } from "../lib/image";
import { ItemImage } from "./ItemImage";

export const isHttpUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());
export const isUploadedPath = (s: string) => /^\/api\/images\/\S+$/.test(s.trim());
export const isImageValue = (s: string) => isHttpUrl(s) || isUploadedPath(s);

type Mode = "upload" | "link";

/** Photo for an item: upload (downscaled in the browser) or paste a link. Both show a thumbnail with a remove button. */
export function PhotoPicker({ slug, value, onChange, error }: { slug: string; value: string; onChange: (v: string) => void; error?: string }) {
  const id = useId();
  const [mode, setMode] = useState<Mode>(() => (isHttpUrl(value) ? "link" : "upload"));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const current = value.trim();
  const uploaded = isUploadedPath(current);

  const handle = async (file: File | undefined) => {
    if (!file) return;
    setProblem(null);
    setBusy(true);
    try {
      onChange(await uploadImage(slug, await prepareImage(file)));
    } catch (err) {
      setProblem(errorMessage(err));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void handle(e.dataTransfer.files[0]);
  };

  const thumb = (
    <div className="flex items-center gap-3">
      <ItemImage src={current} className="size-16 shrink-0 rounded-xl" />
      <button type="button" onClick={() => onChange("")} aria-label="Remove photo" className="uw-btn uw-btn--ghost uw-btn--icon cursor-pointer">
        ✕
      </button>
    </div>
  );

  const seg = (m: Mode, icon: string, label: string) => (
    <button
      type="button"
      aria-pressed={mode === m}
      onClick={() => {
        setMode(m);
        setProblem(null);
      }}
      className={`inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-full border-0 px-4 text-sm font-bold ${mode === m ? "bg-evergreen text-white" : "bg-transparent text-ink-soft"}`}
    >
      <span aria-hidden="true">{icon}</span>
      {label}
    </button>
  );

  return (
    <div className="flex flex-col gap-2" role="group" aria-labelledby={`${id}-l`}>
      <div className="flex items-center justify-between gap-3">
        <span id={`${id}-l`} className="font-semibold">
          Photo
        </span>
        <div className="flex w-56 gap-1 rounded-full border border-line bg-paper p-1">
          {seg("upload", "📷", "Upload")}
          {seg("link", "🔗", "Link")}
        </div>
      </div>

      {busy ? (
        <div className="flex min-h-16 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-line text-ink-soft" role="status">
          <span className="uw-spin" aria-hidden="true" /> <span className="text-sm font-semibold">Uploading…</span>
        </div>
      ) : mode === "upload" || uploaded ? (
        current && isImageValue(current) ? (
          thumb
        ) : (
          <>
            <input ref={fileRef} type="file" accept="image/*" className="uw-sr-only" id={`${id}-f`} aria-label="Choose a photo" onChange={(e) => void handle(e.target.files?.[0])} />
            <label
              htmlFor={`${id}-f`}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={onDrop}
              className={`flex min-h-16 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed px-3 text-sm font-semibold ${over ? "border-evergreen bg-evergreen/10" : "border-line text-ink-soft"}`}
            >
              <span aria-hidden="true">📷</span> Tap or drop a photo
            </label>
          </>
        )
      ) : (
        <div className="flex items-start gap-3">
          <div className="flex-1">
            <Input label="Photo link" value={value} onChange={(e) => onChange(e.target.value)} inputMode="url" placeholder="https://..." error={error} />
          </div>
          {isHttpUrl(current) && <ItemImage src={current} className="mt-7 size-12 shrink-0 rounded-lg" />}
        </div>
      )}
      {(problem || (error && mode === "upload")) && (
        <p role="alert" className="text-sm font-semibold text-[#8f1d31]">
          {problem ?? error}
        </p>
      )}
    </div>
  );
}
