/**
 * Optional backup encryption. AES-GCM 256 with a key derived from the passphrase (PBKDF2-SHA256).
 * Files are sealed in 4 MiB chunks so large videos never need to sit in memory twice.
 *
 * Format: "IMGN" | version (1 byte) | chunk size (u32 BE) | base IV (8 bytes) | chunks...
 * Each chunk is AES-GCM ciphertext+tag with IV = base IV | chunk index (u32 BE), and the
 * additional data marks the last chunk, so a cut-off file is detected.
 */

const MAGIC = [0x49, 0x4d, 0x47, 0x4e];
const VERSION = 1;
const HEADER = 4 + 1 + 4 + 8;
const TAG = 16;
export const DEFAULT_CHUNK = 4 * 1024 * 1024;
export const PBKDF2_ITERATIONS = 600_000;
const CHECK_TEXT = 'imagine-key-check';

const subtle = () => globalThis.crypto.subtle;

export interface KeyInfo {
  v: 1;
  salt: string; // base64
  iterations: number;
  /** A sealed known string, to tell a wrong passphrase from a right one. */
  check: string; // base64
}

function toB64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromB64(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

export async function deriveKey(passphrase: string, salt: Uint8Array, iterations = PBKDF2_ITERATIONS): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', new TextEncoder().encode(passphrase) as BufferSource, 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

function ivFor(base: Uint8Array, index: number): Uint8Array {
  const iv = new Uint8Array(12);
  iv.set(base, 0);
  new DataView(iv.buffer).setUint32(8, index);
  return iv;
}

export async function sealBlob(key: CryptoKey, blob: Blob, chunk = DEFAULT_CHUNK): Promise<Blob> {
  const base = globalThis.crypto.getRandomValues(new Uint8Array(8));
  const header = new Uint8Array(HEADER);
  header.set(MAGIC, 0);
  header[4] = VERSION;
  new DataView(header.buffer).setUint32(5, chunk);
  header.set(base, 9);
  const parts: BlobPart[] = [header];
  const count = Math.max(1, Math.ceil(blob.size / chunk));
  for (let i = 0; i < count; i++) {
    const plain = new Uint8Array(await blob.slice(i * chunk, (i + 1) * chunk).arrayBuffer());
    const aad = new Uint8Array([i === count - 1 ? 1 : 0]);
    const ct = await subtle().encrypt({ name: 'AES-GCM', iv: ivFor(base, i) as BufferSource, additionalData: aad }, key, plain);
    parts.push(new Uint8Array(ct));
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

export function isSealed(head: Uint8Array): boolean {
  return head.length >= 5 && MAGIC.every((b, i) => head[i] === b);
}

export async function openBlob(key: CryptoKey, blob: Blob, mime = ''): Promise<Blob> {
  const header = new Uint8Array(await blob.slice(0, HEADER).arrayBuffer());
  if (!isSealed(header) || header[4] !== VERSION) throw new Error('Not an Imagine encrypted file');
  const chunk = new DataView(header.buffer).getUint32(5);
  const base = header.slice(9, 17);
  const sealedChunk = chunk + TAG;
  const bodySize = blob.size - HEADER;
  const count = Math.max(1, Math.ceil(bodySize / sealedChunk));
  const parts: BlobPart[] = [];
  for (let i = 0; i < count; i++) {
    const start = HEADER + i * sealedChunk;
    const ct = new Uint8Array(await blob.slice(start, start + sealedChunk).arrayBuffer());
    const aad = new Uint8Array([i === count - 1 ? 1 : 0]);
    try {
      parts.push(new Uint8Array(await subtle().decrypt({ name: 'AES-GCM', iv: ivFor(base, i) as BufferSource, additionalData: aad }, key, ct)));
    } catch {
      throw new Error('This file could not be decrypted. The passphrase may be wrong, or the file is damaged.');
    }
  }
  return new Blob(parts, { type: mime });
}

export async function makeKeyInfo(passphrase: string, iterations = PBKDF2_ITERATIONS): Promise<{ key: CryptoKey; info: KeyInfo }> {
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const key = await deriveKey(passphrase, salt, iterations);
  const check = new Uint8Array(await (await sealBlob(key, new Blob([CHECK_TEXT]))).arrayBuffer());
  return { key, info: { v: 1, salt: toB64(salt), iterations, check: toB64(check) } };
}

/** The key for this passphrase, or null if the passphrase is wrong. */
export async function unlockKey(passphrase: string, info: KeyInfo): Promise<CryptoKey | null> {
  const key = await deriveKey(passphrase, fromB64(info.salt), info.iterations);
  try {
    const text = await (await openBlob(key, new Blob([fromB64(info.check) as BlobPart]))).text();
    return text === CHECK_TEXT ? key : null;
  } catch {
    return null;
  }
}
