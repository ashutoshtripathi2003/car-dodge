import { forwardRef, type ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "./cn";

type Variant = "gold" | "ember" | "outline" | "ghost" | "danger" | "subtle";
type Size = "sm" | "md" | "lg" | "xl";

const variants: Record<Variant, string> = {
  gold: "bg-metal text-ink font-semibold shadow-[0_8px_30px_-12px_rgba(212,165,55,0.7)] hover:brightness-110",
  ember: "bg-ember text-white font-semibold hover:bg-ember-deep shadow-[0_8px_30px_-12px_rgba(255,106,19,0.8)]",
  outline: "border border-line bg-transparent text-paper hover:border-gold/70 hover:text-gold-light",
  ghost: "bg-transparent text-mist hover:bg-white/5 hover:text-paper",
  danger: "bg-danger/90 text-white font-semibold hover:bg-danger",
  subtle: "bg-white/[0.06] text-paper hover:bg-white/10",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-sm gap-1.5 rounded-md",
  md: "h-10 px-4 text-sm gap-2 rounded-lg",
  lg: "h-12 px-6 text-base gap-2 rounded-lg",
  xl: "h-16 px-8 text-lg gap-3 rounded-xl",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "gold", size = "md", loading, className, children, disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex select-none items-center justify-center whitespace-nowrap transition duration-150 disabled:cursor-not-allowed disabled:opacity-45",
        variants[variant],
        sizes[size],
        className,
      )}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
});

export function buttonClass(variant: Variant = "gold", size: Size = "md", className?: string) {
  return cn(
    "inline-flex select-none items-center justify-center whitespace-nowrap transition duration-150",
    variants[variant],
    sizes[size],
    className,
  );
}
