import { kvGet, kvSet } from '../data/db';
import { requeueAllForBackup, type Sealer } from '../data';
import { makeKeyInfo, openBlob, sealBlob, unlockKey, type KeyInfo } from '../lib/seal';
import { readKeyInfo, writeKeyInfo } from './drive';

/**
 * Optional encryption for the Drive backup. The passphrase is never stored; only the derived key
 * (as a non-extractable WebCrypto key) stays on this phone, and a salt + check value go to Drive.
 */

export async function encryptionOn(): Promise<boolean> {
  return !!(await kvGet<CryptoKey>('sealKey'));
}

export async function getSealer(): Promise<Sealer | null> {
  const key = await kvGet<CryptoKey>('sealKey');
  return key ? { seal: (b) => sealBlob(key, b) } : null;
}

export async function getOpener(): Promise<((b: Blob, mime: string) => Promise<Blob>) | null> {
  const key = await kvGet<CryptoKey>('sealKey');
  return key ? (b, mime) => openBlob(key, b, mime) : null;
}

/** Turn on encryption with a new passphrase, and re-upload everything encrypted. */
export async function turnOnEncryption(passphrase: string): Promise<void> {
  const existing = await readKeyInfo();
  if (existing) {
    // This Drive already has a passphrase (maybe from another phone): it must match.
    const key = await unlockKey(passphrase, existing);
    if (!key) throw new Error('That is not the passphrase this backup was encrypted with');
    await kvSet('sealKey', key);
  } else {
    const { key, info } = await makeKeyInfo(passphrase);
    await writeKeyInfo(info);
    await kvSet('sealKey', key);
  }
  await requeueAllForBackup();
}

/** For restoring onto a new phone. Returns false if the passphrase is wrong. */
export async function unlockWithPassphrase(passphrase: string, info?: KeyInfo | null): Promise<boolean> {
  const ki = info ?? (await readKeyInfo());
  if (!ki) return true;
  const key = await unlockKey(passphrase, ki);
  if (!key) return false;
  await kvSet('sealKey', key);
  return true;
}
