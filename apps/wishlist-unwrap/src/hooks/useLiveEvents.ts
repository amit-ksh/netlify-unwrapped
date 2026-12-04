import { useEffect, useRef } from "react";
import type { LiveEvent } from "../../shared/api";

const EVENT_TYPES: LiveEvent["type"][] = ["claimed", "released", "item_added", "item_updated", "item_removed", "unwrapped"];
const POLL_MS = 20_000;

/**
 * Subscribes to the list's server-sent events. EventSource reconnects by itself; `onPoll` is a backup
 * that runs every 20s, when the tab becomes visible again, and after every (re)connect so nothing is missed.
 */
export function useLiveEvents(slug: string, onEvent: (event: LiveEvent) => void, onPoll: () => void) {
  const handlers = useRef({ onEvent, onPoll });
  handlers.current = { onEvent, onPoll };

  useEffect(() => {
    const poll = () => handlers.current.onPoll();
    const timer = setInterval(poll, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && poll();
    document.addEventListener("visibilitychange", onVisible);

    let source: EventSource | null = null;
    let opened = false;
    if (typeof EventSource !== "undefined") {
      source = new EventSource(`/api/lists/${slug}/events`);
      source.onopen = () => {
        if (opened) poll(); // a reconnect: catch up on anything missed
        opened = true;
      };
      for (const type of EVENT_TYPES) {
        source.addEventListener(type, (e) => {
          try {
            const payload = JSON.parse((e as MessageEvent<string>).data || "{}") as object;
            handlers.current.onEvent({ ...payload, type } as LiveEvent);
          } catch {
            poll();
          }
        });
      }
    }
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      source?.close();
    };
  }, [slug]);
}
