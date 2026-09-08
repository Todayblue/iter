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

export function normalizePitchClass(value: number): PitchClass {
  const normalized = ((Math.round(value) % 12) + 12) % 12;
  return normalized as PitchClass;
}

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
