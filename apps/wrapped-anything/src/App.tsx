import { Route, Routes } from "react-router";
import { Home } from "./pages/Home";
import { Read } from "./pages/Read";
import { DeckPage } from "./pages/DeckPage";
import { ComparePage } from "./pages/ComparePage";
import { NotFound } from "./pages/NotFound";

export function App() {
  return (
    <>
      <a href="#main" className="skip-link">Skip to content</a>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/new" element={<Read />} />
        <Route path="/w/:slug" element={<DeckPage />} />
        <Route path="/c/:a/:b" element={<ComparePage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
}
