import type { Chain, DriveFileRef, DriveRole, Entry, MediaRef } from '../types';
import { kvGet, kvSet } from './db';
import { getEntry, markUploaded, setDriveIds } from './entries';
import { getMediaBlob } from './media';
import { complete, completeIf, dueItems, markFailed } from './queue';
import { CHAINS_BACKUP_KEY, listChains } from './chains';

/** Where backups go (Google Drive in the app; a fake in tests). */
export interface BackupFile {
  name: string;
  mime: string;
  blob: Blob;
  props: Record<string, string>;
  /** Update this file in place instead of making a new one. */
  existingId?: string;
  /** Stable key so an interrupted large upload can resume. */
  resumeKey?: string;
}

export interface BackupTarget {
  put(file: BackupFile): Promise<string>;
}

/** Encrypts before upload, when the user turned encryption on. */
export interface Sealer {
  seal(blob: Blob): Promise<Blob>;
}

/** Thrown by a target when it needs the user to sign in again. Work stops without counting a failure. */
export class NeedsAuthError extends Error {
  constructor(message = 'Google Drive needs you to reconnect') {
    super(message);
  }
}

const EXT: Record<string, string> = {
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'application/json': 'json',
};

export function extFor(mime: string): string {
  return EXT[mime.split(';')[0].trim()] ?? 'bin';
}

/** "2026-12-10 2243 voice 1a2b3c4d" */
export function baseName(e: Pick<Entry, 'createdAt' | 'type' | 'id'>): string {
  return `${e.createdAt.slice(0, 10)} ${e.createdAt.slice(11, 16).replace(':', '')} ${e.type} ${e.id.slice(0, 8)}`;
}

function publicRef(ref: MediaRef | undefined) {
  if (!ref) return undefined;
  const { backend: _b, id: _i, ...rest } = ref;
  return rest;
}

/** The entry as written to the backup: everything the user made, nothing about this phone's storage. */
export function entryDocument(e: Entry, files: Partial<Record<DriveRole, DriveFileRef>>) {
  return {
    format: 'imagine-entry',
    version: 1,
    id: e.id,
    type: e.type,
    createdAt: e.createdAt,
    timezone: e.timezone,
    createdAtMs: e.createdAtMs,
    text: e.text,
    transcript: e.transcript,
    transcriptStatus: e.transcriptStatus,
    location: e.location,
    place: e.place,
    motion: e.motion,
    chainId: e.chainId,
    recovered: e.recovered,
    media: publicRef(e.media),
    thumb: publicRef(e.thumb),
    roomTone: publicRef(e.roomTone),
    files: Object.fromEntries(
      (['media', 'thumb', 'roomTone'] as const).filter((r) => files[r] && e[r]).map((r) => [r, { fileId: files[r]!.fileId, encrypted: !!files[r]!.encrypted }]),
    ),
  };
}

export type EntryDocument = ReturnType<typeof entryDocument>;

async function readMedia(ref: MediaRef): Promise<Blob> {
  const blob = await getMediaBlob(ref);
  if (!blob) throw new Error('The file for this entry is missing on this phone');
  return blob;
}

async function backupEntry(target: BackupTarget, id: string, rev: string | undefined, sealer: Sealer | null): Promise<void> {
  const e = await getEntry(id);
  if (!e) {
    await complete('backupQueue', id);
    return;
  }
  const enc = !!sealer;
  const ids: Partial<Record<DriveRole, DriveFileRef>> = { ...(e.driveIds ?? {}) };
  const base = baseName(e);
  for (const role of ['media', 'thumb', 'roomTone'] as const) {
    const ref = e[role];
    if (!ref) continue;
    const prev = ids[role];
    // An offloaded original is already on Drive; the local file is only the small copy.
    if (role === 'media' && e.offloaded) continue;
    if (prev && prev.localId === ref.id && !!prev.encrypted === enc) continue;
    const blob = await readMedia(ref);
    const fileId = await target.put({
      name: `${base} ${role === 'media' ? e.type : role}.${extFor(ref.mime)}${enc ? '.enc' : ''}`,
      mime: enc ? 'application/octet-stream' : ref.mime,
      blob: enc ? await sealer!.seal(blob) : blob,
      props: { imagine: '1', entryId: e.id, role, encrypted: enc ? '1' : '0' },
      existingId: prev?.fileId,
      resumeKey: `${e.id}:${role}:${ref.id}:${enc ? 1 : 0}`,
    });
    ids[role] = enc ? { fileId, localId: ref.id, encrypted: true } : { fileId, localId: ref.id };
    await setDriveIds(e.id, ids); // progress survives a restart
  }
  // Re-read: metadata (place, transcript...) may have arrived during the uploads.
  const fresh = (await getEntry(id)) ?? e;
  const doc = new Blob([JSON.stringify(entryDocument(fresh, ids), null, 2)], { type: 'application/json' });
  const fileId = await target.put({
    name: `${base}.json${enc ? '.enc' : ''}`,
    mime: enc ? 'application/octet-stream' : 'application/json',
    blob: enc ? await sealer!.seal(doc) : doc,
    props: { imagine: '1', entryId: e.id, role: 'entry', encrypted: enc ? '1' : '0' },
    existingId: ids.entry?.fileId,
  });
  ids.entry = enc ? { fileId, localId: 'json', encrypted: true } : { fileId, localId: 'json' };
  await markUploaded(id, ids, rev);
}

type NoteFiles = Record<string, DriveFileRef>;

export function chainsDocument(chains: Chain[], noteFiles: NoteFiles) {
  return {
    format: 'imagine-chains',
    version: 1,
    chains: chains.map((c) => ({
      ...c,
      notes: c.notes.map((n) => ({
        ...n,
        media: publicRef(n.media),
        file: n.media && noteFiles[n.media.id] ? { fileId: noteFiles[n.media.id].fileId, encrypted: !!noteFiles[n.media.id].encrypted } : undefined,
      })),
    })),
  };
}

export type ChainsDocument = ReturnType<typeof chainsDocument>;

async function backupChains(target: BackupTarget, rev: string | undefined, sealer: Sealer | null): Promise<void> {
  const enc = !!sealer;
  const chains = await listChains();
  const noteFiles = (await kvGet<NoteFiles>('driveNoteFiles')) ?? {};
  for (const c of chains) {
    for (const n of c.notes) {
      if (!n.media || (noteFiles[n.media.id] && !!noteFiles[n.media.id].encrypted === enc)) continue;
      const blob = await readMedia(n.media);
      const fileId = await target.put({
        name: `note ${n.createdAt.slice(0, 10)} ${n.id.slice(0, 8)}.${extFor(n.media.mime)}${enc ? '.enc' : ''}`,
        mime: enc ? 'application/octet-stream' : n.media.mime,
        blob: enc ? await sealer!.seal(blob) : blob,
        props: { imagine: '1', role: 'note', noteId: n.id, encrypted: enc ? '1' : '0' },
        existingId: noteFiles[n.media.id]?.fileId,
      });
      noteFiles[n.media.id] = enc ? { fileId, localId: n.media.id, encrypted: true } : { fileId, localId: n.media.id };
      await kvSet('driveNoteFiles', noteFiles);
    }
  }
  const doc = new Blob([JSON.stringify(chainsDocument(chains, noteFiles), null, 2)], { type: 'application/json' });
  const prev = await kvGet<DriveFileRef>('driveChainsFile');
  const fileId = await target.put({
    name: `chains.json${enc ? '.enc' : ''}`,
    mime: enc ? 'application/octet-stream' : 'application/json',
    blob: enc ? await sealer!.seal(doc) : doc,
    props: { imagine: '1', role: 'chains', encrypted: enc ? '1' : '0' },
    existingId: prev?.fileId,
  });
  await kvSet('driveChainsFile', { fileId, localId: 'json', encrypted: enc || undefined });
  await completeIf('backupQueue', CHAINS_BACKUP_KEY, rev);
}

export interface BackupRun {
  uploaded: number;
  needsAuth: boolean;
}

/**
 * Upload everything waiting, oldest first. Survives restarts: progress per file is saved, and an
 * item leaves the queue only once all its files are on Drive. Failures back off and retry.
 */
export async function processBackupQueue(
  target: BackupTarget,
  opts: { sealer?: Sealer | null; shouldStop?: () => boolean; now?: () => number } = {},
): Promise<BackupRun> {
  const now = opts.now ?? Date.now;
  let uploaded = 0;
  for (const item of await dueItems('backupQueue', now())) {
    if (opts.shouldStop?.()) break;
    try {
      if (item.entryId === CHAINS_BACKUP_KEY) await backupChains(target, item.rev, opts.sealer ?? null);
      else await backupEntry(target, item.entryId, item.rev, opts.sealer ?? null);
      uploaded++;
    } catch (err) {
      if (err instanceof NeedsAuthError) return { uploaded, needsAuth: true };
      console.warn('backup failed', item.entryId, err);
      await markFailed('backupQueue', item.entryId, err, now());
    }
  }
  return { uploaded, needsAuth: false };
}
