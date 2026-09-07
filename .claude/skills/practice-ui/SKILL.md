---
name: practice-ui
description: >
  Use when implementing, reviewing, or testing Iter practice screens, responsive desktop/iPhone/iPad UX, fretboard visualization, hints, calibration/status/error UI, accessibility, or pause/recovery presentation.
---

# Practice UI

Read `docs/specs/v1.0.md` and `CONTEXT.md` before changing product interaction.

- Treat desktop Chrome, iPhone Safari, and iPad Safari as first-class V1 layouts.
- Keep the start screen minimal: key, Third/Seventh selector, Start Practice, audio status, and Settings.
- During practice, show chord/transition context and Target Function but never reveal the answer note name.
- Keep the fretboard hidden by default. Render it as responsive SVG; V1 covers frets 0-12.
- A Hint may show all target fretboard positions without exposing the note name.
- Make Hear First visible enough to encourage inner hearing without blocking the player.
- Wrong feedback reports harmonic function and invites retry; correct feedback is brief and does not require a manual Next action.
- Audio errors/interruption must present explicit Retry/Resume/Recalibrate actions and make it obvious that scoring is paused.
- Preserve keyboard and screen-reader semantics. Do not rely on color alone for audio/answer status.
- Keep UI presentation state separate from XState-owned practice/audio workflow state.
