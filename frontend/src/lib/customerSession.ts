import { useSyncExternalStore } from "react";

import type { Accent } from "./types";

// The customer's session on the public site (D130), apart from the business panel's. With it, favorites and the
// remembered data live in the account and follow the person; without it, they stay on the device as before.
// A copy of the account is kept here so every screen reads it at once; signing out removes it, and with it
// anything of the account, so the next person on this phone sees only what was on the phone before.

const TOKEN_KEY = "separa.session.v1";
const ACCOUNT_KEY = "separa.account.v1";
export const CHANGED = "separa:session";

export interface AccountFavorite {
  slug: string;
  name: string;
  accent: Accent;
  business_type: string;
  category: string;
  address: string;
  logo_url: string | null;
}

export interface Account {
  name: string;
  email: string;
  /** Remembered for the next booking; empty when none. */
  phone: string;
  favorites: AccountFavorite[];
}

function get(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function set(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage blocked (private mode): the session lasts until the page is closed, through memory below.
  }
}

/** Kept in memory too, for a phone that does not let the page store anything. */
let memory: { token: string | null; account: string | null } = { token: null, account: null };

export function sessionToken(): string | null {
  return get(TOKEN_KEY) ?? memory.token;
}

function rawAccount(): string | null {
  return get(ACCOUNT_KEY) ?? memory.account;
}

let last: { raw: string | null; account: Account | null } = { raw: null, account: null };

/** The signed-in account as last seen, or null when nobody is signed in. */
export function currentAccount(): Account | null {
  if (!sessionToken()) return null;
  const raw = rawAccount();
  if (raw !== last.raw) {
    let account: Account | null = null;
    try {
      account = raw ? (JSON.parse(raw) as Account) : null;
    } catch {
      account = null;
    }
    last = { raw, account };
  }
  return last.account;
}

const announce = () => window.dispatchEvent(new Event(CHANGED));

export function startSession(token: string, account: Account) {
  memory = { token, account: JSON.stringify(account) };
  set(TOKEN_KEY, token);
  set(ACCOUNT_KEY, memory.account);
  announce();
}

/** Keeps the copy of the account current after the server answered with it. */
export function keepAccount(account: Account) {
  if (!sessionToken()) return;
  memory.account = JSON.stringify(account);
  set(ACCOUNT_KEY, memory.account);
  announce();
}

/** Signing out forgets the session and the copy of the account; what was on the device before comes back. */
export function endSession() {
  memory = { token: null, account: null };
  set(TOKEN_KEY, null);
  set(ACCOUNT_KEY, null);
  announce();
}

export function subscribeSession(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === TOKEN_KEY || event.key === ACCOUNT_KEY || event.key === null) onChange();
  };
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** The signed-in account, kept up to date on every screen. */
export function useAccount(): Account | null {
  return useSyncExternalStore(subscribeSession, currentAccount, () => null);
}

/** "Rosa" from "Rosa Quispe", for greetings. */
export const firstName = (account: Account) => account.name.trim().split(/\s+/)[0] || account.email.split("@")[0] || "";
