/** Mix decoded audio channels down to mono and resample to 16 kHz for Whisper. */
export function toMono16k(channels: Float32Array[], sampleRate: number, target = 16000): Float32Array {
  const len = channels[0]?.length ?? 0;
  const mono = new Float32Array(len);
  for (const ch of channels) for (let i = 0; i < len; i++) mono[i] += ch[i] / channels.length;
  if (sampleRate === target) return mono;
  const ratio = sampleRate / target;
  const outLen = Math.floor(len / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    // Average the source samples that fall in this output sample (simple low-pass + decimate).
    const start = Math.floor(i * ratio);
    const end = Math.min(len, Math.max(start + 1, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < end; j++) sum += mono[j];
    out[i] = sum / (end - start);
  }
  return out;
}
