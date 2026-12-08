import type { ReactNode } from "react";
import type { Domain, Provider } from "../../shared/api";

export interface ProviderInfo {
  name: string;
  /** Field label, e.g. "GitHub username". */
  label: string;
  placeholder: string;
  domain: Domain;
  /** Playful lines shown, in turn, while the fetch runs. */
  loading: string[];
  icon: ReactNode;
}

const svg = (children: ReactNode) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

/** Small original monochrome marks: a commit branch, a record with sound waves, a chess knight. Not the official logos. */
export const PROVIDERS: Record<Provider, ProviderInfo> = {
  github: {
    name: "GitHub", label: "GitHub username", placeholder: "octocat", domain: "code",
    loading: ["Counting your commits…", "Chasing your pull requests…", "Sorting your repos by chaos…"],
    icon: svg(<><circle cx="6" cy="5.5" r="2.3" /><circle cx="6" cy="18.5" r="2.3" /><circle cx="18" cy="9" r="2.3" /><path d="M6 8v8M18 11.3c0 3.6-6.2 2.4-11 5.2" /></>),
  },
  lastfm: {
    name: "Last.fm", label: "Last.fm username", placeholder: "rj", domain: "music",
    loading: ["Rewinding your scrobbles…", "Dusting off your records…", "Finding your most-played…"],
    icon: svg(<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" /><path d="M12 6.8a5.2 5.2 0 0 1 5.2 5.2" /></>),
  },
  chess: {
    name: "Chess.com", label: "Chess.com username", placeholder: "hikaru", domain: "games",
    loading: ["Setting up the board…", "Replaying your openings…", "Counting your checkmates…"],
    icon: svg(<path d="M7 20h10M8 20c0-3 .6-4.6 2.4-6.4C8.6 12.800 6.200 11.400 7 8.200 7.700 5.600 10 4 12.800 4.400L14 3.400l.7 1.800C17.300 6 18 9.600 17.400 13c-.4 2.200-.9 4-.9 7" />),
  },
};

// Last.fm is hidden: new API keys need a paid Last.fm account. The server connector stays in place
// (it answers 503 not_configured without LASTFM_API_KEY); add "lastfm" back here to show it.
export const PROVIDER_LIST: Provider[] = ["github", "chess"];
