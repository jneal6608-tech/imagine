import type { Chain, ChainNote, DriveFileRef, DriveRole, Entry, MediaRef } from '../types';
import { getDB } from './db';
import { emitDataChange } from './events';
import { insertRestoredEntry } from './entries';
import { putMedia } from './media';
import type { ChainsDocument, EntryDocument } from './backup';

export interface RestoreSource {
  /** Every entry document in the backup. */
  listEntries(): Promise<{ fileId: string; entryId: string; encrypted: boolean }[]>;
  findChains(): Promise<{ fileId: string; encrypted: boolean } | null>;
  download(fileId: string): Promise<Blob>;
}

export interface RestoreOptions {
  /** Decrypt a file (only called for encrypted ones). */
  open?: (blob: Blob, mime: string) => Promise<Blob>;
  onProgress?: (done: number, total: number) => void;
  shouldStop?: () => boolean;
}

async function fetchFile(src: RestoreSource, fileId: string, encrypted: boolean, mime: string, o: RestoreOptions): Promise<Blob> {
  const blob = await src.download(fileId);
  if (!encrypted) return blob.type === mime ? blob : new Blob([blob], { type: mime });
  if (!o.open) throw new Error('This backup is encrypted. Enter your passphrase first.');
  return o.open(blob, mime);
}

/** Bring back everything in the backup that isn't on this phone. Existing entries are left as they are. */
export async function restoreFromBackup(src: RestoreSource, o: RestoreOptions = {}): Promise<{ restored: number; skipped: number }> {
  const files = await src.listEntries();
  const db = await getDB();
  const have = new Set(await db.getAllKeys('entries'));
  const todo = files.filter((f) => !have.has(f.entryId));
  let restored = 0;
  o.onProgress?.(0, todo.length);
  for (const f of todo) {
    if (o.shouldStop?.()) break;
    const doc = JSON.parse(await (await fetchFile(src, f.fileId, f.encrypted, 'application/json', o)).text()) as EntryDocument;
    const driveIds: Partial<Record<DriveRole, DriveFileRef>> = { entry: { fileId: f.fileId, localId: 'json', encrypted: f.encrypted || undefined } };
    const entry: Entry = {
      id: doc.id,
      type: doc.type,
      createdAt: doc.createdAt,
      timezone: doc.timezone,
      createdAtMs: doc.createdAtMs,
      backupStatus: 'uploaded',
    };
    for (const k of ['text', 'transcript', 'transcriptStatus', 'location', 'place', 'motion', 'chainId', 'recovered'] as const) {
      if (doc[k] !== undefined && doc[k] !== null) (entry as unknown as Record<string, unknown>)[k] = doc[k];
    }
    for (const role of ['media', 'thumb', 'roomTone'] as const) {
      const meta = doc[role];
      const file = doc.files?.[role];
      if (!meta || !file) continue;
      const blob = await fetchFile(src, file.fileId, file.encrypted, meta.mime, o);
      const ref: MediaRef = await putMedia(blob, { durationMs: meta.durationMs, width: meta.width, height: meta.height });
      entry[role] = ref;
      driveIds[role] = { fileId: file.fileId, localId: ref.id, encrypted: file.encrypted || undefined };
    }
    entry.driveIds = driveIds;
    if (await insertRestoredEntry(entry)) restored++;
    o.onProgress?.(restored, todo.length);
  }

  const chainsFile = await src.findChains();
  if (chainsFile) {
    const doc = JSON.parse(await (await fetchFile(src, chainsFile.fileId, chainsFile.encrypted, 'application/json', o)).text()) as ChainsDocument;
    for (const c of doc.chains) {
      const existing = await db.get('chains', c.id);
      const notes: ChainNote[] = [];
      for (const n of c.notes) {
        if (existing?.notes.some((x) => x.id === n.id)) continue;
        const note: ChainNote = { id: n.id, createdAt: n.createdAt, createdAtMs: n.createdAtMs, entryIds: n.entryIds };
        if (n.text !== undefined) note.text = n.text;
        if (n.media && n.file) note.media = await putMedia(await fetchFile(src, n.file.fileId, n.file.encrypted, n.media.mime, o), { durationMs: n.media.durationMs });
        notes.push(note);
      }
      const merged: Chain = existing
        ? { ...existing, entryIds: Array.from(new Set([...existing.entryIds, ...c.entryIds])), notes: [...existing.notes, ...notes], name: existing.name ?? c.name }
        : { id: c.id, entryIds: c.entryIds, name: c.name, notes, createdAt: c.createdAt, createdAtMs: c.createdAtMs, updatedAtMs: c.updatedAtMs };
      if (merged.name === undefined) delete merged.name;
      await db.put('chains', merged);
    }
    emitDataChange();
  }
  return { restored, skipped: files.length - todo.length };
}
