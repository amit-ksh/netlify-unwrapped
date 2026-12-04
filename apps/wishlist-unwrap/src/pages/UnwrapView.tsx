import { useEffect, useRef, useState } from "react";
import { Navigate, useParams } from "react-router";
import { Badge, Button, GiftBox, useToast } from "@unwrapped/ui";
import type { OwnerItemUnwrapped } from "../../shared/api";
import { getOwnerList, isApiError } from "../lib/api";
import { burstFrom } from "../lib/confetti";
import { copyText, naturalList } from "../lib/format";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { useOwnerKey } from "../hooks/useOwnerKey";
import { useResource } from "../hooks/useResource";
import { ItemImage } from "../components/ItemImage";
import { LoadFailed } from "../components/LoadFailed";
import { OwnerOnly } from "../components/OwnerOnly";
import { PageSkeleton } from "../components/Skeletons";
import { Hero } from "../components/Hero";

const STAGGER_MS = 420;

function Revealed({ item, index }: { item: OwnerItemUnwrapped; index: number }) {
  if (!item.gift) return <span className="text-6xl opacity-60" aria-hidden="true">📦</span>;
  return <ItemImage src={item.imageUrl} index={index} className="size-full text-6xl" />;
}

function Caption({ item }: { item: OwnerItemUnwrapped }) {
  const { gift } = item;
  return (
    <div className="uw-fade-up flex flex-col items-center gap-2 text-center" aria-live="polite">
      <h3 className="break-words text-base leading-snug sm:text-lg">{item.title}</h3>
      {gift ? (
        <>
          <Badge tone="mine">from {gift.giverName}</Badge>
          {gift.message && (
            <blockquote className="uw-note m-0 mt-3">
              <span className="font-hand text-xl leading-tight sm:text-2xl">{gift.message}</span>
              <cite className="mt-1 block font-hand text-lg not-italic text-cranberry">— {gift.giverName}</cite>
            </blockquote>
          )}
        </>
      ) : (
        <Badge tone="taken">Still up for grabs</Badge>
      )}
    </div>
  );
}

export function UnwrapView() {
  const { slug = "" } = useParams();
  const toast = useToast();
  const { key } = useOwnerKey(slug);
  const { data, error, loading, reload } = useResource(() => (key ? getOwnerList(slug) : Promise.reject(null)), `${slug}:${key}`);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [unwrappingAll, setUnwrappingAll] = useState(false);
  const tiles = useRef(new Map<string, HTMLElement>());
  const timers = useRef<number[]>([]);
  useDocumentTitle(data ? `Unwrap ${data.list.title}` : "Unwrap");
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const items = data?.list.status === "unwrapped" ? (data.items as OwnerItemUnwrapped[]) : [];
  const total = items.length;
  const allOpen = total > 0 && opened.size === total;
  useEffect(() => {
    if (allOpen) void burstFrom(null);
  }, [allOpen]);

  if (!key) return <OwnerOnly slug={slug} />;
  if (loading) return <PageSkeleton />;
  if (isApiError(error, "unauthorized")) return <OwnerOnly slug={slug} />;
  if (error && !data) return <LoadFailed error={error} onRetry={reload} />;
  if (!data) return null;
  if (data.list.status === "open") return <Navigate to={`/m/${slug}`} replace />;

  const { list } = data;
  const open = (item: OwnerItemUnwrapped) => {
    setOpened((prev) => new Set(prev).add(item.id));
    if (item.gift) setTimeout(() => void burstFrom(tiles.current.get(item.id) ?? null), 380);
  };

  const unwrapAll = () => {
    setUnwrappingAll(true);
    const remaining = items.filter((i) => !opened.has(i.id));
    remaining.forEach((item, n) => {
      timers.current.push(window.setTimeout(() => {
        open(item);
        if (n === remaining.length - 1) setUnwrappingAll(false);
      }, n * STAGGER_MS));
    });
  };

  const thankEveryone = async () => {
    const names = [...new Set(items.flatMap((i) => (i.gift ? [i.gift.giverName] : [])))];
    if (!names.length) return toast("Nobody has claimed a gift yet.");
    const note = `Thank you ${naturalList(names)} for my gifts, I love them! 💝 — ${list.ownerName}`;
    toast((await copyText(note)) ? "Thank-you message copied. Paste it in your chat!" : "Couldn't copy the message.", "success");
  };

  return (
    <div className="flex flex-col gap-6 pt-6">
      <Hero>
      <header className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-4 pb-2 pt-2 text-center sm:px-6 sm:text-left">
        <div>
          <p className="font-hand text-3xl text-kicker">It's unwrap day, {list.ownerName}!</p>
          <h1 className="uw-frosty text-4xl sm:text-5xl">{list.title}</h1>
        </div>
        <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
          <div className="w-full max-w-xs">
            <p className="mb-1.5 text-sm font-bold" aria-live="polite">
              {opened.size} of {total} unwrapped
            </p>
            <div className="uw-progress" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={opened.size} aria-label="Gifts unwrapped">
              <div style={{ width: `${total ? (opened.size / total) * 100 : 0}%` }} />
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={unwrapAll} disabled={allOpen || unwrappingAll}>
              Unwrap all
            </Button>
            <Button variant="secondary" onClick={() => void thankEveryone()}>
              Thank everyone
            </Button>
          </div>
        </div>
      </header>
      </Hero>

      <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-10 p-0 pt-2 md:grid-cols-3 lg:gap-x-8">
        {items.map((item, index) => (
          <li key={item.id} className="flex flex-col gap-4" ref={(el) => void (el ? tiles.current.set(item.id, el) : tiles.current.delete(item.id))}>
            <GiftBox index={index} open={opened.has(item.id)} onOpen={() => open(item)} label={`Unwrap gift ${index + 1} of ${total}`}>
              <Revealed item={item} index={index} />
            </GiftBox>
            {opened.has(item.id) ? <Caption item={item} /> : <p className="mt-2 text-center text-sm font-semibold text-ink-soft">Tap to unwrap</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}
