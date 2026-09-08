import { assign, createMachine } from "xstate";
import { majorIiVOne, targetPitchClass, chromaticFunctionLabel } from "../music";
import type { PracticeContext, PracticeMachineEvent, PracticeMachineInput } from "./types";

export function createPracticeMachine(input: PracticeMachineInput) {
  const successFeedbackMs = input.successFeedbackMs ?? 350;
  const hearSettleMs = input.hearSettleMs ?? 450;
  const progression = majorIiVOne(input.key).chords;

  return createMachine({
    id: "practice",
    initial: "idle",
    types: {} as {
      context: PracticeContext;
      events: PracticeMachineEvent;
    },
    context: {
      key: input.key,
      targetFunction: input.targetFunction,
      progression,
      // Begin on V so the first prompt visibly presents the ii -> V destination transition.
      chordIndex: 1,
      hintVisible: input.hintVisible ?? false,
      feedback: { kind: "none" },
      pausedReason: null,
    },
    states: {
      idle: {
        on: {
          START: {
            target: "listening",
            actions: assign({ feedback: () => ({ kind: "none" }), pausedReason: () => null }),
          },
          TOGGLE_HINT: {
            actions: assign(({ context }) => ({ hintVisible: !context.hintVisible })),
          },
          AUDIO_INTERRUPTED: {
            target: "paused",
            actions: assign(({ event }) => ({
              pausedReason: event.message ?? "Audio was interrupted. Resume audio before playing again.",
            })),
          },
          AUDIO_FAILURE: {
            target: "paused",
            actions: assign(({ event }) => ({ pausedReason: event.message })),
          },
        },
      },
      listening: {
        on: {
          STABLE_NOTE: [
            {
              target: "hitFeedback",
              guard: ({ context, event }) =>
                event.type === "STABLE_NOTE" &&
                targetPitchClass(context.progression[context.chordIndex], context.targetFunction) ===
                  event.note.pitchClass,
              actions: assign(({ event }) => ({
                feedback: event.type === "STABLE_NOTE" ? { kind: "hit", note: event.note } : { kind: "none" },
              })),
            },
            {
              target: "listening",
              actions: assign(({ context, event }) => ({
                feedback:
                  event.type === "STABLE_NOTE"
                    ? {
                        kind: "wrong",
                        label: chromaticFunctionLabel(
                          context.progression[context.chordIndex].root,
                          event.note.pitchClass,
                        ),
                        note: event.note,
                      }
                    : { kind: "none" },
              })),
            },
          ],
          HEAR_CHORD: {
            target: "hearingChord",
            actions: assign({ feedback: () => ({ kind: "none" }) }),
          },
          TOGGLE_HINT: {
            actions: assign(({ context }) => ({ hintVisible: !context.hintVisible })),
          },
          AUDIO_INTERRUPTED: {
            target: "paused",
            actions: assign(({ event }) => ({
              pausedReason: event.message ?? "Audio was interrupted. Resume audio before playing again.",
              feedback: { kind: "none" },
            })),
          },
          AUDIO_FAILURE: {
            target: "paused",
            actions: assign(({ event }) => ({ pausedReason: event.message, feedback: { kind: "none" } })),
          },
          STOP: "stopped",
        },
      },
      hitFeedback: {
        after: {
          [successFeedbackMs]: {
            target: "listening",
            actions: assign(({ context }) => ({
              feedback: { kind: "none" },
              chordIndex: (context.chordIndex + 1) % context.progression.length,
            })),
          },
        },
        on: {
          AUDIO_INTERRUPTED: {
            target: "paused",
            actions: assign(({ event }) => ({
              pausedReason: event.message ?? "Audio was interrupted. Resume audio before playing again.",
            })),
          },
          AUDIO_FAILURE: {
            target: "paused",
            actions: assign(({ event }) => ({ pausedReason: event.message })),
          },
          STOP: "stopped",
        },
      },
      hearingChord: {
        on: {
          HEAR_CHORD_ENDED: "settling",
          TOGGLE_HINT: {
            actions: assign(({ context }) => ({ hintVisible: !context.hintVisible })),
          },
          AUDIO_OUTPUT_ERROR: {
            target: "paused",
            actions: assign(({ event }) => ({ pausedReason: event.message })),
          },
          AUDIO_INTERRUPTED: {
            target: "paused",
            actions: assign(({ event }) => ({
              pausedReason: event.message ?? "Audio was interrupted. Resume audio before playing again.",
            })),
          },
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
          TOGGLE_HINT: {
            actions: assign(({ context }) => ({ hintVisible: !context.hintVisible })),
          },
          AUDIO_INTERRUPTED: {
            target: "paused",
            actions: assign(({ event }) => ({
              pausedReason: event.message ?? "Audio was interrupted. Resume audio before playing again.",
            })),
          },
          STOP: "stopped",
        },
      },
      paused: {
        on: {
          START: {
            target: "listening",
            actions: assign({ pausedReason: () => null, feedback: () => ({ kind: "none" }) }),
          },
          AUDIO_RECOVERED: {
            target: "listening",
            actions: assign({ pausedReason: () => null, feedback: () => ({ kind: "none" }) }),
          },
          TOGGLE_HINT: {
            actions: assign(({ context }) => ({ hintVisible: !context.hintVisible })),
          },
          STOP: "stopped",
        },
      },
      stopped: {
        on: {
          START: {
            target: "listening",
            actions: assign({ feedback: () => ({ kind: "none" }), pausedReason: () => null }),
          },
          TOGGLE_HINT: {
            actions: assign(({ context }) => ({ hintVisible: !context.hintVisible })),
          },
        },
      },
    },
  });
}

export type PracticeMachine = ReturnType<typeof createPracticeMachine>;
