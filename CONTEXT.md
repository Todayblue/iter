# Iter Domain Context

## Core vocabulary

**Chord** — The active harmony the player is hearing and responding to.

**Guide Tone** — In V1, the chord's 3rd or 7th. These tones define harmonic quality and create useful voice-leading paths through ii-V-I changes.

**Target Function** — The harmonic function the exercise asks the player to find, such as Third or Seventh. It is not a note name, fret number, string, octave, or fretboard position.

**Pitch Class** — Note identity ignoring octave. V1 answer matching is by pitch class, so any stable octave/position of the correct target is accepted.

**Stable Note** — A pitch observation that has satisfied the detector's stability/confidence policy. Only Stable Note events may be judged as answers.

**Attempt** — A Stable Note presented to the practice engine while answer validation is active.

**Hit** — An Attempt whose pitch class matches the current Target Function for the target chord.

**Wrong Attempt** — A Stable Note that does not match the target. It reports chromatic harmonic function relative to the chord root and never advances the exercise.

**Progression** — An ordered harmonic sequence. V1 supports major ii-V-I in all 12 keys.

**Transition Drill** — A drill that presents the source and destination chord so the player learns to aim into the next harmony rather than answer an isolated fretboard quiz.

**Practice Session** — A repeating exercise session for either Thirds or Sevenths until the player stops.

**Fretboard Position** — A visual location on string/fret coordinates. It can be used for hints, but it is not the answer identity.

## V1 invariants

- Target Functions are Third and Seventh only.
- Thirds and Sevenths are practiced in separate sessions.
- Major ii-V-I is the only progression family.
- Correctness is pitch-class based; octave and fretboard position do not affect correctness.
- The prompt does not reveal the target note name.
- A Hint may reveal all target fretboard positions from frets 0-12 without revealing the note name.
- Hear First encourages the player to imagine or sing the target before playing; singing is not scored in V1.
- Wrong-answer labels use chromatic functions: R, b2, 2, b3, 3, 4, b5, 5, b6, 6, b7, 7.
