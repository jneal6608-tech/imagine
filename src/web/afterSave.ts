import type { Entry } from '../types';
import { location } from './location';
import { processGeocodeQueue } from './places';
import { transcriber } from './transcriber';

/** Housekeeping after any save. Never delays the save itself. */
export function afterSave(entry: Entry | null): void {
  if (!entry) return;
  if (!entry.location) location.attachWhenFixArrives(entry.id);
  void processGeocodeQueue();
  if (entry.transcriptStatus === 'pending') setTimeout(() => void transcriber.run(), 1500);
}
