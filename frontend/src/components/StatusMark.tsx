import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

export type MarkTone = "success" | "pending" | "danger" | "ink" | "muted";

const TEXT: Record<MarkTone, string> = {
  success: "text-success",
  pending: "text-pending",
  danger: "text-danger",
  ink: "text-text",
  muted: "text-muted",
};

interface Props {
  icon: Icon;
  tone: MarkTone;
  children: ReactNode;
  /** "lg" leads a ticket; "sm" goes in lists. */
  size?: "sm" | "lg";
}

/**
 * A state, said like the rest of the site says things: a small square icon, filled with its color, and the word
 * beside it. No outline around it, so it is never taken for a button.
 */
export function StatusMark({ icon: Glyph, tone, children, size = "sm" }: Props) {
  const large = size === "lg";
  return (
    <span className={`inline-flex items-center whitespace-nowrap font-display font-bold leading-none ${TEXT[tone]} ${large ? "gap-2.5 text-lg" : "gap-1.5 text-sm"}`}>
      <span aria-hidden="true" className={`grid shrink-0 place-items-center bg-current ${large ? "size-8 rounded-xl" : "size-5 rounded-md"}`}>
        <Glyph weight="bold" size={large ? 18 : 12} className="text-surface" />
      </span>
      {/* On the ticket's tinted head the word goes in ink: not every state color reads well over every tint. */}
      {large ? <span className="text-text">{children}</span> : children}
    </span>
  );
}
