import { needsTranscript, type DriveFileRef, type DriveRole, type Entry, type EntryType, type GeoPoint, type MediaRef, type Motion } from '../types';
import { currentTimezone, localIso } from '../lib/time';
import { getDB } from './db';
import { emitDataChange } from './events';
import { newId } from './ids';
import { deleteMedia, putMedia } from './media';
import { newQueueItem, requeued } from './queue';

export interface NewEntryInput {
  id?: string;
  type: EntryType;
  text?: string;
  media?: Blob;
  mediaMeta?: Partial<Pick<MediaRef, 'durationMs' | 'width' | 'height'>>;
  thumb?: Blob;
  thumbMeta?: Partial<Pick<MediaRef, 'width' | 'height'>>;
  roomTone?: Blob;
  roomToneMs?: number;
  createdAtMs?: number;
  createdAt?: string;
  timezone?: string;
  location?: GeoPoint;
  motion?: Motion;
  recovered?: boolean;
}

/**
 * Save a new entry. Media is written first, then the record and its queue items in one
 * transaction, so a crash can never leave a record pointing at missing media.
 */
export async function createEntry(input: NewEntryInput): Promise<Entry> {
  const createdAtMs = input.createdAtMs ?? Date.now();
  const entry: Entry = {
    id: input.id ?? newId(),
    type: input.type,
    createdAt: input.createdAt ?? localIso(createdAtMs),
    timezone: input.timezone ?? currentTimezone(),
    createdAtMs,
    backupStatus: 'pending',
  };
  if (input.text !== undefined) entry.text = input.text;
  if (input.location) entry.location = input.location;
  if (input.motion) entry.motion = input.motion;
  if (input.recovered) entry.recovered = true;

  if (input.media) entry.media = await putMedia(input.media, input.mediaMeta);
  if (input.thumb) entry.thumb = await putMedia(input.thumb, input.thumbMeta);
  if (input.roomTone) entry.roomTone = await putMedia(input.roomTone, { durationMs: input.roomToneMs ?? 5000 });
  if (needsTranscript(entry)) entry.transcriptStatus = 'pending';

  const db = await getDB();
  const tx = db.transaction(['entries', 'transcriptionQueue', 'backupQueue', 'geocodeQueue'], 'readwrite');
  const now = Date.now();
  await tx.objectStore('entries').put(entry);
  await tx.objectStore('backupQueue').put(newQueueItem(entry.id, now));
  if (entry.transcriptStatus === 'pending') await tx.objectStore('transcriptionQueue').put(newQueueItem(entry.id, now));
  if (entry.location) await tx.objectStore('geocodeQueue').put(newQueueItem(entry.id, now));
  await tx.done;
  emitDataChange();
  return entry;
}

export async function getEntry(id: string): Promise<Entry | undefined> {
  return (await getDB()).get('entries', id);
}

/** Every entry, newest first. */
export async function listEntries(): Promise<Entry[]> {
  const all = await (await getDB()).getAllFromIndex('entries', 'byCreated');
  return all.reverse();
}

export async function countEntries(): Promise<number> {
  return (await getDB()).count('entries');
}

const META_KEYS = ['location', 'place', 'motion', 'transcript', 'transcriptStatus', 'chainId', 'backupStatus', 'roomTone', 'thumb', 'driveIds'] as const;
type MetaKey = (typeof META_KEYS)[number];
type MetaPatch = Partial<Pick<Entry, MetaKey>>;

/**
 * Update metadata around an entry. The captured words and media (`text`, `media`) can't be
 * changed through here. Any change marks the entry for backup again.
 */
export async function updateEntryMeta(id: string, patch: MetaPatch, opts: { backup?: boolean } = {}): Promise<Entry | undefined> {
  const db = await getDB();
  const tx = db.transaction(['entries', 'backupQueue'], 'readwrite');
  const entry = await tx.objectStore('entries').get(id);
  if (!entry) {
    await tx.done;
    return undefined;
  }
  // Only metadata keys are applied; anything else in the patch (text, media, type, createdAt) is ignored.
  const next = { ...entry } as Record<string, unknown>;
  for (const k of META_KEYS) {
    if (!(k in patch)) continue;
    if (patch[k] === undefined) delete next[k];
    else next[k] = patch[k];
  }
  const backup = opts.backup ?? true;
  if (backup) {
    next.backupStatus = 'pending';
    const bq = tx.objectStore('backupQueue');
    const existing = await bq.get(id);
    await bq.put(existing ? requeued(existing) : newQueueItem(id));
  }
  await tx.objectStore('entries').put(next as unknown as Entry);
  await tx.done;
  emitDataChange();
  return next as unknown as Entry;
}

/** A GPS fix arrived after the entry was saved: attach it and queue a place lookup. */
export async function attachLateLocation(id: string, location: GeoPoint, motion?: Motion): Promise<void> {
  const entry = await getEntry(id);
  if (!entry || entry.location) return;
  await updateEntryMeta(id, motion && !entry.motion ? { location, motion } : { location });
  const db = await getDB();
  await db.put('geocodeQueue', newQueueItem(id));
}

export async function removeRoomTone(id: string): Promise<void> {
  const entry = await getEntry(id);
  if (!entry?.roomTone) return;
  const ref = entry.roomTone;
  await updateEntryMeta(id, { roomTone: undefined });
  await deleteMedia(ref);
}

/** Remember which Drive files hold an entry's parts (progress survives restarts). */
export async function setDriveIds(id: string, driveIds: Partial<Record<DriveRole, DriveFileRef>>): Promise<void> {
  await updateEntryMeta(id, { driveIds }, { backup: false });
}

/**
 * The upload of `id` finished. Marks it backed up and clears its queue item, unless it was
 * changed (re-queued) while uploading, in which case it stays queued and goes again.
 */
export async function markUploaded(id: string, driveIds: Partial<Record<DriveRole, DriveFileRef>>, rev: string | undefined): Promise<boolean> {
  const db = await getDB();
  const tx = db.transaction(['entries', 'backupQueue'], 'readwrite');
  const entry = await tx.objectStore('entries').get(id);
  const item = await tx.objectStore('backupQueue').get(id);
  const fresh = !!item && item.rev === rev;
  if (entry) {
    const next: Entry = { ...entry, driveIds };
    if (fresh) next.backupStatus = 'uploaded';
    await tx.objectStore('entries').put(next);
  }
  if (fresh) await tx.objectStore('backupQueue').delete(id);
  await tx.done;
  emitDataChange();
  return fresh;
}

/**
 * Swap an uploaded video's local file for a small copy. Re-checks, inside the transaction, that
 * the original really is on Drive; if not, nothing changes and false is returned.
 */
export async function setOffloaded(id: string, small: MediaRef): Promise<boolean> {
  const db = await getDB();
  const tx = db.transaction('entries', 'readwrite');
  const e = await tx.store.get(id);
  const ok = !!e && !!e.media && !e.offloaded && e.backupStatus === 'uploaded' && e.driveIds?.media?.localId === e.media.id;
  if (ok) await tx.store.put({ ...e!, offloaded: true, mediaSmall: small });
  await tx.done;
  if (ok) emitDataChange();
  return ok;
}

/** Put an entry restored from a backup. Never overwrites one already on this phone. */
export async function insertRestoredEntry(entry: Entry): Promise<boolean> {
  const db = await getDB();
  const tx = db.transaction(['entries', 'transcriptionQueue'], 'readwrite');
  if (await tx.objectStore('entries').get(entry.id)) {
    await tx.done;
    return false;
  }
  await tx.objectStore('entries').put(entry);
  if (entry.transcriptStatus === 'pending') await tx.objectStore('transcriptionQueue').put(newQueueItem(entry.id));
  await tx.done;
  emitDataChange();
  return true;
}

/** Queue everything for backup again (e.g. after turning on encryption). Media is re-uploaded too. */
export async function requeueAllForBackup(): Promise<number> {
  const db = await getDB();
  const tx = db.transaction(['entries', 'backupQueue', 'chains'], 'readwrite');
  const all = await tx.objectStore('entries').getAll();
  for (const e of all) {
    const driveIds = Object.fromEntries(Object.entries(e.driveIds ?? {}).map(([k, v]) => [k, { ...v!, localId: '' }]));
    // An offloaded original only exists on Drive; it can't be re-uploaded from here.
    if (e.offloaded && e.driveIds?.media) driveIds.media = e.driveIds.media;
    await tx.objectStore('entries').put({ ...e, driveIds, backupStatus: 'pending' });
    await tx.objectStore('backupQueue').put(newQueueItem(e.id));
  }
  await tx.objectStore('backupQueue').put(newQueueItem('__chains__'));
  await tx.done;
  emitDataChange();
  return all.length;
}
