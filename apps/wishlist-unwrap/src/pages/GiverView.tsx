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
import { Ticket } from "../components/Ticket";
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
      This page shows who claimed what.
    </StateView>
  );
}

interface ClaimSheetProps {
  slug: string;
  item: GiverItem | null;
  ownerName: string;
  onClose: () => void;
  onClaimed: (item: GiverItem) => void;
  onLost: (reason: "taken" | "locked" | "limit") => void;
}

function ClaimSheet({ slug, item, ownerName, onClose, onClaimed, onLost }: ClaimSheetProps) {
  const toast = useToast();
  const [name, setName] = useState(getGiverName());
  const [message, setMessage] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [voucher, setVoucher] = useState("");
  const [showVoucher, setShowVoucher] = useState(false);
  const [shared, setShared] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e?: FormEvent, sharedNetwork = false) => {
    e?.preventDefault();
    if (!item) return;
    if (!name.trim()) return setNameError("Add your name");
    setBusy(true);
    try {
      const res = await claimItem(slug, item.id, {
        giverName: name.trim(),
        message: message.trim() || null,
        voucherCode: voucher.trim() || null,
        ...(sharedNetwork ? { sharedNetwork: true } : {}),
      });
      setGiverName(name.trim());
      onClaimed(res.item);
      toast(`Claimed 🎁`, "success");
    } catch (err) {
      if (isApiError(err, "shared_network")) setShared(true);
      else if (isApiError(err, "limit_reached")) {
        toast("You already picked one 🎁", "error");
        onLost("limit");
      } else if (isApiError(err, "already_claimed")) onLost("taken");
      else if (isApiError(err, "locked")) onLost("locked");
      else toast(errorMessage(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={!!item} onClose={onClose} title={item ? `🎁 ${item.title}` : "Claim"}>
      <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-4">
        <Input label="Your first name" value={name} onChange={(e) => setName(e.target.value)} error={nameError} maxLength={40} autoComplete="given-name" />
        <Textarea
          label="Secret message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={280}
          rows={3}
          placeholder="Happy birthday!"
          hint={`🤫 ${message.length}/280`}
        />
        {showVoucher ? (
          <Input label="🎟️ Voucher code" value={voucher} onChange={(e) => setVoucher(e.target.value)} maxLength={80} autoComplete="off" hint="Revealed on unwrap day" />
        ) : (
          <button type="button" className="min-h-11 w-fit cursor-pointer border-0 bg-transparent p-0 text-left font-semibold text-evergreen underline underline-offset-4" onClick={() => setShowVoucher(true)}>
            🎟️ Add a voucher code
          </button>
        )}
        {shared && (
          <div role="alert" className="flex flex-col gap-2 rounded-xl border border-gold bg-[#fbf0d6] p-3 text-[#4d3606]">
            <p className="m-0 font-semibold">📶 Shared Wi-Fi? Someone here already claimed.</p>
            <Button type="button" variant="secondary" loading={busy} onClick={() => void submit(undefined, true)}>
              Claim anyway
            </Button>
          </div>
        )}
        {!shared && (
          <Button type="submit" size="lg" block loading={busy}>
            Claim
          </Button>
        )}
      </form>
    </Modal>
  );
}

function ItemCard({ item, index, closed, hasPick, ownerName, onClaim, onRelease, releasing }: {
  item: GiverItem;
  hasPick: boolean;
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
    <Badge tone="mine">Yours</Badge>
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
          {item.quantity > 1 && !item.claimed && (
            <p className="uw-units mt-2" aria-label={`${item.quantity - item.claimedCount} of ${item.quantity} left`}>
              <span aria-hidden="true" className="inline-flex gap-1">
                {Array.from({ length: Math.min(item.quantity, 10) }, (_, n) => (
                  <i key={n} className={n < item.claimedCount ? "on" : ""} />
                ))}
              </span>
              {item.quantity - item.claimedCount}/{item.quantity} left
            </p>
          )}
          {item.note && <p className="mt-2 font-hand text-xl leading-snug text-ink-soft">“{item.note}”</p>}
        </div>
        {item.couponCode && <Ticket code={item.couponCode} icon="🏷️" />}
        {item.mine ? (
          <Button variant="ghost" size="sm" onClick={onRelease} loading={releasing} aria-label={`Release ${item.title}`}>
            Release
          </Button>
        ) : closed ? null : item.claimed ? (
          null
        ) : hasPick ? (
          <Button block disabled title="1 per person" aria-label={`Claim ${item.title} (1 per person)`}>
            🔒 1 per person
          </Button>
        ) : (
          <Button onClick={onClaim} block aria-label={`Claim ${item.title}`}>
            Claim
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
      if (event.type === "claimed" && item && !item.claimed && !item.mine && event.claimedCount >= item.quantity) toast(`${item.title} claimed 🎁`);
      else if (event.type === "released" && item?.claimed && !item.mine) toast(`${item.title} is free`);
      else if (event.type === "item_added") toast(`New: ${event.item.title}`);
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
  const hasPick = !!data.myClaimItemId || items.some((i) => i.mine);
  const replaceItem = (next: GiverItem) => patch((v) => ({ ...v, myClaimItemId: next.mine ? next.id : v.myClaimItemId, items: v.items.map((i) => (i.id === next.id ? next : i)) }));

  const release = async (item: GiverItem) => {
    setReleasingId(item.id);
    try {
      await releaseItem(slug, item.id);
      patch((v) => ({
        ...v,
        myClaimItemId: null,
        items: v.items.flatMap((i) => {
          if (i.id !== item.id) return [i];
          if (i.removed) return [];
          const claimedCount = Math.max(0, i.claimedCount - 1);
          return [{ ...i, claimedCount, claimed: claimedCount >= i.quantity, mine: false }];
        }),
      }));
      toast("Released");
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setReleasingId(null);
    }
  };

  const onLost = (reason: "taken" | "locked" | "limit") => {
    setClaiming(null);
    if (reason === "locked") close();
    else if (reason === "taken") toast("Just taken! Pick another 🎁", "error");
    void reload();
  };

  return (
    <div className="flex flex-col gap-6 pt-6">
      <Hero>
        <header className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 pb-2 pt-2 sm:flex-row sm:items-end sm:justify-between sm:px-6">
          <div>
            <p className="font-hand text-2xl text-kicker">{list.ownerName}'s wishlist</p>
            <h1 className="uw-frosty text-4xl sm:text-5xl">{list.title}</h1>
            <p className="mt-1 text-ink-soft">🗓️ {formatDate(list.unwrapAt)}</p>
          </div>
          {!closed && <Countdown to={list.unwrapAt} onDone={() => void reload()} />}
        </header>
      </Hero>

      {closed ? (
        <div className="uw-banner uw-banner--gold font-semibold" role="status">
          🎀 Closed. {list.ownerName} unwrapped!
        </div>
      ) : (
        <p className="uw-banner uw-banner--secret">
          <span aria-hidden="true">🤐</span>
          <span>
            <strong>Your secret is safe.</strong>
          </span>
        </p>
      )}

      {items.length === 0 ? (
        <StateView emoji="❄️" title="Nothing yet" />
      ) : (
        <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, index) => (
            <li key={item.id}>
              <ItemCard
                item={item}
                index={index}
                closed={closed}
                hasPick={hasPick}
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
