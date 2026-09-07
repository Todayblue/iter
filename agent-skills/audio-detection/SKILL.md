---
name: audio-detection
description: >
  Use when implementing, debugging, reviewing, or testing Iter microphone input, calibration, device selection, Web Audio, AudioWorklet, pitch detection, Stable Note detection, interruption/recovery, or audio privacy behavior.
---

# Audio Detection

Read `ARCHITECTURE.md`, `docs/specs/v1.0.md`, and `docs/testing/v1-acceptance.md` before changing audio behavior.

- Keep the input path behind an Iter-owned audio port under `app/audio`.
- Process DSP outside React render loops: getUserMedia -> AudioWorklet -> pitch candidate -> Stable Note.
- Start with a replaceable TypeScript YIN-style monophonic detector; do not couple practice logic to its implementation.
- V1 guarantees clean monophonic guitar notes only. Do not claim chord, double-stop, harmonic, bend, slide, or polyphonic support.
- Require confidence/stability before emitting Stable Note; raw pitch frames are never answers.
- Calibration must distinguish Ready, Too quiet, Clipping, and Too noisy.
- Device loss, suspended audio, and mobile interruption pause/fail closed and require explicit recovery.
- Keep Tone.js/output playback isolated from answer validation; validation is paused during Hear Chord and its settle period.
- Never upload, save, or record raw microphone audio.
- Use deterministic fixtures for automated detector/stability tests and real-device evidence for release acceptance.
