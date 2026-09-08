import type { FretboardPosition, MidiFretboardPosition } from "../music";

export type FretboardMarkerRole = "target" | "source" | "exact-target" | "context";

export interface FretboardMarker extends FretboardPosition {
  readonly role: FretboardMarkerRole;
  readonly label?: string;
  readonly midi?: number;
  readonly accessibleLabel?: string;
}

interface FretboardProps {
  /** V1-compatible pitch-class target positions. */
  readonly positions?: readonly FretboardPosition[];
  /** V1.1 semantic markers for source, exact target, and context tones. */
  readonly markers?: readonly FretboardMarker[];
  readonly ariaLabel?: string;
}

const FRETS = Array.from({ length: 13 }, (_, index) => index);
const STRINGS = [6, 5, 4, 3, 2, 1];

export function Fretboard({ positions = [], markers, ariaLabel = "Guitar fretboard hint" }: FretboardProps) {
  const displayMarkers: readonly FretboardMarker[] = markers ?? positions.map((position) => ({ ...position, role: "target" as const }));
  const registerAware = markers?.some((marker) =>
    marker.role === "source" || marker.role === "exact-target" || marker.midi !== undefined,
  ) ?? false;
  const hasSourceMarker = displayMarkers.some((marker) => marker.role === "source");
  const hasExactTargetMarker = displayMarkers.some((marker) => marker.role === "exact-target");
  const hasContextMarker = displayMarkers.some((marker) => marker.role === "context");
  const width = 1080;
  const height = 340;
  const left = 58;
  const right = 28;
  const top = 54;
  const bottom = 40;
  const fretWidth = (width - left - right) / 12;
  const stringHeight = (height - top - bottom) / 5;

  return (
    <div className="fretboard-wrap">
      <svg
        className="fretboard"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={ariaLabel}
      >
        <title>{ariaLabel}</title>
        <desc>Standard tuned guitar strings 6 through 1 with frets 0 through 12.</desc>
        <rect x={left} y={top - 12} width={width - left - right} height={height - top - bottom + 24} rx="14" className="fretboard-wood" />
        {FRETS.map((fret) => {
          const x = fret === 0 ? left : left + fret * fretWidth;
          return (
            <g key={fret}>
              <line
                x1={x}
                y1={top - 8}
                x2={x}
                y2={height - bottom + 8}
                className={fret === 0 ? "fret nut" : "fret"}
              />
              <text x={fret === 0 ? x - 21 : x - fretWidth / 2} y={height - 8} className="fret-label">
                {fret}
              </text>
            </g>
          );
        })}
        {STRINGS.map((string, index) => {
          const y = top + index * stringHeight;
          return (
            <g key={string}>
              <line x1={left} y1={y} x2={width - right} y2={y} className="string" />
              <text x={14} y={y + 5} className="string-label">
                {string}
              </text>
            </g>
          );
        })}
        {displayMarkers.map((marker, index) => {
          const y = top + (6 - marker.string) * stringHeight;
          const x = marker.fret === 0 ? left - 2 : left + (marker.fret - 0.5) * fretWidth;
          const key = `${marker.role}-${marker.string}-${marker.fret}-${marker.label ?? ""}-${index}`;
          const roleLabel = markerRoleLabel(marker.role);
          const markerLabel = marker.label ?? markerLabelForRole(marker.role);
          const ariaDescription = marker.accessibleLabel ?? [
            roleLabel,
            marker.label ? `degree ${marker.label}` : null,
            marker.midi === undefined ? null : `MIDI ${marker.midi}`,
            `string ${marker.string}`,
            `fret ${marker.fret}`,
          ].filter(Boolean).join(", ");
          return (
            <g key={key} role="img" aria-label={ariaDescription} className={`fretboard-marker marker-${marker.role}`}>
              {marker.role === "exact-target" ? (
                <rect
                  x={x - 16}
                  y={y - 16}
                  width="32"
                  height="32"
                  rx="5"
                  transform={`rotate(45 ${x} ${y})`}
                  className="target-marker-shape"
                />
              ) : marker.role === "context" ? (
                <path d={`M ${x} ${y - 15} L ${x + 15} ${y} L ${x} ${y + 15} L ${x - 15} ${y} Z`} className="context-marker-shape" />
              ) : (
                <circle
                  cx={x}
                  cy={y}
                  r={marker.fret === 0 ? 15 : 17}
                  className="target-marker-shape"
                />
              )}
              <text x={x} y={y + 5} textAnchor="middle" className="marker-label" aria-hidden="true">
                {markerLabel}
              </text>
            </g>
          );
        })}
        {displayMarkers.length > 0 && (
          <text x={width - 190} y={28} className="hint-caption">
            {registerAware ? "Register-aware map" : markers ? "Degree map" : "All target positions"}
          </text>
        )}
      </svg>
      <div className="fretboard-legend" aria-label="Fretboard marker key">
        {registerAware ? (
          <>
            {hasSourceMarker && <span><b aria-hidden="true">S</b> Source pitch</span>}
            {hasExactTargetMarker && <span><b aria-hidden="true">T</b> Exact target register</span>}
            {hasContextMarker && <span><b aria-hidden="true">◇</b> Context chord tone</span>}
          </>
        ) : markers ? (
          <span>Chord-tone degrees · frets 0–12</span>
        ) : (
          <span>Target pitch-class positions · frets 0–12</span>
        )}
      </div>
      {displayMarkers.length > 0 && (
        <ul className="visually-hidden">
          {displayMarkers.map((marker, index) => (
            <li key={`${marker.role}-${marker.string}-${marker.fret}-${index}`}>
              {marker.accessibleLabel ?? `${markerRoleLabel(marker.role)} on string ${marker.string}, fret ${marker.fret}`}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function markerRoleLabel(role: FretboardMarkerRole): string {
  switch (role) {
    case "source":
      return "Source position";
    case "exact-target":
      return "Exact target position";
    case "context":
      return "Context chord-tone position";
    case "target":
      return "Target position";
  }
}

function markerLabelForRole(role: FretboardMarkerRole): string {
  switch (role) {
    case "source":
      return "S";
    case "exact-target":
      return "T";
    case "context":
      return "○";
    case "target":
      return "T";
  }
}

export type ExactFretboardMarker = FretboardMarker & MidiFretboardPosition;
