import { describe, expect, it } from "vitest";
import {
  assistanceBaseline,
  hintBaseline,
  hintStageLabel,
  maxHintLevel,
  nextHintLabel,
  nextHintLevel,
} from "./hints";

describe("V1.1 hint ladder", () => {
  it("maps assistance presets to the agreed transition and anchor baselines", () => {
    expect(["ear", "guided", "beginner"].map((preset) => assistanceBaseline(preset as "ear" | "guided" | "beginner", "transition"))).toEqual([0, 1, 3]);
    expect(["ear", "guided", "beginner"].map((preset) => hintBaseline(preset as "ear" | "guided" | "beginner", "anchor"))).toEqual([0, 0, 2]);
  });

  it("escalates only one manual step at a time and never goes past rescue", () => {
    expect(maxHintLevel("transition")).toBe(4);
    expect(nextHintLevel(1, "transition")).toBe(2);
    expect(nextHintLevel(4, "transition")).toBe(4);
    expect(nextHintLevel(2, "anchor")).toBe(3);
    expect(nextHintLevel(3, "anchor")).toBe(3);
    expect(nextHintLabel(1, "transition")).toBe("Position");
    expect(nextHintLabel(4, "transition")).toBeNull();
  });

  it("keeps the anchor ladder free of Movement and labels each shared stage", () => {
    expect([0, 1, 2, 3].map((level) => hintStageLabel(level, "anchor"))).toEqual([
      "Ear",
      "Position",
      "Degree Map",
      "Note + octave",
    ]);
    expect([0, 1, 2, 3, 4].map((level) => hintStageLabel(level, "transition"))).toEqual([
      "Ear",
      "Movement",
      "Position",
      "Degree Map",
      "Note Reveal",
    ]);
  });
});
