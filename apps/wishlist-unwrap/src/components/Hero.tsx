import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";

/** The slot in the night sky (inside AppShell) that pages fill with their headline. */
export const HeroSlot = createContext<HTMLElement | null>(null);

/** Renders its children inside the night-sky header band, so every page's title sits under the string lights. */
export function Hero({ children }: { children: ReactNode }) {
  const slot = useContext(HeroSlot);
  return slot ? createPortal(children, slot) : null;
}
