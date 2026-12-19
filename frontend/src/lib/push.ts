// Notices on this phone (D139): whether the browser can, and turning them on and off. The same subscription of the
// browser serves the panel (every booking) and a customer's ticket (that booking).

import { request } from "./http";

/**
 * "install": an iPhone or iPad, where only a page added to the home screen may notify. "blocked": the person
 * said no in the browser, and only the browser's settings can undo it.
 */
export type PushSupport = "ok" | "install" | "blocked" | "none";

export interface PushBody {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

const isApplePhone = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function pushSupport(): PushSupport {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return isApplePhone() ? "install" : "none";
  }
  return Notification.permission === "denied" ? "blocked" : "ok";
}

const WAIT_MS = 8000;

async function registration(): Promise<ServiceWorkerRegistration> {
  // The built app registers its own worker; the development server has none, so the notices' part goes alone.
  if (import.meta.env.DEV) await navigator.serviceWorker.register("/push-sw.js");
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error("La página aún no terminó de instalarse. Recárgala y prueba otra vez.")), WAIT_MS),
    ),
  ]);
}

function toBytes(key: string): Uint8Array<ArrayBuffer> {
  const text = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index);
  return bytes;
}

const sameKey = (current: ArrayBuffer | null, wanted: Uint8Array) => {
  if (!current) return false;
  const bytes = new Uint8Array(current);
  return bytes.length === wanted.length && bytes.every((byte, index) => byte === wanted[index]);
};

/** The browser's subscription, made if there is none or if it was made with an older key of ours. */
async function subscription(): Promise<PushBody> {
  const worker = await registration();
  const key = toBytes((await request<{ public_key: string }>("/public/push-key/")).public_key);
  let current = await worker.pushManager.getSubscription();
  if (current && !sameKey(current.options.applicationServerKey, key)) {
    await current.unsubscribe();
    current = null;
  }
  current ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  const { endpoint, keys } = current.toJSON();
  return { endpoint: endpoint!, keys: { p256dh: keys!.p256dh!, auth: keys!.auth! } };
}

/** Asks for permission and gives what the server needs. Must be called from a tap: browsers ignore it otherwise. */
export async function askForPush(): Promise<PushBody> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Tu navegador no dio permiso. Actívalo en los ajustes del sitio y prueba otra vez.");
  }
  try {
    return await subscription();
  } catch (error) {
    if (error instanceof DOMException) throw new Error("Este navegador no pudo activar los avisos. Prueba con Chrome.");
    throw error;
  }
}

/** The address of this browser, when it has one. */
export async function currentEndpoint(): Promise<string | null> {
  if (pushSupport() !== "ok" || Notification.permission !== "granted") return null;
  const worker = await navigator.serviceWorker.getRegistration();
  return (await worker?.pushManager.getSubscription())?.endpoint ?? null;
}

// --- the panel ---------------------------------------------------------------------------

const PANEL_KEY = "mireserva.avisos.panel";

function remember(on: boolean) {
  try {
    if (on) localStorage.setItem(PANEL_KEY, "si");
    else localStorage.removeItem(PANEL_KEY);
  } catch {
    // Without storage the notices still work; only the renewal by itself is lost.
  }
}

/** Whether notices of the panel were turned on in this browser and can still arrive. */
export function panelPushIsOn(): boolean {
  try {
    return localStorage.getItem(PANEL_KEY) === "si" && pushSupport() === "ok" && Notification.permission === "granted";
  } catch {
    return false;
  }
}

type Save = (body: PushBody) => Promise<unknown>;
type Forget = (endpoint: string) => Promise<unknown>;

export async function turnOnPanelPush(save: Save) {
  await save(await askForPush());
  remember(true);
}

export async function turnOffPanelPush(forget: Forget) {
  const endpoint = await currentEndpoint();
  if (endpoint) await forget(endpoint);
  remember(false);
}

/** Browsers change the address now and then: opening the panel keeps the server's copy right, without asking. */
export async function renewPanelPush(save: Save) {
  if (panelPushIsOn()) await save(await subscription());
}
