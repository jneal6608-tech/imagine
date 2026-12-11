import { needsTranscript, type Entry, type EntryType, type GeoPoint, type MediaRef, type Motion } from '../types';
import { currentTimezone, localIso } from '../lib/time';
import { getDB } from './db';
import { emitDataChange } from './events';
import { newId } from './ids';
import { deleteMedia, putMedia } from './media';
import { newQueueItem } from './queue';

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

const META_KEYS = ['location', 'place', 'motion', 'transcript', 'transcriptStatus', 'chainId', 'backupStatus', 'roomTone', 'thumb'] as const;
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
    await bq.put(existing ? { ...existing, nextAttemptAt: Date.now() } : newQueueItem(id));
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
