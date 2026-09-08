import type { CalibrationMetadata } from "../audio";
import type { KeyName } from "../music";
import type { TargetFunction } from "../music";

export const PREFERENCES_STORAGE_KEY = "iter.preferences.v1";

export interface IterPreferences {
  readonly key: KeyName;
  readonly targetFunction: TargetFunction;
  readonly showHint: boolean;
  readonly preferredInputId: string | null;
  readonly calibrationByDevice: Readonly<Record<string, CalibrationMetadata>>;
}

export const DEFAULT_PREFERENCES: IterPreferences = {
  key: "C",
  targetFunction: "third",
  showHint: false,
  preferredInputId: null,
  calibrationByDevice: {},
};

export function loadPreferences(storage?: Storage): IterPreferences {
  const activeStorage = storage ?? getLocalStorage();
  if (!activeStorage) {
    return DEFAULT_PREFERENCES;
  }

  try {
    const raw = activeStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_PREFERENCES;
    }
    const parsed = JSON.parse(raw) as Partial<IterPreferences>;
    return sanitizePreferences(parsed);
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function savePreferences(preferences: IterPreferences, storage?: Storage): void {
  const activeStorage = storage ?? getLocalStorage();
  if (!activeStorage) {
    return;
  }
  try {
    activeStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Storage is an optional convenience. Practice remains local and functional if it is unavailable.
  }
}

export function updatePreferences(
  update: Partial<IterPreferences>,
  storage?: Storage,
): IterPreferences {
  const next = { ...loadPreferences(storage), ...update };
  savePreferences(next, storage);
  return next;
}

function sanitizePreferences(candidate: Partial<IterPreferences>): IterPreferences {
  const key = isKeyName(candidate.key) ? candidate.key : DEFAULT_PREFERENCES.key;
  const targetFunction = candidate.targetFunction === "seventh" ? "seventh" : "third";
  const calibrationByDevice =
    candidate.calibrationByDevice && typeof candidate.calibrationByDevice === "object"
      ? candidate.calibrationByDevice
      : {};
  return {
    key,
    targetFunction,
    showHint: candidate.showHint === true,
    preferredInputId: typeof candidate.preferredInputId === "string" ? candidate.preferredInputId : null,
    calibrationByDevice,
  };
}

function isKeyName(value: unknown): value is KeyName {
  return typeof value === "string" && ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"].includes(value);
}

function getLocalStorage(): Storage | undefined {
  if (typeof window === "undefined") {
    return undefined;
  }
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
