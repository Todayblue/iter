import type { Key, PitchClass } from "./types";

export const KEY_NAMES = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
] as const;

export type KeyName = (typeof KEY_NAMES)[number];

export const KEY_OPTIONS: readonly Key[] = KEY_NAMES.map((name, pitchClass) => ({
  name,
  pitchClass: pitchClass as PitchClass,
}));

export const FLAT_NOTE_NAMES = [
  "C",
  "Db",
  "D",
  "Eb",
  "E",
  "F",
  "Gb",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
] as const;

export const SHARP_NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
] as const;

const NOTE_TO_PITCH_CLASS: Record<string, PitchClass> = {
  C: 0,
  "B#": 0,
  "C#": 1,
  Db: 1,
  "D#": 3,
  Eb: 3,
  D: 2,
  E: 4,
  Fb: 4,
  "E#": 5,
  F: 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

const SCIENTIFIC_NOTE_NAMES = SHARP_NOTE_NAMES;

export function normalizePitchClass(value: number): PitchClass {
  const normalized = ((Math.round(value) % 12) + 12) % 12;
  return normalized as PitchClass;
}

/**
 * Converts a frequency using the same A4=440 MIDI representation used by the
 * audio pitch pipeline. The result is intentionally not rounded here.
 */
export function frequencyToMidi(frequency: number): number {
  return 69 + 12 * Math.log2(frequency / 440);
}

export function roundedMidiFromFrequency(frequency: number): number {
  return Math.round(frequencyToMidi(frequency));
}

/**
 * Formats a MIDI note using Scientific Pitch Notation (MIDI 60 is C4).
 * MIDI values are rounded because Iter's answer identity is an integer MIDI
 * note at the Stable Note boundary.
 */
export function scientificPitchNotation(midi: number): string {
  if (!Number.isFinite(midi)) {
    throw new Error(`Invalid MIDI note: ${midi}`);
  }
  const roundedMidi = Math.round(midi);
  const pitchClass = normalizePitchClass(roundedMidi);
  const octave = Math.floor(roundedMidi / 12) - 1;
  return `${SCIENTIFIC_NOTE_NAMES[pitchClass]}${octave}`;
}

export function scientificPitchNotationForNote(noteName: string, midi: number): string {
  if (!Number.isFinite(midi)) {
    throw new Error(`Invalid MIDI note: ${midi}`);
  }
  const match = noteName.trim().match(/^([A-Ga-g])([#b♯♭]*)$/);
  if (!match) {
    throw new Error(`Invalid spelled note name: ${noteName}`);
  }
  const naturalPitchClass = ({
    C: 0,
    D: 2,
    E: 4,
    F: 5,
    G: 7,
    A: 9,
    B: 11,
  } as Record<string, number>)[match[1].toUpperCase()];
  const accidental = match[2].replaceAll("♯", "#").replaceAll("♭", "b");
  const accidentalOffset = accidental.split("").reduce(
    (offset, symbol) => offset + (symbol === "#" ? 1 : -1),
    0,
  );
  const roundedMidi = Math.round(midi);
  const octaveNumerator = roundedMidi - naturalPitchClass - accidentalOffset;
  if (octaveNumerator % 12 !== 0) {
    throw new Error(`Spelled note ${noteName} does not match MIDI ${midi}`);
  }
  const octave = octaveNumerator / 12 - 1;
  return `${match[1].toUpperCase()}${accidental}${octave}`;
}

export const midiToScientificPitchNotation = scientificPitchNotation;
export const formatScientificPitchNotation = scientificPitchNotation;

export function pitchClassFromNote(note: string | number): PitchClass {
  if (typeof note === "number") {
    return normalizePitchClass(note);
  }

  const match = note.trim().match(/^([A-Ga-g])([#b♯♭]?)/);
  if (!match) {
    throw new Error(`Invalid note name: ${note}`);
  }

  const letter = match[1].toUpperCase();
  const accidental = match[2].replace("♯", "#").replace("♭", "b");
  const pitchClass = NOTE_TO_PITCH_CLASS[`${letter}${accidental}`];
  if (pitchClass === undefined) {
    throw new Error(`Invalid note name: ${note}`);
  }
  return pitchClass;
}

export function noteNameFromPitchClass(
  pitchClass: PitchClass | number,
  spelling: "flat" | "sharp" = "flat",
): string {
  const names = spelling === "flat" ? FLAT_NOTE_NAMES : SHARP_NOTE_NAMES;
  return names[normalizePitchClass(pitchClass)];
}

export function keyFromName(name: string): Key {
  const normalizedName = name.trim();
  const pitchClass = pitchClassFromNote(normalizedName);
  const key = KEY_OPTIONS.find((option) => option.pitchClass === pitchClass);
  if (!key) {
    throw new Error(`Unsupported key: ${name}`);
  }
  return key;
}

export function keyFromPitchClass(pitchClass: PitchClass | number): Key {
  return KEY_OPTIONS[normalizePitchClass(pitchClass)];
}
