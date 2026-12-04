import { useState } from "react";
import type { FormEvent } from "react";
import { Button, Input, Textarea } from "@unwrapped/ui";
import type { AddItemRequest } from "../../shared/api";
import { isHttpUrl, isImageValue, PhotoPicker } from "./PhotoPicker";

export interface ItemDraft {
  title: string;
  url: string;
  imageUrl: string;
  priceText: string;
  note: string;
  quantity: number;
  couponCode: string;
}

export const emptyDraft: ItemDraft = { title: "", url: "", imageUrl: "", priceText: "", note: "", quantity: 1, couponCode: "" };

const orNull = (s: string) => s.trim() || null;
export const draftToRequest = (d: ItemDraft): AddItemRequest => ({
  title: d.title.trim(),
  url: orNull(d.url),
  imageUrl: orNull(d.imageUrl),
  priceText: orNull(d.priceText),
  note: orNull(d.note),
  quantity: d.quantity,
  couponCode: orNull(d.couponCode),
});

/** Editable item details: used for the link preview card, manual entry and editing. */
export function ItemForm({ slug, initial, submitLabel, busy, onSubmit, onCancel }: {
  slug: string;
  initial: ItemDraft;
  submitLabel: string;
  busy: boolean;
  onSubmit: (draft: ItemDraft) => void;
  onCancel?: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof ItemDraft, string>>>({});
  const set = (key: "title" | "url" | "imageUrl" | "priceText" | "note" | "couponCode") => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: e.target.value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!draft.title.trim()) next.title = "What is it called?";
    if (draft.url.trim() && !isHttpUrl(draft.url)) next.url = "Start with https://";
    if (draft.imageUrl.trim() && !isImageValue(draft.imageUrl)) next.imageUrl = "Start with https://";
    setErrors(next);
    if (!Object.keys(next).length) onSubmit(draft);
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Input label="Name" value={draft.title} onChange={set("title")} error={errors.title} maxLength={120} placeholder="Noise-cancelling headphones" />
      <Input label="Price" value={draft.priceText} onChange={set("priceText")} maxLength={30} placeholder="$35" />
      <PhotoPicker slug={slug} value={draft.imageUrl} onChange={(v) => setDraft((d) => ({ ...d, imageUrl: v }))} error={errors.imageUrl} />
      <Input label="Product link" value={draft.url} onChange={set("url")} error={errors.url} inputMode="url" placeholder="https://..." />
      <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-[auto_1fr] min-[420px]:items-end">
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold" id="qty-label">Qty</span>
          <div className="uw-stepper" role="group" aria-labelledby="qty-label">
            <button type="button" aria-label="Fewer" disabled={draft.quantity <= 1} onClick={() => setDraft((d) => ({ ...d, quantity: Math.max(1, d.quantity - 1) }))}>−</button>
            <output aria-live="polite">{draft.quantity}</output>
            <button type="button" aria-label="More" disabled={draft.quantity >= 20} onClick={() => setDraft((d) => ({ ...d, quantity: Math.min(20, d.quantity + 1) }))}>+</button>
          </div>
        </div>
        <Input label="🏷️ Coupon" value={draft.couponCode} onChange={set("couponCode")} maxLength={40} placeholder="SAVE20" autoComplete="off" />
      </div>
      <Textarea label="Note" value={draft.note} onChange={set("note")} maxLength={200} rows={2} placeholder="Size M, no pink" />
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
