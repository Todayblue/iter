import { chromaticFunctionLabel, targetPitchClass } from "../music";
import type { Chord, TargetFunction } from "../music";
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
