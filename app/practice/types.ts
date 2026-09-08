import type { Chord, Key, TargetFunction } from "../music";
import type { StableNote } from "../audio";

export interface PracticeMachineInput {
  readonly key: Key;
  readonly targetFunction: TargetFunction;
  readonly hintVisible?: boolean;
  readonly successFeedbackMs?: number;
  readonly hearSettleMs?: number;
}

export interface PracticeContext {
  readonly key: Key;
  readonly targetFunction: TargetFunction;
  readonly progression: readonly Chord[];
  readonly chordIndex: number;
  readonly hintVisible: boolean;
  readonly feedback: PracticeFeedback;
  readonly pausedReason: string | null;
}

export type PracticeFeedback =
  | { readonly kind: "none" }
  | { readonly kind: "wrong"; readonly label: string; readonly note: StableNote }
  | { readonly kind: "hit"; readonly note: StableNote };

export type PracticeMachineEvent =
  | { type: "START" }
  | { type: "STOP" }
  | { type: "STABLE_NOTE"; note: StableNote }
  | { type: "HEAR_CHORD" }
  | { type: "HEAR_CHORD_ENDED" }
  | { type: "AUDIO_OUTPUT_ERROR"; message: string }
  | { type: "AUDIO_INTERRUPTED"; message?: string }
  | { type: "AUDIO_FAILURE"; message: string }
  | { type: "AUDIO_RECOVERED" }
  | { type: "TOGGLE_HINT" };
