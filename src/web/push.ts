import { PUSH_WORKER_URL } from '../config';
import { getScheduleSeed } from '../data';
import { kvGet, kvSet } from '../data/db';
import { newId } from '../data/ids';
import { currentTimezone } from '../lib/time';
import { b64urlDecode } from './b64';

/**
 * Web Push. The Worker only ever receives the push subscription, a random schedule seed and the
 * timezone. Notification text is generic; the pair is picked here on the phone.
 */

export type PushStatus = 'unconfigured' | 'unsupported' | 'needs-install' | 'off' | 'on' | 'denied';

function base(): string {
  return PUSH_WORKER_URL.replace(/\/+$/, '');
}

export function isStandalone(): boolean {
  return (
    (navigator as unknown as { standalone?: boolean }).standalone === true ||
    window.matchMedia?.('(display-mode: standalone)').matches === true
  );
}

function isIOS(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export async function pushStatus(): Promise<PushStatus> {
  if (!base()) return 'unconfigured';
  if (isIOS() && !isStandalone()) return 'needs-install';
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && (await kvGet<boolean>('pushOn')) ? 'on' : 'off';
}

async function token(): Promise<string> {
  let t = await kvGet<string>('pushToken');
  if (!t) {
    t = newId();
    await kvSet('pushToken', t);
  }
  return t;
}

async function post(path: string, body: object): Promise<void> {
  const res = await fetch(base() + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) {
    const msg = ((await res.json().catch(() => ({}))) as { error?: string }).error;
    throw new Error(msg ?? `The notification server answered ${res.status}`);
  }
}

/** Must be called from a tap. */
export async function enablePush(): Promise<void> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications were not allowed');
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = (await (await fetch(base() + '/vapid')).json()) as { publicKey: string };
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // A subscription made with another key can't be reused.
    const existing = sub.options.applicationServerKey;
    const same = existing && new Uint8Array(existing).join() === b64urlDecode(publicKey).join();
    if (!same) {
      await sub.unsubscribe();
      sub = null;
    }
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlDecode(publicKey) as BufferSource });
  const tz = currentTimezone();
  await post('/subscribe', { subscription: sub.toJSON(), seed: await getScheduleSeed(), tz, token: await token() });
  await kvSet('pushOn', true);
  await kvSet('pushTz', tz);
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  await sub?.unsubscribe();
  await kvSet('pushOn', false);
  try {
    await post('/unsubscribe', { token: await token() });
  } catch (err) {
    console.warn(err);
  }
}

export async function sendTestPush(): Promise<void> {
  await post('/test', { token: await token() });
}

/** If the phone moved timezones, tell the Worker so notifications follow local time. */
export async function syncPushTimezone(): Promise<void> {
  if (!base() || !navigator.onLine || !(await kvGet<boolean>('pushOn'))) return;
  const tz = currentTimezone();
  if ((await kvGet<string>('pushTz')) === tz) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await post('/subscribe', { subscription: sub.toJSON(), seed: await getScheduleSeed(), tz, token: await token() });
  await kvSet('pushTz', tz);
}
