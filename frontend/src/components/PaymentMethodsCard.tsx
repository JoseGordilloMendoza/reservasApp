import { Check, Copy, Money } from "@phosphor-icons/react";
import { useState } from "react";

import { WALLETS, WALLET_LABEL, localPhone } from "../lib/paymentMethods";
import type { PaymentMethods } from "../lib/paymentMethods";

/** A number to copy with one touch, so nobody has to type it into Yape. It says so when it was copied. */
function CopyValue({ label, value, copyText = value }: { label: string; value: string; copyText?: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(copyText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      // Copying can be refused; the number stays on screen to copy by hand.
    }
  }

  return (
    <span className="flex flex-wrap items-center justify-between gap-2">
      <span className="font-mono text-lg font-bold">{value}</span>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={copied ? `${label} copiado` : `Copiar ${label}`}
        className="press inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-edge bg-surface px-3 text-sm font-semibold"
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? "Copiado" : "Copiar"}
      </button>
    </span>
  );
}

/** How to pay the business, one method per row, with what to copy (D132). The owner's own words go last. */
export function PaymentMethodsCard({ methods, instructions }: { methods?: PaymentMethods | null; instructions: string }) {
  const rows = [];
  for (const wallet of WALLETS) {
    const data = methods?.[wallet];
    if (!data) continue;
    rows.push(
      <li key={wallet} className="grid gap-1">
        <span className="font-display font-bold">{WALLET_LABEL[wallet]}</span>
        <CopyValue label={`número de ${WALLET_LABEL[wallet]}`} value={localPhone(data.phone)} copyText={localPhone(data.phone).replace(/\s/g, "")} />
        {data.holder && <span className="text-sm text-muted">A nombre de {data.holder}</span>}
      </li>,
    );
  }
  const transfer = methods?.transfer;
  if (transfer) {
    rows.push(
      <li key="transfer" className="grid gap-1">
        <span className="font-display font-bold">Transferencia{transfer.bank ? ` ${transfer.bank}` : ""}</span>
        {transfer.account && <CopyValue label="número de cuenta" value={transfer.account} />}
        {transfer.cci && (
          <span className="grid gap-0.5">
            <span className="text-sm text-muted">CCI (desde otro banco)</span>
            <CopyValue label="CCI" value={transfer.cci} />
          </span>
        )}
        {transfer.holder && <span className="text-sm text-muted">A nombre de {transfer.holder}</span>}
      </li>,
    );
  }
  if (methods?.cash) {
    rows.push(
      <li key="cash" className="flex items-center gap-2 font-display font-bold">
        <Money aria-hidden="true" />
        Efectivo en el local
      </li>,
    );
  }
  if (rows.length === 0 && !instructions.trim()) return null;

  return (
    <div className="grid gap-3 rounded-box border border-dashed border-edge p-3">
      <p className="font-display font-bold">Cómo pagar</p>
      {rows.length > 0 && <ul className="grid gap-3 divide-y divide-edge [&>li:not(:first-child)]:pt-3 [&>li:not(:last-child)]:pb-1">{rows}</ul>}
      {instructions.trim() && <p className="whitespace-pre-line text-sm">{instructions}</p>}
    </div>
  );
}
