# AGENTS.md

## Project: Tremolo

Tremolo is a web-based toolkit for guitarists. Its goal is to bring together practical guitar utilities, music theory tools, and eventually more advanced practice and audio-analysis features.

This file contains persistent project context and instructions for AI coding agents working in this repository. Treat it as the default guidance across sessions.

---

## 1. How to work on this project

- **Inspect before changing.** Read the relevant source files, existing architecture, configuration, and Git state before making changes. Do not assume the repository matches an earlier conversation or plan.
- **Preserve working functionality.** Avoid unnecessary rewrites, broad refactors, or replacing existing implementations just to introduce a preferred pattern.
- **Understand the change first.** For non-trivial work, identify the affected components, dependencies, data flow, and potential regressions before implementing.
- **Keep changes focused.** Implement the requested feature or fix without introducing unrelated features, dependencies, or architectural complexity.
- **Verify your work.** Run the relevant tests, builds, type checks, and other available validation commands. Inspect the results and fix regressions before declaring completion.
- **Be transparent.** Report what changed, what was tested, what passed or failed, and anything that still requires manual configuration or verification.
- **Ask when a decision matters.** Do not silently make significant product, security, infrastructure, or data-model decisions when the requirements are ambiguous. Make reasonable low-impact decisions independently.
- **Do not claim success prematurely.** A successful build does not prove that a feature works correctly in a browser or on a real device.

## 2. Product principles

- Build a useful guitar toolkit, not an AI product for its own sake.
- Prefer reliable, responsive, lightweight implementations over unnecessary complexity.
- Keep free, non-AI guitar utilities accessible without requiring an account.
- Do not send live microphone samples to the backend for features that can process audio locally.
- Keep the architecture open to future AI and audio-processing features, but do not implement speculative infrastructure before it is needed.
- Prioritize usability. Important controls and information should be discoverable without unnecessary scrolling or confusing interactions.
- Support normal microphones and audio interfaces where applicable.
- Make the interface work well on desktop and mobile.

## 3. Product scope and roadmap

### Core toolkit

The initial product is a guitar toolkit. Its features include:

- Real-time chromatic guitar tuner.
- Interactive guitar fretboard.
- Chord and scale explorer.
- Practice utilities such as a metronome and backing-track playback.
- Future timing and practice feedback.

The first release started with the tuner. The chord and scale explorer is a subsequent feature.

### Tuner requirements

- Chromatic tuning with note name, detected frequency, and cents deviation.
- Standard guitar tuning by default.
- Support for common alternate tunings, including Drop D, and user-defined tunings.
- Allow string selection as well as automatic note detection.
- Process microphone input locally in the browser. Do not stream raw audio to the backend for ordinary tuning.
- Handle noisy input and unstable pitch detection carefully. Avoid displaying misleading transient notes.
- Keep the last useful note visible long enough to read; do not make the display disappear immediately when detection becomes unstable.
- Support both built-in microphones and audio-interface inputs where browser capabilities permit.
- Keep the interface clear and usable on phones.

### Fretboard, chords, and scales

- Reuse the interactive fretboard across relevant features instead of creating separate, inconsistent fretboard implementations.
- Allow users to select a root note and a chord or scale, then highlight the corresponding notes.
- Allow users to play individual notes from the fretboard through an appropriate playback control.
- The scale explorer should be extensible to multiple keys, scale families, and fingering patterns, including CAGED shapes.
- Use the referenced scale-machine experience as inspiration for functionality and breadth, not as a reason to copy its implementation or content.
- Keep music-theory data and presentation logic maintainable as the catalogue grows.

### Future features

These are longer-term possibilities, not requirements to implement immediately:

- Metronome, backing tracks, looping, playback-speed control, and timing feedback.
- User-uploaded backing tracks.
- Public tablature library with submissions, ratings, search, and duplicate handling.
- Importing and normalizing tab text from external sources into a Tremolo format.
- Audio uploads, including WAV, MP3, and MP4.
- Audio preprocessing, noise reduction, segmentation, and guitar-source isolation.
- AI-assisted transcription and tab generation.
- Possible music-service integrations.

Do not build these features or their infrastructure prematurely. Implement them when explicitly requested.

---

## 4. Authentication and authorization

### Authentication providers

- Google OAuth is the initial sign-in provider.
- Spotify OAuth was considered but is deferred. Do not implement Spotify authentication or integration unless explicitly requested.
- The system should be extensible to additional providers such as GitHub and Facebook.
- One Tremolo account may link multiple providers.
- A Tremolo account may link at most one identity from each provider.
- An external provider identity may belong to only one Tremolo account.
- Do not automatically merge accounts because their email addresses match.
- Linking another provider must happen from an authenticated Tremolo account.
- If a provider is already linked, the profile settings should display that state appropriately.

### Identity data model

The intended conceptual model is:

**User**
- id
- username
- display_name
- email
- avatar
- created_at
- updated_at

**OAuthIdentity**
- id
- user_id (foreign key)
- provider
- provider_user_id
- provider_email
- access_token (nullable)
- refresh_token (nullable)
- token_expires_at (nullable)
- created_at

Enforce these uniqueness rules at the database level:

- UNIQUE(provider, provider_user_id)
- UNIQUE(user_id, provider)

Adapt the model to the existing implementation where appropriate rather than blindly recreating it.

### Tokens and security

- Use JWT access and refresh tokens as the selected authentication approach.
- Keep token handling, validation, expiry, and refresh logic centralized.
- Protect refresh tokens and other credentials appropriately.
- Never expose OAuth client secrets, signing keys, database credentials, or other secrets in frontend code, logs, commits, or responses.
- Validate authentication and authorization on the backend. Frontend visibility alone