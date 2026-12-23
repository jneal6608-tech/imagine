/** Uniform random integer in [0, n), from the platform's cryptographic random source, without modulo bias. */
export function randomInt(n: number): number {
  if (!Number.isInteger(n) || n <= 0) throw new Error('randomInt needs a positive integer');
  const max = 0x100000000;
  const limit = max - (max % n);
  const buf = new Uint32Array(1);
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
}

/** Uniform random number in [0, 1). */
export function randomUnit(): number {
  const buf = new Uint32Array(2);
  globalThis.crypto.getRandomValues(buf);
  // 53 bits of randomness
  return ((buf[0] >>> 5) * 67108864 + (buf[1] >>> 6)) / 9007199254740992;
}
