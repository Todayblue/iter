export const PITCH_CLASS_VALUES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;

export type PitchClass = (typeof PITCH_CLASS_VALUES)[number];

export type TargetFunction = "third" | "seventh";

export type GuidePathFunctionLabel = "3" | "7";

export type GuidePathId = "7->3->7" | "3->7->3";

export interface GuidePathDefinition {
  readonly id: GuidePathId;
  readonly label: "7 -> 3 -> 7" | "3 -> 7 -> 3";
  readonly startFunction: TargetFunction;
  readonly functions: readonly [TargetFunction, TargetFunction, TargetFunction];
  readonly functionLabels: readonly [
    GuidePathFunctionLabel,
    GuidePathFunctionLabel,
    GuidePathFunctionLabel,
  ];
}

export type GuidePath = GuidePathDefinition;
export type GuidePathStartFunction = TargetFunction;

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

export interface MidiFretboardPosition extends FretboardPosition {
  readonly midi: number;
}

export type ChordToneFunction = "root" | "third" | "fifth" | "seventh";

export type ChordDegreeLabel = "1" | "b3" | "3" | "5" | "b7" | "7";

export interface ChordTone {
  readonly function: ChordToneFunction;
  readonly degree: ChordDegreeLabel;
  readonly label: ChordDegreeLabel;
  readonly interval: number;
  readonly pitchClass: PitchClass;
  readonly noteName: string;
}

export interface GuidePathTransition {
  readonly index: 0 | 1;
  readonly sourceDegree: "ii" | "V";
  readonly destinationDegree: "V" | "I";
  readonly sourceChord: Chord;
  readonly destinationChord: Chord;
  readonly sourceFunction: TargetFunction;
  readonly targetFunction: TargetFunction;
  readonly sourceFunctionLabel: GuidePathFunctionLabel;
  readonly targetFunctionLabel: GuidePathFunctionLabel;
}
