// Precache the whole exported app shell so it opens offline after the first visit.
module.exports = {
  globDirectory: 'dist/',
  globPatterns: ['**/*.{html,js,css,json,webmanifest,ttf,otf,woff,woff2,png,jpg,svg,ico}'],
  swDest: 'dist/sw.js',
  navigateFallback: 'index.html',
  maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
  skipWaiting: true,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
  importScripts: ['push-sw.js'],
  sourcemap: false,
  // Expo puts bundled fonts under assets/node_modules; Workbox ignores node_modules unless told otherwise.
  // The speech runtime (40 MB) is cached by the Whisper worker itself the first time it runs.
  // Splash screens are read by iOS itself when adding to the Home Screen; no need to cache all twelve.
  globIgnores: ['sw.js', 'workbox-*.js', 'whisper/ort/**', 'splash/**', 'icons/icon-1024.png'],
};
