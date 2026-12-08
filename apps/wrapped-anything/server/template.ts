import type { DeckStats, Deck, Story, StoryCard, Verdict } from "../shared/api.ts";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export const fmt = (n: number): string => {
  const r = Number.isInteger(n) ? n : Math.round(n * 10) / 10;
  return r.toLocaleString("en-US", { maximumFractionDigits: 1 });
};
const argmax = (a: number[]) => a.indexOf(Math.max(...a));
const plural = (n: number, s: DeckStats["unit"]) => (n === 1 ? s.singular : s.plural);
const shortDate = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]?.slice(0, 3) ?? ""} ${Number(iso.slice(8, 10))}`;
const longDate = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1] ?? ""} ${Number(iso.slice(8, 10))}`;

export function measureText(m: NonNullable<DeckStats["measure"]>, value = m.total): string {
  const v = fmt(Math.round(value));
  return m.unitLabel && m.unitLabel.length <= 2 && !/[a-z0-9]/i.test(m.unitLabel) ? `${m.unitLabel}${v}` : `${v} ${m.unitLabel || m.name}`;
}

export function extraText(e: DeckStats["extras"][number]): string {
  if (typeof e.value === "string") return e.value;
  if (e.format === "percent") return `${Math.round(e.value * 100)}%`;
  return fmt(e.value);
}

export const DOMAIN_WORD: Record<DeckStats["domain"], string> = {
  books: "Books", movies: "Movies", fitness: "Fitness", music: "Music", meetings: "Meetings", spending: "Spending", code: "Code", games: "Chess", other: "Numbers",
};

const VERB: Record<DeckStats["domain"], string> = {
  books: "read", movies: "watched", fitness: "logged", music: "played", meetings: "sat through", spending: "made", code: "shipped", games: "played", other: "logged",
};

export function titleFor(stats: DeckStats, name?: string | null): string {
  const base = `${stats.year} in ${DOMAIN_WORD[stats.domain]}`;
  const owner = name?.trim();
  if (owner) {
    const t = `${owner}'s ${base}`;
    if (t.length <= 60) return t;
  }
  return `Your ${base}`;
}

const PERSONAS: Record<DeckStats["domain"], [string, string, string, string]> = {
  books: ["The Marathon Reader", "The Weekend Page-Turner", "The Midnight Finisher", "The Steady Bookworm"],
  movies: ["The Binge Strategist", "The Weekend Matinee Regular", "The Late-Night Screener", "The Steady Film Fan"],
  fitness: ["The Streak Machine", "The Weekend Warrior", "The After-Dark Mover", "The Steady Mover"],
  music: ["The Loyal Listener", "The Weekend Soundtrack", "The Midnight Playlist", "The Everyday Listener"],
  meetings: ["The Back-to-Back Survivor", "The Calendar Tetris Champion", "The After-Hours Attendee", "The Calendar Regular"],
  spending: ["The Daily Spender", "The Weekend Splurger", "The Late-Night Shopper", "The Steady Spender"],
  code: ["The Commit Streaker", "The Weekend Hacker", "The Midnight Committer", "The Steady Shipper"],
  games: ["The Relentless Grinder", "The Weekend Blitzer", "The Midnight Gambiteer", "The Steady Strategist"],
  other: ["The Creature of Habit", "The Weekend Regular", "The Night Owl", "The Steady Logger"],
};

export function personaFor(s: DeckStats): Story["persona"] {
  const [streak, weekend, night, steady] = PERSONAS[s.domain];
  const wkTotal = s.weekday.reduce((a, b) => a + b, 0) || 1;
  const weekendShare = (s.weekday[5]! + s.weekday[6]!) / wkTotal;
  const hrTotal = s.hours?.reduce((a, b) => a + b, 0) ?? 0;
  const nightShare = s.hours && hrTotal ? [22, 23, 0, 1, 2, 3, 4].reduce((a, h) => a + s.hours![h]!, 0) / hrTotal : 0;
  const peakDay = DAYS[argmax(s.weekday)]!;
  let name = steady;
  if (s.longestStreak.days >= 10) name = streak;
  else if (nightShare >= 0.3) name = night;
  else if (s.domain !== "meetings" && weekendShare >= 0.45) name = weekend;
  else if (s.domain === "meetings" && weekendShare < 0.02 && s.count > 100) name = weekend;
  const line = `Busiest on ${peakDay}s, with a ${s.longestStreak.days}-day streak at its best.`;
  return { name, line };
}

export function templateStory(s: DeckStats, name?: string | null): Story {
  const u = s.unit;
  const verb = VERB[s.domain];
  const perMonth = s.count / 12;
  const peakMonth = argmax(s.monthly);
  const peakDay = argmax(s.weekday);
  const mid: { priority: number; card: StoryCard }[] = [];
  const add = (priority: number, card: StoryCard) => mid.push({ priority, card });

  add(1, {
    kind: "number", ref: "count",
    headline: `${fmt(s.count)} ${plural(s.count, u)}`,
    body: `That's what you ${verb} in ${s.year}, across ${fmt(s.activeDays)} different days. Roughly ${fmt(perMonth)} a month.`,
  });
  if (s.measure) {
    add(2, {
      kind: "number", ref: "measure",
      headline: measureText(s.measure),
      body: s.measure.max !== undefined
        ? `Total ${s.measure.name} for the year. Your biggest single one: ${measureText(s.measure, s.measure.max)}.`
        : `Total ${s.measure.name} for the year. Not bad at all.`,
    });
  }
  add(3, {
    kind: "months", ref: "monthly",
    headline: `${MONTHS[peakMonth]} was your month`,
    body: `${fmt(s.monthly[peakMonth]!)} ${plural(s.monthly[peakMonth]!, u)} in ${MONTHS[peakMonth]}, your peak of the year.`,
  });
  if (s.top.length) {
    const t = s.top[0]!;
    add(4, {
      kind: "top", ref: "top",
      headline: t.label.length > 80 ? `${t.label.slice(0, 77)}...` : t.label,
      body: `Your most-visited${s.topName ? ` of all ${s.topName}` : ""}, with ${fmt(t.count)} ${plural(t.count, u)}.`.slice(0, 220),
    });
  }
  const peakHour = s.hours ? argmax(s.hours) : undefined;
  add(5, {
    kind: "rhythm", ref: peakHour !== undefined ? "hours" : "weekday",
    headline: `${DAYS[peakDay]}s are your day`,
    body: peakHour !== undefined
      ? `${fmt(s.weekday[peakDay]!)} on ${DAYS[peakDay]}s, and things peak around ${peakHour % 12 || 12}${peakHour < 12 ? "am" : "pm"}.`
      : `${fmt(s.weekday[peakDay]!)} on ${DAYS[peakDay]}s, more than any other day of the week.`,
  });
  add(6, {
    kind: "streak", ref: "longestStreak",
    headline: `${s.longestStreak.days} ${s.longestStreak.days === 1 ? "day" : "days"} in a row`,
    body: `From ${shortDate(s.longestStreak.start)} to ${shortDate(s.longestStreak.end)}, you showed up every single day.`,
  });
  add(7, {
    kind: "highlight", ref: "busiestDay",
    headline: `${longDate(s.busiestDay.date)} was the big one`,
    body: `${fmt(s.busiestDay.count)} ${plural(s.busiestDay.count, u)} in one day${s.busiestDay.labels[0] ? `, including ${s.busiestDay.labels[0]}` : ""}.`.slice(0, 220),
  });
  if (s.rating) {
    add(8, {
      kind: "number", ref: "rating",
      headline: `${fmt(s.rating.avg)} out of ${s.rating.max}`,
      body: `Your average rating across ${fmt(s.rating.count)} rated ${plural(s.rating.count, u)}. Generous or picky? You decide.`,
    });
  }
  const extra = s.extras[0];
  if (extra) {
    add(9, {
      kind: "number", ref: "extras", pick: extra.key,
      headline: `${extraText(extra)} ${extra.label}`.slice(0, 90),
      body: "A little detail from your year that only this data could tell.",
    });
  }
  const hl = s.highlights[0];
  if (hl) {
    add(10, {
      kind: "highlight", ref: "highlights", pick: "0",
      headline: hl.label.length > 80 ? `${hl.label.slice(0, 77)}...` : hl.label,
      body: `A ${hl.kind === "first" ? "way to start" : hl.kind === "last" ? "way to finish" : `${hl.kind} moment`} of your ${s.year}.`,
    });
  }

  const middle = mid.sort((a, b) => a.priority - b.priority).slice(0, 6).map((m) => m.card)
    ;
  const persona = personaFor(s);
  const cards: StoryCard[] = [
    {
      kind: "intro",
      headline: `Your ${s.year}, unwrapped`,
      body: `${name?.trim() ? `${name.trim()}, here` : "Here"} is your year in ${DOMAIN_WORD[s.domain].toLowerCase()}. Tap through, we'll go easy on you.`.slice(0, 220),
    },
    ...middle,
    { kind: "persona", headline: persona.name, body: persona.line },
    {
      kind: "outro",
      headline: `That's a wrap on ${s.year}`,
      body: "Share it with a friend and see who wins. Then make it a rivalry.",
    },
  ];
  return { title: titleFor(s, name), persona, cards, fallback: true };
}

export function templateVerdict(a: Deck, b: Deck): Verdict {
  const na = a.name?.trim() || "Deck A";
  const nb = b.name?.trim() || "Deck B";
  const sa = a.stats, sb = b.stats;
  const lines: string[] = [];
  const duel = (label: string, x: number, y: number, show: (n: number) => string) => {
    if (x === y) lines.push(`Dead heat on ${label}: ${show(x)} each.`);
    else lines.push(`${x > y ? na : nb} wins on ${label}, ${show(Math.max(x, y))} to ${show(Math.min(x, y))}.`);
  };
  duel(sa.unit.plural === sb.unit.plural ? sa.unit.plural : "volume", sa.count, sb.count, fmt);
  duel("longest streak", sa.longestStreak.days, sb.longestStreak.days, (n) => `${n} ${n === 1 ? "day" : "days"}`);
  duel("active days", sa.activeDays, sb.activeDays, fmt);
  if (sa.measure && sb.measure && sa.measure.name === sb.measure.name) {
    duel(sa.measure.name, sa.measure.total, sb.measure.total, (n) => measureText(sa.measure!, n));
  }
  const word = DOMAIN_WORD[sa.domain].toLowerCase();
  return { headline: `${na} vs ${nb}: a ${word} showdown`.slice(0, 90), lines: lines.slice(0, 4), fallback: true };
}
