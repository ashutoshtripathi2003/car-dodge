"use client";
import { forwardRef, useSyncExternalStore, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { cn } from "./cn";

const noopSubscribe = () => () => {};

const control =
  "w-full rounded-lg border border-line bg-night/60 px-3.5 text-paper placeholder:text-steel/60 transition focus:border-gold focus:outline-none focus:ring-2 focus:ring-gold/25 disabled:opacity-50 aria-[invalid=true]:border-danger";

export function Field({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  error?: string | string[];
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const msg = Array.isArray(error) ? error[0] : error;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-mist">
        {label}
        {required && <span className="ml-0.5 text-gold" aria-hidden>*</span>}
      </label>
      {children}
      {msg ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-sm text-danger">
          {msg}
        </p>
      ) : hint ? (
        <p className="text-xs text-steel">{hint}</p>
      ) : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} className={cn(control, "h-11", className)} {...p} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, readOnly, ...p },
  ref,
) {
  // Text typed into a server-rendered textarea before hydration gets merged
  // with React's value, so keep it read-only until this component is live.
  const live = useSyncExternalStore(noopSubscribe, () => true, () => false);
  return <textarea ref={ref} className={cn(control, "min-h-28 py-2.5 leading-relaxed", className)} readOnly={readOnly || !live} {...p} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...p },
  ref,
) {
  return (
    <select ref={ref} className={cn(control, "h-11 appearance-none bg-[length:12px] bg-[right_14px_center] bg-no-repeat pr-9", className)}
      style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 12 8'%3E%3Cpath fill='%238F9BB8' d='M6 8 0 0h12z'/%3E%3C/svg%3E\")" }}
      {...p}>
      {children}
    </select>
  );
});

export function Checkbox({ id, label, description, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode; description?: ReactNode }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-3 text-sm text-mist">
      <input id={id} type="checkbox" className="mt-0.5 size-4.5 shrink-0 cursor-pointer accent-[var(--color-gold)]" {...p} />
      <span>
        <span className="text-paper">{label}</span>
        {description && <span className="mt-0.5 block text-steel">{description}</span>}
      </span>
    </label>
  );
}
