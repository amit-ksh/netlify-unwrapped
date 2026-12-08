import { ErrorScreen } from "../components/ErrorScreen";
import { useTitle } from "../lib/hooks";

export function NotFound() {
  useTitle("Page not found");
  return <ErrorScreen mark="404" title="That page wandered off" message="The link may be mistyped, or the deck was deleted." />;
}
