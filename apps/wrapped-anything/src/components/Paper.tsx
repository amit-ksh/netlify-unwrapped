import { useMemo, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { loopToPolygon, panelLoops, paper, paperUrl, stripShape, type PaperId } from "../lib/paper";

interface StripSpec { left: number; width: number; tear: number; rot: number; seed: number; ends: boolean; amp: number }

// Strip layouts, tear position is the % of band height where the torn edge sits.
const LAYOUT: StripSpec[] = [
  { left: -4, width: 108, tear: 100, rot: -1.2, seed: 3, ends: false, amp: 10 },
  { left: 34, width: 70, tear: 82, rot: 1.7, seed: 11, ends: true, amp: 11 },
  { left: -6, width: 44, tear: 62, rot: -1.1, seed: 21, ends: true, amp: 10 },
];
const MIRROR: StripSpec[] = [
  { left: -4, width: 108, tear: 100, rot: 1.0, seed: 5, ends: false, amp: 10 },
  { left: -5, width: 58, tear: 80, rot: -1.6, seed: 17, ends: true, amp: 11 },
  { left: 56, width: 50, tear: 60, rot: 1.2, seed: 29, ends: true, amp: 10 },
];

export const TOP_PAPERS: PaperId[] = ["trees", "snow", "baubles"];
export const BOTTOM_PAPERS: PaperId[] = ["kraft", "gift", "plaid"];

/** Several overlapping, slightly tilted strips of wrapping paper with torn edges facing the page centre. */
export function PaperBand({ side, papers, className = "" }: { side: "top" | "bottom"; papers?: PaperId[]; className?: string }) {
  const list = papers ?? (side === "top" ? TOP_PAPERS : BOTTOM_PAPERS);
  const edge = side === "top" ? "bottom" : "top";
  const specs = side === "top" ? LAYOUT : MIRROR;
  const strips = useMemo(() => specs.map((s, i) => {
    const sh = stripShape(s.seed, edge, s.ends, s.amp);
    const p = paper(list[i % list.length]!);
    const h = s.tear + 34;
    const style: CSSProperties = {
      left: `${s.left}%`, width: `${s.width}%`, height: `${h}%`, transform: `rotate(${s.rot}deg)`, zIndex: i + 1,
      [side === "top" ? "top" : "bottom"]: "-34%",
    };
    return { key: `${p.id}-${i}`, style, sh, bg: p.bg, url: paperUrl(p.id), tile: p.tile };
  }), [specs, edge, list, side]);
  return (
    <div className={`band band-${side} ${className}`} aria-hidden="true">
      {strips.map((s) => (
        <div key={s.key} className="strip" style={s.style}>
          <div className="strip-rim" style={{ clipPath: `polygon(${s.sh.rim})` }} />
          <div className="strip-paper" style={{ clipPath: `polygon(${s.sh.paper})`, backgroundColor: s.bg, backgroundImage: s.url, backgroundSize: `calc(${s.tile}px * var(--ps))` }} />
        </div>
      ))}
    </div>
  );
}

/** A sheet of white paper whose top edge is torn. Children sit on the sheet. */
export function TornSheet({ children, seed = 7, className = "", style, as: Tag = "div", ...rest }: {
  children: ReactNode; seed?: number; className?: string; style?: CSSProperties; as?: "div" | "section" | "article";
} & Omit<HTMLAttributes<HTMLElement>, "style" | "className" | "children">) {
  const sh = useMemo(() => stripShape(seed, "top", false, 7, 4), [seed]);
  return (
    <Tag className={`sheet ${className}`} style={style} {...rest}>
      <span className="sheet-art" aria-hidden="true">
        <span className="sheet-rim" style={{ clipPath: `polygon(${sh.rim})` }} />
        <span className="sheet-paper" style={{ clipPath: `polygon(${sh.paper})` }} />
      </span>
      <div className="sheet-body">{children}</div>
    </Tag>
  );
}

/** Domain wrapping paper filling its (container-query) parent. */
export function PaperFill({ id, tile = 24 }: { id: PaperId; tile?: number }) {
  const p = paper(id);
  return <div className="paper-fill" aria-hidden="true" style={{ backgroundColor: p.bg, backgroundImage: paperUrl(id), backgroundSize: `${tile}cqw` }} />;
}

const NOM_W = 360, NOM_H = 640;
/** White torn-paper panel that sits on a deck card. Fills its positioned parent. */
export function TornPanel({ seed = 4 }: { seed?: number }) {
  const sh = useMemo(() => {
    const l = panelLoops(seed, NOM_W, NOM_H, 3.2, 3.4, 6);
    return { panel: loopToPolygon(l.panel, NOM_W, NOM_H), rim: loopToPolygon(l.rim, NOM_W, NOM_H) };
  }, [seed]);
  return (
    <div className="panel" aria-hidden="true">
      <div className="panel-rim" style={{ clipPath: `polygon(${sh.rim})` }} />
      <div className="panel-paper" style={{ clipPath: `polygon(${sh.panel})` }} />
    </div>
  );
}
