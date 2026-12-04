import type { CSSProperties, ReactNode } from "react";

export const GIFT_PATTERNS = ["stripes", "dots", "plaid", "stars"] as const;

// [paper, pattern ink, ribbon]
const PALETTES: ReadonlyArray<readonly [string, string, string]> = [
  ["#b3263e", "#fbe9d0", "#d9a441"],
  ["#1f4d3a", "#f3e3b5", "#b3263e"],
  ["#dbe9f7", "#3a5f94", "#b3263e"],
  ["#3d62a0", "#e3edf9", "#f0c35a"],
  ["#f6ecd9", "#1f4d3a", "#b3263e"],
];

export interface GiftBoxProps {
  /** Position in the grid; picks the paper pattern and colours. */
  index: number;
  open: boolean;
  onOpen: () => void;
  /** Accessible name of the closed box, e.g. "Gift 3". */
  label: string;
  /** What shows inside once opened. */
  children: ReactNode;
}

/** A wrapped present. Press it and the lid flips off, the wrapping folds away and the contents pop up. */
export function GiftBox({ index, open, onOpen, label, children }: GiftBoxProps) {
  const pattern = GIFT_PATTERNS[index % GIFT_PATTERNS.length]!;
  const [paper, ink, ribbon] = PALETTES[(index + Math.floor(index / GIFT_PATTERNS.length)) % PALETTES.length]!;
  const vars = { "--paper-a": paper, "--paper-b": ink, "--ribbon": ribbon } as CSSProperties;
  return (
    <div className={`uw-gift uw-gift--${pattern}${open ? " is-open" : ""}`} style={vars}>
      <div className="uw-gift__reveal" aria-hidden={!open}>
        {children}
      </div>
      {!open && <button type="button" className="uw-gift__trigger" onClick={onOpen} aria-label={label} />}
      <div className="uw-gift__box" aria-hidden="true">
        <div className="uw-gift__body" />
        <div className="uw-gift__lid">
          <div className="uw-gift__bow">
            <i />
            <i />
            <b />
          </div>
        </div>
      </div>
    </div>
  );
}
