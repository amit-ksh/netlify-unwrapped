import { afterEach, describe, expect, test, vi } from "vitest";
import { fetchChess, openingName } from "../server/connect/chess.ts";
import { fetchGithub, parseContributionHtml } from "../server/connect/github.ts";
import { ConnectError } from "../server/connect/http.ts";
import { fetchLastfm } from "../server/connect/lastfm.ts";

type Handler = (url: URL, init?: RequestInit) => Response | Promise<Response> | undefined;

function stubFetch(...handlers: Handler[]) {
  const mock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    for (const h of handlers) {
      const res = await h(url, init);
      if (res) return res;
    }
    return new Response("unexpected " + url, { status: 599 });
  });
  vi.stubGlobal("fetch", mock);
  return mock;
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

async function rejection(p: Promise<unknown>): Promise<ConnectError> {
  try {
    await p;
  } catch (e) {
    return e as ConnectError;
  }
  throw new Error("expected rejection");
}

// ---------- GitHub ----------
describe("github", () => {
  const gql = (over: object = {}) => ({
    data: {
      user: {
        name: "Asha Rao", login: "Asha",
        contributionsCollection: {
          totalCommitContributions: 7, totalPullRequestContributions: 3, totalPullRequestReviewContributions: 2,
          totalIssueContributions: 0, restrictedContributionsCount: 0,
          contributionCalendar: {
            totalContributions: 12,
            weeks: [{ contributionDays: [
              { date: "2026-03-02", contributionCount: 5 },
              { date: "2026-03-03", contributionCount: 1 },
              { date: "2026-03-04", contributionCount: 3 },
              { date: "2026-03-05", contributionCount: 0 },
            ] }],
          },
          commitContributionsByRepository: [
            { repository: { nameWithOwner: "Asha/wrapped", primaryLanguage: { name: "TypeScript" } },
              contributions: { nodes: [{ occurredAt: "2026-03-02T00:00:00Z", commitCount: 4 }, { occurredAt: "2026-03-03T00:00:00Z", commitCount: 1 }] } },
            { repository: { nameWithOwner: "netlify/cli", primaryLanguage: { name: "Go" } },
              contributions: { nodes: [{ occurredAt: "2026-03-04T00:00:00Z", commitCount: 2 }] } },
          ],
          ...over,
        },
      },
    },
  });
  const rest: Handler = (u) => (u.hostname === "api.github.com" && u.pathname.startsWith("/users/") ? json({ login: "Asha", name: "Asha Rao" }) : undefined);

  test("GraphQL path builds rows per day and repo, remainders, and extras", async () => {
    vi.stubEnv("GITHUB_TOKEN", "tok");
    const mock = stubFetch(rest, (u, init) => (u.pathname === "/graphql" ? json(gql()) : undefined));
    const out = await fetchGithub("asha", 2026);
    const call = mock.mock.calls.find(([u]) => String(u).endsWith("/graphql"))!;
    const headers = (call[1]!.headers as Record<string, string>);
    expect(headers.Authorization).toBe("bearer tok");
    expect(headers["User-Agent"]).toBe("wrapped-anything");
    expect(JSON.parse(String(call[1]!.body)).variables).toEqual({ login: "asha", from: "2026-01-01T00:00:00Z", to: "2026-12-31T23:59:59Z" });
    expect(out.domain).toBe("code");
    expect(out.username).toBe("Asha");
    expect(out.displayName).toBe("Asha Rao");
    expect(out.measure).toEqual({ name: "commits", unitLabel: "commits" });
    expect(out.groupName).toBe("repos");
    expect(out.partial).toBe(false);
    expect(out.rows).toContainEqual({ d: "2026-03-02", l: "Asha/wrapped", g: "wrapped", m: 4 });
    expect(out.rows).toContainEqual({ d: "2026-03-04", l: "netlify/cli", g: "netlify/cli", m: 2 });
    // calendar had 5 on Mar 2 but only 4 attributed; 3 on Mar 4 with 2 attributed; Mar 3 is exact
    expect(out.rows).toContainEqual({ d: "2026-03-02", l: "Other contributions", m: 1 });
    expect(out.rows).toContainEqual({ d: "2026-03-04", l: "Other contributions", m: 1 });
    expect(out.rows.filter((r) => r.l === "Other contributions")).toHaveLength(2);
    expect(out.extras.map((e) => e.key)).toEqual(["pullRequests", "reviews", "topLanguage"]);
    expect(out.extras.find((e) => e.key === "topLanguage")!.value).toBe("TypeScript");
    expect(out.extras.length).toBeLessThanOrEqual(4);
  });

  test("a rejected token falls back to the public calendar", async () => {
    vi.stubEnv("GITHUB_TOKEN", "bad");
    stubFetch(
      (u) => (u.pathname === "/graphql" ? new Response("no", { status: 401 }) : undefined),
      (u, init) => (u.pathname.startsWith("/users/") && u.hostname === "api.github.com"
        ? ((init?.headers as Record<string, string>)?.Authorization ? new Response("no", { status: 401 }) : json({ login: "Asha" })) : undefined),
      (u) => (u.hostname === "github.com" ? new Response(FIXTURE) : undefined),
    );
    const out = await fetchGithub("asha", 2025);
    expect(out.partial).toBe(true);
  });

  const FIXTURE = `<div class="ContributionCalendar"><table><tbody><tr>
<td tabindex="0" data-ix="1" aria-selected="false" aria-describedby="contribution-graph-legend-level-1" style="width: 10px" data-date="2025-01-05" id="contribution-day-component-0-1" data-level="1" role="gridcell" data-view-component="true" class="ContributionCalendar-day"></td>
<td tabindex="0" data-ix="2" aria-selected="false" style="width: 10px" data-date="2025-01-06" id="contribution-day-component-1-2" data-level="0" role="gridcell" data-view-component="true" class="ContributionCalendar-day"></td>
<td tabindex="0" data-ix="3" aria-selected="false" style="width: 10px" data-date="2025-01-07" id="contribution-day-component-1-3" data-level="3" role="gridcell" data-view-component="true" class="ContributionCalendar-day"></td>
<td tabindex="0" data-ix="4" aria-selected="false" style="width: 10px" data-date="2024-12-31" id="contribution-day-component-1-4" data-level="1" role="gridcell" data-view-component="true" class="ContributionCalendar-day"></td>
</tr></tbody></table>
<tool-tip style="pointer-events: none;" id="tooltip-1" for="contribution-day-component-0-1" popover="manual" data-direction="n" data-type="label" data-view-component="true" class="sr-only position-absolute">4 contributions on January 5th.</tool-tip>
<tool-tip style="pointer-events: none;" id="tooltip-2" for="contribution-day-component-1-2" popover="manual" data-direction="n" data-type="label" data-view-component="true" class="sr-only position-absolute">No contributions on January 6th.</tool-tip>
<tool-tip style="pointer-events: none;" id="tooltip-3" for="contribution-day-component-1-3" popover="manual" data-direction="n" data-type="label" data-view-component="true" class="sr-only position-absolute">1,234 contributions on January 7th.</tool-tip>
<tool-tip style="pointer-events: none;" id="tooltip-4" for="contribution-day-component-1-4" popover="manual" data-direction="n" data-type="label" data-view-component="true" class="sr-only position-absolute">1 contribution on December 31st.</tool-tip>
</div>`;

  test("parses the public calendar HTML", () => {
    expect(parseContributionHtml(FIXTURE)).toEqual([
      { date: "2025-01-05", count: 4 },
      { date: "2025-01-07", count: 1234 },
      { date: "2024-12-31", count: 1 },
    ]);
  });

  test("without a token uses the public page: one row per active day, partial, year-filtered", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");
    const mock = stubFetch(rest, (u) => (u.hostname === "github.com" ? new Response(FIXTURE) : undefined));
    const out = await fetchGithub("asha", 2025);
    expect(mock.mock.calls.some(([u]) => String(u).includes("/graphql"))).toBe(false);
    expect(String(mock.mock.calls.at(-1)![0])).toContain("/users/Asha/contributions?from=2025-01-01&to=2025-12-31");
    expect(out.partial).toBe(true);
    expect(out.note).toBe("Public contribution calendar only");
    expect(out.rows).toEqual([{ d: "2025-01-05", l: "contributions", m: 4 }, { d: "2025-01-07", l: "contributions", m: 1234 }]);
    expect(out.measure).toEqual({ name: "contributions", unitLabel: "contributions" });
    expect(out.domain).toBe("code");
  });

  test("unknown user is not_found; user with no activity is empty", async () => {
    vi.stubEnv("GITHUB_TOKEN", "");
    stubFetch((u) => (u.hostname === "api.github.com" ? new Response("{}", { status: 404 }) : undefined));
    expect((await rejection(fetchGithub("nobody", 2025))).code).toBe("not_found");
    stubFetch(rest, (u) => (u.hostname === "github.com" ? new Response(`<td data-date="2025-01-01" id="a" class="ContributionCalendar-day"></td><tool-tip for="a">No contributions on January 1st.</tool-tip>`) : undefined));
    expect((await rejection(fetchGithub("asha", 2025))).code).toBe("empty");
  });
});

// ---------- Last.fm ----------
describe("lastfm", () => {
  const track = (i: number, extra: object = {}) => ({
    name: `Song ${i % 7}`, artist: { "#text": `Artist ${i % 3}` }, date: { uts: String(1_767_225_600 + i * 60) }, ...extra,
  });
  const lfm = (opts: { totalPages: number; perPage?: number }) => (u: URL) => {
    if (u.hostname !== "ws.audioscrobbler.com") return undefined;
    const method = u.searchParams.get("method");
    if (method === "user.getinfo") return json({ user: { name: "Asha_L", realname: "Asha" } });
    const page = Number(u.searchParams.get("page"));
    const tracks = Array.from({ length: opts.perPage ?? 3 }, (_, i) => track(page * 1000 + i));
    if (page === 1) tracks.unshift({ name: "Live now", artist: { "#text": "X" }, "@attr": { nowplaying: "true" } } as never);
    return json({ recenttracks: { track: tracks, "@attr": { totalPages: String(opts.totalPages) } } });
  };

  test("needs LASTFM_API_KEY", async () => {
    vi.stubEnv("LASTFM_API_KEY", "");
    const mock = stubFetch();
    expect((await rejection(fetchLastfm("asha", 2026))).code).toBe("not_configured");
    expect(mock).not.toHaveBeenCalled();
  });

  test("paginates with bounded concurrency, skips now playing, builds rows and extras", async () => {
    vi.stubEnv("LASTFM_API_KEY", "key");
    let inFlight = 0, peak = 0;
    const mock = stubFetch(async (u) => {
      if (u.searchParams.get("method") === "user.getrecenttracks" && u.searchParams.get("page") !== "1") {
        inFlight++; peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 10));
        inFlight--;
      }
      return lfm({ totalPages: 6 })(u);
    });
    const out = await fetchLastfm("asha", 2026);
    const recent = mock.mock.calls.map(([u]) => new URL(String(u))).filter((u) => u.searchParams.get("method") === "user.getrecenttracks");
    expect(recent).toHaveLength(6);
    expect(peak).toBeLessThanOrEqual(4);
    expect(recent[0]!.searchParams.get("from")).toBe("1767225600");
    expect(recent[0]!.searchParams.get("to")).toBe("1798761599");
    expect(recent[0]!.searchParams.get("limit")).toBe("200");
    expect(recent[0]!.searchParams.get("extended")).toBe("0");
    expect(out.rows).toHaveLength(18);
    expect(out.rows.some((r) => r.l === "Live now")).toBe(false);
    expect(out.rows[0]).toMatchObject({ t: true, g: expect.stringMatching(/^Artist /), l: expect.stringMatching(/^Song /) });
    expect(out.rows[0]!.d).toMatch(/^2026-01-01T\d\d:\d\d:\d\dZ$/);
    expect(out.rows[0]!.m).toBeUndefined();
    expect(out.domain).toBe("music");
    expect(out.username).toBe("Asha_L");
    expect(out.partial).toBe(false);
    expect(out.extras.find((e) => e.key === "distinctArtists")!.value).toBe(3);
    expect(out.extras.find((e) => e.key === "distinctTracks")!.value).toBeGreaterThan(3);
  });

  test("caps at 50 pages and says so", async () => {
    vi.stubEnv("LASTFM_API_KEY", "key");
    const mock = stubFetch(lfm({ totalPages: 120, perPage: 2 }));
    const out = await fetchLastfm("asha", 2026);
    const recent = mock.mock.calls.filter(([u]) => String(u).includes("getrecenttracks"));
    expect(recent).toHaveLength(50);
    expect(out.rows).toHaveLength(100);
    expect(out.partial).toBe(true);
    expect(out.note).toContain("10,000");
  });

  test("error 6 is not_found, no scrobbles is empty, other errors are upstream", async () => {
    vi.stubEnv("LASTFM_API_KEY", "key");
    stubFetch(() => json({ error: 6, message: "User not found" }));
    expect((await rejection(fetchLastfm("ghost", 2026))).code).toBe("not_found");
    stubFetch((u) => (u.searchParams.get("method") === "user.getinfo" ? json({ user: { name: "a" } }) : json({ recenttracks: { track: [], "@attr": { totalPages: "0" } } })));
    expect((await rejection(fetchLastfm("asha", 2026))).code).toBe("empty");
    stubFetch(() => json({ error: 29, message: "rate" }));
    expect((await rejection(fetchLastfm("asha", 2026))).code).toBe("upstream");
  });
});

// ---------- Chess.com ----------
describe("chess", () => {
  const ts = (iso: string) => Math.floor(Date.parse(iso) / 1000);
  const game = (iso: string, me: "white" | "black", result: string, over: object = {}) => ({
    end_time: ts(iso), time_class: "blitz", rules: "chess",
    eco: "https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation-6.Be3-e5-7.Nb3",
    [me]: { username: "Magnus", rating: 2800, result },
    [me === "white" ? "black" : "white"]: { username: "Rival", rating: 2700, result: "resigned" },
    ...over,
  });

  test("parses opening names from eco urls", () => {
    expect(openingName("https://www.chess.com/openings/Sicilian-Defense-Najdorf-Variation-6.Be3-e5")).toBe("Sicilian Defense");
    expect(openingName("https://www.chess.com/openings/Italian-Game-Giuoco-Piano")).toBe("Italian Game");
    expect(openingName("https://www.chess.com/openings/Queens-Pawn-Opening-Accelerated-London-System")).toBe("Queens Pawn Opening");
    expect(openingName("https://www.chess.com/openings/Vienna-Game-3.Bc4")).toBe("Vienna Game");
    expect(openingName(undefined)).toBeNull();
    expect(openingName("not a url")).toBeNull();
  });

  test("keeps only the year's archives, computes win rate, peak rating, openings", async () => {
    const base = "https://api.chess.com/pub/player/magnus";
    const mock = stubFetch((u, init) => {
      expect((init?.headers as Record<string, string>)["User-Agent"]).toContain("wrapped-anything");
      const p = u.pathname;
      if (p === "/pub/player/magnus") return json({ username: "Magnus", name: "Magnus C" });
      if (p.endsWith("/games/archives")) return json({ archives: [`${base}/games/2024/12`, `${base}/games/2025/01`, `${base}/games/2025/02`, `${base}/games/2026/01`] });
      if (p.endsWith("/games/2025/01")) return json({ games: [
        game("2025-01-10T20:00:00Z", "white", "win"),
        game("2025-01-11T21:00:00Z", "black", "checkmated", { time_class: "rapid", eco: undefined, black: { username: "magnus", rating: 2810, result: "checkmated" } }),
        { ...game("2025-01-12T21:00:00Z", "white", "win"), white: { username: "Other", result: "win" }, black: { username: "Another", result: "x" } },
      ] });
      if (p.endsWith("/games/2025/02")) return json({ games: [game("2025-02-01T01:00:00Z", "white", "win")] });
      return undefined;
    });
    const out = await fetchChess("Magnus", 2025);
    const fetched = mock.mock.calls.map(([u]) => String(u));
    expect(fetched.some((u) => u.includes("/2024/") || u.includes("/2026/"))).toBe(false);
    expect(out.rows).toHaveLength(3);
    expect(out.rows[0]).toEqual({ d: "2025-01-10T20:00:00Z", t: true, l: "vs Rival", g: "Sicilian Defense" });
    expect(out.rows[1]!.g).toBe("rapid"); // no eco -> time class
    expect(out.domain).toBe("games");
    expect(out.groupName).toBe("openings");
    expect(out.displayName).toBe("Magnus C");
    const extra = (k: string) => out.extras.find((e) => e.key === k)!;
    expect(extra("winRate").value).toBeCloseTo(2 / 3);
    expect(extra("winRate").format).toBe("percent");
    expect(extra("wins").value).toBe(2);
    expect(extra("peakRating").value).toBe(2810);
    expect(extra("favouriteTimeClass").value).toBe("blitz");
  });

  test("404 is not_found; a year without archives is empty; a failing archive is upstream", async () => {
    stubFetch(() => new Response("{}", { status: 404 }));
    expect((await rejection(fetchChess("ghosty", 2025))).code).toBe("not_found");
    stubFetch((u) => (u.pathname.endsWith("/archives") ? json({ archives: [] }) : json({ username: "x" })));
    expect((await rejection(fetchChess("magnus", 2025))).code).toBe("empty");
    stubFetch((u) => {
      if (u.pathname.endsWith("/archives")) return json({ archives: ["https://api.chess.com/pub/player/magnus/games/2025/01"] });
      if (u.pathname.includes("/games/2025")) return new Response("<html>oops</html>", { status: 500 });
      return json({ username: "Magnus" });
    });
    expect((await rejection(fetchChess("magnus", 2025))).code).toBe("upstream");
  });
});
