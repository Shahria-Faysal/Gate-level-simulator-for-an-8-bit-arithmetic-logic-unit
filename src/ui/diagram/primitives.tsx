import type { ReactNode } from 'react';
import type { SignalState } from '../../state/timeline';

/** Glyph for a bit: its value, or a dot while the wire has not been evaluated. */
const GLYPH: Record<string, string> = { '0': '0', '1': '1', X: '\u00b7' };

export type Point = readonly [number, number];
export type Tone = 'static' | 'pending' | 'ready' | 'selected' | 'high' | 'low';
export type BlockStatus = 'pending' | 'active' | 'done' | 'static';

export const CELL = 15;
export const CELL_GAP = 2;
export const CELL_HEIGHT = 18;

export function stripWidth(count: number): number {
  return count * CELL + (count - 1) * CELL_GAP;
}

interface BitStripProps {
  x: number;
  y: number;
  /** Most significant bit first, as binary is written. */
  states: readonly SignalState[];
  testId?: string;
}

/**
 * A row of bit cells. `data-bits` carries the same bits as text ("0001X..."),
 * which keeps the picture inspectable and testable.
 */
export function BitStrip({ x, y, states, testId }: BitStripProps) {
  return (
    <g data-testid={testId} data-bits={states.join('')}>
      {states.map((state, i) => {
        const cellX = x + i * (CELL + CELL_GAP);
        return (
          <g key={i}>
            <rect className="cell" data-state={state} x={cellX} y={y} width={CELL} height={CELL_HEIGHT} rx={1.5} />
            <text className="cell-text" data-state={state} x={cellX + CELL / 2} y={y + CELL_HEIGHT / 2 + 3.5}>
              {GLYPH[String(state)]}
            </text>
          </g>
        );
      })}
    </g>
  );
}

interface BlockProps {
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  note?: string;
  status: BlockStatus;
  playing: boolean;
  testId: string;
  children?: ReactNode;
}

/** A functional block: outline coloured by its stage, a title bar and a status dot. */
export function Block({ x, y, width, height, title, note, status, playing, testId, children }: BlockProps) {
  return (
    <g data-testid={testId} data-status={status}>
      <rect
        className="block"
        data-status={status}
        data-playing={playing && status === 'active'}
        x={x}
        y={y}
        width={width}
        height={height}
        rx={2}
      />
      <rect className="block-head" x={x + 1} y={y + 1} width={width - 2} height={19} />
      <circle className="status-dot" data-status={status} cx={x + 11} cy={y + 10.5} r={3.5} />
      <text className="title" x={x + 22} y={y + 14.5}>
        {title}
      </text>
      {note && (
        <text className="note" x={x + width - 10} y={y + 14} textAnchor="end">
          {note}
        </text>
      )}
      {children}
    </g>
  );
}

export function Wire({ points, tone }: { points: readonly Point[]; tone: Tone }) {
  const path = points.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px} ${py}`).join(' ');
  return <path className="wire" data-tone={tone} d={path} />;
}

export function Junction({ x, y, tone = 'static' }: { x: number; y: number; tone?: Tone }) {
  return <circle className="junction" data-tone={tone} cx={x} cy={y} r={2.4} />;
}

interface LampProps {
  cx: number;
  cy: number;
  state: SignalState | 'sel';
  testId?: string;
  label?: string;
}

export function Lamp({ cx, cy, state, testId, label }: LampProps) {
  return (
    <circle className="lamp" data-state={state} data-testid={testId} cx={cx} cy={cy} r={5}>
      {label && <title>{label}</title>}
    </circle>
  );
}

interface MarkerProps {
  cx: number;
  cy: number;
  state: SignalState;
  testId?: string;
  label: string;
}

/** A small round tag on a wire showing its value; used for the carry chain. */
export function Marker({ cx, cy, state, testId, label }: MarkerProps) {
  return (
    <g data-testid={testId} data-bit={state}>
      <title>{label}</title>
      <circle className="cell" data-state={state} cx={cx} cy={cy} r={6.5} />
      <text className="cell-text" data-state={state} x={cx} y={cy + 3.5}>
        {GLYPH[String(state)]}
      </text>
    </g>
  );
}
