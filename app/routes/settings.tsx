import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { Route } from "./+types/settings";
import { listAudioInputDevices, type AudioDevice } from "../audio";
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
} from "../practice";
import { loadPreferences, resetLearningState, savePreferences, type IterPreferences } from "../persistence";

export function meta({}: Route.MetaArgs) {
  return [{ title: "Settings · Iter" }];
}

export default function Settings() {
  const [preferences, setPreferences] = useState<IterPreferences>(() => loadPreferences());
  const [devices, setDevices] = useState<readonly AudioDevice[]>([]);
  const [learningMessage, setLearningMessage] = useState("Learning progress is stored separately from practice and audio settings.");
  const [deviceMessage, setDeviceMessage] = useState("Device names appear after microphone permission is granted.");

  useEffect(() => {
    void refreshDevices();
  }, []);

  async function refreshDevices(): Promise<void> {
    try {
      const nextDevices = await listAudioInputDevices();
      setDevices(nextDevices);
      setDeviceMessage(
        nextDevices.length > 0
          ? "Choose the input you use for practice."
          : "No named microphone is available yet. Connect one or grant access from a practice session.",
      );
    } catch {
      setDeviceMessage("Input devices could not be listed in this browser.");
    }
  }

  function update(next: Partial<IterPreferences>): void {
    const updated = { ...preferences, ...next };
    setPreferences(updated);
    savePreferences(updated);
  }
  function resetLearning(): void {
    const reset = resetLearningState();
    setLearningMessage(reset ? "Beginner Path progress reset. Practice settings and calibration were preserved." : "Learning progress could not be reset in this browser.");
  }


  return (
    <main className="app-shell settings-shell">
      <header className="topbar">
        <Link to="/" className="wordmark" aria-label="Iter home">
          <span className="wordmark-mark" aria-hidden="true">↗</span>
          Iter
        </Link>
        <Link to="/" className="icon-link">Back to start</Link>
      </header>

      <section className="settings-intro" aria-labelledby="settings-title">
        <p className="eyebrow">Settings</p>
        <h1 id="settings-title">Make the signal feel like yours.</h1>
        <p>Preferences and calibration metadata stay in this browser. Iter never stores microphone audio.</p>
      </section>

      <div className="settings-grid">
        <section className="panel settings-card" aria-labelledby="practice-defaults-title">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Practice defaults</p>
              <h2 id="practice-defaults-title">Start here next time</h2>
            </div>
          </div>
          <label className="field-label" htmlFor="settings-key">Default key</label>
          <select
            id="settings-key"
            className="select-control"
            value={preferences.key}
            onChange={(event) => update({ key: event.target.value as KeyName })}
          >
            {KEY_OPTIONS.map((option) => <option key={option.name}>{option.name}</option>)}
          </select>
          <fieldset className="function-fieldset">
            <legend className="field-label">Default practice mode</legend>
            <div className="segmented-control practice-mode-control">
              {([
                ["thirds", "Thirds"],
                ["sevenths", "Sevenths"],
                ["guide-path", "Guide Path"],
              ] as const).map(([value, label]) => (
                <label key={value} className={`segment ${preferences.practiceMode === value ? "selected" : ""}`}>
                  <input
                    type="radio"
                    name="settings-practice-mode"
                    value={value}
                    checked={preferences.practiceMode === value}
                    onChange={() => update({
                      practiceMode: value,
                      ...(value === "thirds" ? { targetFunction: "third" as const } : {}),
                      ...(value === "sevenths" ? { targetFunction: "seventh" as const } : {}),
                    })}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="function-fieldset">
            <legend className="field-label">Classic target</legend>
            <div className="segmented-control">
              {(["third", "seventh"] as const).map((value: TargetFunction) => (
                <label key={value} className={`segment ${preferences.targetFunction === value ? "selected" : ""}`}>
                  <input
                    type="radio"
                    name="settings-target"
                    value={value}
                    checked={preferences.targetFunction === value}
                    onChange={() => update({
                      targetFunction: value,
                      ...(preferences.practiceMode === "guide-path"
                        ? {}
                        : { practiceMode: value === "third" ? "thirds" as const : "sevenths" as const }),
                    })}
                  />
                  <span>{value === "third" ? "Thirds" : "Sevenths"}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {preferences.practiceMode === "guide-path" && (
            <>
              <fieldset className="function-fieldset">
                <legend className="field-label">Guide Path start</legend>
                <div className="choice-list">
                  <label className={`choice-row ${preferences.guidePathStart === "seventh" ? "selected" : ""}`}>
                    <input
                      type="radio"
                      name="settings-guide-path-start"
                      checked={preferences.guidePathStart === "seventh"}
                      onChange={() => update({ guidePathStart: "seventh" })}
                    />
                    <span><strong>Start on 7th</strong><small>{GUIDE_PATH_7_3_7.label}</small></span>
                  </label>
                  <label className={`choice-row ${preferences.guidePathStart === "third" ? "selected" : ""}`}>
                    <input
                      type="radio"
                      name="settings-guide-path-start"
                      checked={preferences.guidePathStart === "third"}
                      onChange={() => update({ guidePathStart: "third" })}
                    />
                    <span><strong>Start on 3rd</strong><small>{GUIDE_PATH_3_7_3.label}</small></span>
                  </label>
                </div>
              </fieldset>
              <label className="field-label" htmlFor="settings-assistance">Assistance preset</label>
              <select
                id="settings-assistance"
                className="select-control"
                value={preferences.assistancePreset}
                onChange={(event) => update({ assistancePreset: event.target.value as AssistancePreset })}
              >
                {ASSISTANCE_PRESET_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </>
          )}
          <label className="check-row">
            <input
              type="checkbox"
              checked={preferences.showHint}
              onChange={(event) => update({ showHint: event.target.checked })}
            />
            <span>Open classic practice with position hints visible</span>
          </label>
        </section>

        <section className="panel settings-card" aria-labelledby="audio-settings-title">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Audio input</p>
              <h2 id="audio-settings-title">Choose a microphone</h2>
            </div>
            <span className="settings-icon" aria-hidden="true">⌁</span>
          </div>
          <p className="settings-help">External interfaces are supported best effort. Built-in iPhone and iPad microphones are first-class V1 inputs.</p>
          <label className="field-label" htmlFor="input-device">Preferred input</label>
          <select
            id="input-device"
            className="select-control"
            value={preferences.preferredInputId ?? "default"}
            onChange={(event) => update({ preferredInputId: event.target.value === "default" ? null : event.target.value })}
          >
            <option value="default">Default microphone</option>
            {devices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
          </select>
          <p className="microcopy">{deviceMessage}</p>
          <button type="button" className="secondary-button" onClick={() => void refreshDevices()}>Refresh devices</button>
        </section>

        <section className="panel settings-card calibration-card" aria-labelledby="calibration-title">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">Calibration</p>
              <h2 id="calibration-title">Signal health</h2>
            </div>
            <span className="calibration-state">{calibrationSummary(preferences)}</span>
          </div>
          <p className="settings-help">Iter reuses a Ready calibration for the same input and sample rate. Recalibrate when the input changes or detection becomes unreliable.</p>
          <div className="calibration-list">
            {Object.entries(preferences.calibrationByDevice).length === 0 ? (
              <p className="microcopy">No calibration metadata saved yet.</p>
            ) : (
              Object.entries(preferences.calibrationByDevice).map(([deviceId, metadata]) => (
                <div className="calibration-row" key={deviceId}>
                  <span>{deviceId === "default" || deviceId === "" ? "Default microphone" : deviceId.slice(0, 18)}</span>
                  <span>{calibrationLabel(metadata.status)}</span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="panel settings-card" aria-labelledby="learning-settings-title">
          <div className="panel-heading">
            <div><p className="eyebrow">Beginner Path</p><h2 id="learning-settings-title">Learning progress</h2></div>
          </div>
          <p className="settings-help">Resetting the path clears curriculum progress only. Free Practice choices, microphone input, and calibration stay unchanged.</p>
          <button type="button" className="secondary-button" onClick={resetLearning}>Reset Beginner Path Progress</button>
          <p className="microcopy" role="status">{learningMessage}</p>
        </section>

        <section className="panel privacy-card" aria-labelledby="privacy-title">
          <p className="eyebrow">Privacy promise</p>
          <h2 id="privacy-title">Your guitar never leaves this tab.</h2>
          <ul className="privacy-list">
            <li><span aria-hidden="true">✓</span> Live audio is analyzed locally.</li>
            <li><span aria-hidden="true">✓</span> No upload, recording, or raw-audio storage path exists.</li>
            <li><span aria-hidden="true">✓</span> Local storage contains choices, calibration metadata, and minimal learning aggregates — never raw attempts.</li>
          </ul>
        </section>
      </div>
    </main>
  );
}

function calibrationSummary(preferences: IterPreferences): string {
  const statuses = Object.values(preferences.calibrationByDevice);
  return statuses.some((metadata) => metadata.status === "ready") ? "Ready" : "Not calibrated";
}

function calibrationLabel(status: string): string {
  return status === "too-quiet" ? "Too quiet" : status === "too-noisy" ? "Too noisy" : status === "clipping" ? "Clipping" : "Ready";
}
