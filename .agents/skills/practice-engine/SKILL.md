---
name: practice-engine
description: >
  Use when implementing, reviewing, or testing Iter exercise/session behavior, XState machines, prompt progression, answer advancement, Hear First/Hear Chord flow, pause/resume, retries, or audio-failure transitions.
---

# Practice Engine

Read `CONTEXT.md` and `docs/specs/v1.0.md` before changing workflow behavior.

- Put durable exercise workflow under `app/practice` and model it with XState.
- React components may render machine state and dispatch events; do not duplicate machine truth with ad-hoc booleans.
- Judge answers only from Stable Note domain events.
- A Wrong Attempt never advances. A Hit advances exactly once after the configured success feedback interval.
- Keep Third and Seventh sessions separate in V1.
- Preserve major ii-V-I ordering and transition context.
- `Hear Chord` pauses validation and resumes only after playback plus the configured settle period.
- Audio interruption or loss pauses/fails closed. Never introduce a manual-next bypass for V1.
- Make transitions deterministic and unit-test state/event combinations rather than relying on rendered UI tests alone.
