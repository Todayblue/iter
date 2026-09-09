import { describe, expect, it } from "vitest";
import { createDefaultLearningState } from "../learning";
import {
  ACTIVE_SESSION_TTL_MS,
  LEARNING_STORAGE_KEY,
  loadLearningState,
  resetLearningState,
  saveLearningState,
} from "./learning";
import { PREFERENCES_STORAGE_KEY } from "./preferences";

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  get length() { return this.values.size; }
  clear() { this.values.clear(); }
  getItem(key: string) { return this.values.get(key) ?? null; }
  key(index: number) { return [...this.values.keys()][index] ?? null; }
  removeItem(key: string) { this.values.delete(key); }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

describe("V1.2 learning persistence", () => {
  it("defaults safely and round-trips only the separate learning record", () => {
    const storage = new MemoryStorage();
    const state = createDefaultLearningState();
    expect(loadLearningState(storage).state).toEqual(state);
    expect(saveLearningState({ ...state, sessionNumber: 3 }, storage)).toBe(true);
    expect(loadLearningState(storage).state.sessionNumber).toBe(3);
    expect(storage.getItem(LEARNING_STORAGE_KEY)).toContain('"schemaVersion":1');
  });

  it("expires only active-session checkpoints after 24 hours", () => {
    const storage = new MemoryStorage();
    const now = 10_000_000;
    const state = createDefaultLearningState();
    saveLearningState({
      ...state,
      sessionNumber: 4,
      milestones: { ...state.milestones, thirds: { ...state.milestones.thirds, status: "completed" } },
      activeSession: {
        planId: "guided-5-sevenths",
        kind: "guided",
        sessionNumber: 5,
        milestoneId: "sevenths",
        startedAt: now - 2000,
        updatedAt: now - ACTIVE_SESSION_TTL_MS - 1,
        blockIndex: 2,
        blockKind: "practice",
        targetIndex: 3,
        completedInBlock: 3,
        presentedInBlock: 3,
        needsReviewMilestones: [],
      },
    }, storage);
    const loaded = loadLearningState(storage, now).state;
    expect(loaded.activeSession).toBeNull();
    expect(loaded.sessionNumber).toBe(4);
    expect(loaded.milestones.thirds.status).toBe("completed");
  });

  it("resets atomic Check checkpoints to zero while keeping resumable Practice aggregates", () => {
    const storage = new MemoryStorage();
    const now = 1000;
    const base = createDefaultLearningState();
    const common = {
      planId: "guided-1-thirds",
      kind: "guided" as const,
      sessionNumber: 1,
      milestoneId: "thirds" as const,
      startedAt: now,
      updatedAt: now,
      blockIndex: 2,
      targetIndex: 3,
      completedInBlock: 3,
      presentedInBlock: 3,
      needsReviewMilestones: [] as const,
    };
    saveLearningState({ ...base, activeSession: { ...common, blockKind: "check" } }, storage);
    expect(loadLearningState(storage, now).state.activeSession).toMatchObject({ targetIndex: 0, completedInBlock: 0, presentedInBlock: 0 });
    saveLearningState({ ...base, activeSession: { ...common, blockKind: "practice" } }, storage);
    expect(loadLearningState(storage, now).state.activeSession).toMatchObject({ targetIndex: 3, completedInBlock: 3, presentedInBlock: 3 });
  });

  it("reports malformed and unsupported learning data without touching preferences", () => {
    const storage = new MemoryStorage();
    storage.setItem(PREFERENCES_STORAGE_KEY, '{"key":"G"}');
    storage.setItem(LEARNING_STORAGE_KEY, "{oops");
    expect(loadLearningState(storage).issue).toBe("corrupt");
    expect(storage.getItem(PREFERENCES_STORAGE_KEY)).toBe('{"key":"G"}');
    storage.setItem(LEARNING_STORAGE_KEY, JSON.stringify({ schemaVersion: 99 }));
    expect(loadLearningState(storage).issue).toBe("unsupported");
    expect(storage.getItem(PREFERENCES_STORAGE_KEY)).toBe('{"key":"G"}');
  });

  it("resets learning progress without deleting preferences or calibration data", () => {
    const storage = new MemoryStorage();
    storage.setItem(PREFERENCES_STORAGE_KEY, '{"preferredInputId":"mic","calibrationByDevice":{"mic":{"status":"ready"}}}');
    saveLearningState(createDefaultLearningState(), storage);
    expect(resetLearningState(storage)).toBe(true);
    expect(storage.getItem(LEARNING_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(PREFERENCES_STORAGE_KEY)).not.toBeNull();
  });

  it("fails open to ephemeral practice when storage is unavailable", () => {
    const storage = new MemoryStorage();
    storage.getItem = () => { throw new Error("blocked"); };
    expect(loadLearningState(storage).issue).toBe("unavailable");
    storage.setItem = () => { throw new Error("blocked"); };
    expect(saveLearningState(createDefaultLearningState(), storage)).toBe(false);
  });
});
