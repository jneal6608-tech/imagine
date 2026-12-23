import { kvGet, kvSet } from '../data/db';
import { processTranscriptionQueue, queueCount } from '../data';
import { toMono16k } from '../lib/resample';
import { isRecording } from './recorder';

/**
 * Runs the Whisper worker and feeds it the transcription queue whenever the app is open.
 */

export type ModelState =
  | { kind: 'idle' }
  | { kind: 'downloading'; loaded: number; total: number }
  | { kind: 'ready'; device: string }
  | { kind: 'error'; message: string };

class Transcriber {
  state: ModelState = { kind: 'idle' };
  pending = 0;
  private worker: Worker | null = null;
  private jobs = new Map<string, { resolve: (t: string) => void; reject: (e: Error) => void }>();
  private ready: Promise<void> | null = null;
  private running = false;
  private listeners = new Set<() => void>();

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private notify() {
    for (const l of this.listeners) l();
  }

  private set(state: ModelState) {
    this.state = state;
    this.notify();
  }

  private getWorker(): Worker {
    if (this.worker) return this.worker;
    // Built separately into dist/whisper/ (scripts/build-worker.mjs), so the bundler must not touch it.
    const workerUrl = String(document.baseURI).replace(/[^/]*$/, '') + 'whisper/worker.js';
    const w = new Worker(workerUrl, { type: 'module' });
    w.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type === 'progress') this.set({ kind: 'downloading', loaded: m.loaded, total: m.total });
      else if (m.type === 'ready') {
        void kvSet('whisperCached', true);
        this.set({ kind: 'ready', device: m.device });
      } else if (m.type === 'loadError') this.set({ kind: 'error', message: m.message });
      else if (m.type === 'result') {
        this.jobs.get(m.id)?.resolve(m.text);
        this.jobs.delete(m.id);
      } else if (m.type === 'error') {
        this.jobs.get(m.id)?.reject(new Error(m.message));
        this.jobs.delete(m.id);
      }
    };
    w.onerror = (e) => {
      console.error('whisper worker error', e);
      for (const j of this.jobs.values()) j.reject(new Error('worker crashed'));
      this.jobs.clear();
      this.worker?.terminate();
      this.worker = null;
      this.ready = null;
      this.set({ kind: 'error', message: e.message || 'The speech model stopped unexpectedly' });
    };
    this.worker = w;
    return w;
  }

  /** Make sure the model is loaded (downloading it the first time). */
  private ensureModel(): Promise<void> {
    if (this.state.kind === 'ready') return Promise.resolve();
    if (!this.ready || this.state.kind === 'error') {
      const w = this.getWorker();
      this.ready = new Promise<void>((resolve, reject) => {
        const off = this.subscribe(() => {
          if (this.state.kind === 'ready') {
            off();
            resolve();
          } else if (this.state.kind === 'error') {
            off();
            reject(new Error(this.state.message));
          }
        });
      });
      this.ready.catch(() => undefined);
      w.postMessage({ type: 'load' });
    }
    return this.ready;
  }

  private async decode(blob: Blob): Promise<Float32Array> {
    const Ctx: typeof AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    try {
      const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
      const channels = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
      return toMono16k(channels, buf.sampleRate);
    } finally {
      void ctx.close();
    }
  }

  private async transcribe(blob: Blob): Promise<string> {
    await this.ensureModel();
    const audio = await this.decode(blob);
    const w = this.getWorker();
    const id = Math.random().toString(36).slice(2);
    return new Promise<string>((resolve, reject) => {
      this.jobs.set(id, { resolve, reject });
      w.postMessage({ type: 'transcribe', id, audio }, [audio.buffer]);
    });
  }

  async refreshCount(): Promise<void> {
    this.pending = await queueCount('transcriptionQueue');
    this.notify();
  }

  /** Process whatever is waiting. Safe to call often. */
  async run(): Promise<void> {
    if (this.running) return;
    await this.refreshCount();
    if (this.pending === 0) return;
    // First time, the model has to be downloaded: wait until online.
    const cached = await kvGet<boolean>('whisperCached');
    if (!cached && !navigator.onLine) return;
    this.running = true;
    try {
      await processTranscriptionQueue((blob) => this.transcribe(blob), {
        shouldStop: () => isRecording() || document.visibilityState === 'hidden',
      });
    } catch (err) {
      console.error(err);
    } finally {
      this.running = false;
      await this.refreshCount();
    }
  }
}

export const transcriber = new Transcriber();
