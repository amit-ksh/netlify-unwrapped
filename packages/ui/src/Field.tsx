import { useId } from "react";
import type { InputHTMLAttributes, ReactNode, TextareaHTMLAttributes } from "react";

interface FieldChrome {
  label: string;
  hint?: ReactNode;
  error?: string | null;
}

function useField(error?: string | null, hint?: ReactNode) {
  const id = useId();
  const describedBy = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined;
  return { id, describedBy };
}

function FieldShell({ id, label, hint, error, children }: FieldChrome & { id: string; children: ReactNode }) {
  return (
    <div className="uw-field">
      <label className="uw-field__label" htmlFor={id}>
        {label}
      </label>
      {children}
      {hint && (
        <span className="uw-field__hint" id={`${id}-hint`}>
          {hint}
        </span>
      )}
      {error && (
        <span className="uw-field__error" id={`${id}-error`} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export function Input({ label, hint, error, className, ...rest }: FieldChrome & InputHTMLAttributes<HTMLInputElement>) {
  const { id, describedBy } = useField(error, hint);
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <input {...rest} id={id} className={`uw-input ${className ?? ""}`} aria-invalid={error ? true : undefined} aria-describedby={describedBy} />
    </FieldShell>
  );
}

export function Textarea({ label, hint, error, className, ...rest }: FieldChrome & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const { id, describedBy } = useField(error, hint);
  return (
    <FieldShell id={id} label={label} hint={hint} error={error}>
      <textarea {...rest} id={id} className={`uw-input ${className ?? ""}`} aria-invalid={error ? true : undefined} aria-describedby={describedBy} />
    </FieldShell>
  );
}
