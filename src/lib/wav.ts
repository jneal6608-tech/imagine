/** Encode mono float PCM samples (-1..1) as a 16-bit WAV file. */
export function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const bytesPerSample = 2;
  const dataSize = samples.length * bytesPerSample;
  const buf = new ArrayBuffer(44 + dataSize);
  const v = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + dataSize, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * bytesPerSample, true);
  v.setUint16(32, bytesPerSample, true);
  v.setUint16(34, 16, true);
  str(36, 'data');
  v.setUint32(40, dataSize, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/** Fixed-size ring buffer of the most recent samples. */
export class RingBuffer {
  private buf: Float32Array;
  private write = 0;
  private filled = 0;
  constructor(public readonly capacity: number) {
    this.buf = new Float32Array(capacity);
  }
  push(chunk: Float32Array): void {
    for (let i = 0; i < chunk.length; i++) {
      this.buf[this.write] = chunk[i];
      this.write = (this.write + 1) % this.capacity;
    }
    this.filled = Math.min(this.capacity, this.filled + chunk.length);
  }
  get length(): number {
    return this.filled;
  }
  /** The buffered samples, oldest first. */
  snapshot(): Float32Array {
    const out = new Float32Array(this.filled);
    const start = (this.write - this.filled + this.capacity) % this.capacity;
    for (let i = 0; i < this.filled; i++) out[i] = this.buf[(start + i) % this.capacity];
    return out;
  }
  clear(): void {
    this.write = 0;
    this.filled = 0;
  }
}
