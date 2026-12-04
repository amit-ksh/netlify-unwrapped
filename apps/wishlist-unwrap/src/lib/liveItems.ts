import type { GiverItem, ItemBase, LiveEvent } from "../../shared/api";

const byPosition = <T extends ItemBase>(items: T[]) => [...items].sort((a, b) => a.position - b.position);

/** Apply a live event to the giver's item list. Events never carry giver names or messages. */
export function applyGiverEvent(items: GiverItem[], event: LiveEvent): GiverItem[] {
  switch (event.type) {
    case "claimed":
      return items.map((i) => (i.id === event.itemId ? { ...i, claimedCount: event.claimedCount, claimed: event.claimedCount >= i.quantity } : i));
    case "released":
      return items.map((i) => (i.id === event.itemId ? { ...i, claimedCount: event.claimedCount, claimed: event.claimedCount >= i.quantity } : i));
    case "item_added":
      return items.some((i) => i.id === event.item.id) ? items : byPosition([...items, { ...event.item, claimedCount: 0, claimed: false, mine: false, removed: false }]);
    case "item_updated":
      return byPosition(items.map((i) => (i.id === event.item.id ? { ...i, ...event.item, claimed: i.claimedCount >= event.item.quantity } : i)));
    case "item_removed":
      return items.flatMap((i) => (i.id !== event.itemId ? [i] : i.mine ? [{ ...i, removed: true }] : []));
    case "unwrapped":
      return items;
  }
}

/** Apply item events to the owner's list (which has no claim information). */
export function applyOwnerEvent<T extends ItemBase>(items: T[], event: LiveEvent): T[] {
  switch (event.type) {
    case "item_added":
      return items.some((i) => i.id === event.item.id) ? items : byPosition([...items, event.item as T]);
    case "item_updated":
      return byPosition(items.map((i) => (i.id === event.item.id ? { ...i, ...event.item } : i)));
    case "item_removed":
      return items.filter((i) => i.id !== event.itemId);
    default:
      return items;
  }
}
