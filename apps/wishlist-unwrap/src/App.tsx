import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router";
import { AppShell } from "./components/AppShell";
import { PageSkeleton } from "./components/Skeletons";
import { GiverView } from "./pages/GiverView";
import { Home } from "./pages/Home";
import { ManageView } from "./pages/ManageView";
import { NotFound } from "./pages/NotFound";

// The unwrap screen is the only place that needs the 3D box styles' companion code and confetti.
const UnwrapView = lazy(() => import("./pages/UnwrapView").then((m) => ({ default: m.UnwrapView })));

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path="/" element={<Home />} />
        <Route path="/l/:slug" element={<GiverView />} />
        <Route path="/m/:slug" element={<ManageView />} />
        <Route
          path="/m/:slug/unwrap"
          element={
            <Suspense fallback={<PageSkeleton />}>
              <UnwrapView />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
