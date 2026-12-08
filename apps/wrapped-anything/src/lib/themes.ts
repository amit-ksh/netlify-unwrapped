import type { Domain } from "../../shared/api";

export interface Theme {
  /** Gradient stops, dark to light. White text is always readable on all of them. */
  a: string; b: string; c: string;
  /** Bright accent for big numbers and bars (large text on a dark gradient). */
  accent: string;
  /** Even brighter second accent. */
  pop: string;
  name: string;
  tagline: string;
}

export const THEMES: Record<Domain, Theme> = {
  books: { a: "#14104a", b: "#3b1a7a", c: "#7a2a8a", accent: "#ffd166", pop: "#ff8fab", name: "Books", tagline: "pages turned" },
  movies: { a: "#1a0509", b: "#5c0f26", c: "#a3173b", accent: "#ffd23f", pop: "#ff9b71", name: "Movies", tagline: "films watched" },
  fitness: { a: "#021f1c", b: "#064e46", c: "#0b7a6b", accent: "#d4ff5a", pop: "#7dffd0", name: "Fitness", tagline: "kilometres earned" },
  music: { a: "#12042b", b: "#3a0b6b", c: "#8e1b86", accent: "#7df3ff", pop: "#ff6bd6", name: "Music", tagline: "songs on repeat" },
  meetings: { a: "#071433", b: "#0f2f7a", c: "#1d4ed8", accent: "#ffe45e", pop: "#8fe3ff", name: "Meetings", tagline: "calendar survived" },
  spending: { a: "#1b110a", b: "#5a2a0c", c: "#9a4a0a", accent: "#9bf2b0", pop: "#ffd27a", name: "Spending", tagline: "where it went" },
  other: { a: "#0e1030", b: "#1b3a63", c: "#0f6c85", accent: "#ffb3e0", pop: "#b8f2ff", name: "Anything", tagline: "your year, counted" },
};

export const DOMAIN_ORDER: Domain[] = ["books", "movies", "fitness", "music", "meetings", "spending", "other"];

/** CSS custom properties for a domain, set on the card wrapper. */
export function themeVars(d: Domain): Record<string, string> {
  const t = THEMES[d];
  return { "--a": t.a, "--b": t.b, "--c": t.c, "--accent": t.accent, "--pop": t.pop };
}
