import { Button, Card, useToast } from "@unwrapped/ui";
import { copyText } from "../lib/format";

export function SharePanel({ slug, ownerName, title }: { slug: string; ownerName: string; title: string }) {
  const toast = useToast();
  const link = `${location.origin}/l/${slug}`;
  const text = `${ownerName} made a wishlist: "${title}". Claim a gift in secret, no spoilers!`;
  const canShare = typeof navigator.share === "function";

  const copy = async () => toast((await copyText(link)) ? "Link copied. Paste it in your group chat!" : "Couldn't copy, select the link instead.", "success");
  const share = () => navigator.share({ title, text, url: link }).catch(() => undefined); // dismissing the sheet rejects

  return (
    <Card cap className="flex flex-col gap-3 pt-6">
      <h2 className="text-xl">Share with your people</h2>
      <p className="text-sm text-ink-soft">Anyone with this link can claim gifts. They can't see your list's secrets, and you won't see theirs.</p>
      <textarea readOnly aria-label="Share link" value={link} onFocus={(e) => e.target.select()} className="uw-input uw-share-link" />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void copy()}>Copy link</Button>
        {canShare && (
          <Button variant="secondary" onClick={() => void share()}>
            Share…
          </Button>
        )}
        <a className="uw-btn uw-btn--secondary" href={`https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`} target="_blank" rel="noreferrer noopener">
          WhatsApp
        </a>
      </div>
    </Card>
  );
}
