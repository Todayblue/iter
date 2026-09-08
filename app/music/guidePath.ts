import {
  chordTone,
  chordToneDetails,
  targetChordTone,
  targetPitchClass,
} from "./chords";
import {
  fretboardMidiPositions,
  fretboardPositions,
  SUPPORTED_MAX_FRET,
  SUPPORTED_MIN_FRET,
} from "./fretboard";
import { ascendingInterval } from "./intervals";
import { chromaticFunctionLabel } from "./harmonicFunctions";
import {
  normalizePitchClass,
  roundedMidiFromFrequency,
  scientificPitchNotationForNote,
} from "./notes";
import type {
  Chord,
  ChordTone,
  FretboardPosition,
  GuidePathDefinition,
  GuidePathFunctionLabel,
  GuidePathId,
  GuidePathTransition,
  MidiFretboardPosition,
  MajorIiVOne,
  PitchClass,
  TargetFunction,
} from "./types";

export type GuidePathInput =
  | GuidePathId
  | GuidePathDefinition
  | TargetFunction
  | GuidePathFunctionLabel;

export type ProgressionInput = MajorIiVOne | readonly [Chord, Chord, Chord];

export type MidiOrFrequencyNote = number | FrequencyNoteLike;

export const GUIDE_PATH_7_3_7: GuidePathDefinition = {
  id: "7->3->7",
  label: "7 -> 3 -> 7",
  startFunction: "seventh",
  functions: ["seventh", "third", "seventh"],
  functionLabels: ["7", "3", "7"],
};

export const GUIDE_PATH_3_7_3: GuidePathDefinition = {
  id: "3->7->3",
  label: "3 -> 7 -> 3",
  startFunction: "third",
  functions: ["third", "seventh", "third"],
  functionLabels: ["3", "7", "3"],
};

export const GUIDE_PATHS: Readonly<Record<GuidePathId, GuidePathDefinition>> = {
  "7->3->7": GUIDE_PATH_7_3_7,
  "3->7->3": GUIDE_PATH_3_7_3,
};

export const GUIDE_PATH_DEFINITIONS: readonly [GuidePathDefinition, GuidePathDefinition] = [
  GUIDE_PATH_7_3_7,
  GUIDE_PATH_3_7_3,
];

export const GUIDE_PATH_7_TO_3_TO_7 = GUIDE_PATH_7_3_7;
export const GUIDE_PATH_3_TO_7_TO_3 = GUIDE_PATH_3_7_3;
export const GUIDE_PATH_SEVENTH_TO_THIRD_TO_SEVENTH = GUIDE_PATH_7_3_7;
export const GUIDE_PATH_THIRD_TO_SEVENTH_TO_THIRD = GUIDE_PATH_3_7_3;

export function guidePathForStartFunction(
  startFunction: TargetFunction | GuidePathFunctionLabel,
): GuidePathDefinition {
  return startFunction === "seventh" || startFunction === "7"
    ? GUIDE_PATH_7_3_7
    : GUIDE_PATH_3_7_3;
}

export const guidePathFromStartFunction = guidePathForStartFunction;
export const guidePathFor = guidePathForStartFunction;

export function resolveGuidePath(path: GuidePathInput): GuidePathDefinition {
  if (typeof path === "object") {
    return path.id === GUIDE_PATH_7_3_7.id ? GUIDE_PATH_7_3_7 : GUIDE_PATH_3_7_3;
  }
  if (path === "7->3->7" || path === "3->7->3") {
    return GUIDE_PATHS[path];
  }
  return guidePathForStartFunction(path);
}

export function guidePathTransitions(
  progression: ProgressionInput,
  path: GuidePathInput,
): readonly [GuidePathTransition, GuidePathTransition] {
  const chords = "chords" in progression ? progression.chords : progression;
  const definition = resolveGuidePath(path);
  return [
    {
      index: 0,
      sourceDegree: "ii",
      destinationDegree: "V",
      sourceChord: chords[0],
      destinationChord: chords[1],
      sourceFunction: definition.functions[0],
      targetFunction: definition.functions[1],
      sourceFunctionLabel: definition.functionLabels[0],
      targetFunctionLabel: definition.functionLabels[1],
    },
    {
      index: 1,
      sourceDegree: "V",
      destinationDegree: "I",
      sourceChord: chords[1],
      destinationChord: chords[2],
      sourceFunction: definition.functions[1],
      targetFunction: definition.functions[2],
      sourceFunctionLabel: definition.functionLabels[1],
      targetFunctionLabel: definition.functionLabels[2],
    },
  ];
}

export const guidePathTransitionSequence = guidePathTransitions;

export function nearestMidiForPitchClass(
  sourceMidi: number,
  target: PitchClass | number,
): number {
  const source = roundedMidi(sourceMidi);
  const targetPitchClassValue = normalizePitchClass(target);
  const lower = source - ascendingInterval(targetPitchClassValue, source);
  const upper = lower + 12;
  return Math.abs(source - lower) <= Math.abs(upper - source) ? lower : upper;
}

export const nearestRegisterMidi = nearestMidiForPitchClass;
export const midiForNearestRegister = nearestMidiForPitchClass;

export function expectedGuidePathMidi(
  sourceMidi: MidiOrFrequencyNote,
  destinationChord: Chord,
  targetFunction: TargetFunction,
): number {
  return nearestMidiForPitchClass(midiFromInput(sourceMidi), targetPitchClass(destinationChord, targetFunction));
}

export const expectedNextGuidePathMidi = expectedGuidePathMidi;
export const expectedTransitionMidi = expectedGuidePathMidi;

export function guidePathExpectedMidiSequence(
  progression: ProgressionInput,
  path: GuidePathInput,
  anchorMidi: MidiOrFrequencyNote,
): readonly [number, number, number] {
  const transitions = guidePathTransitions(progression, path);
  const anchor = midiFromInput(anchorMidi);
  const first = expectedGuidePathMidi(anchor, transitions[0].destinationChord, transitions[0].targetFunction);
  const second = expectedGuidePathMidi(first, transitions[1].destinationChord, transitions[1].targetFunction);
  return [anchor, first, second];
}

export const guidePathMidiSequence = guidePathExpectedMidiSequence;
export const expectedGuidePathMidiSequence = guidePathExpectedMidiSequence;

export interface GuidePathMovement {
  readonly semitones: number;
  readonly direction: "same" | "up" | "down";
  readonly label: string;
}

export function guidePathMovement(sourceMidi: number, targetMidi: number): GuidePathMovement {
  const semitones = roundedMidi(targetMidi) - roundedMidi(sourceMidi);
  if (semitones === 0) {
    return { semitones, direction: "same", label: "Same note" };
  }
  const direction = semitones > 0 ? "up" : "down";
  const amount = Math.abs(semitones);
  return {
    semitones,
    direction,
    label: `${direction === "up" ? "Up" : "Down"} ${amount} semitone${amount === 1 ? "" : "s"}`,
  };
}

export interface GuidePathAnchorPath {
  readonly path: GuidePathDefinition;
  readonly anchorMidi: number;
  readonly anchorPitchClass: PitchClass;
  readonly requestedAnchorPitchClass: PitchClass;
  readonly anchorFunctionCorrect: boolean;
  readonly midiNotes: readonly [number, number, number];
  readonly transitions: readonly [GuidePathTransition, GuidePathTransition];
  readonly positions: readonly [
    readonly MidiFretboardPosition[],
    readonly MidiFretboardPosition[],
    readonly MidiFretboardPosition[],
  ];
  readonly playable: boolean;
  readonly accepted: boolean;
}

export function guidePathAnchorPath(
  progression: ProgressionInput,
  path: GuidePathInput,
  anchorMidi: MidiOrFrequencyNote,
  minFret = SUPPORTED_MIN_FRET,
  maxFret = SUPPORTED_MAX_FRET,
): GuidePathAnchorPath {
  const resolvedPath = resolveGuidePath(path);
  const midiNotes = guidePathExpectedMidiSequence(progression, resolvedPath, anchorMidi);
  const positions = midiNotes.map((midi) => fretboardMidiPositions(midi, minFret, maxFret)) as unknown as GuidePathAnchorPath["positions"];
  const requestedAnchorPitchClass = targetPitchClass(
    ("chords" in progression ? progression.chords : progression)[0],
    resolvedPath.functions[0],
  );
  const anchorPitchClass = normalizePitchClass(midiNotes[0]);
  const anchorFunctionCorrect = anchorPitchClass === requestedAnchorPitchClass;
  const playable = positions.every((candidatePositions) => candidatePositions.length > 0);
  return {
    path: resolvedPath,
    anchorMidi: midiNotes[0],
    anchorPitchClass,
    requestedAnchorPitchClass,
    anchorFunctionCorrect,
    midiNotes,
    transitions: guidePathTransitions(progression, resolvedPath),
    positions,
    playable,
    accepted: anchorFunctionCorrect && playable,
  };
}

export const validateGuidePathAnchor = guidePathAnchorPath;

export function isGuidePathAnchorPlayable(
  progression: ProgressionInput,
  path: GuidePathInput,
  anchorMidi: MidiOrFrequencyNote,
  minFret = SUPPORTED_MIN_FRET,
  maxFret = SUPPORTED_MAX_FRET,
): boolean {
  return guidePathAnchorPath(progression, path, anchorMidi, minFret, maxFret).accepted;
}

export const canAcceptGuidePathAnchor = isGuidePathAnchorPlayable;

export interface FrequencyNoteLike {
  readonly frequency: number;
}

function midiFromInput(note: MidiOrFrequencyNote): number {
  return typeof note === "number" ? roundedMidi(note) : roundedMidiFromNote(note);
}

export function roundedMidiFromNote(note: FrequencyNoteLike): number {
  return roundedMidiFromFrequency(note.frequency);
}

export function guidePathAnchorPathFromFrequency(
  progression: ProgressionInput,
  path: GuidePathInput,
  frequency: number,
  minFret = SUPPORTED_MIN_FRET,
  maxFret = SUPPORTED_MAX_FRET,
): GuidePathAnchorPath {
  return guidePathAnchorPath(
    progression,
    path,
    roundedMidiFromFrequency(frequency),
    minFret,
    maxFret,
  );
}

export function isGuidePathAnchorFrequencyPlayable(
  progression: ProgressionInput,
  path: GuidePathInput,
  frequency: number,
  minFret = SUPPORTED_MIN_FRET,
  maxFret = SUPPORTED_MAX_FRET,
): boolean {
  return guidePathAnchorPathFromFrequency(progression, path, frequency, minFret, maxFret).accepted;
}

export type GuidePathJudgement =
  | {
      readonly kind: "path-hit";
      readonly sourceMidi: number;
      readonly observedMidi: number;
      readonly expectedMidi: number;
      readonly targetPitchClass: PitchClass;
      readonly movement: GuidePathMovement;
    }
  | {
      readonly kind: "harmonic-wrong";
      readonly sourceMidi: number;
      readonly observedMidi: number;
      readonly expectedMidi: number;
      readonly targetPitchClass: PitchClass;
      readonly observedPitchClass: PitchClass;
      readonly label: string;
    }
  | {
      readonly kind: "wrong-register";
      readonly sourceMidi: number;
      readonly observedMidi: number;
      readonly expectedMidi: number;
      readonly targetPitchClass: PitchClass;
      readonly observedPitchClass: PitchClass;
      readonly label: "Right target, wrong path";
    };

export function judgeGuidePathTransition(
  transition: GuidePathTransition,
  sourceMidi: MidiOrFrequencyNote,
  observedMidi: MidiOrFrequencyNote,
): GuidePathJudgement {
  const source = midiFromInput(sourceMidi);
  const observed = midiFromInput(observedMidi);
  const target = targetPitchClass(transition.destinationChord, transition.targetFunction);
  const observedPitchClass = normalizePitchClass(observed);
  const expected = expectedGuidePathMidi(source, transition.destinationChord, transition.targetFunction);

  if (observedPitchClass !== target) {
    return {
      kind: "harmonic-wrong",
      sourceMidi: source,
      observedMidi: observed,
      expectedMidi: expected,
      targetPitchClass: target,
      observedPitchClass,
      label: chromaticFunctionLabel(transition.destinationChord.root, observedPitchClass),
    };
  }
  if (observed !== expected) {
    return {
      kind: "wrong-register",
      sourceMidi: source,
      observedMidi: observed,
      expectedMidi: expected,
      targetPitchClass: target,
      observedPitchClass,
      label: "Right target, wrong path",
    };
  }
  return {
    kind: "path-hit",
    sourceMidi: source,
    observedMidi: observed,
    expectedMidi: expected,
    targetPitchClass: target,
    movement: guidePathMovement(source, expected),
  };
}

export const judgeGuidePath = judgeGuidePathTransition;
export const judgeRegisterAwareGuidePath = judgeGuidePathTransition;

export function judgeGuidePathTransitionFromFrequency(
  transition: GuidePathTransition,
  source: FrequencyNoteLike,
  observed: FrequencyNoteLike,
): GuidePathJudgement {
  return judgeGuidePathTransition(
    transition,
    roundedMidiFromNote(source),
    roundedMidiFromNote(observed),
  );
}

export const judgeGuidePathFromFrequency = judgeGuidePathTransitionFromFrequency;

export interface GuidePathDegreeMapTone {
  readonly role: "source" | "exact-target" | "context";
  readonly chord: Chord;
  readonly function: ChordTone["function"];
  readonly degree: ChordTone["degree"];
  readonly label: ChordTone["label"];
  readonly pitchClass: PitchClass;
  readonly noteName: string;
  readonly scientificName: string | null;
  readonly midi: number | null;
  readonly positions: readonly FretboardPosition[];
  readonly exactMidiPositions: readonly MidiFretboardPosition[];
}

export interface GuidePathDegreeMap {
  readonly source: GuidePathDegreeMapTone;
  readonly exactTarget: GuidePathDegreeMapTone;
  readonly contextChordTones: readonly GuidePathDegreeMapTone[];
  readonly tones: readonly GuidePathDegreeMapTone[];
}

export function guidePathDegreeMap(
  transition: GuidePathTransition,
  sourceMidi: MidiOrFrequencyNote,
  minFret = SUPPORTED_MIN_FRET,
  maxFret = SUPPORTED_MAX_FRET,
): GuidePathDegreeMap {
  const source = midiFromInput(sourceMidi);
  const expected = expectedGuidePathMidi(source, transition.destinationChord, transition.targetFunction);
  const sourceTone = chordTone(transition.sourceChord, transition.sourceFunction);
  const targetTone = targetChordTone(transition.destinationChord, transition.targetFunction);
  const sourceMapTone = makeDegreeMapTone(
    "source",
    transition.sourceChord,
    sourceTone,
    source,
    minFret,
    maxFret,
  );
  const targetMapTone = makeDegreeMapTone(
    "exact-target",
    transition.destinationChord,
    targetTone,
    expected,
    minFret,
    maxFret,
  );
  const contextChordTones = chordToneDetails(transition.destinationChord)
    .filter((tone) => tone.function !== transition.targetFunction)
    .map((tone) => makeDegreeMapTone(
      "context",
      transition.destinationChord,
      tone,
      null,
      minFret,
      maxFret,
    ));

  return {
    source: sourceMapTone,
    exactTarget: targetMapTone,
    contextChordTones,
    tones: [sourceMapTone, targetMapTone, ...contextChordTones],
  };
}

export const degreeMapForGuidePath = guidePathDegreeMap;

function makeDegreeMapTone(
  role: GuidePathDegreeMapTone["role"],
  chord: Chord,
  tone: ChordTone,
  midi: number | null,
  minFret: number,
  maxFret: number,
): GuidePathDegreeMapTone {
  const exactMidiPositions = midi === null
    ? []
    : fretboardMidiPositions(midi, minFret, maxFret);
  const positions = midi === null
    ? fretboardPositions(tone.pitchClass, minFret, maxFret)
    : exactMidiPositions;
  return {
    role,
    chord,
    function: tone.function,
    degree: tone.degree,
    label: tone.label,
    pitchClass: tone.pitchClass,
    noteName: tone.noteName,
    scientificName: midi === null ? null : scientificPitchNotationForNote(tone.noteName, midi),
    midi,
    positions,
    exactMidiPositions,
  };
}

function roundedMidi(value: number): number {
  if (!Number.isFinite(value)) {
    throw new Error(`Invalid MIDI note: ${value}`);
  }
  return Math.round(value);
}
