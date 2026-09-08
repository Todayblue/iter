import type { ChordOutputPort } from "./types";
import { chordNoteNames } from "../music";
import type { Chord } from "../music";

export class ToneChordOutputPort implements ChordOutputPort {
  private synth: import("tone").PolySynth | null = null;

  public async playChord(chord: Chord): Promise<void> {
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
    this.synth?.dispose();
    this.synth = null;
  }
}

export class SilentChordOutputPort implements ChordOutputPort {
  public async playChord(): Promise<void> {
    return Promise.resolve();
  }

  public dispose(): void {
    // Intentionally empty. Useful for deterministic browser seams and tests.
  }
}
