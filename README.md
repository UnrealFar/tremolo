# Tremolo

Tremolo is a browser-based toolkit for guitarists. It gives you one place to tune up, explore the fretboard, and work through the songs you want to play. It's built for everyday practice, from a quick tuning check to slowing down a tricky passage and playing it until it feels right.

Tremolo has a free browser-based guitar tuner and interactive fretboard. The tuner accepts input from a microphone or a compatible USB audio interface and measures pitch in real time. Both tools work without an account. Audio capture, pitch detection, and reference tones run entirely in the browser.

## Run locally

Use Node.js 22.12 or later and npm.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. Use HTTPS for deployments so the browser can request [audio input permission](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia).

```sh
npm test
npm run build
npm run preview
```

`npm run build` creates a self-contained `dist/index.html`. Open that file directly, or use `npm run preview` to serve it locally. If your browser blocks microphone access for local files, use the localhost preview URL.

## Deploy to Vercel

Production URL: [ttremolo.vercel.app](https://ttremolo.vercel.app).

Import the Git repository into Vercel and use its root as the project directory. The included `vercel.json` selects Vite, runs the web build, and publishes `dist/`. The production build also applies pending database migrations before publishing the API. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)

Production deploys follow `main` on GitHub. Vercel sends `/api/*` to the Python function and serves the tuner from `dist/`. When Python dependencies change, regenerate the root `requirements.txt` with `uv export --project backend --locked --no-hashes --no-header --no-emit-project --format requirements-txt --output-file requirements.txt` and commit it with `backend/uv.lock`.

The gitignored `.env` is for local values. Copy `.env.example` to `.env` on a fresh checkout if you need it. `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID` are optional values for authenticated CLI or CI workflows. Keep OAuth and JWT secrets in the API environment. The `VITE_` prefix exposes values to the browser bundle. [Vite environment variables](https://vite.dev/guide/env-and-mode)

## Using the tuner

1. Select **Start listening** and allow microphone access when prompted. To change devices, open **Audio input** below the string buttons. An audio interface appears there when your browser exposes it. If the interface reports multiple channels, choose the channel your guitar is plugged into.
2. Choose a tuning. Standard (E2 A2 D3 G3 B3 E4) is the initial preset. Use Custom to edit all six target notes. The chosen tuning and custom notes are saved on this browser.
3. Pluck one string. **Auto** finds the closest string in your tuning, **Manual** measures against the string you select, and **Chromatic** measures against the nearest semitone. The monitor shows the detected note and frequency, target note, and signed offset in cents. It marks readings within 3 cents of the target as in tune. When the sound fades, **Last note held** keeps the reading visible until a new stable pitch is detected or you stop listening. The reference is A4 at 440 Hz.
4. Use the play button to hear the target note. Pitch readings pause briefly while the reference plays.

## Using the fretboard

Open **Fretboard** from the tuner or visit `/fretboard`. Select a string and fret to see its note, octave, and frequency. Matching note names can be highlighted across all octaves. The high string is at the top, and you can switch between 12 and 24 frets. Use the arrow keys to move between positions and Enter or Space to select. On smaller screens, scroll the neck horizontally. The fretboard and tuner share the saved tuning, including custom string notes.

Select **Chords** or **Scales**, then choose one of the 12 roots and a pattern. The explorer highlights its notes, outlines the roots, and lists the note names and degrees. For standard tuning or a tuning that preserves its string intervals, the C, A, G, E, and D selectors show pattern tones around each CAGED position. Choose **24 frets** to see positions repeat up the neck. Select any fret and use **Play** to hear that note as a reference tone.

In **Scales**, choose a tempo from 30 to 300 BPM and select **Play scale**. Playback starts at the lowest available root, or at a selected fret that belongs to the scale and shape. It ascends, descends through the available notes in a shape, then returns to the starting pitch. The current fret is highlighted. Every occurrence of the selected CAGED shape is visible, and **Playback span** chooses which one plays. Select another highlighted fret to jump there. Enable **Loop** before playing to repeat without doubling the starting pitch, or select **Stop scale** to end playback.

## Using the metronome

Open **Metronome** or visit `/metronome`. Set a quarter-note tempo of 30–300 BPM and choose a time signature. The denominator sets the click spacing, and eighth- and sixteenth-note subdivisions between quarter pulses are lighter. The first click of every bar is accented. Stop playback before changing tempo or meter.

## Using backing tracks

Open **Backing tracks** at `/backing-tracks` and sign in with a free account. Load an MP3 or WAV from your device. Use **Speed** for 0.5×–2× playback while preserving pitch. Enter the start and end in seconds, or use **Set start here** and **Set end here** at the current playhead. Turn on **Loop this section** to repeat that range. Audio files stay in the browser and are cleared from the player when you leave it or sign out.

## Run the backend locally

Use Python 3.12 or later and [uv](https://docs.astral.sh/uv/). From the repository root:

```sh
cd backend
uv sync --locked
uv run tortoise -c app.config.TORTOISE_ORM migrate
uv run uvicorn app.main:app --reload
```

Open [the API docs](http://127.0.0.1:8000/docs) or check [database readiness](http://127.0.0.1:8000/api/health). The backend defaults to `backend/tremolo.sqlite3`. For PostgreSQL, set `DATABASE_URL` in the root `.env` or hosting environment and run migrations before starting the API. After changing models, generate a migration with `uv run tortoise -c app.config.TORTOISE_ORM makemigrations` and commit it with the model changes.

The initial migration creates users and OAuth identities. Each user can link one identity per provider, and each provider identity belongs to one user. Provider tokens are unnecessary for sign-in and the schema stores only identity metadata. The Vercel tuner still runs independently of the API.

## Configure sign-in

Run the backend on port 8000 and `npm run dev` from the repository root. Open `http://127.0.0.1:5173`. Vite forwards `/api` to the local backend. In `.env`, set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `SPOTIFY_CLIENT_ID` for the providers you want to enable. Generate `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` separately by running `python -c "import secrets; print(secrets.token_urlsafe(48))"` twice.

Register these exact local callback URLs with the [Google OAuth web application](https://developers.google.com/identity/openid-connect/openid-connect) and [Spotify application](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri):

- Google `http://127.0.0.1:5173/api/auth/google/callback`
- Spotify `http://127.0.0.1:5173/api/auth/spotify/callback`

For production, set `APP_ORIGIN=https://ttremolo.vercel.app` and configure the provider credentials and JWT secrets in Vercel Production. Register the exact HTTPS callback URLs below. If Google OAuth is in Testing mode, add the Google accounts you plan to use to the consent screen’s test users. Spotify uses the client ID with PKCE. The local-file tuner remains standalone.

- Google `https://ttremolo.vercel.app/api/auth/google/callback`
- Spotify `https://ttremolo.vercel.app/api/auth/spotify/callback`

For Google Auth Platform branding, use the public [Terms of Service](https://ttremolo.vercel.app/tos) and [Privacy Policy](https://ttremolo.vercel.app/privacy-policy) URLs.

## Move the production database

Production uses a standard PostgreSQL `DATABASE_URL`, currently supplied by the Neon integration. Use a pooled TLS `DATABASE_URL` at runtime and a direct `DATABASE_URL_UNPOOLED` for schema migrations and backups. The application has no Neon-specific data APIs. To move to Supabase or another PostgreSQL host, create an empty target database and test a `pg_dump`/`pg_restore` to it. Preserve all Tremolo tables and migration history. For the cutover, pause writes, take a final backup, and restore it to the target. Point both Vercel Production connection variables at the target, deploy through GitHub, and verify `/api/health` and sign-in. Keep the source backup and connection available until the target is verified.

Tremolo issues its own JWTs, with a 10-minute access token and a rotating refresh token for a session that lasts up to 30 days. Both are kept in HttpOnly cookies. Sign-out and refresh-token reuse revoke the session. Profile settings show already-linked providers. Linking a provider requires a signed-in session and an explicit link request. Provider email is metadata and never merges accounts automatically.

The backend reads the current access level from the database. `0` is a guest, `1` is a signed-in free user, and `2` and above are reserved for paid plans. `-1` is an administrator and satisfies all authenticated levels. `require_level(-1)` protects admin-only routes. New accounts start at `1`.

Run `uv run python -m unittest discover -s tests -v` from `backend/` to verify the account flows against isolated SQLite databases and simulated providers.

## Project direction

- Future practice tools include sharing backing tracks and structured JSON tablature.
- Public tabs will be readable as a guest. Multiple arrangements can share a song, with rankings based on community ratings. Posting and rating require an account, and users cannot rate their own submissions. Tab content will have a common storage and display format.
- Async Redis can be added when a feature needs caching. Server secrets belong in a gitignored `.env` file.
- Paid tiers and token-consuming features will be enforced by the backend. Future work may include tab import normalization and guitar transcription from live or recorded audio, including preprocessing and guitar isolation where needed.

## Timing practice

Open **Timing** from the homepage and sign in with a free account. Play against the 4/4 click to see the time between each pick and the nearest beat. A pick within 25 ms counts as on beat. Audio processing stays in the browser. Use headphones to keep the click out of the microphone and adjust latency correction if readings are consistently offset.

## Tabs, account settings, and moderation

Guests can search `/tabs` by song and artist. Multiple submissions may share a song. Results rank by average rating and then rating count. Signed-in users can rate other users’ tabs from 1 to 5 and send reports with a reason. Members at level 2 or above can post and edit their own tabs. Administrators can post and edit any tab.

New arrangements use a versioned JSON score with tuning, capo, key, custom voicings, sections, and ordered blocks. Paste text into the importer and review the result before publishing. Use `[Intro]` for a heading on its own line, space-separated chords for a chord line, and inline `[Am]lyric` for lyrics attached to chords. Each section has a BPM and a pattern repeated each beat. Use D and U for strums, x for rests, or digits 1–6 to pick strings from high to low. The player uses synthesized guitar and estimates timing from columns in fingered tablature. Transpose changes chord labels and key, while supplied voicings and fingered tabs keep their original pitches. Existing plain-text tabs stay readable.

Use `/settings` to change your username, upload a profile picture, choose a theme, or manage the sign-in providers enabled for your account. New usernames use a provider-derived name plus a random suffix. Existing accounts can change theirs in Settings. The browser compresses pictures, and the API accepts re-encoded JPEGs up to 150 KB. One sign-in connection must remain attached.

Administrators can review reports, edit or delete tabs, suspend posting, rating, or reporting until a specified time, and ban accounts temporarily or permanently. A ban revokes existing sessions. Reports stay in the moderation record when a tab is removed. The API enforces these permissions and attaches shared database-backed request limits in production. Vercel publishes browser security headers.
