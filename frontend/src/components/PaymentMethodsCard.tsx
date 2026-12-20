import { Check, Copy } from "@phosphor-icons/react";
import { useState } from "react";

import { PAY_WITH_LABEL, WALLET_LABEL, localPhone, payOptions } from "../lib/paymentMethods";
import type { PayWith, PaymentMethods } from "../lib/paymentMethods";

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
        className={
          "press inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold " +
          (copied ? "border-success bg-success-surface text-success" : "border-edge bg-surface")
        }
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? "Copiado" : "Copiar"}
      </button>
    </span>
  );
}

/** What to do with the method chosen: the data to copy, or a plain sentence. */
function HowTo({ choice, methods }: { choice: PayWith; methods: PaymentMethods }) {
  if (choice === "yape" || choice === "plin") {
    const data = methods[choice]!;
    return (
      <div className="grid gap-1">
        <CopyValue label={`número de ${WALLET_LABEL[choice]}`} value={localPhone(data.phone)} copyText={localPhone(data.phone).replace(/\s/g, "")} />
        {data.holder && <span className="text-sm text-muted">A nombre de {data.holder}</span>}
      </div>
    );
  }
  if (choice === "transfer") {
    const transfer = methods.transfer!;
    return (
      <div className="grid gap-1">
        {transfer.bank && <span className="font-display font-bold">{transfer.bank}</span>}
        {transfer.account && <CopyValue label="número de cuenta" value={transfer.account} />}
        {transfer.cci && (
          <span className="grid gap-0.5">
            <span className="text-sm text-muted">CCI (desde otro banco)</span>
            <CopyValue label="CCI" value={transfer.cci} />
          </span>
        )}
        {transfer.holder && <span className="text-sm text-muted">A nombre de {transfer.holder}</span>}
      </div>
    );
  }
  return <p className="text-sm">{choice === "cash" ? "Pagas en el local cuando llegues." : "Coordínalo con el negocio por WhatsApp."}</p>;
}

interface Props {
  methods?: PaymentMethods | null;
  instructions: string;
  choice: PayWith | null;
  onChoose: (choice: PayWith) => void;
}

/**
 * How to pay the business (D132): the person says with what, and sees only that (D145). It commits to nothing and
 * charges nothing, so it can be changed as often as they like and is not sent to anyone.
 */
export function PaymentMethodsCard({ methods, instructions, choice, onChoose }: Props) {
  const options = payOptions(methods);
  if (options.length === 0 && !instructions.trim()) return null;
  const current = choice && options.includes(choice) ? choice : options[0];

  return (
    <div className="grid gap-3 rounded-box border border-dashed border-edge p-3">
      {options.length > 0 && current && (
        <>
          <p id="como-pagar" className="font-display font-bold">
            ¿Cómo vas a pagar?
          </p>
          <div role="radiogroup" aria-labelledby="como-pagar" className="flex flex-wrap gap-2">
            {options.map((id) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={id === current}
                onClick={() => onChoose(id)}
                className={
                  "press min-h-[44px] rounded-xl border px-3.5 text-sm font-semibold " +
                  (id === current ? "border-accent bg-accent text-on-accent" : "border-edge-strong bg-surface text-text")
                }
              >
                {PAY_WITH_LABEL[id]}
              </button>
            ))}
          </div>
          <HowTo key={current} choice={current} methods={methods ?? {}} />
        </>
      )}
      {instructions.trim() && <p className="whitespace-pre-line text-sm">{instructions}</p>}
      {options.length > 0 && <p className="text-sm text-muted">Pagas directo al negocio. Puedes cambiar de forma cuando quieras.</p>}
    </div>
  );
}
