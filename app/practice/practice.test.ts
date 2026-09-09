import { createActor } from "xstate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { keyFromName, majorIiVOne } from "../music";
import type { StableNote } from "../audio";
import { createPracticeMachine, judgeStableNote } from "./index";

function stableNote(pitchClass: number, id = 1): StableNote {
  return {
    id,
    pitchClass: pitchClass as StableNote["pitchClass"],
    frequency: 220,
    confidence: 0.95,
    timestamp: id * 40,
  };
}

function stableMidi(midi: number, id: number): StableNote {
  return {
    id,
    pitchClass: ((midi % 12) + 12) % 12 as StableNote["pitchClass"],
    frequency: 440 * 2 ** ((midi - 69) / 12),
    confidence: 0.95,
    timestamp: id * 40,
  };
}

describe("Iter practice engine", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("judges Stable Notes by pitch class and exposes a wrong harmonic label", () => {
    const chord = majorIiVOne(keyFromName("C")).chords[0];
    expect(judgeStableNote(chord, "third", 5)).toEqual({ kind: "hit" });
    expect(judgeStableNote(chord, "third", 0)).toEqual({ kind: "wrong", label: "b7" });
  });

  it("never advances on a wrong Stable Note and advances one time on a Hit", () => {
    vi.useFakeTimers();
    const actor = createActor(
      createPracticeMachine({ key: keyFromName("C"), targetFunction: "third", successFeedbackMs: 100 }),
    ).start();
    actor.send({ type: "START" });
    expect(actor.getSnapshot().matches("listening")).toBe(true);

    actor.send({ type: "STABLE_NOTE", note: stableNote(0) });
    expect(actor.getSnapshot().matches("listening")).toBe(true);
    expect(actor.getSnapshot().context.chordIndex).toBe(1);
    expect(actor.getSnapshot().context.feedback).toMatchObject({ kind: "wrong", label: "4" });

    const hit = stableNote(11, 2);
    actor.send({ type: "STABLE_NOTE", note: hit });
    expect(actor.getSnapshot().matches("hitFeedback")).toBe(true);
    expect(actor.getSnapshot().context.chordIndex).toBe(1);
    actor.send({ type: "STABLE_NOTE", note: hit });
    expect(actor.getSnapshot().context.chordIndex).toBe(1);

    vi.advanceTimersByTime(99);
    expect(actor.getSnapshot().context.chordIndex).toBe(1);
    expect(actor.getSnapshot().matches("hitFeedback")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(actor.getSnapshot().matches("listening")).toBe(true);
    expect(actor.getSnapshot().context.chordIndex).toBe(2);
    actor.stop();
  });

  it("keeps Third and Seventh sessions separate while cycling V-I-ii", () => {
    vi.useFakeTimers();
    const thirdActor = createActor(
      createPracticeMachine({ key: keyFromName("C"), targetFunction: "third", successFeedbackMs: 10 }),
    ).start();
    thirdActor.send({ type: "START" });
    expect(thirdActor.getSnapshot().context.chordIndex).toBe(1);

    for (const [pitchClass, expectedIndex] of [[11, 2], [4, 0], [5, 1]] as const) {
      thirdActor.send({ type: "STABLE_NOTE", note: stableNote(pitchClass, expectedIndex + 10) });
      expect(thirdActor.getSnapshot().matches("hitFeedback")).toBe(true);
      vi.advanceTimersByTime(10);
      expect(thirdActor.getSnapshot().context.chordIndex).toBe(expectedIndex);
    }
    thirdActor.stop();

    const seventhActor = createActor(
      createPracticeMachine({ key: keyFromName("C"), targetFunction: "seventh", successFeedbackMs: 10 }),
    ).start();
    seventhActor.send({ type: "START" });
    seventhActor.send({ type: "STABLE_NOTE", note: stableNote(11, 20) });
    expect(seventhActor.getSnapshot().context.feedback.kind).toBe("wrong");
    expect(seventhActor.getSnapshot().context.chordIndex).toBe(1);
    seventhActor.send({ type: "STABLE_NOTE", note: stableNote(5, 21) });
    expect(seventhActor.getSnapshot().matches("hitFeedback")).toBe(true);
    seventhActor.stop();
  });

  it("uses the shared classic hint ladder without making V1 scoring register-aware", () => {
    const actor = createActor(createPracticeMachine({
      key: keyFromName("C"),
      practiceMode: "thirds",
    })).start();
    actor.send({ type: "START" });
    actor.send({ type: "REQUEST_HINT" });
    actor.send({ type: "REQUEST_HINT" });
    actor.send({ type: "REQUEST_HINT" });
    expect(actor.getSnapshot().context.hintLevel).toBe(3);
    actor.send({ type: "STABLE_NOTE", note: stableNote(11, 4) });
    expect(actor.getSnapshot().matches("hitFeedback")).toBe(true);
    actor.stop();
  });

  it("pauses validation during Hear Chord and settles before listening", () => {
    vi.useFakeTimers();
    const actor = createActor(
      createPracticeMachine({ key: keyFromName("C"), targetFunction: "third", hearSettleMs: 120 }),
    ).start();
    actor.send({ type: "START" });
    actor.send({ type: "HEAR_CHORD" });
    expect(actor.getSnapshot().matches("hearingChord")).toBe(true);
    actor.send({ type: "STABLE_NOTE", note: stableNote(5) });
    expect(actor.getSnapshot().matches("hearingChord")).toBe(true);
    expect(actor.getSnapshot().context.chordIndex).toBe(1);

    actor.send({ type: "HEAR_CHORD_ENDED" });
    expect(actor.getSnapshot().matches("settling")).toBe(true);
    vi.advanceTimersByTime(119);
    expect(actor.getSnapshot().matches("settling")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(actor.getSnapshot().matches("listening")).toBe(true);
    actor.stop();
  });

  it("fails closed on interruption and requires an explicit audio recovery", () => {
    const actor = createActor(createPracticeMachine({ key: keyFromName("C"), targetFunction: "seventh" })).start();
    actor.send({ type: "START" });
    actor.send({ type: "AUDIO_INTERRUPTED", message: "Tab switched." });
    expect(actor.getSnapshot().matches("paused")).toBe(true);
    actor.send({ type: "STABLE_NOTE", note: stableNote(0) });
    expect(actor.getSnapshot().matches("paused")).toBe(true);
    actor.send({ type: "AUDIO_RECOVERED" });
    expect(actor.getSnapshot().matches("listening")).toBe(true);
    actor.stop();
  });

  it("runs Guide Path as anchor -> ii/V -> V/I -> fresh anchor", () => {
    vi.useFakeTimers();
    const actor = createActor(createPracticeMachine({
      key: keyFromName("C"),
      mode: "guide-path",
      guidePathStart: "seventh",
      successFeedbackMs: 100,
    })).start();

    actor.send({ type: "START" });
    expect(actor.getSnapshot().matches("guideAnchor")).toBe(true);
    actor.send({ type: "STABLE_NOTE", note: stableMidi(60, 1) });
    expect(actor.getSnapshot().matches("guideTransition")).toBe(true);
    expect(actor.getSnapshot().context.guideStep).toBe("ii->V");
    expect(actor.getSnapshot().context.anchorMidi).toBe(60);
    expect(actor.getSnapshot().context.expectedMidi).toBe(59);

    actor.send({ type: "STABLE_NOTE", note: stableMidi(59, 2) });
    expect(actor.getSnapshot().matches("guideHitFeedback")).toBe(true);
    expect(actor.getSnapshot().context.feedback).toMatchObject({
      kind: "path-hit",
      sourceMidi: 60,
      targetMidi: 59,
      movementLabel: "Down 1 semitone",
      sourceFunctionLabel: "7th",
      targetFunctionLabel: "3rd",
      targetNoteName: "B",
    });
    vi.advanceTimersByTime(100);
    expect(actor.getSnapshot().context.guideStep).toBe("V->I");
    expect(actor.getSnapshot().context.sourceMidi).toBe(59);

    actor.send({ type: "STABLE_NOTE", note: stableMidi(59, 3) });
    expect(actor.getSnapshot().matches("guideHitFeedback")).toBe(true);
    vi.advanceTimersByTime(100);
    expect(actor.getSnapshot().matches("guideAnchor")).toBe(true);
    expect(actor.getSnapshot().context.round).toBe(2);
    expect(actor.getSnapshot().context.anchor).toBeNull();
    actor.stop();
  });

  it("honors the fixed 3 -> 7 -> 3 path, including its common-tone first step", () => {
    vi.useFakeTimers();
    const actor = createActor(createPracticeMachine({
      key: keyFromName("C"),
      practiceMode: "guide-path",
      guidePathStartFunction: "third",
      successFeedbackMs: 10,
    })).start();
    actor.send({ type: "START" });
    actor.send({ type: "STABLE_NOTE", note: stableMidi(65, 60) });
    expect(actor.getSnapshot().context.guideStep).toBe("ii->V");
    expect(actor.getSnapshot().context.expectedMidi).toBe(65);
    actor.send({ type: "STABLE_NOTE", note: stableMidi(65, 61) });
    expect(actor.getSnapshot().context.feedback).toMatchObject({
      kind: "path-hit",
      movementLabel: "Same note",
    });
    vi.advanceTimersByTime(10);
    expect(actor.getSnapshot().context.guideStep).toBe("V->I");
    expect(actor.getSnapshot().context.expectedMidi).toBe(64);
    actor.stop();
  });

  it("requires a fresh Stable Note id for common-tone transitions", () => {
    vi.useFakeTimers();
    const actor = createActor(createPracticeMachine({
      key: keyFromName("C"),
      practiceMode: "guide-path",
      guidePathStart: "seventh",
      successFeedbackMs: 10,
    })).start();
    actor.send({ type: "START" });
    actor.send({ type: "STABLE_NOTE", note: stableMidi(60, 10) });
    actor.send({ type: "STABLE_NOTE", note: stableMidi(59, 11) });
    vi.advanceTimersByTime(10);
    expect(actor.getSnapshot().context.expectedMidi).toBe(59);

    // The source is the same MIDI note as the destination, but this is the
    // original Stable Note event and must not score again.
    actor.send({ type: "STABLE_NOTE", note: stableMidi(59, 11) });
    expect(actor.getSnapshot().matches("guideTransition")).toBe(true);
    expect(actor.getSnapshot().context.feedback.kind).toBe("none");
    actor.send({ type: "STABLE_NOTE", note: stableMidi(59, 12) });
    expect(actor.getSnapshot().matches("guideHitFeedback")).toBe(true);
    actor.stop();
  });

  it("does not advance or replace the source on a right-register/wrong-path attempt", () => {
    const actor = createActor(createPracticeMachine({
      key: keyFromName("C"),
      practiceMode: "guide-path",
      guidePathStart: "seventh",
    })).start();
    actor.send({ type: "START" });
    actor.send({ type: "STABLE_NOTE", note: stableMidi(60, 20) });
    actor.send({ type: "STABLE_NOTE", note: stableMidi(71, 21) });
    expect(actor.getSnapshot().matches("guideTransition")).toBe(true);
    expect(actor.getSnapshot().context.feedback).toMatchObject({
      kind: "wrong-register",
      label: "Right target, wrong path",
    });
    expect(actor.getSnapshot().context.sourceMidi).toBe(60);
    expect(actor.getSnapshot().context.currentTransitionIndex).toBe(0);
    actor.stop();
  });

  it("does not advance on a harmonic-wrong Guide Path attempt", () => {
    const actor = createActor(createPracticeMachine({
      key: keyFromName("C"),
      practiceMode: "guide-path",
      guidePathStart: "seventh",
    })).start();
    actor.send({ type: "START" });
    actor.send({ type: "STABLE_NOTE", note: stableMidi(60, 30) });
    actor.send({ type: "STABLE_NOTE", note: stableMidi(60, 31) });

    expect(actor.getSnapshot().matches("guideTransition")).toBe(true);
    expect(actor.getSnapshot().context.feedback).toMatchObject({
      kind: "harmonic-wrong",
      label: "4",
    });
    expect(actor.getSnapshot().context.sourceMidi).toBe(60);
    expect(actor.getSnapshot().context.currentTransitionIndex).toBe(0);
    actor.stop();
  });

  it("rejects an anchor whose exact two-step path cannot fit frets 0–12", () => {
    const actor = createActor(createPracticeMachine({
      key: keyFromName("E"),
      practiceMode: "guide-path",
      guidePathStart: "seventh",
    })).start();
    actor.send({ type: "START" });
    actor.send({ type: "STABLE_NOTE", note: stableMidi(40, 25) });
    expect(actor.getSnapshot().matches("guideAnchor")).toBe(true);
    expect(actor.getSnapshot().context.feedback).toMatchObject({
      kind: "anchor-wrong",
      label: "Unsupported register",
    });
    expect(actor.getSnapshot().context.anchor).toBeNull();
    actor.stop();
  });

  it("uses preset baselines, defers changes, and resets manual escalation per exercise", () => {
    vi.useFakeTimers();
    const actor = createActor(createPracticeMachine({
      key: keyFromName("C"),
      practiceMode: "guide-path",
      guidePathStart: "seventh",
      assistancePreset: "guided",
      successFeedbackMs: 10,
    })).start();
    actor.send({ type: "START" });
    expect(actor.getSnapshot().context.hintLevel).toBe(0);
    actor.send({ type: "REQUEST_HINT" });
    expect(actor.getSnapshot().context.hintLevel).toBe(1);
    actor.send({ type: "STABLE_NOTE", note: stableMidi(60, 30) });
    expect(actor.getSnapshot().context.hintLevel).toBe(1);
    actor.send({ type: "REQUEST_HINT" });
    actor.send({ type: "SET_ASSISTANCE_PRESET", preset: "beginner" });
    expect(actor.getSnapshot().context.hintLevel).toBe(2);
    expect(actor.getSnapshot().context.pendingAssistancePreset).toBe("beginner");
    actor.send({ type: "STABLE_NOTE", note: stableMidi(59, 31) });
    vi.advanceTimersByTime(10);
    expect(actor.getSnapshot().context.currentTransitionIndex).toBe(1);
    expect(actor.getSnapshot().context.assistancePreset).toBe("beginner");
    expect(actor.getSnapshot().context.hintLevel).toBe(3);
    expect(actor.getSnapshot().context.pendingAssistancePreset).toBeNull();
    actor.stop();
  });

  it("isolates Hear Transition and preserves the active exercise context", () => {
    vi.useFakeTimers();
    const actor = createActor(createPracticeMachine({
      key: keyFromName("C"),
      practiceMode: "guide-path",
      guidePathStart: "seventh",
      hearSettleMs: 80,
    })).start();
    actor.send({ type: "START" });
    actor.send({ type: "STABLE_NOTE", note: stableMidi(60, 40) });
    actor.send({ type: "REQUEST_HINT" });
    const before = actor.getSnapshot().context;
    actor.send({ type: "HEAR_TRANSITION" });
    expect(actor.getSnapshot().matches("guideHearingTransition")).toBe(true);
    actor.send({ type: "HEAR_TRANSITION" });
    expect(actor.getSnapshot().matches("guideHearingTransition")).toBe(true);
    expect(actor.getSnapshot().context.anchorMidi).toBe(before.anchorMidi);
    expect(actor.getSnapshot().context.expectedMidi).toBe(before.expectedMidi);
    actor.send({ type: "STABLE_NOTE", note: stableMidi(59, 41) });
    expect(actor.getSnapshot().matches("guideHearingTransition")).toBe(true);
    actor.send({ type: "HEAR_TRANSITION_ENDED" });
    expect(actor.getSnapshot().matches("guideSettling")).toBe(true);
    actor.send({ type: "STABLE_NOTE", note: stableMidi(59, 42) });
    expect(actor.getSnapshot().matches("guideSettling")).toBe(true);
    vi.advanceTimersByTime(80);
    expect(actor.getSnapshot().matches("guideTransition")).toBe(true);
    expect(actor.getSnapshot().context.hintLevel).toBe(before.hintLevel);
    expect(actor.getSnapshot().context.heardTransition).toBe(true);
    actor.stop();
  });

  it("restarts Guide Path from a fresh anchor after interruption and discards stale notes", () => {
    const actor = createActor(createPracticeMachine({
      key: keyFromName("C"),
      practiceMode: "guide-path",
      guidePathStart: "seventh",
    })).start();
    actor.send({ type: "START" });
    actor.send({ type: "STABLE_NOTE", note: stableMidi(60, 50) });
    actor.send({ type: "REQUEST_HINT" });
    actor.send({ type: "AUDIO_INTERRUPTED", message: "Page hidden." });
    expect(actor.getSnapshot().matches("paused")).toBe(true);
    expect(actor.getSnapshot().context.anchorMidi).toBeNull();
    expect(actor.getSnapshot().context.currentTransitionIndex).toBeNull();
    expect(actor.getSnapshot().context.hintLevel).toBe(0);
    actor.send({ type: "STABLE_NOTE", note: stableMidi(60, 50) });
    actor.send({ type: "AUDIO_RECOVERED" });
    expect(actor.getSnapshot().matches("guideAnchor")).toBe(true);
    expect(actor.getSnapshot().context.anchor).toBeNull();
    actor.send({ type: "STABLE_NOTE", note: stableMidi(60, 50) });
    expect(actor.getSnapshot().context.anchor).toBeNull();
    actor.send({ type: "STABLE_NOTE", note: stableMidi(60, 52) });
    expect(actor.getSnapshot().matches("guideTransition")).toBe(true);
    actor.stop();
  });

  it("lets the curriculum choose the initial chord without changing the V1 default", () => {
    const normal = createActor(createPracticeMachine({ key: keyFromName("C"), practiceMode: "thirds" })).start();
    normal.send({ type: "START" });
    expect(normal.getSnapshot().context.chordIndex).toBe(1);
    normal.stop();

    const curriculum = createActor(createPracticeMachine({ key: keyFromName("C"), practiceMode: "thirds", initialChordIndex: 0 })).start();
    curriculum.send({ type: "START" });
    expect(curriculum.getSnapshot().context.chordIndex).toBe(0);
    curriculum.stop();
  });

  it("maps curriculum assistance onto the classic hint ladder without making Free Practice presets implicit", () => {
    const free = createActor(createPracticeMachine({ key: keyFromName("C"), practiceMode: "thirds", assistancePreset: "beginner" })).start();
    expect(free.getSnapshot().context.hintLevel).toBe(0);
    free.stop();

    const guided = createActor(createPracticeMachine({ key: keyFromName("C"), practiceMode: "thirds", assistancePreset: "guided", curriculumClassicAssistance: true })).start();
    expect(guided.getSnapshot().context.hintLevel).toBe(1);
    guided.stop();

    const beginner = createActor(createPracticeMachine({ key: keyFromName("C"), practiceMode: "thirds", assistancePreset: "beginner", curriculumClassicAssistance: true })).start();
    expect(beginner.getSnapshot().context.hintLevel).toBe(2);
    beginner.stop();
  });
});
