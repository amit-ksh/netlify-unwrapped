import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App";
import { StoreProvider } from "./lib/store";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <StoreProvider>
        <App />
      </StoreProvider>
    </BrowserRouter>
  </StrictMode>,
);

// The page-load paper (see index.html) starts tearing once the app has painted underneath it and the
// display font is in, so the tag never swaps typefaces mid-reveal. It never waits more than a beat for the font.
if (document.documentElement.dataset.veil === "off") document.getElementById("veil")?.remove();
type VeilWindow = Window & { __veilGo?: () => void };
const fonts = typeof document.fonts?.ready?.then === "function" ? document.fonts.ready : Promise.resolve();
Promise.race([fonts, new Promise((r) => setTimeout(r, 400))]).then(() => {
  requestAnimationFrame(() => requestAnimationFrame(() => (window as VeilWindow).__veilGo?.()));
});
