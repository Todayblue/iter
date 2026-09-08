import { useState } from "react";
import { Link, useNavigate } from "react-router";
import type { Route } from "./+types/home";
import { KEY_OPTIONS, type KeyName, type TargetFunction } from "../music";
import { loadPreferences, savePreferences } from "../persistence";

export function meta({}: Route.MetaArgs) {
  return [
    { title: "Iter · Hear the movement" },
    { name: "description", content: "A focused ear-to-fretboard trainer for guitarists." },
  ];
}

export default function Home() {
  const navigate = useNavigate();
  const saved = loadPreferences();
  const [key, setKey] = useState<KeyName>(saved.key);
  const [targetFunction, setTargetFunction] = useState<TargetFunction>(saved.targetFunction);

  function updateKey(nextKey: KeyName): void {
    setKey(nextKey);
    savePreferences({ ...loadPreferences(), key: nextKey });
  }

  function updateTarget(nextTarget: TargetFunction): void {
    setTargetFunction(nextTarget);
    savePreferences({ ...loadPreferences(), targetFunction: nextTarget });
  }

  function startPractice(): void {
    savePreferences({
      ...loadPreferences(),
      key,
      targetFunction,
    });
    navigate(`/practice?key=${encodeURIComponent(key)}&target=${targetFunction}`);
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
              <p className="eyebrow">Start a session</p>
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
            <legend className="field-label">Practice function</legend>
            <div className="segmented-control">
              {(["third", "seventh"] as const).map((value) => (
                <label key={value} className={`segment ${targetFunction === value ? "selected" : ""}`}>
                  <input
                    type="radio"
                    name="target-function"
                    value={value}
                    checked={targetFunction === value}
                    onChange={() => updateTarget(value)}
                  />
                  <span>{value === "third" ? "Thirds" : "Sevenths"}</span>
                  <small>{value === "third" ? "Color" : "Direction"}</small>
                </label>
              ))}
            </div>
          </fieldset>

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
