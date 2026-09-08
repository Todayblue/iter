import { assign, createMachine } from "xstate";
import type { CalibrationMetadata } from "./types";

export interface AudioMachineContext {
  readonly deviceId: string | null;
  readonly calibration: CalibrationMetadata | null;
  readonly error: string | null;
}

export type AudioMachineEvent =
  | { type: "REQUEST_ACCESS"; deviceId?: string }
  | { type: "ACCESS_GRANTED"; deviceId: string | null }
  | { type: "CALIBRATION_RESULT"; metadata: CalibrationMetadata }
  | { type: "PERMISSION_DENIED"; message?: string }
  | { type: "AUDIO_ERROR"; message: string }
  | { type: "AUDIO_INTERRUPTED"; message?: string }
  | { type: "DEVICE_LOST"; message?: string }
  | { type: "RECALIBRATE" }
  | { type: "RETRY" }
  | { type: "AUDIO_RECOVERED" }
  | { type: "STOP" };

export const audioMachine = createMachine({
  id: "audio",
  initial: "idle",
  types: {} as {
    context: AudioMachineContext;
    events: AudioMachineEvent;
  },
  context: {
    deviceId: null,
    calibration: null,
    error: null,
  },
  states: {
    idle: {
      on: {
        REQUEST_ACCESS: {
          target: "requesting",
          actions: assign(({ event }) => ({ deviceId: event.deviceId ?? null, error: null })),
        },
      },
    },
    requesting: {
      on: {
        ACCESS_GRANTED: {
          target: "calibrating",
          actions: assign(({ event }) => ({ deviceId: event.deviceId, error: null })),
        },
        PERMISSION_DENIED: {
          target: "failed",
          actions: assign(({ event }) => ({ error: event.message ?? "Microphone permission was denied." })),
        },
        AUDIO_ERROR: {
          target: "failed",
          actions: assign(({ event }) => ({ error: event.message })),
        },
        STOP: "idle",
      },
    },
    calibrating: {
      on: {
        CALIBRATION_RESULT: [
          {
            target: "ready",
            guard: ({ event }) => event.metadata.status === "ready",
            actions: assign(({ event }) => ({ calibration: event.metadata, error: null })),
          },
          {
            target: "tooQuiet",
            guard: ({ event }) => event.metadata.status === "too-quiet",
            actions: assign(({ event }) => ({ calibration: event.metadata })),
          },
          {
            target: "clipping",
            guard: ({ event }) => event.metadata.status === "clipping",
            actions: assign(({ event }) => ({ calibration: event.metadata })),
          },
          {
            target: "tooNoisy",
            guard: ({ event }) => event.metadata.status === "too-noisy",
            actions: assign(({ event }) => ({ calibration: event.metadata })),
          },
        ],
        AUDIO_INTERRUPTED: {
          target: "interrupted",
          actions: assign(({ event }) => ({ error: event.message ?? "Audio was interrupted." })),
        },
        DEVICE_LOST: {
          target: "interrupted",
          actions: assign(({ event }) => ({ error: event.message ?? "The input device was lost." })),
        },
        AUDIO_ERROR: {
          target: "failed",
          actions: assign(({ event }) => ({ error: event.message })),
        },
        STOP: "idle",
      },
    },
    ready: {
      on: {
        RECALIBRATE: "calibrating",
        AUDIO_INTERRUPTED: {
          target: "interrupted",
          actions: assign(({ event }) => ({ error: event.message ?? "Audio was interrupted." })),
        },
        DEVICE_LOST: {
          target: "interrupted",
          actions: assign(({ event }) => ({ error: event.message ?? "The input device was lost." })),
        },
        AUDIO_ERROR: {
          target: "failed",
          actions: assign(({ event }) => ({ error: event.message })),
        },
        STOP: "idle",
      },
    },
    tooQuiet: {
      on: {
        REQUEST_ACCESS: {
          target: "requesting",
          actions: assign(({ event }) => ({ deviceId: event.deviceId ?? null, error: null })),
        },
        RECALIBRATE: "calibrating",
        RETRY: "requesting",
        STOP: "idle",
      },
    },
    clipping: {
      on: {
        REQUEST_ACCESS: {
          target: "requesting",
          actions: assign(({ event }) => ({ deviceId: event.deviceId ?? null, error: null })),
        },
        RECALIBRATE: "calibrating",
        RETRY: "requesting",
        STOP: "idle",
      },
    },
    tooNoisy: {
      on: {
        REQUEST_ACCESS: {
          target: "requesting",
          actions: assign(({ event }) => ({ deviceId: event.deviceId ?? null, error: null })),
        },
        RECALIBRATE: "calibrating",
        RETRY: "requesting",
        STOP: "idle",
      },
    },
    interrupted: {
      on: {
        REQUEST_ACCESS: {
          target: "requesting",
          actions: assign(({ event }) => ({ deviceId: event.deviceId ?? null, error: null })),
        },
        ACCESS_GRANTED: "calibrating",
        AUDIO_RECOVERED: {
          target: "ready",
          actions: assign({ error: () => null }),
        },
        RETRY: "requesting",
        STOP: "idle",
      },
    },
    failed: {
      on: {
        REQUEST_ACCESS: {
          target: "requesting",
          actions: assign(({ event }) => ({ deviceId: event.deviceId ?? null, error: null })),
        },
        RETRY: {
          target: "requesting",
          actions: assign({ error: () => null }),
        },
        STOP: "idle",
      },
    },
  },
});
