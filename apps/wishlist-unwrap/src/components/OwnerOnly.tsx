import { Link } from "react-router";
import { StateView } from "./StateView";

export function OwnerOnly({ slug }: { slug: string }) {
  return (
    <StateView
      emoji="🔑"
      title="This is the owner's page"
      actions={
        <Link to={`/l/${slug}`} className="uw-btn uw-btn--primary uw-btn--lg">
          Go to the giver view
        </Link>
      }
    >
      Only the person who made this list can manage it, using their private link. If that's you, open that link on this device. If you're here to give a gift, head to the giver view.
    </StateView>
  );
}
