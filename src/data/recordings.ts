import { getDB, type RecordingMeta } from './db';
import { createEntry, getEntry } from './entries';

/**
 * Recordings in progress are written to IndexedDB in small chunks. If the app is closed or
 * killed mid-recording, `recoverRecordings()` turns whatever reached disk into a normal entry.
 */

export async function beginRecording(meta: RecordingMeta): Promise<void> {
  await (await getDB()).put('recordings', meta);
}

export async function appendChunk(recId: string, seq: number, blob: Blob): Promise<void> {
  await (await getDB()).put('recordingChunks', { recId, seq, blob });
}

export async function readChunks(recId: string): Promise<Blob[]> {
  const rows = await (await getDB()).getAllFromIndex('recordingChunks', 'byRec', recId);
  return rows.sort((a, b) => a.seq - b.seq).map((r) => r.blob);
}

/** Drop the in-progress copy. Only call after the entry is saved (or there was nothing to save). */
export async function discardRecording(recId: string): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['recordings', 'recordingChunks'], 'readwrite');
  await tx.objectStore('recordings').delete(recId);
  const idx = tx.objectStore('recordingChunks').index('byRec');
  for (let cur = await idx.openCursor(recId); cur; cur = await cur.continue()) await cur.delete();
  await tx.done;
}

/** Rebuild entries from any recordings left behind by an interrupted session. Returns how many were saved. */
export async function recoverRecordings(): Promise<number> {
  const db = await getDB();
  const metas = await db.getAll('recordings');
  let saved = 0;
  for (const meta of metas) {
    try {
      if (await getEntry(meta.id)) {
        // The entry was saved; only the cleanup didn't finish.
        await discardRecording(meta.id);
        continue;
      }
      const chunks = await readChunks(meta.id);
      const blob = new Blob(chunks, { type: meta.mime });
      if (blob.size > 0) {
        const lastChunkMs = chunks.length * 1000;
        await createEntry({
          id: meta.id,
          type: meta.type,
          media: blob,
          mediaMeta: { durationMs: lastChunkMs },
          createdAtMs: meta.startedAtMs,
          createdAt: meta.createdAt,
          timezone: meta.timezone,
          location: meta.location,
          motion: meta.motion,
          recovered: true,
        });
        saved++;
      }
      await discardRecording(meta.id);
    } catch (err) {
      console.error('Could not recover recording', meta.id, err);
    }
  }
  return saved;
}
