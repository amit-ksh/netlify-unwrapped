import type { HTMLAttributes } from "react";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  lift?: boolean;
  flush?: boolean;
  /** A drift of snow along the top edge. */
  cap?: boolean;
}

export function Card({ lift, flush, cap, className, ...rest }: CardProps) {
  const classes = ["uw-card", lift && "uw-card--lift", flush && "uw-card--flush",
    cap && "uw-card--cap", className].filter(Boolean).join(" ");
  return <div {...rest} className={classes} />;
}
