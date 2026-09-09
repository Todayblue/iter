import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { milestoneDefinition } from "../learning";
import type { Route } from "./+types/home";
import {
  GUIDE_PATH_3_7_3,
  GUIDE_PATH_7_3_7,
  KEY_OPTIONS,
  type KeyName,
  type TargetFunction,
} from "../music";
import {
  ASSISTANCE_PRESET_OPTIONS,
  type AssistancePreset,
  type PracticeMode,
} from "../practice";
import { loadLearningState, savePreferences, loadPreferences } from "../persistence";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Iter · Hear the movement" },
    { name: "description", content: "A focused ear-to-fretboard trainer for guitarists." },
  ];
}

export default function Home() {
  const navigate = useNavigate();
  const learning = loadLearningState();
  const learningState = learning.state;
  const learningTitle = learningState.foundationsCompleted
    ? "Review Foundations"
    : learningState.activeSession
      ? "Continue your practice"
      : "Continue Practice";
  const activeLearningTitle = learningState.activeMilestone ? milestoneDefinition(learningState.activeMilestone).title : "Guide Tone Foundations";
  const learningHref = learningState.activeSession?.kind === "placement"
    ? learningState.activeSession.milestoneId
      ? `/learn?placement=1&skill=${learningState.activeSession.milestoneId}`
      : "/learn?placement=1"
    : "/learn";
  const saved = loadPreferences();
  const [key, setKey] = useState<KeyName>(saved.key);
  const [targetFunction, setTargetFunction] = useState<TargetFunction>(saved.targetFunction);
  const [practiceMode, setPracticeMode] = useState<PracticeMode>(saved.practiceMode);
  const [guidePathStart, setGuidePathStart] = useState<TargetFunction>(saved.guidePathStart);
  const [assistancePreset, setAssistancePreset] = useState<AssistancePreset>(saved.assistancePreset);

  function updateKey(nextKey: KeyName): void {
    setKey(nextKey);
    savePreferences({ ...loadPreferences(), key: nextKey });
  }

  function updateMode(nextMode: PracticeMode): void {
    setPracticeMode(nextMode);
    const nextTarget = nextMode === "sevenths" ? "seventh" : nextMode === "thirds" ? "third" : targetFunction;
    setTargetFunction(nextTarget);
    savePreferences({ ...loadPreferences(), practiceMode: nextMode, targetFunction: nextTarget });
  }

  function updateGuidePathStart(nextStart: TargetFunction): void {
    setGuidePathStart(nextStart);
    savePreferences({ ...loadPreferences(), guidePathStart: nextStart });
  }

  function updateAssistance(nextPreset: AssistancePreset): void {
    setAssistancePreset(nextPreset);
    savePreferences({ ...loadPreferences(), assistancePreset: nextPreset });
  }

  function startPractice(): void {
    const selectedTarget = practiceMode === "sevenths"
      ? "seventh"
      : practiceMode === "thirds"
        ? "third"
        : targetFunction;
    savePreferences({
      ...loadPreferences(),
      key,
      targetFunction: selectedTarget,
      practiceMode,
      guidePathStart,
      assistancePreset,
    });
    const params = new URLSearchParams({
      key,
      mode: practiceMode,
      target: selectedTarget,
      path: guidePathStart,
      assistance: assistancePreset,
    });
    navigate(`/practice?${params.toString()}`);
  }

  return (
    <main className="app-shell start-shell">
      <header className="topbar">
        <Link to="/" className="wordmark" aria-label="Iter home">
          <span className="wordmark-mark" aria-hidden="true">↗</span>
          Iter
        </Link>
        <Link to="/settings" className="icon-link" aria-label="Open settings">
          Settings
        </Link>
      </header>

      <section className="hero-grid" aria-labelledby="start-heading">
        <div className="hero-copy">
          <p className="eyebrow">Ear → hand practice</p>
          <h1 id="start-heading">Find the note inside the movement.</h1>
          <p className="lede">
            Hear a major ii–V–I, imagine the guide tone, then find it on your guitar. Iter listens for a
            stable note and keeps the harmonic thread moving.
          </p>
          <div className="privacy-note" role="note">
            <span className="status-dot ready-dot" aria-hidden="true" />
            <span><strong>Microphone off</strong> · access and calibration begin after Start Practice. Audio stays on this device.</span>
          </div>
          <section className="panel learning-home-card" aria-labelledby="learning-home-title">
            <p className="eyebrow">Beginner Practice Path</p>
            <h2 id="learning-home-title">{learningTitle}</h2>
            <p className="learning-home-focus">{learningState.foundationsCompleted ? "3rds · 7ths · both Guide Paths · C / G / F" : activeLearningTitle}</p>
            <p className="microcopy">A deterministic guided session with one clear next step · about 8 minutes.</p>
            <div className="learning-home-actions">
              <Link to={learningHref} className="primary-button">
                {learningState.foundationsCompleted ? "Review foundations" : learningState.activeSession ? "Continue session" : "Start guided practice"}
                <span aria-hidden="true">↗</span>
              </Link>
              {!learningState.foundationsCompleted && (
                <Link to="/learn?placement=1" className="text-button">Find my starting point · ~2 min</Link>
              )}
            </div>
            {learning.issue && (
              <p className="microcopy" role="status">
                {learning.issue === "unavailable" ? "Learning progress cannot be saved in this browser right now." : "Saved learning progress could not be restored; practice settings are unaffected."}
              </p>
            )}
          </section>
        </div>

        <form
          className="start-card panel"
          onSubmit={(event) => {
            event.preventDefault();
            startPractice();
          }}
        >
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Free Practice</p>
              <h2>Choose your thread</h2>
            </div>
            <span className="session-number" aria-hidden="true">01</span>
          </div>

          <label className="field-label" htmlFor="key-select">Key</label>
          <select
            id="key-select"
            className="select-control"
            value={key}
            onChange={(event) => updateKey(event.target.value as KeyName)}
          >
            {KEY_OPTIONS.map((option) => (
              <option key={option.name} value={option.name}>
                {option.name}
              </option>
            ))}
          </select>

          <fieldset className="function-fieldset">
            <legend className="field-label">Practice mode</legend>
            <div className="segmented-control practice-mode-control">
              <label className={`segment ${practiceMode === "thirds" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="practice-mode"
                  value="thirds"
                  checked={practiceMode === "thirds"}
                  onChange={() => updateMode("thirds")}
                />
                <span>Thirds</span>
                <small>Color</small>
              </label>
              <label className={`segment ${practiceMode === "sevenths" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="practice-mode"
                  value="sevenths"
                  checked={practiceMode === "sevenths"}
                  onChange={() => updateMode("sevenths")}
                />
                <span>Sevenths</span>
                <small>Direction</small>
              </label>
              <label className={`segment ${practiceMode === "guide-path" ? "selected" : ""}`}>
                <input
                  type="radio"
                  name="practice-mode"
                  value="guide-path"
                  checked={practiceMode === "guide-path"}
                  onChange={() => updateMode("guide-path")}
                />
                <span>Guide Path</span>
                <small>Voice-leading</small>
              </label>
            </div>
          </fieldset>

          {practiceMode === "guide-path" && (
            <div className="guide-setup-fields">
              <fieldset className="function-fieldset">
                <legend className="field-label">Fixed path</legend>
                <div className="choice-list">
                  <label className={`choice-row ${guidePathStart === "seventh" ? "selected" : ""}`}>
                    <input
                      type="radio"
                      name="guide-path-start"
                      value="seventh"
                      checked={guidePathStart === "seventh"}
                      onChange={() => updateGuidePathStart("seventh")}
                    />
                    <span>
                      <strong>Start on 7th</strong>
                      <small>{GUIDE_PATH_7_3_7.label}</small>
                    </span>
                  </label>
                  <label className={`choice-row ${guidePathStart === "third" ? "selected" : ""}`}>
                    <input
                      type="radio"
                      name="guide-path-start"
                      value="third"
                      checked={guidePathStart === "third"}
                      onChange={() => updateGuidePathStart("third")}
                    />
                    <span>
                      <strong>Start on 3rd</strong>
                      <small>{GUIDE_PATH_3_7_3.label}</small>
                    </span>
                  </label>
                </div>
              </fieldset>

              <label className="field-label" htmlFor="assistance-select">Assistance</label>
              <select
                id="assistance-select"
                className="select-control"
                value={assistancePreset}
                onChange={(event) => updateAssistance(event.target.value as AssistancePreset)}
              >
                {ASSISTANCE_PRESET_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              <p className="microcopy">Guided starts with the movement relationship. Stronger hints stay manual.</p>
            </div>
          )}
          <button type="submit" className="primary-button start-button">
            Start practice
            <span aria-hidden="true">↗</span>
          </button>
          <p className="microcopy">The next step asks for microphone access and calibrates the input when needed.</p>
        </form>
      </section>

      <section className="start-footer" aria-label="What Iter keeps in this browser">
        <span>Major ii–V–I</span>
        <span>12 keys</span>
        <span>Stable Note scoring</span>
        <span>Frets 0–12</span>
      </section>
    </main>
  );
}
