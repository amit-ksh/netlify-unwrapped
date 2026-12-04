import { useState } from "react";
import type { FormEvent } from "react";
import { Button, Input, Textarea } from "@unwrapped/ui";
import type { AddItemRequest } from "../../shared/api";
import { ItemImage } from "./ItemImage";

export interface ItemDraft {
  title: string;
  url: string;
  imageUrl: string;
  priceText: string;
  note: string;
}

export const emptyDraft: ItemDraft = { title: "", url: "", imageUrl: "", priceText: "", note: "" };

const orNull = (s: string) => s.trim() || null;
export const draftToRequest = (d: ItemDraft): AddItemRequest => ({
  title: d.title.trim(),
  url: orNull(d.url),
  imageUrl: orNull(d.imageUrl),
  priceText: orNull(d.priceText),
  note: orNull(d.note),
});

const isHttpUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

/** Editable item details: used for the link preview card, manual entry and editing. */
export function ItemForm({ initial, submitLabel, busy, onSubmit, onCancel }: {
  initial: ItemDraft;
  submitLabel: string;
  busy: boolean;
  onSubmit: (draft: ItemDraft) => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof ItemDraft, string>>>({});
  const set = (key: keyof ItemDraft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!draft.title.trim()) next.title = "What is it called?";
    if (draft.url.trim() && !isHttpUrl(draft.url)) next.url = "Links must start with http:// or https://";
    if (draft.imageUrl.trim() && !isHttpUrl(draft.imageUrl)) next.imageUrl = "Image links must start with http:// or https://";
    setErrors(next);
    if (!Object.keys(next).length) onSubmit(draft);
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {draft.imageUrl.trim() && isHttpUrl(draft.imageUrl) && <ItemImage src={draft.imageUrl.trim()} className="h-40 w-full rounded-xl" />}
      <Input label="Name" value={draft.title} onChange={set("title")} error={errors.title} maxLength={120} placeholder="Noise-cancelling headphones" />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Price (optional)" value={draft.priceText} onChange={set("priceText")} maxLength={30} placeholder="$35" />
        <Input label="Photo link (optional)" value={draft.imageUrl} onChange={set("imageUrl")} error={errors.imageUrl} inputMode="url" placeholder="https://..." />
      </div>
      <Input label="Product link (optional)" value={draft.url} onChange={set("url")} error={errors.url} inputMode="url" placeholder="https://..." />
      <Textarea label="Note for givers (optional)" value={draft.note} onChange={set("note")} maxLength={200} rows={2} placeholder="Size M, any colour but pink" />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
