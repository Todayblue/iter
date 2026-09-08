import type { CalibrationMetadata } from "../audio";
import type { KeyName } from "../music";
import type { TargetFunction } from "../music";
import type { AssistancePreset, PracticeMode } from "../practice";

export const PREFERENCES_STORAGE_KEY = "iter.preferences.v2";
export const LEGACY_PREFERENCES_STORAGE_KEY = "iter.preferences.v1";
export const PREFERENCES_V1_STORAGE_KEY = LEGACY_PREFERENCES_STORAGE_KEY;
export const PREFERENCES_V2_STORAGE_KEY = PREFERENCES_STORAGE_KEY;

export interface IterPreferences {
  readonly key: KeyName;
  /** The V1 target used when the selected mode is Thirds or Sevenths. */
  readonly targetFunction: TargetFunction;
  readonly practiceMode: PracticeMode;
  readonly guidePathStart: TargetFunction;
  readonly assistancePreset: AssistancePreset;
  /** V1's persisted position-hint preference; not used for Guide Path escalation. */
  readonly showHint: boolean;
  readonly preferredInputId: string | null;
  readonly calibrationByDevice: Readonly<Record<string, CalibrationMetadata>>;
}

export const DEFAULT_PREFERENCES: IterPreferences = {
  key: "C",
  targetFunction: "third",
  practiceMode: "thirds",
  guidePathStart: "seventh",
  assistancePreset: "guided",
  showHint: false,
  preferredInputId: null,
  calibrationByDevice: {},
};

export function loadPreferences(storage?: Storage): IterPreferences {
  const activeStorage = storage ?? getLocalStorage();
  if (!activeStorage) {
    return DEFAULT_PREFERENCES;
  }

  const currentRaw = readStorage(activeStorage, PREFERENCES_STORAGE_KEY);
  const current = parseObject(currentRaw);
  if (current) {
    return sanitizePreferences(current);
  }

  const legacy = parseObject(readStorage(activeStorage, LEGACY_PREFERENCES_STORAGE_KEY));
  if (legacy) {
    const migrated = migrateV1Preferences(legacy);
    writePreferences(migrated, activeStorage);
    return migrated;
  }

  return DEFAULT_PREFERENCES;
}

export function savePreferences(preferences: IterPreferences, storage?: Storage): void {
  const activeStorage = storage ?? getLocalStorage();
  if (!activeStorage) {
    return;
  }
  writePreferences(sanitizePreferences(preferences as unknown as Record<string, unknown>), activeStorage);
}

export function updatePreferences(
  update: Partial<IterPreferences>,
  storage?: Storage,
): IterPreferences {
  const next = { ...loadPreferences(storage), ...update };
  const sanitized = sanitizePreferences(next as unknown as Record<string, unknown>);
  savePreferences(sanitized, storage);
  return sanitized;
}

function migrateV1Preferences(candidate: Record<string, unknown>): IterPreferences {
  const targetFunction = candidate.targetFunction === "seventh" ? "seventh" : "third";
  return sanitizePreferences({
    ...candidate,
    targetFunction,
    // V1 had separate target sessions. Preserve that choice instead of opting
    // an existing player into the new Guide Path mode.
    practiceMode: targetFunction === "seventh" ? "sevenths" : "thirds",
    guidePathStart: "seventh",
    assistancePreset: "guided",
  });
}

function sanitizePreferences(candidate: Record<string, unknown>): IterPreferences {
  const key = isKeyName(candidate.key) ? candidate.key : DEFAULT_PREFERENCES.key;
  const targetFunction = candidate.targetFunction === "seventh" ? "seventh" : "third";
  const practiceMode = isPracticeMode(candidate.practiceMode)
    ? candidate.practiceMode
    : DEFAULT_PREFERENCES.practiceMode;
  const guidePathStart = candidate.guidePathStart === "third" ? "third" : "seventh";
  const assistancePreset = isAssistancePreset(candidate.assistancePreset)
    ? candidate.assistancePreset
    : DEFAULT_PREFERENCES.assistancePreset;

  return {
    key,
    targetFunction,
    practiceMode,
    guidePathStart,
    assistancePreset,
    showHint: candidate.showHint === true,
    preferredInputId: typeof candidate.preferredInputId === "string" && candidate.preferredInputId.length > 0
      ? candidate.preferredInputId
      : null,
    calibrationByDevice: sanitizeCalibrationByDevice(candidate.calibrationByDevice),
  };
}

function sanitizeCalibrationByDevice(value: unknown): Readonly<Record<string, CalibrationMetadata>> {
  if (!isRecord(value)) {
    return {};
  }
  const result: Record<string, CalibrationMetadata> = {};
  for (const [deviceId, candidate] of Object.entries(value)) {
    if (!isRecord(candidate) || !isCalibrationStatus(candidate.status)) {
      continue;
    }
    result[deviceId] = {
      status: candidate.status,
      calibratedAt: finiteNumber(candidate.calibratedAt, 0),
      deviceId: typeof candidate.deviceId === "string" ? candidate.deviceId : null,
      sampleRate: finiteNumber(candidate.sampleRate, 0),
      rmsDb: finiteNumber(candidate.rmsDb, 0),
      noiseDb: finiteNumber(candidate.noiseDb, 0),
      peak: finiteNumber(candidate.peak, 0),
    };
  }
  return result;
}

function isPracticeMode(value: unknown): value is PracticeMode {
  return value === "thirds" || value === "sevenths" || value === "guide-path";
}

function isAssistancePreset(value: unknown): value is AssistancePreset {
  return value === "ear" || value === "guided" || value === "beginner";
}

function isCalibrationStatus(value: unknown): value is CalibrationMetadata["status"] {
  return value === "sampling" || value === "ready" || value === "too-quiet" || value === "clipping" || value === "too-noisy";
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function isKeyName(value: unknown): value is KeyName {
  return typeof value === "string" && ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"].includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseObject(raw: string | null): Record<string, unknown> | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readStorage(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writePreferences(preferences: IterPreferences, storage: Storage): void {
  try {
    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Storage is an optional convenience. Practice remains local and functional if it is unavailable.
  }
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
