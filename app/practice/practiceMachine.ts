import { assign, createMachine, type ProvidedActor } from "xstate";
import {
  expectedGuidePathMidi,
  guidePathForStartFunction,
  guidePathTransitions,
  majorIiVOne,
  resolveGuidePath,
  targetChordToneName,
  targetPitchClass,
  type GuidePathInput,
} from "../music";
import {
  judgeGuidePathAnchorStableNote,
  judgeGuidePathStableNote,
  judgeStableNote,
} from "./judge";
import {
  assistanceBaseline,
  hintBaseline,
  nextHintLevel,
} from "./hints";
import type {
  AssistancePreset,
  GuidePathStep,
  PracticeContext,
  PracticeFeedback,
  PracticeMachineEvent,
  PracticeMachineInput,
  PracticeMode,
} from "./types";

export function createPracticeMachine(input: PracticeMachineInput) {
  const mode = normalizePracticeMode(input);
  const targetFunction = mode === "sevenths"
    ? "seventh"
    : mode === "thirds"
      ? "third"
      : input.targetFunction ?? "third";
  const progression = majorIiVOne(input.key).chords;
  const assistancePreset = input.assistancePreset ?? "guided";
  const guidePath = mode === "guide-path"
    ? resolveGuidePath(resolveInputGuidePath(input))
    : null;
  const classicBaseline = input.curriculumClassicAssistance
    ? assistancePreset === "beginner" ? 2 : assistancePreset === "guided" ? 1 : 0
    : input.hintVisible ? 1 : 0;
  const guideTransitions = guidePath ? guidePathTransitions(progression, guidePath) : [];
  const initialHintLevel = mode === "guide-path"
    ? hintBaseline(assistancePreset, "anchor")
    : classicBaseline;
  const successFeedbackMs = input.successFeedbackMs ?? (mode === "guide-path" ? 1500 : 350);
  const hearSettleMs = input.hearSettleMs ?? 450;

  const initialContext: PracticeContext = {
    key: input.key,
    targetFunction,
    mode,
    practiceMode: mode,
    progression,
    // V1 starts by showing the V destination while the ii chord is the muted context.
    chordIndex: input.initialChordIndex ?? 1,
    hintVisible: initialHintLevel > 0,
    hintLevel: initialHintLevel,
    baselineHintLevel: initialHintLevel,
    assistancePreset,
    pendingAssistancePreset: null,
    guidePath,
    guideTransitions,
    guideStep: "anchor",
    currentTransitionIndex: null,
    currentTransition: null,
    round: 1,
    anchor: null,
    anchorMidi: null,
    sourceNote: null,
    sourceMidi: null,
    expectedMidi: null,
    heardTransition: false,
    maxAssistanceUsed: initialHintLevel,
    feedback: { kind: "none" },
    pausedReason: null,
    lastStableNoteId: null,
  };

  const isGuidePath = mode === "guide-path";
  const guideGuard = () => isGuidePath;
  const classicGuard = () => !isGuidePath;
  const toAssign = (
    action: (scope: { context: PracticeContext; event: PracticeMachineEvent }) => Partial<PracticeContext>,
  ) => assign<PracticeContext, PracticeMachineEvent, undefined, PracticeMachineEvent, ProvidedActor>(
    ({ context, event }) => action({ context, event }),
  );

  return createMachine({
    id: "practice",
    initial: "idle",
    types: {} as {
      context: PracticeContext;
      events: PracticeMachineEvent;
    },
    context: initialContext,
    states: {
      idle: {
        on: {
          START: [
            { target: "guideAnchor", guard: guideGuard, actions: toAssign(startGuideExercise) },
            { target: "listening", guard: classicGuard, actions: toAssign(startClassicExercise) },
          ],
          TOGGLE_HINT: { actions: toAssign(toggleHint) },
          REQUEST_HINT: { actions: toAssign(requestHint) },
          INCREASE_HINT: { actions: toAssign(requestHint) },
          SHOW_NEXT_HINT: { actions: toAssign(requestHint) },
          SET_ASSISTANCE_PRESET: { actions: toAssign(setIdlePreset) },
          SET_PRESET: { actions: toAssign(setIdlePreset) },
          AUDIO_INTERRUPTED: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_FAILURE: { target: "paused", actions: toAssign(interruptPractice) },
        },
      },

      // V1 Thirds/Sevenths flow. This branch intentionally keeps its pitch-class
      // contract, 350ms feedback default, and V-I-ii cycle unchanged.
      listening: {
        on: {
          STABLE_NOTE: [
            {
              target: "hitFeedback",
              guard: ({ context, event }) =>
                event.type === "STABLE_NOTE" &&
                targetPitchClass(context.progression[context.chordIndex], context.targetFunction) ===
                  event.note.pitchClass,
              actions: toAssign(recordClassicHit),
            },
            { target: "listening", actions: toAssign(recordClassicWrong) },
          ],
          HEAR_CHORD: {
            target: "hearingChord",
            actions: assign({ feedback: () => ({ kind: "none" }) }),
          },
          TOGGLE_HINT: { actions: toAssign(toggleHint) },
          REQUEST_HINT: { actions: toAssign(requestHint) },
          INCREASE_HINT: { actions: toAssign(requestHint) },
          SHOW_NEXT_HINT: { actions: toAssign(requestHint) },
          SET_ASSISTANCE_PRESET: { actions: toAssign(deferPreset) },
          SET_PRESET: { actions: toAssign(deferPreset) },
          AUDIO_INTERRUPTED: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_FAILURE: { target: "paused", actions: toAssign(interruptPractice) },
          STOP: "stopped",
        },
      },
      hitFeedback: {
        after: {
          [successFeedbackMs]: {
            target: "listening",
            actions: toAssign(advanceClassicChord),
          },
        },
        on: {
          AUDIO_INTERRUPTED: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_FAILURE: { target: "paused", actions: toAssign(interruptPractice) },
          STOP: "stopped",
        },
      },
      hearingChord: {
        on: {
          HEAR_CHORD_ENDED: "settling",
          TOGGLE_HINT: { actions: toAssign(toggleHint) },
          REQUEST_HINT: { actions: toAssign(requestHint) },
          INCREASE_HINT: { actions: toAssign(requestHint) },
          SHOW_NEXT_HINT: { actions: toAssign(requestHint) },
          SET_ASSISTANCE_PRESET: { actions: toAssign(deferPreset) },
          SET_PRESET: { actions: toAssign(deferPreset) },
          AUDIO_OUTPUT_ERROR: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_INTERRUPTED: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_FAILURE: { target: "paused", actions: toAssign(interruptPractice) },
          STOP: "stopped",
        },
      },
      settling: {
        after: {
          [hearSettleMs]: {
            target: "listening",
            actions: assign({ feedback: () => ({ kind: "none" }) }),
          },
        },
        on: {
          TOGGLE_HINT: { actions: toAssign(toggleHint) },
          REQUEST_HINT: { actions: toAssign(requestHint) },
          INCREASE_HINT: { actions: toAssign(requestHint) },
          SHOW_NEXT_HINT: { actions: toAssign(requestHint) },
          SET_ASSISTANCE_PRESET: { actions: toAssign(deferPreset) },
          SET_PRESET: { actions: toAssign(deferPreset) },
          AUDIO_INTERRUPTED: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_FAILURE: { target: "paused", actions: toAssign(interruptPractice) },
          STOP: "stopped",
        },
      },

      // Guide Path starts every round by accepting a playable ii anchor. The
      // anchor is setup only; the two transitions below are the scored steps.
      guideAnchor: {
        on: {
          STABLE_NOTE: [
            {
              target: "guideTransition",
              guard: isGuideAnchorHit,
              actions: toAssign(acceptGuideAnchor),
            },
            {
              target: "guideAnchor",
              guard: isFreshGuideNote,
              actions: toAssign(recordGuideAnchorWrong),
            },
          ],
          REQUEST_HINT: { actions: toAssign(requestHint) },
          INCREASE_HINT: { actions: toAssign(requestHint) },
          SHOW_NEXT_HINT: { actions: toAssign(requestHint) },
          SET_ASSISTANCE_PRESET: { actions: toAssign(deferPreset) },
          SET_PRESET: { actions: toAssign(deferPreset) },
          AUDIO_INTERRUPTED: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_FAILURE: { target: "paused", actions: toAssign(interruptPractice) },
          STOP: "stopped",
        },
      },
      guideTransition: {
        on: {
          STABLE_NOTE: [
            {
              target: "guideHitFeedback",
              guard: isGuidePathHit,
              actions: toAssign(recordGuidePathHit),
            },
            {
              target: "guideTransition",
              guard: isFreshGuideNote,
              actions: toAssign(recordGuidePathWrong),
            },
          ],
          HEAR_TRANSITION: {
            target: "guideHearingTransition",
            actions: assign({
              feedback: () => ({ kind: "none" }),
              heardTransition: () => true,
            }),
          },
          REQUEST_HINT: { actions: toAssign(requestHint) },
          INCREASE_HINT: { actions: toAssign(requestHint) },
          SHOW_NEXT_HINT: { actions: toAssign(requestHint) },
          SET_ASSISTANCE_PRESET: { actions: toAssign(deferPreset) },
          SET_PRESET: { actions: toAssign(deferPreset) },
          AUDIO_INTERRUPTED: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_FAILURE: { target: "paused", actions: toAssign(interruptPractice) },
          STOP: "stopped",
        },
      },
      guideHitFeedback: {
        after: {
          [successFeedbackMs]: [
            {
              target: "guideTransition",
              guard: ({ context }) => context.currentTransitionIndex === 0,
              actions: toAssign(advanceToSecondGuideTransition),
            },
            { target: "guideAnchor", actions: toAssign(startNextGuideRound) },
          ],
        },
        on: {
          SET_ASSISTANCE_PRESET: { actions: toAssign(deferPreset) },
          SET_PRESET: { actions: toAssign(deferPreset) },
          AUDIO_INTERRUPTED: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_FAILURE: { target: "paused", actions: toAssign(interruptPractice) },
          STOP: "stopped",
        },
      },
      guideHearingTransition: {
        on: {
          HEAR_TRANSITION_ENDED: "guideSettling",
          SET_ASSISTANCE_PRESET: { actions: toAssign(deferPreset) },
          SET_PRESET: { actions: toAssign(deferPreset) },
          AUDIO_OUTPUT_ERROR: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_INTERRUPTED: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_FAILURE: { target: "paused", actions: toAssign(interruptPractice) },
          STOP: "stopped",
        },
      },
      guideSettling: {
        after: {
          [hearSettleMs]: {
            target: "guideTransition",
            actions: assign({ feedback: () => ({ kind: "none" }) }),
          },
        },
        on: {
          SET_ASSISTANCE_PRESET: { actions: toAssign(deferPreset) },
          SET_PRESET: { actions: toAssign(deferPreset) },
          AUDIO_INTERRUPTED: { target: "paused", actions: toAssign(interruptPractice) },
          AUDIO_FAILURE: { target: "paused", actions: toAssign(interruptPractice) },
          STOP: "stopped",
        },
      },

      paused: {
        on: {
          START: [
            { target: "guideAnchor", guard: guideGuard, actions: toAssign(recoverToGuideAnchor) },
            { target: "listening", guard: classicGuard, actions: toAssign(recoverClassic) },
          ],
          AUDIO_RECOVERED: [
            { target: "guideAnchor", guard: guideGuard, actions: toAssign(recoverToGuideAnchor) },
            { target: "listening", guard: classicGuard, actions: toAssign(recoverClassic) },
          ],
          TOGGLE_HINT: { actions: toAssign(toggleHint) },
          SET_ASSISTANCE_PRESET: { actions: toAssign(deferPreset) },
          SET_PRESET: { actions: toAssign(deferPreset) },
          STOP: "stopped",
        },
      },
      stopped: {
        on: {
          START: [
            { target: "guideAnchor", guard: guideGuard, actions: toAssign(startGuideExercise) },
            { target: "listening", guard: classicGuard, actions: toAssign(startClassicExercise) },
          ],
          TOGGLE_HINT: { actions: toAssign(toggleHint) },
          REQUEST_HINT: { actions: toAssign(requestHint) },
          INCREASE_HINT: { actions: toAssign(requestHint) },
          SHOW_NEXT_HINT: { actions: toAssign(requestHint) },
          SET_ASSISTANCE_PRESET: { actions: toAssign(setIdlePreset) },
          SET_PRESET: { actions: toAssign(setIdlePreset) },
        },
      },
    },
  });

  function startClassicExercise() {
    return {
      feedback: { kind: "none" } as PracticeFeedback,
      pausedReason: null,
    };
  }

  function startGuideExercise({ context }: { context: PracticeContext }) {
    const preset = context.pendingAssistancePreset ?? context.assistancePreset;
    const baseline = assistanceBaseline(preset, "anchor");
    return {
      ...guideAnchorReset(context, preset),
      baselineHintLevel: baseline,
      hintLevel: baseline,
      hintVisible: baseline > 0,
      pausedReason: null,
      round: 1,
      maxAssistanceUsed: baseline,
    };
  }

  function isGuideAnchorHit({ context, event }: { context: PracticeContext; event: PracticeMachineEvent }): boolean {
    if (event.type !== "STABLE_NOTE" || !isFreshStableNote(context, event.note)) {
      return false;
    }
    return judgeGuidePathAnchorStableNote(
      context.progression,
      context.guidePath ?? guidePathForStartFunction(context.targetFunction),
      event.note,
    ).kind === "anchor-hit";
  }

  function isFreshGuideNote({ context, event }: { context: PracticeContext; event: PracticeMachineEvent }): boolean {
    return event.type === "STABLE_NOTE" && isFreshStableNote(context, event.note);
  }

  function isGuidePathHit({ context, event }: { context: PracticeContext; event: PracticeMachineEvent }): boolean {
    if (
      event.type !== "STABLE_NOTE" ||
      !context.currentTransition ||
      !context.sourceNote ||
      !isFreshStableNote(context, event.note)
    ) {
      return false;
    }
    return judgeGuidePathStableNote(context.currentTransition, context.sourceNote, event.note).kind === "path-hit";
  }

  function acceptGuideAnchor({ context, event }: { context: PracticeContext; event: PracticeMachineEvent }) {
    if (event.type !== "STABLE_NOTE" || !context.guidePath) {
      return {};
    }
    const judgement = judgeGuidePathAnchorStableNote(context.progression, context.guidePath, event.note);
    if (judgement.kind !== "anchor-hit") {
      return {};
    }
    const transition = context.guideTransitions[0];
    const expectedMidi = transition
      ? expectedGuidePathMidi(judgement.anchorMidi, transition.destinationChord, transition.targetFunction)
      : null;
    const preset = context.pendingAssistancePreset ?? context.assistancePreset;
    const baseline = assistanceBaseline(preset, "transition");
    return {
      anchor: event.note,
      anchorMidi: judgement.anchorMidi,
      sourceNote: event.note,
      sourceMidi: judgement.anchorMidi,
      expectedMidi,
      guideStep: "ii->V" as GuidePathStep,
      currentTransitionIndex: 0 as const,
      currentTransition: transition ?? null,
      hintLevel: baseline,
      baselineHintLevel: baseline,
      hintVisible: baseline > 0,
      assistancePreset: preset,
      pendingAssistancePreset: null,
      heardTransition: false,
      maxAssistanceUsed: Math.max(context.maxAssistanceUsed, baseline),
      feedback: { kind: "none" } as PracticeFeedback,
      pausedReason: null,
      lastStableNoteId: event.note.id,
    };
  }

  function recordGuideAnchorWrong({ context, event }: { context: PracticeContext; event: PracticeMachineEvent }) {
    if (event.type !== "STABLE_NOTE" || !context.guidePath) {
      return {};
    }
    const judgement = judgeGuidePathAnchorStableNote(context.progression, context.guidePath, event.note);
    if (judgement.kind === "anchor-hit") {
      return {};
    }
    if (judgement.kind === "anchor-unplayable") {
      return {
        feedback: {
          kind: "anchor-wrong",
          label: "Unsupported register",
          note: event.note,
          reason: judgement.message,
        } satisfies PracticeFeedback,
        lastStableNoteId: event.note.id,
      };
    }
    return {
      feedback: {
        kind: "anchor-wrong",
        label: judgement.label,
        note: event.note,
      } satisfies PracticeFeedback,
      lastStableNoteId: event.note.id,
    };
  }

  function recordGuidePathHit({ context, event }: { context: PracticeContext; event: PracticeMachineEvent }) {
    if (event.type !== "STABLE_NOTE" || !context.currentTransition || !context.sourceNote) {
      return {};
    }
    const judgement = judgeGuidePathStableNote(context.currentTransition, context.sourceNote, event.note);
    if (judgement.kind !== "path-hit") {
      return {};
    }
    const targetTone = context.currentTransition.targetFunction;
    const sourceTone = context.currentTransition.sourceFunction;
    const targetChord = context.currentTransition.destinationChord;
    return {
      feedback: {
        kind: "path-hit",
        note: event.note,
        sourceNote: context.sourceNote,
        sourceMidi: judgement.sourceMidi,
        targetMidi: judgement.expectedMidi,
        targetFunction: targetTone,
        targetFunctionLabel: targetTone === "third" ? "3rd" : "7th",
        sourceFunctionLabel: sourceTone === "third" ? "3rd" : "7th",
        targetNoteName: targetChordToneName(targetChord, targetTone),
        movementLabel: judgement.movement.label,
      } satisfies PracticeFeedback,
      sourceNote: event.note,
      sourceMidi: judgement.observedMidi,
      expectedMidi: judgement.expectedMidi,
      lastStableNoteId: event.note.id,
    };
  }

  function recordGuidePathWrong({ context, event }: { context: PracticeContext; event: PracticeMachineEvent }) {
    if (event.type !== "STABLE_NOTE" || !context.currentTransition || !context.sourceNote) {
      return {};
    }
    const judgement = judgeGuidePathStableNote(context.currentTransition, context.sourceNote, event.note);
    if (judgement.kind === "path-hit") {
      return {};
    }
    if (judgement.kind === "wrong-register") {
      return {
        feedback: {
          kind: "wrong-register",
          label: "Right target, wrong path",
          note: event.note,
          observedMidi: judgement.observedMidi,
          expectedMidi: judgement.expectedMidi,
        } satisfies PracticeFeedback,
        // Deliberately do not update sourceNote/sourceMidi here.
        lastStableNoteId: event.note.id,
      };
    }
    return {
      feedback: {
        kind: "harmonic-wrong",
        label: judgement.label,
        note: event.note,
        observedMidi: judgement.observedMidi,
      } satisfies PracticeFeedback,
      // Harmonic wrong also leaves the original source untouched.
      lastStableNoteId: event.note.id,
    };
  }

  function advanceToSecondGuideTransition({ context }: { context: PracticeContext }) {
    const transition = context.guideTransitions[1];
    const sourceMidi = context.sourceMidi;
    const expectedMidi = transition && sourceMidi !== null
      ? expectedGuidePathMidi(sourceMidi, transition.destinationChord, transition.targetFunction)
      : null;
    const preset = context.pendingAssistancePreset ?? context.assistancePreset;
    const baseline = assistanceBaseline(preset, "transition");
    return {
      guideStep: "V->I" as GuidePathStep,
      currentTransitionIndex: 1 as const,
      currentTransition: transition ?? null,
      expectedMidi,
      hintLevel: baseline,
      baselineHintLevel: baseline,
      hintVisible: baseline > 0,
      assistancePreset: preset,
      pendingAssistancePreset: null,
      heardTransition: false,
      feedback: { kind: "none" } as PracticeFeedback,
      maxAssistanceUsed: Math.max(context.maxAssistanceUsed, baseline),
    };
  }

  function startNextGuideRound({ context }: { context: PracticeContext }) {
    const preset = context.pendingAssistancePreset ?? context.assistancePreset;
    const baseline = assistanceBaseline(preset, "anchor");
    return {
      ...guideAnchorReset(context, preset),
      round: context.round + 1,
      baselineHintLevel: baseline,
      hintLevel: baseline,
      hintVisible: baseline > 0,
      maxAssistanceUsed: Math.max(context.maxAssistanceUsed, baseline),
      pausedReason: null,
    };
  }

  function recordClassicHit({ event }: { event: PracticeMachineEvent }) {
    if (event.type !== "STABLE_NOTE") {
      return {};
    }
    return { feedback: { kind: "hit", note: event.note } satisfies PracticeFeedback };
  }

  function recordClassicWrong({ context, event }: { context: PracticeContext; event: PracticeMachineEvent }) {
    if (event.type !== "STABLE_NOTE") {
      return {};
    }
    const judgement = judgeStableNote(
      context.progression[context.chordIndex],
      context.targetFunction,
      event.note.pitchClass,
    );
    return {
      feedback: judgement.kind === "wrong"
        ? { kind: "wrong", label: judgement.label, note: event.note } satisfies PracticeFeedback
        : { kind: "none" } satisfies PracticeFeedback,
    };
  }

  function advanceClassicChord({ context }: { context: PracticeContext }) {
    return {
      feedback: { kind: "none" } as PracticeFeedback,
      chordIndex: (context.chordIndex + 1) % context.progression.length,
    };
  }

  function toggleHint({ context }: { context: PracticeContext }) {
    if (context.mode === "guide-path") {
      return requestHint({ context });
    }
    const nextVisible = !context.hintVisible;
    return { hintVisible: nextVisible, hintLevel: nextVisible ? 1 : 0 };
  }

  function requestHint({ context }: { context: PracticeContext }) {
    const exercise = context.mode === "guide-path"
      ? context.guideStep === "anchor" ? "anchor" : "transition"
      : "classic";
    const level = nextHintLevel(context.hintLevel, exercise);
    return {
      hintLevel: level,
      hintVisible: level > 0,
      maxAssistanceUsed: Math.max(context.maxAssistanceUsed, level),
    };
  }

  function setIdlePreset({ context, event }: { context: PracticeContext; event: PracticeMachineEvent }) {
    if (!isPresetEvent(event)) {
      return {};
    }
    if (context.mode !== "guide-path") {
      return { assistancePreset: event.preset, pendingAssistancePreset: null };
    }
    const baseline = hintBaseline(event.preset, context.guideStep === "anchor" ? "anchor" : "transition");
    return {
      assistancePreset: event.preset,
      pendingAssistancePreset: null,
      baselineHintLevel: baseline,
      hintLevel: baseline,
      hintVisible: baseline > 0,
    };
  }

  function deferPreset({ context, event }: { context: PracticeContext; event: PracticeMachineEvent }) {
    if (!isPresetEvent(event)) {
      return {};
    }
    return {
      pendingAssistancePreset: event.preset === context.assistancePreset ? null : event.preset,
    };
  }

  function interruptPractice({ context, event }: { context: PracticeContext; event: PracticeMachineEvent }) {
    const message = event.type === "AUDIO_FAILURE"
      ? event.message
      : event.type === "AUDIO_INTERRUPTED"
        ? event.message ?? "Audio was interrupted. Resume audio before playing again."
        : event.type === "AUDIO_OUTPUT_ERROR"
          ? event.message
          : "Audio was interrupted. Resume audio before playing again.";
    if (context.mode !== "guide-path") {
      return { pausedReason: message, feedback: { kind: "none" } as PracticeFeedback };
    }
    const preset = context.pendingAssistancePreset ?? context.assistancePreset;
    return { ...guideAnchorReset(context, preset), pausedReason: message };
  }

  function recoverToGuideAnchor({ context }: { context: PracticeContext }) {
    const preset = context.pendingAssistancePreset ?? context.assistancePreset;
    return { ...guideAnchorReset(context, preset), pausedReason: null };
  }

  function recoverClassic() {
    return { pausedReason: null, feedback: { kind: "none" } as PracticeFeedback };
  }

  function guideAnchorReset(context: PracticeContext, preset: AssistancePreset) {
    const baseline = assistanceBaseline(preset, "anchor");
    return {
      assistancePreset: preset,
      pendingAssistancePreset: null,
      guideStep: "anchor" as GuidePathStep,
      currentTransitionIndex: null,
      currentTransition: null,
      anchor: null,
      anchorMidi: null,
      sourceNote: null,
      sourceMidi: null,
      expectedMidi: null,
      heardTransition: false,
      hintLevel: baseline,
      baselineHintLevel: baseline,
      hintVisible: baseline > 0,
      feedback: { kind: "none" } as PracticeFeedback,
      // Keep the monotonic Stable Note watermark while discarding the note
      // itself. This prevents a queued pre-interruption/restart observation
      // from becoming the new anchor.
      lastStableNoteId: context.lastStableNoteId,
    };
  }
}

export type PracticeMachine = ReturnType<typeof createPracticeMachine>;

function normalizePracticeMode(input: PracticeMachineInput): PracticeMode {
  const requested = input.practiceMode ?? input.mode;
  if (requested === "guide-path" || requested === "guidePath") {
    return "guide-path";
  }
  if (requested === "sevenths" || requested === "seventh") {
    return "sevenths";
  }
  if (requested === "thirds" || requested === "third") {
    return "thirds";
  }
  return input.targetFunction === "seventh" ? "sevenths" : "thirds";
}

function resolveInputGuidePath(input: PracticeMachineInput): GuidePathInput {
  if (input.guidePath !== undefined) {
    return input.guidePath;
  }
  if (input.path !== undefined) {
    return input.path;
  }
  return input.guidePathStartFunction ?? input.guidePathStart ?? "seventh";
}

function isFreshStableNote(context: PracticeContext, note: { readonly id: number }): boolean {
  return context.lastStableNoteId === null || note.id > context.lastStableNoteId;
}

function isPresetEvent(
  event: PracticeMachineEvent,
): event is Extract<PracticeMachineEvent, { type: "SET_ASSISTANCE_PRESET" | "SET_PRESET" }> {
  return event.type === "SET_ASSISTANCE_PRESET" || event.type === "SET_PRESET";
}
