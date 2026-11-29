import { ShieldCheck, User, UserCheck, WarningCircle } from "@phosphor-icons/react";

import type { CustomerTrust, TrustLevel } from "../../lib/panelTypes";
import { TRUST_LABEL, trustLine } from "../../lib/trust";

const LOOK: Record<TrustLevel, { icon: typeof User; style: string }> = {
  // The strongest signal reads as solid ink, the worrying one as the danger color, and a stranger as a dashed outline.
  verified: { icon: ShieldCheck, style: "border-solid bg-line text-paper" },
  known: { icon: UserCheck, style: "border-solid bg-surface text-text" },
  new: { icon: User, style: "border-dashed bg-surface text-text" },
  flagged: { icon: WarningCircle, style: "border-solid border-danger bg-surface text-danger" },
};

/**
 * What the owner should know before keeping the hour for someone nobody can vouch for (D122):
 * MiReserva does not know who a customer without an account is, so the owner checks on their own.
 */
export const STRANGER_ADVICE =
  "No entró con Google y aún no viene a tu negocio: no sabemos quién es. Si dudas, confírmalo por tu lado (por WhatsApp, una llamada o un adelanto) antes de aceptar.";

/**
 * Who is booking, at a glance, with what they did before underneath. With `advise`, used while the booking
 * waits for an answer, a stranger also comes with a reminder to check on them.
 */
export function TrustBadge({ trust, advise = false }: { trust: CustomerTrust; advise?: boolean }) {
  const { icon: Icon, style } = LOOK[trust.level];

  return (
    <div className="grid gap-1">
      <span className={`inline-flex w-fit items-center gap-2 rounded-xl border border-edge px-2 py-1 font-display text-sm font-bold leading-none ${style}`}>
        <Icon aria-hidden="true" weight="bold" />
        {TRUST_LABEL[trust.level]}
      </span>
      <span className={`text-sm ${trust.level === "flagged" ? "font-semibold text-danger" : "text-muted"}`}>{trustLine(trust)}</span>
      {advise && trust.level === "new" && (
        <p className="mt-1 max-w-[60ch] rounded-xl border border-dashed border-edge bg-paper px-3 py-2 text-sm text-text">{STRANGER_ADVICE}</p>
      )}
    </div>
  );
}
