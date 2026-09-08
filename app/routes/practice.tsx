import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useMachine } from "@xstate/react";
import type { Route } from "./+types/practice";
import {
  BrowserAudioInputPort,
  ToneChordOutputPort,
  audioMachine,
  type AudioPortStatus,
  type CalibrationMetadata,
} from "../audio";
import { Fretboard } from "../fretboard";
import {
  chordName,
  keyFromName,
  majorIiVOne,
  targetFretboardPositions,
  type KeyName,
  type TargetFunction,
} from "../music";
import { loadPreferences, savePreferences } from "../persistence";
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
  const key = safeKey(keyName, preferences.key);
  const progression = useMemo(() => majorIiVOne(key).chords, [key.pitchClass]);
  const practiceMachine = useMemo(
    () => createPracticeMachine({ key, targetFunction, hintVisible: preferences.showHint }),
    [key.pitchClass, targetFunction, preferences.showHint],
  );
  const [practiceSnapshot, sendPractice] = useMachine(practiceMachine);
  const [audioSnapshot, sendAudio] = useMachine(audioMachine);
  const [audioStatus, setAudioStatus] = useState<AudioPortStatus>({ status: "idle", deviceId: null });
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

  const currentChord = practiceSnapshot.context.progression[practiceSnapshot.context.chordIndex];
  const nextChord = practiceSnapshot.context.progression[(practiceSnapshot.context.chordIndex + 1) % progression.length];
  const isAudioReady = audioStatus.status === "ready" && audioSnapshot.matches("ready");
  const isPaused = practiceSnapshot.matches("paused");
  const isOutputPaused = practiceSnapshot.matches("hearingChord") || practiceSnapshot.matches("settling");
  const positions = practiceSnapshot.context.hintVisible
    ? targetFretboardPositions(currentChord, targetFunction)
    : [];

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
    if (!isAudioReady || !practiceSnapshot.matches("listening")) {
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

  function toggleHint(): void {
    sendPractice({ type: "TOGGLE_HINT" });
    savePreferences({ ...loadPreferences(), showHint: !practiceSnapshot.context.hintVisible });
  }

  const statusCopy = audioCopy(
    audioStatus,
    audioSnapshot as unknown as AudioSnapshotShape,
    calibration,
  );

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
          <h1 id="practice-heading-title">Stay with the change.</h1>
        </div>
        <button type="button" className="text-button stop-button" onClick={() => void stopPractice()}>
          Stop session
        </button>
      </section>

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
            <p>{practiceSnapshot.context.pausedReason ?? "Resume audio before playing again."}</p>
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
          <div className="context-line" aria-label="Harmonic transition">
            <span className="chord-chip muted-chip">{chordName(practiceSnapshot.context.progression[(practiceSnapshot.context.chordIndex + 2) % 3])}</span>
            <span className="context-arrow" aria-hidden="true">→</span>
            <span className="chord-chip">{chordName(currentChord)}</span>
            <span className="context-arrow" aria-hidden="true">→</span>
            <span className="chord-chip muted-chip">{chordName(nextChord)}</span>
          </div>
          <div className="prompt-card">
            <p className="eyebrow">Target function</p>
            <h2>Find: {targetFunction === "third" ? "Third" : "Seventh"}</h2>
            <p className="prompt-support">Listen for the color, imagine it, then play one clean note.</p>
            <div className="exercise-actions">
              <button type="button" className="secondary-button" onClick={hearChord} disabled={!isAudioReady || !practiceSnapshot.matches("listening")}>
                <span aria-hidden="true">◖</span>
                {isOutputPaused ? "Listening after chord…" : "Hear chord"}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={recalibrateAudio}
                disabled={!isAudioReady || !practiceSnapshot.matches("listening") || isStarting}
              >Recalibrate</button>
              <button type="button" className={`secondary-button ${practiceSnapshot.context.hintVisible ? "active-button" : ""}`} onClick={toggleHint}>
                {practiceSnapshot.context.hintVisible ? "Hide hint" : "Show hint"}
              </button>
            </div>
            <p className="hear-first"><span aria-hidden="true">✦</span> Hear first: imagine or quietly sing the target. Singing is not scored.</p>
          </div>

          <div className="feedback-area" aria-live="polite" aria-atomic="true">
            {practiceSnapshot.context.feedback.kind === "wrong" && (
              <div className="feedback wrong-feedback">
                <span className="feedback-symbol" aria-hidden="true">↺</span>
                <span>That stable note is the <strong>{practiceSnapshot.context.feedback.label}</strong> of the chord. Try again.</span>
              </div>
            )}
            {practiceSnapshot.context.feedback.kind === "hit" && (
              <div className="feedback hit-feedback">
                <span className="feedback-symbol" aria-hidden="true">✓</span>
                <span>Found it. Moving to the next change.</span>
              </div>
            )}
            {(!practiceSnapshot.context.feedback.kind || practiceSnapshot.context.feedback.kind === "none") && (
              <div className="feedback idle-feedback">Play a clean note when you are ready.</div>
            )}
          </div>
        </div>

        <aside className={`fretboard-panel panel ${practiceSnapshot.context.hintVisible ? "is-visible" : ""}`} aria-label="Fretboard hint">
          {practiceSnapshot.context.hintVisible ? (
            <>
              <div className="panel-heading compact-heading">
                <div>
                  <p className="eyebrow">Visual hint</p>
                  <h2>Where it can live</h2>
                </div>
                <span className="hint-count">{positions.length} spots</span>
              </div>
              <p className="hint-description">Positions show the target function without naming the note.</p>
              <Fretboard positions={positions} />
            </>
          ) : (
            <div className="hidden-hint">
              <span className="hidden-hint-mark" aria-hidden="true">⌁</span>
              <p className="eyebrow">Fretboard hidden</p>
              <h2>Trust the sound first.</h2>
              <p>Show a hint when you want a visual path across frets 0–12.</p>
              <button type="button" className="text-button" onClick={toggleHint}>Reveal positions</button>
            </div>
          )}
        </aside>
      </section>
    </main>
  );
}

function parseTarget(value: string | null): TargetFunction | null {
  return value === "third" || value === "seventh" ? value : null;
}

function safeKey(value: KeyName, fallback: KeyName) {
  try {
    return keyFromName(value);
  } catch {
    return keyFromName(fallback);
  }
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
