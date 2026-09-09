import { assign, createMachine, type ProvidedActor } from "xstate";
import {
  aggregateResults,
  checkIsReady,
  createRemediationBlocks,
  placementBlockPasses,
  recheckIsReady,
} from "./planner";
import type {
  LearningBlock,
  LearningSessionCheckpoint,
  LearningSessionOutcome,
  LearningSessionPlan,
  LearningTarget,
  LearningTargetResult,
  MilestoneId,
} from "./types";

export interface LearningMachineContext {
  readonly plan: LearningSessionPlan;
  readonly blocks: readonly LearningBlock[];
  readonly blockIndex: number;
  readonly targetIndex: number;
  readonly completedInBlock: number;
  readonly presentedInBlock: number;
  readonly currentResults: readonly LearningTargetResult[];
  readonly completedBlockIds: readonly string[];
  readonly needsReviewMilestones: readonly MilestoneId[];
  readonly placementPassed: readonly MilestoneId[];
  readonly remediationUsed: boolean;
  readonly outcome: LearningSessionOutcome | null;
  readonly targetRevision: number;
  readonly startedAt: number;
}

export type LearningMachineEvent =
  | { type: "TARGET_RESULT"; result: LearningTargetResult }
  | { type: "INTERRUPT_TARGET" }
  | { type: "REMEDIATE" }
  | { type: "FINISH_TODAY" }
  | { type: "CONTINUE_ANYWAY" };

export interface LearningMachineInput {
  readonly plan: LearningSessionPlan;
  readonly checkpoint?: LearningSessionCheckpoint | null;
  readonly now?: number;
}

export function createLearningMachine(input: LearningMachineInput) {
  const initialContext = initialLearningContext(input);
  const toAssign = (
    action: (scope: { context: LearningMachineContext; event: LearningMachineEvent }) => Partial<LearningMachineContext>,
  ) => assign<LearningMachineContext, LearningMachineEvent, undefined, LearningMachineEvent, ProvidedActor>(
    ({ context, event }) => action({ context, event }),
  );

  return createMachine({
    id: "learning",
    initial: "running",
    types: {} as {
      context: LearningMachineContext;
      events: LearningMachineEvent;
    },
    context: initialContext,
    states: {
      running: {
        on: {
          TARGET_RESULT: [
            {
              target: "summary",
              guard: ({ context, event }) => willFinishPlacement(context, event) && placementPasses(context, event),
              actions: toAssign((scope) => finishPlacement(scope, null)),
            },
            {
              target: "running",
              guard: ({ context, event }) => willCompletePlacementBlock(context, event) && placementPasses(context, event),
              actions: toAssign(advancePlacementBlock),
            },
            {
              target: "summary",
              guard: ({ context, event }) => willCompletePlacementBlock(context, event),
              actions: toAssign((scope) => finishPlacement(scope, currentLearningBlock(scope.context)?.milestoneId ?? null)),
            },
            {
              target: "summary",
              guard: ({ context, event }) => willCompleteGuidedCheck(context, event) && checkPasses(context, event),
              actions: toAssign((scope) => finishGuided(scope, "ready")),
            },
            {
              target: "summary",
              guard: ({ context, event }) => willCompleteReviewCheck(context, event),
              actions: toAssign(finishReview),
            },
            {
              target: "decision",
              guard: ({ context, event }) => willCompleteGuidedCheck(context, event),
              actions: toAssign(recordCompletedBlock),
            },
            {
              target: "summary",
              guard: ({ context, event }) => willCompleteRecheck(context, event),
              actions: toAssign((scope) => finishGuided(scope, recheckPasses(scope.context, scope.event) ? "ready" : "needs-repeat")),
            },
            {
              target: "running",
              guard: ({ context, event }) => willCompleteOrdinaryBlock(context, event) && hasNextBlock(context),
              actions: toAssign(advanceOrdinaryBlock),
            },
            {
              target: "summary",
              guard: ({ context, event }) => willCompleteOrdinaryBlock(context, event),
              actions: toAssign(finishOrdinaryPlan),
            },
            { actions: toAssign(recordTargetResult) },
          ],
          INTERRUPT_TARGET: { actions: toAssign(interruptTarget) },
        },
      },
      decision: {
        on: {
          REMEDIATE: { target: "running", actions: toAssign(startRemediation) },
          FINISH_TODAY: { target: "summary", actions: toAssign((scope) => finishGuided(scope, "needs-repeat", false)) },
          CONTINUE_ANYWAY: { target: "summary", actions: toAssign((scope) => finishGuided(scope, "continued-anyway", false)) },
          INTERRUPT_TARGET: { actions: toAssign(interruptTarget) },
        },
      },
      summary: { type: "final" },
    },
  });
}

export type LearningMachine = ReturnType<typeof createLearningMachine>;

export function currentLearningBlock(context: LearningMachineContext): LearningBlock | null {
  return context.blocks[context.blockIndex] ?? null;
}

export function currentLearningTarget(context: LearningMachineContext): LearningTarget | null {
  return currentLearningBlock(context)?.targets[context.targetIndex] ?? null;
}

export function learningCheckpoint(
  context: LearningMachineContext,
  now = Date.now(),
): LearningSessionCheckpoint | null {
  const block = currentLearningBlock(context);
  if (!block || context.outcome) {
    return null;
  }
  const atomic = block.kind === "check" || block.kind === "recheck" || block.kind === "placement-check";
  return {
    planId: context.plan.id,
    kind: context.plan.kind,
    sessionNumber: context.plan.sessionNumber,
    milestoneId: context.plan.milestoneId,
    startedAt: context.startedAt,
    updatedAt: now,
    blockIndex: context.blockIndex,
    blockKind: block.kind,
    targetIndex: atomic ? 0 : context.targetIndex,
    completedInBlock: atomic ? 0 : context.completedInBlock,
    presentedInBlock: atomic ? 0 : context.presentedInBlock,
    needsReviewMilestones: context.needsReviewMilestones,
  };
}

function initialLearningContext(input: LearningMachineInput): LearningMachineContext {
  const now = input.now ?? Date.now();
  const checkpoint = input.checkpoint?.planId === input.plan.id ? input.checkpoint : null;
  const blockIndex = clampIndex(checkpoint?.blockIndex ?? 0, input.plan.blocks.length);
  const block = input.plan.blocks[blockIndex];
  const atomic = block?.kind === "check" || block?.kind === "recheck" || block?.kind === "placement-check";
  return {
    plan: input.plan,
    blocks: input.plan.blocks,
    blockIndex,
    targetIndex: atomic ? 0 : Math.min(checkpoint?.targetIndex ?? 0, block?.targets.length ?? 0),
    completedInBlock: atomic ? 0 : checkpoint?.completedInBlock ?? 0,
    presentedInBlock: atomic ? 0 : checkpoint?.presentedInBlock ?? 0,
    currentResults: [],
    completedBlockIds: [],
    needsReviewMilestones: checkpoint?.needsReviewMilestones ?? [],
    placementPassed: [],
    remediationUsed: false,
    outcome: null,
    targetRevision: 0,
    startedAt: checkpoint?.startedAt ?? now,
  };
}

function recordTargetResult({ context, event }: { context: LearningMachineContext; event: LearningMachineEvent }) {
  if (event.type !== "TARGET_RESULT") return {};
  const block = currentLearningBlock(context);
  if (!block) return {};
  const needsReviewMilestones = shouldFlagReview(block, event.result)
    ? addUnique(context.needsReviewMilestones, event.result.skill)
    : context.needsReviewMilestones;
  return {
    currentResults: [...context.currentResults, event.result],
    targetIndex: Math.min(context.targetIndex + 1, block.targets.length),
    completedInBlock: context.completedInBlock + (event.result.completed ? 1 : 0),
    presentedInBlock: context.presentedInBlock + 1,
    needsReviewMilestones,
    targetRevision: context.targetRevision + 1,
  };
}

function recordCompletedBlock(scope: { context: LearningMachineContext; event: LearningMachineEvent }) {
  const recorded = recordTargetResult(scope);
  const block = currentLearningBlock(scope.context);
  return {
    ...recorded,
    completedBlockIds: block ? addUnique(scope.context.completedBlockIds, block.id) : scope.context.completedBlockIds,
  };
}

function advanceOrdinaryBlock(scope: { context: LearningMachineContext; event: LearningMachineEvent }) {
  const recorded = recordCompletedBlock(scope);
  return {
    ...recorded,
    blockIndex: scope.context.blockIndex + 1,
    targetIndex: 0,
    completedInBlock: 0,
    presentedInBlock: 0,
    currentResults: [],
    targetRevision: scope.context.targetRevision + 1,
  };
}

function advancePlacementBlock(scope: { context: LearningMachineContext; event: LearningMachineEvent }) {
  if (scope.event.type !== "TARGET_RESULT") return {};
  const block = currentLearningBlock(scope.context);
  const nextResults = [...scope.context.currentResults, scope.event.result];
  return {
    completedBlockIds: block ? addUnique(scope.context.completedBlockIds, block.id) : scope.context.completedBlockIds,
    placementPassed: block ? addUnique(scope.context.placementPassed, block.milestoneId) : scope.context.placementPassed,
    blockIndex: scope.context.blockIndex + 1,
    targetIndex: 0,
    completedInBlock: 0,
    presentedInBlock: 0,
    currentResults: [],
    needsReviewMilestones: scope.context.needsReviewMilestones,
    targetRevision: scope.context.targetRevision + 1,
    ...(nextResults.length > 0 ? {} : {}),
  };
}

function finishPlacement(
  scope: { context: LearningMachineContext; event: LearningMachineEvent },
  recommendation: MilestoneId | null,
) {
  if (scope.event.type !== "TARGET_RESULT") return {};
  const block = currentLearningBlock(scope.context);
  const passed = recommendation === null && block
    ? addUnique(scope.context.placementPassed, block.milestoneId)
    : scope.context.placementPassed;
  return {
    outcome: {
      kind: "placement",
      status: "placement",
      milestoneId: null,
      check: aggregateResults([...scope.context.currentResults, scope.event.result]),
      needsReviewMilestones: scope.context.needsReviewMilestones,
      placementRecommendation: recommendation,
      placementPassed: passed,
    } satisfies LearningSessionOutcome,
  };
}

function finishGuided(
  scope: { context: LearningMachineContext; event: LearningMachineEvent },
  status: "ready" | "needs-repeat" | "continued-anyway",
  includeEvent = true,
) {
  const results = includeEvent && scope.event.type === "TARGET_RESULT"
    ? [...scope.context.currentResults, scope.event.result]
    : scope.context.currentResults;
  const check = results.length > 0 ? aggregateResults(results) : null;
  return {
    outcome: {
      kind: "guided",
      status,
      milestoneId: scope.context.plan.milestoneId,
      check,
      needsReviewMilestones: scope.context.needsReviewMilestones,
      placementRecommendation: null,
      placementPassed: [],
    } satisfies LearningSessionOutcome,
  };
}

function finishReview(scope: { context: LearningMachineContext; event: LearningMachineEvent }) {
  if (scope.event.type !== "TARGET_RESULT") return {};
  const results = [...scope.context.currentResults, scope.event.result];
  const reviewFlags = results
    .filter((result) => !result.independent)
    .reduce<readonly MilestoneId[]>((flags, result) => addUnique(flags, result.skill), scope.context.needsReviewMilestones);
  return {
    outcome: {
      kind: "review",
      status: "review-complete",
      milestoneId: null,
      check: aggregateResults(results),
      needsReviewMilestones: reviewFlags,
      placementRecommendation: null,
      placementPassed: [],
    } satisfies LearningSessionOutcome,
  };
}

function finishOrdinaryPlan(scope: { context: LearningMachineContext; event: LearningMachineEvent }) {
  if (scope.context.plan.kind === "review") {
    return finishReview(scope);
  }
  return finishGuided(scope, "needs-repeat");
}

function startRemediation({ context }: { context: LearningMachineContext }) {
  const milestoneId = context.plan.milestoneId;
  if (!milestoneId || context.remediationUsed) return {};
  const remediation = createRemediationBlocks(milestoneId, context.plan.sessionNumber);
  return {
    blocks: [...context.blocks.slice(0, context.blockIndex + 1), ...remediation],
    blockIndex: context.blockIndex + 1,
    targetIndex: 0,
    completedInBlock: 0,
    presentedInBlock: 0,
    currentResults: [],
    remediationUsed: true,
    targetRevision: context.targetRevision + 1,
  };
}

function interruptTarget({ context }: { context: LearningMachineContext }) {
  const block = currentLearningBlock(context);
  if (!block) return {};
  const atomic = block.kind === "check" || block.kind === "recheck" || block.kind === "placement-check";
  return atomic
    ? {
        targetIndex: 0,
        completedInBlock: 0,
        presentedInBlock: 0,
        currentResults: [],
        targetRevision: context.targetRevision + 1,
      }
    : { targetRevision: context.targetRevision + 1 };
}

function willCompletePlacementBlock(context: LearningMachineContext, event: LearningMachineEvent): boolean {
  return currentLearningBlock(context)?.kind === "placement-check" && willCompleteFixedBlock(context, event);
}

function willFinishPlacement(context: LearningMachineContext, event: LearningMachineEvent): boolean {
  return willCompletePlacementBlock(context, event) && context.blockIndex === context.blocks.length - 1;
}

function placementPasses(context: LearningMachineContext, event: LearningMachineEvent): boolean {
  return event.type === "TARGET_RESULT" && placementBlockPasses([...context.currentResults, event.result]);
}

function willCompleteGuidedCheck(context: LearningMachineContext, event: LearningMachineEvent): boolean {
  return context.plan.kind === "guided" && currentLearningBlock(context)?.kind === "check" && willCompleteFixedBlock(context, event);
}

function willCompleteReviewCheck(context: LearningMachineContext, event: LearningMachineEvent): boolean {
  return context.plan.kind === "review" && currentLearningBlock(context)?.kind === "check" && willCompleteFixedBlock(context, event);
}

function checkPasses(context: LearningMachineContext, event: LearningMachineEvent): boolean {
  return event.type === "TARGET_RESULT" && checkIsReady([...context.currentResults, event.result]);
}

function willCompleteRecheck(context: LearningMachineContext, event: LearningMachineEvent): boolean {
  return currentLearningBlock(context)?.kind === "recheck" && willCompleteFixedBlock(context, event);
}

function recheckPasses(context: LearningMachineContext, event: LearningMachineEvent): boolean {
  return event.type === "TARGET_RESULT" && recheckIsReady([...context.currentResults, event.result]);
}

function willCompleteOrdinaryBlock(context: LearningMachineContext, event: LearningMachineEvent): boolean {
  const block = currentLearningBlock(context);
  if (!block || block.kind === "placement-check" || block.kind === "check" || block.kind === "recheck") return false;
  if (event.type !== "TARGET_RESULT") return false;
  const completed = context.completedInBlock + (event.result.completed ? 1 : 0);
  const presented = context.presentedInBlock + 1;
  return completed >= block.goalCompletions || presented >= block.maxPresented;
}

function willCompleteFixedBlock(context: LearningMachineContext, event: LearningMachineEvent): boolean {
  const block = currentLearningBlock(context);
  return Boolean(block && event.type === "TARGET_RESULT" && context.presentedInBlock + 1 >= block.maxPresented);
}

function hasNextBlock(context: LearningMachineContext): boolean {
  return context.blockIndex < context.blocks.length - 1;
}

function shouldFlagReview(block: LearningBlock, result: LearningTargetResult): boolean {
  return (block.kind === "warmup" || block.kind === "review") && !result.independent;
}

function addUnique<T>(values: readonly T[], value: T): readonly T[] {
  return values.includes(value) ? values : [...values, value];
}

function clampIndex(value: number, length: number): number {
  if (length <= 0) return 0;
  return Math.min(Math.max(0, Math.floor(value)), length - 1);
}
