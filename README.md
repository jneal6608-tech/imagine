# Imagine

A personal creative-capture app for iPhone, built as a home-screen web app (PWA).
It keeps every thought exactly as you made it and hands old ones back at random.

* **Setting it up and installing on your iPhone: [INSTALL.md](INSTALL.md)**
* Spec and decisions: [SPEC.md](SPEC.md)
* Design reference screens: [`design/`](design)
* Live app: https://jneal6608-tech.github.io/imagine/ (deployed from `main` by GitHub Actions)

## Develop

```bash
npm install
npm run web          # dev server
npm test             # automated tests
npm run build:web    # production build into dist/, with the offline service worker
npm run serve        # serve dist/ at http://localhost:8080/imagine/
```

All stored data goes through `src/data`. Browser-only code (microphone, camera, GPS) lives in `src/web`.

The two settings to fill in once are in `src/config.ts` (see INSTALL.md).

| Folder | What's in it |
| --- | --- |
| `src/data` | Storage: entries, media, queues, chains, pairs, backup, restore |
| `src/web` | Browser-only: microphone, camera, GPS, Whisper, push, Google Drive |
| `src/lib` | Pure helpers: random pairing, schedule, encryption, time |
| `src/screens`, `src/ui` | The app's screens and components |
| `src/worker` | The Whisper background worker |
| `worker` | The Cloudflare push Worker; `node worker/build.mjs` makes `worker/dist/imagine-push.js` |
| `tests` | Automated tests (`npm test`) |
