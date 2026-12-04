import { useEffect, useState } from "react";
import { Button } from "@unwrapped/ui";

export function Home() {
  const [health, setHealth] = useState("loading...");
  const load = () =>
    fetch("/api/health")
      .then((r) => r.text())
      .then(setHealth)
      .catch((e) => setHealth(String(e)));
  useEffect(() => void load(), []);
  return (
    <>
      <h1>Wishlist Unwrap</h1>
      <pre data-testid="health">{health}</pre>
      <Button onClick={load}>Recheck</Button>
    </>
  );
}
