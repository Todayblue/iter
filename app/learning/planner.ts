import type { AssistancePreset } from "../practice";
import {
  MILESTONE_IDS,
  type LearningBlock,
  type LearningCheckAggregate,
  type LearningSessionOutcome,
  type LearningSessionPlan,
  type LearningState,
  type LearningTarget,
  type LearningTargetResult,
  type MilestoneDefinition,
  type MilestoneId,
  type MilestoneProgress,
} from "./types";

export const MILESTONE_DEFINITIONS: Readonly<Record<MilestoneId, MilestoneDefinition>> = {
  thirds: {
    id: "thirds",
    title: "Find 3rds",
    shortTitle: "3rds",
    orientation: "Find the 3rd inside each chord. Hear the chord color first, then answer with one clean note.",
    successNote: "The 3rd is a guide-tone landmark: it tells your ear whether the chord feels major or minor.",
  },
  sevenths: {
    id: "sevenths",
    title: "Find 7ths",
    shortTitle: "7ths",
    orientation: "Find the 7th inside each chord. Listen for the note that often wants to resolve into the next harmony.",
    successNote: "The 7th is the other guide-tone landmark. Together, 3rds and 7ths outline the harmonic movement.",
  },
  "mixed-guide-tones": {
    id: "mixed-guide-tones",
    title: "Mixed Guide Tones",
    shortTitle: "Mixed tones",
    orientation: "Switch between 3rds and 7ths without being told one fixed function for the whole session.",
    successNote: "Choosing the requested function on demand is the bridge from isolated chord tones to voice leading.",
  },
  "guide-7-3-7": {
    id: "guide-7-3-7",
    title: "Guide Path 7 → 3 → 7",
    shortTitle: "7 → 3 → 7",
    orientation: "Establish the ii chord's 7th, then connect the nearest-register guide tone through V and I.",
    successNote: "That smooth connection is voice leading: chord tones move by the smallest useful distance through the progression.",
  },
  "guide-3-7-3": {
    id: "guide-3-7-3",
    title: "Guide Path 3 → 7 → 3",
    shortTitle: "3 → 7 → 3",
    orientation: "Establish the ii chord's 3rd, then connect the complementary nearest-register path through V and I.",
    successNote: "The complementary path gives you a second melodic thread through the same harmony.",
  },
  "mixed-guide-path": {
    id: "mixed-guide-path",
    title: "Mixed Guide Path",
    shortTitle: "Mixed paths",
    orientation: "Alternate both guide-tone paths so your ear chooses the requested voice-leading direction instead of memorizing one mode.",
    successNote: "You are now connecting both guide-tone directions across the same ii–V–I foundation.",
  },
};

const EARLY_PRACTICE_KEYS = ["C", "C", "G", "C", "F", "G", "C", "F"] as const;
const LATE_PRACTICE_KEYS = ["C", "G", "F", "C", "G", "F", "G", "C"] as const;
const EARLY_CHECK_KEYS = ["C", "G", "C", "F", "C"] as const;
const LATE_CHECK_KEYS = ["C", "G", "F", "G", "C"] as const;
const PLACEMENT_KEYS = ["C", "G", "F"] as const;
const CHORD_ORDER = [1, 2, 0, 1, 2, 0, 1, 2] as const;

export function createDefaultLearningState(): LearningState {
  return {
    schemaVersion: 1,
    activeMilestone: "thirds",
    foundationsCompleted: false,
    placementCompleted: false,
    sessionNumber: 0,
    milestones: Object.fromEntries(MILESTONE_IDS.map((id, index) => [
      id,
      createMilestoneProgress(index === 0 ? "active" : "upcoming"),
    ])) as Record<MilestoneId, MilestoneProgress>,
    suggestedSkillCheck: null,
    activeSession: null,
  };
}

export function milestoneDefinition(id: MilestoneId): MilestoneDefinition {
  return MILESTONE_DEFINITIONS[id];
}

export function createGuidedSessionPlan(state: LearningState, sessionNumber = state.sessionNumber + 1): LearningSessionPlan {
  if (state.foundationsCompleted || state.activeMilestone === null) {
    return createReviewSessionPlan(state, sessionNumber);
  }
  const milestoneId = state.activeMilestone;
  const blocks: LearningBlock[] = [];
  const warmupSkills = selectWarmupSkills(state, milestoneId);
  if (warmupSkills.length > 0) {
    blocks.push(makeWarmupBlock(warmupSkills, sessionNumber));
  }
  if (!state.milestones[milestoneId].introduced) {
    blocks.push(makeBlock("learn", milestoneId, 2, 2, sessionNumber, "beginner"));
  }
  blocks.push(makeBlock("practice", milestoneId, 5, 8, sessionNumber, "guided"));
  blocks.push(makeBlock("check", milestoneId, 5, 5, sessionNumber, "ear"));
  return {
    id: `guided-${sessionNumber}-${milestoneId}`,
    kind: "guided",
    sessionNumber,
    milestoneId,
    estimatedMinutes: 8,
    blocks,
  };
}

export function createReviewSessionPlan(state: LearningState, sessionNumber = state.sessionNumber + 1): LearningSessionPlan {
  const reviewSkills = reviewSkillSequence(state);
  const reviewTargets = makeMixedTargets("review", reviewSkills, 8, sessionNumber, "guided");
  const checkTargets = makeMixedTargets("review-check", reviewSkills, 5, sessionNumber + 1, "ear");
  return {
    id: `review-${sessionNumber}`,
    kind: "review",
    sessionNumber,
    milestoneId: null,
    estimatedMinutes: 8,
    blocks: [
      {
        id: `review-${sessionNumber}`,
        kind: "review",
        label: "Review foundations",
        milestoneId: "mixed-guide-path",
        targets: reviewTargets,
        goalCompletions: 5,
        maxPresented: 8,
      },
      {
        id: `review-check-${sessionNumber}`,
        kind: "check",
        label: "Review check",
        milestoneId: "mixed-guide-path",
        targets: checkTargets,
        goalCompletions: 5,
        maxPresented: 5,
      },
    ],
  };
}

export function createPlacementSessionPlan(state: LearningState, sessionNumber = state.sessionNumber + 1): LearningSessionPlan {
  return {
    id: `placement-${sessionNumber}`,
    kind: "placement",
    sessionNumber,
    milestoneId: null,
    estimatedMinutes: 2,
    blocks: MILESTONE_IDS.map((milestoneId, index) => ({
      id: `placement-${index + 1}-${milestoneId}`,
      kind: "placement-check" as const,
      label: `Skill check · ${MILESTONE_DEFINITIONS[milestoneId].shortTitle}`,
      milestoneId,
      targets: PLACEMENT_KEYS.map((_, targetIndex) => makeTarget(
        milestoneId,
        "placement",
        targetIndex,
        3,
        sessionNumber,
        "ear",
      )),
      goalCompletions: 3,
      maxPresented: 3,
    })),
  };
}

export function createSkillCheckSessionPlan(
  state: LearningState,
  milestoneId: MilestoneId,
  sessionNumber = state.sessionNumber + 1,
): LearningSessionPlan {
  const placement = createPlacementSessionPlan(state, sessionNumber);
  const block = placement.blocks[MILESTONE_IDS.indexOf(milestoneId)] ?? placement.blocks[0]!;
  return {
    id: `skill-check-${sessionNumber}-${milestoneId}`,
    kind: "placement",
    sessionNumber,
    milestoneId,
    estimatedMinutes: 2,
    blocks: [block],
  };
}


export function createRemediationBlocks(milestoneId: MilestoneId, sessionNumber: number): readonly LearningBlock[] {
  return [
    makeBlock("remediation", milestoneId, 3, 3, sessionNumber, "guided"),
    makeBlock("recheck", milestoneId, 3, 3, sessionNumber + 1, "ear"),
  ];
}

export function aggregateResults(results: readonly LearningTargetResult[]): LearningCheckAggregate {
  return {
    independent: results.filter((result) => result.independent).length,
    assisted: results.filter((result) => result.assisted).length,
    skipped: results.filter((result) => result.skipped).length,
    completed: results.filter((result) => result.completed).length,
    firstTry: results.filter((result) => result.firstTry).length,
    total: results.length,
  };
}

export function checkIsReady(results: readonly LearningTargetResult[]): boolean {
  const aggregate = aggregateResults(results);
  return aggregate.total === 5 && aggregate.independent >= 4;
}

export function recheckIsReady(results: readonly LearningTargetResult[]): boolean {
  const aggregate = aggregateResults(results);
  return aggregate.total === 3 && aggregate.independent === 3;
}

export function placementBlockPasses(results: readonly LearningTargetResult[]): boolean {
  const aggregate = aggregateResults(results);
  return aggregate.total === 3 && aggregate.independent === 3;
}

export function markMilestoneIntroduced(state: LearningState, milestoneId: MilestoneId): LearningState {
  if (state.milestones[milestoneId].introduced) {
    return state;
  }
  return withMilestone(state, milestoneId, {
    ...state.milestones[milestoneId],
    introduced: true,
  });
}

export function setSuggestedSkillCheck(state: LearningState, milestoneId: MilestoneId | null): LearningState {
  return { ...state, suggestedSkillCheck: milestoneId };
}

export function applyLearningOutcome(
  state: LearningState,
  outcome: LearningSessionOutcome,
  sessionNumber: number,
): LearningState {
  let next = applyReviewFlags({ ...state, activeSession: null, sessionNumber }, outcome.needsReviewMilestones);
  if (outcome.kind === "review") {
    return next;
  }
  if (outcome.kind !== "guided" || outcome.milestoneId === null) {
    return next;
  }
  const milestoneId = outcome.milestoneId;
  const current = next.milestones[milestoneId];
  if (outcome.status === "needs-repeat") {
    return withMilestone(next, milestoneId, {
      ...current,
      status: "active",
      needsReview: true,
      lastCheck: outcome.check,
    });
  }
  if (outcome.status !== "ready" && outcome.status !== "continued-anyway") {
    return next;
  }

  next = withMilestone(next, milestoneId, {
    ...current,
    status: outcome.status === "ready" ? "completed" : "continued-anyway",
    needsReview: outcome.status !== "ready",
    lastCheck: outcome.check,
  });
  const nextMilestone = nextUncompletedMilestoneAfter(next, milestoneId);
  if (!nextMilestone) {
    return {
      ...next,
      activeMilestone: null,
      foundationsCompleted: true,
      suggestedSkillCheck: null,
    };
  }
  next = withMilestone(next, nextMilestone, {
    ...next.milestones[nextMilestone],
    status: "active",
  });
  return {
    ...next,
    activeMilestone: nextMilestone,
    suggestedSkillCheck: next.suggestedSkillCheck === milestoneId ? null : next.suggestedSkillCheck,
  };
}

export function applyPlacementRecommendation(
  state: LearningState,
  recommendation: MilestoneId | null,
  passed: readonly MilestoneId[],
  sessionNumber: number,
): LearningState {
  const passedSet = new Set(passed);
  const milestones = Object.fromEntries(MILESTONE_IDS.map((id) => {
    const passedSkill = passedSet.has(id);
    const active = recommendation === id;
    return [id, {
      ...state.milestones[id],
      status: passedSkill ? "completed" : active ? "active" : "upcoming",
      introduced: passedSkill || state.milestones[id].introduced,
      needsReview: false,
      ...(passedSkill ? { lastCheck: { independent: 3, assisted: 0, skipped: 0, completed: 3, firstTry: 3, total: 3 } } : {}),
    } satisfies MilestoneProgress];
  })) as Record<MilestoneId, MilestoneProgress>;
  return {
    ...state,
    placementCompleted: true,
    sessionNumber,
    activeSession: null,
    activeMilestone: recommendation,
    foundationsCompleted: recommendation === null,
    suggestedSkillCheck: null,
    milestones,
  };
}

export function applySkillCheckRecommendation(
  state: LearningState,
  milestoneId: MilestoneId,
  passed: boolean,
  sessionNumber: number,
): LearningState {
  const current = state.milestones[milestoneId];
  const suggestedSkillCheck = state.suggestedSkillCheck === milestoneId ? null : state.suggestedSkillCheck;
  if (!passed) {
    return withMilestone(
      { ...state, sessionNumber, activeSession: null, suggestedSkillCheck },
      milestoneId,
      { ...current, needsReview: current.status === "completed" || current.status === "continued-anyway" },
    );
  }
  let next = withMilestone(
    { ...state, sessionNumber, activeSession: null, suggestedSkillCheck },
    milestoneId,
    {
      ...current,
      status: "completed",
      introduced: true,
      needsReview: false,
      lastCheck: { independent: 3, assisted: 0, skipped: 0, completed: 3, firstTry: 3, total: 3 },
    },
  );
  if (state.activeMilestone !== milestoneId) return next;
  const nextMilestone = nextUncompletedMilestoneAfter(next, milestoneId);
  if (nextMilestone === null) return { ...next, activeMilestone: null, foundationsCompleted: true };
  next = withMilestone(next, nextMilestone, { ...next.milestones[nextMilestone], status: "active" });
  return { ...next, activeMilestone: nextMilestone };
}

export function freePracticeSuggestionFor(
  skill: MilestoneId,
  results: readonly LearningTargetResult[],
): MilestoneId | null {
  const eligible = results.filter((result) => result.skill === skill);
  if (eligible.length < 5) {
    return null;
  }
  const recent = eligible.slice(-5);
  return recent.filter((result) => result.independent).length >= 4 ? skill : null;
}

function nextUncompletedMilestoneAfter(state: LearningState, milestoneId: MilestoneId): MilestoneId | null {
  const currentIndex = MILESTONE_IDS.indexOf(milestoneId);
  return MILESTONE_IDS.slice(currentIndex + 1)
    .find((candidate) => state.milestones[candidate].status !== "completed") ?? null;
}

function createMilestoneProgress(status: MilestoneProgress["status"]): MilestoneProgress {
  return { status, introduced: false, needsReview: false, lastCheck: null };
}

function makeWarmupBlock(skills: readonly MilestoneId[], sessionNumber: number): LearningBlock {
  const targets = Array.from({ length: 2 }, (_, index) => makeTarget(skills[index % skills.length] ?? "thirds", "warmup", index, 2, sessionNumber, "ear"));
  return {
    id: `warmup-${sessionNumber}`,
    kind: "warmup",
    label: "Warm-up",
    milestoneId: skills[0] ?? "thirds",
    targets,
    goalCompletions: 2,
    maxPresented: 2,
  };
}

function makeBlock(
  kind: Exclude<LearningBlock["kind"], "warmup" | "review" | "placement-check">,
  milestoneId: MilestoneId,
  goalCompletions: number,
  maxPresented: number,
  sessionNumber: number,
  assistance: AssistancePreset,
): LearningBlock {
  return {
    id: `${kind}-${sessionNumber}-${milestoneId}`,
    kind,
    label: blockLabel(kind),
    milestoneId,
    targets: Array.from({ length: maxPresented }, (_, index) => makeTarget(
      milestoneId,
      kind,
      index,
      maxPresented,
      sessionNumber,
      assistance,
    )),
    goalCompletions,
    maxPresented,
  };
}

function makeMixedTargets(
  prefix: string,
  skills: readonly MilestoneId[],
  count: number,
  sessionNumber: number,
  assistance: AssistancePreset,
): readonly LearningTarget[] {
  return Array.from({ length: count }, (_, index) => {
    const skill = skills[index % skills.length] ?? "thirds";
    return makeTarget(skill, prefix, index, count, sessionNumber, assistance);
  });
}

function makeTarget(
  milestoneId: MilestoneId,
  blockKey: string,
  targetIndex: number,
  targetCount: number,
  sessionNumber: number,
  assistancePreset: AssistancePreset,
): LearningTarget {
  const milestoneIndex = MILESTONE_IDS.indexOf(milestoneId);
  const keys = keysFor(blockKey, milestoneIndex, targetCount);
  const rotatedIndex = rotateIndex(targetIndex, keys.length, blockKey === "learn" ? 0 : sessionNumber - 1);
  const key = keys[rotatedIndex] ?? "C";
  const mixedOffset = sessionNumber + targetIndex;
  let practiceMode: LearningTarget["practiceMode"] = "thirds";
  let targetFunction: LearningTarget["targetFunction"] = "third";
  let guidePathStart: LearningTarget["guidePathStart"] = "seventh";

  if (milestoneId === "sevenths") {
    practiceMode = "sevenths";
    targetFunction = "seventh";
  } else if (milestoneId === "mixed-guide-tones") {
    const third = mixedOffset % 2 === 0;
    practiceMode = third ? "thirds" : "sevenths";
    targetFunction = third ? "third" : "seventh";
  } else if (milestoneId === "guide-7-3-7") {
    practiceMode = "guide-path";
    targetFunction = "seventh";
    guidePathStart = "seventh";
  } else if (milestoneId === "guide-3-7-3") {
    practiceMode = "guide-path";
    targetFunction = "third";
    guidePathStart = "third";
  } else if (milestoneId === "mixed-guide-path") {
    const startsOnSeventh = mixedOffset % 2 === 0;
    practiceMode = "guide-path";
    targetFunction = startsOnSeventh ? "seventh" : "third";
    guidePathStart = startsOnSeventh ? "seventh" : "third";
  }

  return {
    id: `${blockKey}-${milestoneId}-${sessionNumber}-${targetIndex}-${key}`,
    skill: milestoneId,
    key,
    practiceMode,
    targetFunction,
    guidePathStart,
    assistancePreset,
    chordIndex: CHORD_ORDER[rotateIndex(targetIndex, CHORD_ORDER.length, sessionNumber - 1)] ?? 1,
  };
}

function keysFor(blockKey: string, milestoneIndex: number, targetCount: number) {
  if (blockKey === "learn") {
    return ["C", "C"] as const;
  }
  if (blockKey === "placement") {
    return PLACEMENT_KEYS;
  }
  if (blockKey === "warmup") {
    return ["C", "G"] as const;
  }
  if (targetCount === 3) {
    return ["C", "G", "F"] as const;
  }
  if (targetCount === 5) {
    return milestoneIndex >= 2 ? LATE_CHECK_KEYS : EARLY_CHECK_KEYS;
  }
  return milestoneIndex >= 2 ? LATE_PRACTICE_KEYS : EARLY_PRACTICE_KEYS;
}

function rotateIndex(index: number, length: number, offset: number): number {
  if (length === 0) {
    return 0;
  }
  return ((index + offset) % length + length) % length;
}

function blockLabel(kind: LearningBlock["kind"]): string {
  if (kind === "learn") return "Learn";
  if (kind === "practice") return "Practice";
  if (kind === "check") return "Check";
  if (kind === "remediation") return "Focused practice";
  if (kind === "recheck") return "Re-check";
  if (kind === "review") return "Review";
  if (kind === "placement-check") return "Skill check";
  return "Warm-up";
}

function selectWarmupSkills(state: LearningState, activeMilestone: MilestoneId): readonly MilestoneId[] {
  const prior = MILESTONE_IDS.filter((id) => id !== activeMilestone && state.milestones[id].status !== "upcoming");
  const needsReview = prior.filter((id) => state.milestones[id].needsReview);
  const continued = prior.filter((id) => state.milestones[id].status === "continued-anyway" && !needsReview.includes(id));
  const completed = prior.filter((id) => !needsReview.includes(id) && !continued.includes(id));
  return [...needsReview, ...continued, ...completed].slice(0, 2);
}

function reviewSkillSequence(state: LearningState): readonly MilestoneId[] {
  const priority = MILESTONE_IDS.filter((id) => state.milestones[id].needsReview);
  const rest = MILESTONE_IDS.filter((id) => !priority.includes(id));
  return [...priority, ...rest];
}

function applyReviewFlags(state: LearningState, needsReview: readonly MilestoneId[]): LearningState {
  if (needsReview.length === 0) {
    return state;
  }
  let next = state;
  for (const milestoneId of needsReview) {
    next = withMilestone(next, milestoneId, { ...next.milestones[milestoneId], needsReview: true });
  }
  return next;
}

function withMilestone(state: LearningState, id: MilestoneId, progress: MilestoneProgress): LearningState {
  return { ...state, milestones: { ...state.milestones, [id]: progress } };
}
