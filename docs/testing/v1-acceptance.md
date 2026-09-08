# Iter V1 Acceptance Strategy

## Release targets

First-class acceptance must include real-device/browser evidence for:

- Desktop Chrome.
- iPhone Safari.
- iPad Safari.

Playwright/WebKit emulation is useful automation but does not replace real-device microphone acceptance.

Use [the manual device checklist](./v1-manual-device-checklist.md) to capture the required Desktop Chrome, iPhone Safari, and iPad Safari evidence without recording raw microphone audio.

## Automated layers

### Music Core — unit

Verify pitch-class normalization, chord/interval functions, major ii-V-I generation, Third/Seventh targets, chromatic wrong-function labels, and fretboard target mapping.

### Practice Engine — unit

Verify state-machine behavior including:

- Third/Seventh session separation.
- Transition progression order.
- Stable Note-only judgment.
- Wrong Attempt never advances.
- Hit advances exactly once.
- Hear Chord pauses validation.
- Audio interruption/failure pauses or fails closed.
- Resume does not reuse stale observations.

### Pitch detector — deterministic fixtures

Use generated/recorded deterministic clean monophonic frames rather than live microphone input for automated detector regressions. Test in-range guitar frequencies, silence, low confidence, noise, and near-boundary pitch cases.

### Stable Note detector — deterministic fixtures

Test candidate stability, confidence rejection, note changes, silence reset, false-hit prevention, and timing boundaries.

### Browser — Playwright

Verify routing/startup, responsive critical UI, permission/error presentation with browser-controlled seams, keyboard accessibility, and the non-audio practice shell. Browser automation must not claim microphone DSP quality.

## Real-device audio acceptance

For representative clean notes across the practical guitar range on each first-class target:

- At least 95% of clean stable-note trials are classified as the intended pitch class in the agreed fixture/manual protocol.
- A valid target Hit is surfaced within 1 second after a clean stable note begins.
- A wrong Stable Note never auto-advances.
- Silence and representative background noise never produce a Hit.
- Audio interruption pauses practice and requires explicit resume/recovery.
- `Hear Chord` playback cannot be accepted as the player's answer.

These are initial product acceptance targets, not claims about industry-standard detector accuracy. Tune detector thresholds only from measured device evidence.

## Privacy acceptance

- No raw audio upload endpoint or recording path exists in V1.
- Local storage contains preferences/calibration metadata only, not raw microphone audio.

## Completion rule

`V1 READY` requires green relevant unit/browser gates plus recorded real-device evidence for all first-class targets. Passing unit tests alone is never sufficient.
