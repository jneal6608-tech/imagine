import { GOOGLE_CLIENT_ID } from '../config';
import { kvGet, kvSet } from '../data/db';
import { newId } from '../data/ids';

/**
 * Google sign-in with the OAuth redirect flow (no popups, no Google script), so it works inside the
 * Home Screen app. Only the drive.file scope: Imagine can see only the files it made.
 * Google gives browser apps a token that lasts about an hour, with no silent refresh, so once it
 * expires, backup waits until you tap "Reconnect".
 */

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const STATE_KEY = 'imagine.oauthState';

interface StoredToken {
  token: string;
  expiresAt: number;
}

export function driveConfigured(): boolean {
  return GOOGLE_CLIENT_ID.length > 0;
}

/** The app's own address, which must be listed as a redirect URI in the Google client. */
export function redirectUri(): string {
  return String(document.baseURI).replace(/[^/]*$/, '').replace(/[?#].*$/, '');
}

export async function startGoogleSignIn(): Promise<void> {
  const state = newId();
  localStorage.setItem(STATE_KEY, state);
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(),
    response_type: 'token',
    scope: DRIVE_SCOPE,
    include_granted_scopes: 'true',
    state,
  });
  const hint = await kvGet<string>('driveLoginHint');
  if (hint) params.set('login_hint', hint);
  window.location.assign(`${AUTH_URL}?${params}`);
}

/** Call once at launch. Picks up the token if we just came back from Google. */
export async function consumeAuthRedirect(): Promise<'connected' | 'error' | null> {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash.includes('access_token=') && !hash.includes('error=')) return null;
  const p = new URLSearchParams(hash);
  history.replaceState(null, '', window.location.pathname + window.location.search);
  const expected = localStorage.getItem(STATE_KEY);
  localStorage.removeItem(STATE_KEY);
  if (!expected || p.get('state') !== expected) return 'error';
  const token = p.get('access_token');
  if (!token || !(p.get('scope') ?? DRIVE_SCOPE).includes(DRIVE_SCOPE)) return 'error';
  const expiresIn = Number(p.get('expires_in') ?? 3600);
  await kvSet('driveToken', { token, expiresAt: Date.now() + expiresIn * 1000 });
  await kvSet('driveConnected', true);
  return 'connected';
}

export async function getDriveToken(): Promise<string | null> {
  const t = await kvGet<StoredToken>('driveToken');
  return t && t.expiresAt - 60_000 > Date.now() ? t.token : null;
}

export async function dropDriveToken(): Promise<void> {
  await kvSet('driveToken', null);
}

export async function isDriveConnected(): Promise<boolean> {
  return driveConfigured() && (await kvGet<boolean>('driveConnected')) === true;
}

export async function disconnectDrive(): Promise<void> {
  const t = await kvGet<StoredToken>('driveToken');
  await kvSet('driveConnected', false);
  await kvSet('driveToken', null);
  if (t?.token && navigator.onLine) {
    // Tell Google to forget this token too. Files already backed up stay in your Drive.
    fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t.token)}`, { method: 'POST' }).catch(() => undefined);
  }
}
