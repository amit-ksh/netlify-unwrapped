import { useState } from "react";
import type { FormEvent } from "react";
import { Button, Card, Input, useToast } from "@unwrapped/ui";
import type { ItemBase } from "../../shared/api";
import { addItem, errorMessage, isApiError, previewLink } from "../lib/api";
import { draftToRequest, emptyDraft, ItemForm } from "./ItemForm";
import type { ItemDraft } from "./ItemForm";

type Step = { kind: "link" } | { kind: "form"; draft: ItemDraft; notice?: string };

export function AddItem({ slug, onAdded }: { slug: string; onAdded: (item: ItemBase) => void }) {
  const toast = useToast();
  const [step, setStep] = useState<Step>({ kind: "link" });
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState<string | null>(null);
  const [fetching, setFetching] = useState(false);
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setStep({ kind: "link" });
    setUrl("");
  };

  const fetchPreview = async (e: FormEvent) => {
    e.preventDefault();
    const link = url.trim();
    if (!/^https?:\/\/\S+\.\S+/i.test(link)) return setUrlError("Needs a full https:// link");
    setUrlError(null);
    setFetching(true);
    try {
      const p = await previewLink(slug, link);
      setStep({ kind: "form", draft: { ...emptyDraft, url: link, title: p.title ?? "", imageUrl: p.imageUrl ?? "", priceText: p.priceText ?? "" } });
    } catch (err) {
      if (isApiError(err, "preview_failed")) {
        setStep({ kind: "form", draft: { ...emptyDraft, url: link }, notice: "Couldn't read that page. Fill it in." });
      } else {
        toast(errorMessage(err), "error");
      }
    } finally {
      setFetching(false);
    }
  };

  const save = async (draft: ItemDraft) => {
    setSaving(true);
    try {
      onAdded(await addItem(slug, draftToRequest(draft)));
      toast("Added 🎀", "success");
      reset();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card cap className="flex flex-col gap-4 pt-6">
      <h2 className="text-xl">➕ Add a gift</h2>
      {step.kind === "link" ? (
        <>
          <form onSubmit={fetchPreview} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input label="Product link" value={url} onChange={(e) => setUrl(e.target.value)} error={urlError} inputMode="url" autoComplete="off" placeholder="https://shop.example/headphones" />
            </div>
            <Button type="submit" loading={fetching}>
              Fetch
            </Button>
          </form>
          <button type="button" className="min-h-11 w-fit cursor-pointer border-0 bg-transparent p-0 font-semibold text-evergreen underline underline-offset-4" onClick={() => setStep({ kind: "form", draft: emptyDraft })}>
            Add by hand
          </button>
        </>
      ) : (
        <>
          {step.notice && (
            <p role="status" className="rounded-xl bg-cranberry/10 p-3 font-semibold text-[#8f1d31]">
              {step.notice}
            </p>
          )}
          <ItemForm slug={slug} initial={step.draft} submitLabel="Add" busy={saving} onSubmit={(d) => void save(d)} onCancel={reset} />
        </>
      )}
    </Card>
  );
}
