import type { Bit, GateEvaluation, GateType, Signal } from './types';

/**
 * Number of input pins each gate has.
 * Used to reject malformed gate evaluations at runtime.
 */
export const GATE_ARITY: Readonly<Record<GateType, number>> = {
  AND: 2,
  OR: 2,
  XOR: 2,
  NOT: 1,
};

/*
 * Truth tables, stored as data.
 *
 * A gate's output is *looked up* by indexing with its input bits, e.g.
 * AND_TABLE[a][b]. No operator (+, &, ^, ...) ever touches the bits, so the
 * gate layer contains no arithmetic or bitwise computation at all. The tables
 * ARE the definition of each gate.
 *
 * Reading a 2-input table: TABLE[a][b].
 */
type Row = readonly [Bit, Bit];
type Table2 = readonly [Row, Row];

const AND_TABLE: Table2 = [
  [0, 0], // a = 0
  [0, 1], // a = 1
];

const OR_TABLE: Table2 = [
  [0, 1], // a = 0
  [1, 1], // a = 1
];

const XOR_TABLE: Table2 = [
  [0, 1], // a = 0
  [1, 0], // a = 1
];

const NOT_TABLE: Row = [1, 0]; // NOT_TABLE[a]

/** Type guard: is this value exactly the number 0 or the number 1? */
export function isBit(value: unknown): value is Bit {
  return value === 0 || value === 1;
}

/**
 * Runtime guard for values arriving from outside the type system
 * (UI events, JSON, JavaScript callers). TypeScript already prevents most
 * bad values at compile time, but a table lookup with something like 2 or
 * "1" would silently return undefined, so we fail loudly instead.
 */
export function assertBit(value: unknown, label: string): asserts value is Bit {
  if (!isBit(value)) {
    throw new TypeError(`${label} must be the bit 0 or 1, received ${String(value)}`);
  }
}

/* ---------- The four primitive gates ---------- */

export function and(a: Bit, b: Bit): Bit {
  assertBit(a, 'AND input a');
  assertBit(b, 'AND input b');
  return AND_TABLE[a][b];
}

export function or(a: Bit, b: Bit): Bit {
  assertBit(a, 'OR input a');
  assertBit(b, 'OR input b');
  return OR_TABLE[a][b];
}

export function xor(a: Bit, b: Bit): Bit {
  assertBit(a, 'XOR input a');
  assertBit(b, 'XOR input b');
  return XOR_TABLE[a][b];
}

export function not(a: Bit): Bit {
  assertBit(a, 'NOT input a');
  return NOT_TABLE[a];
}

/**
 * Generic gate evaluation by type.
 *
 * This is what the simulation engine will call once gates come from a
 * netlist: the gate's type is data, so we need one entry point that
 * dispatches on it. It also checks the pin count, which catches wiring
 * mistakes such as feeding two signals into a NOT gate.
 */
export function evaluateGate(type: GateType, inputs: readonly Bit[]): Bit {
  const expected = GATE_ARITY[type];
  if (expected === undefined) {
    throw new RangeError(`Unknown gate type: ${String(type)}`);
  }
  if (inputs.length !== expected) {
    throw new RangeError(`${type} gate needs ${expected} input(s), received ${inputs.length}`);
  }

  switch (type) {
    case 'AND':
      return and(inputs[0], inputs[1]);
    case 'OR':
      return or(inputs[0], inputs[1]);
    case 'XOR':
      return xor(inputs[0], inputs[1]);
    case 'NOT':
      return not(inputs[0]);
  }
}

/**
 * Evaluate one gate AND record the evaluation.
 *
 * Takes input *signals* (named wires with values) and returns a
 * GateEvaluation containing the gate id, its type, the exact input signals
 * it consumed and the output signal it produced.
 *
 * Composite circuits (half adder, full adder, later the ALU) are built only
 * by calling this function and feeding one gate's `output` signal into the
 * next gate's `inputs`. The value shown in the visualisation for a wire is
 * therefore the very same value the next gate consumed. There is no second
 * calculation that could disagree.
 */
export function traceGate(
  gateId: string,
  type: GateType,
  inputs: readonly Signal[],
  outputNet: string,
): GateEvaluation {
  const value = evaluateGate(
    type,
    inputs.map((signal) => signal.value),
  );
  return { gateId, type, inputs, output: { net: outputNet, value } };
}
