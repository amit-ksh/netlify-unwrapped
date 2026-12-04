import { Link } from "react-router";
import { Button } from "@unwrapped/ui";
import { isApiError, errorMessage } from "../lib/api";
import { NotFound } from "../pages/NotFound";
import { StateView } from "./StateView";

/** What to show when a page's data failed to load: a 404 for unknown lists, a retry otherwise. */
export function LoadFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (isApiError(error, "not_found")) return <NotFound what="list" />;
  return (
    <StateView
      emoji="📡"
      title="Couldn't load this page"
      actions={
        <>
          <Button onClick={onRetry}>Try again</Button>
          <Link to="/" className="uw-btn uw-btn--ghost">
            Home
          </Link>
        </>
      }
    >
      {errorMessage(error)}
    </StateView>
  );
}
