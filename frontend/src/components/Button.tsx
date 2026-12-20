import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from "react";

import { Spinner } from "./Spinner";

type Variant = "primary" | "ink" | "plain";

const BASE =
  "press inline-flex min-h-[48px] items-center justify-center gap-2 whitespace-nowrap rounded-xl border " +
  "px-5 py-3 font-display text-base font-semibold leading-none";

const VARIANTS: Record<Variant, string> = {
  // The business accent: the loudest thing on the screen.
  primary: "border-transparent bg-accent text-on-accent shadow-card-sm",
  // Inverts with the theme: dark on light pages, light on dark ones.
  ink: "border-transparent bg-line text-paper",
  plain: "border-edge-strong bg-surface text-text",
};

export function buttonClass(variant: Variant = "primary", className = "") {
  return `${BASE} ${VARIANTS[variant]} ${className}`.trim();
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  /** What it started is on its way (D145): it turns, keeps its color and cannot be touched twice. */
  busy?: boolean;
  /** What to say meanwhile, in place of what is inside: "Confirmando". */
  busyLabel?: string;
}

export function Button({ variant = "primary", className = "", type = "button", busy = false, busyLabel, disabled, children, ...props }: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={buttonClass(variant, `${className} ${busy ? "cursor-progress" : "disabled:cursor-not-allowed disabled:opacity-50"}`)}
      {...props}
    >
      {busy && <Spinner />}
      {busy && busyLabel ? busyLabel : children}
    </button>
  );
}

interface ButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  variant?: Variant;
}

/** An external link that looks like a button. For in-app navigation use <Link className={buttonClass()}>. */
export function ButtonLink({ variant = "primary", className, ...props }: ButtonLinkProps) {
  return <a className={buttonClass(variant, className)} {...props} />;
}
