import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router";
import { Badge, Button, Card, Input, Modal, Textarea, useToast } from "@unwrapped/ui";
import type { GiverItem, GiverListView, LiveEvent } from "../../shared/api";
import { claimItem, errorMessage, isApiError, releaseItem, getGiverList } from "../lib/api";
import { applyGiverEvent } from "../lib/liveItems";
import { formatDate } from "../lib/format";
import { clearOwnerKey, getGiverName, getOwnerKey, setGiverName } from "../lib/storage";
import { useLiveEvents } from "../hooks/useLiveEvents";
import { useResource } from "../hooks/useResource";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { Countdown } from "../components/Countdown";
import { ItemImage } from "../components/ItemImage";
import { LoadFailed } from "../components/LoadFailed";
import { PageSkeleton } from "../components/Skeletons";
import { StateView } from "../components/StateView";
import { Hero } from "../components/Hero";
import { PeekingSnowman } from "../components/Scene";

function NoPeeking({ ownerName, slug, onNotOwner }: { ownerName: string; slug: string; onNotOwner: () => void }) {
  return (
    <StateView
      emoji="🙈"
      art={<PeekingSnowman />}
      title={`No peeking, ${ownerName}!`}
      actions={
        <>
          <Link to={`/m/${slug}`} className="uw-btn uw-btn--primary uw-btn--lg">
            Back to my list
          </Link>
          <Button variant="ghost" onClick={onNotOwner}>
            I'm not the owner
          </Button>
        </>
      }
    >
      This is the page your friends see, and it shows who has claimed what. That would spoil the surprise.
    </StateView>
  );
}

interface ClaimSheetProps {
  slug: string;
  item: GiverItem | null;
  ownerName: string;
  onClose: () => void;
  onClaimed: (item: GiverItem) => void;
  onLost: (reason: "taken" | "locked") => void;
}

function ClaimSheet({ slug, item, ownerName, onClose, onClaimed, onLost }: ClaimSheetProps) {
  const toast = useToast();
  const [name, setName] = useState(getGiverName());
  const [message, setMessage] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!item) return;
    if (!name.trim()) return setNameError("Your first name, so they know who to thank");
    setBusy(true);
    try {
      const res = await claimItem(slug, item.id, { giverName: name.trim(), message: message.trim() || null });
      setGiverName(name.trim());
      onClaimed(res.item);
      toast(`It's yours to give: ${res.item.title} 🎁`, "success");
    } catch (err) {
      if (isApiError(err, "already_claimed")) onLost("taken");
      else if (isApiError(err, "locked")) onLost("locked");
      else toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!item} onClose={onClose} title={item ? `Give “${item.title}”` : "Claim"}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Input label="Your first name" value={name} onChange={(e) => setName(e.target.value)} error={nameError} maxLength={40} autoComplete="given-name" />
        <Textarea
          label="A secret message (optional)"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={280}
          rows={3}
          placeholder="Happy birthday! Hope this fits..."
          hint={`Only ${ownerName} sees this, on unwrap day. ${message.length}/280`}
        />
        <Button type="submit" size="lg" block loading={busy}>
          Claim this gift
        </Button>
      </form>
    </Modal>
  );
}

function ItemCard({ item, index, closed, ownerName, onClaim, onRelease, releasing }: {
  item: GiverItem;
  index: number;
  closed: boolean;
  ownerName: string;
  onClaim: () => void;
  onRelease: () => void;
  releasing: boolean;
}) {
  const badge = item.removed ? (
    <Badge tone="alert">Removed by {ownerName}</Badge>
  ) : item.mine ? (
    <Badge tone="mine">You're giving this</Badge>
  ) : item.claimed ? (
    <Badge tone="taken">Taken</Badge>
  ) : (
    <Badge>Available</Badge>
  );
  return (
    <Card flush lift cap className={`flex h-full flex-col ${item.removed ? "opacity-70" : ""} ${item.mine ? "ring-2 ring-gold" : ""}`}>
      <div className="relative">
        <ItemImage src={item.imageUrl} index={index} className="h-44 w-full" />
        <div className="absolute left-2 top-4">{badge}</div>
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="flex-1">
          <h3 className="text-lg leading-snug">{item.url ? <a href={item.url} target="_blank" rel="noreferrer noopener" className="text-ink no-underline hover:underline">{item.title}</a> : item.title}</h3>
          {item.priceText && <p className="mt-0.5 font-semibold text-evergreen">{item.priceText}</p>}
          {item.note && <p className="mt-2 font-hand text-xl leading-snug text-ink-soft">“{item.note}”</p>}
        </div>
        {item.mine ? (
          <Button variant="ghost" size="sm" onClick={onRelease} loading={releasing}>
            Changed your mind?
          </Button>
        ) : closed ? null : item.claimed ? (
          <p className="text-center text-sm text-ink-soft">Someone's got this one</p>
        ) : (
          <Button onClick={onClaim} block>
            Claim this gift
          </Button>
        )}
      </div>
    </Card>
  );
}

export function GiverView() {
  const { slug = "" } = useParams();
  const toast = useToast();
  const { data, error, loading, reload, setData } = useResource(() => getGiverList(slug), slug);
  const [claiming, setClaiming] = useState<GiverItem | null>(null);
  const [releasingId, setReleasingId] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState(() => !!getOwnerKey(slug));
  const latest = useRef<GiverListView | null>(null);
  latest.current = data;
  useDocumentTitle(data ? `${data.list.ownerName}'s wishlist` : null);

  const patch = (fn: (view: GiverListView) => GiverListView) => setData((view) => (view ? fn(view) : view));
  const close = () => patch((v) => ({ ...v, list: { ...v.list, status: "unwrapped" } }));

  useLiveEvents(
    slug,
    (event: LiveEvent) => {
      const view = latest.current;
      if (!view) return;
      const item = "itemId" in event ? view.items.find((i) => i.id === event.itemId) : undefined;
      if (event.type === "claimed" && item && !item.claimed && !item.mine) toast(`Someone just claimed ${item.title} 🎁`);
      else if (event.type === "released" && item?.claimed && !item.mine) toast(`${item.title} is free again`);
      else if (event.type === "item_added") toast(`${view.list.ownerName} added ${event.item.title}`);
      if (event.type === "unwrapped") close();
      else patch((v) => ({ ...v, items: applyGiverEvent(v.items, event) }));
    },
    () => void reload(),
  );

  if (loading) return <PageSkeleton />;
  if (error && !data) return <LoadFailed error={error} onRetry={reload} />;
  if (!data) return null;

  const { list, items } = data;
  if (isOwner) {
    return (
      <NoPeeking
        ownerName={list.ownerName}
        slug={slug}
        onNotOwner={() => {
          clearOwnerKey(slug);
          setIsOwner(false);
        }}
      />
    );
  }

  const closed = list.status === "unwrapped";
  const replaceItem = (next: GiverItem) => patch((v) => ({ ...v, items: v.items.map((i) => (i.id === next.id ? next : i)) }));

  const release = async (item: GiverItem) => {
    setReleasingId(item.id);
    try {
      await releaseItem(slug, item.id);
      patch((v) => ({ ...v, items: v.items.flatMap((i) => (i.id !== item.id ? [i] : i.removed ? [] : [{ ...i, claimed: false, mine: false }])) }));
      toast("No problem, it's free again.");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setReleasingId(null);
    }
  };

  const onLost = (reason: "taken" | "locked") => {
    setClaiming(null);
    if (reason === "locked") close();
    else toast("Someone just beat you to it! Pick another gift 🎁", "error");
    void reload();
  };

  return (
    <div className="flex flex-col gap-6 pt-6">
      <Hero>
        <header className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 pb-2 pt-2 sm:flex-row sm:items-end sm:justify-between sm:px-6">
          <div>
            <p className="font-hand text-2xl text-kicker">{list.ownerName}'s wishlist</p>
            <h1 className="uw-frosty text-4xl sm:text-5xl">{list.title}</h1>
            <p className="mt-1 text-ink-soft">Unwraps on {formatDate(list.unwrapAt)}</p>
          </div>
          {!closed && <Countdown to={list.unwrapAt} onDone={() => void reload()} />}
        </header>
      </Hero>

      {closed ? (
        <div className="uw-banner uw-banner--gold font-semibold" role="status">
          🎀 Claiming is closed — {list.ownerName} has unwrapped!
        </div>
      ) : (
        <p className="uw-banner uw-banner--secret">
          <span aria-hidden="true">🤐</span>
          <span>
            <strong>Your secret is safe.</strong> {list.ownerName} can't see who claimed what until unwrap day.
          </span>
        </p>
      )}

      {items.length === 0 ? (
        <StateView emoji="❄️" title="Nothing here yet">
          {list.ownerName} hasn't added any ideas. Check back soon, this page updates by itself.
        </StateView>
      ) : (
        <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, index) => (
            <li key={item.id}>
              <ItemCard
                item={item}
                index={index}
                closed={closed}
                ownerName={list.ownerName}
                onClaim={() => setClaiming(item)}
                onRelease={() => void release(item)}
                releasing={releasingId === item.id}
              />
            </li>
          ))}
        </ul>
      )}

      <ClaimSheet
        key={claiming?.id ?? "none"}
        slug={slug}
        item={claiming}
        ownerName={list.ownerName}
        onClose={() => setClaiming(null)}
        onClaimed={(item) => {
          replaceItem(item);
          setClaiming(null);
        }}
        onLost={onLost}
      />
    </div>
  );
}
