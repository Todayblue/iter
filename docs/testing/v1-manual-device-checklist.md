# Iter V1 Manual Device Acceptance Checklist

This checklist is the final microphone gate for V1. It is intentionally separate from Playwright: browser emulation can verify the shell and recovery seams, but it cannot provide evidence about microphone DSP quality.

## Before each device run

- Use the deployed HTTPS build.
- Start with a fresh browser permission decision and a quiet room.
- Use a clean, monophonic guitar note; do not use chords, double stops, harmonics, bends, or slides.
- Record the device, browser version, input choice, calibration result, and trial outcomes. Do not record raw microphone audio.

## Per-device flow

Run the flow on Desktop Chrome, iPhone Safari, and iPad Safari:

1. Open Iter over HTTPS and choose a key plus Thirds.
2. Start Practice, tap Enable microphone, allow permission, stay quiet for a beat, then play one clean note to complete calibration.
3. Confirm the status reaches `Ready` and the ii–V–I context is visible.
4. Use Hear Chord, then play the correct target. Confirm the answer is not judged during playback or the settle window.
5. Play a wrong stable note. Confirm the chromatic function label appears and the chord does not advance.
6. Play a correct stable note. Confirm Hit feedback appears and the next chord advances once without a manual Next action.
7. Repeat representative clean notes across the practical guitar range. Target at least 95% intended pitch-class classification and a valid Hit within 1 second after a clean stable note begins.
8. Test silence and representative room noise. Confirm neither creates a Hit.
9. Switch tabs or background the app. Confirm scoring pauses and explicit Resume/Retry Audio is required.
10. Disconnect/reconnect the input when practical. Confirm device-loss recovery is explicit and stale observations are not reused.
11. Stop the session, inspect local storage, and confirm it contains preferences/calibration metadata only—no raw audio or recording entry.

## Record evidence

For each device, keep a short test record with:

- device and browser version;
- input device and calibration state;
- number of clean-note trials, intended pitch-class count, and latency observations;
- wrong-note, silence/noise, Hear Chord isolation, interruption, and recovery results;
- local-storage/privacy inspection result.

Do not mark `V1 READY` from this checklist until all three first-class targets have recorded evidence and the automated gates in `docs/testing/v1-acceptance.md` are green.
