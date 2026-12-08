import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

function Spike() {
  const [health, setHealth] = useState("…");
  useEffect(() => {
    fetch("/api/health").then((r) => r.text()).then(setHealth, (e) => setHealth(String(e)));
  }, []);
  return (
    <main style={{ fontFamily: "system-ui", padding: 24 }}>
      <h1>Wrapped Anything (spike)</h1>
      <pre>{health}</pre>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Spike /></StrictMode>);
