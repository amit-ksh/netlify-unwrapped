import { Route, Routes, useParams } from "react-router";
import { Button } from "@unwrapped/ui";
import { Home } from "./pages/Home";

function Slug({ kind }: { kind: string }) {
  const { slug } = useParams();
  return <h1>{kind}: {slug}</h1>;
}

export function App() {
  return (
    <main style={{ fontFamily: "var(--uw-font)", color: "var(--uw-ink)", padding: "1rem" }}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/l/:slug" element={<Slug kind="Giver view" />} />
        <Route path="/m/:slug" element={<Slug kind="Manage view" />} />
        <Route path="*" element={<h1>Not found <Button onClick={() => history.back()}>Back</Button></h1>} />
      </Routes>
    </main>
  );
}
