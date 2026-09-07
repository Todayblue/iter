---
name: music-domain
description: >
  Use when implementing, reviewing, or testing Iter music-theory logic: pitch classes, intervals, chords, major ii-V-I progressions, Third/Seventh guide tones, wrong-function labels, target-note calculation, or fretboard mapping.
---

# Music Domain

Read `CONTEXT.md` and the relevant V1 spec section before changing domain behavior.

- Keep this logic pure TypeScript under `app/music`; do not import React, Web Audio, Tone.js, browser storage, or XState.
- Wrap Tonal behind Iter-owned functions/types rather than leaking Tonal calls throughout the app.
- V1 Target Functions are Third and Seventh only.
- Treat a target answer as a pitch class, not a fixed octave, string, fret, or note spelling shown to the player.
- Major ii-V-I is the only V1 progression family.
- Wrong-answer labels are chromatic functions relative to the current chord root: R, b2, 2, b3, 3, 4, b5, 5, b6, 6, b7, 7.
- Fretboard hints may map a target to all positions from frets 0-12 but must not change correctness semantics.
- Prefer explicit domain types and deterministic unit tests for every theory transformation.
