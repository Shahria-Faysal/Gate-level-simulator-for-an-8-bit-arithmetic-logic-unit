import { describe, expect, it } from 'vitest';
import {
  GATE_ARITY,
  and,
  assertBit,
  evaluateGate,
  isBit,
  not,
  or,
  traceGate,
  xor,
} from '../engine';
import type { Bit, GateType, Signal } from '../engine';

/*
 * Expected values are written out by hand, row by row, straight from the
 * textbook truth tables. They are NOT computed with operators, so the test
 * does not share any logic with the implementation.
 */
const TWO_INPUT_TABLES: Record<'AND' | 'OR' | 'XOR', [Bit, Bit, Bit][]> = {
  //          a  b  out
  AND: [[0, 0, 0], [0, 1, 0], [1, 0, 0], [1, 1, 1]],
  OR: [[0, 0, 0], [0, 1, 1], [1, 0, 1], [1, 1, 1]],
  XOR: [[0, 0, 0], [0, 1, 1], [1, 0, 1], [1, 1, 0]],
};

const NOT_TABLE: [Bit, Bit][] = [
  [0, 1],
  [1, 0],
];

const FUNCTIONS = { AND: and, OR: or, XOR: xor } as const;

describe('primitive gate functions', () => {
  for (const type of ['AND', 'OR', 'XOR'] as const) {
    describe(type, () => {
      it.each(TWO_INPUT_TABLES[type])('%i %i -> %i', (a, b, expected) => {
        expect(FUNCTIONS[type](a, b)).toBe(expected);
      });
    });
  }

  describe('NOT', () => {
    it.each(NOT_TABLE)('%i -> %i', (a, expected) => {
      expect(not(a)).toBe(expected);
    });
  });
});

describe('evaluateGate (generic dispatch)', () => {
  for (const type of ['AND', 'OR', 'XOR'] as const) {
    it.each(TWO_INPUT_TABLES[type])(`${type}: %i %i -> %i`, (a, b, expected) => {
      expect(evaluateGate(type, [a, b])).toBe(expected);
    });
  }

  it.each(NOT_TABLE)('NOT: %i -> %i', (a, expected) => {
    expect(evaluateGate('NOT', [a])).toBe(expected);
  });

  it('declares the correct arity for every gate', () => {
    expect(GATE_ARITY).toEqual({ AND: 2, OR: 2, XOR: 2, NOT: 1 });
  });

  it.each([
    ['AND', [1]],
    ['OR', [1, 0, 1]],
    ['XOR', []],
    ['NOT', [1, 0]],
  ] as [GateType, Bit[]][])('%s rejects a wrong number of inputs: %j', (type, inputs) => {
    expect(() => evaluateGate(type, inputs)).toThrow(RangeError);
  });

  it('rejects an unknown gate type', () => {
    expect(() => evaluateGate('NAND' as GateType, [0, 1])).toThrow(RangeError);
  });
});

describe('input validation', () => {
  const NOT_BITS: unknown[] = [2, -1, 0.5, NaN, '1', '0', true, false, null, undefined, [], {}];

  it('isBit accepts only the numbers 0 and 1', () => {
    expect(isBit(0)).toBe(true);
    expect(isBit(1)).toBe(true);
    for (const value of NOT_BITS) expect(isBit(value)).toBe(false);
  });

  it('assertBit throws a TypeError naming the offending input', () => {
    expect(() => assertBit(2, 'my input')).toThrow(TypeError);
    expect(() => assertBit(2, 'my input')).toThrow(/my input/);
    expect(() => assertBit(1, 'my input')).not.toThrow();
  });

  it('every gate function rejects non-bit inputs', () => {
    for (const value of NOT_BITS) {
      const bad = value as Bit;
      expect(() => and(bad, 0)).toThrow(TypeError);
      expect(() => and(0, bad)).toThrow(TypeError);
      expect(() => or(bad, 0)).toThrow(TypeError);
      expect(() => or(0, bad)).toThrow(TypeError);
      expect(() => xor(bad, 0)).toThrow(TypeError);
      expect(() => xor(0, bad)).toThrow(TypeError);
      expect(() => not(bad)).toThrow(TypeError);
    }
  });
});

describe('traceGate', () => {
  const a: Signal = { net: 'wireA', value: 1 };
  const b: Signal = { net: 'wireB', value: 0 };

  it('records gate id, type, the exact input signals and the output signal', () => {
    const evaluation = traceGate('g1', 'XOR', [a, b], 'wireOut');
    expect(evaluation.gateId).toBe('g1');
    expect(evaluation.type).toBe('XOR');
    expect(evaluation.inputs).toEqual([a, b]);
    expect(evaluation.output).toEqual({ net: 'wireOut', value: 1 });
  });

  it('computes the output with the same truth table as evaluateGate, for every gate and input', () => {
    for (const type of ['AND', 'OR', 'XOR'] as const) {
      for (const [x, y, expected] of TWO_INPUT_TABLES[type]) {
        const result = traceGate('g', type, [
          { net: 'x', value: x },
          { net: 'y', value: y },
        ], 'out');
        expect(result.output.value).toBe(expected);
      }
    }
    for (const [x, expected] of NOT_TABLE) {
      const result = traceGate('g', 'NOT', [{ net: 'x', value: x }], 'out');
      expect(result.output.value).toBe(expected);
    }
  });

  it('rejects a wrong pin count', () => {
    expect(() => traceGate('g', 'NOT', [a, b], 'out')).toThrow(RangeError);
  });
});
