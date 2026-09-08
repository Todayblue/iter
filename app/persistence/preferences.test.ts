import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREFERENCES,
  LEGACY_PREFERENCES_STORAGE_KEY,
  PREFERENCES_STORAGE_KEY,
  loadPreferences,
  savePreferences,
} from "./preferences";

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

  it("migrates V1 preferences once without opting into Guide Path", () => {
    const store = storage();
    store.setItem(LEGACY_PREFERENCES_STORAGE_KEY, JSON.stringify({
      key: "Bb",
      targetFunction: "seventh",
      showHint: true,
      preferredInputId: "mic-2",
      calibrationByDevice: {
        "mic-2": {
          status: "ready",
          calibratedAt: 123,
          deviceId: "mic-2",
          sampleRate: 48000,
          rmsDb: -25,
          noiseDb: -60,
          peak: 0.5,
        },
      },
    }));

    expect(loadPreferences(store)).toMatchObject({
      key: "Bb",
      targetFunction: "seventh",
      practiceMode: "sevenths",
      showHint: true,
      preferredInputId: "mic-2",
      guidePathStart: "seventh",
      assistancePreset: "guided",
    });
    expect(store.getItem(PREFERENCES_STORAGE_KEY)).toContain('"practiceMode":"sevenths"');
    expect(loadPreferences(store).calibrationByDevice["mic-2"]).toMatchObject({ sampleRate: 48000 });
  });

  it("sanitizes partial V2 data to safe setup defaults and never loads session state", () => {
    const store = storage();
    store.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify({
      key: "not-a-key",
      practiceMode: "guide-path",
      assistancePreset: "not-a-preset",
      anchorMidi: 60,
      currentTransition: "V->I",
      calibrationByDevice: { broken: { status: "ready" } },
    }));

    const loaded = loadPreferences(store);
    expect(loaded).toMatchObject({
      key: "C",
      practiceMode: "guide-path",
      guidePathStart: "seventh",
      assistancePreset: "guided",
      calibrationByDevice: {},
    });
    expect(loaded).not.toHaveProperty("anchorMidi");
    expect(loaded).not.toHaveProperty("currentTransition");
  });
});
