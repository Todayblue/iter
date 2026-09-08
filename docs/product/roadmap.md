# Iter Product Roadmap

## V1.0 — Foundation and target hearing

Status: Released as `v1.0.0` on 2026-09-08. See `docs/releases/v1.0.0.md` for closeout evidence.

Goal: let a guitarist hear, find, and play 3rds or 7ths through a major ii-V-I while Iter listens and checks the answer.

- Choose key from all 12 keys.
- Choose Third or Seventh for the session.
- Major ii-V-I loop.
- Find drill and single-transition context.
- Hear First prompt; optional Hear Chord playback.
- Microphone permission, device selection, calibration, stable-note detection, Hit/Wrong feedback, and correct-note auto advance.
- Fretboard hidden by default; optional 0-12 fret hint without note-name reveal.
- Local-only preferences.
- Responsive first-class support for desktop Chrome, iPhone Safari, and iPad Safari.

## V1.1 — Guide Path

Turn guide tones into register-aware voice-leading practice. The detailed release contract lives in `docs/specs/v1.1.md`.

- Add a dedicated Guide Path mode alongside Thirds and Sevenths.
- Practice `7 -> 3 -> 7` or `3 -> 7 -> 3` through major ii-V-I.
- Judge the nearest target in the register the player actually established on guitar.
- Add progressive Ear / Guided / Beginner assistance, Hear Transition playback, and post-answer theory feedback.
- Keep audio failure/recovery fail closed and retain V1 Thirds/Sevenths regression behavior.
- Keep V1.1 local-only: no accounts, cloud history, or raw-audio storage.

## V1.2 — Constraints

Increase fretboard fluency without changing the audio core.

- Fret-range / position constraints.
- Position-focused sessions.
- Random-key practice.

## V2 — Musical improvisation

Build from target-note fluency toward phrase construction.

- Time/metronome and backing harmony.
- Motif development.
- Call and response.
- Phrasing constraints.
- Transcription/listening exercises.
- Practice history and adaptive recommendations where evidence justifies them.

## Explicit non-goals for V1

- Full scale/mode curriculum.
- Polyphonic transcription.
- Chord/double-stop recognition.
- Guitar tuner.
- Accounts/cloud sync.
- Offline/PWA requirement.
- Android as a first-class release gate.
