import type { GateRoleKey } from './roles';

/**
 * Geometry of the gate-level circuit, as data.
 *
 * Coordinates inside a stage are LOCAL to that stage's top-left corner. Gates
 * are 44 x 30; a gate's input pins are on its left edge (at 8 and 22 from the
 * top) and its output pin is on the right edge, halfway down. Because every
 * wire is a list of points that starts or ends exactly on a pin, the drawing
 * can be checked against the engine's netlist (see circuitLayout.test.ts).
 */

export type Point = readonly [number, number];

export const GATE_W = 44;
export const GATE_H = 30;

export const STAGE_W = 300;
export const STAGE_H = 274;
export const STAGE_GAP = 14;
export const STAGES_PER_ROW = 4;
export const MARGIN_X = 28;
export const ROW_TOP: readonly [number, number] = [44, 382];
export const VIEW_WIDTH = 1326;
export const VIEW_HEIGHT = 680;

/** Row-level SUB bus sits this far below the top of a stage. */
export const SUB_BUS_Y = 66;
/** The carry line enters and leaves a stage at this height. */
export const CARRY_Y = 258;

export const GATE_ORIGIN: Readonly<Record<GateRoleKey, Point>> = {
  xor_b: [44, 28],
  xor_p: [108, 88],
  and_g: [108, 154],
  xor_sum: [184, 95],
  and_h: [184, 206],
  or_cout: [246, 180],
};

export function inputPin(role: GateRoleKey, pin: number): Point {
  const [x, y] = GATE_ORIGIN[role];
  return [x, y + (pin === 0 ? 8 : 22)];
}

export function outputPin(role: GateRoleKey): Point {
  const [x, y] = GATE_ORIGIN[role];
  return [x + GATE_W, y + GATE_H / 2];
}

export type WireKey = 'B' | 'sub' | 'bcond' | 'a' | 'p' | 'g' | 'h' | 'cin' | 'sum' | 'cout';

export type WireSource =
  | { readonly input: 'B' | 'SUB' | 'a' | 'cin' }
  | { readonly gate: GateRoleKey };

export interface PinRef {
  readonly gate: GateRoleKey;
  readonly pin: 0 | 1;
}

export interface WireDef {
  readonly key: WireKey;
  readonly source: WireSource;
  /** Gate input pins this wire feeds. Empty for the adder's outputs. */
  readonly sinks: readonly PinRef[];
  readonly paths: readonly (readonly Point[])[];
  /** Dots where a branch leaves a wire. */
  readonly junctions: readonly Point[];
  /** Carry wires are drawn heavier. */
  readonly carry?: boolean;
}

export const STAGE_WIRES: readonly WireDef[] = [
  {
    key: 'B',
    source: { input: 'B' },
    sinks: [{ gate: 'xor_b', pin: 0 }],
    paths: [[[6, 36], [44, 36]]],
    junctions: [],
  },
  {
    key: 'sub',
    source: { input: 'SUB' },
    sinks: [{ gate: 'xor_b', pin: 1 }],
    paths: [[[30, SUB_BUS_Y], [30, 50], [44, 50]]],
    junctions: [[30, SUB_BUS_Y]],
  },
  {
    key: 'bcond',
    source: { gate: 'xor_b' },
    sinks: [
      { gate: 'xor_p', pin: 1 },
      { gate: 'and_g', pin: 1 },
    ],
    paths: [
      [[88, 43], [96, 43], [96, 176], [108, 176]],
      [[96, 110], [108, 110]],
    ],
    junctions: [[96, 110]],
  },
  {
    key: 'a',
    source: { input: 'a' },
    sinks: [
      { gate: 'xor_p', pin: 0 },
      { gate: 'and_g', pin: 0 },
    ],
    paths: [
      [[6, 96], [108, 96]],
      [[82, 96], [82, 162], [108, 162]],
    ],
    junctions: [[82, 96]],
  },
  {
    key: 'p',
    source: { gate: 'xor_p' },
    sinks: [
      { gate: 'xor_sum', pin: 0 },
      { gate: 'and_h', pin: 0 },
    ],
    paths: [
      [[152, 103], [184, 103]],
      [[162, 103], [162, 214], [184, 214]],
    ],
    junctions: [[162, 103]],
  },
  {
    key: 'g',
    source: { gate: 'and_g' },
    sinks: [{ gate: 'or_cout', pin: 0 }],
    paths: [[[152, 169], [232, 169], [232, 188], [246, 188]]],
    junctions: [],
  },
  {
    key: 'h',
    source: { gate: 'and_h' },
    sinks: [{ gate: 'or_cout', pin: 1 }],
    paths: [[[228, 221], [238, 221], [238, 202], [246, 202]]],
    junctions: [],
  },
  {
    key: 'cin',
    source: { input: 'cin' },
    sinks: [
      { gate: 'xor_sum', pin: 1 },
      { gate: 'and_h', pin: 1 },
    ],
    paths: [
      [[0, CARRY_Y], [172, CARRY_Y], [172, 117], [184, 117]],
      [[172, 228], [184, 228]],
    ],
    junctions: [[172, 228]],
    carry: true,
  },
  {
    key: 'sum',
    source: { gate: 'xor_sum' },
    sinks: [],
    paths: [[[228, 110], [274, 110]]],
    junctions: [],
  },
  {
    key: 'cout',
    source: { gate: 'or_cout' },
    sinks: [],
    paths: [[[290, 195], [STAGE_W - 4, 195], [STAGE_W - 4, CARRY_Y]]],
    junctions: [],
    carry: true,
  },
];

export interface BadgeDef {
  readonly wire: WireKey;
  readonly at: Point;
  readonly labelAt: Point;
  readonly anchor: 'start' | 'middle' | 'end';
}

/** Where each wire's value badge and name label sit, local to a stage. */
export const BADGES: readonly BadgeDef[] = [
  { wire: 'B', at: [22, 36], labelAt: [22, 25], anchor: 'middle' },
  { wire: 'bcond', at: [96, 78], labelAt: [106, 81], anchor: 'start' },
  { wire: 'a', at: [22, 96], labelAt: [22, 85], anchor: 'middle' },
  { wire: 'p', at: [172, 103], labelAt: [172, 92], anchor: 'middle' },
  { wire: 'g', at: [200, 169], labelAt: [200, 158], anchor: 'middle' },
  { wire: 'h', at: [238, 211], labelAt: [238, 233], anchor: 'middle' },
  { wire: 'cin', at: [44, CARRY_Y], labelAt: [44, CARRY_Y - 11], anchor: 'middle' },
  { wire: 'sum', at: [252, 110], labelAt: [252, 99], anchor: 'middle' },
];

export function stageOrigin(bit: number): Point {
  const row = Math.floor(bit / STAGES_PER_ROW);
  const col = bit % STAGES_PER_ROW;
  return [MARGIN_X + col * (STAGE_W + STAGE_GAP), ROW_TOP[row]];
}

/* ---------- carry links between stages and the SUB bus (absolute coordinates) ---------- */

export interface CarryLink {
  readonly paths: readonly (readonly Point[])[];
  readonly badge: Point;
  readonly labelAt: Point;
  readonly caption?: { readonly text: string; readonly at: Point; readonly anchor: 'start' | 'end' | 'middle' };
}

const WRAP_CHANNEL_Y = ROW_TOP[0] + STAGE_H + 32;
const WRAP_X = 18;

/** The wire that carries the output of stage `bit` on to stage bit + 1 (or out of the adder for bit 7). */
export function carryLink(bit: number): CarryLink {
  const [sx, sy] = stageOrigin(bit);
  const start: Point = [sx + STAGE_W - 4, sy + CARRY_Y];
  if (bit === STAGES_PER_ROW - 1) {
    const [nx, ny] = stageOrigin(bit + 1);
    return {
      paths: [[start, [start[0], WRAP_CHANNEL_Y], [WRAP_X, WRAP_CHANNEL_Y], [WRAP_X, ny + CARRY_Y], [nx, ny + CARRY_Y]]],
      badge: [520, WRAP_CHANNEL_Y],
      labelAt: [520, WRAP_CHANNEL_Y - 11],
      caption: { text: 'the carry continues in the second row', at: [520, WRAP_CHANNEL_Y + 18], anchor: 'middle' },
    };
  }
  if (bit === 7) {
    const end: Point = [VIEW_WIDTH - 10, start[1]];
    return {
      paths: [[start, end]],
      badge: [VIEW_WIDTH - 34, start[1]],
      labelAt: [VIEW_WIDTH - 34, start[1] - 11],
      caption: { text: 'carry out', at: [VIEW_WIDTH - 34, start[1] + 20], anchor: 'middle' },
    };
  }
  const [nx] = stageOrigin(bit + 1);
  return {
    paths: [[start, [nx, start[1]]]],
    badge: [(start[0] + nx) / 2, start[1]],
    labelAt: [(start[0] + nx) / 2, start[1] - 11],
  };
}

/** The SUB control line: a vertical trunk on the left and one bus per row, tapping into every stage. */
export const SUB_TRUNK_X = 8;

export function subBusPaths(): readonly (readonly Point[])[] {
  const lastCol = STAGES_PER_ROW - 1;
  const lastTap = stageOrigin(lastCol)[0] + 30;
  const [row1, row2] = ROW_TOP;
  return [
    [[SUB_TRUNK_X, 19], [SUB_TRUNK_X, row2 + SUB_BUS_Y]],
    [[SUB_TRUNK_X, row1 + SUB_BUS_Y], [lastTap, row1 + SUB_BUS_Y]],
    [[SUB_TRUNK_X, row2 + SUB_BUS_Y], [lastTap, row2 + SUB_BUS_Y]],
    // carry-in of bit 0 is the SUB signal
    [[SUB_TRUNK_X, row1 + CARRY_Y], [MARGIN_X, row1 + CARRY_Y]],
  ];
}

export function subBusJunctions(): readonly Point[] {
  const [row1, row2] = ROW_TOP;
  return [
    [SUB_TRUNK_X, row1 + SUB_BUS_Y],
    [SUB_TRUNK_X, row1 + CARRY_Y],
    [SUB_TRUNK_X, row2 + SUB_BUS_Y],
  ];
}
