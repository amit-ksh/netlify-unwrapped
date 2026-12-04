import type { CSSProperties } from "react";

export function Skeleton({ width = "100%", height = "1rem", style }: { width?: string | number; height?: string | number; style?: CSSProperties }) {
  return <span className="uw-skeleton" aria-hidden="true" style={{ width, height, ...style }} />;
}
