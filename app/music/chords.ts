import {
  keyFromName,
  keyFromPitchClass,
  noteNameFromPitchClass,
  scientificPitchNotationForNote,
} from "./notes";
import { transposePitchClass } from "./intervals";
import type {
  Chord,
  ChordDegreeLabel,
  ChordQuality,
  ChordTone,
  ChordToneFunction,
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

const CHORD_TONE_DEFINITIONS: readonly {
  readonly function: ChordToneFunction;
  readonly interval: number;
  readonly letterOffset: number;
}[] = [
  { function: "root", interval: 0, letterOffset: 0 },
  { function: "third", interval: 3, letterOffset: 2 },
  { function: "fifth", interval: 7, letterOffset: 4 },
  { function: "seventh", interval: 10, letterOffset: 6 },
];

const CHORD_DEGREES: Record<ChordQuality, readonly [ChordDegreeLabel, ChordDegreeLabel]> = {
  minor7: ["b3", "b7"],
  dominant7: ["3", "b7"],
  major7: ["3", "7"],
};

const NATURAL_NOTE_NAMES = ["C", "D", "E", "F", "G", "A", "B"] as const;
const NATURAL_PITCH_CLASSES: readonly PitchClass[] = [0, 2, 4, 5, 7, 9, 11];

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
  return chordToneDetails(chord).map((tone) => tone.pitchClass);
}

export function targetPitchClass(chord: Chord, target: TargetFunction): PitchClass {
  return chordTone(chord, target).pitchClass;
}

export function chordTargetPitchClass(chord: Chord, target: TargetFunction): PitchClass {
  return targetPitchClass(chord, target);
}

export function chordNoteNames(chord: Chord, octave = 3): readonly string[] {
  const rootMidi = 12 * (octave + 1) + chord.root;
  return chordToneDetails(chord).map((tone) => {
    const midi = rootMidi + tone.interval;
    return scientificPitchNotationForNote(tone.noteName, midi);
  });
}

export function chordToneDetails(chord: Chord): readonly ChordTone[] {
  const [thirdDegree, seventhDegree] = CHORD_DEGREES[chord.quality];
  return CHORD_TONE_DEFINITIONS.map((definition) => {
    const degree =
      definition.function === "root"
        ? "1"
        : definition.function === "third"
          ? thirdDegree
          : definition.function === "fifth"
            ? "5"
            : seventhDegree;
    const pitchClass = transposePitchClass(chord.root, chordToneInterval(chord.quality, definition.function));
    return {
      function: definition.function,
      degree,
      label: degree,
      interval: chordToneInterval(chord.quality, definition.function),
      pitchClass,
      noteName: spellChordTone(chord, definition.letterOffset, pitchClass),
    };
  });
}

export const chordToneMap = chordToneDetails;
export const chordDegreeMap = chordToneDetails;

export function chordTone(chord: Chord, toneFunction: ChordToneFunction): ChordTone {
  const tone = chordToneDetails(chord).find((candidate) => candidate.function === toneFunction);
  if (!tone) {
    throw new Error(`Unsupported chord tone function: ${toneFunction}`);
  }
  return tone;
}

export function targetChordTone(chord: Chord, target: TargetFunction): ChordTone {
  return chordTone(chord, target);
}

export function chordToneName(chord: Chord, toneFunction: ChordToneFunction): string {
  return chordTone(chord, toneFunction).noteName;
}

export function targetChordToneName(chord: Chord, target: TargetFunction): string {
  return targetChordTone(chord, target).noteName;
}

export function targetFunctionLabel(target: TargetFunction): "3rd" | "7th" {
  return target === "third" ? "3rd" : "7th";
}

function chordToneInterval(quality: ChordQuality, toneFunction: ChordToneFunction): number {
  if (toneFunction === "root") {
    return 0;
  }
  if (toneFunction === "third") {
    return QUALITY_INTERVALS[quality][0];
  }
  if (toneFunction === "fifth") {
    return 7;
  }
  return QUALITY_INTERVALS[quality][1];
}

function spellChordTone(chord: Chord, letterOffset: number, pitchClass: PitchClass): string {
  const rootMatch = chord.rootName.match(/^([A-Ga-g])([#b♯♭]*)$/);
  if (!rootMatch) {
    return noteNameFromPitchClass(pitchClass);
  }

  const rootLetterIndex = NATURAL_NOTE_NAMES.indexOf(rootMatch[1].toUpperCase() as (typeof NATURAL_NOTE_NAMES)[number]);
  if (rootLetterIndex < 0) {
    return noteNameFromPitchClass(pitchClass);
  }

  const letterIndex = (rootLetterIndex + letterOffset) % NATURAL_NOTE_NAMES.length;
  const naturalPitchClass = NATURAL_PITCH_CLASSES[letterIndex];
  let accidentalOffset = pitchClass - naturalPitchClass;
  while (accidentalOffset > 6) {
    accidentalOffset -= 12;
  }
  while (accidentalOffset < -6) {
    accidentalOffset += 12;
  }
  const accidental = accidentalOffset > 0
    ? "#".repeat(accidentalOffset)
    : "b".repeat(-accidentalOffset);
  return `${NATURAL_NOTE_NAMES[letterIndex]}${accidental}`;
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
