import type { ChordOutputPort } from "./types";
import { chordNoteNames } from "../music";
import type { Chord } from "../music";

export class ToneChordOutputPort implements ChordOutputPort {
  private synth: import("tone").PolySynth | null = null;
  private playback: Promise<void> | null = null;

  public async playChord(chord: Chord): Promise<void> {
    if (this.playback) {
      throw new Error("Audio playback is already active.");
    }
    const playback = this.playChordInternal(chord);
    this.playback = playback;
    try {
      await playback;
    } finally {
      if (this.playback === playback) {
        this.playback = null;
      }
    }
  }

  public async playTransition(source: Chord, destination: Chord): Promise<void> {
    if (this.playback) {
      throw new Error("Audio playback is already active.");
    }
    const playback = (async () => {
      await this.playChordInternal(source);
      await this.playChordInternal(destination);
    })();
    this.playback = playback;
    try {
      await playback;
    } finally {
      if (this.playback === playback) {
        this.playback = null;
      }
    }
  }

  private async playChordInternal(chord: Chord): Promise<void> {
    const Tone = await import("tone");
    await Tone.start();
    if (!this.synth) {
      this.synth = new Tone.PolySynth(Tone.Synth).toDestination();
      this.synth.volume.value = -12;
    }
    this.synth.triggerAttackRelease([...chordNoteNames(chord, 3)], 0.8, undefined, 0.25);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 850));
  }

  public dispose(): void {
    this.playback = null;
    this.synth?.dispose();
    this.synth = null;
  }
}

export class SilentChordOutputPort implements ChordOutputPort {
  public async playChord(): Promise<void> {
    return Promise.resolve();
  }

  public async playTransition(): Promise<void> {
    return Promise.resolve();
  }

  public dispose(): void {
    // Intentionally empty. Useful for deterministic browser seams and tests.
  }
}
