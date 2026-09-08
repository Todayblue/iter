import type { AssistancePreset } from "./types";

export type HintExercise = "classic" | "anchor" | "transition";

export const MAX_CLASSIC_HINT_LEVEL = 3 as const;
export const MAX_ANCHOR_HINT_LEVEL = 3 as const;
export const MAX_TRANSITION_HINT_LEVEL = 4 as const;

export const ASSISTANCE_PRESET_OPTIONS: readonly {
  readonly value: AssistancePreset;
  readonly label: "Ear" | "Guided" | "Beginner";
}[] = [
  { value: "ear", label: "Ear" },
  { value: "guided", label: "Guided" },
  { value: "beginner", label: "Beginner" },
];

export function hintBaseline(
  preset: AssistancePreset,
  exercise: HintExercise,
): number {
  if (exercise === "classic") {
    return 0;
  }
  if (exercise === "anchor") {
    return preset === "beginner" ? 2 : 0;
  }
  return preset === "ear" ? 0 : preset === "guided" ? 1 : 3;
}

export const assistanceBaseline = hintBaseline;
export const getHintBaseline = hintBaseline;

export function maxHintLevel(exercise: HintExercise): number {
  switch (exercise) {
    case "classic":
      return MAX_CLASSIC_HINT_LEVEL;
    case "anchor":
      return MAX_ANCHOR_HINT_LEVEL;
    case "transition":
      return MAX_TRANSITION_HINT_LEVEL;
  }
}

export function nextHintLevel(level: number, exercise: HintExercise): number {
  return Math.min(maxHintLevel(exercise), Math.max(0, Math.floor(level)) + 1);
}

export const increaseHintLevel = nextHintLevel;

export function hintStageLabel(level: number, exercise: HintExercise): string {
  if (exercise === "anchor") {
    return ["Ear", "Position", "Degree Map", "Note + octave"][Math.min(3, Math.max(0, level))];
  }
  if (exercise === "classic") {
    return ["Ear", "Position", "Degree Map", "Note Reveal"][Math.min(3, Math.max(0, level))];
  }
  return ["Ear", "Movement", "Position", "Degree Map", "Note Reveal"][Math.min(4, Math.max(0, level))];
}

export const labelForHintLevel = hintStageLabel;

export function nextHintLabel(level: number, exercise: HintExercise): string | null {
  const next = nextHintLevel(level, exercise);
  return next > level ? hintStageLabel(next, exercise) : null;
}

export function presetLabel(preset: AssistancePreset): "Ear" | "Guided" | "Beginner" {
  return preset === "ear" ? "Ear" : preset === "guided" ? "Guided" : "Beginner";
}
