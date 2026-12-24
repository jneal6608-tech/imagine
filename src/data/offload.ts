import type { Entry } from '../types';
import { listEntries, setOffloaded } from './entries';
import { deleteMedia, getMediaBlob, putMedia } from './media';

/** Start freeing space when the phone's storage for Imagine passes 70%; stop below 60%. */
export const OFFLOAD_START = 0.7;
export const OFFLOAD_TARGET = 0.6;

/** Videos whose original is safely on Drive, oldest first. Anything not yet uploaded is never chosen. */
export function offloadCandidates(entries: Entry[]): Entry[] {
  return entries
    .filter(
      (e) =>
        e.type === 'video' &&
        !!e.media &&
        !e.offloaded &&
        e.transcriptStatus !== 'pending' && // the transcript is made from the original
        e.backupStatus === 'uploaded' &&
        e.driveIds?.media?.localId === e.media.id,
    )
    .sort((a, b) => a.createdAtMs - b.createdAtMs);
}

export interface OffloadDeps {
  estimate: () => Promise<{ usage?: number; quota?: number }>;
  /** Make a small playable copy (360p). Return null to skip this one. */
  shrink: (original: Blob) => Promise<Blob | null>;
  shouldStop?: () => boolean;
}

function ratio(e: { usage?: number; quota?: number }): number {
  return e.quota ? (e.usage ?? 0) / e.quota : 0;
}

export async function runOffload(deps: OffloadDeps): Promise<number> {
  if (ratio(await deps.estimate()) < OFFLOAD_START) return 0;
  let done = 0;
  for (const e of offloadCandidates(await listEntries())) {
    if (deps.shouldStop?.()) break;
    const original = e.media!;
    const blob = await getMediaBlob(original);
    if (!blob) continue;
    const small = await deps.shrink(blob);
    if (!small || small.size >= original.size) continue;
    const ref = await putMedia(small, { durationMs: original.durationMs });
    if (await setOffloaded(e.id, ref)) {
      await deleteMedia(original);
      done++;
    } else {
      await deleteMedia(ref);
    }
    if (ratio(await deps.estimate()) < OFFLOAD_TARGET) break;
  }
  return done;
}
