# Iter Architecture

## Runtime

- Node 24.20.x
- pnpm 11.1.2
- React 19 + React Router 8 Framework Mode
- SPA mode (`ssr: false`)
- Vite 8 + Tailwind CSS 4 + shadcn/ui

## Module boundaries

```text
React UI
   |
Practice Engine
 /             \
Music Core     Audio Port
   |              |
 Tonal       Web Audio / AudioWorklet
                  |
             Pitch Detector
                  |
             Stable Note
```

### `app/music`
Pure TypeScript music-domain functions: notes, pitch classes, intervals, chords, major ii-V-I generation, guide-tone targets, and fretboard mapping. Tonal is wrapped here rather than imported throughout the UI.

### `app/practice`
XState machines and pure exercise/session logic. Receives domain events such as Stable Note, audio unavailable, pause/resume, hint, and stop. It owns advancement rules; React does not.

### `app/audio`
Browser audio adapters: `getUserMedia`, device selection, calibration, AudioWorklet communication, pitch detection, confidence/stability policy, interruption/recovery, and output-validation isolation.

Conceptual input path:

```text
MediaDevices.getUserMedia
  -> MediaStreamAudioSourceNode
  -> AudioWorklet
  -> PitchDetector
  -> StableNoteDetector
  -> practice-domain event
```

The first detector implementation is a TypeScript YIN-style monophonic detector behind a replaceable interface.

### `app/fretboard`
Responsive SVG fretboard visualization and target-position mapping. It consumes music-domain results but does not decide exercise correctness.

### `app/persistence`
Local preference storage only in V1. Keep an interface boundary so IndexedDB/cloud sync can be introduced later without changing practice logic.

### `app/routes`
React Router route composition and screen-level UI.

## Audio output

Tone.js is for controlled output such as Hear Chord and future metronome/backing playback. While output is active, answer validation pauses and resumes only after an empirically tuned settle period.

## State ownership

XState owns practice/audio/calibration workflows. React owns presentation state only. Raw DSP frames must not be pushed through React state.

## Privacy

Microphone processing is local. Raw audio is not uploaded, persisted, or recorded. V1 may persist non-sensitive preferences and calibration metadata locally.

## Growth path

- V1: local-only SPA.
- Later local history: IndexedDB/Dexie behind persistence port.
- Later accounts/cloud sync: server/API layer and query cache behind existing domain boundaries.
- Native escape hatch: Capacitor/custom native audio adapter if first-class browser targets expose an unsolved audio limitation.
