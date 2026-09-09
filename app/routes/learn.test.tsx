import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioPortStatus, CalibrationMetadata, StableNote } from "../audio";
import { createDefaultLearningState } from "../learning";
import { LEARNING_STORAGE_KEY } from "../persistence";

type StatusListener = (status: AudioPortStatus) => void;
type StableListener = (note: StableNote) => void;
type CalibrationListener = (metadata: CalibrationMetadata) => void;

interface FakeInputPort {
  completeCalibration(): void;
  emitStableNote(note: StableNote): void;
  emitStatus(status: AudioPortStatus): void;
}

const learningAudio = vi.hoisted(() => ({ inputs: [] as FakeInputPort[] }));

vi.mock("../audio", async () => {
  const actual = await vi.importActual<typeof import("../audio")>("../audio");
  class FakeAudioInputPort implements FakeInputPort {
    private status: AudioPortStatus = { status: "idle", deviceId: null };
    private readonly statusListeners = new Set<StatusListener>();
    private readonly stableListeners = new Set<StableListener>();
    private readonly calibrationListeners = new Set<CalibrationListener>();
    constructor() { learningAudio.inputs.push(this); }
    start() { this.emitStatus({ status: "calibrating", deviceId: "fake-mic" }); return Promise.resolve(); }
    stop() { this.emitStatus({ status: "idle", deviceId: null }); return Promise.resolve(); }
    resume() { this.emitStatus({ status: "ready", deviceId: "fake-mic" }); return Promise.resolve(); }
    subscribeStatus(listener: StatusListener) { this.statusListeners.add(listener); listener(this.status); return () => this.statusListeners.delete(listener); }
    subscribeStableNotes(listener: StableListener) { this.stableListeners.add(listener); return () => this.stableListeners.delete(listener); }
    subscribeCalibration(listener: CalibrationListener) { this.calibrationListeners.add(listener); return () => this.calibrationListeners.delete(listener); }
    getStatus() { return this.status; }
    completeCalibration() {
      const metadata: CalibrationMetadata = { status: "ready", calibratedAt: 1, deviceId: "fake-mic", sampleRate: 44100, rmsDb: -24, noiseDb: -60, peak: 0.5 };
      for (const listener of this.calibrationListeners) listener(metadata);
      this.emitStatus({ status: "ready", deviceId: "fake-mic" });
    }
    emitStableNote(note: StableNote) { for (const listener of this.stableListeners) listener(note); }
    emitStatus(status: AudioPortStatus) { this.status = status; for (const listener of this.statusListeners) listener(status); }
  }
  class FakeToneChordOutputPort {
    playChord() { return Promise.resolve(); }
    playTransition() { return Promise.resolve(); }
    dispose() {}
  }
  return { ...actual, BrowserAudioInputPort: FakeAudioInputPort, ToneChordOutputPort: FakeToneChordOutputPort };
});

import Home from "./home";
import Learn from "./learn";

function stableMidi(midi: number, id: number): StableNote {
  return {
    id,
    pitchClass: ((midi % 12) + 12) % 12 as StableNote["pitchClass"],
    frequency: 440 * 2 ** ((midi - 69) / 12),
    confidence: 0.95,
    timestamp: id * 40,
  };
}

async function enableLearningAudio(): Promise<FakeInputPort> {
  fireEvent.click(screen.getByRole("button", { name: /Enable microphone/i }));
  const input = learningAudio.inputs.at(-1)!;
  act(() => input.completeCalibration());
  await waitFor(() => expect(screen.getByText("Listening")).toBeInTheDocument());
  return input;
}

describe("V1.2 guided route", () => {
  beforeEach(() => {
    window.localStorage.clear();
    learningAudio.inputs.length = 0;
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it("makes Beginner Practice Path primary on Home while preserving Free Practice", () => {
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /Start guided practice/i })).toHaveAttribute("href", "/learn");
    expect(screen.getByText("Free Practice")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Find my starting point/i })).toHaveAttribute("href", "/learn?placement=1");
  });

  it("resumes a targeted Skill Check from Home without losing placement context", () => {
    const state = createDefaultLearningState();
    const now = Date.now();
    window.localStorage.setItem(LEARNING_STORAGE_KEY, JSON.stringify({
      ...state,
      activeSession: {
        planId: "skill-check-1-thirds",
        kind: "placement",
        sessionNumber: 1,
        milestoneId: "thirds",
        startedAt: now,
        updatedAt: now,
        blockIndex: 0,
        blockKind: "placement-check",
        targetIndex: 0,
        completedInBlock: 0,
        presentedInBlock: 0,
        needsReviewMilestones: [],
      },
    }));
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /Continue session/i }))
      .toHaveAttribute("href", "/learn?placement=1&skill=thirds");
  });

  it("switches Home to Review Foundations after the finite curriculum is complete", () => {
    const state = createDefaultLearningState();
    window.localStorage.setItem(LEARNING_STORAGE_KEY, JSON.stringify({ ...state, foundationsCompleted: true, activeMilestone: null }));
    render(<MemoryRouter><Home /></MemoryRouter>);
    expect(screen.getByRole("link", { name: /Review foundations/i })).toHaveAttribute("href", "/learn");
  });

  it("renders the deterministic Learn → Practice flow and keeps curriculum assistance fixed", async () => {
    render(<MemoryRouter initialEntries={["/learn"]}><Learn /></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Find 3rds" })).toBeInTheDocument();
    expect(screen.getByText("Learn", { selector: ".learning-progress-line strong" })).toBeInTheDocument();
    expect(screen.getByText(/Beginner$/)).toBeInTheDocument();
    expect(screen.getByText("Degree Map")).toBeInTheDocument();

    const input = await enableLearningAudio();
    act(() => input.emitStableNote(stableMidi(59, 1)));
    await act(async () => { vi.advanceTimersByTime(400); });
    await waitFor(() => expect(screen.getByText(/Target 2 of 2/)).toBeInTheDocument());
    act(() => input.emitStableNote(stableMidi(64, 2)));
    await act(async () => { vi.advanceTimersByTime(400); });
    await waitFor(() => expect(screen.getByText("Practice", { selector: ".learning-progress-line strong" })).toBeInTheDocument());
    expect(screen.getByText(/Guided$/)).toBeInTheDocument();
  });

  it("fails closed on interruption and restarts an atomic Check from target one", async () => {
    const state = createDefaultLearningState();
    const sessionNumber = 1;
    window.localStorage.setItem(LEARNING_STORAGE_KEY, JSON.stringify({
      ...state,
      activeSession: {
        planId: "guided-1-thirds",
        kind: "guided",
        sessionNumber,
        milestoneId: "thirds",
        startedAt: Date.now(),
        updatedAt: Date.now(),
        blockIndex: 2,
        blockKind: "check",
        targetIndex: 3,
        completedInBlock: 3,
        presentedInBlock: 3,
        needsReviewMilestones: [],
      },
    }));
    render(<MemoryRouter initialEntries={["/learn"]}><Learn /></MemoryRouter>);
    expect(screen.getByText("Check", { selector: ".learning-progress-line strong" })).toBeInTheDocument();
    expect(screen.getByText(/Target 1 of 5/)).toBeInTheDocument();
    const input = await enableLearningAudio();
    act(() => input.emitStatus({ status: "interrupted", deviceId: "fake-mic", error: { code: "device-lost", message: "Page hidden." } }));
    await waitFor(() => expect(screen.getByText(/Audio interrupted/)).toBeInTheDocument());
    expect(screen.getByText(/Target 1 of 5/)).toBeInTheDocument();
  });
});
