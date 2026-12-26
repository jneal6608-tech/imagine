import { isThread, type Chain, type ChainNote } from '../types';
import { localIso } from '../lib/time';
import { getDB } from './db';
import { emitDataChange } from './events';
import { newId } from './ids';
import { putMedia } from './media';
import { newQueueItem } from './queue';

/** The backup queue key for "chains, threads and names changed". */
export const CHAINS_BACKUP_KEY = '__chains__';

export interface NoteInput {
  text?: string;
  audio?: Blob;
  audioMs?: number;
}

async function makeNote(input: NoteInput | undefined, entryIds: string[]): Promise<ChainNote | null> {
  if (!input) return null;
  const hasText = !!input.text && input.text.trim().length > 0;
  if (!hasText && !input.audio) return null;
  const now = Date.now();
  const note: ChainNote = { id: newId(), createdAt: localIso(now), createdAtMs: now, entryIds };
  if (hasText) note.text = input.text; // exactly as typed
  if (input.audio) note.media = await putMedia(input.audio, { durationMs: input.audioMs });
  return note;
}

async function save(chain: Chain, touchedEntryIds: string[]): Promise<Chain> {
  const db = await getDB();
  const tx = db.transaction(['chains', 'entries', 'backupQueue'], 'readwrite');
  await tx.objectStore('chains').put(chain);
  const entries = tx.objectStore('entries');
  const bq = tx.objectStore('backupQueue');
  for (const id of touchedEntryIds) {
    const e = await entries.get(id);
    // An entry keeps the first chain it joined as its chainId; the chain's list is the full record.
    if (e && !e.chainId) {
      await entries.put({ ...e, chainId: chain.id, backupStatus: 'pending' });
      await bq.put(newQueueItem(id));
    }
  }
  await bq.put(newQueueItem(CHAINS_BACKUP_KEY));
  await tx.done;
  emitDataChange();
  return chain;
}

export async function createChain(entryIds: string[], opts: { name?: string; note?: NoteInput } = {}): Promise<Chain> {
  const now = Date.now();
  const ids = Array.from(new Set(entryIds));
  const chain: Chain = {
    id: newId(),
    entryIds: ids,
    notes: [],
    createdAt: localIso(now),
    createdAtMs: now,
    updatedAtMs: now,
  };
  if (opts.name !== undefined && opts.name.trim().length > 0) chain.name = opts.name;
  const note = await makeNote(opts.note, ids);
  if (note) chain.notes.push(note);
  return save(chain, ids);
}

/** Grow a chain or thread. Entries already in it are not added twice. */
export async function addToChain(chainId: string, entryIds: string[], note?: NoteInput): Promise<Chain> {
  const chain = await getChain(chainId);
  if (!chain) throw new Error('chain not found');
  const fresh = entryIds.filter((id) => !chain.entryIds.includes(id));
  const next: Chain = { ...chain, entryIds: [...chain.entryIds, ...fresh], notes: [...chain.notes], updatedAtMs: Date.now() };
  const n = await makeNote(note, entryIds);
  if (n) next.notes.push(n);
  return save(next, fresh);
}

/** Names are always the user's own words, stored exactly. An empty name clears it. */
export async function nameChain(chainId: string, name: string): Promise<Chain> {
  const chain = await getChain(chainId);
  if (!chain) throw new Error('chain not found');
  const next: Chain = { ...chain, updatedAtMs: Date.now() };
  if (name.trim().length > 0) next.name = name;
  else delete next.name;
  return save(next, []);
}

export async function getChain(id: string): Promise<Chain | undefined> {
  return (await getDB()).get('chains', id);
}

/** Most recently changed first. */
export async function listChains(): Promise<Chain[]> {
  const all = await (await getDB()).getAll('chains');
  return all.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
}

export function needsName(c: Chain): boolean {
  return isThread(c) && !c.name;
}

/** Used by restore: write chains exactly as backed up. */
export async function putChainsRaw(chains: Chain[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction('chains', 'readwrite');
  for (const c of chains) await tx.store.put(c);
  await tx.done;
  emitDataChange();
}
