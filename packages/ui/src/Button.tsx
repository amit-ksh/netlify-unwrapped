import type { ButtonHTMLAttributes } from "react";

export function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      style={{
        background: "var(--uw-accent)",
        color: "var(--uw-accent-ink)",
        border: 0,
        borderRadius: "var(--uw-radius)",
        padding: "0.6rem 1.1rem",
        font: "inherit",
        cursor: "pointer",
        ...props.style,
      }}
    />
  );
}
