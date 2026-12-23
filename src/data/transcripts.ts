import type { Entry } from '../types';
import { getEntry, updateEntryMeta } from './entries';
import { getMediaBlob } from './media';
import { complete, dueItems, enqueue, markFailed } from './queue';

export type TranscribeFn = (audio: Blob, entry: Entry) => Promise<string>;

/**
 * Work through the transcription queue. An item only leaves the queue once its transcript
 * is saved. Failures are retried later with backoff. Returns how many were transcribed.
 */
export async function processTranscriptionQueue(
  transcribe: TranscribeFn,
  opts: { shouldStop?: () => boolean; now?: () => number } = {},
): Promise<number> {
  let done = 0;
  for (const item of await dueItems('transcriptionQueue', opts.now?.())) {
    if (opts.shouldStop?.()) break;
    const entry = await getEntry(item.entryId);
    if (!entry || !entry.media) {
      // Nothing to transcribe (the entry is gone); nothing would ever succeed.
      await complete('transcriptionQueue', item.entryId);
      continue;
    }
    try {
      const blob = await getMediaBlob(entry.media);
      if (!blob) throw new Error('audio file not found on this device');
      const text = await transcribe(blob, entry);
      await updateEntryMeta(entry.id, { transcript: text, transcriptStatus: 'done' });
      await complete('transcriptionQueue', entry.id);
      done++;
    } catch (err) {
      await markFailed('transcriptionQueue', entry.id, err, opts.now?.());
    }
  }
  return done;
}

/** Manual "re-transcribe": queue the entry again. The old transcript stays until the new one is saved. */
export async function requestRetranscribe(id: string): Promise<void> {
  const entry = await getEntry(id);
  if (!entry?.media) return;
  await updateEntryMeta(id, { transcriptStatus: 'pending' }, { backup: false });
  await enqueue('transcriptionQueue', id);
}
