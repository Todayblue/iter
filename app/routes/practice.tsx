import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { freePracticeSuggestionFor, setSuggestedSkillCheck, type LearningTargetResult, type MilestoneId } from "../learning";
import { useMachine } from "@xstate/react";
import type { Route } from "./+types/practice";
import {
  BrowserAudioInputPort,
  ToneChordOutputPort,
  audioMachine,
  type AudioPortStatus,
  type CalibrationMetadata,
} from "../audio";
import { Fretboard, type FretboardMarker } from "../fretboard";
import {
  chordName,
  chordToneDetails,
  chordToneName,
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
  type KeyName,
  type TargetFunction,
} from "../music";
import {
  ASSISTANCE_PRESET_OPTIONS,
  hintStageLabel,
  nextHintLabel,
  type AssistancePreset,
  type PracticeContext,
  type PracticeMode,
} from "../practice";
import { loadLearningState, loadPreferences, saveLearningState, savePreferences } from "../persistence";
import { createPracticeMachine } from "../practice";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Practice · Iter" }];
}

interface AudioSnapshotShape {
  matches(value: string): boolean;
}

export default function Practice() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const preferences = loadPreferences();
  const keyName = (searchParams.get("key") as KeyName | null) ?? preferences.key;
  const targetFunction = parseTarget(searchParams.get("target")) ?? preferences.targetFunction;
  const practiceMode = parseMode(searchParams.get("mode")) ?? (
    searchParams.has("target")
      ? targetFunction === "seventh" ? "sevenths" : "thirds"
      : preferences.practiceMode
  );
  const guidePathStart = parseGuidePathStart(searchParams.get("path")) ?? preferences.guidePathStart;
  const assistancePreset = parseAssistance(searchParams.get("assistance")) ?? preferences.assistancePreset;
  const key = safeKey(keyName, preferences.key);
  const progression = useMemo(() => majorIiVOne(key).chords, [key.pitchClass]);
  const practiceMachine = useMemo(
    () => createPracticeMachine({
      key,
      targetFunction,
      practiceMode,
      guidePathStart,
      assistancePreset,
      hintVisible: preferences.showHint,
    }),
    [key.pitchClass, targetFunction, practiceMode, guidePathStart, assistancePreset, preferences.showHint],
  );
  const [practiceSnapshot, sendPractice] = useMachine(practiceMachine);
  const [audioSnapshot, sendAudio] = useMachine(audioMachine);
  const [audioStatus, setAudioStatus] = useState<AudioPortStatus>({ status: "idle", deviceId: null });
  const freeResultsRef = useRef<LearningTargetResult[]>([]);
  const freeHintUsedRef = useRef(false);
  const freeWrongAttemptsRef = useRef(0);
  const freeHandledFeedbackRef = useRef<number | null>(null);
  const freeCompletedRef = useRef(false);
  const [skillCheckSuggestion, setSkillCheckSuggestionState] = useState<MilestoneId | null>(() => loadLearningState().state.suggestedSkillCheck);
  const [calibration, setCalibration] = useState<CalibrationMetadata | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const inputPortRef = useRef<BrowserAudioInputPort | null>(null);
  const outputPortRef = useRef<ToneChordOutputPort | null>(null);

  if (!inputPortRef.current) {
    inputPortRef.current = new BrowserAudioInputPort();
  }
  if (!outputPortRef.current) {
    outputPortRef.current = new ToneChordOutputPort();
  }

  const inputPort = inputPortRef.current;
  const outputPort = outputPortRef.current;
  const context = practiceSnapshot.context;
  const isGuidePath = context.mode === "guide-path";
  const isGuideAnchor = isGuidePath && context.guideStep === "anchor";
  const activeTransition = context.currentTransition;
  const currentChord = isGuidePath
    ? activeTransition?.sourceChord ?? progression[0]
    : progression[context.chordIndex];
  const nextChord = isGuidePath
    ? activeTransition?.destinationChord ?? progression[1]
    : progression[(context.chordIndex + 1) % progression.length];
  const isAudioReady = audioStatus.status === "ready" && audioSnapshot.matches("ready");
  const isPaused = practiceSnapshot.matches("paused");
  const isOutputPaused = practiceSnapshot.matches("hearingChord") ||
    practiceSnapshot.matches("settling") ||
    practiceSnapshot.matches("guideHearingTransition") ||
    practiceSnapshot.matches("guideSettling");
  const hintExercise = isGuidePath
    ? isGuideAnchor ? "anchor" : "transition"
    : "classic";
  const nextHint = nextHintLabel(context.hintLevel, hintExercise);
  const guideMapSourceMidi = context.feedback.kind === "path-hit"
    ? context.feedback.sourceMidi
    : context.sourceMidi;
  const guideMap = !isGuideAnchor && activeTransition && guideMapSourceMidi !== null
    ? guidePathDegreeMap(activeTransition, guideMapSourceMidi)
    : null;

  useEffect(() => {
    if (context.baselineHintLevel > 0) {
      freeHintUsedRef.current = true;
    }
  }, [context.baselineHintLevel]);

  useEffect(() => {
    if (!isGuidePath) return;
    freeHintUsedRef.current = context.baselineHintLevel > 0;
    freeWrongAttemptsRef.current = 0;
    freeCompletedRef.current = false;
  }, [context.round, isGuidePath]);

  useEffect(() => {
    const feedback = context.feedback;
    if (feedback.kind === "none") {
      if (!isGuidePath) freeCompletedRef.current = false;
      return;
    }
    const noteId = "note" in feedback ? feedback.note.id : null;
    if (noteId !== null && freeHandledFeedbackRef.current === noteId) return;
    if (noteId !== null) freeHandledFeedbackRef.current = noteId;
    if (
      feedback.kind === "wrong" ||
      feedback.kind === "harmonic-wrong" ||
      feedback.kind === "wrong-register" ||
      (feedback.kind === "anchor-wrong" && !feedback.reason)
    ) {
      freeWrongAttemptsRef.current += 1;
    }
    const completed = feedback.kind === "hit" ||
      (feedback.kind === "path-hit" && context.currentTransitionIndex === 1);
    if (!completed || freeCompletedRef.current) return;
    freeCompletedRef.current = true;
    const skill = freePracticeSkill(practiceMode, guidePathStart);
    const result: LearningTargetResult = {
      targetId: `free-${skill}-${freeResultsRef.current.length + 1}`,
      skill,
      completed: true,
      independent: !freeHintUsedRef.current,
      assisted: freeHintUsedRef.current,
      firstTry: freeWrongAttemptsRef.current === 0,
      skipped: false,
    };
    freeResultsRef.current = [...freeResultsRef.current, result];
    const suggestion = freePracticeSuggestionFor(skill, freeResultsRef.current);
    if (suggestion) {
      const loaded = loadLearningState();
      if (loaded.issue === null) saveLearningState(setSuggestedSkillCheck(loaded.state, suggestion));
      setSkillCheckSuggestionState(suggestion);
    }
    if (!isGuidePath) {
      freeHintUsedRef.current = context.baselineHintLevel > 0;
      freeWrongAttemptsRef.current = 0;
    }
  }, [context.baselineHintLevel, context.currentTransitionIndex, context.feedback, guidePathStart, isGuidePath, practiceMode]);

  const beginAudio = useCallback(async (forceCalibration = false) => {
    if (isStarting) {
      return;
    }
    setIsStarting(true);
    const savedPreferences = loadPreferences();
    const preferredInputId = savedPreferences.preferredInputId ?? undefined;
    const calibrationKey = preferredInputId ?? "default";
    const reusableCalibration = forceCalibration ? undefined : savedPreferences.calibrationByDevice[calibrationKey];
    sendAudio({ type: "REQUEST_ACCESS", deviceId: preferredInputId });
    try {
      await inputPort.start(preferredInputId, reusableCalibration);
    } catch {
      // The port reports an actionable error through its status subscription.
    } finally {
      setIsStarting(false);
    }
  }, [inputPort, isStarting, sendAudio]);

  useEffect(() => {
    const unsubscribeStatus = inputPort.subscribeStatus((nextStatus) => {
      setAudioStatus(nextStatus);
      if (nextStatus.status === "calibrating") {
        sendAudio({ type: "ACCESS_GRANTED", deviceId: nextStatus.deviceId });
      } else if (nextStatus.status === "ready") {
        sendAudio({ type: "AUDIO_RECOVERED" });
        sendPractice({ type: "AUDIO_RECOVERED" });
      } else if (nextStatus.status === "interrupted") {
        sendAudio({ type: "AUDIO_INTERRUPTED", message: nextStatus.error?.message });
        sendPractice({ type: "AUDIO_INTERRUPTED", message: nextStatus.error?.message });
      } else if (nextStatus.status === "error") {
        if (nextStatus.error?.code === "permission-denied") {
          sendAudio({ type: "PERMISSION_DENIED", message: nextStatus.error.message });
        } else {
          sendAudio({ type: "AUDIO_ERROR", message: nextStatus.error?.message ?? "Audio failed." });
        }
        sendPractice({ type: "AUDIO_FAILURE", message: nextStatus.error?.message ?? "Audio failed." });
      }
    });
    const unsubscribeNotes = inputPort.subscribeStableNotes((note) => {
      sendPractice({ type: "STABLE_NOTE", note });
    });
    const unsubscribeCalibration = inputPort.subscribeCalibration((metadata) => {
      setCalibration(metadata);
      const current = loadPreferences();
      const calibrationKey = metadata.deviceId || "default";
      savePreferences({
        ...current,
        preferredInputId: metadata.deviceId || null,
        calibrationByDevice: { ...current.calibrationByDevice, [calibrationKey]: metadata },
      });
      sendAudio({ type: "CALIBRATION_RESULT", metadata });
      if (metadata.status === "ready") {
        sendPractice({ type: "START" });
      }
    });
    return () => {
      unsubscribeStatus();
      unsubscribeNotes();
      unsubscribeCalibration();
    };
  }, [inputPort, sendAudio, sendPractice]);

  useEffect(() => {
    return () => {
      sendPractice({ type: "STOP" });
      outputPort.dispose();
      void inputPort.stop();
    };
  }, [inputPort, outputPort, sendPractice]);

  async function stopPractice(): Promise<void> {
    sendPractice({ type: "STOP" });
    await inputPort.stop();
    navigate("/");
  }

  async function resumeAudio(): Promise<void> {
    const needsFreshRequest =
      audioSnapshot.matches("failed") ||
      audioSnapshot.matches("tooQuiet") ||
      audioSnapshot.matches("clipping") ||
      audioSnapshot.matches("tooNoisy");
    if (needsFreshRequest) {
      sendAudio({ type: "RETRY" });
    }
    try {
      if (needsFreshRequest) {
        await inputPort.start(loadPreferences().preferredInputId ?? undefined);
      } else {
        await inputPort.resume();
      }
    } catch {
      // The status subscription presents the failure.
    }
  }

  function recalibrateAudio(): void {
    if (!isAudioReady || isStarting) {
      return;
    }
    sendAudio({ type: "RECALIBRATE" });
    sendPractice({ type: "AUDIO_INTERRUPTED", message: "Recalibrating audio before scoring resumes." });
    void beginAudio(true);
  }

  function hearChord(): void {
    if (isGuidePath || !isAudioReady || !practiceSnapshot.matches("listening")) {
      return;
    }
    sendPractice({ type: "HEAR_CHORD" });
    void outputPort
      .playChord(currentChord)
      .then(() => sendPractice({ type: "HEAR_CHORD_ENDED" }))
      .catch((error: unknown) =>
        sendPractice({
          type: "AUDIO_OUTPUT_ERROR",
          message: error instanceof Error ? error.message : "Chord playback failed.",
        }),
      );
  }

  function hearTransition(): void {
    if (!isGuidePath || isGuideAnchor || !activeTransition || !isAudioReady || !practiceSnapshot.matches("guideTransition")) {
      return;
    }
    sendPractice({ type: "HEAR_TRANSITION" });
    const play = Promise.resolve().then(() => outputPort.playTransition
      ? outputPort.playTransition(activeTransition.sourceChord, activeTransition.destinationChord)
      : playTransitionFallback(outputPort, activeTransition.sourceChord, activeTransition.destinationChord));
    void play
      .then(() => sendPractice({ type: "HEAR_TRANSITION_ENDED" }))
      .catch((error: unknown) =>
        sendPractice({
          type: "AUDIO_OUTPUT_ERROR",
          message: error instanceof Error ? error.message : "Transition playback failed.",
        }),
      );
  }

  function requestHint(): void {
    if (nextHint !== null) freeHintUsedRef.current = true;
    if (isGuidePath) {
      sendPractice({ type: "REQUEST_HINT" });
      return;
    }
    sendPractice({ type: "TOGGLE_HINT" });
    savePreferences({ ...loadPreferences(), showHint: !context.hintVisible });
  }


  function increaseHint(): void {
    if (nextHint !== null) freeHintUsedRef.current = true;
    sendPractice({ type: "REQUEST_HINT" });
  }
  function setAssistancePreset(nextPreset: AssistancePreset): void {
    sendPractice({ type: "SET_ASSISTANCE_PRESET", preset: nextPreset });
    savePreferences({ ...loadPreferences(), assistancePreset: nextPreset });
  }

  const statusCopy = audioCopy(
    audioStatus,
    audioSnapshot as unknown as AudioSnapshotShape,
    calibration,
  );
  const transitionLabel = activeTransition
    ? `${activeTransition.sourceDegree} → ${activeTransition.destinationDegree}`
    : "ii anchor";
  const promptFunction = isGuideAnchor
    ? context.guidePath?.functionLabels[0] ?? "7"
    : activeTransition?.targetFunctionLabel ?? (context.targetFunction === "third" ? "3" : "7");
  const promptFunctionLabel = promptFunction === "3" ? "3rd" : "7th";
  const hintPanel = renderHintPanel({
    context,
    currentChord,
    isGuidePath,
    isGuideAnchor,
    activeTransition,
    guideMap,
    onRequestHint: requestHint,
    onIncreaseHint: increaseHint,
  });

  return (
    <main className="app-shell practice-shell">
      <header className="topbar">
        <Link to="/" className="wordmark" aria-label="Iter home">
          <span className="wordmark-mark" aria-hidden="true">↗</span>
          Iter
        </Link>
        <div className="topbar-actions">
          <span className={`audio-pill ${isAudioReady ? "is-ready" : ""}`} aria-live="polite">
            <span className="status-dot" aria-hidden="true" />
            {statusCopy.label}
          </span>
          <Link to="/settings" className="icon-link">Settings</Link>
        </div>
      </header>

      <section className="practice-heading" aria-labelledby="practice-heading-title">
        <div>
          <p className="eyebrow">{key.name} · major ii–V–I</p>
          <h1 id="practice-heading-title">
            {isGuidePath ? `Guide Path · ${context.guidePath?.label ?? "7 -> 3 -> 7"}` : "Stay with the change."}
          </h1>
          {isGuidePath && (
            <p className="session-subtitle">Round {context.round} · {transitionLabel} · {presetLabel(context.assistancePreset)}</p>
          )}
        </div>
        <button type="button" className="text-button stop-button" onClick={() => void stopPractice()}>
          Stop session
        </button>
      </section>
      {skillCheckSuggestion && (
        <section className="panel skill-check-suggestion" role="status">
          <div>
            <p className="eyebrow">Beginner Path</p>
            <strong>This skill is looking solid.</strong>
            <span> Verify it with a short independent Skill Check before curriculum progress changes.</span>
          </div>
          <Link to={`/learn?placement=1&skill=${skillCheckSuggestion}`} className="secondary-button">Take Skill Check</Link>
        </section>
      )}

      {!isAudioReady && !isPaused && (
        <section className="setup-banner panel" aria-labelledby="audio-setup-title">
          <div className="banner-icon" aria-hidden="true">◌</div>
          <div className="banner-copy">
            <p className="eyebrow">Microphone setup</p>
            <h2 id="audio-setup-title">{statusCopy.heading}</h2>
            <p>{statusCopy.description}</p>
            {audioStatus.error && <p className="error-copy">{audioStatus.error.message}</p>}
          </div>
          <div className="banner-actions">
            {audioStatus.status === "calibrating" ? (
              <span className="loading-label" role="status">Listening for a clean signal…</span>
            ) : (
              <button type="button" className="primary-button" onClick={() => void beginAudio()} disabled={isStarting}>
                {isStarting ? "Opening microphone…" : audioStatus.status === "error" ? "Retry audio" : "Enable microphone"}
              </button>
            )}
            <Link to="/settings" className="secondary-button">Audio settings</Link>
          </div>
        </section>
      )}

      {isPaused && (
        <section className="setup-banner panel warning-banner" aria-labelledby="paused-title">
          <div className="banner-icon" aria-hidden="true">!</div>
          <div className="banner-copy">
            <p className="eyebrow">Scoring paused</p>
            <h2 id="paused-title">Audio needs your attention.</h2>
            <p>{context.pausedReason ?? "Resume audio before playing again."}</p>
            {isGuidePath && <p className="recovery-copy">After recovery, re-establish a fresh ii anchor to restart this round.</p>}
          </div>
          <div className="banner-actions">
            <button type="button" className="primary-button" onClick={() => void resumeAudio()}>
              Resume audio
            </button>
            <button type="button" className="secondary-button" onClick={() => void beginAudio()}>
              Retry microphone
            </button>
          </div>
        </section>
      )}

      <section className="practice-grid" aria-label="Practice exercise">
        <div className="exercise-column">
          <div className="context-line" aria-label={isGuidePath ? "Guide Path harmony" : "Harmonic transition"}>
            {isGuidePath ? (
              <>
                <span className={`chord-chip ${isGuideAnchor ? "" : "muted-chip"}`}>{chordName(progression[0])}</span>
                <span className="context-arrow" aria-hidden="true">→</span>
                <span className={`chord-chip ${isGuideAnchor ? "muted-chip" : ""}`}>{chordName(progression[1])}</span>
                <span className="context-arrow" aria-hidden="true">→</span>
                <span className="chord-chip muted-chip">{chordName(progression[2])}</span>
              </>
            ) : (
              <>
                <span className="chord-chip muted-chip">{chordName(progression[(context.chordIndex + 2) % 3])}</span>
                <span className="context-arrow" aria-hidden="true">→</span>
                <span className="chord-chip">{chordName(currentChord)}</span>
                <span className="context-arrow" aria-hidden="true">→</span>
                <span className="chord-chip muted-chip">{chordName(nextChord)}</span>
              </>
            )}
          </div>

          <div className="prompt-card">
            <p className="eyebrow">
              {isGuidePath ? (isGuideAnchor ? "Anchor · ii" : `Transition · ${transitionLabel}`) : "Target function"}
            </p>
            <h2>
              {isGuidePath
                ? isGuideAnchor ? `Establish: ${promptFunctionLabel}` : `Find: ${promptFunctionLabel}`
                : `Find: ${context.targetFunction === "third" ? "Third" : "Seventh"}`}
            </h2>
            <p className="prompt-support">
              {isGuidePath
                ? isGuideAnchor
                  ? "Find the requested guide tone on ii. Choose a register that keeps both transitions on frets 0–12."
                  : `Keep ${activeTransition?.sourceFunctionLabel ?? "7"} → ${activeTransition?.targetFunctionLabel ?? "3"} moving into ${chordName(nextChord)}.`
                : "Listen for the color, imagine it, then play one clean note."}
            </p>
            {isGuidePath && activeTransition && !isGuideAnchor && (
              <p className="path-instruction" aria-label={`Function path ${context.guidePath?.label ?? ""}`}>
                Path task: {activeTransition.sourceFunctionLabel} → {activeTransition.targetFunctionLabel}
              </p>
            )}
            <div className="exercise-actions">
              {isGuidePath ? (
                <button
                  type="button"
                  className="secondary-button"
                  onClick={hearTransition}
                  disabled={!isAudioReady || isGuideAnchor || !practiceSnapshot.matches("guideTransition")}
                >
                  <span aria-hidden="true">◖</span>
                  {isOutputPaused ? "Listening after transition…" : "Hear transition"}
                </button>
              ) : (
                <button type="button" className="secondary-button" onClick={hearChord} disabled={!isAudioReady || !practiceSnapshot.matches("listening")}>
                  <span aria-hidden="true">◖</span>
                  {isOutputPaused ? "Listening after chord…" : "Hear chord"}
                </button>
              )}
              <button
                type="button"
                className="secondary-button"
                onClick={recalibrateAudio}
                disabled={!isAudioReady || (!practiceSnapshot.matches("listening") && !practiceSnapshot.matches("guideAnchor") && !practiceSnapshot.matches("guideTransition")) || isStarting}
              >Recalibrate</button>
              <button
                type="button"
                className={`secondary-button ${context.hintVisible ? "active-button" : ""}`}
                onClick={requestHint}
                disabled={isGuidePath ? nextHint === null : false}
                aria-label={isGuidePath && nextHint ? `Show ${nextHint} hint` : undefined}
              >
                {isGuidePath
                  ? nextHint ? `Show ${nextHint} hint` : `${hintStageLabel(context.hintLevel, hintExercise)} shown`
                  : context.hintVisible ? "Hide hint" : "Show hint"}
              </button>
            </div>
            {isGuidePath && (
              <label className="assistance-control" htmlFor="practice-assistance">
                <span>Assistance</span>
                <select
                  id="practice-assistance"
                  className="select-control compact-select"
                  value={context.pendingAssistancePreset ?? context.assistancePreset}
                  onChange={(event) => setAssistancePreset(event.target.value as AssistancePreset)}
                >
                  {ASSISTANCE_PRESET_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                {context.pendingAssistancePreset && <small>Changes next exercise</small>}
              </label>
            )}
            <p className="hear-first"><span aria-hidden="true">✦</span> Hear first: imagine or quietly sing the target. Singing is not scored.</p>
          </div>

          <div className="feedback-area" role="status" aria-live="polite" aria-atomic="true">
            {renderFeedback(context, activeTransition, isGuidePath)}
          </div>
        </div>

        <aside className={`fretboard-panel panel ${context.hintVisible ? "is-visible" : ""}`} aria-label="Fretboard hint">
          {hintPanel}
        </aside>
      </section>
    </main>
  );
}

function renderFeedback(
  context: PracticeContext,
  activeTransition: GuidePathTransition | null,
  isGuidePath: boolean,
) {
  const feedback = context.feedback;
  if (!isGuidePath) {
    if (feedback.kind === "wrong") {
      return <div className="feedback wrong-feedback"><span className="feedback-symbol" aria-hidden="true">↺</span><span>That stable note is the <strong>{feedback.label}</strong> of the chord. Try again.</span></div>;
    }
    if (feedback.kind === "hit") {
      return <div className="feedback hit-feedback"><span className="feedback-symbol" aria-hidden="true">✓</span><span>Found it. Moving to the next change.</span></div>;
    }
    return <div className="feedback idle-feedback">Play a clean note when you are ready.</div>;
  }

  if (feedback.kind === "anchor-wrong") {
    return <div className="feedback wrong-feedback"><span className="feedback-symbol" aria-hidden="true">↺</span><span>{feedback.reason ?? <>That stable note is the <strong>{feedback.label}</strong> of ii. Try the requested guide tone.</>}</span></div>;
  }
  if (feedback.kind === "harmonic-wrong") {
    return <div className="feedback wrong-feedback"><span className="feedback-symbol" aria-hidden="true">↺</span><span>That stable note is the <strong>{feedback.label}</strong> of {activeTransition ? chordName(activeTransition.destinationChord) : "the chord"}. Try again.</span></div>;
  }
  if (feedback.kind === "wrong-register") {
    return <div className="feedback wrong-feedback"><span className="feedback-symbol" aria-hidden="true">↺</span><span><strong>Right target, wrong path.</strong> Keep the original source and try the nearest register.</span></div>;
  }
  if (feedback.kind === "path-hit") {
    const sourceName = activeTransition
      ? scientificPitchNotationForNote(chordToneName(activeTransition.sourceChord, activeTransition.sourceFunction), feedback.sourceMidi)
      : scientificPitchNotationForNote(feedback.targetNoteName, feedback.sourceMidi);
    const targetName = scientificPitchNotationForNote(feedback.targetNoteName, feedback.targetMidi);
    return (
      <div className="feedback hit-feedback guide-hit-feedback">
        <span className="feedback-symbol" aria-hidden="true">✓</span>
        <span>
          <strong>{sourceName} ({feedback.sourceFunctionLabel}) → {targetName} ({feedback.targetFunctionLabel})</strong>
          <small>{feedback.movementLabel}</small>
        </span>
      </div>
    );
  }
  return <div className="feedback idle-feedback">{context.guideStep === "anchor" ? "Establish the ii anchor when you are ready." : "Play the next guide tone when you are ready."}</div>;
}

interface HintPanelInput {
  readonly context: PracticeContext;
  readonly currentChord: Chord;
  readonly isGuidePath: boolean;
  readonly isGuideAnchor: boolean;
  readonly activeTransition: GuidePathTransition | null;
  readonly guideMap: ReturnType<typeof guidePathDegreeMap> | null;
  readonly onRequestHint: () => void;
  readonly onIncreaseHint: () => void;
}

function renderHintPanel({ context, currentChord, isGuidePath, isGuideAnchor, activeTransition, guideMap, onRequestHint, onIncreaseHint }: HintPanelInput) {
  if (!context.hintVisible) {
    return (
      <div className="hidden-hint">
        <span className="hidden-hint-mark" aria-hidden="true">⌁</span>
        <p className="eyebrow">Fretboard hidden</p>
        <h2>Trust the sound first.</h2>
        <p>{isGuidePath ? "Request a hint when you want a more explicit path across frets 0–12." : "Show a hint when you want a visual path across frets 0–12."}</p>
        <span className="hint-stage-label">Current stage: {hintStageLabel(context.hintLevel, isGuidePath ? isGuideAnchor ? "anchor" : "transition" : "classic")}</span>
        <button type="button" className="text-button" onClick={onRequestHint}>
          {isGuidePath ? "Reveal next hint" : "Reveal positions"}
        </button>
      </div>
    );
  }

  const exercise = isGuidePath ? isGuideAnchor ? "anchor" : "transition" : "classic";
  const level = context.hintLevel;
  const title = hintStageLabel(level, exercise);
  if (isGuidePath && !isGuideAnchor && activeTransition && guideMap) {
    if (level === 1) {
      return (
        <>
          <div className="panel-heading compact-heading"><div><p className="eyebrow">Hint · Movement</p><h2>Follow the motion</h2></div></div>
          <p className="hint-description">{movementForMap(guideMap)}</p>
          <p className="hint-note">No note name or fret position is revealed at this level.</p>
        </>
      );
    }
    const markers = level >= 3 ? guideMapMarkers(guideMap) : exactTargetMarkers(guideMap);
    return (
      <>
        <div className="panel-heading compact-heading">
          <div><p className="eyebrow">Hint · {title}</p><h2>{level >= 3 ? "Chord-tone map" : "Exact register"}</h2></div>
          <span className="hint-count">{markers.length} markers</span>
        </div>
        <p className="hint-description">{movementForMap(guideMap)}</p>
        {level >= 3 && <p className="hint-note">S is the current source, T is the exact next register, and diamonds are contextual chord tones.</p>}
        {level >= 4 && <p className="note-reveal"><strong>{scientificPitchNotationForNote(guideMap.exactTarget.noteName, guideMap.exactTarget.midi ?? 0)}</strong> — {activeTransition.targetFunction === "third" ? "3rd" : "7th"} of {chordName(activeTransition.destinationChord)}</p>}
        <Fretboard markers={markers} ariaLabel="Register-aware Guide Path fretboard hint" />
      </>
    );
  }

  if (isGuidePath && isGuideAnchor) {
    const targetFunction = context.guidePath?.functionLabels[0] === "3" ? "third" : "seventh";
    if (level === 1) {
      const positions = playableAnchorPositions(context, currentChord, targetFunction);
      return (
        <>
          <div className="panel-heading compact-heading"><div><p className="eyebrow">Hint · Position</p><h2>Anchor positions</h2></div><span className="hint-count">{positions.length} spots</span></div>
          <p className="hint-description">Choose any register for the anchor, as long as the full path fits frets 0–12.</p>
          <Fretboard positions={positions} />
        </>
      );
    }
    const markers = anchorChordMapMarkers(context, currentChord, targetFunction);
    const anchorNoteReveals = level >= 3
      ? playableAnchorNoteReveals(context, currentChord, targetFunction)
      : [];
    return (
      <>
        <div className="panel-heading compact-heading"><div><p className="eyebrow">Hint · {title}</p><h2>ii chord-tone map</h2></div><span className="hint-count">{markers.length} markers</span></div>
        {level >= 3 && <p className="note-reveal"><strong>{anchorNoteReveals.length > 0 ? anchorNoteReveals.join(", ") : targetChordToneName(currentChord, targetFunction)}</strong> — {targetFunction === "third" ? "3rd" : "7th"} of {chordName(currentChord)}. Choose one listed octave that keeps the full path playable.</p>}
        <Fretboard markers={markers} ariaLabel="Guide Path anchor fretboard hint" />
      </>
    );
  }

  const target = context.targetFunction;
  const positions = targetFretboardPositions(currentChord, target);
  if (level === 1) {
    return (
      <>
        <div className="panel-heading compact-heading"><div><p className="eyebrow">Hint · Position</p><h2>Where it can live</h2></div><span className="hint-count">{positions.length} spots</span></div>
        <p className="hint-description">All positions for the target pitch class are shown. Any octave remains correct.</p>
        <Fretboard positions={positions} />
        <HintEscalationButton level={level} exercise="classic" onIncreaseHint={onIncreaseHint} />
      </>
    );
  }
  const markers = chordMapMarkers(currentChord, target);
  return (
    <>
      <div className="panel-heading compact-heading"><div><p className="eyebrow">Hint · {title}</p><h2>Chord-tone map</h2></div><span className="hint-count">{markers.length} markers</span></div>
      {level >= 3 && <p className="note-reveal"><strong>{targetChordToneName(currentChord, target)}</strong> — {target === "third" ? "3rd" : "7th"} of {chordName(currentChord)}. Any octave is correct.</p>}
      <Fretboard markers={markers} ariaLabel="Guitar chord-tone hint" />
      <HintEscalationButton level={level} exercise="classic" onIncreaseHint={onIncreaseHint} />
    </>
  );
}

function HintEscalationButton({
  level,
  exercise,
  onIncreaseHint,
}: {
  readonly level: number;
  readonly exercise: "classic";
  readonly onIncreaseHint: () => void;
}) {
  const next = nextHintLabel(level, exercise);
  if (!next) {
    return null;
  }
  return (
    <button type="button" className="text-button hint-next-action" onClick={onIncreaseHint}>
      Show {next} hint
    </button>
  );
}

function chordMapMarkers(chord: Chord, target: TargetFunction): FretboardMarker[] {
  return chordToneDetails(chord).flatMap((tone) => fretboardPositions(tone.pitchClass).map((position) => ({
    ...position,
    role: tone.function === target ? "target" as const : "context" as const,
    label: tone.degree,
    accessibleLabel: `${tone.noteName} ${tone.degree}, ${tone.function}, string ${position.string}, fret ${position.fret}`,
  })));
}

function anchorChordMapMarkers(
  context: PracticeContext,
  chord: Chord,
  target: TargetFunction,
): FretboardMarker[] {
  const guidePath = context.guidePath;
  return chordToneDetails(chord).flatMap((tone) => fretboardPositions(tone.pitchClass).map((position) => {
    const midi = midiAtPosition(position.string, position.fret);
    const playableTarget = tone.function === target && (
      !guidePath || guidePathAnchorPath(context.progression, guidePath, midi).accepted
    );
    return {
      ...position,
      role: playableTarget ? "target" as const : "context" as const,
      label: tone.degree,
      accessibleLabel: tone.function === target && !playableTarget
        ? `${tone.noteName} ${tone.degree}, not available as a full-path anchor, string ${position.string}, fret ${position.fret}`
        : `${tone.noteName} ${tone.degree}, ${tone.function}, string ${position.string}, fret ${position.fret}`,
    };
  }));
}

function playableAnchorNoteReveals(
  context: PracticeContext,
  chord: Chord,
  target: TargetFunction,
): string[] {
  const guidePath = context.guidePath;
  if (!guidePath) {
    return [];
  }
  const candidateMidis = [...new Set(
    fretboardPositions(targetPitchClass(chord, target)).map((position) =>
      midiAtPosition(position.string, position.fret),
    ),
  )].sort((left, right) => left - right);
  const noteName = targetChordToneName(chord, target);
  return candidateMidis
    .filter((midi) => guidePathAnchorPath(context.progression, guidePath, midi).accepted)
    .map((midi) => scientificPitchNotationForNote(noteName, midi));
}

function playableAnchorPositions(
  context: PracticeContext,
  chord: Chord,
  target: TargetFunction,
) {
  const guidePath = context.guidePath;
  const positions = targetFretboardPositions(chord, target);
  if (!guidePath) {
    return positions;
  }
  return positions.filter((position) =>
    guidePathAnchorPath(context.progression, guidePath, midiAtPosition(position.string, position.fret)).accepted,
  );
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
  const sourceMarkers = map.source.exactMidiPositions.map((position) => ({
    ...position,
    role: "source" as const,
    label: "S",
    midi: position.midi,
    accessibleLabel: `Source ${map.source.noteName}, ${map.source.degree}, MIDI ${position.midi}, string ${position.string}, fret ${position.fret}`,
  }));
  const targetMarkers = exactTargetMarkers(map);
  const contextMarkers = map.contextChordTones.flatMap((tone) => tone.positions.map((position) => ({
    ...position,
    role: "context" as const,
    label: tone.degree,
    accessibleLabel: `Context ${tone.noteName}, degree ${tone.degree}, string ${position.string}, fret ${position.fret}`,
  })));
  return [...sourceMarkers, ...targetMarkers, ...contextMarkers];
}

function movementForMap(map: ReturnType<typeof guidePathDegreeMap>): string {
  if (map.source.midi === null || map.exactTarget.midi === null) {
    return "Move to the next guide tone.";
  }
  const distance = map.exactTarget.midi - map.source.midi;
  if (distance === 0) {
    return "Same note — release and re-attack the source to create a new Stable Note.";
  }
  return `${distance > 0 ? "Up" : "Down"} ${Math.abs(distance)} semitone${Math.abs(distance) === 1 ? "" : "s"}.`;
}

function playTransitionFallback(outputPort: ToneChordOutputPort, source: Chord, destination: Chord): Promise<void> {
  return outputPort.playChord(source).then(() => outputPort.playChord(destination));
}

function presetLabel(preset: AssistancePreset): string {
  return preset === "ear" ? "Ear" : preset === "guided" ? "Guided" : "Beginner";
}

function parseMode(value: string | null): PracticeMode | null {
  if (value === "guidePath") {
    return "guide-path";
  }
  return value === "thirds" || value === "sevenths" || value === "guide-path" ? value : null;
}

function parseTarget(value: string | null): TargetFunction | null {
  return value === "third" || value === "seventh" ? value : null;
}

function parseGuidePathStart(value: string | null): TargetFunction | null {
  if (value === "7->3->7") {
    return "seventh";
  }
  if (value === "3->7->3") {
    return "third";
  }
  return parseTarget(value);
}

function parseAssistance(value: string | null): AssistancePreset | null {
  return value === "ear" || value === "guided" || value === "beginner" ? value : null;
}

function safeKey(value: KeyName, fallback: KeyName) {
  try {
    return keyFromName(value);
  } catch {
    return keyFromName(fallback);
  }
}
function freePracticeSkill(mode: PracticeMode, guidePathStart: TargetFunction): MilestoneId {
  if (mode === "thirds") return "thirds";
  if (mode === "sevenths") return "sevenths";
  return guidePathStart === "third" ? "guide-3-7-3" : "guide-7-3-7";
}


function audioCopy(
  status: AudioPortStatus,
  snapshot: AudioSnapshotShape,
  calibration: CalibrationMetadata | null,
) {
  if (status.status === "calibrating" || snapshot.matches("calibrating")) {
    return {
      label: "Calibrating",
      heading: "Stay quiet for a beat, then play one clean note.",
      description: "Iter measures the room-noise floor first, then checks note level and clipping before scoring.",
    };
  }
  if (snapshot.matches("tooQuiet") || calibration?.status === "too-quiet") {
    return {
      label: "Too quiet",
      heading: "The signal is too quiet.",
      description: "Move closer to the microphone or raise the input level, then retry calibration.",
    };
  }
  if (snapshot.matches("clipping") || calibration?.status === "clipping") {
    return {
      label: "Clipping",
      heading: "The signal is clipping.",
      description: "Lower the input level and calibrate again for a clean note.",
    };
  }
  if (snapshot.matches("tooNoisy") || calibration?.status === "too-noisy") {
    return {
      label: "Too noisy",
      heading: "The room is too noisy.",
      description: "Find a quieter space, mute nearby audio, and retry calibration.",
    };
  }
  if (status.status === "error" || snapshot.matches("failed")) {
    return {
      label: "Audio needs attention",
      heading: "We could not open a clean input.",
      description: "Allow microphone access and retry. Scoring stays closed until audio is healthy.",
    };
  }
  if (status.status === "interrupted" || snapshot.matches("interrupted")) {
    return {
      label: "Audio interrupted",
      heading: "Audio was interrupted.",
      description: "Return to Iter and resume audio before playing another answer.",
    };
  }
  if (status.status === "ready" && snapshot.matches("ready")) {
    return { label: "Listening", heading: "Audio is ready.", description: "Play one clean note at a time." };
  }
  return {
    label: "Microphone off",
    heading: "Connect your guitar microphone.",
    description: "Microphone access starts only when you choose Enable microphone.",
  };
}
