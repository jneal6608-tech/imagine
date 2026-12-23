// Bundle the Worker into one file you can paste into the Cloudflare dashboard.
import { build } from 'esbuild';
await build({
  entryPoints: [new URL('./src/index.ts', import.meta.url).pathname],
  outfile: new URL('./dist/imagine-push.js', import.meta.url).pathname,
  bundle: true,
  format: 'esm',
  platform: 'neutral',
  target: 'es2022',
  minify: false,
  legalComments: 'none',
  banner: { js: '// Imagine push Worker. Paste this whole file into the Cloudflare dashboard. Built from worker/src.' },
});
console.log('Built worker/dist/imagine-push.js');
