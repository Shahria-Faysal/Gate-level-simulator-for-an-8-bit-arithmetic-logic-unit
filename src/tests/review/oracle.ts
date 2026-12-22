/**
 * Independent oracle for the review tests. It shares no code with
 * ../reference.ts or with the engine: flags are stated from their definitions.
 */
import type { AluOperation, Bit, GateEvaluation, GateType, Signal } from '../../engine';

export const OPS: readonly AluOperation[] = ['ADD', 'SUB', 'AND', 'OR', 'XOR', 'NOT', 'SHL', 'SHR'];

export const bit = (value: number, i: number): Bit => (Math.floor(value / 2 ** i) % 2 === 1 ? 1 : 0);
export const bits = (value: number, width = 8): Bit[] => Array.from({ length: width }, (_u, i) => bit(value, i));
export const num = (signals: readonly Signal[]): number =>
  signals.reduce((total, s, i) => total + s.value * 2 ** i, 0);
const signed = (v: number) => (v > 127 ? v - 256 : v);
const flag = (b: boolean): Bit => (b ? 1 : 0);

export function expected(a: number, b: number, op: AluOperation) {
  const result = {
    ADD: (a + b) % 256,
    SUB: (a - b + 256) % 256,
    AND: a & b,
    OR: a | b,
    XOR: a ^ b,
    NOT: 255 - a,
    SHL: (a * 2) % 256,
    SHR: Math.floor(a / 2),
  }[op];
  const exact = op === 'ADD' ? signed(a) + signed(b) : signed(a) - signed(b);
  return {
    result,
    // ADD: unsigned overflow. SUB: "no borrow". Shifts: the bit pushed out.
    carry: flag(
      op === 'ADD' ? a + b > 255 : op === 'SUB' ? a >= b : op === 'SHL' ? a > 127 : op === 'SHR' ? a % 2 === 1 : false,
    ),
    zero: flag(result === 0),
    sign: flag(result > 127),
    overflow: flag((op === 'ADD' || op === 'SUB') && (exact > 127 || exact < -128)),
  };
}

export const TRUTH: Record<GateType, (i: readonly Bit[]) => Bit> = {
  AND: ([a, b]) => flag(a === 1 && b === 1),
  OR: ([a, b]) => flag(a === 1 || b === 1),
  XOR: ([a, b]) => flag(a !== b),
  NOT: ([a]) => flag(a === 0),
};

/** Returns every violation of "one driver per wire, inputs driven first, output obeys the truth table". */
export function netlistErrors(gates: readonly GateEvaluation[], inputs: readonly Signal[]): string[] {
  const wires = new Map<string, Bit>(inputs.map((s) => [s.net, s.value]));
  const errors: string[] = [];
  for (const gate of gates) {
    for (const pin of gate.inputs) {
      if (wires.get(pin.net) !== pin.value) errors.push(`${gate.gateId}: pin ${pin.net} undriven or stale`);
    }
    if (TRUTH[gate.type](gate.inputs.map((p) => p.value)) !== gate.output.value) errors.push(`${gate.gateId}: wrong output`);
    if (wires.has(gate.output.net)) errors.push(`${gate.output.net}: two drivers`);
    wires.set(gate.output.net, gate.output.value);
  }
  return errors;
}

/** Deterministic pseudo-random integers, so a failure can be reproduced. */
export function rng(seed: number) {
  let state = seed;
  return (limit: number) => {
    state = (state * 48271) % 2147483647;
    return state % limit;
  };
}

export const EDGES = [0, 1, 2, 3, 15, 16, 63, 64, 85, 126, 127, 128, 129, 170, 191, 192, 253, 254, 255];
