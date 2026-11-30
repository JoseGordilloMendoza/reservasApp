import { api } from "./api";
import { currentAccount, keepAccount } from "./customerSession";

// "Remember my data": the name, phone and email a customer typed, so the next booking starts filled in (D116).
// Without a session they are kept on the device only. Signed in (D130), they are the account's: the email is the
// Google one, and the name and phone follow the person to any phone. Accepting the terms is NEVER kept.

const KEY = "separa.me.v1";

export interface RememberedData {
  name: string;
  phone: string;
  email: string;
}

/** "+51987654321" -> "987 654 321", as people type it. */
function typedPhone(phone: string): string {
  const match = /^\+51(\d{3})(\d{3})(\d{3})$/.exec(phone);
  return match ? `${match[1]} ${match[2]} ${match[3]}` : phone;
}

/** What is kept on this device, whoever is signed in: what goes into the account on signing in. */
export function readDeviceRemembered(): RememberedData | null {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!parsed || typeof parsed !== "object") return null;
    const { name, phone, email } = parsed as Partial<RememberedData>;
    if (typeof name !== "string" || typeof phone !== "string") return null;
    if (!name.trim() && !phone.trim()) return null;
    return { name, phone, email: typeof email === "string" ? email : "" };
  } catch {
    return null;
  }
}

export function readRemembered(): RememberedData | null {
  const account = currentAccount();
  if (account) {
    if (!account.name.trim() && !account.phone) return null;
    return { name: account.name, phone: typedPhone(account.phone), email: account.email };
  }
  return readDeviceRemembered();
}

export function saveRemembered(data: RememberedData) {
  const account = currentAccount();
  if (account) {
    const changes = { name: data.name.trim(), phone: data.phone.trim() };
    keepAccount({ ...account, ...changes });
    // The server keeps the phone in its own form; its answer replaces what was shown.
    api.updateAccount(changes).then(keepAccount).catch(() => {});
    return;
  }
  try {
    localStorage.setItem(KEY, JSON.stringify({ name: data.name.trim(), phone: data.phone.trim(), email: data.email.trim() }));
  } catch {
    // Storage can be blocked (private mode): the next booking just starts empty.
  }
}

export function forgetRemembered() {
  const account = currentAccount();
  if (account) {
    // The name and email come from Google; what was remembered is the phone.
    keepAccount({ ...account, phone: "" });
    api.updateAccount({ phone: "" }).then(keepAccount).catch(() => {});
    return;
  }
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to forget if nothing could be kept.
  }
}
