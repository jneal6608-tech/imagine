# Imagine

A personal creative-capture app for iPhone, built as a home-screen web app (PWA).
It keeps every thought exactly as you made it and hands old ones back at random.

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
