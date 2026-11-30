import { CheckField, Field } from "../Field";
import { WALLETS, WALLET_LABEL, localPhone } from "../../lib/paymentMethods";
import type { PaymentMethods } from "../../lib/paymentMethods";

/** What the form holds: every box as typed, even the ones left empty. */
export interface PaymentForm {
  yape: { phone: string; holder: string };
  plin: { phone: string; holder: string };
  transfer: { bank: string; account: string; cci: string; holder: string };
  cash: boolean;
}

export function paymentForm(methods: PaymentMethods | undefined): PaymentForm {
  return {
    yape: {
      phone: methods?.yape ? localPhone(methods.yape.phone) : "",
      holder: methods?.yape?.holder ?? "",
    },
    plin: {
      phone: methods?.plin ? localPhone(methods.plin.phone) : "",
      holder: methods?.plin?.holder ?? "",
    },
    transfer: {
      bank: methods?.transfer?.bank ?? "",
      account: methods?.transfer?.account ?? "",
      cci: methods?.transfer?.cci ?? "",
      holder: methods?.transfer?.holder ?? "",
    },
    cash: methods?.cash ?? false,
  };
}

/** What the server gets: a method only when it has what is needed to pay with it. */
export function paymentInput(form: PaymentForm): PaymentMethods {
  const methods: PaymentMethods = {};
  for (const wallet of WALLETS) {
    if (form[wallet].phone.trim())
      methods[wallet] = {
        phone: form[wallet].phone.trim(),
        holder: form[wallet].holder.trim(),
      };
  }
  const { bank, account, cci, holder } = form.transfer;
  if (account.trim() || cci.trim()) {
    methods.transfer = {
      bank: bank.trim(),
      account: account.trim(),
      cci: cci.trim(),
      holder: holder.trim(),
    };
  }
  if (form.cash) methods.cash = true;
  return methods;
}

interface Props {
  value: PaymentForm;
  onChange: (value: PaymentForm) => void;
  /** As the server reports them: "payment_methods.yape.phone". */
  errors: Record<string, string>;
}

const error = (errors: Record<string, string>, path: string) =>
  errors[`payment_methods.${path}`];

/** The ways a business gets paid, each in its own box (D132). What is left empty is simply not offered. */
export function PaymentMethodsFields({ value, onChange, errors }: Props) {
  const set = <K extends keyof PaymentForm>(
    key: K,
    changes: Partial<PaymentForm[K]> | boolean,
  ) =>
    onChange({
      ...value,
      [key]:
        typeof changes === "boolean"
          ? changes
          : { ...(value[key] as object), ...changes },
    });

  return (
    <fieldset className="grid gap-4">
      <legend className="font-display text-base font-bold">
        Formas de pago
      </legend>
      <p className="text-sm text-muted">
        Llena solo las que usas. Tus clientes las ven en su boleto y en el
        correo, con un botón para copiar el número. La plataforma no cobra: el
        pago es entre ustedes.
      </p>

      <div className="grid gap-4 xl:grid-cols-2">
        {WALLETS.map((wallet) => (
          <div
            key={wallet}
            role="group"
            aria-label={WALLET_LABEL[wallet]}
            className="grid gap-3 rounded-box border border-edge p-3 sm:grid-cols-2"
          >
            <p
              aria-hidden="true"
              className="font-display font-bold sm:col-span-2"
            >
              {WALLET_LABEL[wallet]}
            </p>
            <Field
              label={`Celular de ${WALLET_LABEL[wallet]}`}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              placeholder="987 654 321"
              value={value[wallet].phone}
              error={error(errors, `${wallet}.phone`)}
              onChange={(event) => set(wallet, { phone: event.target.value })}
            />
            <Field
              label={`A nombre de (${WALLET_LABEL[wallet]})`}
              autoComplete="off"
              placeholder="Rosa Quispe"
              value={value[wallet].holder}
              error={error(errors, `${wallet}.holder`)}
              onChange={(event) => set(wallet, { holder: event.target.value })}
            />
          </div>
        ))}
      </div>

      <div
        role="group"
        aria-label="Transferencia"
        className="grid gap-3 rounded-box border border-edge p-3 sm:grid-cols-2"
      >
        <p aria-hidden="true" className="font-display font-bold sm:col-span-2">
          Transferencia bancaria
        </p>
        <Field
          label="Banco"
          autoComplete="off"
          placeholder="BCP"
          value={value.transfer.bank}
          error={error(errors, "transfer.bank")}
          onChange={(event) => set("transfer", { bank: event.target.value })}
        />
        <Field
          label="Número de cuenta"
          inputMode="numeric"
          autoComplete="off"
          value={value.transfer.account}
          error={error(errors, "transfer.account")}
          onChange={(event) => set("transfer", { account: event.target.value })}
        />
        <Field
          label="CCI (opcional)"
          inputMode="numeric"
          autoComplete="off"
          hint="Los 20 números para recibir desde otro banco."
          value={value.transfer.cci}
          error={error(errors, "transfer.cci")}
          onChange={(event) => set("transfer", { cci: event.target.value })}
        />
        <Field
          label="A nombre de (transferencia)"
          autoComplete="off"
          value={value.transfer.holder}
          error={error(errors, "transfer.holder")}
          onChange={(event) => set("transfer", { holder: event.target.value })}
        />
      </div>

      <CheckField
        label="Recibo efectivo en el local"
        checked={value.cash}
        onChange={(event) => set("cash", event.target.checked)}
      />
    </fieldset>
  );
}
