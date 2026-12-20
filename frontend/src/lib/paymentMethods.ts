// How a business gets paid, in order (D132): Yape, Plin, a bank transfer and cash. The platform takes no money;
// this only says where to pay the business. The same shape the server keeps.

export interface WalletData {
  /** International form, "+51987654321". */
  phone: string;
  holder: string;
}

export interface TransferData {
  bank: string;
  account: string;
  /** 20 digits, or empty. */
  cci: string;
  holder: string;
}

export interface PaymentMethods {
  yape?: WalletData;
  plin?: WalletData;
  transfer?: TransferData;
  cash?: boolean;
}

export const WALLETS = ["yape", "plin"] as const;
export const WALLET_LABEL = { yape: "Yape", plin: "Plin" } as const;

/** "+51987654321" -> "987 654 321". */
export const localPhone = (phone: string) => {
  const match = /^\+51(\d{3})(\d{3})(\d{3})$/.exec(phone);
  return match ? `${match[1]} ${match[2]} ${match[3]}` : phone;
};

/** Whether the business said any way to pay. */
export const hasMethods = (methods: PaymentMethods | undefined | null) =>
  Boolean(methods && (methods.yape || methods.plin || methods.transfer || methods.cash));

/** What the customer says they will pay with (D145). "other": something to agree with the business. */
export type PayWith = keyof PaymentMethods | "other";

export const PAY_WITH_LABEL: Record<PayWith, string> = {
  yape: "Yape",
  plin: "Plin",
  transfer: "Transferencia",
  cash: "Efectivo",
  other: "Otra forma",
};

/** The ways offered, in order, and always a way out. Empty when the business said none. */
export function payOptions(methods: PaymentMethods | undefined | null): PayWith[] {
  const given = (["yape", "plin", "transfer", "cash"] as const).filter((id) => Boolean(methods?.[id]));
  return given.length > 0 ? [...given, "other"] : [];
}

/** The names of the methods, for a short list: "Yape", "Plin", "Transferencia", "Efectivo". */
export function methodNames(methods: PaymentMethods | undefined | null): string[] {
  if (!methods) return [];
  return [
    ...(methods.yape ? ["Yape"] : []),
    ...(methods.plin ? ["Plin"] : []),
    ...(methods.transfer ? ["Transferencia"] : []),
    ...(methods.cash ? ["Efectivo"] : []),
  ];
}

/** All of it in plain words, for a WhatsApp message: the same lines the emails use. */
export function paymentText(methods: PaymentMethods | undefined | null, instructions = ""): string {
  const lines: string[] = [];
  for (const wallet of WALLETS) {
    const data = methods?.[wallet];
    if (data) lines.push(`${WALLET_LABEL[wallet]}: ${localPhone(data.phone)}${data.holder ? ` (${data.holder})` : ""}`);
  }
  const transfer = methods?.transfer;
  if (transfer) {
    const bits = [transfer.account ? `cuenta ${transfer.account}` : "", transfer.cci ? `CCI ${transfer.cci}` : ""].filter(Boolean);
    lines.push(`Transferencia${transfer.bank ? ` ${transfer.bank}` : ""}: ${bits.join(", ")}${transfer.holder ? ` (${transfer.holder})` : ""}`);
  }
  if (methods?.cash) lines.push("Efectivo en el local");
  if (instructions.trim()) lines.push(instructions.trim());
  return lines.join("\n");
}
