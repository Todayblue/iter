import {
  guidePathAnchorPathFromFrequency,
  chromaticFunctionLabel,
  judgeGuidePathTransitionFromFrequency,
  roundedMidiFromFrequency,
  targetChordToneName,
  targetPitchClass,
} from "../music";
import type {
  Chord,
  GuidePathAnchorPath,
  GuidePathInput,
  GuidePathJudgement,
  GuidePathTransition,
  ProgressionInput,
  TargetFunction,
} from "../music";
import type { StableNote } from "../audio";
import type { PitchClass } from "../music";

export type StableNoteJudgement =
  | { readonly kind: "hit" }
  | { readonly kind: "wrong"; readonly label: ReturnType<typeof chromaticFunctionLabel> };

export function judgeStableNote(
  chord: Chord,
  targetFunction: TargetFunction,
  pitchClass: PitchClass,
): StableNoteJudgement {
  if (targetPitchClass(chord, targetFunction) === pitchClass) {
    return { kind: "hit" };
  }
  return { kind: "wrong", label: chromaticFunctionLabel(chord.root, pitchClass) };
}

export function judgeStableNoteEvent(
  chord: Chord,
  targetFunction: TargetFunction,
  note: StableNote,
): StableNoteJudgement {
  return judgeStableNote(chord, targetFunction, note.pitchClass);
}

export function judgeGuidePathStableNote(
  transition: GuidePathTransition,
  source: StableNote,
  observed: StableNote,
): GuidePathJudgement {
  return judgeGuidePathTransitionFromFrequency(transition, source, observed);
}

export const judgeGuidePathStableNoteEvent = judgeGuidePathStableNote;

export type GuidePathAnchorJudgement =
  | {
      readonly kind: "anchor-hit";
      readonly note: StableNote;
      readonly anchorMidi: number;
      readonly path: GuidePathAnchorPath;
    }
  | {
      readonly kind: "anchor-wrong";
      readonly note: StableNote;
      readonly label: ReturnType<typeof chromaticFunctionLabel>;
      readonly observedMidi: number | null;
    }
  | {
      readonly kind: "anchor-unplayable";
      readonly note: StableNote;
      readonly anchorMidi: number;
      readonly targetNoteName: string;
      readonly message: string;
    };

export function judgeGuidePathAnchorStableNote(
  progression: ProgressionInput,
  path: GuidePathInput,
  note: StableNote,
): GuidePathAnchorJudgement {
  const chords = "chords" in progression ? progression.chords : progression;
  const anchorChord = chords[0];
  const targetFunction = typeof path === "object"
    ? path.startFunction
    : path === "7->3->7" || path === "seventh" || path === "7"
      ? "seventh"
      : "third";
  const target = targetPitchClass(anchorChord, targetFunction);
  const observedMidi = Number.isFinite(note.frequency) && note.frequency > 0
    ? roundedMidiFromFrequency(note.frequency)
    : null;

  if (note.pitchClass !== target || observedMidi === null || observedMidi % 12 !== target) {
    return {
      kind: "anchor-wrong",
      note,
      label: chromaticFunctionLabel(anchorChord.root, note.pitchClass),
      observedMidi,
    };
  }

  const anchorPath = guidePathAnchorPathFromFrequency(progression, path, note.frequency);
  if (!anchorPath.accepted) {
    return {
      kind: "anchor-unplayable",
      note,
      anchorMidi: anchorPath.anchorMidi,
      targetNoteName: targetChordToneName(anchorChord, targetFunction),
      message: "That register cannot carry the full path on frets 0–12. Choose the same guide tone in another octave.",
    };
  }
  return { kind: "anchor-hit", note, anchorMidi: anchorPath.anchorMidi, path: anchorPath };
}

export const judgeGuidePathAnchorStableNoteEvent = judgeGuidePathAnchorStableNote;
export const judgeGuidePathAnchor = judgeGuidePathAnchorStableNote;
