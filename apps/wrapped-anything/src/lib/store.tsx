import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { Deck } from "../../shared/api";
import type { Detected } from "./parse/detect";

/** In-memory state shared between Home and /new. Nothing here is persisted: the file stays on the device. */
interface Store {
  loaded: Detected | null;
  setLoaded: (d: Detected | null) => void;
  /** Slug of a friend's deck to compare with once ours is made. */
  compareWith: string | null;
  setCompareWith: (slug: string | null) => void;
  /** Decks already fetched or just created, so navigation does not refetch. */
  deckCache: Map<string, Deck>;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState<Detected | null>(null);
  const [compareWith, setCompareWith] = useState<string | null>(null);
  const [deckCache] = useState(() => new Map<string, Deck>());
  const value = useMemo(() => ({ loaded, setLoaded, compareWith, setCompareWith, deckCache }), [loaded, compareWith, deckCache]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("StoreProvider missing");
  return s;
}
