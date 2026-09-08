import { normalizePitchClass } from "./notes";
import type { PitchClass } from "./types";

export const INTERVAL_SEMITONES = {
  unison: 0,
  minorSecond: 1,
  majorSecond: 2,
  minorThird: 3,
  majorThird: 4,
  perfectFourth: 5,
  tritone: 6,
  perfectFifth: 7,
  minorSixth: 8,
  majorSixth: 9,
  minorSeventh: 10,
  majorSeventh: 11,
  octave: 12,
} as const;

export function transposePitchClass(
  pitchClass: PitchClass | number,
  semitones: number,
): PitchClass {
  return normalizePitchClass(pitchClass + semitones);
}

export function ascendingInterval(
  from: PitchClass | number,
  to: PitchClass | number,
): number {
  return ((to - from) % 12 + 12) % 12;
}
