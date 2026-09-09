import type { KeyName, TargetFunction } from "../music";
import type { AssistancePreset, PracticeMode } from "../practice";

export const MILESTONE_IDS = [
  "thirds",
  "sevenths",
  "mixed-guide-tones",
  "guide-7-3-7",
  "guide-3-7-3",
  "mixed-guide-path",
] as const;

export type MilestoneId = (typeof MILESTONE_IDS)[number];

export type MilestoneStatus = "upcoming" | "active" | "completed" | "continued-anyway";

export type LearningBlockKind =
  | "warmup"
  | "learn"
  | "practice"
  | "check"
  | "remediation"
  | "recheck"
  | "review"
  | "placement-check";

export type LearningSessionKind = "guided" | "review" | "placement";

export interface LearningTarget {
  readonly id: string;
  readonly skill: MilestoneId;
  readonly key: KeyName;
  readonly practiceMode: PracticeMode;
  readonly targetFunction: TargetFunction;
  readonly guidePathStart: TargetFunction;
  readonly assistancePreset: AssistancePreset;
  readonly chordIndex: 0 | 1 | 2;
}

export interface LearningBlock {
  readonly id: string;
  readonly kind: LearningBlockKind;
  readonly label: string;
  readonly milestoneId: MilestoneId;
  readonly targets: readonly LearningTarget[];
  readonly goalCompletions: number;
  readonly maxPresented: number;
}

export interface LearningSessionPlan {
  readonly id: string;
  readonly kind: LearningSessionKind;
  readonly sessionNumber: number;
  readonly milestoneId: MilestoneId | null;
  readonly estimatedMinutes: number;
  readonly blocks: readonly LearningBlock[];
}

export interface LearningTargetResult {
  readonly targetId: string;
  readonly skill: MilestoneId;
  readonly completed: boolean;
  readonly independent: boolean;
  readonly assisted: boolean;
  readonly firstTry: boolean;
  readonly skipped: boolean;
}

export interface LearningCheckAggregate {
  readonly independent: number;
  readonly assisted: number;
  readonly skipped: number;
  readonly completed: number;
  readonly firstTry: number;
  readonly total: number;
}

export interface MilestoneProgress {
  readonly status: MilestoneStatus;
  readonly introduced: boolean;
  readonly needsReview: boolean;
  readonly lastCheck: LearningCheckAggregate | null;
}

export interface LearningSessionCheckpoint {
  readonly planId: string;
  readonly kind: LearningSessionKind;
  readonly sessionNumber: number;
  readonly milestoneId: MilestoneId | null;
  readonly startedAt: number;
  readonly updatedAt: number;
  readonly blockIndex: number;
  readonly blockKind: LearningBlockKind;
  readonly targetIndex: number;
  readonly completedInBlock: number;
  readonly presentedInBlock: number;
  readonly needsReviewMilestones: readonly MilestoneId[];
}

export interface LearningState {
  readonly schemaVersion: 1;
  readonly activeMilestone: MilestoneId | null;
  readonly foundationsCompleted: boolean;
  readonly placementCompleted: boolean;
  readonly sessionNumber: number;
  readonly milestones: Readonly<Record<MilestoneId, MilestoneProgress>>;
  readonly suggestedSkillCheck: MilestoneId | null;
  readonly activeSession: LearningSessionCheckpoint | null;
}

export type LearningOutcomeStatus = "ready" | "needs-repeat" | "continued-anyway" | "review-complete" | "placement";

export interface LearningSessionOutcome {
  readonly kind: LearningSessionKind;
  readonly status: LearningOutcomeStatus;
  readonly milestoneId: MilestoneId | null;
  readonly check: LearningCheckAggregate | null;
  readonly needsReviewMilestones: readonly MilestoneId[];
  readonly placementRecommendation: MilestoneId | null;
  readonly placementPassed: readonly MilestoneId[];
}

export interface MilestoneDefinition {
  readonly id: MilestoneId;
  readonly title: string;
  readonly shortTitle: string;
  readonly orientation: string;
  readonly successNote: string;
}
