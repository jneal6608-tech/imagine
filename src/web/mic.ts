import { encodeWav, RingBuffer } from '../lib/wav';

/**
 * One shared microphone stream for the Capture screen.
 * - Room tone: a rolling 5-second buffer kept in memory only, never written anywhere
 *   unless a silent entry is saved.
 * - Voice notes and video borrow the same stream so recording starts instantly.
 */

const ROOM_TONE_SECONDS = 5;
const MIN_ROOM_TONE_SECONDS = 0.5;

const WORKLET_SRC = `
class ImagineTap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) {
      for (let i = 0; i < ch.length; i++) {
        this.buf[this.n++] = ch[i];
        if (this.n === this.buf.length) { this.port.postMessage(this.buf.slice(0)); this.n = 0; }
      }
    }
    return true;
  }
}
registerProcessor('imagine-tap', ImagineTap);
`;

type Holder = 'roomTone' | 'voice' | 'video';

class MicService {
  private stream: MediaStream | null = null;
  private streamPromise: Promise<MediaStream> | null = null;
  private holders = new Set<Holder>();
  private ctx: AudioContext | null = null;
  private nodes: AudioNode[] = [];
  private ring: RingBuffer | null = null;
  private listeners = new Set<() => void>();
  private gestureBound = false;
  /** Whether room tone should be running (the user's switch, while Capture is open). */
  wantRoomTone = false;
  lastError: string | null = null;

  private notify() {
    for (const l of this.listeners) l();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private streamLive(): boolean {
    return !!this.stream && this.stream.getAudioTracks().some((t) => t.readyState === 'live');
  }

  /** Get (or re-open) the shared microphone stream. */
  async acquire(holder: Holder): Promise<MediaStream> {
    this.holders.add(holder);
    if (this.streamLive()) return this.stream!;
    if (!this.streamPromise) {
      this.streamPromise = navigator.mediaDevices
        .getUserMedia({
          audio: {
            // Keep the sound as it is: no processing.
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        })
        .then((s) => {
          this.stream = s;
          this.lastError = null;
          s.getAudioTracks().forEach((t) =>
            t.addEventListener('ended', () => {
              this.teardownGraph();
              this.notify();
            }),
          );
          return s;
        })
        .catch((err) => {
          this.lastError = err instanceof Error ? err.message : String(err);
          this.holders.delete(holder);
          throw err;
        })
        .finally(() => {
          this.streamPromise = null;
          this.notify();
        });
    }
    return this.streamPromise;
  }

  release(holder: Holder): void {
    this.holders.delete(holder);
    if (this.holders.size === 0) {
      this.teardownGraph();
      this.stream?.getTracks().forEach((t) => t.stop());
      this.stream = null;
      this.notify();
    }
  }

  /** The audio track for combining with a camera stream. */
  audioTrack(): MediaStreamTrack | null {
    return this.stream?.getAudioTracks().find((t) => t.readyState === 'live') ?? null;
  }

  get roomToneRunning(): boolean {
    return !!this.ring && !!this.ctx && this.ctx.state === 'running';
  }

  get roomToneSeconds(): number {
    return this.ring && this.ctx ? this.ring.length / this.ctx.sampleRate : 0;
  }

  /** Start (or restart after the app was backgrounded) the rolling room-tone buffer. */
  async startRoomTone(): Promise<void> {
    this.wantRoomTone = true;
    this.bindGestureResume();
    const stream = await this.acquire('roomTone');
    if (!this.wantRoomTone) return;
    if (this.ctx && this.ring) {
      await this.resume();
      return;
    }
    const Ctx: typeof AudioContext = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.ring = new RingBuffer(Math.round(ctx.sampleRate * ROOM_TONE_SECONDS));
    const source = ctx.createMediaStreamSource(stream);
    const sink = ctx.createGain();
    sink.gain.value = 0; // never play the mic back
    sink.connect(ctx.destination);
    this.nodes = [source, sink];
    let tapped = false;
    if (ctx.audioWorklet) {
      try {
        const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
        await ctx.audioWorklet.addModule(url);
        URL.revokeObjectURL(url);
        if (this.ctx !== ctx) return;
        const tap = new AudioWorkletNode(ctx, 'imagine-tap');
        tap.port.onmessage = (e: MessageEvent<Float32Array>) => this.ring?.push(e.data);
        source.connect(tap);
        tap.connect(sink);
        this.nodes.push(tap);
        tapped = true;
      } catch (err) {
        console.warn('AudioWorklet unavailable, using ScriptProcessor', err);
      }
    }
    if (!tapped) {
      const sp = ctx.createScriptProcessor(4096, 1, 1);
      sp.onaudioprocess = (e) => this.ring?.push(new Float32Array(e.inputBuffer.getChannelData(0)));
      source.connect(sp);
      sp.connect(sink);
      this.nodes.push(sp);
    }
    await this.resume();
    this.notify();
  }

  stopRoomTone(): void {
    this.wantRoomTone = false;
    this.teardownGraph();
    this.release('roomTone');
    this.notify();
  }

  private teardownGraph() {
    for (const n of this.nodes) {
      try {
        n.disconnect();
      } catch {
        /* ignore */
      }
    }
    this.nodes = [];
    this.ring?.clear();
    this.ring = null;
    const ctx = this.ctx;
    this.ctx = null;
    ctx?.close().catch(() => undefined);
  }

  /** iOS only lets audio run after a touch; resume on the next one. */
  private bindGestureResume() {
    if (this.gestureBound || typeof document === 'undefined') return;
    this.gestureBound = true;
    const handler = () => void this.resume();
    document.addEventListener('touchend', handler, { capture: true });
    document.addEventListener('pointerdown', handler, { capture: true });
    document.addEventListener('keydown', handler, { capture: true });
  }

  async resume(): Promise<void> {
    if (this.ctx && this.ctx.state !== 'running') {
      try {
        await this.ctx.resume();
      } catch {
        /* needs a gesture */
      }
      this.notify();
    }
  }

  /** The last 5 seconds as a WAV file, or null if room tone is off or nothing is buffered. */
  snapshotRoomTone(): Blob | null {
    if (!this.ring || !this.ctx) return null;
    if (this.ring.length < this.ctx.sampleRate * MIN_ROOM_TONE_SECONDS) return null;
    return encodeWav(this.ring.snapshot(), this.ctx.sampleRate);
  }
}

export const mic = new MicService();
