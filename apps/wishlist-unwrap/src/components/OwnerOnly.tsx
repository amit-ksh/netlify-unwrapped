import { Link } from "react-router";
import { StateView } from "./StateView";

export function OwnerOnly({ slug }: { slug: string }) {
  return (
    <StateView
      emoji="🔑"
      title="Owner's page"
      actions={
        <Link to={`/l/${slug}`} className="uw-btn uw-btn--primary uw-btn--lg">
          Giver view
        </Link>
      }
    >
      Open your private link on this device.
    </StateView>
  );
}
