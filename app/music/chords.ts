import { noteNameFromPitchClass, keyFromName, keyFromPitchClass } from "./notes";
import { transposePitchClass } from "./intervals";
import type {
  Chord,
  ChordQuality,
  Key,
  MajorIiVOne,
  PitchClass,
  ProgressionDegree,
  TargetFunction,
} from "./types";

const QUALITY_INTERVALS: Record<ChordQuality, readonly [number, number]> = {
  minor7: [3, 10],
  dominant7: [4, 10],
  major7: [4, 11],
};

const IIVI_ROOT_NAMES: Readonly<Record<string, readonly [string, string, string]>> = {
  C: ["D", "G", "C"],
  Db: ["Eb", "Ab", "Db"],
  D: ["E", "A", "D"],
  Eb: ["F", "Bb", "Eb"],
  E: ["F#", "B", "E"],
  F: ["G", "C", "F"],
  Gb: ["Ab", "Db", "Gb"],
  G: ["A", "D", "G"],
  Ab: ["Bb", "Eb", "Ab"],
  A: ["B", "E", "A"],
  Bb: ["C", "F", "Bb"],
  B: ["C#", "F#", "B"],
};

export function createChord(
  root: PitchClass | number,
  quality: ChordQuality,
  degree: ProgressionDegree,
  rootNameOverride?: string,
): Chord {
  const normalizedRoot = transposePitchClass(root, 0);
  const rootName = rootNameOverride ?? noteNameFromPitchClass(normalizedRoot);
  const symbol = quality === "minor7" ? "m7" : quality === "dominant7" ? "7" : "maj7";
  return {
    root: normalizedRoot,
    rootName,
    quality,
    symbol,
    degree,
  };
}

export function chordName(chord: Chord): string {
  return `${chord.rootName}${chord.symbol}`;
}

export function chordTonePitchClasses(chord: Chord): readonly PitchClass[] {
  const [third, seventh] = QUALITY_INTERVALS[chord.quality];
  return [
    chord.root,
    transposePitchClass(chord.root, third),
    transposePitchClass(chord.root, 7),
    transposePitchClass(chord.root, seventh),
  ];
}

export function targetPitchClass(chord: Chord, target: TargetFunction): PitchClass {
  const [third, seventh] = QUALITY_INTERVALS[chord.quality];
  return transposePitchClass(chord.root, target === "third" ? third : seventh);
}

export function chordTargetPitchClass(chord: Chord, target: TargetFunction): PitchClass {
  return targetPitchClass(chord, target);
}

export function chordNoteNames(chord: Chord, octave = 3): readonly string[] {
  const [third, seventh] = QUALITY_INTERVALS[chord.quality];
  const rootMidi = 12 * (octave + 1) + chord.root;
  return [0, third, 7, seventh].map((interval) => {
    const midi = rootMidi + interval;
    const noteOctave = Math.floor(midi / 12) - 1;
    return `${noteNameFromPitchClass(midi)}${noteOctave}`;
  });
}

export function majorIiVOne(key: Key | string | PitchClass | number): MajorIiVOne {
  const resolvedKey =
    typeof key === "string"
      ? keyFromName(key)
      : typeof key === "number"
        ? keyFromPitchClass(key)
        : key;

  const rootNames = IIVI_ROOT_NAMES[resolvedKey.name];
  const ii = createChord(transposePitchClass(resolvedKey.pitchClass, 2), "minor7", "ii", rootNames?.[0]);
  const five = createChord(transposePitchClass(resolvedKey.pitchClass, 7), "dominant7", "V", rootNames?.[1]);
  const one = createChord(resolvedKey.pitchClass, "major7", "I", rootNames?.[2]);
  return { key: resolvedKey, chords: [ii, five, one] };
}

export const majorIiVI = majorIiVOne;

export function allMajorIiVOnes(): readonly MajorIiVOne[] {
  return Array.from({ length: 12 }, (_, pitchClass) => majorIiVOne(pitchClass));
}
