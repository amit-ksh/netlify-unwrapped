import type { ButtonHTMLAttributes } from "react";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md" | "lg";
  block?: boolean;
  loading?: boolean;
}

export function Button({
  variant = "primary",
  size = "md",
  block,
  loading,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  const classes = [
    "uw-btn",
    `uw-btn--${variant}`,
    size !== "md" && `uw-btn--${size}`,
    block && "uw-btn--block",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <button {...rest} type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined}>
      {loading && <span className="uw-btn__spinner" aria-hidden="true" />}
      <span className={loading ? "uw-btn__label--hidden" : undefined}>{children}</span>
    </button>
  );
}
