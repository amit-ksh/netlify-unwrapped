import { createHash, timingSafeEqual } from "node:crypto";
import type { GiverItem, ItemBase, ListSummary, OwnerListView } from "../shared/api.ts";

export interface ListRow {
  id: string;
  slug: string;
  title: string;
  owner_name: string;
  owner_key_hash: string;
  unwrap_at: Date;
  unwrapped_at: Date | null;
  theme: ListSummary["theme"];
}

export interface ItemRow {
  id: string;
  url: string | null;
  title: string;
  image_url: string | null;
  price_text: string | null;
  note: string | null;
  position: number;
  removed_at: Date | null;
}

export const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");

export function matchesSecret(secret: string | undefined, stored: string | null): boolean {
  const expected = Buffer.from(stored ?? "", "hex");
  const candidate = Buffer.from(hash(secret ?? ""), "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export function listSummary(list: ListRow): ListSummary {
  return {
    slug: list.slug,
    title: list.title,
    ownerName: list.owner_name,
    unwrapAt: list.unwrap_at.toISOString(),
    status: list.unwrapped_at ? "unwrapped" : "open",
    theme: list.theme,
  };
}

export function itemBase(item: ItemRow): ItemBase {
  return {
    id: item.id,
    url: item.url,
    title: item.title,
    imageUrl: item.image_url,
    priceText: item.price_text,
    note: item.note,
    position: item.position,
  };
}

export function giverItem(item: ItemRow, claimed: boolean, mine: boolean): GiverItem {
  return { ...itemBase(item), claimed, mine, removed: item.removed_at !== null };
}

export function ownerOpen(list: ListRow, items: ItemRow[]): OwnerListView {
  return { list: { ...listSummary(list), status: "open" }, items: items.map(itemBase) };
}

export function ownerUnwrapped(
  list: ListRow,
  items: (ItemRow & { giver_name: string | null; message: string | null })[],
): OwnerListView {
  return {
    list: { ...listSummary(list), status: "unwrapped" },
    items: items.map((item) => ({
      ...itemBase(item),
      gift: item.giver_name ? { giverName: item.giver_name, message: item.message } : null,
    })),
  };
}
