# Iter

**Find your way through music.**

Iter is a browser-based musicianship trainer for guitarists. It helps players hear, find, and connect chord thirds and sevenths through major ii–V–I progressions, using a real guitar as the input.

[Open Iter](https://iter-pi.vercel.app/) · [Architecture](ARCHITECTURE.md) · [V1 Specification](docs/specs/v1.0.md)

## How it works

1. Choose a key and practice either thirds or sevenths.
2. Listen to the harmonic context and imagine the target note.
3. Play a note on your guitar. Iter listens through your microphone.
4. Get feedback and advance automatically when a stable note matches the target.

## Features

- Major ii–V–I transition drills in all 12 keys.
- Real-time, monophonic guitar pitch detection and stable-note validation.
- Optional chord playback and responsive SVG fretboard hints.
- Separate third and seventh practice sessions, with immediate feedback on wrong notes.
- Local-first audio processing and preferences. Microphone audio is never uploaded, saved, or recorded.

## Architecture

Iter separates its music domain, audio processing, practice workflow, and UI so each can evolve independently.

```text
Microphone
    |
AudioWorklet -> Pitch detector -> Stable Note detector
                                       |
Music core ------------------> Practice engine (XState)
                                       |
                                  React UI
```

- **Music core** (`app/music`): pure TypeScript functions for pitches, intervals, chords, progressions, and fretboard mapping.
- **Practice engine** (`app/practice`): XState machines own session state, answer validation, feedback, and progression.
- **Audio** (`app/audio`): browser audio adapters, a YIN-style monophonic pitch detector, stability filtering, and playback isolation.
- **Fretboard** (`app/fretboard`): responsive SVG visualization driven by the music domain.
- **Persistence** (`app/persistence`): local preferences and calibration metadata; no backend or raw audio storage in V1.

Raw pitch frames do not advance an exercise. Only a validated Stable Note is evaluated, and wrong notes, silence, and audio interruptions must not advance the session.

## Tech stack

| Area | Technology |
| --- | --- |
| Client | React 19, TypeScript, React Router 8 (SPA), Vite 8 |
| UI | Tailwind CSS 4, shadcn/ui, SVG |
| State & music | XState 5, Tonal, Tone.js |
| Audio | Web Audio API, AudioWorklet |
| Testing | Vitest, Testing Library, Playwright |

## Getting started

**Prerequisites:** Node.js 24.20.x and pnpm 11.1.2.

```bash
pnpm install
pnpm dev
```

Open `http://localhost:5173` and allow microphone access when prompted.

To create a production build:

```bash
pnpm build
```

The SPA build is generated in `build/client/`.

## Verification

```bash
pnpm verify
pnpm test:e2e
```

`pnpm verify` runs the agent-skill consistency check, TypeScript checks, unit tests, and production build.

Playwright covers browser-facing behavior, but real-device microphone acceptance is a separate release gate. Desktop Chrome, iPhone Safari, and iPad Safari are the first-class V1 targets; V1 is designed for clean, monophonic guitar notes, not polyphonic transcription.

See the [acceptance strategy](docs/testing/v1-acceptance.md) for the required automated and real-device checks.

## Project documentation

- [Domain context](CONTEXT.md) — vocabulary and product invariants.
- [V1 product specification](docs/specs/v1.0.md) — detailed behavior and scope.
- [Architecture](ARCHITECTURE.md) — module boundaries and dependency direction.
- [Acceptance strategy](docs/testing/v1-acceptance.md) — verification requirements.
- [Agent guide](AGENTS.md) — repository rules and development workflow.

## Development workflow

Project-specific agent skills are maintained in `agent-skills/` and mirrored to Codex and Claude:

```bash
pnpm agent:sync
pnpm agent:check
```

The React Router scaffold skill remains canonical under `.agents/skills/react-router` and is mirrored to Claude by the sync script.

Review the Git diff and required verification evidence before committing. Commit and push remain separate, explicit approval gates.
