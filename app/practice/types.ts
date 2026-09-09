import type {
  Chord,
  GuidePathDefinition,
  GuidePathInput,
  GuidePathTransition,
  Key,
  TargetFunction,
} from "../music";
import type { StableNote } from "../audio";

export type PracticeMode = "thirds" | "sevenths" | "guide-path";

export type AssistancePreset = "ear" | "guided" | "beginner";

export type GuidePathStep = "anchor" | "ii->V" | "V->I";

export interface PracticeMachineInput {
  readonly key: Key;
  readonly targetFunction?: TargetFunction;
  readonly practiceMode?: PracticeMode | "third" | "seventh" | "guidePath";
  /** Alias accepted by browser seams and callers that call this value `mode`. */
  readonly mode?: PracticeMode | "third" | "seventh" | "guidePath";
  readonly guidePath?: GuidePathInput;
  readonly path?: GuidePathInput;
  readonly guidePathStart?: TargetFunction | "3" | "7";
  readonly guidePathStartFunction?: TargetFunction | "3" | "7";
  readonly assistancePreset?: AssistancePreset;
  readonly hintVisible?: boolean;
  readonly initialChordIndex?: 0 | 1 | 2;
  readonly curriculumClassicAssistance?: boolean;
  readonly successFeedbackMs?: number;
  readonly hearSettleMs?: number;
}

export interface PracticeContext {
  readonly key: Key;
  readonly targetFunction: TargetFunction;
  readonly mode: PracticeMode;
  readonly practiceMode: PracticeMode;
  readonly progression: readonly [Chord, Chord, Chord];
  readonly chordIndex: number;
  readonly hintVisible: boolean;
  readonly hintLevel: number;
  readonly baselineHintLevel: number;
  readonly assistancePreset: AssistancePreset;
  readonly pendingAssistancePreset: AssistancePreset | null;
  readonly guidePath: GuidePathDefinition | null;
  readonly guideTransitions: readonly GuidePathTransition[];
  readonly guideStep: GuidePathStep;
  readonly currentTransitionIndex: 0 | 1 | null;
  readonly currentTransition: GuidePathTransition | null;
  readonly round: number;
  readonly anchor: StableNote | null;
  readonly anchorMidi: number | null;
  readonly sourceNote: StableNote | null;
  readonly sourceMidi: number | null;
  readonly expectedMidi: number | null;
  readonly heardTransition: boolean;
  readonly maxAssistanceUsed: number;
  readonly feedback: PracticeFeedback;
  readonly pausedReason: string | null;
  readonly lastStableNoteId: number | null;
}

export type PracticeFeedback =
  | { readonly kind: "none" }
  | { readonly kind: "wrong"; readonly label: string; readonly note: StableNote }
  | { readonly kind: "hit"; readonly note: StableNote }
  | {
      readonly kind: "anchor-wrong";
      readonly label: string;
      readonly note: StableNote;
      readonly reason?: string;
    }
  | {
      readonly kind: "harmonic-wrong";
      readonly label: string;
      readonly note: StableNote;
      readonly observedMidi: number;
    }
  | {
      readonly kind: "wrong-register";
      readonly label: "Right target, wrong path";
      readonly note: StableNote;
      readonly observedMidi: number;
      readonly expectedMidi: number;
    }
  | {
      readonly kind: "path-hit";
      readonly note: StableNote;
      readonly sourceNote: StableNote;
      readonly sourceMidi: number;
      readonly targetMidi: number;
      readonly targetFunction: TargetFunction;
      readonly targetFunctionLabel: "3rd" | "7th";
      readonly sourceFunctionLabel: "3rd" | "7th";
      readonly targetNoteName: string;
      readonly movementLabel: string;
    };

export type PracticeMachineEvent =
  | { type: "START" }
  | { type: "STOP" }
  | { type: "STABLE_NOTE"; note: StableNote }
  | { type: "HEAR_CHORD" }
  | { type: "HEAR_CHORD_ENDED" }
  | { type: "HEAR_TRANSITION" }
  | { type: "HEAR_TRANSITION_ENDED" }
  | { type: "AUDIO_OUTPUT_ERROR"; message: string }
  | { type: "AUDIO_INTERRUPTED"; message?: string }
  | { type: "AUDIO_FAILURE"; message: string }
  | { type: "AUDIO_RECOVERED" }
  | { type: "TOGGLE_HINT" }
  | { type: "REQUEST_HINT" }
  | { type: "INCREASE_HINT" }
  | { type: "SHOW_NEXT_HINT" }
  | { type: "SET_ASSISTANCE_PRESET"; preset: AssistancePreset }
  | { type: "SET_PRESET"; preset: AssistancePreset };
