import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router";
import type { Deck } from "../../shared/api";
import { DeckViewer } from "../components/DeckViewer";
import { ErrorScreen } from "../components/ErrorScreen";
import { LoadingScreen } from "../components/LoadingScreen";
import { ApiClientError, errorMessage, getDeck } from "../lib/api";
import { useTitle } from "../lib/hooks";
import { useStore } from "../lib/store";

export function DeckPage() {
  const { slug = "" } = useParams();
  const { deckCache } = useStore();
  const [deck, setDeck] = useState<Deck | null>(() => deckCache.get(slug) ?? null);
  const [err, setErr] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(() => {
    setErr(null);
    const cached = deckCache.get(slug);
    if (cached) { setDeck(cached); return; }
    setDeck(null);
    let live = true;
    getDeck(slug).then((d) => { if (live) { deckCache.set(slug, d); setDeck(d); } }, (e) => { if (live) setErr(e); });
    return () => { live = false; };
  }, [slug, deckCache]);

  useEffect(() => load(), [load, attempt]);
  useTitle(deck ? deck.story.title : err ? "Deck not found" : "Loading deck");

  if (err) {
    const notFound = err instanceof ApiClientError && err.status === 404;
    return <ErrorScreen title={notFound ? "We could not find that deck" : "Could not open this deck"} message={errorMessage(err)} onRetry={notFound ? undefined : () => setAttempt((a) => a + 1)} />;
  }
  if (!deck) return <LoadingScreen label="Opening the deck" />;
  return <DeckViewer key={deck.slug} deck={deck} />;
}
