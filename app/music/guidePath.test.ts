import { describe, expect, it } from "vitest";
import {
  GUIDE_PATH_3_7_3,
  GUIDE_PATH_7_3_7,
  GUIDE_PATH_DEFINITIONS,
  KEY_OPTIONS,
  chordToneDetails,
  chordNoteNames,
  chromaticFunctionLabel,
  createChord,
  fretboardMidiPositions,
  fretboardPositions,
  guidePathAnchorPath,
  guidePathDegreeMap,
  guidePathExpectedMidiSequence,
  guidePathMovement,
  guidePathTransitions,
  isGuidePathAnchorPlayable,
  isGuidePathAnchorFrequencyPlayable,
  judgeGuidePathTransition,
  judgeGuidePathTransitionFromFrequency,
  majorIiVOne,
  midiAtPosition,
  roundedMidiFromFrequency,
  scientificPitchNotation,
  scientificPitchNotationForNote,
  targetChordToneName,
  targetPitchClass,
} from "./index";
import { judgeGuidePathStableNote, judgeStableNote } from "../practice";
import type { StableNote } from "../audio";

function frequencyForMidi(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

describe("Guide Path music domain", () => {
  it("represents both fixed paths and their two scored transitions", () => {
    expect(GUIDE_PATH_DEFINITIONS).toEqual([GUIDE_PATH_7_3_7, GUIDE_PATH_3_7_3]);
    expect(GUIDE_PATH_7_3_7.label).toBe("7 -> 3 -> 7");
    expect(GUIDE_PATH_3_7_3.label).toBe("3 -> 7 -> 3");
    expect(GUIDE_PATH_7_3_7.functions).toEqual(["seventh", "third", "seventh"]);
    expect(GUIDE_PATH_3_7_3.functions).toEqual(["third", "seventh", "third"]);

    const progression = majorIiVOne("C");
    expect(guidePathTransitions(progression, GUIDE_PATH_7_3_7).map((transition) => [
      transition.sourceDegree,
      transition.destinationDegree,
      transition.sourceFunctionLabel,
      transition.targetFunctionLabel,
    ])).toEqual([
      ["ii", "V", "7", "3"],
      ["V", "I", "3", "7"],
    ]);
    expect(guidePathTransitions(progression, GUIDE_PATH_3_7_3).map((transition) => [
      transition.sourceDegree,
      transition.destinationDegree,
      transition.sourceFunctionLabel,
      transition.targetFunctionLabel,
    ])).toEqual([
      ["ii", "V", "3", "7"],
      ["V", "I", "7", "3"],
    ]);
  });

  it("covers every key, path, and scored transition with exact register judgments", () => {
    const expectedMovements = {
      "7->3->7": [-1, 0],
      "3->7->3": [0, -1],
    } as const;

    for (const key of KEY_OPTIONS) {
      const progression = majorIiVOne(key);
      for (const path of GUIDE_PATH_DEFINITIONS) {
        const transitions = guidePathTransitions(progression, path);
        const anchorPitchClass = targetPitchClass(progression.chords[0], path.functions[0]);
        const anchorMidi = Array.from({ length: 37 }, (_, index) => 40 + index).find(
          (candidate) =>
            candidate % 12 === anchorPitchClass &&
            isGuidePathAnchorPlayable(progression, path, candidate),
        );

        expect(anchorMidi, `${key.name} ${path.id} playable anchor`).toBeDefined();
        expect(
          guidePathAnchorPath(progression, path, anchorPitchClass).accepted,
          `${key.name} ${path.id} unsupported low anchor`,
        ).toBe(false);
        if (anchorMidi === undefined) {
          continue;
        }

        const midiNotes = guidePathExpectedMidiSequence(progression, path, anchorMidi);
        expect(midiNotes[0] % 12).toBe(anchorPitchClass);
        expect(midiNotes[1] - midiNotes[0]).toBe(expectedMovements[path.id][0]);
        expect(midiNotes[2] - midiNotes[1]).toBe(expectedMovements[path.id][1]);

        for (const [index, transition] of transitions.entries()) {
          const sourceMidi = midiNotes[index];
          const expectedMidi = midiNotes[index + 1];
          const targetPitchClassValue = targetPitchClass(
            transition.destinationChord,
            transition.targetFunction,
          );

          expect(expectedMidi % 12).toBe(targetPitchClassValue);
          expect(judgeGuidePathTransition(transition, sourceMidi, expectedMidi)).toMatchObject({
            kind: "path-hit",
            sourceMidi,
            observedMidi: expectedMidi,
            expectedMidi,
            targetPitchClass: targetPitchClassValue,
          });

          const harmonicWrongMidi = expectedMidi + 1;
          expect(judgeGuidePathTransition(transition, sourceMidi, harmonicWrongMidi)).toEqual({
            kind: "harmonic-wrong",
            sourceMidi,
            observedMidi: harmonicWrongMidi,
            expectedMidi,
            targetPitchClass: targetPitchClassValue,
            observedPitchClass: harmonicWrongMidi % 12,
            label: chromaticFunctionLabel(transition.destinationChord.root, harmonicWrongMidi),
          });

          const wrongRegisterMidi = expectedMidi + 12;
          expect(judgeGuidePathTransition(transition, sourceMidi, wrongRegisterMidi)).toEqual({
            kind: "wrong-register",
            sourceMidi,
            observedMidi: wrongRegisterMidi,
            expectedMidi,
            targetPitchClass: targetPitchClassValue,
            observedPitchClass: targetPitchClassValue,
            label: "Right target, wrong path",
          });

          expect(judgeGuidePathTransitionFromFrequency(
            transition,
            { frequency: frequencyForMidi(sourceMidi) },
            { frequency: frequencyForMidi(expectedMidi) },
          )).toMatchObject({
            kind: "path-hit",
            expectedMidi,
            observedMidi: expectedMidi,
          });

          expect(guidePathMovement(sourceMidi, expectedMidi)).toMatchObject({
            semitones: expectedMovements[path.id][index],
          });

          const exactPositions = fretboardMidiPositions(expectedMidi);
          expect(exactPositions.length, `${key.name} ${path.id} transition ${index}`).toBeGreaterThan(0);
          expect(exactPositions.every((position) => {
            return position.midi === expectedMidi && midiAtPosition(position.string, position.fret) === expectedMidi;
          })).toBe(true);
          expect(fretboardPositions(targetPitchClassValue).some((position) => {
            return midiAtPosition(position.string, position.fret) !== expectedMidi;
          })).toBe(true);
        }
      }
    }
  });

  it("rejects an anchor when any exact note in the full path is outside frets 0-12", () => {
    const progression = majorIiVOne("E");

    const seventhPath = guidePathAnchorPath(progression, GUIDE_PATH_7_3_7, 40);
    expect(seventhPath.anchorMidi).toBe(40);
    expect(seventhPath.positions[0].length).toBeGreaterThan(0);
    expect(seventhPath.midiNotes).toEqual([40, 39, 39]);
    expect(seventhPath.positions[1]).toEqual([]);
    expect(seventhPath.accepted).toBe(false);
    expect(seventhPath.playable).toBe(false);

    const thirdPath = guidePathAnchorPath(majorIiVOne("B"), GUIDE_PATH_3_7_3, 40);
    expect(thirdPath.positions[0].length).toBeGreaterThan(0);
    expect(thirdPath.midiNotes).toEqual([40, 40, 39]);
    expect(thirdPath.positions[2]).toEqual([]);
    expect(thirdPath.accepted).toBe(false);
  });

  it("accepts only harmonically correct, physically playable anchor frequencies", () => {
    const progression = majorIiVOne("C");

    expect(isGuidePathAnchorFrequencyPlayable(
      progression,
      GUIDE_PATH_7_3_7,
      frequencyForMidi(60),
    )).toBe(true);
    expect(isGuidePathAnchorFrequencyPlayable(
      progression,
      GUIDE_PATH_7_3_7,
      frequencyForMidi(61),
    )).toBe(false);
  });

  it("uses chord-aware spelling and Scientific Pitch Notation", () => {
    expect(scientificPitchNotation(60)).toBe("C4");
    expect(scientificPitchNotation(59)).toBe("B3");
    expect(scientificPitchNotation(69)).toBe("A4");
    expect(scientificPitchNotationForNote("Cb", 59)).toBe("Cb4");
    expect(roundedMidiFromFrequency(440)).toBe(69);

    const expectedChordTones: Record<string, readonly (readonly string[])[]> = {
      C: [["D", "F", "A", "C"], ["G", "B", "D", "F"], ["C", "E", "G", "B"]],
      Db: [["Eb", "Gb", "Bb", "Db"], ["Ab", "C", "Eb", "Gb"], ["Db", "F", "Ab", "C"]],
      D: [["E", "G", "B", "D"], ["A", "C#", "E", "G"], ["D", "F#", "A", "C#"]],
      Eb: [["F", "Ab", "C", "Eb"], ["Bb", "D", "F", "Ab"], ["Eb", "G", "Bb", "D"]],
      E: [["F#", "A", "C#", "E"], ["B", "D#", "F#", "A"], ["E", "G#", "B", "D#"]],
      F: [["G", "Bb", "D", "F"], ["C", "E", "G", "Bb"], ["F", "A", "C", "E"]],
      Gb: [["Ab", "Cb", "Eb", "Gb"], ["Db", "F", "Ab", "Cb"], ["Gb", "Bb", "Db", "F"]],
      G: [["A", "C", "E", "G"], ["D", "F#", "A", "C"], ["G", "B", "D", "F#"]],
      Ab: [["Bb", "Db", "F", "Ab"], ["Eb", "G", "Bb", "Db"], ["Ab", "C", "Eb", "G"]],
      A: [["B", "D", "F#", "A"], ["E", "G#", "B", "D"], ["A", "C#", "E", "G#"]],
      Bb: [["C", "Eb", "G", "Bb"], ["F", "A", "C", "Eb"], ["Bb", "D", "F", "A"]],
      B: [["C#", "E", "G#", "B"], ["F#", "A#", "C#", "E"], ["B", "D#", "F#", "A#"]],
    };

    for (const key of KEY_OPTIONS) {
      const progression = majorIiVOne(key);
      expect(progression.chords.map((chord) => chordToneDetails(chord).map((tone) => tone.noteName)), key.name)
        .toEqual(expectedChordTones[key.name]);
    }

    const bDominant = majorIiVOne("B").chords[1];
    expect(targetChordToneName(bDominant, "third")).toBe("A#");
    expect(targetChordToneName(bDominant, "seventh")).toBe("E");

    const standaloneB7 = createChord(11, "dominant7", "V", "B");
    expect(chordToneDetails(standaloneB7).map((tone) => tone.noteName)).toEqual([
      "B",
      "D#",
      "F#",
      "A",
    ]);
    expect(chordNoteNames(standaloneB7, 3)).toEqual(["B3", "D#4", "F#4", "A4"]);
    expect(chordNoteNames(majorIiVOne("Gb").chords[0], 3)).toEqual([
      "Ab3",
      "Cb4",
      "Eb4",
      "Gb4",
    ]);

    const transition = guidePathTransitions(majorIiVOne("C"), GUIDE_PATH_7_3_7)[0];
    const degreeMap = guidePathDegreeMap(transition, 60);
    expect(degreeMap.source).toMatchObject({
      role: "source",
      function: "seventh",
      degree: "b7",
      noteName: "C",
      midi: 60,
      scientificName: "C4",
    });
    expect(degreeMap.exactTarget).toMatchObject({
      role: "exact-target",
      function: "third",
      degree: "3",
      noteName: "B",
      midi: 59,
      scientificName: "B3",
    });
    expect(degreeMap.exactTarget.positions.every((position) => {
      return "midi" in position && position.midi === 59;
    })).toBe(true);
    expect(degreeMap.contextChordTones.map((tone) => [tone.function, tone.degree, tone.noteName])).toEqual([
      ["root", "1", "G"],
      ["fifth", "5", "D"],
      ["seventh", "b7", "F"],
    ]);
    expect(degreeMap.tones.map((tone) => tone.role)).toEqual([
      "source",
      "exact-target",
      "context",
      "context",
      "context",
    ]);
  });

  it("keeps V1 pitch-class judgment semantics separate from Guide Path judgment", () => {
    const chord = majorIiVOne("C").chords[1];
    expect(judgeStableNote(chord, "third", 11)).toEqual({ kind: "hit" });
    expect(judgeStableNote(chord, "third", 11)).toEqual({ kind: "hit" });
    expect(judgeStableNote(chord, "third", 0)).toEqual({ kind: "wrong", label: "4" });

    const transition = guidePathTransitions(majorIiVOne("C"), GUIDE_PATH_7_3_7)[0];
    expect(judgeGuidePathTransition(transition, 60, 59).kind).toBe("path-hit");
    expect(judgeGuidePathTransition(transition, 60, 71).kind).toBe("wrong-register");

    const stable = (midi: number, id: number): StableNote => ({
      id,
      pitchClass: (midi % 12) as StableNote["pitchClass"],
      frequency: frequencyForMidi(midi),
      confidence: 0.95,
      timestamp: id * 40,
    });
    expect(judgeGuidePathStableNote(transition, stable(60, 1), stable(59, 2))).toMatchObject({
      kind: "path-hit",
      sourceMidi: 60,
      observedMidi: 59,
      expectedMidi: 59,
    });
  });
});
