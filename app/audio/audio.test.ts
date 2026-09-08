import { describe, expect, it } from "vitest";
import { createActor } from "xstate";
import { calibrationStatusFromMetrics, canReuseCalibration, measureCalibrationFrames } from "./calibration";
import { audioMachine } from "./audioMachine";
import { detectPitchYin, frequencyToPitchClass } from "./pitchDetector";
import { StableNoteDetector } from "./stableNoteDetector";
import type { PitchCandidate } from "./types";

function sineFrame(frequency: number, sampleRate = 44100, size = 4096, amplitude = 0.45): Float32Array {
  return Float32Array.from({ length: size }, (_, index) => amplitude * Math.sin((2 * Math.PI * frequency * index) / sampleRate));
}

function deterministicNoise(size = 4096, amplitude = 0.35): Float32Array {
  let seed = 11;
  return Float32Array.from({ length: size }, () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (((seed / 4294967296) * 2) - 1) * amplitude;
  });
}

function candidate(pitchClass: number, frequency = 220, confidence = 0.9, timestamp = 0): PitchCandidate {
  return {
    pitchClass: pitchClass as PitchCandidate["pitchClass"],
    frequency,
    midi: 57,
    confidence,
    rms: 0.2,
    timestamp,
  };
}

describe("YIN-style pitch detector fixtures", () => {
  it("finds representative clean notes across the practical guitar range", () => {
    const fixtures = [
      [82.4069, 4],
      [110, 9],
      [146.832, 2],
      [195.998, 7],
      [246.942, 11],
      [329.628, 4],
      [659.255, 4],
    ] as const;

    for (const [frequency, pitchClass] of fixtures) {
      const result = detectPitchYin(sineFrame(frequency), 44100);
      expect(result, `${frequency} Hz`).not.toBeNull();
      expect(result?.pitchClass).toBe(pitchClass);
      expect(result?.frequency).toBeCloseTo(frequency, 0);
    }
  });

  it("rejects silence, low-level frames, and deterministic noise", () => {
    expect(detectPitchYin(new Float32Array(4096), 44100)).toBeNull();
    expect(detectPitchYin(sineFrame(110, 44100, 4096, 0.001), 44100)).toBeNull();
    expect(detectPitchYin(deterministicNoise(), 44100)).toBeNull();
  });

  it("keeps pitch-class rounding deterministic around a semitone boundary", () => {
    const below = 110 * 2 ** (0.49 / 12);
    const above = 110 * 2 ** (0.51 / 12);
    expect(frequencyToPitchClass(below)).toBe(9);
    expect(frequencyToPitchClass(above)).toBe(10);
  });
});

describe("Stable Note detector fixtures", () => {
  it("requires consecutive confident candidates and emits only once", () => {
    const detector = new StableNoteDetector({ minConsecutiveCandidates: 3 });
    expect(detector.push(candidate(0, 220, 0.9, 0))).toBeNull();
    expect(detector.push(candidate(0, 220.5, 0.9, 40))).toBeNull();
    const stable = detector.push(candidate(0, 221, 0.9, 80));
    expect(stable?.pitchClass).toBe(0);
    expect(detector.push(candidate(0, 221, 0.9, 120))).toBeNull();
  });

  it("resets on silence, confidence rejection, and note changes", () => {
    const detector = new StableNoteDetector({ minConsecutiveCandidates: 2 });
    detector.push(candidate(0, 220, 0.9, 0));
    expect(detector.push(null, 40)).toBeNull();
    expect(detector.push(candidate(0, 220, 0.9, 80))).toBeNull();
    expect(detector.push(candidate(0, 220, 0.9, 120))?.pitchClass).toBe(0);
    detector.push(candidate(4, 330, 0.9, 160));
    expect(detector.push(candidate(4, 330, 0.9, 200))?.pitchClass).toBe(4);
    detector.reset();
    expect(detector.push(candidate(4, 330, 0.4, 240))).toBeNull();
  });

  it("resets candidate accumulation across the max-gap timing boundary", () => {
    const detector = new StableNoteDetector({ minConsecutiveCandidates: 2, maxGapMs: 100 });
    expect(detector.push(candidate(0, 220, 0.9, 0))).toBeNull();
    expect(detector.push(candidate(0, 220, 0.9, 101))).toBeNull();
    expect(detector.push(candidate(0, 220, 0.9, 200))?.pitchClass).toBe(0);
  });
});

describe("Calibration fixtures", () => {
  it("distinguishes Ready, Too quiet, Clipping, and Too noisy", () => {
    expect(calibrationStatusFromMetrics({ rmsDb: -25, noiseDb: -60, peak: 0.5, clippedFraction: 0 })).toBe("ready");
    expect(calibrationStatusFromMetrics({ rmsDb: -70, noiseDb: -80, peak: 0.01, clippedFraction: 0 })).toBe("too-quiet");
    expect(calibrationStatusFromMetrics({ rmsDb: -10, noiseDb: -40, peak: 1, clippedFraction: 0.2 })).toBe("clipping");
    expect(calibrationStatusFromMetrics({ rmsDb: -25, noiseDb: -20, peak: 0.5, clippedFraction: 0 })).toBe("too-noisy");
  });

  it("reuses only ready calibration for the same device and sample rate", () => {
    const ready = { status: "ready" as const, deviceId: "mic-1", sampleRate: 44100 };
    expect(canReuseCalibration(ready, "mic-1", 44100)).toBe(true);
    expect(canReuseCalibration(ready, "mic-2", 44100)).toBe(false);
    expect(canReuseCalibration(ready, "mic-1", 48000)).toBe(false);
    expect(canReuseCalibration({ ...ready, status: "too-noisy" }, "mic-1", 44100)).toBe(false);
  });

  it("measures deterministic frames without storing them", () => {
    const metrics = measureCalibrationFrames([sineFrame(110, 44100, 128, 0.25)]);
    expect(metrics.rmsDb).toBeLessThan(0);
    expect(metrics.peak).toBeCloseTo(0.25, 1);
    expect(Object.keys(metrics)).not.toContain("frames");
  });

  it("uses quiet pre-roll as the noise floor without rejecting a clean high guitar note", () => {
    const quietFrames = Array.from({ length: 2 }, () => sineFrame(55, 44100, 128, 0.004));
    const highNoteFrames = Array.from({ length: 8 }, () => sineFrame(659.255, 44100, 128, 0.25));
    const cleanMetrics = measureCalibrationFrames([...quietFrames, ...highNoteFrames]);
    expect(cleanMetrics.noiseDb).toBeLessThan(-34);
    expect(calibrationStatusFromMetrics(cleanMetrics)).toBe("ready");

    const noisyPreRoll = Array.from({ length: 2 }, () => deterministicNoise(128, 0.08));
    const noisyMetrics = measureCalibrationFrames([...noisyPreRoll, ...highNoteFrames]);
    expect(noisyMetrics.noiseDb).toBeGreaterThan(-34);
    expect(calibrationStatusFromMetrics(noisyMetrics)).toBe("too-noisy");
  });
});

describe("Audio workflow", () => {
  it("keeps permission, calibration, interruption, and recovery explicit", () => {
    const actor = createActor(audioMachine).start();
    actor.send({ type: "REQUEST_ACCESS" });
    expect(actor.getSnapshot().matches("requesting")).toBe(true);
    actor.send({ type: "ACCESS_GRANTED", deviceId: "mic-1" });
    expect(actor.getSnapshot().matches("calibrating")).toBe(true);
    actor.send({
      type: "CALIBRATION_RESULT",
      metadata: {
        status: "ready",
        calibratedAt: 1,
        deviceId: "mic-1",
        sampleRate: 44100,
        rmsDb: -25,
        noiseDb: -60,
        peak: 0.5,
      },
    });
    expect(actor.getSnapshot().matches("ready")).toBe(true);
    actor.send({ type: "RECALIBRATE" });
    expect(actor.getSnapshot().matches("calibrating")).toBe(true);
    actor.send({
      type: "CALIBRATION_RESULT",
      metadata: {
        status: "ready",
        calibratedAt: 2,
        deviceId: "mic-1",
        sampleRate: 44100,
        rmsDb: -24,
        noiseDb: -58,
        peak: 0.45,
      },
    });
    expect(actor.getSnapshot().matches("ready")).toBe(true);
    actor.send({ type: "AUDIO_INTERRUPTED", message: "Page hidden." });
    expect(actor.getSnapshot().matches("interrupted")).toBe(true);
    actor.send({ type: "AUDIO_RECOVERED" });
    expect(actor.getSnapshot().matches("ready")).toBe(true);
    actor.stop();
  });
});
