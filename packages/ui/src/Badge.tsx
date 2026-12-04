import type { HTMLAttributes } from "react";

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: "available" | "taken" | "mine" | "alert";
}

/** A little gift-tag shaped label. */
export function Badge({ tone = "available", className, ...rest }: BadgeProps) {
  const classes = ["uw-badge", tone !== "available" && `uw-badge--${tone}`, className].filter(Boolean).join(" ");
  return <span {...rest} className={classes} />;
}
