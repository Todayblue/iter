export type CalibrationStatus = "sampling" | "ready" | "too-quiet" | "clipping" | "too-noisy";

export interface CalibrationMetrics {
  readonly rmsDb: number;
  readonly noiseDb: number;
  readonly peak: number;
  readonly clippedFraction: number;
}

export interface CalibrationThresholds {
  readonly minRmsDb?: number;
  readonly maxNoiseDb?: number;
  readonly maxClippedFraction?: number;
  readonly clippingPeak?: number;
}

export interface ReusableCalibration {
  readonly status: CalibrationStatus;
  readonly deviceId: string | null;
  readonly sampleRate: number;
}

const DEFAULT_THRESHOLDS: Required<CalibrationThresholds> = {
  minRmsDb: -54,
  maxNoiseDb: -34,
  maxClippedFraction: 0.01,
  clippingPeak: 0.985,
};

export function calibrationStatusFromMetrics(
  metrics: CalibrationMetrics,
  thresholds: CalibrationThresholds = {},
): Exclude<CalibrationStatus, "sampling"> {
  const options = { ...DEFAULT_THRESHOLDS, ...thresholds };
  if (metrics.peak >= options.clippingPeak || metrics.clippedFraction >= options.maxClippedFraction) {
    return "clipping";
  }
  if (metrics.rmsDb < options.minRmsDb) {
    return "too-quiet";
  }
  if (metrics.noiseDb > options.maxNoiseDb) {
    return "too-noisy";
  }
  return "ready";
}

export function canReuseCalibration(
  calibration: ReusableCalibration | null | undefined,
  deviceId: string | null,
  sampleRate: number,
): boolean {
  if (!calibration || calibration.status !== "ready") {
    return false;
  }
  if (calibration.sampleRate !== sampleRate) {
    return false;
  }
  return calibration.deviceId === deviceId;
}

export function measureCalibrationFrames(frames: readonly Float32Array[]): CalibrationMetrics {
  if (frames.length === 0) {
    return { rmsDb: -Infinity, noiseDb: -Infinity, peak: 0, clippedFraction: 0 };
  }

  let sumSquares = 0;
  let sampleCount = 0;
  let peak = 0;
  let clipped = 0;
  const frameRmsValues: number[] = [];

  for (const frame of frames) {
    let frameSquares = 0;
    for (let index = 0; index < frame.length; index += 1) {
      const sample = frame[index];
      const absolute = Math.abs(sample);
      sumSquares += sample * sample;
      frameSquares += sample * sample;
      sampleCount += 1;
      peak = Math.max(peak, absolute);
      if (absolute >= 0.985) {
        clipped += 1;
      }
    }
    if (frame.length > 0) {
      frameRmsValues.push(Math.sqrt(frameSquares / frame.length));
    }
  }

  const rms = Math.sqrt(sumSquares / Math.max(sampleCount, 1));
  // Calibration starts before the player reacts to the visual prompt, so the
  // quietest fifth of short worklet frames estimates the room-noise floor.
  // This avoids treating a legitimate high guitar note as broadband noise.
  const sortedFrameRms = [...frameRmsValues].sort((left, right) => left - right);
  const quietFrameCount = Math.max(1, Math.ceil(sortedFrameRms.length * 0.2));
  const quietFrames = sortedFrameRms.slice(0, quietFrameCount);
  const noiseRms = quietFrames.reduce((sum, value) => sum + value, 0) / quietFrames.length;
  return {
    rmsDb: amplitudeToDb(rms),
    noiseDb: amplitudeToDb(noiseRms),
    peak,
    clippedFraction: clipped / Math.max(sampleCount, 1),
  };
}

export function amplitudeToDb(amplitude: number): number {
  if (amplitude <= 0) {
    return -Infinity;
  }
  return 20 * Math.log10(amplitude);
}
