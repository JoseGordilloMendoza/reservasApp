import { api } from "./api";
import { endSession, keepAccount, startSession } from "./customerSession";
import { MAX_FAVORITES, listDeviceFavorites } from "./favorites";
import { readDeviceRemembered } from "./remembered";

/**
 * Signs the customer in with the token Google gave (D130), and brings into the account what this device had:
 * its favorites go after the account's, once each, and its remembered phone fills an account that has none.
 * Nothing on the device is deleted, so signing out leaves it as it was.
 */
export async function signInWithGoogle(credential: string) {
  const deviceFavorites = listDeviceFavorites();
  const deviceData = readDeviceRemembered();

  const { token, account } = await api.signIn(credential);
  startSession(token, account);

  let current = account;
  try {
    const known = new Set(account.favorites.map((item) => item.slug));
    const extra = deviceFavorites.filter((item) => !known.has(item.slug)).map((item) => item.slug);
    if (extra.length) {
      current = await api.setFavorites([...account.favorites.map((item) => item.slug), ...extra].slice(0, MAX_FAVORITES));
    }
    if (!current.phone && deviceData?.phone) {
      current = await api.updateAccount({ phone: deviceData.phone, ...(current.name ? {} : { name: deviceData.name }) });
    }
  } catch {
    // Signed in all the same; what did not go up stays on the device.
  }
  keepAccount(current);
}

export function signOut() {
  endSession();
}
