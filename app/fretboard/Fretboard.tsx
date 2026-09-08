import type { FretboardPosition } from "../music";

interface FretboardProps {
  readonly positions: readonly FretboardPosition[];
  readonly ariaLabel?: string;
}

const FRETS = Array.from({ length: 13 }, (_, index) => index);
const STRINGS = [6, 5, 4, 3, 2, 1];

export function Fretboard({ positions, ariaLabel = "Guitar fretboard hint" }: FretboardProps) {
  const positionKey = (position: FretboardPosition) => `${position.string}-${position.fret}`;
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
        {positions.map((position) => {
          const y = top + (6 - position.string) * stringHeight;
          const x =
            position.fret === 0 ? left - 2 : left + (position.fret - 0.5) * fretWidth;
          return (
            <circle
              key={positionKey(position)}
              cx={x}
              cy={y}
              r={position.fret === 0 ? 15 : 17}
              className="target-marker"
              role="img"
              aria-label={`Target position: string ${position.string}, fret ${position.fret}`}
            />
          );
        })}
        {positions.length > 0 && (
          <text x={width - 190} y={28} className="hint-caption">
            All target positions
          </text>
        )}
      </svg>
    </div>
  );
}
