import type { Provider } from "../../shared/api.ts";
import { CHESS_USERNAME, fetchChess } from "./chess.ts";
import { GITHUB_USERNAME, fetchGithub } from "./github.ts";
import { makeFetcher } from "./http.ts";
import type { ConnectResult } from "./http.ts";
import { LASTFM_USERNAME, fetchLastfm } from "./lastfm.ts";

export { ConnectError } from "./http.ts";
export type { ConnectResult } from "./http.ts";

const RULES: Record<Provider, RegExp> = { github: GITHUB_USERNAME, lastfm: LASTFM_USERNAME, chess: CHESS_USERNAME };

export const usernameOk = (provider: Provider, username: string) => RULES[provider].test(username);

export function fetchProvider(provider: Provider, username: string, year: number): Promise<ConnectResult> {
  const f = makeFetcher();
  if (provider === "github") return fetchGithub(username, year, f);
  if (provider === "lastfm") return fetchLastfm(username, year, f);
  return fetchChess(username, year, f);
}
