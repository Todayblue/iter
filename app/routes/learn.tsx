import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useMachine } from "@xstate/react";
import type { Route } from "./+types/learn";
import {
  BrowserAudioInputPort,
  ToneChordOutputPort,
  audioMachine,
  type AudioPortStatus,
  type CalibrationMetadata,
  type StableNote,
} from "../audio";
import { Fretboard, type FretboardMarker } from "../fretboard";
import {
  applyLearningOutcome,
  applySkillCheckRecommendation,
  applyPlacementRecommendation,
  createGuidedSessionPlan,
  createLearningMachine,
  createPlacementSessionPlan,
  createSkillCheckSessionPlan,
  createReviewSessionPlan,
  currentLearningBlock,
  currentLearningTarget,
  learningCheckpoint,
  markMilestoneIntroduced,
  milestoneDefinition,
  MILESTONE_DEFINITIONS,
  MILESTONE_IDS,
  type LearningCheckAggregate,
  type LearningSessionOutcome,
  type LearningSessionPlan,
  type LearningState,
  type LearningTarget,
  type LearningTargetResult,
  type MilestoneId,
} from "../learning";
import {
  chordName,
  chordToneDetails,
  fretboardPositions,
  guidePathAnchorPath,
  guidePathDegreeMap,
  keyFromName,
  midiAtPosition,
  majorIiVOne,
  scientificPitchNotationForNote,
  targetChordToneName,
  targetFretboardPositions,
  targetPitchClass,
  type Chord,
  type GuidePathTransition,
  type TargetFunction,
} from "../music";
import {
  createPracticeMachine,
  hintStageLabel,
  nextHintLabel,
  presetLabel,
  type PracticeContext,
} from "../practice";
import {
  loadLearningState,
  loadPreferences,
  saveLearningState,
  savePreferences,
  type LearningStorageIssue,
} from "../persistence";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Beginner Path · Iter" }];
}

export default function Learn() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const initialLoad = useMemo(() => loadLearningState(), []);
  const [learningState, setLearningState] = useState(initialLoad.state);
  const [storageIssue, setStorageIssue] = useState<LearningStorageIssue>(initialLoad.issue);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const placementRequested = searchParams.get("placement") === "1";
  const requestedSkill = placementRequested
    ? parseMilestoneId(searchParams.get("skill"))
    : null;
  const sessionKind = placementRequested
    ? "placement"
    : learningState.foundationsCompleted
      ? "review"
      : "guided";
  const activeCheckpoint = learningState.activeSession?.kind === sessionKind
    ? learningState.activeSession
    : null;
  const sessionNumber = activeCheckpoint?.sessionNumber ?? learningState.sessionNumber + 1;
  const plan = useMemo(() => {
    if (sessionKind === "placement") {
      return requestedSkill ? createSkillCheckSessionPlan(learningState, requestedSkill, sessionNumber) : createPlacementSessionPlan(learningState, sessionNumber);
    }
    if (sessionKind === "review") {
      return createReviewSessionPlan(learningState, sessionNumber);
    }
    return createGuidedSessionPlan(learningState, sessionNumber);
  }, [learningState, requestedSkill, sessionKind, sessionNumber]);

  function persist(state: LearningState): boolean {
    if (storageIssue === "corrupt" || storageIssue === "unsupported") {
      return false;
    }
    const saved = saveLearningState(state);
    if (!saved) {
      setStorageIssue("unavailable");
    } else if (storageIssue === "unavailable") {
      setStorageIssue(null);
    }
    return saved;
  }

  function continueWith(next: LearningState): void {
    setLearningState(next);
    setSessionEpoch((value) => value + 1);
    navigate("/learn", { replace: true });
  }

  return (
    <LearningSession
      key={`${plan.id}:${sessionEpoch}`}
      plan={plan}
      baseState={learningState}
      checkpoint={activeCheckpoint}
      storageIssue={storageIssue}
      onStorageIssue={setStorageIssue}
      onPersist={persist}
      onContinue={continueWith}
    />
  );
}

interface LearningSessionProps {
  readonly plan: LearningSessionPlan;
  readonly baseState: LearningState;
  readonly checkpoint: LearningState["activeSession"];
  readonly storageIssue: LearningStorageIssue;
  readonly onStorageIssue: (issue: LearningStorageIssue) => void;
  readonly onPersist: (state: LearningState) => boolean;
  readonly onContinue: (state: LearningState) => void;
}

function LearningSession({
  plan,
  baseState,
  checkpoint,
  storageIssue,
  onStorageIssue,
  onPersist,
  onContinue,
}: LearningSessionProps) {
  const navigate = useNavigate();
  const learningMachine = useMemo(
    () => createLearningMachine({ plan, checkpoint }),
    [plan, checkpoint],
  );
  const [learningSnapshot, sendLearning] = useMachine(learningMachine);
  const [completedState, setCompletedState] = useState<LearningState | null>(null);
  const [placementApplied, setPlacementApplied] = useState(false);
  const outcomeAppliedRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);

  const [audioSnapshot, sendAudio] = useMachine(audioMachine);
  const [audioStatus, setAudioStatus] = useState<AudioPortStatus>({ status: "idle", deviceId: null });
  const [calibration, setCalibration] = useState<CalibrationMetadata | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const inputPortRef = useRef<BrowserAudioInputPort | null>(null);
  const outputPortRef = useRef<ToneChordOutputPort | null>(null);
  const stableHandlerRef = useRef<((note: StableNote) => void) | null>(null);
  const interruptHandlerRef = useRef<((message?: string) => void) | null>(null);

  if (!inputPortRef.current) inputPortRef.current = new BrowserAudioInputPort();
  if (!outputPortRef.current) outputPortRef.current = new ToneChordOutputPort();
  const inputPort = inputPortRef.current;
  const outputPort = outputPortRef.current;
  const isAudioReady = audioStatus.status === "ready" && audioSnapshot.matches("ready");
  const currentBlock = currentLearningBlock(learningSnapshot.context);
  const currentTarget = currentLearningTarget(learningSnapshot.context);
  const isDecision = learningSnapshot.matches("decision");
  const isSummary = learningSnapshot.matches("summary");

  const beginAudio = useCallback(async (forceCalibration = false) => {
    if (isStarting) return;
    setIsStarting(true);
    const preferences = loadPreferences();
    const preferredInputId = preferences.preferredInputId ?? undefined;
    const calibrationKey = preferredInputId ?? "default";
    const reusable = forceCalibration ? undefined : preferences.calibrationByDevice[calibrationKey];
    sendAudio({ type: "REQUEST_ACCESS", deviceId: preferredInputId });
    try {
      await inputPort.start(preferredInputId, reusable);
    } catch {
      // The audio status subscription owns user-facing errors.
    } finally {
      setIsStarting(false);
    }
  }, [inputPort, isStarting, sendAudio]);

  const resumeAudio = useCallback(async () => {
    const needsFresh = audioSnapshot.matches("failed") || audioSnapshot.matches("tooQuiet") ||
      audioSnapshot.matches("clipping") || audioSnapshot.matches("tooNoisy");
    if (needsFresh) sendAudio({ type: "RETRY" });
    try {
      if (needsFresh) {
        await inputPort.start(loadPreferences().preferredInputId ?? undefined);
      } else {
        await inputPort.resume();
      }
    } catch {
      // Status subscription reports the failure.
    }
  }, [audioSnapshot, inputPort, sendAudio]);

  useEffect(() => {
    const unsubscribeStatus = inputPort.subscribeStatus((status) => {
      setAudioStatus(status);
      if (status.status === "calibrating") {
        sendAudio({ type: "ACCESS_GRANTED", deviceId: status.deviceId });
      } else if (status.status === "ready") {
        sendAudio({ type: "AUDIO_RECOVERED" });
      } else if (status.status === "interrupted") {
        const message = status.error?.message ?? "Audio was interrupted.";
        sendAudio({ type: "AUDIO_INTERRUPTED", message });
        interruptHandlerRef.current?.(message);
        sendLearning({ type: "INTERRUPT_TARGET" });
      } else if (status.status === "error") {
        const message = status.error?.message ?? "Audio failed.";
        if (status.error?.code === "permission-denied") {
          sendAudio({ type: "PERMISSION_DENIED", message });
        } else {
          sendAudio({ type: "AUDIO_ERROR", message });
        }
        interruptHandlerRef.current?.(message);
        sendLearning({ type: "INTERRUPT_TARGET" });
      }
    });
    const unsubscribeNotes = inputPort.subscribeStableNotes((note) => stableHandlerRef.current?.(note));
    const unsubscribeCalibration = inputPort.subscribeCalibration((metadata) => {
      setCalibration(metadata);
      const preferences = loadPreferences();
      const calibrationKey = metadata.deviceId || "default";
      savePreferences({
        ...preferences,
        preferredInputId: metadata.deviceId || null,
        calibrationByDevice: { ...preferences.calibrationByDevice, [calibrationKey]: metadata },
      });
      sendAudio({ type: "CALIBRATION_RESULT", metadata });
    });
    return () => {
      unsubscribeStatus();
      unsubscribeNotes();
      unsubscribeCalibration();
    };
  }, [inputPort, sendAudio, sendLearning]);

  useEffect(() => () => {
    outputPort.dispose();
    void inputPort.stop();
  }, [inputPort, outputPort]);

  useEffect(() => {
    if (isSummary || completedState) return;
    const checkpointValue = learningCheckpoint(learningSnapshot.context);
    onPersist({ ...baseState, activeSession: checkpointValue });
  }, [baseState, completedState, isSummary, learningSnapshot.context, onPersist]);

  useEffect(() => {
    const outcome = learningSnapshot.context.outcome;
    if (!outcome || outcomeAppliedRef.current || outcome.kind === "placement") return;
    outcomeAppliedRef.current = true;
    let working = baseState;
    if (plan.milestoneId && plan.blocks.some((block) => block.kind === "learn")) {
      working = markMilestoneIntroduced(working, plan.milestoneId);
    }
    const next = applyLearningOutcome(working, outcome, plan.sessionNumber);
    onPersist(next);
    setCompletedState(next);
  }, [baseState, learningSnapshot.context.outcome, onPersist, plan]);

  useEffect(() => {
    if (isSummary) return;
    headingRef.current?.focus();
  }, [isSummary, plan.id]);

  useEffect(() => {
    if (!isSummary) return;
    headingRef.current?.focus();
  }, [isSummary]);

  function registerTargetHandlers(
    stable: ((note: StableNote) => void) | null,
    interrupt: ((message?: string) => void) | null,
  ): void {
    stableHandlerRef.current = stable;
    interruptHandlerRef.current = interrupt;
  }

  function applyPlacement(outcome: LearningSessionOutcome): void {
    if (plan.milestoneId) {
      const next = applySkillCheckRecommendation(
        { ...baseState, activeSession: null },
        plan.milestoneId,
        outcome.placementPassed.includes(plan.milestoneId),
        plan.sessionNumber,
      );
      onPersist(next);
      setCompletedState(next);
      setPlacementApplied(true);
      return;
    }
    const next = applyPlacementRecommendation(
      { ...baseState, activeSession: null },
      outcome.placementRecommendation,
      outcome.placementPassed,
      plan.sessionNumber,
    );
    onPersist(next);
    setCompletedState(next);
    setPlacementApplied(true);
  }

  function keepPlacementProgress(): void {
    const next = { ...baseState, activeSession: null, sessionNumber: plan.sessionNumber };
    onPersist(next);
    setCompletedState(next);
    setPlacementApplied(true);
  }

  if (isSummary) {
    const outcome = learningSnapshot.context.outcome;
    if (!outcome) return null;
    return (
      <LearningSummary
        headingRef={headingRef}
        outcome={outcome}
        skillCheckId={plan.kind === "placement" ? plan.milestoneId : null}
        before={baseState}
        after={completedState}
        placementApplied={placementApplied}
        onUsePlacement={() => applyPlacement(outcome)}
        onKeepPlacement={keepPlacementProgress}
        onDone={() => navigate("/")}
        onContinue={() => completedState && onContinue(completedState)}
      />
    );
  }

  return (
    <main className="app-shell learning-shell">
      <header className="topbar">
        <Link to="/" className="wordmark" aria-label="Iter home">
          <span className="wordmark-mark" aria-hidden="true">↗</span>
          Iter
        </Link>
        <div className="topbar-actions">
          <span className={`audio-pill ${isAudioReady ? "is-ready" : ""}`} aria-live="polite">
            <span className="status-dot" aria-hidden="true" />
            {learningAudioLabel(audioStatus, audioSnapshot)}
          </span>
          <Link to="/settings" className="icon-link">Settings</Link>
        </div>
      </header>

      <section className="learning-heading" aria-labelledby="learning-title">
        <div>
          <p className="eyebrow">Guide Tone Foundations · Session {plan.sessionNumber}</p>
          <h1 id="learning-title" ref={headingRef} tabIndex={-1}>{plan.kind === "placement" ? "Find your starting point." : plan.kind === "review" ? "Review your foundations." : milestoneDefinition(plan.milestoneId ?? "thirds").title}</h1>
          <p>{plan.kind === "placement" ? "A short skill check stops at the first guide-tone skill that still needs instruction." : `Today's guided plan · about ${plan.estimatedMinutes} minutes`}</p>
        </div>
        <button type="button" className="text-button" onClick={() => navigate("/")}>Finish for now</button>
      </section>

      {storageIssue && (
        <section className="panel learning-storage-warning" role="status">
          <strong>{storageIssue === "unavailable" ? "Progress won't be saved on this device." : "Learning progress could not be restored."}</strong>
          <span>{storageIssue === "unavailable" ? "You can still practice normally." : "Practice settings and microphone calibration are unchanged. Reset Beginner Path progress in Settings to start from clean learning state."}</span>
        </section>
      )}

      <div className="learning-layout">
        <aside className="panel learning-plan" aria-label="Today's practice plan">
          <p className="eyebrow">Today's plan</p>
          <ol className="learning-block-list">
            {learningSnapshot.context.blocks.map((block, index) => (
              <li key={block.id} className={index < learningSnapshot.context.blockIndex ? "is-complete" : index === learningSnapshot.context.blockIndex ? "is-current" : ""}>
                <span aria-hidden="true">{index < learningSnapshot.context.blockIndex ? "✓" : index === learningSnapshot.context.blockIndex ? "●" : "○"}</span>
                <span>{block.label}</span>
              </li>
            ))}
          </ol>
          <Roadmap state={baseState} />
        </aside>

        <section className="learning-workspace">
          {isDecision ? (
            <CheckDecision
              aggregate={aggregateCurrentResults(learningSnapshot.context.currentResults)}
              onRemediate={() => sendLearning({ type: "REMEDIATE" })}
              onFinish={() => sendLearning({ type: "FINISH_TODAY" })}
              onContinue={() => sendLearning({ type: "CONTINUE_ANYWAY" })}
            />
          ) : currentTarget && currentBlock ? (
            <>
              <div className="learning-progress-line" role="status" aria-live="polite">
                <strong>{currentBlock.label}</strong>
                <span>Target {Math.min(learningSnapshot.context.presentedInBlock + 1, currentBlock.maxPresented)} of {currentBlock.maxPresented}</span>
              </div>
              {currentBlock.kind === "learn" && (
                <section className="learning-theory-card panel" aria-label="Learning goal">
                  <strong>{milestoneDefinition(currentBlock.milestoneId).orientation}</strong>
                  {learningSnapshot.context.completedInBlock > 0 && <span>{milestoneDefinition(currentBlock.milestoneId).successNote}</span>}
                </section>
              )}
              {!isAudioReady && (
                <AudioSetup
                  status={audioStatus}
                  snapshot={audioSnapshot}
                  calibration={calibration}
                  isStarting={isStarting}
                  onStart={() => void beginAudio()}
                  onResume={() => void resumeAudio()}
                />
              )}
              <TargetExercise
                key={`${currentTarget.id}:${learningSnapshot.context.targetRevision}`}
                target={currentTarget}
                blockKind={currentBlock.kind}
                audioReady={isAudioReady}
                outputPort={outputPort}
                registerHandlers={registerTargetHandlers}
                onResult={(result) => sendLearning({ type: "TARGET_RESULT", result })}
              />
            </>
          ) : null}
        </section>
      </div>
    </main>
  );
}

interface TargetExerciseProps {
  readonly target: LearningTarget;
  readonly blockKind: string;
  readonly audioReady: boolean;
  readonly outputPort: ToneChordOutputPort;
  readonly registerHandlers: (
    stable: ((note: StableNote) => void) | null,
    interrupt: ((message?: string) => void) | null,
  ) => void;
  readonly onResult: (result: LearningTargetResult) => void;
}

function TargetExercise({ target, blockKind, audioReady, outputPort, registerHandlers, onResult }: TargetExerciseProps) {
  const key = useMemo(() => keyFromName(target.key), [target.key]);
  const progression = useMemo(() => majorIiVOne(key).chords, [key]);
  const practiceMachine = useMemo(() => createPracticeMachine({
    key,
    practiceMode: target.practiceMode,
    targetFunction: target.targetFunction,
    guidePathStart: target.guidePathStart,
    assistancePreset: target.assistancePreset,
    initialChordIndex: target.chordIndex,
    curriculumClassicAssistance: true,
  }), [key, target]);
  const [snapshot, send] = useMachine(practiceMachine);
  const manualHintUsed = useRef(false);
  const wrongAttempts = useRef(0);
  const handledFeedbackId = useRef<number | null>(null);
  const completionScheduled = useRef(false);
  const completionTimer = useRef<number | null>(null);
  const context = snapshot.context;
  const isGuidePath = context.mode === "guide-path";
  const isGuideAnchor = isGuidePath && context.guideStep === "anchor";
  const activeTransition = context.currentTransition;
  const currentChord = isGuidePath
    ? activeTransition?.sourceChord ?? progression[0]
    : progression[context.chordIndex];
  const nextChord = isGuidePath
    ? activeTransition?.destinationChord ?? progression[1]
    : progression[(context.chordIndex + 1) % progression.length];
  const isOutputPaused = snapshot.matches("hearingChord") || snapshot.matches("settling") ||
    snapshot.matches("guideHearingTransition") || snapshot.matches("guideSettling");

  useEffect(() => {
    registerHandlers(
      (note) => send({ type: "STABLE_NOTE", note }),
      (message) => send({ type: "AUDIO_INTERRUPTED", message }),
    );
    return () => registerHandlers(null, null);
  }, [registerHandlers, send]);

  useEffect(() => {
    if (audioReady && (snapshot.matches("idle") || snapshot.matches("paused"))) {
      send({ type: snapshot.matches("paused") ? "AUDIO_RECOVERED" : "START" });
    }
  }, [audioReady, send, snapshot]);

  useEffect(() => () => {
    if (completionTimer.current !== null) window.clearTimeout(completionTimer.current);
  }, []);

  useEffect(() => {
    const feedback = context.feedback;
    if (feedback.kind === "none") return;
    const noteId = "note" in feedback ? feedback.note.id : null;
    if (noteId !== null && handledFeedbackId.current === noteId) return;
    if (noteId !== null) handledFeedbackId.current = noteId;

    const wrong = feedback.kind === "wrong" || feedback.kind === "harmonic-wrong" || feedback.kind === "wrong-register" ||
      (feedback.kind === "anchor-wrong" && !feedback.reason);
    if (wrong) wrongAttempts.current += 1;

    const completed = feedback.kind === "hit" ||
      (feedback.kind === "path-hit" && context.currentTransitionIndex === 1);
    if (!completed || completionScheduled.current) return;
    completionScheduled.current = true;
    const result: LearningTargetResult = {
      targetId: target.id,
      skill: target.skill,
      completed: true,
      independent: !manualHintUsed.current,
      assisted: manualHintUsed.current,
      firstTry: wrongAttempts.current === 0,
      skipped: false,
    };
    completionTimer.current = window.setTimeout(
      () => onResult(result),
      isGuidePath ? 1500 : 350,
    );
  }, [context.currentTransitionIndex, context.feedback, isGuidePath, onResult, target]);

  function requestHint(): void {
    manualHintUsed.current = true;
    send({ type: "REQUEST_HINT" });
  }

  function hear(): void {
    if (!audioReady) return;
    if (isGuidePath) {
      if (isGuideAnchor || !activeTransition || !snapshot.matches("guideTransition")) return;
      send({ type: "HEAR_TRANSITION" });
      const play = outputPort.playTransition
        ? outputPort.playTransition(activeTransition.sourceChord, activeTransition.destinationChord)
        : outputPort.playChord(activeTransition.sourceChord).then(() => outputPort.playChord(activeTransition.destinationChord));
      void play
        .then(() => send({ type: "HEAR_TRANSITION_ENDED" }))
        .catch((error: unknown) => send({ type: "AUDIO_OUTPUT_ERROR", message: error instanceof Error ? error.message : "Transition playback failed." }));
      return;
    }
    if (!snapshot.matches("listening")) return;
    send({ type: "HEAR_CHORD" });
    void outputPort.playChord(currentChord)
      .then(() => send({ type: "HEAR_CHORD_ENDED" }))
      .catch((error: unknown) => send({ type: "AUDIO_OUTPUT_ERROR", message: error instanceof Error ? error.message : "Chord playback failed." }));
  }

  function skip(): void {
    if (completionScheduled.current) return;
    completionScheduled.current = true;
    onResult({
      targetId: target.id,
      skill: target.skill,
      completed: false,
      independent: false,
      assisted: false,
      firstTry: false,
      skipped: true,
    });
  }

  const transitionLabel = activeTransition ? `${activeTransition.sourceDegree} → ${activeTransition.destinationDegree}` : "ii anchor";
  const promptFunction = isGuideAnchor
    ? context.guidePath?.functionLabels[0] ?? "7"
    : activeTransition?.targetFunctionLabel ?? (context.targetFunction === "third" ? "3" : "7");
  const promptLabel = promptFunction === "3" ? "3rd" : "7th";

  return (
    <section className="learning-target panel" aria-labelledby="learning-target-title">
      <div className="learning-target-heading">
        <div>
          <p className="eyebrow">{target.key} major · {blockKind} · {presetLabel(target.assistancePreset)}</p>
          <h2 id="learning-target-title">{isGuidePath ? isGuideAnchor ? `Establish the ${promptLabel} on ii` : `Find the next ${promptLabel}` : `Find the ${context.targetFunction === "third" ? "3rd" : "7th"}`}</h2>
        </div>
        <span className="learning-target-count">{isGuidePath ? context.guidePath?.label : chordName(currentChord)}</span>
      </div>
      <div className="context-line" aria-label="Harmonic context">
        {progression.map((chord, index) => <span key={`${chord.root}-${index}`} className={`chord-chip ${chord === currentChord ? "" : "muted-chip"}`}>{chordName(chord)}</span>)}
      </div>
      <p className="prompt-support">
        {isGuidePath
          ? isGuideAnchor
            ? "Choose the requested ii guide tone in a register that keeps the full path inside frets 0–12."
            : `Keep ${activeTransition?.sourceFunctionLabel ?? "7"} → ${activeTransition?.targetFunctionLabel ?? "3"} moving into ${chordName(nextChord)}.`
          : "Listen for the function, imagine it, then play one clean note."}
      </p>
      <div className="exercise-actions">
        <button type="button" className="secondary-button" onClick={hear} disabled={!audioReady || isOutputPaused || (isGuidePath && isGuideAnchor)}>
          {isGuidePath ? "Hear transition" : "Hear chord"}
        </button>
        <button type="button" className="secondary-button" onClick={requestHint} disabled={nextLearningHint(context, isGuideAnchor) === null}>
          {nextLearningHint(context, isGuideAnchor) ? `Show ${nextLearningHint(context, isGuideAnchor)} hint` : `${hintStageLabel(context.hintLevel, hintExercise(context, isGuideAnchor))} shown`}
        </button>
        <button type="button" className="text-button" onClick={skip}>Skip this target</button>
      </div>
      <div className="feedback-area" role="status" aria-live="polite" aria-atomic="true">
        {learningFeedback(context, activeTransition)}
      </div>
      <LearningHintPanel context={context} currentChord={currentChord} activeTransition={activeTransition} isGuideAnchor={isGuideAnchor} />
    </section>
  );
}

function LearningHintPanel({
  context,
  currentChord,
  activeTransition,
  isGuideAnchor,
}: {
  readonly context: PracticeContext;
  readonly currentChord: Chord;
  readonly activeTransition: GuidePathTransition | null;
  readonly isGuideAnchor: boolean;
}) {
  if (!context.hintVisible) {
    return <div className="learning-hint-summary"><strong>Ear first</strong><span>No answer hint is revealed.</span></div>;
  }
  if (context.mode !== "guide-path") {
    const target = context.targetFunction;
    const positions = targetFretboardPositions(currentChord, target);
    if (context.hintLevel === 1) {
      return <div className="learning-hint-panel"><strong>Position</strong><Fretboard positions={positions} /></div>;
    }
    const markers = chordMapMarkers(currentChord, target);
    return (
      <div className="learning-hint-panel">
        <strong>{context.hintLevel >= 3 ? `${targetChordToneName(currentChord, target)} · ${target === "third" ? "3rd" : "7th"}` : "Degree Map"}</strong>
        <Fretboard markers={markers} ariaLabel="Curriculum chord-tone hint" />
      </div>
    );
  }
  if (isGuideAnchor) {
    const target: TargetFunction = context.guidePath?.functionLabels[0] === "3" ? "third" : "seventh";
    const positions = playableAnchorPositions(context, currentChord, target);
    if (context.hintLevel === 1) {
      return <div className="learning-hint-panel"><strong>Playable anchor positions</strong><Fretboard positions={positions} /></div>;
    }
    const markers = anchorChordMapMarkers(context, currentChord, target);
    return (
      <div className="learning-hint-panel">
        <strong>{context.hintLevel >= 3 ? `${targetChordToneName(currentChord, target)} · ${target === "third" ? "3rd" : "7th"}` : "Degree Map"}</strong>
        <Fretboard markers={markers} ariaLabel="Curriculum Guide Path anchor hint" />
      </div>
    );
  }
  if (!activeTransition || context.sourceMidi === null) return null;
  const map = guidePathDegreeMap(activeTransition, context.sourceMidi);
  if (context.hintLevel === 1) {
    return <div className="learning-hint-summary"><strong>Movement</strong><span>{movementForGuideMap(map)}</span></div>;
  }
  const markers = context.hintLevel >= 3 ? guideMapMarkers(map) : exactTargetMarkers(map);
  return (
    <div className="learning-hint-panel">
      <strong>{context.hintLevel >= 4 ? `${scientificPitchNotationForNote(map.exactTarget.noteName, map.exactTarget.midi ?? 0)} · ${activeTransition.targetFunction === "third" ? "3rd" : "7th"}` : context.hintLevel >= 3 ? "Degree Map" : "Exact position"}</strong>
      <span>{movementForGuideMap(map)}</span>
      <Fretboard markers={markers} ariaLabel="Curriculum register-aware Guide Path hint" />
    </div>
  );
}

function AudioSetup({
  status,
  snapshot,
  calibration,
  isStarting,
  onStart,
  onResume,
}: {
  readonly status: AudioPortStatus;
  readonly snapshot: { matches(value: string): boolean };
  readonly calibration: CalibrationMetadata | null;
  readonly isStarting: boolean;
  readonly onStart: () => void;
  readonly onResume: () => void;
}) {
  const interrupted = status.status === "interrupted" || snapshot.matches("interrupted");
  const description = interrupted
    ? "Scoring is paused. Resume audio before the fresh curriculum target can listen."
    : calibration?.status === "too-noisy"
      ? "The room is too noisy. Find a quieter signal and retry."
      : "Microphone access and calibration happen locally. Audio is never stored.";
  return (
    <section className="setup-banner panel" aria-labelledby="learning-audio-title">
      <div className="banner-copy">
        <p className="eyebrow">Microphone setup</p>
        <h2 id="learning-audio-title">{interrupted ? "Audio needs your attention." : "Get ready to play."}</h2>
        <p>{description}</p>
      </div>
      <div className="banner-actions">
        <button type="button" className="primary-button" onClick={interrupted ? onResume : onStart} disabled={isStarting || status.status === "calibrating"}>
          {status.status === "calibrating" ? "Calibrating…" : interrupted ? "Resume audio" : isStarting ? "Opening microphone…" : "Enable microphone"}
        </button>
      </div>
    </section>
  );
}

function CheckDecision({
  aggregate,
  onRemediate,
  onFinish,
  onContinue,
}: {
  readonly aggregate: LearningCheckAggregate;
  readonly onRemediate: () => void;
  readonly onFinish: () => void;
  readonly onContinue: () => void;
}) {
  return (
    <section className="panel learning-decision" aria-labelledby="check-decision-title">
      <p className="eyebrow">Check complete</p>
      <h2 id="check-decision-title">Not ready yet · {aggregate.independent}/{aggregate.total} independent</h2>
      <p>A short focused loop is recommended. You can still finish for today or continue without marking this milestone mastered.</p>
      <div className="banner-actions">
        <button type="button" className="primary-button" onClick={onRemediate}>Practice this · about 2 min</button>
        <button type="button" className="secondary-button" onClick={onFinish}>Finish for today</button>
        <button type="button" className="text-button" onClick={onContinue}>Continue anyway</button>
      </div>
    </section>
  );
}

function LearningSummary({
  headingRef,
  outcome,
  skillCheckId,
  before,
  after,
  placementApplied,
  onUsePlacement,
  onKeepPlacement,
  onDone,
  onContinue,
}: {
  readonly headingRef: React.RefObject<HTMLHeadingElement | null>;
  readonly outcome: LearningSessionOutcome;
  readonly skillCheckId: MilestoneId | null;
  readonly before: LearningState;
  readonly after: LearningState | null;
  readonly placementApplied: boolean;
  readonly onUsePlacement: () => void;
  readonly onKeepPlacement: () => void;
  readonly onDone: () => void;
  readonly onContinue: () => void;
}) {
  const placement = outcome.kind === "placement";
  const aggregate = outcome.check;
  const skillCheckPassed = skillCheckId ? outcome.placementPassed.includes(skillCheckId) : false;
  const title = skillCheckId
    ? skillCheckPassed
      ? `Skill Check passed · ${milestoneDefinition(skillCheckId).title}`
      : `Keep working · ${milestoneDefinition(skillCheckId).title}`
    : placement
    ? outcome.placementRecommendation
      ? `Recommended start · ${milestoneDefinition(outcome.placementRecommendation).title}`
      : "Guide Tone Foundations ready"
    : after?.foundationsCompleted && outcome.status === "ready"
      ? "Guide Tone Foundations Complete"
    : outcome.status === "ready"
      ? "Milestone complete"
      : outcome.status === "review-complete"
        ? "Review complete"
        : outcome.status === "continued-anyway"
          ? "Practice complete · continuing"
          : "Practice complete";
  const activeAfter = after?.activeMilestone;
  const next = after?.foundationsCompleted
    ? "Review Foundations"
    : activeAfter
      ? milestoneDefinition(activeAfter).title
      : before.activeMilestone ? milestoneDefinition(before.activeMilestone).title : "Review Foundations";
  return (
    <main className="app-shell learning-summary-shell">
      <header className="topbar"><Link to="/" className="wordmark">Iter</Link><Link to="/settings" className="icon-link">Settings</Link></header>
      <section className="panel learning-summary-card">
        <p className="eyebrow">Guide Tone Foundations</p>
        <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
        {aggregate && <p className="learning-summary-score"><strong>{aggregate.independent}/{aggregate.total}</strong> independent · {aggregate.assisted} assisted · {aggregate.skipped} skipped</p>}
        {!placement && aggregate && (
          <p><strong>What went well:</strong> {aggregate.independent} of {aggregate.total} targets were completed independently.</p>
        )}
        {!placement && outcome.milestoneId && outcome.status === "ready" && (
          <p>You can now {milestoneCompetence(outcome.milestoneId)}.</p>
        )}
        {!placement && outcome.milestoneId && (outcome.status === "needs-repeat" || outcome.status === "continued-anyway") && (
          <p><strong>Needs work:</strong> {milestoneDefinition(outcome.milestoneId).shortTitle}. Repeat this skill with less assistance next time.</p>
        )}
        {outcome.needsReviewMilestones.length > 0 && (
          <p><strong>Needs a refresh:</strong> {outcome.needsReviewMilestones.map((id) => milestoneDefinition(id).shortTitle).join(", ")}.</p>
        )}
        {placement && !placementApplied ? (
          <div className="banner-actions">
            <button type="button" className="primary-button" onClick={onUsePlacement}>{skillCheckId ? "Use this result" : "Use this starting point"}</button>
            <button type="button" className="secondary-button" onClick={onKeepPlacement}>Keep current progress</button>
          </div>
        ) : (
          <>
            <div className="learning-next-card"><span>Next</span><strong>{next}</strong></div>
            <div className="banner-actions">
              <button type="button" className="primary-button" onClick={onDone}>Done for today</button>
              <button type="button" className="secondary-button" onClick={onContinue}>Keep practicing</button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}

function Roadmap({ state }: { readonly state: LearningState }) {
  return (
    <div className="learning-roadmap">
      <p className="eyebrow">Roadmap</p>
      <ol>
        {MILESTONE_IDS.map((id, index) => {
          const progress = state.milestones[id];
          const label = progress.needsReview ? "Needs review" : progress.status === "completed" ? "Complete" : progress.status === "continued-anyway" ? "Continued" : progress.status === "active" ? "Current" : "Upcoming";
          return <li key={id}><span>{index + 1}. {MILESTONE_DEFINITIONS[id].shortTitle}</span><small>{label}</small></li>;
        })}
      </ol>
    </div>
  );
}

function learningFeedback(context: PracticeContext, activeTransition: GuidePathTransition | null) {
  const feedback = context.feedback;
  if (feedback.kind === "wrong") return <div className="feedback wrong-feedback">That note is the <strong>{feedback.label}</strong> of the chord. Try again.</div>;
  if (feedback.kind === "hit") return <div className="feedback hit-feedback">✓ Found it.</div>;
  if (feedback.kind === "anchor-wrong") return <div className="feedback wrong-feedback">{feedback.reason ?? `That note is the ${feedback.label} of ii. Try the requested guide tone.`}</div>;
  if (feedback.kind === "harmonic-wrong") return <div className="feedback wrong-feedback">That note is the <strong>{feedback.label}</strong> of {activeTransition ? chordName(activeTransition.destinationChord) : "the chord"}. Try again.</div>;
  if (feedback.kind === "wrong-register") return <div className="feedback wrong-feedback"><strong>Right target, wrong path.</strong> Keep the original source and try the nearest register.</div>;
  if (feedback.kind === "path-hit") return <div className="feedback hit-feedback">✓ {feedback.movementLabel}</div>;
  return <div className="feedback idle-feedback">{context.mode === "guide-path" && context.guideStep === "anchor" ? "Establish the ii anchor when you are ready." : "Play one clean note when you are ready."}</div>;
}

function nextLearningHint(context: PracticeContext, isGuideAnchor: boolean): string | null {
  return nextHintLabel(context.hintLevel, hintExercise(context, isGuideAnchor));
}

function hintExercise(context: PracticeContext, isGuideAnchor: boolean): "classic" | "anchor" | "transition" {
  return context.mode === "guide-path" ? isGuideAnchor ? "anchor" : "transition" : "classic";
}

function chordMapMarkers(chord: Chord, target: TargetFunction): FretboardMarker[] {
  return chordToneDetails(chord).flatMap((tone) => fretboardPositions(tone.pitchClass).map((position) => ({
    ...position,
    role: tone.function === target ? "target" as const : "context" as const,
    label: tone.degree,
    accessibleLabel: `${tone.noteName} ${tone.degree}, ${tone.function}, string ${position.string}, fret ${position.fret}`,
  })));
}

function playableAnchorPositions(context: PracticeContext, chord: Chord, target: TargetFunction) {
  const positions = targetFretboardPositions(chord, target);
  return context.guidePath
    ? positions.filter((position) => guidePathAnchorPath(context.progression, context.guidePath!, midiAtPosition(position.string, position.fret)).accepted)
    : positions;
}

function anchorChordMapMarkers(context: PracticeContext, chord: Chord, target: TargetFunction): FretboardMarker[] {
  return chordToneDetails(chord).flatMap((tone) => fretboardPositions(tone.pitchClass).map((position) => {
    const midi = midiAtPosition(position.string, position.fret);
    const playable = tone.function === target && (!context.guidePath || guidePathAnchorPath(context.progression, context.guidePath, midi).accepted);
    return {
      ...position,
      role: playable ? "target" as const : "context" as const,
      label: tone.degree,
      accessibleLabel: tone.function === target && !playable
        ? `${tone.noteName} ${tone.degree}, unavailable as full-path anchor, string ${position.string}, fret ${position.fret}`
        : `${tone.noteName} ${tone.degree}, ${tone.function}, string ${position.string}, fret ${position.fret}`,
    };
  }));
}

function exactTargetMarkers(map: ReturnType<typeof guidePathDegreeMap>): FretboardMarker[] {
  return map.exactTarget.exactMidiPositions.map((position) => ({
    ...position,
    role: "exact-target" as const,
    label: map.exactTarget.degree,
    midi: position.midi,
    accessibleLabel: `Exact target ${map.exactTarget.noteName}, MIDI ${position.midi}, string ${position.string}, fret ${position.fret}`,
  }));
}

function guideMapMarkers(map: ReturnType<typeof guidePathDegreeMap>): FretboardMarker[] {
  const source = map.source.exactMidiPositions.map((position) => ({ ...position, role: "source" as const, label: "S", midi: position.midi, accessibleLabel: `Source ${map.source.noteName}, string ${position.string}, fret ${position.fret}` }));
  const target = exactTargetMarkers(map);
  const context = map.contextChordTones.flatMap((tone) => tone.positions.map((position) => ({ ...position, role: "context" as const, label: tone.degree, accessibleLabel: `Context ${tone.noteName}, degree ${tone.degree}, string ${position.string}, fret ${position.fret}` })));
  return [...source, ...target, ...context];
}

function movementForGuideMap(map: ReturnType<typeof guidePathDegreeMap>): string {
  if (map.source.midi === null || map.exactTarget.midi === null) return "Move to the next guide tone.";
  const distance = map.exactTarget.midi - map.source.midi;
  if (distance === 0) return "Same note — release and re-attack it.";
  return `${distance > 0 ? "Up" : "Down"} ${Math.abs(distance)} semitone${Math.abs(distance) === 1 ? "" : "s"}.`;
}

function learningAudioLabel(status: AudioPortStatus, snapshot: { matches(value: string): boolean }): string {
  if (status.status === "ready" && snapshot.matches("ready")) return "Listening";
  if (status.status === "calibrating" || snapshot.matches("calibrating")) return "Calibrating";
  if (status.status === "interrupted" || snapshot.matches("interrupted")) return "Audio interrupted";
  if (status.status === "error" || snapshot.matches("failed")) return "Audio needs attention";
  return "Microphone off";
}

function aggregateCurrentResults(results: readonly LearningTargetResult[]): LearningCheckAggregate {
  return {
    independent: results.filter((result) => result.independent).length,
    assisted: results.filter((result) => result.assisted).length,
    skipped: results.filter((result) => result.skipped).length,
    completed: results.filter((result) => result.completed).length,
    firstTry: results.filter((result) => result.firstTry).length,
    total: results.length,
  };
}

function milestoneCompetence(id: MilestoneId): string {
  if (id === "thirds") return "find 3rds without help across C, G, and F";
  if (id === "sevenths") return "find 7ths without help across C, G, and F";
  if (id === "mixed-guide-tones") return "switch between 3rds and 7ths on demand";
  if (id === "guide-7-3-7") return "connect the 7 → 3 → 7 guide-tone path";
  if (id === "guide-3-7-3") return "connect the 3 → 7 → 3 guide-tone path";
  return "connect both guide-tone paths across C, G, and F";
}

function parseMilestoneId(value: string | null): MilestoneId | null {
  return value && (MILESTONE_IDS as readonly string[]).includes(value)
    ? value as MilestoneId
    : null;
}
