import { useState } from "react";
import { clearOwnerKey, getOwnerKey, setOwnerKey } from "../lib/storage";

/**
 * The owner's key for a list. A `#key=...` in the URL (the manage link) is saved and then stripped
 * from the address bar so it doesn't linger in history or screenshots.
 */
export function useOwnerKey(slug: string) {
  const [key, setKey] = useState<string | null>(() => {
    const fromHash = /[#&]key=([^&]+)/.exec(location.hash)?.[1];
    if (fromHash) {
      setOwnerKey(slug, decodeURIComponent(fromHash));
      history.replaceState(null, "", location.pathname + location.search);
    }
    return getOwnerKey(slug);
  });
  const forget = () => {
    clearOwnerKey(slug);
    setKey(null);
  };
  return { key, forget };
}
