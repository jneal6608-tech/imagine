import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Chain, Entry, EntryType, GeoPoint, Motion } from '../types';

export interface RecordingMeta {
  /** Also the id of the entry this recording will become. */
  id: string;
  type: EntryType;
  mime: string;
  startedAtMs: number;
  createdAt: string;
  timezone: string;
  location?: GeoPoint;
  motion?: Motion;
}

export interface QueueItem {
  entryId: string;
  enqueuedAt: number;
  attempts: number;
  nextAttemptAt: number;
  lastError?: string;
  /** Changes every time the item is (re)queued, so a finished job can tell if it went stale meanwhile. */
  rev?: string;
}

interface ImagineDB extends DBSchema {
  entries: {
    key: string;
    value: Entry;
    indexes: { byCreated: number; byType: EntryType };
  };
  /** IndexedDB fallback for media when OPFS can't be written. */
  blobs: {
    key: string;
    value: { id: string; blob: Blob };
  };
  /** Recordings in progress. Chunks are written every second so nothing is lost. */
  recordings: {
    key: string;
    value: RecordingMeta;
  };
  recordingChunks: {
    key: [string, number];
    value: { recId: string; seq: number; blob: Blob };
    indexes: { byRec: string };
  };
  geocodeQueue: { key: string; value: QueueItem };
  transcriptionQueue: { key: string; value: QueueItem };
  backupQueue: { key: string; value: QueueItem };
  kv: { key: string; value: unknown };
  chains: { key: string; value: Chain };
}

export type DB = IDBPDatabase<ImagineDB>;

const DB_NAME = 'imagine';
const DB_VERSION = 2;

let dbPromise: Promise<DB> | null = null;

export function getDB(): Promise<DB> {
  if (!dbPromise) {
    dbPromise = openDB<ImagineDB>(DB_NAME, DB_VERSION, {
      upgrade(db, oldVersion) {
        if (oldVersion < 1) createV1(db);
        if (oldVersion < 2) db.createObjectStore('chains', { keyPath: 'id' });
      },
      blocking() {
        // A newer version of the app opened the database in another tab; let it upgrade.
        dbPromise?.then((d) => d.close());
        dbPromise = null;
      },
    });
  }
  return dbPromise;
}

function createV1(db: IDBPDatabase<ImagineDB>) {
  const entries = db.createObjectStore('entries', { keyPath: 'id' });
  entries.createIndex('byCreated', 'createdAtMs');
  entries.createIndex('byType', 'type');
  db.createObjectStore('blobs', { keyPath: 'id' });
  db.createObjectStore('recordings', { keyPath: 'id' });
  const chunks = db.createObjectStore('recordingChunks', { keyPath: ['recId', 'seq'] });
  chunks.createIndex('byRec', 'recId');
  db.createObjectStore('geocodeQueue', { keyPath: 'entryId' });
  db.createObjectStore('transcriptionQueue', { keyPath: 'entryId' });
  db.createObjectStore('backupQueue', { keyPath: 'entryId' });
  db.createObjectStore('kv');
}

/** For tests: forget the open connection so the next call reopens it (simulates an app restart). */
export async function closeDBForTests(): Promise<void> {
  if (dbPromise) {
    const d = await dbPromise;
    d.close();
  }
  dbPromise = null;
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await (await getDB()).get('kv', key)) as T | undefined;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  await (await getDB()).put('kv', value, key);
}
