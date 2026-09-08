export const PITCH_CLASS_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;

export type PitchClass = (typeof PITCH_CLASS_VALUES)[number];

export type TargetFunction = "third" | "seventh";

export type ChordQuality = "minor7" | "dominant7" | "major7";

export type ProgressionDegree = "ii" | "V" | "I";

export interface Key {
  readonly name: string;
  readonly pitchClass: PitchClass;
}

export interface Chord {
  readonly root: PitchClass;
  readonly rootName: string;
  readonly quality: ChordQuality;
  readonly symbol: string;
  readonly degree: ProgressionDegree;
}

export interface MajorIiVOne {
  readonly key: Key;
  readonly chords: readonly [Chord, Chord, Chord];
}

export interface FretboardPosition {
  readonly string: number;
  readonly fret: number;
  readonly pitchClass: PitchClass;
}
