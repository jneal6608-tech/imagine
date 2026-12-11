import type { MediaRef } from '../types';
import { getDB } from './db';
import { newId } from './ids';

/**
 * Media files live in the Origin Private File System when the browser can write there,
 * otherwise in IndexedDB. Each MediaRef remembers which backend holds it.
 */

let opfsDirPromise: Promise<FileSystemDirectoryHandle | null> | null = null;

async function probeOpfs(): Promise<FileSystemDirectoryHandle | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
    if (typeof FileSystemFileHandle === 'undefined' || !('createWritable' in FileSystemFileHandle.prototype)) {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle('media', { create: true });
    // Round-trip a tiny file to be sure writes really work.
    const probe = await dir.getFileHandle('.probe', { create: true });
    const w = await probe.createWritable();
    await w.write(new Blob(['ok']));
    await w.close();
    const text = await (await probe.getFile()).text();
    await dir.removeEntry('.probe');
    return text === 'ok' ? dir : null;
  } catch {
    return null;
  }
}

function opfsDir(): Promise<FileSystemDirectoryHandle | null> {
  if (!opfsDirPromise) opfsDirPromise = probeOpfs();
  return opfsDirPromise;
}

export async function mediaBackend(): Promise<'opfs' | 'idb'> {
  return (await opfsDir()) ? 'opfs' : 'idb';
}

export async function putMedia(
  blob: Blob,
  extra: Partial<Pick<MediaRef, 'durationMs' | 'width' | 'height'>> = {},
): Promise<MediaRef> {
  const id = newId();
  const mime = blob.type || 'application/octet-stream';
  const dir = await opfsDir();
  if (dir) {
    try {
      const fh = await dir.getFileHandle(id, { create: true });
      const w = await fh.createWritable();
      await w.write(blob);
      await w.close();
      return { id, mime, size: blob.size, backend: 'opfs', ...extra };
    } catch (err) {
      console.warn('OPFS write failed, using IndexedDB', err);
      try {
        await dir.removeEntry(id);
      } catch {
        /* nothing to clean */
      }
    }
  }
  await (await getDB()).put('blobs', { id, blob });
  return { id, mime, size: blob.size, backend: 'idb', ...extra };
}

export async function getMediaBlob(ref: MediaRef): Promise<Blob | null> {
  if (ref.backend === 'opfs') {
    const dir = await opfsDir();
    if (!dir) return null;
    try {
      const file = await (await dir.getFileHandle(ref.id)).getFile();
      // Keep the recorded MIME type (OPFS files have none).
      return file.type ? file : new Blob([file], { type: ref.mime });
    } catch {
      return null;
    }
  }
  const row = await (await getDB()).get('blobs', ref.id);
  return row ? row.blob : null;
}

export async function deleteMedia(ref: MediaRef): Promise<void> {
  if (ref.backend === 'opfs') {
    const dir = await opfsDir();
    try {
      await dir?.removeEntry(ref.id);
    } catch {
      /* already gone */
    }
    return;
  }
  await (await getDB()).delete('blobs', ref.id);
}

const urlCache = new Map<string, string>();

/** An object URL for a media file. Cached for the life of the page. */
export async function getMediaUrl(ref: MediaRef): Promise<string | null> {
  const hit = urlCache.get(ref.id);
  if (hit) return hit;
  const blob = await getMediaBlob(ref);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(ref.id, url);
  return url;
}

export function revokeMediaUrl(ref: MediaRef): void {
  const url = urlCache.get(ref.id);
  if (url) {
    URL.revokeObjectURL(url);
    urlCache.delete(ref.id);
  }
}
