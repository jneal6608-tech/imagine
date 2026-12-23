// Bundle the Whisper worker into dist/whisper/ and copy the ONNX runtime files next to it.
import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const out = new URL('../dist/whisper/', import.meta.url).pathname;
mkdirSync(join(out, 'ort'), { recursive: true });

await build({
  entryPoints: [new URL('../src/worker/whisper.worker.ts', import.meta.url).pathname],
  outfile: join(out, 'worker.js'),
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['safari16', 'chrome110'],
  minify: true,
  logLevel: 'warning',
  // Node-only optional deps of transformers.js
  external: ['onnxruntime-node', 'sharp', 'fs', 'path', 'url', 'node:*'],
});

const ortDist = new URL('../node_modules/onnxruntime-web/dist', import.meta.url).pathname;
for (const f of readdirSync(ortDist)) {
  if (/^ort-wasm-simd-threaded(\.asyncify)?\.(wasm|mjs)$/.test(f)) cpSync(join(ortDist, f), join(out, 'ort', f));
}
console.log('Whisper worker built into dist/whisper/');
