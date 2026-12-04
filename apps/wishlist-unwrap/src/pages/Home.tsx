import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { Button, Card, GiftBox, Input, RibbonDivider, useToast } from "@unwrapped/ui";
import { createList, errorMessage } from "../lib/api";
import { defaultUnwrapDate, toDateInput, unwrapIso } from "../lib/format";
import { getGiverName, getMyLists, rememberList, setOwnerKey } from "../lib/storage";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { Hero } from "../components/Hero";

const STEPS = [
  { emoji: "📝", title: "List it", text: "Add links or photos" },
  { emoji: "💌", title: "Share it", text: "Friends claim in secret" },
  { emoji: "🎁", title: "Unwrap it", text: "Open them on the day" },
] as const;

function HeroGift() {
  const [open, setOpen] = useState(false);
  const pop = () => {
    setOpen(true);
    setTimeout(() => setOpen(false), 2600);
  };
  return (
    <div className="mx-auto w-36 sm:w-56">
      <GiftBox index={0} open={open} onOpen={pop} label="Peek inside the sample gift">
        <span className="text-6xl" aria-hidden="true">
          🧣
        </span>
      </GiftBox>
      <p className="mt-8 text-center font-hand text-2xl text-ink-soft">{open ? "Ooh, cosy!" : "Tap it"}</p>
    </div>
  );
}

function CreateForm() {
  const navigate = useNavigate();
  const toast = useToast();
  const today = toDateInput(new Date());
  const [title, setTitle] = useState("");
  const [ownerName, setOwnerName] = useState(getGiverName());
  const [date, setDate] = useState(defaultUnwrapDate());
  const [errors, setErrors] = useState<{ title?: string; ownerName?: string; date?: string }>({});
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!title.trim()) next.title = "Name your list";
    if (!ownerName.trim()) next.ownerName = "Your name?";
    const unwrapAt = date ? unwrapIso(date) : "";
    if (!date || new Date(unwrapAt).getTime() <= Date.now()) next.date = "Pick a future day";
    setErrors(next);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const { slug, ownerKey } = await createList({ title: title.trim(), ownerName: ownerName.trim(), unwrapAt });
      setOwnerKey(slug, ownerKey);
      rememberList({ slug, title: title.trim() });
      navigate(`/m/${slug}#key=${ownerKey}`);
    } catch (err) {
      toast(errorMessage(err), "error");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Input label="List title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Riya's birthday wishes" maxLength={80} error={errors.title} autoComplete="off" />
      <Input label="Your name" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Riya" maxLength={40} error={errors.ownerName} autoComplete="given-name" />
      <Input label="Unwrap day" type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} error={errors.date} />
      <Button type="submit" size="lg" block loading={busy}>
        Create list
      </Button>
    </form>
  );
}

function MyLists() {
  const lists = getMyLists();
  return (
    <Card cap className="flex h-full flex-col p-6 pt-8 sm:p-8 sm:pt-10">
      <h2 id="my-lists" className="mb-6 flex items-center justify-between gap-2 text-2xl">
        Your lists
        {lists.length > 0 && <span className="rounded-full bg-evergreen px-2.5 py-0.5 text-sm font-bold text-white">{lists.length}</span>}
      </h2>
      {lists.length ? (
        <ul className="m-0 -mr-2 flex max-h-[22rem] list-none flex-col gap-2 overflow-y-auto p-0 pr-2">
          {lists.map((l) => (
            <li key={l.slug}>
              <Link to={`/m/${l.slug}`} className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-line bg-paper px-4 py-2 font-semibold text-ink no-underline shadow-sm hover:border-evergreen">
                <span className="min-w-0 truncate">🎁 {l.title}</span>
                <span aria-hidden="true">→</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line px-4 py-10 text-center text-ink-soft">
          <span className="text-4xl" aria-hidden="true">🎄</span>
          <p>No lists yet</p>
        </div>
      )}
    </Card>
  );
}

export function Home() {
  useDocumentTitle();

  return (
    <div className="pt-8">
      <Hero>
        <section className="mx-auto grid w-full max-w-5xl items-center gap-6 px-4 pb-2 pt-2 sm:px-6 md:grid-cols-[1.3fr_1fr] md:gap-8">
          <div className="flex flex-col gap-4 sm:gap-5">
            <p className="uw-pill">🎄 No sign-up</p>
            <h1 className="uw-frosty text-[2.5rem] leading-[1.05] sm:text-6xl">
              Make a wishlist <span className="uw-warm">nobody can spoil.</span>
            </h1>
            <p className="max-w-xl text-lg text-ink-soft">Claimed in secret. Surprise intact.</p>
            <div className="flex flex-wrap gap-3">
              <a href="#create" className="uw-btn uw-btn--primary uw-btn--lg">
                Start a list ↓
              </a>
            </div>
          </div>
          <HeroGift />
        </section>
      </Hero>

      <section aria-labelledby="how" className="mb-4">
        <h2 id="how" className="uw-sr-only">
          How it works
        </h2>
        <ol className="m-0 grid list-none gap-5 p-0 sm:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <Card lift cap className="h-full pt-6">
                <div className="flex items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-evergreen font-display text-lg font-bold text-white shadow-[0_0_0_3px_rgb(31_77_58/0.15)]">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xl">{s.title}</h3>
                    <p className="text-ink-soft">{s.text}</p>
                  </div>
                  <span className="text-3xl" aria-hidden="true">
                    {s.emoji}
                  </span>
                </div>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      <RibbonDivider className="my-10" />


      <section id="create" aria-labelledby="create-title" className="mx-auto grid max-w-lg scroll-mt-6 items-stretch gap-6 md:max-w-none md:grid-cols-2 lg:gap-8">
        <Card cap className="p-6 pt-8 sm:p-8 sm:pt-10">
          <h2 id="create-title" className="mb-6 text-2xl">
            New wishlist
          </h2>
          <CreateForm />
        </Card>
        <section aria-labelledby="my-lists">
          <MyLists />
        </section>
      </section>
    </div>
  );
}
