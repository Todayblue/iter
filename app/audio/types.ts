import type { CalibrationStatus } from "./calibration";
import type { PitchClass } from "../music";

export interface PitchCandidate {
  readonly frequency: number;
  readonly midi: number;
  readonly pitchClass: PitchClass;
  readonly confidence: number;
  readonly rms: number;
  readonly timestamp?: number;
}

export interface StableNote {
  readonly id: number;
  readonly pitchClass: PitchClass;
  readonly frequency: number;
  readonly confidence: number;
  readonly timestamp: number;
}

export type AudioStatus =
  | "idle"
  | "requesting"
  | "calibrating"
  | "ready"
  | "interrupted"
  | "error";

export interface AudioError {
  readonly code:
    | "permission-denied"
    | "no-input"
    | "worklet-unavailable"
    | "device-lost"
    | "unsupported"
    | "unknown";
  readonly message: string;
}

export interface AudioPortStatus {
  readonly status: AudioStatus;
  readonly deviceId: string | null;
  readonly error?: AudioError;
}

export interface CalibrationMetadata {
  readonly status: CalibrationStatus;
  readonly calibratedAt: number;
  readonly deviceId: string | null;
  readonly sampleRate: number;
  readonly rmsDb: number;
  readonly noiseDb: number;
  readonly peak: number;
}

export interface AudioInputPort {
  start(deviceId?: string, reusableCalibration?: CalibrationMetadata): Promise<void>;
  stop(): Promise<void>;
  resume(): Promise<void>;
  selectDevice(deviceId: string): Promise<void>;
  subscribeStatus(listener: (status: AudioPortStatus) => void): () => void;
  subscribeStableNotes(listener: (note: StableNote) => void): () => void;
  subscribeCalibration(listener: (metadata: CalibrationMetadata) => void): () => void;
  getStatus(): AudioPortStatus;
}

export interface AudioDevice {
  readonly deviceId: string;
  readonly label: string;
  readonly kind: MediaDeviceKind;
}

export interface ChordOutputPort {
  playChord(chord: import("../music").Chord): Promise<void>;
  playTransition?(
    source: import("../music").Chord,
    destination: import("../music").Chord,
  ): Promise<void>;
  dispose(): void;
}
