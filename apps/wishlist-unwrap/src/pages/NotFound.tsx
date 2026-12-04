import { Link } from "react-router";
import { StateView } from "../components/StateView";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

export function NotFound({ what = "page" }: { what?: "page" | "list" }) {
  useDocumentTitle("Not found");
  return (
    <StateView
      emoji="🧦"
      title={what === "list" ? "We can't find that wishlist" : "Nothing under this tree"}
      actions={
        <Link to="/" className="uw-btn uw-btn--primary">
          Make a wishlist
        </Link>
      }
    >
      {what === "list" ? "The link may be mistyped, or the list is gone. Ask whoever shared it to send it again." : "That page doesn't exist. It may have been moved, or the link is wrong."}
    </StateView>
  );
}
