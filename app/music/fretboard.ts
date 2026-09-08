import { normalizePitchClass } from "./notes";
import type {
  Chord,
  FretboardPosition,
  MidiFretboardPosition,
  PitchClass,
  TargetFunction,
} from "./types";
import { targetPitchClass } from "./chords";

export const STANDARD_TUNING: readonly { readonly string: number; readonly openPitchClass: PitchClass }[] = [
  { string: 6, openPitchClass: 4 },
  { string: 5, openPitchClass: 9 },
  { string: 4, openPitchClass: 2 },
  { string: 3, openPitchClass: 7 },
  { string: 2, openPitchClass: 11 },
  { string: 1, openPitchClass: 4 },
];

export const STANDARD_TUNING_MIDI: readonly {
  readonly string: number;
  readonly openMidi: number;
  readonly openPitchClass: PitchClass;
}[] = [
  { string: 6, openMidi: 40, openPitchClass: 4 }, // E2
  { string: 5, openMidi: 45, openPitchClass: 9 }, // A2
  { string: 4, openMidi: 50, openPitchClass: 2 }, // D3
  { string: 3, openMidi: 55, openPitchClass: 7 }, // G3
  { string: 2, openMidi: 59, openPitchClass: 11 }, // B3
  { string: 1, openMidi: 64, openPitchClass: 4 }, // E4
];

export const SUPPORTED_MIN_FRET = 0;
export const SUPPORTED_MAX_FRET = 12;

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

export function midiAtPosition(string: number, fret: number): number {
  const tuning = STANDARD_TUNING_MIDI.find((candidate) => candidate.string === string);
  if (!tuning) {
    throw new Error(`Unsupported guitar string: ${string}`);
  }
  return tuning.openMidi + fret;
}

export const midiAtFret = midiAtPosition;

export function fretboardMidiPositions(
  midi: number,
  minFret = SUPPORTED_MIN_FRET,
  maxFret = SUPPORTED_MAX_FRET,
): readonly MidiFretboardPosition[] {
  const targetMidi = Math.round(midi);
  const positions: MidiFretboardPosition[] = [];
  for (const tuning of STANDARD_TUNING_MIDI) {
    for (let fret = minFret; fret <= maxFret; fret += 1) {
      if (tuning.openMidi + fret === targetMidi) {
        positions.push({
          string: tuning.string,
          fret,
          midi: targetMidi,
          pitchClass: normalizePitchClass(targetMidi),
        });
      }
    }
  }
  return positions;
}

export const exactFretboardPositions = fretboardMidiPositions;
export const fretboardPositionsForMidi = fretboardMidiPositions;
export const midiPositions = fretboardMidiPositions;

export function targetFretboardPositions(
  chord: Chord,
  target: TargetFunction,
  minFret = 0,
  maxFret = 12,
): readonly FretboardPosition[] {
  return fretboardPositions(targetPitchClass(chord, target), minFret, maxFret);
}

export function targetFretboardMidiPositions(
  midi: number,
  minFret = SUPPORTED_MIN_FRET,
  maxFret = SUPPORTED_MAX_FRET,
): readonly MidiFretboardPosition[] {
  return fretboardMidiPositions(midi, minFret, maxFret);
}
