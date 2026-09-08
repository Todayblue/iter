import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Fretboard } from "./Fretboard";

describe("Guide Path fretboard semantics", () => {
  it("labels source, exact-register target, and context without relying on color", () => {
    render(
      <Fretboard
        markers={[
          { role: "source", string: 2, fret: 1, pitchClass: 0, midi: 60, label: "S" },
          { role: "exact-target", string: 2, fret: 0, pitchClass: 11, midi: 59, label: "3" },
          { role: "context", string: 3, fret: 5, pitchClass: 0, label: "1" },
        ]}
        ariaLabel="Register-aware Guide Path fretboard hint"
      />,
    );

    expect(screen.getByRole("img", { name: "Register-aware Guide Path fretboard hint" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Source position.*MIDI 60.*string 2.*fret 1/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Exact target position.*degree 3.*MIDI 59.*string 2.*fret 0/ })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Context chord-tone position.*degree 1.*string 3.*fret 5/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Fretboard marker key")).toHaveTextContent("Exact target register");
  });
});
