---
name: verify-v1
description: >
  Use when verifying, reviewing release readiness, or designing regression tests for Iter V1 across music logic, practice machines, pitch/stability fixtures, browser flows, privacy, and real-device microphone acceptance.
---

# Verify V1

Use `docs/testing/v1-acceptance.md` as the release authority.

- Match the verification layer to the behavior: music/practice logic with unit tests, detector/stability with deterministic fixtures, product flow with browser tests, and actual microphone quality with real devices.
- Never report V1 ready from unit tests or Playwright alone.
- Require first-class real-device evidence on desktop Chrome, iPhone Safari, and iPad Safari.
- Preserve the acceptance targets: clean stable-note classification >=95% in the agreed protocol, valid Hit within 1 second, wrong Stable Note never advances, silence/noise never creates Hit.
- Verify audio interruption/recovery and ensure Hear Chord playback cannot satisfy the answer.
- Verify raw microphone audio has no upload, recording, or persistence path.
- When a broad gate fails, a later focused pass does not make the broad gate green; fix the cause and rerun the required gate.
- Review the actual Git diff and classify unrelated changes before declaring readiness.
