# Build spec: Imagine

App name: **Imagine** (was "Idea Vault", working name). The Drive backup folder is `Imagine Backup`.

I want you to build a personal creative-capture app for my iPhone. It is a home-screen web app (PWA) that I install from Safari with "Add to Home Screen". I build on a Chromebook, but the finished app must never depend on my Chromebook being on. It must work fully offline on my phone.

Work in phases. At the end of each phase, stop, tell me what to test on my iPhone, and wait for me before starting the next phase. Save this whole prompt as `SPEC.md` in the repo first, and keep it updated if we change anything.

## The idea and the rules that must never break

This app is a memory, not an advisor. I capture thoughts anywhere. The app keeps them exactly as I made them and hands old ones back to me at random so I can make my own connections.

1. Never alter my words or media. Store everything exactly as captured. Transcripts are stored next to the original audio, never instead of it. No auto-correct, no summaries, no rewording.
2. No AI interpretation, ever. No suggested groupings, no labels, no feedback, no "insights". The only AI in the whole app is speech-to-text.
3. Pure randomness. Every random pick is uniform. No weighting toward old or new entries, favorites or anything else.
4. Private by default. No accounts, no analytics, no third-party tracking. Data lives on the phone, plus my own Google Drive backup.
5. Simple. Don't add features I didn't ask for.

## Stack

* Expo (React Native) with the web target, set up as an installable PWA (manifest, service worker, offline caching of the whole app shell). Use Expo so the same code can later become a native iPhone app if I pay for an Apple developer account.
* Keep all storage behind one small data layer (`/src/data`) so it can be swapped for native storage later.
* Store entry records in IndexedDB and media files in OPFS (the Origin Private File System), with an IndexedDB fallback.
* On first launch, call `navigator.storage.persist()`.
* Host on GitHub Pages. Set up a GitHub Action that deploys on push to `main`.
* A tiny Cloudflare Worker (free tier) handles push notifications only (details below).

## Design

Follow the screens on my design canvas exactly: https://claude.ai/artifact/3drCjUNpCSn9uP6ibqVAxz (copies of the screen files are in `/design`).

* Dark, late-night look. Background `#141318`, cards `#1E1D23`, borders `#2C2A33`, text `#F3F1EC`, muted text `#A9A6B0`, one accent `#F2B544` (dark text `#1A1405` on accent).
* Fonts: Space Grotesk for headings, Inter for everything else. Bundle the fonts locally so they work offline.
* Bottom tab bar: Capture · Pair · Gallery · Threads.
* Touch targets at least 44px. No emoji in the UI. Use simple line icons.

## Media types (7)

`voice` (talking, singing or rapping, all one type), `writing`, `photo`, `video`, `idea`, `question`, `feeling`.

* Idea, question and feeling are their own types, captured as text or voice, and they count as separate types everywhere: in pairs, in the gallery and in chains.

## Every entry stores

* `id`, `type`, `createdAt` (local time and timezone)
* Content: text, and/or media file reference(s)
* Location: latitude/longitude from the Geolocation API, which works offline via GPS. Reverse-geocode to a short place name (like "Elm St" or "Kroger lot") later, when online. Never block a save waiting for location.
* Motion: `walking`, `still` or `moving`, estimated from GPS speed over the last ~20 seconds. A rough guess is fine.
* `roomTone`: an optional 5-second audio clip (see below)
* `transcript`: for voice and video, plus `transcriptStatus`: `pending | done`
* `chainId`, if the entry belongs to a chain
* `backupStatus`: `pending | uploaded`

## Phase 1: Capture, storage, gallery

Capture screen:

* Big hold-to-talk mic button. Plus buttons for Write, Photo, Video, and a second row "Or save it as" for Idea, Question, Feeling.
* The header shows date, time, motion and place, like "Thu, Dec 10 · 10:43 pm" and "Walking · Elm St".
* Record video at 720p.
* When a recording is interrupted (screen locks, app switch), save whatever was recorded so far. Never lose a partial capture.
* Room tone: while the Capture screen is open and room tone is on, keep a rolling 5-second microphone buffer in memory. When I save a silent entry (writing, photo, idea, question or feeling), attach the last 5 seconds as `roomTone`. If I don't save, discard it. Never keep room tone for voice or video. There's a global on/off switch on Capture, and a per-entry remove option.
* Show a small status line on Capture: "All backed up" or "3 waiting".

Gallery screen: a 3-column grid of everything, newest first, with filter chips: All, Voice, Writing, Photos, Videos, Ideas, Questions, Feelings. Tapping a tile opens the entry with its exact content, transcript, time, place, motion and a "Hear the moment" button if it has room tone.

Threads screen: for now, just the "Everything, in order" list.

## Phase 2: Guaranteed transcripts

No transcript may ever be lost.

* Every voice entry, and the audio track of every video, goes into a persistent transcription queue stored in IndexedDB the moment it's saved.
* Transcribe on the phone with Whisper running in the browser (transformers.js, WebGPU when available, WASM fallback). Start with the `whisper-base` (English) model. Download it once, cache it for offline use, and show download progress the first time.
* Process the queue whenever the app is open. If the app closes mid-job, resume next launch. Retry failures with backoff. An item only leaves the queue when its transcript is saved.
* Show a small "transcript pending" mark on any entry still waiting, and a count somewhere unobtrusive.
* Store the transcript exactly as the model outputs it, next to the original audio. Never edit the audio. Give me a manual "re-transcribe" option per entry.

## Phase 3: Pairs, answers, chains, threads

Daily pair:

* Once per day, pick two random entries of different types from all entries, answers included.
* Some days, the daily slot shows a random chain instead of a pair (20% chance, only when chains exist). Make that percentage one constant I can change.
* Only one daily item exists at a time. If I skip it, it's gone. There's no backlog and no "unread" count, ever.

Surprise pair: once per week at a random time, same rules as the daily pair. If ignored, it quietly expires at the end of that day.

Pair screen:

* Shows both entries in full, with time, place, motion, transcript and room tone. No reason is ever given for the pairing.
* Three buttons: Answer, Connect, Let it go.

Answer screen: it looks exactly like Capture, but the heading says "Answer the pair". It has a "Back to the pair" link at the top, and a card at the bottom showing the two entries being answered (tapping it also goes back). I can answer with any of the 7 types. The answer is saved as a normal entry, which also goes into the random pool, and the pair plus the answer becomes a chain.

Connect screen: links the pair into a chain without a new entry. I can add them to an existing chain or thread, or start a new one, plus an optional note in my own words (text or voice).

Chains and threads:

* A chain is an unnamed group of connected entries, shown on the Threads screen under "Chains, still growing" with progress dots (3 of 5).
* When a chain reaches 5 entries, it becomes a thread and asks me to name it ("Name this thread"). Names are always mine. The app never suggests a name.
* I can grow any chain or thread any time by adding entries from it.
* The Threads screen shows named threads (name, entry count, which types are in it), then chains still growing, then "Everything, in order".

## Phase 4: Push notifications

* Use Web Push (works for home-screen apps on iOS 16.4+). Ask for permission only from a button I tap, like "Turn on pair notifications".
* The Cloudflare Worker (free tier, cron trigger):
  * Stores only my push subscription and a schedule. Nothing else.
  * Sends one daily notification at a random time between 9am and 10pm my time: "Today's pair is waiting."
  * Sends one weekly surprise at a random day and time: "Two thoughts found their way back to you."
  * Notification text is generic. No entry content ever leaves the phone. The actual pair is picked on the phone when I open the app.
* Generate VAPID keys and tell me exactly how to deploy the Worker step by step (I'm on a Chromebook).
* If a notification can't arrive because I'm offline, the pair is still waiting in the app.

## Phase 5: Google Drive backup and restore

* Sign in with Google once (Google Identity Services, `drive.file` scope only, so the app can only touch files it created).
* Create one folder, `Imagine Backup`. Upload every entry: media files, transcripts, room tone, and a JSON record per entry with all metadata, plus chains, threads and names.
* Upload queue: new or changed items wait in IndexedDB and upload whenever I'm online and the app is open. Resume interrupted uploads. Update `backupStatus` and the "All backed up / N waiting" status line.
* Optional encryption: a setting to encrypt everything on the phone (WebCrypto AES-GCM, key from a passphrase I choose) before upload. Warn me clearly that a lost passphrase means the backup can't be opened.
* Restore: on a fresh install, "Restore from Google Drive" signs in and rebuilds everything exactly: every entry, transcript, chain, thread and name.
* Video offload: check `navigator.storage.estimate()`. When the app passes 70% of its quota, then for the oldest videos that are already uploaded, keep a small low-quality local copy (~360p) and the poster frame, and remove the full-quality local file. These videos still show and play everywhere, offline. A "Full quality" button streams the original from Drive when online. Never offload anything that isn't confirmed uploaded.
* A manual "Export everything" button too, as a zip I can save to Files.

## Phase 6: Polish and install

* App icon, splash screen, `apple-mobile-web-app` meta tags, standalone display.
* Make sure the whole app shell loads offline after the first visit.
* Write me a short `INSTALL.md`: how to open the GitHub Pages link in Safari, add it to my home screen, turn on notifications, and connect Drive.

## Testing

For each phase, give me a checklist to test on my iPhone, including in airplane mode. Write automated tests for the random pairing (uniform, always two different types, no repeats within the same pair), the transcription queue (survives restarts) and the backup queue (survives restarts, never offloads un-uploaded video).

---

## Decisions log

Choices made while building, where the spec left room. Change any of these by telling me.

### Phase 1

* **Name:** Imagine. Hosted at `https://jneal6608-tech.github.io/imagine/`.
* **No router library.** Four tabs plus a few full-screen sheets are handled by one small state machine in `App.tsx`, which keeps the bundle small and the base path simple.
* **Web-only pieces are isolated.** Storage goes through `src/data` only. Microphone, camera, GPS and place lookup live in `src/web`. A native version replaces those two folders and keeps the screens.
* **Photos are taken in-app** (a live camera view with a shutter), not with the iOS camera sheet. The iOS sheet takes over the microphone, which would break the room-tone buffer. Photos are saved as JPEG at the camera's full stream resolution.
* **Photo and video thumbnails.** On save, a small thumbnail (photos) or poster frame (videos) is stored next to the original so the gallery stays fast. The original is never touched.
* **Room tone** is recorded as raw PCM in a 5-second ring buffer through the Web Audio API and saved as a WAV file. It is attached when you tap Save on a writing, photo, idea, question or feeling entry. It is never attached to voice-captured ideas, questions or feelings, because those already have audio. iOS only lets audio run after a tap, so the buffer starts filling after your first touch on the Capture screen.
* **Partial recordings.** Voice and video recordings are written to IndexedDB in one-second chunks while recording. If the screen locks or the app is switched, the recording stops and saves. If iOS kills the app, the chunks are turned into an entry on next launch.
* **Reverse geocoding** uses OpenStreetMap's public Nominatim service, only when online, one lookup per second at most. Only the coordinates are sent, never any entry content. Short name rule: a named place (shop, park, building) if there is one, otherwise the street, otherwise the neighbourhood.
* **Motion:** average GPS speed over the last 20 seconds. Under 0.6 m/s is `still`, under 2.8 m/s (about 6 mph) is `walking`, above that is `moving`.
* **`createdAt`** is stored as a local ISO time with UTC offset (for example `2026-12-10T22:43:05-05:00`) plus the IANA timezone name (`America/New_York`).
* **"Everything, in order"** lists every entry oldest first, grouped by day.
* **Typing:** iOS auto-correct and spell-check are switched off in every text box. Sentence capitalisation is left on (it's the keyboard's shift key, which you control). Text is never trimmed.
* **Hold-to-talk:** a press shorter than 0.4 seconds counts as an accidental tap. Nothing is saved and you see "Keep holding to record".
* **Spoken idea, question or feeling:** the hold-to-talk button shows on those screens until you start typing, so one entry is either text or voice.
* **Leaving mid-recording** (Cancel, switching tabs, locking the screen) always saves what was recorded.
* **Transcription and backup queues start from the first capture.** Voice and video entries go into the transcription queue, and every entry goes into the backup queue, from the start. Until Drive is connected, the status line reads "N waiting".
* **No delete button.** The spec didn't ask for one, so there isn't one yet.

### Offline

* **Everything except the network bits works offline.** The app itself (code, fonts, icons) is cached by a service worker on first visit, so it opens in airplane mode. Capture, the gallery, pairs, answers, chains and threads are all on the phone. Transcription works offline once the speech model has been downloaded (once, about 100 to 150 MB, on first use). Place names, Drive backup and notifications need a connection, and catch up on their own when you're back online.

### Transcripts (phase 2)

* **Model:** Whisper base.en, run on the phone through transformers.js in a background worker: on the GPU (WebGPU) when the phone has it, otherwise on the CPU (WebAssembly, 8-bit). The model comes from Hugging Face the first time it's needed and is then cached by the browser. The speech engine's own files are served with the app.
* **The transcript is stored exactly as the model outputs it,** leading spaces and all, next to the untouched audio. "Re-transcribe" keeps the old transcript until the new one arrives.
* **Transcription pauses** while you're recording and while the app is in the background, and only runs offline if the model is already cached.

### Pairs, chains and threads (phase 3)

* **Uniform pairs:** every valid pair (two entries of different types, not shown before) is equally likely. Implemented by picking the first entry weighted by how many partners it has, then a partner uniformly. Random numbers come from the browser's crypto generator.
* **"Shown before"** means shown as a daily or surprise pair, in either order. Once every possible pair has been shown, nothing repeats: the Pair tab just says nothing is waiting.
* **Chain days:** on 1 day in 5 (when at least one chain exists), today's slot shows a whole chain instead of a pair. Chains are picked uniformly.
* **Times:** the daily pair appears at a random time between 9:00 and 22:00 local time, different each day; the surprise appears on a random day of each week (Monday to Sunday) at a random time between 9:00 and 22:00, and leaves at midnight. The times come from a random seed made on the phone, so the phone and the notification Worker agree without the phone being online.
* **The daily pair** appears at its time and stays until the next day's replaces it, unless you answer, connect or let it go. Nothing piles up.
* **Answer** works exactly like Capture (voice, writing, photo, video, idea, question, feeling); the answer and the pair become a new chain of three (or join today's chain on chain days). Room tone runs on the Answer screen too.
* **Connect** links the pair without a new entry. Optionally you can name a new thread, add the pair to an existing chain or thread, and write or say what connects them. The note is kept exactly as typed or said.
* **Membership:** an entry can be in more than one chain. The chain's own list is the full record, in the order things were added.
* **Threads:** a chain becomes a thread at 5 entries. At that point Imagine asks you to name it ("Name this thread"), with no suggestions. You can say "Later"; it keeps asking from the Threads tab. Naming at Connect time is allowed for smaller chains too, as in the design.
* **Untitled chains** are shown by their types in order, e.g. "Question → Photo → Voice". Nothing is ever named for you.
* **Surprise pair buttons** follow the design: "Connect them" and "Let it go" (no Answer).

### Notifications (phase 4)

* **The Worker knows almost nothing:** the push address of your phone, the random schedule seed and your timezone. Notification text is fixed ("Today's pair is waiting." / "Two thoughts found their way back to you.") and never includes entries. The pair itself is picked on the phone.
* **The Worker makes its own keys** the first time it runs and stores them in its KV store, so there is nothing secret to copy around.
* **It checks every 5 minutes** and sends at the first check after the moment. A daily notification more than 3 hours late (e.g. if the Worker was paused) is skipped rather than sent at an odd time.
* **Only your install** can register with your Worker: the first phone to subscribe gets a random token, and the Worker only accepts requests from the app's address.
* **iPhone requirement:** notifications only work when Imagine is opened from the Home Screen (iOS 16.4 or later). Permission is only asked when you tap "Turn on pair notifications".
* **Timezone changes** are sent to the Worker the next time the app opens online.

### Google Drive backup (phase 5)

* **Scope:** Imagine asks only for `drive.file`, which lets it see the files it made and nothing else in your Drive.
* **Layout:** one folder, "Imagine Backup". Each entry is a JSON file (all its details, text and transcript) plus its original file(s), named like `2026-12-10 2243 voice 1a2b3c4d.m4a`. Chains and notes are in `chains.json`.
* **Originals go up untouched,** byte for byte. Large files use Drive's resumable upload and continue where they stopped after the app is closed.
* **Order:** media first, then the entry's JSON; the entry counts as backed up only once all of it is on Drive. A change made while uploading (a place name arriving, say) sends the entry again.
* **Sign-in:** a plain Google redirect (no popups, no Google script), so it works in the Home Screen app. Google only gives web apps a token for about an hour, with no silent renewal, so after that backup pauses and the Capture screen shows "Tap to reconnect Drive". Nothing is lost while it waits.
* **Encryption (optional):** a passphrase you choose, stretched with PBKDF2 (600,000 rounds), encrypts every file with AES-GCM before upload. The passphrase is never stored. Turning it on re-uploads everything encrypted (except videos already moved off the phone, whose originals stay as they were). Forgetting the passphrase means the backup can't be opened.
* **Video offload:** when Imagine's storage on the phone passes 70% of what the browser allows, the oldest videos that are already on Drive and already transcribed are swapped for a 360p copy on the phone, until it's under 60%. The original on Drive is never changed; "Full quality" fetches it. A video that isn't fully uploaded is never offloaded.
* **Restore** adds anything in the backup that isn't on the phone and never replaces what's there.
* **Export everything** makes one zip (originals stored as-is, not recompressed) and hands it to the share sheet.
* **Disconnect** stops backups and tells Google to forget the token. Your backup stays in your Drive.

### Polish (phase 6)

* **Icon:** the amber hold-to-talk circle with two dots joined by a line (a pair), on the app's dark background. Splash screens for current iPhone sizes use the same mark and the word "Imagine" in Space Grotesk. Both are generated by `scripts/make-icons.cjs`.
* **Settings** (the gear next to "Imagine" on Capture) holds notifications, Drive, encryption, restore, export and storage info.
