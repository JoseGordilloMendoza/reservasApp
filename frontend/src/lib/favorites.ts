import { useSyncExternalStore } from "react";

import { api } from "./api";
import { currentAccount, keepAccount, subscribeSession } from "./customerSession";
import type { Account, AccountFavorite } from "./customerSession";
import type { Accent } from "./types";

// Without a session, favorites live on the customer's own device, like their tickets: nothing is sent anywhere.
// Signed in (D130), they live in the account and follow the person; the device's own list is left as it was and
// comes back on signing out.

const KEY = "separa.favorites.v1";
const CHANGED = "separa:favorites";
/** More than this is a list nobody reads; the oldest one is dropped. */
export const MAX_FAVORITES = 30;

export interface Favorite {
  slug: string;
  name: string;
  accent: Accent;
  /** The business type, to say what kind of place it is. */
  kind: string;
  address: string;
  /** Where its logo is, if it has one. Saved before logos existed, a favorite has none until its page is opened. */
  logo?: string | null;
  savedAt: string;
}

export type FavoriteInput = Omit<Favorite, "savedAt">;

const isFavorite = (item: unknown): item is Favorite =>
  !!item &&
  typeof item === "object" &&
  typeof (item as Favorite).slug === "string" &&
  typeof (item as Favorite).name === "string" &&
  typeof (item as Favorite).savedAt === "string";

function rawStored(): string {
  try {
    return localStorage.getItem(KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

function parse(raw: string): Favorite[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isFavorite) : [];
  } catch {
    return [];
  }
}

function read(): Favorite[] {
  return parse(rawStored());
}

// useSyncExternalStore needs the very same array until the stored text changes, so the last one is kept
// together with the text it came from. That also makes a change made by another tab show up by itself.
let last: { raw: string; items: Favorite[] } | null = null;

function write(items: Favorite[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Storage can be blocked (private mode): the list simply does not survive a reload.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** The device's own list, whoever is signed in: what goes into the account on signing in. */
export function listDeviceFavorites(): Favorite[] {
  const raw = rawStored();
  if (last?.raw !== raw) last = { raw, items: parse(raw) };
  return last.items;
}

// --- in the account (D130) ---

const fromAccount = (item: AccountFavorite): Favorite => ({
  slug: item.slug,
  name: item.name,
  accent: item.accent,
  kind: item.business_type,
  address: item.address,
  logo: item.logo_url,
  savedAt: "",
});

const toAccount = (item: FavoriteInput): AccountFavorite => ({
  slug: item.slug,
  name: item.name,
  accent: item.accent,
  business_type: item.kind,
  category: "",
  address: item.address,
  logo_url: item.logo ?? null,
});

let lastAccount: { account: Account; items: Favorite[] } | null = null;

function accountFavorites(account: Account): Favorite[] {
  if (lastAccount?.account !== account) lastAccount = { account, items: account.favorites.map(fromAccount) };
  return lastAccount.items;
}

/** Changes the account's list at once on screen, then on the server, which answers with the account. */
function saveToAccount(account: Account, favorites: AccountFavorite[]) {
  keepAccount({ ...account, favorites });
  api
    .setFavorites(favorites.map((item) => item.slug))
    .then(keepAccount)
    .catch(() => {
      // Not saved on the server (no connection): it stays on screen and goes up with the next change.
    });
}

// --- whichever applies ---

/** Newest first: the list is stored in that order. */
export function listFavorites(): Favorite[] {
  const account = currentAccount();
  return account ? accountFavorites(account) : listDeviceFavorites();
}

export function isFavoriteBusiness(slug: string): boolean {
  return listFavorites().some((item) => item.slug === slug);
}

export function addFavorite(input: FavoriteInput) {
  const account = currentAccount();
  if (account) {
    const others = account.favorites.filter((item) => item.slug !== input.slug);
    saveToAccount(account, [toAccount(input), ...others].slice(0, MAX_FAVORITES));
    return;
  }
  const others = read().filter((item) => item.slug !== input.slug);
  // The new one goes first; what is past the limit is the oldest.
  write([{ ...input, savedAt: new Date().toISOString() }, ...others].slice(0, MAX_FAVORITES));
}

export function removeFavorite(slug: string) {
  const account = currentAccount();
  if (account) {
    saveToAccount(account, account.favorites.filter((item) => item.slug !== slug));
    return;
  }
  write(read().filter((item) => item.slug !== slug));
}

/** Keeps a saved business current (it may have been renamed or recolored) without moving it in the list. */
export function refreshFavorite(input: FavoriteInput) {
  const account = currentAccount();
  if (account) {
    // The server sends them current with the account; only what is on screen is brought up to date.
    const current = account.favorites.find((item) => item.slug === input.slug);
    if (current && (current.name !== input.name || current.logo_url !== (input.logo ?? null) || current.accent !== input.accent)) {
      keepAccount({ ...account, favorites: account.favorites.map((item) => (item.slug === input.slug ? { ...item, ...toAccount(input), category: item.category } : item)) });
    }
    return;
  }
  const items = read();
  const current = items.find((item) => item.slug === input.slug);
  if (!current) return;
  const same =
    current.name === input.name &&
    current.accent === input.accent &&
    current.kind === input.kind &&
    current.address === input.address &&
    (current.logo ?? null) === (input.logo ?? null);
  if (same) return;
  write(items.map((item) => (item.slug === input.slug ? { ...item, ...input } : item)));
}

function subscribe(onChange: () => void) {
  // "storage" fires when another tab changes the list.
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) onChange();
  };
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onStorage);
  // Signing in or out switches which list is shown.
  const stopSession = subscribeSession(onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onStorage);
    stopSession();
  };
}

/** The saved businesses, kept up to date on every screen that shows them. */
export function useFavorites(): Favorite[] {
  return useSyncExternalStore(subscribe, listFavorites, () => []);
}
