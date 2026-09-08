import {
  frequencyToMidi,
  normalizePitchClass,
  roundedMidiFromFrequency,
} from "../music";
import type { PitchCandidate } from "./types";

export { frequencyToMidi, roundedMidiFromFrequency } from "../music";

export interface YinPitchDetectorOptions {
  readonly minFrequency?: number;
  readonly maxFrequency?: number;
  readonly threshold?: number;
  readonly minConfidence?: number;
  readonly minRms?: number;
}

export const DEFAULT_YIN_OPTIONS: Required<YinPitchDetectorOptions> = {
  minFrequency: 70,
  maxFrequency: 1100,
  threshold: 0.15,
  minConfidence: 0.72,
  minRms: 0.008,
};

export function frequencyToPitchClass(frequency: number) {
  return normalizePitchClass(roundedMidiFromFrequency(frequency));
}

function parabolicMinimum(values: Float64Array, index: number): number {
  if (index <= 0 || index >= values.length - 1) {
    return index;
  }
  const left = values[index - 1];
  const center = values[index];
  const right = values[index + 1];
  const denominator = left - 2 * center + right;
  if (Math.abs(denominator) < Number.EPSILON) {
    return index;
  }
  return index + 0.5 * (left - right) / denominator;
}

/**
 * A small YIN-style detector for clean, monophonic instrument frames.
 * It intentionally returns null for uncertain or quiet material.
 */
export function detectPitchYin(
  frame: Float32Array | readonly number[],
  sampleRate: number,
  suppliedOptions: YinPitchDetectorOptions = {},
): PitchCandidate | null {
  const options = { ...DEFAULT_YIN_OPTIONS, ...suppliedOptions };
  if (frame.length < 32 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return null;
  }

  let mean = 0;
  let peak = 0;
  for (const sample of frame) {
    mean += sample;
    peak = Math.max(peak, Math.abs(sample));
  }
  mean /= frame.length;

  let squaredSum = 0;
  for (const sample of frame) {
    const centered = sample - mean;
    squaredSum += centered * centered;
  }
  const rms = Math.sqrt(squaredSum / frame.length);
  if (rms < options.minRms || peak < options.minRms * 1.5) {
    return null;
  }

  const minTau = Math.max(2, Math.floor(sampleRate / options.maxFrequency));
  const maxTau = Math.min(Math.floor(sampleRate / options.minFrequency), Math.floor(frame.length / 2) - 1);
  if (maxTau <= minTau) {
    return null;
  }

  const difference = new Float64Array(maxTau + 1);
  const cumulative = new Float64Array(maxTau + 1);
  const normalizedDifference = new Float64Array(maxTau + 1);

  for (let tau = 1; tau <= maxTau; tau += 1) {
    let sum = 0;
    for (let index = 0; index < frame.length - tau; index += 1) {
      const delta = frame[index] - frame[index + tau];
      sum += delta * delta;
    }
    difference[tau] = sum;
  }

  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau += 1) {
    runningSum += difference[tau];
    cumulative[tau] = runningSum;
    normalizedDifference[tau] = runningSum === 0 ? 1 : (difference[tau] * tau) / runningSum;
  }

  let tauEstimate = -1;
  for (let tau = minTau; tau <= maxTau; tau += 1) {
    if (normalizedDifference[tau] < options.threshold) {
      while (tau + 1 <= maxTau && normalizedDifference[tau + 1] < normalizedDifference[tau]) {
        tau += 1;
      }
      tauEstimate = tau;
      break;
    }
  }

  if (tauEstimate < 0) {
    let bestTau = minTau;
    for (let tau = minTau + 1; tau <= maxTau; tau += 1) {
      if (normalizedDifference[tau] < normalizedDifference[bestTau]) {
        bestTau = tau;
      }
    }
    tauEstimate = bestTau;
  }

  const minimum = normalizedDifference[tauEstimate];
  const confidence = Math.max(0, Math.min(1, 1 - minimum));
  if (confidence < options.minConfidence) {
    return null;
  }

  const refinedTau = parabolicMinimum(normalizedDifference, tauEstimate);
  const frequency = sampleRate / refinedTau;
  if (
    !Number.isFinite(frequency) ||
    frequency < options.minFrequency ||
    frequency > options.maxFrequency
  ) {
    return null;
  }

  return {
    frequency,
    midi: frequencyToMidi(frequency),
    pitchClass: frequencyToPitchClass(frequency),
    confidence,
    rms,
  };
}

export function createYinPitchDetector(options: YinPitchDetectorOptions = {}) {
  return (frame: Float32Array, sampleRate: number, timestamp?: number): PitchCandidate | null => {
    const candidate = detectPitchYin(frame, sampleRate, options);
    return candidate ? { ...candidate, timestamp } : null;
  };
}
