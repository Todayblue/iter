import type { PitchCandidate, StableNote } from "./types";

export interface StableNoteDetectorOptions {
  readonly minConsecutiveCandidates?: number;
  readonly minConfidence?: number;
  readonly centsTolerance?: number;
  readonly maxGapMs?: number;
}

const DEFAULT_OPTIONS: Required<StableNoteDetectorOptions> = {
  minConsecutiveCandidates: 3,
  minConfidence: 0.72,
  centsTolerance: 45,
  maxGapMs: 220,
};

interface PendingNote {
  pitchClass: PitchCandidate["pitchClass"];
  frequencies: number[];
  confidence: number[];
  firstTimestamp: number;
  lastTimestamp: number;
  count: number;
  emitted: boolean;
}

export class StableNoteDetector {
  private readonly options: Required<StableNoteDetectorOptions>;
  private pending: PendingNote | null = null;
  private sequence = 0;

  public constructor(options: StableNoteDetectorOptions = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  public reset(): void {
    this.pending = null;
  }

  public push(candidate: PitchCandidate | null, timestamp = candidate?.timestamp ?? Date.now()): StableNote | null {
    if (!candidate || candidate.confidence < this.options.minConfidence) {
      this.reset();
      return null;
    }

    if (!this.pending || this.shouldStartNew(candidate, timestamp)) {
      this.pending = {
        pitchClass: candidate.pitchClass,
        frequencies: [candidate.frequency],
        confidence: [candidate.confidence],
        firstTimestamp: timestamp,
        lastTimestamp: timestamp,
        count: 1,
        emitted: false,
      };
      return null;
    }

    this.pending.frequencies.push(candidate.frequency);
    this.pending.confidence.push(candidate.confidence);
    this.pending.lastTimestamp = timestamp;
    this.pending.count += 1;

    if (this.pending.emitted || this.pending.count < this.options.minConsecutiveCandidates) {
      return null;
    }

    this.pending.emitted = true;
    const note: StableNote = {
      id: ++this.sequence,
      pitchClass: this.pending.pitchClass,
      frequency: average(this.pending.frequencies),
      confidence: average(this.pending.confidence),
      timestamp: this.pending.lastTimestamp,
    };
    return note;
  }

  private shouldStartNew(candidate: PitchCandidate, timestamp: number): boolean {
    if (!this.pending) {
      return true;
    }
    if (candidate.pitchClass !== this.pending.pitchClass) {
      return true;
    }
    if (timestamp - this.pending.lastTimestamp > this.options.maxGapMs) {
      return true;
    }
    const lastFrequency = this.pending.frequencies[this.pending.frequencies.length - 1];
    const cents = Math.abs(1200 * Math.log2(candidate.frequency / lastFrequency));
    return cents > this.options.centsTolerance;
  }
}

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
