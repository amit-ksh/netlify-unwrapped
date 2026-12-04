import { useEffect, useRef, useState } from "react";

// Background music: an original music-box loop (public/audio/winter-loop.mp3).
// Browsers block sound until the visitor interacts, so it starts on the first tap or key press
// unless they muted it before. Web Audio keeps the loop gapless and lets volume work on iOS.
const PREF = "uw:music";
const VOLUME = 0.22;

function readPref(): boolean {
  try {
    return localStorage.getItem(PREF) !== "off";
  } catch {
    return true;
  }
}
function writePref(on: boolean) {
  try {
    localStorage.setItem(PREF, on ? "on" : "off");
  } catch {
    /* not remembered, still works */
  }
}

export function MusicToggle() {
  const [on, setOn] = useState(readPref);
  const [playing, setPlaying] = useState(false);
  const ctx = useRef<AudioContext | null>(null);
  const gain = useRef<GainNode | null>(null);
  const loading = useRef<Promise<void> | null>(null);

  const ensure = () => {
    if (loading.current) return loading.current;
    loading.current = (async () => {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ac = new Ctor();
      const g = ac.createGain();
      g.gain.value = 0;
      g.connect(ac.destination);
      ctx.current = ac;
      gain.current = g;
      const data = await fetch("/audio/winter-loop.mp3").then((r) => r.arrayBuffer());
      const buf = await ac.decodeAudioData(data);
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(g);
      src.start();
    })().catch(() => {
      loading.current = null;
    });
    return loading.current;
  };

  const fadeTo = (v: number) => {
    const ac = ctx.current;
    const g = gain.current;
    if (!ac || !g) return;
    g.gain.cancelScheduledValues(ac.currentTime);
    g.gain.setValueAtTime(g.gain.value, ac.currentTime);
    g.gain.linearRampToValueAtTime(v, ac.currentTime + (v ? 1.5 : 0.4));
  };

  const start = async () => {
    await ensure();
    if (!ctx.current) return;
    if (ctx.current.state === "suspended") await ctx.current.resume().catch(() => {});
    fadeTo(VOLUME);
    setPlaying(ctx.current.state === "running");
  };

  // Start on the first interaction when music is on.
  useEffect(() => {
    if (!on || playing) return;
    const kick = () => void start();
    window.addEventListener("pointerdown", kick, { once: true });
    window.addEventListener("keydown", kick, { once: true });
    return () => {
      window.removeEventListener("pointerdown", kick);
      window.removeEventListener("keydown", kick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, playing]);

  // Pause when the tab is hidden.
  useEffect(() => {
    const vis = () => {
      const ac = ctx.current;
      if (!ac) return;
      if (document.hidden) void ac.suspend();
      else if (on) void ac.resume();
    };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [on]);

  useEffect(() => () => void ctx.current?.close(), []);

  const toggle = () => {
    const next = !(on && playing);
    setOn(next);
    writePref(next);
    if (next) void start();
    else {
      fadeTo(0);
      setPlaying(false);
    }
  };

  const active = on && playing;
  return (
    <button
      type="button"
      onClick={toggle}
      // Stop the window listener from also firing start() for this same click.
      onPointerDown={(e) => e.stopPropagation()}
      aria-pressed={active}
      aria-label={active ? "Mute music" : "Play music"}
      title={active ? "Mute music" : "Play music"}
      className={`uw-music${active ? " is-on" : ""}`}
    >
      <span aria-hidden="true">{active ? "🔔" : "🔕"}</span>
      <span className="uw-music__bars" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </button>
  );
}
