/** Areas 1-3: logic gates, half/full adder truth tables, ripple-carry wiring. */
import { describe, expect, it } from 'vitest';
import {
  aluUnsigned, and, evaluateGate, fullAdder, halfAdder, not, or, rippleCarryAdder, xor,
  type Bit, type GateType,
} from '../../engine';
import { bits, netlistErrors, num, OPS, rng } from './oracle';

describe('1. logic gates', () => {
  it.each([
    [0, 0, 0, 0, 0],
    [0, 1, 0, 1, 1],
    [1, 0, 0, 1, 1],
    [1, 1, 1, 1, 0],
  ] as const)('a=%i b=%i gives AND=%i OR=%i XOR=%i', (a, b, andOut, orOut, xorOut) => {
    expect([and(a, b), or(a, b), xor(a, b)]).toEqual([andOut, orOut, xorOut]);
    expect([evaluateGate('AND', [a, b]), evaluateGate('OR', [a, b]), evaluateGate('XOR', [a, b])]).toEqual([andOut, orOut, xorOut]);
  });

  it('NOT inverts', () => {
    expect([not(0), not(1), evaluateGate('NOT', [0]), evaluateGate('NOT', [1])]).toEqual([1, 0, 1, 0]);
  });

  it.each([2, -1, 0.5, NaN, '1', true, null, undefined])('every gate rejects %s as a bit', (bad) => {
    const x = bad as Bit;
    for (const call of [() => and(x, 0), () => and(0, x), () => or(x, 0), () => or(0, x), () => xor(x, 0), () => xor(0, x), () => not(x)]) {
      expect(call).toThrow(TypeError);
    }
  });

  it('rejects a wrong pin count and unknown gate types', () => {
    expect(() => evaluateGate('AND', [1])).toThrow(RangeError);
    expect(() => evaluateGate('NOT', [1, 0])).toThrow(RangeError);
    for (const type of ['NAND', 'toString', '']) expect(() => evaluateGate(type as GateType, [1, 1])).toThrow(RangeError);
  });
});

describe('2. adders', () => {
  it.each([
    [0, 0, 0, 0], [0, 1, 1, 0], [1, 0, 1, 0], [1, 1, 0, 1],
  ] as const)('half adder %i+%i: sum=%i carry=%i', (a, b, sum, carry) => {
    const r = halfAdder(a, b);
    expect([r.sum.value, r.carry.value]).toEqual([sum, carry]);
  });

  it.each([
    // a b cin | sum cout
    [0, 0, 0, 0, 0],
    [0, 0, 1, 1, 0],
    [0, 1, 0, 1, 0],
    [0, 1, 1, 0, 1],
    [1, 0, 0, 1, 0],
    [1, 0, 1, 0, 1],
    [1, 1, 0, 0, 1],
    [1, 1, 1, 1, 1],
  ] as const)('full adder %i+%i+%i: sum=%i cout=%i', (a, b, cin, sum, cout) => {
    const r = fullAdder(a, b, cin);
    expect([r.sum.value, r.cout.value]).toEqual([sum, cout]);
    expect(r.gates.map((g) => g.type)).toEqual(['XOR', 'AND', 'XOR', 'AND', 'OR']);
    expect(netlistErrors(r.gates, [r.inputs.a, r.inputs.b, r.inputs.cin])).toEqual([]);
    // generate and propagate-carry can never both be 1, so the final OR never merges two carries
    expect(r.g.value === 1 && r.h.value === 1).toBe(false);
  });
});

describe('3. ripple-carry connections', () => {
  it('each stage carry-out IS the next stage carry-in, and the next stage gates read that net', () => {
    const r = rippleCarryAdder(bits(255), bits(1), 0);
    for (let i = 0; i < 7; i += 1) {
      const next = r.stages[i + 1];
      expect(next.inputs.cin.net).toBe(r.stages[i].cout.net);
      for (const role of ['xor_sum', 'and_h']) {
        const gate = next.gates.find((g) => g.gateId.endsWith(role))!;
        expect(gate.inputs[1].net).toBe(r.stages[i].cout.net);
      }
    }
    expect(r.carries[0]).toBe(r.inputs.cin);
    expect(r.carryOut).toBe(r.stages[7].cout);
  });

  it('every a, b and cin (131,072 cases): sum, carry out and all nine carries', () => {
    const failures: string[] = [];
    for (let a = 0; a < 256; a += 1) {
      for (let b = 0; b < 256; b += 1) {
        for (const cin of [0, 1] as const) {
          const r = rippleCarryAdder(bits(a), bits(b), cin);
          const sumOk = num(r.sum) + 256 * r.carryOut.value === a + b + cin;
          const carriesOk = r.carries.every((c, k) => c.value === ((a % 2 ** k) + (b % 2 ** k) + cin >= 2 ** k ? 1 : 0));
          if (!sumOk || !carriesOk) failures.push(`${a}+${b}+${cin}`);
        }
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  }, 120_000);

  it.each(OPS)('whole ALU netlist is coherent for %s (200 random operand pairs)', (op) => {
    const next = rng(7);
    for (let n = 0; n < 200; n += 1) {
      const r = aluUnsigned(next(256), next(256), op);
      const inputs = [...r.inputs.a, ...r.inputs.b, ...r.inputs.opcode, r.inputs.zero];
      expect(netlistErrors(r.gates, inputs)).toEqual([]);
      expect(r.gates).toHaveLength(215);
    }
  });
});
