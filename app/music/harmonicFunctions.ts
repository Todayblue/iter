import { ascendingInterval } from "./intervals";
import type { Chord, PitchClass } from "./types";

export const CHROMATIC_FUNCTION_LABELS = [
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
] as const;

export type ChromaticFunctionLabel = (typeof CHROMATIC_FUNCTION_LABELS)[number];

export function chromaticFunctionLabel(
  root: PitchClass | number,
  observed: PitchClass | number,
): ChromaticFunctionLabel {
  return CHROMATIC_FUNCTION_LABELS[ascendingInterval(root, observed)];
}

export function wrongFunctionLabel(chord: Chord, observed: PitchClass | number): ChromaticFunctionLabel {
  return chromaticFunctionLabel(chord.root, observed);
}
