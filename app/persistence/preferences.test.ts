import { describe, expect, it } from "vitest";
import { DEFAULT_PREFERENCES, PREFERENCES_STORAGE_KEY, loadPreferences, savePreferences } from "./preferences";

function storage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    clear() { values.clear(); },
    getItem(key) { return values.get(key) ?? null; },
    key(index) { return [...values.keys()][index] ?? null; },
    removeItem(key) { values.delete(key); },
    setItem(key, value) { values.set(key, value); },
  };
}

describe("local preferences", () => {
  it("persists choices and calibration metadata only", () => {
    const store = storage();
    const preferences = {
      ...DEFAULT_PREFERENCES,
      key: "Bb" as const,
      targetFunction: "seventh" as const,
      calibrationByDevice: {
        default: {
          status: "ready" as const,
          calibratedAt: 123,
          deviceId: null,
          sampleRate: 44100,
          rmsDb: -25,
          noiseDb: -60,
          peak: 0.5,
        },
      },
    };
    savePreferences(preferences, store);
    expect(store.getItem(PREFERENCES_STORAGE_KEY)).not.toContain("audio");
    expect(loadPreferences(store)).toEqual(preferences);
  });

  it("falls back safely when stored JSON is malformed", () => {
    const store = storage();
    store.setItem(PREFERENCES_STORAGE_KEY, "not-json");
    expect(loadPreferences(store)).toEqual(DEFAULT_PREFERENCES);
  });
});
