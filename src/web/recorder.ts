import { appendChunk, beginRecording, createEntry, discardRecording, readChunks } from '../data';
import type { Entry, EntryType, GeoPoint, Motion } from '../types';
import { currentTimezone, localIso } from '../lib/time';
import { newId } from '../data/ids';

const AUDIO_TYPES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
const VIDEO_TYPES = [
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

function pickMime(kind: 'audio' | 'video'): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const list = kind === 'audio' ? AUDIO_TYPES : VIDEO_TYPES;
  return list.find((t) => MediaRecorder.isTypeSupported?.(t));
}

export interface RecordContext {
  type: EntryType;
  location?: GeoPoint;
  motion?: Motion;
}

export interface RecordingSession {
  id: string;
  startedAtMs: number;
  /** Stop and save as an entry. Resolves with the entry, or null if nothing was recorded. */
  finish(extra?: { thumb?: Blob; thumbMeta?: { width?: number; height?: number } }): Promise<Entry | null>;
  /** Stop and throw the recording away (only for accidental taps shorter than a blink). */
  cancel(): Promise<void>;
  elapsedMs(): number;
}

/** Active sessions and what to do when the screen locks or the app is switched. */
const active = new Map<RecordingSession, () => void>();
let interruptBound = false;

function bindInterrupts() {
  if (interruptBound || typeof document === 'undefined') return;
  interruptBound = true;
  const stopAll = () => {
    // Save whatever was recorded so far.
    for (const [, onInterrupt] of Array.from(active)) onInterrupt();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') stopAll();
  });
  window.addEventListener('pagehide', stopAll);
}

export async function startRecording(
  stream: MediaStream,
  kind: 'audio' | 'video',
  ctx: RecordContext,
  /** Called on screen lock / app switch. Defaults to finishing (saving) the recording. */
  onInterrupt?: (s: RecordingSession) => void,
): Promise<RecordingSession> {
  bindInterrupts();
  const mimeType = pickMime(kind);
  const recorder = new MediaRecorder(
    stream,
    kind === 'video'
      ? { mimeType, videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 128_000 }
      : { mimeType, audioBitsPerSecond: 128_000 },
  );
  const id = newId();
  const startedAtMs = Date.now();
  const mime = (recorder.mimeType || mimeType || (kind === 'audio' ? 'audio/mp4' : 'video/mp4')).split(';')[0];
  await beginRecording({
    id,
    type: ctx.type,
    mime,
    startedAtMs,
    createdAt: localIso(startedAtMs),
    timezone: currentTimezone(),
    location: ctx.location,
    motion: ctx.motion,
  });

  let seq = 0;
  let writes: Promise<void> = Promise.resolve();
  recorder.ondataavailable = (e) => {
    if (!e.data || e.data.size === 0) return;
    const n = seq++;
    const blob = e.data;
    // Every chunk goes to disk as it arrives, in order.
    writes = writes.then(() => appendChunk(id, n, blob)).catch((err) => console.error('chunk write failed', err));
  };
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
    recorder.onerror = () => resolve();
  });
  recorder.start(1000);

  let done: Promise<Entry | null> | null = null;
  const stopRecorder = async () => {
    if (recorder.state !== 'inactive') {
      try {
        recorder.requestData();
      } catch {
        /* not supported everywhere */
      }
      recorder.stop();
    }
    await stopped;
    await writes;
  };

  const session: RecordingSession = {
    id,
    startedAtMs,
    elapsedMs: () => Date.now() - startedAtMs,
    finish(extra) {
      if (!done) {
        done = (async () => {
          const durationMs = Date.now() - startedAtMs;
          await stopRecorder();
          active.delete(session);
          const chunks = await readChunks(id);
          const blob = new Blob(chunks, { type: mime });
          let entry: Entry | null = null;
          if (blob.size > 0) {
            entry = await createEntry({
              id,
              type: ctx.type,
              media: blob,
              mediaMeta: { durationMs },
              thumb: extra?.thumb,
              thumbMeta: extra?.thumbMeta,
              createdAtMs: startedAtMs,
              location: ctx.location,
              motion: ctx.motion,
            });
          }
          await discardRecording(id);
          return entry;
        })();
      }
      return done;
    },
    async cancel() {
      if (done) return;
      done = Promise.resolve(null);
      await stopRecorder();
      active.delete(session);
      await discardRecording(id);
    },
  };
  active.set(session, () => (onInterrupt ? onInterrupt(session) : void session.finish()));
  return session;
}

/** True while a voice or video recording is in progress (transcription waits so recording stays smooth). */
export function isRecording(): boolean {
  return active.size > 0;
}
