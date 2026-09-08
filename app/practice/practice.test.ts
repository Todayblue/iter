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
});
