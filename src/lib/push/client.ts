/**
 * Notifications on this device, from the browser's side.
 *
 * `pushState` says where the device stands; `turnPushOn` must be called from
 * a tap (browsers show the permission question only then) and ends with the
 * server knowing this device; `turnPushOff` undoes both halves.
 */

import { API_ROUTES } from '@/config/api-routes';
import { PUSH_WORKER } from '@/config/push';

export type PushState =
  /** This browser cannot do it at all. */
  | 'unsupported'
  /** An iPhone or iPad that can only do it from the home screen. */
  | 'needs-install'
  /** The person said no to the browser's question; only they can undo it. */
  | 'blocked'
  | 'off'
  | 'on';

const supported = () =>
  typeof window !== 'undefined' &&
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

function onAppleTouch(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

function standalone(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

async function current(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration(PUSH_WORKER.scope);
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function pushState(): Promise<PushState> {
  if (typeof window === 'undefined') {
    return 'unsupported';
  }
  if (!supported()) {
    return onAppleTouch() && !standalone() ? 'needs-install' : 'unsupported';
  }
  if (Notification.permission === 'denied') {
    return 'blocked';
  }
  if (Notification.permission !== 'granted') {
    return 'off';
  }
  return (await current().catch(() => null)) ? 'on' : 'off';
}

/** The key as the browser wants it: url-safe base64 → bytes. */
export function keyBytes(key: string): Uint8Array<ArrayBuffer> {
  const padded = `${key}${'='.repeat((4 - (key.length % 4)) % 4)}`
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) {
    bytes[i] = raw.charCodeAt(i);
  }
  return bytes;
}

async function tellServer(method: 'POST' | 'DELETE', body: unknown): Promise<void> {
  const response = await fetch(API_ROUTES.PUSH.SUBSCRIPTION, {
    method,
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`The server did not take it (${response.status})`);
  }
}

/**
 * The person said yes and the browser still gave no address to send to: its
 * push service is switched off. Brave ships that way, and so does a Chromium
 * built without Google's services.
 */
export class PushServiceOff extends Error {
  /** Brave has a switch for it, so the person can be told where it is. */
  readonly brave: boolean;
  constructor(cause: unknown) {
    super('The browser has no push service', { cause });
    this.name = 'PushServiceOff';
    this.brave = 'brave' in navigator;
  }
}

export async function turnPushOn(): Promise<PushState> {
  if (!supported()) {
    return pushState();
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return permission === 'denied' ? 'blocked' : 'off';
  }
  const registration = await navigator.serviceWorker.register(PUSH_WORKER.path, {
    scope: PUSH_WORKER.scope,
  });
  await navigator.serviceWorker.ready;
  const response = await fetch(API_ROUTES.PUSH.SUBSCRIPTION, { credentials: 'same-origin' });
  const payload = (await response.json().catch(() => null)) as {
    data?: { publicKey?: string };
  } | null;
  const key = payload?.data?.publicKey;
  if (!response.ok || !key) {
    throw new Error('This site could not give its key');
  }
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager
      .subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) })
      .catch((error: unknown) => {
        throw new PushServiceOff(error);
      }));
  const json = subscription.toJSON();
  await tellServer('POST', { endpoint: json.endpoint, keys: json.keys });
  return 'on';
}

export async function turnPushOff(): Promise<PushState> {
  const subscription = await current().catch(() => null);
  if (subscription) {
    await tellServer('DELETE', { endpoint: subscription.endpoint }).catch(() => undefined);
    await subscription.unsubscribe();
  }
  return pushState();
}
