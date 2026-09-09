import { createActor } from "xstate";
import { describe, expect, it } from "vitest";
import {
  MILESTONE_IDS,
  aggregateResults,
  applyLearningOutcome,
  applySkillCheckRecommendation,
  applyPlacementRecommendation,
  checkIsReady,
  createDefaultLearningState,
  createGuidedSessionPlan,
  createLearningMachine,
  createPlacementSessionPlan,
  createReviewSessionPlan,
  freePracticeSuggestionFor,
  learningCheckpoint,
  placementBlockPasses,
  recheckIsReady,
  type LearningBlock,
  type LearningSessionPlan,
  type LearningTargetResult,
  type MilestoneId,
} from "./index";

function result(
  targetId: string,
  skill: MilestoneId,
  options: Partial<LearningTargetResult> = {},
): LearningTargetResult {
  const independent = options.independent ?? true;
  const skipped = options.skipped ?? false;
  const completed = options.completed ?? !skipped;
  return {
    targetId,
    skill,
    completed,
    independent: skipped ? false : independent,
    assisted: options.assisted ?? (!skipped && !independent),
    firstTry: skipped ? false : options.firstTry ?? independent,
    skipped,
  };
}

function planWithBlock(block: LearningBlock, kind: LearningSessionPlan["kind"] = "guided"): LearningSessionPlan {
  return {
    id: `test-${kind}-${block.id}`,
    kind,
    sessionNumber: 1,
    milestoneId: kind === "guided" ? block.milestoneId : null,
    estimatedMinutes: 8,
    blocks: [block],
  };
}

describe("V1.2 learning planner", () => {
  it("starts a finite six-milestone path with Find 3rds active", () => {
    const state = createDefaultLearningState();
    expect(MILESTONE_IDS).toEqual([
      "thirds",
      "sevenths",
      "mixed-guide-tones",
      "guide-7-3-7",
      "guide-3-7-3",
      "mixed-guide-path",
    ]);
    expect(state.activeMilestone).toBe("thirds");
    expect(state.milestones.thirds.status).toBe("active");
    expect(state.foundationsCompleted).toBe(false);
  });

  it("builds deterministic guided sessions with the approved block budgets and C/G/F transfer", () => {
    const state = createDefaultLearningState();
    const plan = createGuidedSessionPlan(state, 1);
    const replay = createGuidedSessionPlan(state, 1);
    expect(replay).toEqual(plan);
    expect(plan.blocks.map((block) => [block.kind, block.goalCompletions, block.maxPresented])).toEqual([
      ["learn", 2, 2],
      ["practice", 5, 8],
      ["check", 5, 5],
    ]);
    expect(plan.blocks[0]?.targets.map((target) => target.key)).toEqual(["C", "C"]);
    expect(new Set(plan.blocks[2]?.targets.map((target) => target.key))).toEqual(new Set(["C", "G", "F"]));
    expect(plan.blocks[0]?.targets.every((target) => target.assistancePreset === "beginner")).toBe(true);
    expect(plan.blocks[1]?.targets.every((target) => target.assistancePreset === "guided")).toBe(true);
    expect(plan.blocks[2]?.targets.every((target) => target.assistancePreset === "ear")).toBe(true);
  });

  it("rotates target order across sessions without becoming random", () => {
    const state = createDefaultLearningState();
    const first = createGuidedSessionPlan(state, 1).blocks.find((block) => block.kind === "practice")!;
    const second = createGuidedSessionPlan(state, 2).blocks.find((block) => block.kind === "practice")!;
    expect(first.targets.map((target) => target.key)).not.toEqual(second.targets.map((target) => target.key));
    expect(createGuidedSessionPlan(state, 2)).toEqual(createGuidedSessionPlan(state, 2));
  });

  it("keeps Warm-up capped at two targets even when only one prior skill exists", () => {
    const state = applyLearningOutcome(createDefaultLearningState(), {
      kind: "guided",
      status: "ready",
      milestoneId: "thirds",
      check: { independent: 4, assisted: 1, skipped: 0, completed: 5, firstTry: 4, total: 5 },
      needsReviewMilestones: [],
      placementRecommendation: null,
      placementPassed: [],
    }, 1);
    const warmup = createGuidedSessionPlan(state, 2).blocks[0]!;
    expect(warmup.kind).toBe("warmup");
    expect(warmup.targets).toHaveLength(2);
    expect(warmup.targets.every((target) => target.skill === "thirds")).toBe(true);
  });

  it("alternates both paths deterministically in Mixed Guide Path", () => {
    const state = {
      ...createDefaultLearningState(),
      activeMilestone: "mixed-guide-path" as const,
      milestones: {
        ...createDefaultLearningState().milestones,
        thirds: { ...createDefaultLearningState().milestones.thirds, status: "completed" as const },
        "mixed-guide-path": { ...createDefaultLearningState().milestones["mixed-guide-path"], status: "active" as const },
      },
    };
    const practice = createGuidedSessionPlan(state, 3).blocks.find((block) => block.kind === "practice")!;
    expect(practice.targets.slice(0, 4).map((target) => target.guidePathStart)).toEqual(["third", "seventh", "third", "seventh"]);
  });

  it("separates completion, independence, First Try, assistance, and Skip", () => {
    const results = [
      result("1", "thirds"),
      result("2", "thirds", { firstTry: false }),
      result("3", "thirds", { independent: false, assisted: true }),
      result("4", "thirds"),
      result("5", "thirds", { skipped: true, completed: false }),
    ];
    expect(aggregateResults(results)).toEqual({ independent: 3, assisted: 1, skipped: 1, completed: 4, firstTry: 2, total: 5 });
    expect(checkIsReady(results)).toBe(false);
    expect(checkIsReady([...results.slice(0, 4), result("5b", "thirds")])).toBe(true);
  });

  it("uses 3/3 for remediation and placement while five-target mastery stays 4/5", () => {
    expect(recheckIsReady([result("1", "thirds"), result("2", "thirds"), result("3", "thirds")])).toBe(true);
    expect(recheckIsReady([result("1", "thirds"), result("2", "thirds", { independent: false }), result("3", "thirds")])).toBe(false);
    expect(placementBlockPasses([result("1", "thirds"), result("2", "thirds"), result("3", "thirds")])).toBe(true);
  });

  it("advances on Ready, records Continue anyway honestly, and graduates after milestone 6", () => {
    let state = createDefaultLearningState();
    state = applyLearningOutcome(state, {
      kind: "guided",
      status: "continued-anyway",
      milestoneId: "thirds",
      check: { independent: 3, assisted: 2, skipped: 0, completed: 5, firstTry: 3, total: 5 },
      needsReviewMilestones: [],
      placementRecommendation: null,
      placementPassed: [],
    }, 1);
    expect(state.milestones.thirds.status).toBe("continued-anyway");
    expect(state.milestones.thirds.needsReview).toBe(true);
    expect(state.activeMilestone).toBe("sevenths");

    state = {
      ...state,
      activeMilestone: "mixed-guide-path",
      milestones: {
        ...state.milestones,
        "mixed-guide-path": { ...state.milestones["mixed-guide-path"], status: "active" },
      },
    };
    state = applyLearningOutcome(state, {
      kind: "guided",
      status: "ready",
      milestoneId: "mixed-guide-path",
      check: { independent: 5, assisted: 0, skipped: 0, completed: 5, firstTry: 5, total: 5 },
      needsReviewMilestones: [],
      placementRecommendation: null,
      placementPassed: [],
    }, 2);
    expect(state.foundationsCompleted).toBe(true);
    expect(state.activeMilestone).toBeNull();
    expect(createReviewSessionPlan(state, 3).kind).toBe("review");
  });

  it("does not reactivate a future milestone already passed through an explicit Skill Check", () => {
    let state = createDefaultLearningState();
    state = applySkillCheckRecommendation(state, "sevenths", true, 1);
    expect(state.activeMilestone).toBe("thirds");
    expect(state.milestones.sevenths.status).toBe("completed");

    state = applyLearningOutcome(state, {
      kind: "guided",
      status: "ready",
      milestoneId: "thirds",
      check: { independent: 5, assisted: 0, skipped: 0, completed: 5, firstTry: 5, total: 5 },
      needsReviewMilestones: [],
      placementRecommendation: null,
      placementPassed: [],
    }, 2);
    expect(state.activeMilestone).toBe("mixed-guide-tones");
    expect(state.milestones.sevenths.status).toBe("completed");
  });

  it("creates progressive placement mini-checks with one C/G/F target per skill", () => {
    const plan = createPlacementSessionPlan(createDefaultLearningState(), 1);
    expect(plan.blocks).toHaveLength(6);
    expect(plan.blocks[0]?.targets.map((target) => target.key)).toEqual(["C", "G", "F"]);
    const placed = applyPlacementRecommendation(createDefaultLearningState(), "mixed-guide-tones", ["thirds", "sevenths"], 1);
    expect(placed.milestones.thirds.status).toBe("completed");
    expect(placed.milestones.sevenths.status).toBe("completed");
    expect(placed.activeMilestone).toBe("mixed-guide-tones");
  });

  it("only suggests a Free Practice Skill Check after five eligible targets with four independent", () => {
    const four = [0, 1, 2, 3].map((index) => result(String(index), "thirds"));
    expect(freePracticeSuggestionFor("thirds", four)).toBeNull();
    expect(freePracticeSuggestionFor("thirds", [...four, result("4", "thirds", { independent: false })])).toBe("thirds");
    expect(freePracticeSuggestionFor("thirds", [
      result("0", "thirds"), result("1", "thirds"), result("2", "thirds", { independent: false }),
      result("3", "thirds", { independent: false }), result("4", "thirds"),
    ])).toBeNull();
    expect(freePracticeSuggestionFor("sevenths", [...four, result("s-0", "sevenths")])).toBeNull();
  });
});

describe("V1.2 learning session machine", () => {
  it("stops placement at the first uncertain skill", () => {
    const placement = createPlacementSessionPlan(createDefaultLearningState(), 1);
    const actor = createActor(createLearningMachine({ plan: placement })).start();
    for (let index = 0; index < 3; index += 1) actor.send({ type: "TARGET_RESULT", result: result(`t-${index}`, "thirds") });
    expect(actor.getSnapshot().context.blockIndex).toBe(1);
    actor.send({ type: "TARGET_RESULT", result: result("s-1", "sevenths") });
    actor.send({ type: "TARGET_RESULT", result: result("s-2", "sevenths") });
    actor.send({ type: "TARGET_RESULT", result: result("s-3", "sevenths", { independent: false }) });
    expect(actor.getSnapshot().matches("summary")).toBe(true);
    expect(actor.getSnapshot().context.outcome?.placementRecommendation).toBe("sevenths");
    expect(actor.getSnapshot().context.outcome?.placementPassed).toEqual(["thirds"]);
    actor.stop();
  });

  it("offers one remediation loop after a weak Check and passes only on 3/3 re-check", () => {
    const check = createGuidedSessionPlan(createDefaultLearningState(), 1).blocks.find((block) => block.kind === "check")!;
    const actor = createActor(createLearningMachine({ plan: planWithBlock(check) })).start();
    for (let index = 0; index < 5; index += 1) {
      actor.send({ type: "TARGET_RESULT", result: result(`c-${index}`, "thirds", { independent: index < 3 }) });
    }
    expect(actor.getSnapshot().matches("decision")).toBe(true);
    actor.send({ type: "REMEDIATE" });
    expect(currentBlockKind(actor.getSnapshot().context.blocks, actor.getSnapshot().context.blockIndex)).toBe("remediation");
    for (let index = 0; index < 3; index += 1) actor.send({ type: "TARGET_RESULT", result: result(`r-${index}`, "thirds", { independent: false }) });
    expect(currentBlockKind(actor.getSnapshot().context.blocks, actor.getSnapshot().context.blockIndex)).toBe("recheck");
    for (let index = 0; index < 3; index += 1) actor.send({ type: "TARGET_RESULT", result: result(`rc-${index}`, "thirds") });
    expect(actor.getSnapshot().matches("summary")).toBe(true);
    expect(actor.getSnapshot().context.outcome?.status).toBe("ready");
    actor.stop();
  });

  it("restarts atomic Check evidence after interruption while Practice checkpoints keep aggregate progress", () => {
    const guided = createGuidedSessionPlan(createDefaultLearningState(), 1);
    const check = guided.blocks.find((block) => block.kind === "check")!;
    const checkActor = createActor(createLearningMachine({ plan: planWithBlock(check) })).start();
    checkActor.send({ type: "TARGET_RESULT", result: result("c1", "thirds") });
    checkActor.send({ type: "TARGET_RESULT", result: result("c2", "thirds") });
    checkActor.send({ type: "INTERRUPT_TARGET" });
    expect(checkActor.getSnapshot().context.currentResults).toHaveLength(0);
    expect(checkActor.getSnapshot().context.presentedInBlock).toBe(0);
    expect(learningCheckpoint(checkActor.getSnapshot().context)?.targetIndex).toBe(0);
    checkActor.stop();

    const practice = guided.blocks.find((block) => block.kind === "practice")!;
    const practiceActor = createActor(createLearningMachine({ plan: planWithBlock(practice) })).start();
    practiceActor.send({ type: "TARGET_RESULT", result: result("p1", "thirds") });
    practiceActor.send({ type: "TARGET_RESULT", result: result("p2", "thirds") });
    practiceActor.send({ type: "INTERRUPT_TARGET" });
    expect(learningCheckpoint(practiceActor.getSnapshot().context)).toMatchObject({ completedInBlock: 2, targetIndex: 2 });
    practiceActor.stop();
  });
});

function currentBlockKind(blocks: readonly LearningBlock[], index: number) {
  return blocks[index]?.kind;
}
