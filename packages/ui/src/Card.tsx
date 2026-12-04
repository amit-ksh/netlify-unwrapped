import type { HTMLAttributes } from "react";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  lift?: boolean;
  flush?: boolean;
}

export function Card({ lift, flush, className, ...rest }: CardProps) {
  const classes = ["uw-card", lift && "uw-card--lift", flush && "uw-card--flush", className].filter(Boolean).join(" ");
  return <div {...rest} className={classes} />;
}
