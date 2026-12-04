import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { Button, Card, GiftBox, Input, RibbonDivider, useToast } from "@unwrapped/ui";
import { createDemo, createList, errorMessage } from "../lib/api";
import { defaultUnwrapDate, toDateInput, unwrapIso } from "../lib/format";
import { getGiverName, getMyLists, rememberList, setOwnerKey } from "../lib/storage";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { Hero } from "../components/Hero";

const STEPS = [
  { emoji: "📝", title: "List it", text: "Paste links to the things you'd love. We grab the photo and price." },
  { emoji: "💌", title: "Share it", text: "Send one link to your group chat. Friends claim gifts in secret." },
  { emoji: "🎁", title: "Unwrap it", text: "On the day, open each present and see who got you what." },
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
      <p className="mt-8 text-center font-hand text-2xl text-ink-soft">{open ? "Ooh, cosy!" : "Go on, tap it"}</p>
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
    if (!title.trim()) next.title = "Give your list a name";
    if (!ownerName.trim()) next.ownerName = "What should we call you?";
    const unwrapAt = date ? unwrapIso(date) : "";
    if (!date || new Date(unwrapAt).getTime() <= Date.now()) next.date = "Pick a day that hasn't happened yet";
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
      <Input label="Unwrap date" type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} error={errors.date} hint="Claims stay hidden from you until 9am on this day." />
      <Button type="submit" size="lg" block loading={busy}>
        Create my wishlist
      </Button>
    </form>
  );
}

function MyLists() {
  const lists = getMyLists();
  if (!lists.length) return null;
  return (
    <section aria-labelledby="my-lists" className="mt-10">
      <h2 id="my-lists" className="mb-3 text-xl">
        Your lists
      </h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {lists.map((l) => (
          <li key={l.slug}>
            <Link to={`/m/${l.slug}`} className="flex min-h-11 items-center justify-between rounded-xl border border-line bg-paper px-4 py-2 font-semibold text-ink no-underline shadow-sm hover:border-evergreen">
              <span>{l.title}</span>
              <span aria-hidden="true">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function Home() {
  const navigate = useNavigate();
  const toast = useToast();
  const [demoBusy, setDemoBusy] = useState(false);
  useDocumentTitle();

  const tryDemo = async () => {
    setDemoBusy(true);
    try {
      const { slug, ownerKey } = await createDemo();
      setOwnerKey(slug, ownerKey);
      navigate(`/m/${slug}/unwrap`);
    } catch (err) {
      toast(errorMessage(err), "error");
      setDemoBusy(false);
    }
  };

  return (
    <div className="pt-8">
      <Hero>
        <section className="mx-auto grid w-full max-w-5xl items-center gap-6 px-4 pb-2 pt-2 sm:px-6 md:grid-cols-[1.3fr_1fr] md:gap-8">
          <div className="flex flex-col gap-4 sm:gap-5">
            <p className="uw-pill">🎄 No sign-up. Ready in a minute.</p>
            <h1 className="uw-frosty text-[2.5rem] leading-[1.05] sm:text-6xl">
              Make a wishlist <span className="uw-warm">nobody can spoil.</span>
            </h1>
            <p className="max-w-xl text-lg text-ink-soft">Friends claim gifts in secret so nobody doubles up, and you stay surprised until unwrap day.</p>
            <div className="flex flex-wrap gap-3">
              <Button size="lg" onClick={tryDemo} loading={demoBusy}>
                Try the demo
              </Button>
              <a href="#create" className="uw-btn uw-btn--secondary uw-btn--lg">
                Start my list ↓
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
                <div className="mb-2 flex items-center gap-3">
                  <span className="grid size-10 place-items-center rounded-full bg-evergreen font-display text-lg font-bold text-white shadow-[0_0_0_3px_rgb(31_77_58/0.15)]">{i + 1}</span>
                  <span className="text-3xl" aria-hidden="true">
                    {s.emoji}
                  </span>
                </div>
                <h3 className="mb-1 text-xl">{s.title}</h3>
                <p className="text-ink-soft">{s.text}</p>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      <RibbonDivider className="my-10" />


      <section id="create" aria-labelledby="create-title" className="mx-auto max-w-lg scroll-mt-6">
        <Card cap className="p-6 pt-8 sm:p-8 sm:pt-10">
          <h2 id="create-title" className="mb-6 text-2xl">
            Start your wishlist
          </h2>
          <CreateForm />
        </Card>
        <MyLists />
      </section>
    </div>
  );
}
