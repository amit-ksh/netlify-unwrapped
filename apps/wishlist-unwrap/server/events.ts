import type { LiveEvent } from "../shared/api.ts";

type Subscribe = (frame: string) => void;
const subscribers = new Map<string, Set<Subscribe>>();
const encoder = new TextEncoder();

export function publish(slug: string, event: LiveEvent): void {
  const frame = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
  subscribers.get(slug)?.forEach((send) => send(frame));
}

export function eventStream(slug: string, signal: AbortSignal): Response {
  let cleanup: (() => void) | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      if (signal.aborted) {
        controller.close();
        return;
      }
      const room = subscribers.get(slug) ?? new Set<Subscribe>();
      subscribers.set(slug, room);

      const close = () => {
        cleanup?.();
        controller.close();
      };
      const send = (frame: string) => {
        if ((controller.desiredSize ?? 0) <= 0) close();
        else controller.enqueue(encoder.encode(frame));
      };
      const heartbeat = setInterval(() => send(": ping\n\n"), 25_000);
      cleanup = () => {
        clearInterval(heartbeat);
        signal.removeEventListener("abort", close);
        room.delete(send);
        if (room.size === 0) subscribers.delete(slug);
      };
      room.add(send);
      signal.addEventListener("abort", close, { once: true });
      send(": connected\n\n");
    },
    cancel() {
      cleanup?.();
    },
  }, { highWaterMark: 16 });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
