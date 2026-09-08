import { calibrationStatusFromMetrics, canReuseCalibration, measureCalibrationFrames } from "./calibration";
import { detectPitchYin } from "./pitchDetector";
import { StableNoteDetector } from "./stableNoteDetector";
import type {
  AudioDevice,
  AudioError,
  AudioInputPort,
  AudioPortStatus,
  CalibrationMetadata,
  StableNote,
} from "./types";

const CALIBRATION_MS = 1800;
const DETECTION_FRAME_SIZE = 2048;

export async function listAudioInputDevices(): Promise<readonly AudioDevice[]> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.enumerateDevices) {
    return [];
  }
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === "audioinput")
    .map((device) => ({
      deviceId: device.deviceId,
      label: device.label || "Microphone",
      kind: device.kind,
    }));
}

export class BrowserAudioInputPort implements AudioInputPort {
  private readonly stableDetector = new StableNoteDetector();
  private readonly statusListeners = new Set<(status: AudioPortStatus) => void>();
  private readonly stableNoteListeners = new Set<(note: StableNote) => void>();
  private readonly calibrationListeners = new Set<(metadata: CalibrationMetadata) => void>();
  private status: AudioPortStatus = { status: "idle", deviceId: null };
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private worklet: AudioWorkletNode | null = null;
  private silentGain: GainNode | null = null;
  private frameBuffer = new Float32Array(DETECTION_FRAME_SIZE);
  private frameOffset = 0;
  private calibrationFrames: Float32Array[] = [];
  private calibrationTimer: number | null = null;
  private visibilityListener: (() => void) | null = null;
  private hasReadyCalibration = false;
  private stopping = false;
  private detectorFailureCount = 0;

  public getStatus(): AudioPortStatus {
    return this.status;
  }

  public subscribeStatus(listener: (status: AudioPortStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  public subscribeStableNotes(listener: (note: StableNote) => void): () => void {
    this.stableNoteListeners.add(listener);
    return () => this.stableNoteListeners.delete(listener);
  }

  public subscribeCalibration(listener: (metadata: CalibrationMetadata) => void): () => void {
    this.calibrationListeners.add(listener);
    return () => this.calibrationListeners.delete(listener);
  }

  public async start(
    deviceId?: string,
    reusableCalibration?: CalibrationMetadata,
  ): Promise<void> {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      const error = this.makeError("unsupported", "This browser does not expose microphone input.");
      this.setStatus({ status: "error", deviceId: null, error });
      throw new Error(error.message);
    }

    const AudioContextConstructor =
      typeof window !== "undefined"
        ? window.AudioContext ??
          (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        : undefined;
    if (!AudioContextConstructor) {
      const error = this.makeError("unsupported", "Web Audio is unavailable.");
      this.setStatus({ status: "error", deviceId: deviceId ?? null, error });
      throw new Error(error.message);
    }

    const releasePromise = this.releaseResources();
    const nextContext = new AudioContextConstructor();
    const resumePromise = nextContext.resume();
    await releasePromise;
    this.context = nextContext;
    this.context.onstatechange = this.handleContextStateChange;
    this.setStatus({ status: "requesting", deviceId: deviceId ?? null });

    try {
      await resumePromise;
      if (String(this.context.state) !== "running") {
        this.markInterrupted("Audio is suspended. Tap Resume audio to continue.");
        return;
      }
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
          channelCount: 1,
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      const trackDeviceId = this.stream.getAudioTracks()[0]?.getSettings().deviceId ?? deviceId ?? null;
      if (!this.context.audioWorklet) {
        throw Object.assign(new Error("AudioWorklet is unavailable in this browser."), {
          code: "worklet-unavailable",
        });
      }

      await this.context.audioWorklet.addModule(new URL("./audio-worklet-processor.js", import.meta.url));
      this.source = this.context.createMediaStreamSource(this.stream);
      this.worklet = new AudioWorkletNode(this.context, "iter-pitch-processor", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        channelCount: 1,
      });
      this.silentGain = this.context.createGain();
      this.silentGain.gain.value = 0;
      this.worklet.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
        this.consumeFrame(new Float32Array(event.data));
      };
      this.source.connect(this.worklet);
      this.worklet.connect(this.silentGain);
      this.silentGain.connect(this.context.destination);

      for (const track of this.stream.getAudioTracks()) {
        track.addEventListener("ended", this.handleDeviceLoss);
      }
      this.visibilityListener = this.handleVisibilityChange;
      document.addEventListener("visibilitychange", this.visibilityListener);
      if (reusableCalibration && canReuseCalibration(reusableCalibration, trackDeviceId, this.context.sampleRate)) {
        this.setStatus({ status: "calibrating", deviceId: trackDeviceId });
        this.hasReadyCalibration = true;
        for (const listener of this.calibrationListeners) {
          listener(reusableCalibration);
        }
        this.setStatus({ status: "ready", deviceId: trackDeviceId });
      } else {
        this.beginCalibration(trackDeviceId);
      }
    } catch (cause) {
      const error = this.toAudioError(cause);
      await this.releaseResources();
      this.setStatus({ status: "error", deviceId: deviceId ?? null, error });
      throw new Error(error.message);
    }
  }

  public async resume(): Promise<void> {
    if (!this.context || !this.stream) {
      await this.start(this.status.deviceId ?? undefined);
      return;
    }
    if (this.stream.getAudioTracks().some((track) => track.readyState !== "live")) {
      await this.start(this.status.deviceId ?? undefined);
      return;
    }
    try {
      await this.context.resume();
      if (String(this.context.state) !== "running") {
        this.markInterrupted("Audio is suspended. Tap Resume audio to continue.");
        return;
      }
      this.stableDetector.reset();
      this.resetFrameBuffer();
      if (!this.hasReadyCalibration) {
        this.beginCalibration(this.status.deviceId);
        return;
      }
      this.setStatus({ status: "ready", deviceId: this.status.deviceId });
    } catch (cause) {
      const error = this.toAudioError(cause);
      this.setStatus({ status: "error", deviceId: this.status.deviceId, error });
      throw new Error(error.message);
    }
  }

  public async selectDevice(deviceId: string): Promise<void> {
    await this.start(deviceId);
  }

  public async stop(): Promise<void> {
    await this.releaseResources();
    this.setStatus({ status: "idle", deviceId: null });
  }

  private beginCalibration(deviceId: string | null): void {
    this.calibrationFrames = [];
    this.hasReadyCalibration = false;
    this.resetFrameBuffer();
    this.setStatus({ status: "calibrating", deviceId });
    this.calibrationTimer = window.setTimeout(() => {
      this.calibrationTimer = null;
      const metrics = measureCalibrationFrames(this.calibrationFrames);
      this.calibrationFrames = [];
      const metadata: CalibrationMetadata = {
        status: calibrationStatusFromMetrics(metrics),
        calibratedAt: Date.now(),
        deviceId,
        sampleRate: this.context?.sampleRate ?? 0,
        rmsDb: metrics.rmsDb,
        noiseDb: metrics.noiseDb,
        peak: metrics.peak,
      };
      this.hasReadyCalibration = metadata.status === "ready";
      for (const listener of this.calibrationListeners) {
        listener(metadata);
      }
      this.setStatus({
        status: metadata.status === "ready" ? "ready" : "error",
        deviceId,
        ...(metadata.status === "ready"
          ? {}
          : { error: this.makeError("unknown", calibrationMessage(metadata.status)) }),
      });
    }, CALIBRATION_MS);
  }

  private consumeFrame(frame: Float32Array): void {
    if (this.stopping) {
      return;
    }
    if (this.status.status === "calibrating") {
      this.calibrationFrames.push(frame.slice());
    }
    let offset = 0;
    while (offset < frame.length) {
      const copyLength = Math.min(frame.length - offset, DETECTION_FRAME_SIZE - this.frameOffset);
      this.frameBuffer.set(frame.subarray(offset, offset + copyLength), this.frameOffset);
      this.frameOffset += copyLength;
      offset += copyLength;
      if (this.frameOffset === DETECTION_FRAME_SIZE) {
        const timestamp = performance.now();
        const candidate = detectPitchYin(this.frameBuffer, this.context?.sampleRate ?? 44100);
        if (this.status.status === "ready" && !candidate && frameRms(this.frameBuffer) > 0.02) {
          this.detectorFailureCount += 1;
          if (this.detectorFailureCount >= 24) {
            this.detectorFailureCount = 0;
            this.stableDetector.reset();
            this.setStatus({
              status: "error",
              deviceId: this.status.deviceId,
              error: this.makeError(
                "unknown",
                "The input signal changed. Recalibrate before continuing.",
              ),
            });
          }
        } else if (candidate) {
          this.detectorFailureCount = 0;
        }
        const stableNote =
          this.status.status === "ready"
            ? this.stableDetector.push(candidate, timestamp)
            : (this.stableDetector.reset(), null);
        if (stableNote) {
          for (const listener of this.stableNoteListeners) {
            listener(stableNote);
          }
        }
        this.resetFrameBuffer();
      }
    }
  }

  private resetFrameBuffer(): void {
    this.frameBuffer.fill(0);
    this.frameOffset = 0;
  }

  private readonly handleDeviceLoss = (): void => {
    this.markInterrupted("The microphone was disconnected.", "device-lost");
  };

  private readonly handleContextStateChange = (): void => {
    const state = String(this.context?.state ?? "");
    if (state === "suspended" || state === "interrupted") {
      this.markInterrupted("Audio was suspended or interrupted. Resume audio to continue.");
    }
  };

  private markInterrupted(message: string, code: AudioError["code"] = "unknown"): void {
    if (this.stopping) {
      return;
    }
    if (this.calibrationTimer !== null) {
      window.clearTimeout(this.calibrationTimer);
      this.calibrationTimer = null;
      this.calibrationFrames = [];
    }
    this.stableDetector.reset();
    this.resetFrameBuffer();
    this.setStatus({
      status: "interrupted",
      deviceId: this.status.deviceId,
      error: this.makeError(code, message),
    });
  }

  private readonly handleVisibilityChange = (): void => {
    if (document.visibilityState === "hidden") {
      this.markInterrupted("Audio was interrupted. Return to Iter to resume.");
      return;
    }
    this.handleContextStateChange();
  };

  private async releaseResources(): Promise<void> {
    this.stopping = true;
    if (this.calibrationTimer !== null) {
      window.clearTimeout(this.calibrationTimer);
      this.calibrationTimer = null;
    }
    if (this.visibilityListener) {
      document.removeEventListener("visibilitychange", this.visibilityListener);
      this.visibilityListener = null;
    }
    for (const track of this.stream?.getAudioTracks() ?? []) {
      track.removeEventListener("ended", this.handleDeviceLoss);
      track.stop();
    }
    this.source?.disconnect();
    this.worklet?.disconnect();
    this.silentGain?.disconnect();
    if (this.context) {
      this.context.onstatechange = null;
      if (this.context.state !== "closed") {
        await this.context.close();
      }
    }
    this.stream = null;
    this.context = null;
    this.source = null;
    this.worklet = null;
    this.silentGain = null;
    this.calibrationFrames = [];
    this.hasReadyCalibration = false;
    this.stableDetector.reset();
    this.detectorFailureCount = 0;
    this.resetFrameBuffer();
    this.stopping = false;
  }

  private setStatus(status: AudioPortStatus): void {
    this.status = status;
    for (const listener of this.statusListeners) {
      listener(status);
    }
  }

  private makeError(code: AudioError["code"], message: string): AudioError {
    return { code, message };
  }

  private toAudioError(cause: unknown): AudioError {
    const error = cause as { code?: string; name?: string; message?: string };
    if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
      return this.makeError("permission-denied", "Microphone permission was denied. Allow access and retry.");
    }
    if (error?.code === "worklet-unavailable") {
      return this.makeError("worklet-unavailable", error.message ?? "AudioWorklet is unavailable.");
    }
    if (error?.code === "unsupported") {
      return this.makeError("unsupported", error.message ?? "Web Audio is unavailable.");
    }
    return this.makeError("unknown", error?.message ?? "Audio could not be started. Retry audio.");
  }
}

function frameRms(frame: Float32Array): number {
  if (frame.length === 0) {
    return 0;
  }
  let sum = 0;
  for (const sample of frame) {
    sum += sample * sample;
  }
  return Math.sqrt(sum / frame.length);
}

function calibrationMessage(status: CalibrationMetadata["status"]): string {
  switch (status) {
    case "too-quiet":
      return "Too quiet. Move closer to the microphone or raise the input level.";
    case "clipping":
      return "Clipping detected. Lower the input level and recalibrate.";
    case "too-noisy":
      return "Too noisy. Find a quieter space and recalibrate.";
    case "ready":
    case "sampling":
      return "";
  }
}
