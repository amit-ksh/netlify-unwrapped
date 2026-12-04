import { Link } from "react-router";
import { StateView } from "../components/StateView";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { LostInSnow } from "../components/Scene";

export function NotFound({ what = "page" }: { what?: "page" | "list" }) {
  useDocumentTitle("Not found");
  return (
    <StateView
      emoji="🧦"
      art={<LostInSnow />}
      title={what === "list" ? "No such list" : "Lost in the snow"}
      actions={
        <Link to="/" className="uw-btn uw-btn--primary">
          Home
        </Link>
      }
    >
      {what === "list" ? "Check the link." : "Follow the footprints home."}
    </StateView>
  );
}
