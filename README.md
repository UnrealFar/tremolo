# Tremolo

Tremolo is a free browser-based guitar tuner. It accepts input from a microphone or a compatible USB audio interface, measures pitch in real time, and works without an account. Audio capture, pitch detection, and reference tones run entirely in the browser. The first release can be hosted as static files.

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

Import the Git repository into Vercel and use its root as the project directory. The included `vercel.json` selects Vite, runs `npm run build:web`, and publishes `dist/`. The hosted build uses separate browser assets. The tuner needs no environment variables to deploy through the Git integration. [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite)

The gitignored `.env` is for local values. Copy `.env.example` to `.env` on a fresh checkout if you need it. `VERCEL_TOKEN`, `VERCEL_ORG_ID`, and `VERCEL_PROJECT_ID` are optional values for authenticated CLI or CI workflows. The Google, Spotify, and JWT entries are reserved for the future authentication backend. Add those values to the backend environment when it exists and keep secret names free of the `VITE_` prefix, which exposes values to the browser bundle. [Vite environment variables](https://vite.dev/guide/env-and-mode)

## Using the tuner

1. Select **Start listening** and allow microphone access when prompted. To change devices, open **Audio input** below the string buttons. An audio interface appears there when your browser exposes it. If the interface reports multiple channels, choose the channel your guitar is plugged into.
2. Choose a tuning. Standard (E2 A2 D3 G3 B3 E4) is the initial preset. Use Custom to edit all six target notes. The chosen tuning and custom notes are saved on this browser.
3. Pluck one string. **Auto** finds the closest string in your tuning, **Manual** measures against the string you select, and **Chromatic** measures against the nearest semitone. The monitor shows the detected note and frequency, target note, and signed offset in cents. It marks readings within 3 cents of the target as in tune. When the sound fades, **Last note held** keeps the reading visible until a new stable pitch is detected or you stop listening. The reference is A4 at 440 Hz.
4. Use the play button to hear the target note. Pitch readings pause briefly while the reference plays.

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

## Project direction

- Future practice tools include an interactive fretboard, chords and scales, a metronome, timing feedback, and user-uploaded backing tracks.
- Public tabs will be readable as a guest. Multiple arrangements can share a song, with rankings based on community ratings. Posting and rating require an account, and users cannot rate their own submissions. Tab content will have a common storage and display format.
- Async Redis can be added when a feature needs caching. Server secrets belong in a gitignored `.env` file.
- Accounts will use short-lived JWT access tokens and rotating JWT refresh tokens. Google and Spotify are the initial sign-in providers. A signed-in user can link another supported provider from profile settings. Settings show providers already linked, including the provider used to create the account. Each Tremolo account can link one identity per provider, and each provider identity belongs to one Tremolo account. Spotify serves as a sign-in provider initially.
- Paid tiers and token-consuming features will be enforced by the backend. Future work may include tab import normalization and guitar transcription from live or recorded audio, including preprocessing and guitar isolation where needed.
