import { describe, expect, it } from "vitest";
import {
  KEY_OPTIONS,
  allMajorIiVOnes,
  ascendingInterval,
  chordNoteNames,
  chromaticFunctionLabel,
  fretboardPositions,
  keyFromName,
  majorIiVOne,
  normalizePitchClass,
  pitchClassFromNote,
  targetFretboardPositions,
  targetPitchClass,
} from "./index";

describe("Iter music domain", () => {
  it("normalizes pitch classes and enharmonic note names", () => {
    expect(normalizePitchClass(-1)).toBe(11);
    expect(normalizePitchClass(25)).toBe(1);
    expect(pitchClassFromNote("Db3")).toBe(1);
    expect(pitchClassFromNote("C♯")).toBe(1);
    expect(pitchClassFromNote("Cb")).toBe(11);
  });

  it("offers exactly the twelve V1 keys", () => {
    expect(KEY_OPTIONS).toHaveLength(12);
    expect(new Set(KEY_OPTIONS.map((key) => key.pitchClass)).size).toBe(12);
    const progressions = allMajorIiVOnes();
    expect(progressions).toHaveLength(12);
    for (const progression of progressions) {
      expect(progression.chords.map((chord) => chord.degree)).toEqual(["ii", "V", "I"]);
      expect(progression.chords.every((chord) => targetFretboardPositions(chord, "third").length > 0)).toBe(true);
      expect(progression.chords.every((chord) => targetFretboardPositions(chord, "seventh").length > 0)).toBe(true);
    }
  });

  it("builds the major ii-V-I in the selected key", () => {
    const progression = majorIiVOne(keyFromName("C"));
    expect(progression.chords.map((chord) => `${chord.rootName}${chord.symbol}`)).toEqual([
      "Dm7",
      "G7",
      "Cmaj7",
    ]);
    expect(progression.chords.map((chord) => chord.degree)).toEqual(["ii", "V", "I"]);
  });

  it("uses diatonic chord spellings in sharp-key ii-V-I prompts", () => {
    const names = (key: string) =>
      majorIiVOne(key).chords.map((chord) => `${chord.rootName}${chord.symbol}`);
    expect(names("E")).toEqual(["F#m7", "B7", "Emaj7"]);
    expect(names("B")).toEqual(["C#m7", "F#7", "Bmaj7"]);
  });

  it("voices Hear Chord tones upward from the chord root", () => {
    const [, dominant, tonic] = majorIiVOne(keyFromName("C")).chords;
    expect(chordNoteNames(dominant)).toEqual(["G3", "B3", "D4", "F4"]);
    expect(chordNoteNames(tonic)).toEqual(["C3", "E3", "G3", "B3"]);
  });

  it("calculates quality-aware Third and Seventh targets", () => {
    const [minor, dominant, tonic] = majorIiVOne(keyFromName("C")).chords;
    expect(targetPitchClass(minor, "third")).toBe(5); // F
    expect(targetPitchClass(minor, "seventh")).toBe(0); // C
    expect(targetPitchClass(dominant, "third")).toBe(11); // B
    expect(targetPitchClass(dominant, "seventh")).toBe(5); // F
    expect(targetPitchClass(tonic, "third")).toBe(4); // E
    expect(targetPitchClass(tonic, "seventh")).toBe(11); // B
  });

  it("labels a wrong Stable Note by chromatic function from the chord root", () => {
    expect(ascendingInterval(2, 0)).toBe(10);
    expect(chromaticFunctionLabel(2, 0)).toBe("b7");
    expect(chromaticFunctionLabel(0, 6)).toBe("b5");
    expect(Array.from({ length: 12 }, (_, interval) => chromaticFunctionLabel(0, interval))).toEqual([
      "R",
      "b2",
      "2",
      "b3",
      "3",
      "4",
      "b5",
      "5",
      "b6",
      "6",
      "b7",
      "7",
    ]);
  });

  it("maps every target to standard-tuned positions from frets 0-12", () => {
    const cPositions = fretboardPositions(0);
    expect(cPositions).toEqual([
      { string: 6, fret: 8, pitchClass: 0 },
      { string: 5, fret: 3, pitchClass: 0 },
      { string: 4, fret: 10, pitchClass: 0 },
      { string: 3, fret: 5, pitchClass: 0 },
      { string: 2, fret: 1, pitchClass: 0 },
      { string: 1, fret: 8, pitchClass: 0 },
    ]);
    const targetPositions = targetFretboardPositions(majorIiVOne(keyFromName("C")).chords[0], "third");
    expect(targetPositions.every((position) => position.fret >= 0 && position.fret <= 12)).toBe(true);
    expect(targetPositions.every((position) => position.pitchClass === 5)).toBe(true);
  });
});
