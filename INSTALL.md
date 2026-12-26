# Setting up Imagine

Everything here can be done from a web browser, a Chromebook included. Parts 1 and 2 get the app
on your phone. Parts 3 and 4 are optional and switch on notifications and Google Drive backup.

---

## 1. Put the app online (GitHub Pages, free)

1. Open https://github.com/jneal6608-tech/imagine and go to **Settings → Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions**.
3. Merge the branch `claude/jolly-archimedes-dl46am` into `main` (open a pull request on GitHub and
   press **Merge**, or ask me to open it for you).
4. Go to the **Actions** tab and wait for **Deploy to GitHub Pages** to go green (about 3 minutes).

The app is now at **https://jneal6608-tech.github.io/imagine/**. Every later push to `main`
updates it on its own.

## 2. Install it on your iPhone

1. Open **Safari** (it must be Safari) and go to https://jneal6608-tech.github.io/imagine/
2. Tap the **Share** button, then **Add to Home Screen**, then **Add**.
3. Open Imagine **from the Home Screen icon** from now on. That gives it full-screen, keeps its
   storage safe from being cleared, and is required for notifications.
4. The first time you record, take a photo or the app looks for your location, iOS asks for
   permission. Say **Allow** (location: **While Using the App**).
5. The first time a voice note needs a transcript, the app downloads its speech model once
   (about 100 to 150 MB). Do this on Wi-Fi. After that, transcripts work in airplane mode.

## 3. Pair notifications (optional, Cloudflare free plan)

A tiny program on Cloudflare sends the daily "Today's pair is waiting." and the weekly surprise.
It never sees your entries.

**Create the Worker**

1. Make a free account at https://dash.cloudflare.com/sign-up and sign in.
2. In the left menu, open **Compute (Workers) → Workers & Pages**, press **Create**, choose
   **Start with Hello World!**, name it `imagine-push`, and press **Deploy**.
3. Press **Edit code**. Delete everything in the editor.
4. In another tab, open
   https://github.com/jneal6608-tech/imagine/blob/main/worker/dist/imagine-push.js, press the
   **Copy raw file** button (two squares), and paste it into the Cloudflare editor.
5. Press **Deploy**.

**Give it somewhere to keep its keys**

6. In the left menu, open **Storage & Databases → KV**, press **Create**, name it `imagine`, press
   **Add**.
7. Go back to **Workers & Pages → imagine-push → Settings → Bindings**, press **Add**, choose
   **KV namespace**. Variable name: `IMAGINE` (capitals). KV namespace: `imagine`. Press **Add Binding**.

**Make it check the time**

8. Still in **Settings**, find **Trigger Events** (or **Triggers**), press **Add → Cron Triggers**,
   choose **Custom** and enter `*/5 * * * *` (every 5 minutes). Press **Add**.

**Tell the app where it is**

9. On the Worker's page, copy its address. It looks like `https://imagine-push.yourname.workers.dev`.
10. On GitHub, open `src/config.ts` on the `main` branch, press the pencil (**Edit**), and put the
    address between the quotes:
    `export const PUSH_WORKER_URL = 'https://imagine-push.yourname.workers.dev';`
    Press **Commit changes**. Wait for the Action to finish (about 3 minutes).
11. On your iPhone, open Imagine from the Home Screen, tap the gear next to "Imagine", then
    **Turn on pair notifications** and **Allow**. Press **Send a test** to check.

The free plan is far more than enough: Imagine uses about 300 requests a day.

## 4. Google Drive backup (optional, free)

You make your own Google "client ID" so the app talks to Google as you, with nobody in between.

1. Go to https://console.cloud.google.com/ and sign in with the Google account whose Drive you want
   to use. Accept the terms if asked.
2. At the top, open the project picker, press **New project**, name it `Imagine`, press **Create**,
   and make sure it is selected.
3. Open https://console.cloud.google.com/apis/library/drive.googleapis.com and press **Enable**.
4. Open **Google Auth Platform** (search for it at the top) and press **Get started**:
   * App name `Imagine`, support email: yours. **Next**.
   * Audience: **External**. **Next**.
   * Contact email: yours. **Next**, agree, **Create**.
5. In **Data access**, press **Add or remove scopes**, tick `.../auth/drive.file`
   ("See, edit, create and delete only the specific Google Drive files you use with this app"),
   press **Update**, then **Save**.
6. In **Audience**, under **Test users**, press **Add users** and add your own Gmail address.
   (Or press **Publish app**: `drive.file` doesn't need Google's review. Either works.)
7. In **Clients**, press **Create client**:
   * Application type: **Web application**, name `Imagine`.
   * **Authorized JavaScript origins**: `https://jneal6608-tech.github.io`
   * **Authorized redirect URIs**: `https://jneal6608-tech.github.io/imagine/` (with the slash at the end)
   * Press **Create** and copy the **Client ID** (ends in `.apps.googleusercontent.com`).
8. On GitHub, edit `src/config.ts` again and paste it:
   `export const GOOGLE_CLIENT_ID = '1234-abc.apps.googleusercontent.com';`
   Commit, and wait for the Action.
9. In Imagine: gear → **Connect Google Drive**. Google may say the app isn't verified (it's your own
   app): press **Continue**. You'll land back in Imagine and backup starts.

**Good to know**

* Google gives web apps an hour at a time. After that, backups wait and the Capture screen says
  **Tap to reconnect Drive**. One tap and they continue. Nothing is lost while waiting.
* Optional encryption: gear → **Set a passphrase**. If you forget the passphrase, the backup cannot
  be opened by anyone.
* On a new phone: install the app, connect Drive, then gear → **Restore from Drive**.

---

## What works offline

| Works in airplane mode | Needs a connection |
| --- | --- |
| Opening the app | Place names (filled in later) |
| Every kind of capture, with time, GPS and motion | Drive backup (catches up later) |
| Room tone | Notifications (sent by the Worker) |
| Gallery, Pair, Answer, Connect, Threads | The one-time speech model download |
| Transcripts, once the model is downloaded | "Full quality" for videos moved to Drive |

---

## iPhone test checklist

**Capture and storage**

- [ ] Hold the big button, speak, let go: "Saved" appears, the entry is in Gallery and plays back.
- [ ] A very short tap says "Keep holding to record" and saves nothing.
- [ ] Write: what you typed is saved exactly, spaces and all. No auto-correct.
- [ ] Photo and video save and play back. A writing or photo entry has "Hear the moment".
- [ ] Lock the phone in the middle of a voice note: it's saved when you come back.
- [ ] The header shows the time and a place name; entries show place and still/walking/moving.

**Airplane mode** (turn it on after the first visit)

- [ ] Close Imagine completely, reopen it: it opens.
- [ ] Capture one of each kind. All save. Capture says "N waiting".
- [ ] Turn airplane mode off and reopen: place names fill in, the waiting count goes down (with Drive connected).

**Transcripts**

- [ ] A new voice note gets a transcript within a minute or so (the first one waits for the model download).
- [ ] With airplane mode on, a new voice note still gets a transcript.
- [ ] Close the app while "Transcript pending" shows; reopen: it finishes.

**Pairs, chains, threads**

- [ ] With entries of two or more types, a pair appears on Pair at its time (and on Capture).
- [ ] Answer: record or write an answer. The three show up as a chain on Threads.
- [ ] Connect: add a note, save. Let it go: the pair disappears.
- [ ] When a chain reaches 5, it asks you to name it. The name shows on Threads exactly as typed.

**Notifications** (after part 3)

- [ ] Send a test from Settings: it arrives. Tapping it opens Pair.
- [ ] Over a few days, one notification a day arrives between 9am and 10pm.

**Drive** (after part 4)

- [ ] Connect, then check Drive: an "Imagine Backup" folder with your files. Originals play.
- [ ] After an hour, Capture offers "Tap to reconnect Drive"; tapping it continues.
- [ ] Export everything: a zip goes to the share sheet. Save it to Files and open it.
