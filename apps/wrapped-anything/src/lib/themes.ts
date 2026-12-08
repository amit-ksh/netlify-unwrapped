import type { Domain } from "../../shared/api";
import type { PaperId } from "./paper";

export interface Theme {
  /** Which wrapping paper this domain's cards are cut from. */
  paper: PaperId;
  /** Deep solid colour for bars, rank chips and key figures. White text on it is always AA. */
  accent: string;
  /** Second colour for secondary marks (metallic gold, readable as graphics on white). */
  pop: string;
  name: string;
  tagline: string;
}

const GOLD = "#b8862b";

export const THEMES: Record<Domain, Theme> = {
  books: { paper: "trees", accent: "#b3262e", pop: GOLD, name: "Books", tagline: "pages turned" },
  movies: { paper: "gift", accent: "#1b2d52", pop: GOLD, name: "Movies", tagline: "films watched" },
  fitness: { paper: "snow", accent: "#1d6b78", pop: GOLD, name: "Fitness", tagline: "kilometres earned" },
  music: { paper: "plaid", accent: "#2b6149", pop: GOLD, name: "Music", tagline: "songs on repeat" },
  meetings: { paper: "baubles", accent: "#b3262e", pop: "#2b6149", name: "Meetings", tagline: "calendar survived" },
  spending: { paper: "kraft", accent: "#7a4a22", pop: GOLD, name: "Spending", tagline: "where it went" },
  code: { paper: "code", accent: "#0f5560", pop: GOLD, name: "Code", tagline: "commits shipped" },
  games: { paper: "chess", accent: "#7a1f3d", pop: GOLD, name: "Chess", tagline: "games played" },
  other: { paper: "candy", accent: "#b3262e", pop: GOLD, name: "Anything", tagline: "your year, counted" },
};

export const DOMAIN_ORDER: Domain[] = ["books", "movies", "fitness", "music", "meetings", "spending", "code", "games", "other"];

/** CSS custom properties for a domain, set on the card wrapper. */
export function themeVars(d: Domain): Record<string, string> {
  const t = THEMES[d];
  return { "--accent": t.accent, "--pop": t.pop };
}
