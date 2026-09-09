import {
  MILESTONE_IDS,
  createDefaultLearningState,
  type LearningBlockKind,
  type LearningCheckAggregate,
  type LearningSessionCheckpoint,
  type LearningSessionKind,
  type LearningState,
  type MilestoneId,
  type MilestoneProgress,
  type MilestoneStatus,
} from "../learning";

export const LEARNING_STORAGE_KEY = "iter.learning.v1";
export const ACTIVE_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export type LearningStorageIssue = "unavailable" | "corrupt" | "unsupported" | null;

export interface LearningLoadResult {
  readonly state: LearningState;
  readonly issue: LearningStorageIssue;
}

export function loadLearningState(storage?: Storage, now = Date.now()): LearningLoadResult {
  const activeStorage = storage ?? getLocalStorage();
  if (!activeStorage) {
    return { state: createDefaultLearningState(), issue: "unavailable" };
  }
  let raw: string | null;
  try {
    raw = activeStorage.getItem(LEARNING_STORAGE_KEY);
  } catch {
    return { state: createDefaultLearningState(), issue: "unavailable" };
  }
  if (!raw) {
    return { state: createDefaultLearningState(), issue: null };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { state: createDefaultLearningState(), issue: "corrupt" };
  }
  if (!isRecord(parsed)) {
    return { state: createDefaultLearningState(), issue: "corrupt" };
  }
  if (parsed.schemaVersion !== 1) {
    return { state: createDefaultLearningState(), issue: "unsupported" };
  }
  return { state: sanitizeLearningState(parsed, now), issue: null };
}

export function saveLearningState(state: LearningState, storage?: Storage): boolean {
  const activeStorage = storage ?? getLocalStorage();
  if (!activeStorage) {
    return false;
  }
  try {
    activeStorage.setItem(LEARNING_STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function resetLearningState(storage?: Storage): boolean {
  const activeStorage = storage ?? getLocalStorage();
  if (!activeStorage) {
    return false;
  }
  try {
    activeStorage.removeItem(LEARNING_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

function sanitizeLearningState(candidate: Record<string, unknown>, now: number): LearningState {
  const fallback = createDefaultLearningState();
  const rawMilestones = isRecord(candidate.milestones) ? candidate.milestones : {};
  const milestones = Object.fromEntries(MILESTONE_IDS.map((id) => [
    id,
    sanitizeMilestoneProgress(rawMilestones[id], fallback.milestones[id]),
  ])) as Record<MilestoneId, MilestoneProgress>;
  const foundationsCompleted = candidate.foundationsCompleted === true;
  const activeMilestone = foundationsCompleted
    ? null
    : isMilestoneId(candidate.activeMilestone)
      ? candidate.activeMilestone
      : firstActiveMilestone(milestones) ?? fallback.activeMilestone;
  return {
    schemaVersion: 1,
    activeMilestone,
    foundationsCompleted,
    placementCompleted: candidate.placementCompleted === true,
    sessionNumber: nonNegativeInteger(candidate.sessionNumber, 0),
    milestones,
    suggestedSkillCheck: isMilestoneId(candidate.suggestedSkillCheck) ? candidate.suggestedSkillCheck : null,
    activeSession: sanitizeCheckpoint(candidate.activeSession, now),
  };
}

function sanitizeMilestoneProgress(value: unknown, fallback: MilestoneProgress): MilestoneProgress {
  if (!isRecord(value)) {
    return fallback;
  }
  return {
    status: isMilestoneStatus(value.status) ? value.status : fallback.status,
    introduced: value.introduced === true,
    needsReview: value.needsReview === true,
    lastCheck: sanitizeCheck(value.lastCheck),
  };
}

function sanitizeCheck(value: unknown): LearningCheckAggregate | null {
  if (!isRecord(value)) {
    return null;
  }
  const total = nonNegativeInteger(value.total, 0);
  if (total <= 0 || total > 32) {
    return null;
  }
  return {
    independent: boundedInteger(value.independent, total),
    assisted: boundedInteger(value.assisted, total),
    skipped: boundedInteger(value.skipped, total),
    completed: boundedInteger(value.completed, total),
    firstTry: boundedInteger(value.firstTry, total),
    total,
  };
}

function sanitizeCheckpoint(value: unknown, now: number): LearningSessionCheckpoint | null {
  if (!isRecord(value)) {
    return null;
  }
  const updatedAt = finiteNumber(value.updatedAt, 0);
  if (updatedAt <= 0 || now - updatedAt > ACTIVE_SESSION_TTL_MS) {
    return null;
  }
  if (!isSessionKind(value.kind) || !isBlockKind(value.blockKind)) {
    return null;
  }
  const milestoneId = value.milestoneId === null ? null : isMilestoneId(value.milestoneId) ? value.milestoneId : null;
  const atomic = value.blockKind === "check" || value.blockKind === "recheck" || value.blockKind === "placement-check";
  return {
    planId: typeof value.planId === "string" && value.planId.length > 0 ? value.planId : "",
    kind: value.kind,
    sessionNumber: nonNegativeInteger(value.sessionNumber, 0),
    milestoneId,
    startedAt: finiteNumber(value.startedAt, updatedAt),
    updatedAt,
    blockIndex: nonNegativeInteger(value.blockIndex, 0),
    blockKind: value.blockKind,
    targetIndex: atomic ? 0 : nonNegativeInteger(value.targetIndex, 0),
    completedInBlock: atomic ? 0 : nonNegativeInteger(value.completedInBlock, 0),
    presentedInBlock: atomic ? 0 : nonNegativeInteger(value.presentedInBlock, 0),
    needsReviewMilestones: Array.isArray(value.needsReviewMilestones)
      ? value.needsReviewMilestones.filter(isMilestoneId)
      : [],
  };
}

function firstActiveMilestone(milestones: Readonly<Record<MilestoneId, MilestoneProgress>>): MilestoneId | null {
  return MILESTONE_IDS.find((id) => milestones[id].status === "active") ?? null;
}

function isMilestoneId(value: unknown): value is MilestoneId {
  return typeof value === "string" && (MILESTONE_IDS as readonly string[]).includes(value);
}

function isMilestoneStatus(value: unknown): value is MilestoneStatus {
  return value === "upcoming" || value === "active" || value === "completed" || value === "continued-anyway";
}

function isSessionKind(value: unknown): value is LearningSessionKind {
  return value === "guided" || value === "review" || value === "placement";
}

function isBlockKind(value: unknown): value is LearningBlockKind {
  return value === "warmup" || value === "learn" || value === "practice" || value === "check" ||
    value === "remediation" || value === "recheck" || value === "review" || value === "placement-check";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function nonNegativeInteger(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : fallback;
}

function boundedInteger(value: unknown, max: number): number {
  const integer = nonNegativeInteger(value, 0);
  return Math.min(integer, max);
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
