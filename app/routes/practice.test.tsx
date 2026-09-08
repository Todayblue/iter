import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioPortStatus, CalibrationMetadata, StableNote } from "../audio";

type StatusListener = (status: AudioPortStatus) => void;
type StableNoteListener = (note: StableNote) => void;
type CalibrationListener = (metadata: CalibrationMetadata) => void;

interface FakeInputPort {
  readonly completeCalibration: () => void;
  readonly emitStableNote: (note: StableNote) => void;
  readonly emitStatus: (status: AudioPortStatus) => void;
  readonly resume: () => Promise<void>;
}

interface FakeOutputPort {
  readonly resolveChordPlayback: () => void;
  readonly resolveTransitionPlayback: () => void;
  readonly transitionCalls: () => number;
}

const audioHarness = vi.hoisted(() => ({
  inputPorts: [] as FakeInputPort[],
  outputPorts: [] as FakeOutputPort[],
}));

vi.mock("../audio", async () => {
  const actual = await vi.importActual<typeof import("../audio")>("../audio");

  class FakeAudioInputPort implements FakeInputPort {
    private status: AudioPortStatus = { status: "idle", deviceId: null };
    private readonly statusListeners = new Set<StatusListener>();
    private readonly stableNoteListeners = new Set<StableNoteListener>();
    private readonly calibrationListeners = new Set<CalibrationListener>();

    public constructor() {
      audioHarness.inputPorts.push(this);
    }

    public start(): Promise<void> {
      this.emitStatus({ status: "calibrating", deviceId: "fake-mic" });
      return Promise.resolve();
    }

    public stop(): Promise<void> {
      this.emitStatus({ status: "idle", deviceId: null });
      return Promise.resolve();
    }

    public resume(): Promise<void> {
      this.emitStatus({ status: "ready", deviceId: "fake-mic" });
      return Promise.resolve();
    }

    public selectDevice(deviceId: string): Promise<void> {
      this.emitStatus({ status: "calibrating", deviceId });
      return Promise.resolve();
    }

    public subscribeStatus(listener: StatusListener): () => void {
      this.statusListeners.add(listener);
      listener(this.status);
      return () => this.statusListeners.delete(listener);
    }

    public subscribeStableNotes(listener: StableNoteListener): () => void {
      this.stableNoteListeners.add(listener);
      return () => this.stableNoteListeners.delete(listener);
    }

    public subscribeCalibration(listener: CalibrationListener): () => void {
      this.calibrationListeners.add(listener);
      return () => this.calibrationListeners.delete(listener);
    }

    public getStatus(): AudioPortStatus {
      return this.status;
    }

    public completeCalibration(): void {
      const metadata: CalibrationMetadata = {
        status: "ready",
        calibratedAt: 1,
        deviceId: "fake-mic",
        sampleRate: 44100,
        rmsDb: -25,
        noiseDb: -60,
        peak: 0.5,
      };
      for (const listener of this.calibrationListeners) {
        listener(metadata);
      }
      this.emitStatus({ status: "ready", deviceId: "fake-mic" });
    }

    public emitStableNote(note: StableNote): void {
      for (const listener of this.stableNoteListeners) {
        listener(note);
      }
    }

    public emitStatus(status: AudioPortStatus): void {
      this.status = status;
      for (const listener of this.statusListeners) {
        listener(status);
      }
    }
  }

  class FakeToneChordOutputPort implements FakeOutputPort {
    private chordResolver: (() => void) | null = null;
    private transitionResolver: (() => void) | null = null;
    private transitionCallCount = 0;

    public constructor() {
      audioHarness.outputPorts.push(this);
    }

    public playChord(): Promise<void> {
      return new Promise((resolve) => {
        this.chordResolver = resolve;
      });
    }

    public playTransition(): Promise<void> {
      this.transitionCallCount += 1;
      return new Promise((resolve) => {
        this.transitionResolver = resolve;
      });
    }

    public resolveChordPlayback(): void {
      this.chordResolver?.();
      this.chordResolver = null;
    }

    public resolveTransitionPlayback(): void {
      this.transitionResolver?.();
      this.transitionResolver = null;
    }

    public transitionCalls(): number {
      return this.transitionCallCount;
    }

    public dispose(): void {
      this.chordResolver = null;
      this.transitionResolver = null;
    }
  }

  return {
    ...actual,
    BrowserAudioInputPort: FakeAudioInputPort,
    ToneChordOutputPort: FakeToneChordOutputPort,
  };
});

import Practice from "./practice";

function stableMidi(midi: number, id: number): StableNote {
  return {
    id,
    pitchClass: ((midi % 12) + 12) % 12 as StableNote["pitchClass"],
    frequency: 440 * 2 ** ((midi - 69) / 12),
    confidence: 0.95,
    timestamp: id * 40,
  };
}

function renderPractice(query: string) {
  return render(
    <MemoryRouter initialEntries={[`/practice?${query}`]}>
      <Practice />
    </MemoryRouter>,
  );
}

async function enableAudio(): Promise<FakeInputPort> {
  const input = audioHarness.inputPorts.at(-1);
  if (!input) {
    throw new Error("The practice screen did not create an audio input port.");
  }
  fireEvent.click(screen.getByRole("button", { name: "Enable microphone" }));
  await act(async () => {
    input.completeCalibration();
  });
  await waitFor(() => expect(screen.getByText("Listening")).toBeVisible());
  return input;
}

function emitStable(input: FakeInputPort, note: StableNote): void {
  act(() => {
    input.emitStableNote(note);
  });
}

describe("Practice route browser-safe seams", () => {
  beforeEach(() => {
    window.localStorage.clear();
    audioHarness.inputPorts.length = 0;
    audioHarness.outputPorts.length = 0;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("keeps Ear and Guided at the anchor prompt while Beginner shows only its baseline map", () => {
    for (const assistance of ["ear", "guided"] as const) {
      renderPractice(`key=C&mode=guide-path&path=seventh&assistance=${assistance}`);
      expect(screen.getByRole("heading", { name: "Establish: 7th" })).toBeVisible();
      expect(screen.getByText("Fretboard hidden")).toBeVisible();
      expect(screen.getByRole("button", { name: "Show Position hint" })).toBeVisible();
      cleanup();
    }

    renderPractice("key=C&mode=guide-path&path=seventh&assistance=beginner");
    expect(screen.getByRole("heading", { name: "Establish: 7th" })).toBeVisible();
    expect(screen.getByText("ii chord-tone map")).toBeVisible();
    expect(screen.getByRole("button", { name: "Show Note + octave hint" })).toBeVisible();
    expect(screen.queryByText(/— 7th of/)).not.toBeInTheDocument();
  });

  it("walks the transition Hint Ladder manually and reports Path Hit, harmonic wrong, and wrong-register feedback", async () => {
    renderPractice("key=C&mode=guide-path&path=seventh&assistance=ear");
    const input = await enableAudio();
    const feedback = screen.getByRole("status");
    expect(feedback).toHaveAttribute("aria-live", "polite");
    expect(feedback).toHaveAttribute("aria-atomic", "true");

    emitStable(input, stableMidi(60, 1));
    expect(screen.getByRole("heading", { name: "Find: 3rd" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Show Movement hint" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Show Movement hint" }));
    expect(screen.getByText("Follow the motion")).toBeVisible();
    expect(screen.getByText("Down 1 semitone.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Show Position hint" }));
    expect(screen.getByText("Exact register")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Show Degree Map hint" }));
    expect(screen.getByText("Chord-tone map")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Show Note Reveal hint" }));
    expect(screen.getByText("B3").parentElement).toHaveTextContent("B3 — 3rd of G7");

    emitStable(input, stableMidi(71, 2));
    expect(feedback).toHaveTextContent("Right target, wrong path");
    expect(screen.getByRole("heading", { name: "Find: 3rd" })).toBeVisible();

    emitStable(input, stableMidi(60, 3));
    expect(feedback).toHaveTextContent("That stable note is the 4 of G7. Try again.");
    expect(screen.getByRole("heading", { name: "Find: 3rd" })).toBeVisible();

    vi.useFakeTimers();
    emitStable(input, stableMidi(59, 4));
    expect(feedback).toHaveTextContent("C4 (7th) → B3 (3rd)");
    expect(feedback).toHaveTextContent("Down 1 semitone");

    act(() => {
      vi.advanceTimersByTime(1500);
    });
    expect(screen.getByRole("heading", { name: "Find: 7th" })).toBeVisible();
  });

  it("isolates Hear Transition, disables repeat playback, and recovers Guide Path from a fresh anchor", async () => {
    renderPractice("key=C&mode=guide-path&path=third&assistance=guided");
    const input = await enableAudio();
    const output = audioHarness.outputPorts.at(-1);
    if (!output) {
      throw new Error("The practice screen did not create an audio output port.");
    }

    emitStable(input, stableMidi(65, 1));
    expect(screen.getByRole("heading", { name: "Find: 7th" })).toBeVisible();
    const hearTransition = screen.getByRole("button", { name: "Hear transition" });
    fireEvent.click(hearTransition);
    await waitFor(() => expect(output.transitionCalls()).toBe(1));
    const playbackButton = screen.getByRole("button", { name: /Listening after transition/ });
    expect(playbackButton).toBeDisabled();
    fireEvent.click(playbackButton);
    expect(output.transitionCalls()).toBe(1);

    emitStable(input, stableMidi(65, 2));
    expect(screen.getByRole("status")).not.toHaveTextContent("F4");

    vi.useFakeTimers();
    await act(async () => {
      output.resolveTransitionPlayback();
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: /Listening after transition/ })).toBeDisabled();
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(screen.getByRole("button", { name: "Hear transition" })).toBeEnabled();
    emitStable(input, stableMidi(65, 3));
    expect(screen.getByRole("status")).toHaveTextContent("F4 (3rd) → F4 (7th)");

    act(() => {
      input.emitStatus({
        status: "interrupted",
        deviceId: "fake-mic",
        error: { code: "unknown", message: "Audio was interrupted." },
      });
    });
    expect(screen.getByText("Scoring paused")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Audio needs your attention." })).toBeVisible();
    expect(screen.getByText("re-establish a fresh ii anchor", { exact: false })).toBeVisible();
    emitStable(input, stableMidi(65, 4));
    expect(screen.getByRole("heading", { name: "Audio needs your attention." })).toBeVisible();

    await act(async () => {
      await input.resume();
    });
    expect(screen.getByRole("heading", { name: "Establish: 3rd" })).toBeVisible();
    emitStable(input, stableMidi(65, 1));
    expect(screen.getByRole("heading", { name: "Establish: 3rd" })).toBeVisible();
    emitStable(input, stableMidi(65, 5));
    expect(screen.getByRole("heading", { name: "Find: 7th" })).toBeVisible();
  });

  it("preserves V1 pitch-class scoring and Hear Chord isolation in the rendered classic screen", async () => {
    renderPractice("key=C&mode=thirds&target=third");
    let input = await enableAudio();

    vi.useFakeTimers();
    emitStable(input, stableMidi(59, 1));
    expect(screen.getByRole("status")).toHaveTextContent("Found it. Moving to the next change.");
    act(() => {
      vi.advanceTimersByTime(350);
    });
    vi.useRealTimers();

    // Start a fresh browser-safe session so the same G7 target is checked in
    // a second octave rather than being swallowed by hit feedback.
    cleanup();
    renderPractice("key=C&mode=thirds&target=third");
    input = await enableAudio();
    const output = audioHarness.outputPorts.at(-1);
    if (!output) {
      throw new Error("The practice screen did not create an audio output port.");
    }

    vi.useFakeTimers();
    emitStable(input, stableMidi(71, 2));
    expect(screen.getByRole("status")).toHaveTextContent("Found it. Moving to the next change.");
    act(() => {
      vi.advanceTimersByTime(350);
    });
    emitStable(input, stableMidi(60, 3));
    expect(screen.getByRole("status")).toHaveTextContent("That stable note is the R of the chord. Try again.");

    fireEvent.click(screen.getByRole("button", { name: "Hear chord" }));
    expect(screen.getByRole("button", { name: /Listening after chord/ })).toBeDisabled();
    emitStable(input, stableMidi(59, 4));
    expect(screen.getByRole("status")).toHaveTextContent("Play a clean note when you are ready.");
    await act(async () => {
      output.resolveChordPlayback();
      await Promise.resolve();
    });
    act(() => {
      vi.advanceTimersByTime(450);
    });
    expect(screen.getByRole("button", { name: "Hear chord" })).toBeEnabled();
  });
});
