import { useToast } from "@unwrapped/ui";
import { copyText } from "../lib/format";

/** A dashed ticket with a code and a copy button. `gift` styles it as a gift card. */
export function Ticket({ code, icon, gift }: { code: string; icon: string; gift?: boolean }) {
  const toast = useToast();
  const copy = async () => toast((await copyText(code)) ? "Copied 📋" : "Couldn't copy", "success");
  return (
    <div className={`uw-ticket ${gift ? "uw-ticket--gift" : ""}`}>
      <span aria-hidden="true">{icon}</span>
      <code title={code}>{code}</code>
      <button type="button" onClick={() => void copy()} aria-label={`Copy ${code}`}>
        📋
      </button>
    </div>
  );
}
