import { normalizePitchClass } from "./notes";
import type { Chord, FretboardPosition, PitchClass, TargetFunction } from "./types";
import { targetPitchClass } from "./chords";

export const STANDARD_TUNING: readonly { readonly string: number; readonly openPitchClass: PitchClass }[] = [
  { string: 6, openPitchClass: 4 },
  { string: 5, openPitchClass: 9 },
  { string: 4, openPitchClass: 2 },
  { string: 3, openPitchClass: 7 },
  { string: 2, openPitchClass: 11 },
  { string: 1, openPitchClass: 4 },
];

export function fretboardPositions(
  pitchClass: PitchClass | number,
  minFret = 0,
  maxFret = 12,
): readonly FretboardPosition[] {
  const target = normalizePitchClass(pitchClass);
  const positions: FretboardPosition[] = [];
  for (const tuning of STANDARD_TUNING) {
    for (let fret = minFret; fret <= maxFret; fret += 1) {
      if (normalizePitchClass(tuning.openPitchClass + fret) === target) {
        positions.push({ string: tuning.string, fret, pitchClass: target });
      }
    }
  }
  return positions;
}

export function targetFretboardPositions(
  chord: Chord,
  target: TargetFunction,
  minFret = 0,
  maxFret = 12,
): readonly FretboardPosition[] {
  return fretboardPositions(targetPitchClass(chord, target), minFret, maxFret);
}
