import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { Button, Card, Modal, useToast } from "@unwrapped/ui";
import type { ItemBase, LiveEvent, OwnerListView } from "../../shared/api";
import { errorMessage, getOwnerList, isApiError, removeItem, unwrapList, updateItem } from "../lib/api";
import { formatDate } from "../lib/format";
import { applyOwnerEvent } from "../lib/liveItems";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { useLiveEvents } from "../hooks/useLiveEvents";
import { useOwnerKey } from "../hooks/useOwnerKey";
import { useResource } from "../hooks/useResource";
import { AddItem } from "../components/AddItem";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Countdown } from "../components/Countdown";
import { draftToRequest, ItemForm } from "../components/ItemForm";
import type { ItemDraft } from "../components/ItemForm";
import { ItemImage } from "../components/ItemImage";
import { LoadFailed } from "../components/LoadFailed";
import { OwnerOnly } from "../components/OwnerOnly";
import { SharePanel } from "../components/SharePanel";
import { PageSkeleton } from "../components/Skeletons";
import { StateView } from "../components/StateView";
import { Hero } from "../components/Hero";

const toDraft = (i: ItemBase): ItemDraft => ({ title: i.title, url: i.url ?? "", imageUrl: i.imageUrl ?? "", priceText: i.priceText ?? "", note: i.note ?? "" });

function ItemRow({ item, index, count, onMove, onEdit, onRemove }: {
  item: ItemBase;
  index: number;
  count: number;
  onMove: (direction: -1 | 1) => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <li>
      <Card className="flex flex-col gap-1 p-3 sm:flex-row sm:items-center sm:gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <ItemImage src={item.imageUrl} index={index} className="size-16 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 break-words font-semibold leading-snug">{item.title}</p>
            <p className="truncate text-sm text-ink-soft">{[item.priceText, item.note].filter(Boolean).join(" · ") || "No price or note"}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center justify-end border-t border-line pt-1 sm:border-0 sm:pt-0">
          <Button variant="ghost" size="sm" className="uw-btn--icon" onClick={() => onMove(-1)} disabled={index === 0} aria-label={`Move ${item.title} up`}>
            ↑
          </Button>
          <Button variant="ghost" size="sm" className="uw-btn--icon" onClick={() => onMove(1)} disabled={index === count - 1} aria-label={`Move ${item.title} down`}>
            ↓
          </Button>
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label={`Edit ${item.title}`}>
            Edit
          </Button>
          <Button variant="ghost" size="sm" onClick={onRemove} aria-label={`Remove ${item.title}`}>
            Remove
          </Button>
        </div>
      </Card>
    </li>
  );
}

export function ManageView() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { key, forget } = useOwnerKey(slug);
  const { data, error, loading, reload, setData } = useResource(() => (key ? getOwnerList(slug) : Promise.reject(null)), `${slug}:${key}`);
  const [editing, setEditing] = useState<ItemBase | null>(null);
  const [removing, setRemoving] = useState<ItemBase | null>(null);
  const [confirmingUnwrap, setConfirmingUnwrap] = useState(false);
  const [busy, setBusy] = useState(false);
  useDocumentTitle(data?.list.title);

  const unwrapped = data?.list.status === "unwrapped";
  useEffect(() => {
    if (unwrapped) navigate(`/m/${slug}/unwrap`, { replace: true });
  }, [unwrapped, navigate, slug]);
  useEffect(() => {
    if (isApiError(error, "unauthorized")) forget();
    // forget is stable enough: it only clears storage and local state
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  const setItems = (fn: (items: ItemBase[]) => ItemBase[]) =>
    setData((view) => (view && view.list.status === "open" ? ({ ...view, items: fn(view.items) } as OwnerListView) : view));

  useLiveEvents(
    slug,
    (event: LiveEvent) => {
      if (event.type === "unwrapped") void reload();
      else setItems((items) => applyOwnerEvent(items, event));
    },
    () => void reload(),
  );

  if (!key) return <OwnerOnly slug={slug} />;
  if (loading) return <PageSkeleton />;
  if (isApiError(error, "unauthorized")) return <OwnerOnly slug={slug} />;
  if (error && !data) return <LoadFailed error={error} onRetry={reload} />;
  if (!data || unwrapped) return <PageSkeleton />;

  const { list, items } = data;

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    try {
      await task();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const move = async (index: number, direction: -1 | 1) => {
    const other = index + direction;
    const next = [...items];
    [next[index], next[other]] = [next[other]!, next[index]!];
    const renumbered = next.map((item, position) => ({ ...item, position }));
    setItems(() => renumbered);
    const changed = renumbered.filter((item) => item.position !== items.find((o) => o.id === item.id)?.position);
    try {
      await Promise.all(changed.map((item) => updateItem(slug, item.id, { position: item.position })));
    } catch (err) {
      toast(errorMessage(err), "error");
      void reload();
    }
  };

  const saveEdit = (draft: ItemDraft) =>
    run(async () => {
      const updated = await updateItem(slug, editing!.id, draftToRequest(draft));
      setItems((all) => all.map((i) => (i.id === updated.id ? updated : i)));
      setEditing(null);
      toast("Saved", "success");
    });

  const confirmRemove = () =>
    run(async () => {
      await removeItem(slug, removing!.id);
      setItems((all) => all.filter((i) => i.id !== removing!.id));
      setRemoving(null);
      toast("Removed from your list");
    });

  const unwrapNow = () =>
    run(async () => {
      await unwrapList(slug);
      navigate(`/m/${slug}/unwrap`);
    });

  return (
    <div className="flex flex-col gap-6 pt-6">
      <Hero>
        <header className="mx-auto w-full max-w-5xl px-4 pb-2 pt-2 sm:px-6">
          <p className="font-hand text-2xl text-kicker">Your wishlist</p>
          <h1 className="uw-frosty text-4xl sm:text-5xl">{list.title}</h1>
          <p className="mt-1 text-ink-soft">Unwraps on {formatDate(list.unwrapAt)}</p>
        </header>
      </Hero>

      <p className="uw-banner uw-banner--gold font-semibold">
        <span aria-hidden="true">🤫</span>
        <span>Claims are hidden from you — that's the point. Add ideas, share the link, and wait for the big day.</span>
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-6 lg:order-1">
          <AddItem slug={slug} onAdded={(item) => setItems((all) => (all.some((i) => i.id === item.id) ? all : [...all, item]))} />
          {items.length === 0 ? (
            <StateView compact emoji="🛍️" title="Your list is empty">
              Paste a link above to add your first idea. Three or four is a great start.
            </StateView>
          ) : (
            <section aria-labelledby="items-title" className="flex flex-col gap-3">
              <h2 id="items-title" className="text-xl">
                {items.length} {items.length === 1 ? "idea" : "ideas"} on your list
              </h2>
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {items.map((item, i) => (
                  <ItemRow key={item.id} item={item} index={i} count={items.length} onMove={(d) => void move(i, d)} onEdit={() => setEditing(item)} onRemove={() => setRemoving(item)} />
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:order-2">
          <Card cap className="flex min-w-0 flex-col items-start gap-3 pt-6">
            <h2 className="text-xl">Countdown to unwrap</h2>
            <Countdown to={list.unwrapAt} onDone={() => void reload()} />
            <Button variant="secondary" onClick={() => setConfirmingUnwrap(true)} disabled={items.length === 0}>
              Unwrap now
            </Button>
          </Card>
          <SharePanel slug={slug} ownerName={list.ownerName} title={list.title} />
        </aside>
      </div>

      <Modal open={!!editing} onClose={() => setEditing(null)} title="Edit this idea">
        {editing && <ItemForm initial={toDraft(editing)} submitLabel="Save changes" busy={busy} onSubmit={(d) => void saveEdit(d)} onCancel={() => setEditing(null)} />}
      </Modal>
      <ConfirmDialog open={!!removing} title="Remove this idea?" confirmLabel="Remove" danger busy={busy} onConfirm={() => void confirmRemove()} onCancel={() => setRemoving(null)}>
        “{removing?.title}” will disappear from your list. If someone already claimed it, they'll be told it was removed.
      </ConfirmDialog>
      <ConfirmDialog open={confirmingUnwrap} title="Unwrap now?" confirmLabel="Unwrap everything" busy={busy} onConfirm={() => void unwrapNow()} onCancel={() => setConfirmingUnwrap(false)}>
        This closes claiming for everyone. You'll see who gave what, and you can't undo it.
      </ConfirmDialog>
    </div>
  );
}
