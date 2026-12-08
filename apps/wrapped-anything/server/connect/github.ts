import type { ConnectResponse, ConnectRow } from "../../shared/api.ts";
import { ConnectError, MAX_ROWS, clip, makeFetcher } from "./http.ts";
import type { ConnectResult, Fetcher } from "./http.ts";

export const GITHUB_USERNAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

const QUERY = `query($login: String!, $from: DateTime!, $to: DateTime!) {
  user(login: $login) {
    name login
    contributionsCollection(from: $from, to: $to) {
      totalCommitContributions totalPullRequestContributions totalPullRequestReviewContributions
      totalIssueContributions restrictedContributionsCount
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
      commitContributionsByRepository(maxRepositories: 25) {
        repository { nameWithOwner primaryLanguage { name } }
        contributions(first: 100) { nodes { occurredAt commitCount } }
      }
    }
  }
}`;

interface GqlData {
  user: null | {
    name: string | null;
    login: string;
    contributionsCollection: {
      totalCommitContributions: number;
      totalPullRequestContributions: number;
      totalPullRequestReviewContributions: number;
      totalIssueContributions: number;
      restrictedContributionsCount: number;
      contributionCalendar: { totalContributions: number; weeks: { contributionDays: { date: string; contributionCount: number }[] }[] };
      commitContributionsByRepository: {
        repository: { nameWithOwner: string; primaryLanguage: { name: string } | null };
        contributions: { nodes: { occurredAt: string; commitCount: number }[] };
      }[];
    };
  };
}

const UNIT = { singular: "contribution", plural: "contributions" };

type Extra = ConnectResult["extras"][number];

/** Public entry point: GraphQL when a token is configured, public calendar page otherwise. */
export async function fetchGithub(username: string, year: number, f: Fetcher = makeFetcher()): Promise<ConnectResult> {
  const token = process.env.GITHUB_TOKEN?.trim();
  const profile = await verifyUser(username, token, f);
  if (token) {
    const viaApi = await graphql(username, year, token, f);
    if (viaApi) return viaApi;
  }
  return fallback(profile?.login ?? username, year, profile?.name ?? undefined, f);
}

/** REST existence check. Null when it could not be verified (rate limited); throws not_found on 404. */
async function verifyUser(username: string, token: string | undefined, f: Fetcher): Promise<{ login: string; name: string | null } | null> {
  const url = `https://api.github.com/users/${encodeURIComponent(username)}`;
  const headers = { Accept: "application/vnd.github+json" };
  let res = await f.raw(url, { headers: token ? { ...headers, Authorization: `bearer ${token}` } : headers });
  if (token && res.status === 401) res = await f.raw(url, { headers });
  if (res.status === 404) throw new ConnectError("not_found", `No GitHub user called ${username}.`);
  if (res.status === 403 || res.status === 429) return null; // unauthenticated rate limit: the calendar page will still 404 for missing users
  if (!res.ok) throw new ConnectError("upstream", `GitHub answered ${res.status}.`);
  try {
    const body = (await res.json()) as { login?: string; name?: string | null };
    return body.login ? { login: body.login, name: body.name ?? null } : null;
  } catch {
    throw new ConnectError("upstream", "GitHub sent something unreadable.");
  }
}

async function graphql(login: string, year: number, token: string, f: Fetcher): Promise<ConnectResult | null> {
  const res = await f.raw("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "wrapped-anything" },
    body: JSON.stringify({ query: QUERY, variables: { login, from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z` } }),
  });
  if (res.status === 401 || res.status === 403) return null; // bad token or rate limit: use the public page
  if (!res.ok) throw new ConnectError("upstream", `GitHub answered ${res.status}.`);
  let body: { data?: GqlData | null; errors?: { type?: string; message?: string }[] };
  try {
    body = await res.json();
  } catch {
    throw new ConnectError("upstream", "GitHub sent something unreadable.");
  }
  if (body.errors?.some((e) => e.type === "NOT_FOUND")) throw new ConnectError("not_found", `No GitHub user called ${login}.`);
  if (body.errors?.length && !body.data?.user) return null;
  const user = body.data?.user;
  if (!user) throw new ConnectError("not_found", `No GitHub user called ${login}.`);

  const cc = user.contributionsCollection;
  const lower = user.login.toLowerCase();
  const rows: ConnectRow[] = [];
  const attributed = new Map<string, number>(); // day -> commits assigned to a repo
  const langs = new Map<string, number>();
  for (const entry of cc.commitContributionsByRepository) {
    const full = entry.repository.nameWithOwner;
    const [owner, name] = full.split("/");
    const repo = owner?.toLowerCase() === lower && name ? name : full;
    const perDay = new Map<string, number>();
    for (const n of entry.contributions.nodes) {
      const day = n.occurredAt.slice(0, 10);
      if (!day.startsWith(`${year}-`) || n.commitCount <= 0) continue;
      perDay.set(day, (perDay.get(day) ?? 0) + n.commitCount);
    }
    let total = 0;
    for (const [day, m] of perDay) {
      rows.push({ d: day, l: clip(full), g: clip(repo), m });
      attributed.set(day, (attributed.get(day) ?? 0) + m);
      total += m;
    }
    const lang = entry.repository.primaryLanguage?.name;
    if (lang && total) langs.set(lang, (langs.get(lang) ?? 0) + total);
  }
  for (const week of cc.contributionCalendar.weeks) {
    for (const day of week.contributionDays) {
      if (!day.date.startsWith(`${year}-`)) continue;
      const rest = day.contributionCount - (attributed.get(day.date) ?? 0);
      if (rest > 0) rows.push({ d: day.date, l: "Other contributions", m: rest });
    }
  }
  if (!rows.length) throw new ConnectError("empty", `No public GitHub activity for ${user.login} in ${year}.`);

  const extras: Extra[] = [];
  const num = (key: string, label: string, value: number) => { if (value > 0) extras.push({ key, label, value, format: "number" }); };
  num("pullRequests", "pull requests opened", cc.totalPullRequestContributions);
  num("reviews", "pull request reviews", cc.totalPullRequestReviewContributions);
  num("issues", "issues opened", cc.totalIssueContributions);
  const top = [...langs.entries()].sort((a, b) => b[1] - a[1])[0];
  if (top) extras.push({ key: "topLanguage", label: "your top language", value: top[0], format: "text" });

  const capped = rows.length > MAX_ROWS;
  return {
    provider: "github",
    username: user.login,
    ...(user.name ? { displayName: clip(user.name, 40) } : {}),
    domain: "code",
    unit: UNIT,
    groupName: "repos",
    measure: { name: "commits", unitLabel: "commits" },
    rows: capped ? rows.slice(0, MAX_ROWS) : rows,
    extras: extras.slice(0, 4),
    partial: capped,
    ...(capped ? { note: "Showing the first 20,000 contribution days" } : {}),
  } satisfies Omit<ConnectResponse, "cached">;
}

/** Parse GitHub's public contribution calendar fragment: day cells (data-date, id) plus tooltips ("4 contributions on ..."). */
export function parseContributionHtml(html: string): { date: string; count: number }[] {
  const counts = new Map<string, number>(); // cell id -> count
  for (const m of html.matchAll(/<tool-tip\b([^>]*)>\s*([^<]*?)\s*<\/tool-tip>/g)) {
    const forId = /\bfor="([^"]+)"/.exec(m[1]!)?.[1];
    const text = m[2]!;
    if (!forId) continue;
    const n = /^(\d[\d,]*)\s+contributions?\b/i.exec(text);
    if (n) counts.set(forId, Number(n[1]!.replace(/,/g, "")));
  }
  const out: { date: string; count: number }[] = [];
  const seen = new Set<string>();
  for (const m of html.matchAll(/<td\b([^>]*\bContributionCalendar-day\b[^>]*)>/g)) {
    const attrs = m[1]!;
    const date = /\bdata-date="(\d{4}-\d{2}-\d{2})"/.exec(attrs)?.[1];
    const id = /\bid="([^"]+)"/.exec(attrs)?.[1];
    if (!date || !id || seen.has(date)) continue;
    seen.add(date);
    const count = counts.get(id) ?? 0;
    if (count > 0) out.push({ date, count });
  }
  return out;
}

async function fallback(login: string, year: number, displayName: string | undefined, f: Fetcher): Promise<ConnectResult> {
  const html = await f.text(
    `https://github.com/users/${encodeURIComponent(login)}/contributions?from=${year}-01-01&to=${year}-12-31`,
    { headers: { Accept: "text/html" } },
  );
  if (html === null) throw new ConnectError("not_found", `No GitHub user called ${login}.`);
  if (!/ContributionCalendar-day/.test(html)) throw new ConnectError("upstream", "GitHub's contribution page looked different than expected.");
  const days = parseContributionHtml(html).filter((d) => d.date.startsWith(`${year}-`));
  if (!days.length) throw new ConnectError("empty", `No public GitHub activity for ${login} in ${year}.`);
  return {
    provider: "github",
    username: login,
    ...(displayName ? { displayName: clip(displayName, 40) } : {}),
    domain: "code",
    // One row per active day, so the unit is days and the contribution total rides in the measure.
    unit: { singular: "active day", plural: "active days" },
    measure: { name: "contributions", unitLabel: "contributions" },
    rows: days.map((d) => ({ d: d.date, l: "contributions", m: d.count })),
    extras: [],
    partial: true,
    note: "Public contribution calendar only",
  };
}
