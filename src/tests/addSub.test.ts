import { describe, expect, it } from 'vitest';
import {
  addSub,
  addSubUnsigned,
  bitsToBinaryString,
  bitsToSigned,
  bitsToUnsigned,
  numberToBits,
  signalValues,
} from '../engine';
import type { AddSubOperation, AddSubResult, Bit } from '../engine';
import { expectConsistentTrace } from './helpers';
import { referenceAddSub } from './reference';

/** Everything a UI would show about a finished operation. */
function summarize(r: AddSubResult) {
  const bits = signalValues(r.result);
  return {
    unsigned: bitsToUnsigned(bits),
    signed: bitsToSigned(bits),
    binary: bitsToBinaryString(bits),
    C: r.flags.carry.value,
    Z: r.flags.zero.value,
    S: r.flags.sign.value,
    V: r.flags.overflow.value,
    borrow: r.borrow.value,
  };
}

const run = (a: number, b: number, op: AddSubOperation) => summarize(addSubUnsigned(a, b, op));

describe('addSub: the five required cases', () => {
  it('13 + 5 = 18', () => {
    expect(run(13, 5, 'ADD')).toEqual({
      unsigned: 18, signed: 18, binary: '00010010', C: 0, Z: 0, S: 0, V: 0, borrow: 0,
    });
  });

  it('255 + 1 = 0 with carry out (signed: -1 + 1 = 0, so NO signed overflow)', () => {
    expect(run(255, 1, 'ADD')).toEqual({
      unsigned: 0, signed: 0, binary: '00000000', C: 1, Z: 1, S: 0, V: 0, borrow: 0,
    });
  });

  it('127 + 1 = 128, which is -128 signed, with signed overflow and NO carry', () => {
    expect(run(127, 1, 'ADD')).toEqual({
      unsigned: 128, signed: -128, binary: '10000000', C: 0, Z: 0, S: 1, V: 1, borrow: 0,
    });
  });

  it('13 - 5 = 8 (carry = 1 means NO borrow)', () => {
    expect(run(13, 5, 'SUB')).toEqual({
      unsigned: 8, signed: 8, binary: '00001000', C: 1, Z: 0, S: 0, V: 0, borrow: 0,
    });
  });

  it('0 - 1 = 255 with unsigned borrow (carry = 0 means a borrow happened)', () => {
    expect(run(0, 1, 'SUB')).toEqual({
      unsigned: 255, signed: -1, binary: '11111111', C: 0, Z: 0, S: 1, V: 0, borrow: 1,
    });
  });
});

describe('addSub: edge cases', () => {
  // [a, b, op, unsigned, signed, C, Z, S, V, borrow]
  it.each([
    [0, 0, 'ADD', 0, 0, 0, 1, 0, 0, 0],
    [255, 255, 'ADD', 254, -2, 1, 0, 1, 0, 0],
    [128, 128, 'ADD', 0, 0, 1, 1, 0, 1, 0], // zero AND overflow at once
    [100, 100, 'ADD', 200, -56, 0, 0, 1, 1, 0], // positive + positive = "negative"
    [200, 100, 'ADD', 44, 44, 1, 0, 0, 0, 0], // unsigned carry, no signed overflow
    [0, 0, 'SUB', 0, 0, 1, 1, 0, 0, 0],
    [5, 5, 'SUB', 0, 0, 1, 1, 0, 0, 0],
    [255, 255, 'SUB', 0, 0, 1, 1, 0, 0, 0],
    [1, 2, 'SUB', 255, -1, 0, 0, 1, 0, 1],
    [128, 1, 'SUB', 127, 127, 1, 0, 0, 1, 0], // -128 - 1 overflows
    [127, 255, 'SUB', 128, -128, 0, 0, 1, 1, 1], // 127 - (-1) overflows, and A < B unsigned
    [255, 0, 'SUB', 255, -1, 1, 0, 1, 0, 0],
  ] as [number, number, AddSubOperation, number, number, Bit, Bit, Bit, Bit, Bit][])(
    '%i %s %i',
    (a, b, op, unsigned, signed, C, Z, S, V, borrow) => {
      expect(run(a, b, op)).toMatchObject({ unsigned, signed, C, Z, S, V, borrow });
    },
  );
});

describe('addSub: carry versus unsigned borrow', () => {
  it('during SUB the borrow is the inverse of the carry flag', () => {
    const noBorrow = addSubUnsigned(13, 5, 'SUB');
    expect([noBorrow.flags.carry.value, noBorrow.borrow.value]).toEqual([1, 0]);

    const borrowed = addSubUnsigned(0, 1, 'SUB');
    expect([borrowed.flags.carry.value, borrowed.borrow.value]).toEqual([0, 1]);
  });

  it('during ADD there is no borrow, even when the carry is 1', () => {
    const r = addSubUnsigned(255, 1, 'ADD');
    expect(r.flags.carry.value).toBe(1);
    expect(r.borrow.value).toBe(0);
  });

  it('the carry flag is the raw carry-out wire, and sign is the MSB wire (no extra gates)', () => {
    const r = addSubUnsigned(200, 100, 'ADD');
    expect(r.flags.carry).toBe(r.carries[8]);
    expect(r.flags.carry).toBe(r.adder.carryOut);
    expect(r.flags.sign).toBe(r.result[7]);
  });
});

describe('addSub: two\'s complement subtraction (A + NOT B + 1)', () => {
  it('ADD passes B through the XOR stage unchanged and uses carry-in 0', () => {
    const r = addSubUnsigned(13, 5, 'ADD');
    expect(signalValues(r.conditionedB)).toEqual(numberToBits(5));
    expect(r.adder.carries[0].value).toBe(0);
  });

  it('SUB inverts every bit of B (5 -> 250) and uses carry-in 1', () => {
    const r = addSubUnsigned(13, 5, 'SUB');
    expect(bitsToUnsigned(signalValues(r.conditionedB))).toBe(250);
    expect(signalValues(r.conditionedB)).toEqual(numberToBits(5).map((bit) => (bit === 0 ? 1 : 0)));
    expect(r.adder.carries[0].value).toBe(1);
    expect(r.adder.carries[0].net).toBe('SUB');
  });

  it('the SUB wire fans out to the 8 conditioning gates, stage 0 and the borrow gate', () => {
    const r = addSubUnsigned(13, 5, 'SUB');
    const readers = r.gates.filter((g) => g.inputs.some((pin) => pin.net === 'SUB')).map((g) => g.gateId);
    expect(readers).toEqual([
      ...Array.from({ length: 8 }, (_s, i) => `addsub.xor_b${i}`),
      'addsub.rca.fa0.xor_sum',
      'addsub.rca.fa0.and_h',
      'addsub.and_borrow',
    ]);
  });

  it('the adder is fed the conditioned B wires, not the original B', () => {
    const r = addSubUnsigned(13, 5, 'SUB');
    expect(r.adder.inputs.b.map((s) => s.net)).toEqual(r.conditionedB.map((s) => s.net));
  });
});

describe('addSub: circuit structure', () => {
  const r = addSubUnsigned(127, 1, 'ADD');

  it('has 59 gates: 8 conditioning + 40 adder + 9 flag + 2 borrow', () => {
    expect(r.conditioning).toHaveLength(8);
    expect(r.adder.gates).toHaveLength(40);
    expect(r.gates).toHaveLength(59);
    expect(new Set(r.gates.map((g) => g.gateId)).size).toBe(59);
    expect(new Set(r.gates.map((g) => g.output.net)).size).toBe(59);
  });

  it('overflow is XOR(c7, c8): the carry into and out of the sign bit', () => {
    const gate = r.gates.find((g) => g.gateId === 'addsub.xor_overflow')!;
    expect(gate.type).toBe('XOR');
    expect(gate.inputs.map((s) => s.net)).toEqual(['addsub.rca.fa6.cout', 'addsub.rca.fa7.cout']);
    expect(gate.inputs.map((s) => s.value)).toEqual([1, 0]); // 127 + 1: carry in, none out
    expect(gate.output.value).toBe(1);
  });

  it('zero is a NOR of the 8 result bits built from a 3-level OR tree and a NOT', () => {
    const byId = new Map(r.gates.map((g) => [g.gateId, g]));
    const pins = (id: string) => byId.get(id)!.inputs.map((s) => s.net);
    expect(pins('addsub.or_01')).toEqual(['addsub.rca.fa0.sum', 'addsub.rca.fa1.sum']);
    expect(pins('addsub.or_67')).toEqual(['addsub.rca.fa6.sum', 'addsub.rca.fa7.sum']);
    expect(pins('addsub.or_0123')).toEqual(['addsub.n01', 'addsub.n23']);
    expect(pins('addsub.or_all')).toEqual(['addsub.n0123', 'addsub.n4567']);
    expect(pins('addsub.not_zero')).toEqual(['addsub.any_bit_set']);
    expect(byId.get('addsub.not_zero')!.type).toBe('NOT');
  });

  it('borrow = SUB AND NOT(carry-out)', () => {
    const byId = new Map(r.gates.map((g) => [g.gateId, g]));
    expect(byId.get('addsub.not_carry')!.inputs.map((s) => s.net)).toEqual(['addsub.rca.fa7.cout']);
    expect(byId.get('addsub.and_borrow')!.inputs.map((s) => s.net)).toEqual(['SUB', 'addsub.no_carry']);
  });

  it('every gate trace is a coherent circuit (order, wire values, single driver)', () => {
    const cases: [number, number, AddSubOperation][] = [
      [13, 5, 'ADD'], [255, 1, 'ADD'], [127, 1, 'ADD'], [13, 5, 'SUB'], [0, 1, 'SUB'],
      [128, 128, 'ADD'], [127, 255, 'SUB'], [170, 85, 'SUB'],
    ];
    for (const [a, b, op] of cases) {
      const result = addSubUnsigned(a, b, op);
      expectConsistentTrace(result.gates, [...result.inputs.a, ...result.inputs.b, result.inputs.sub]);
    }
  });

  it('supports custom ids and external net names', () => {
    const names = (p: string) => Array.from({ length: 8 }, (_s, i) => `${p}${i}`);
    const custom = addSub(numberToBits(1), numberToBits(1), 1, {
      id: 'u',
      nets: { a: names('x'), b: names('y'), sub: 'mode' },
    });
    expect(custom.operation).toBe('SUB');
    expect(custom.inputs.sub.net).toBe('mode');
    expect(custom.gates[0].gateId).toBe('u.xor_b0');
    expect(custom.gates[0].inputs.map((s) => s.net)).toEqual(['y0', 'mode']);
    expect(custom.flags.zero.net).toBe('u.zero');
  });
});

describe('addSub: input validation', () => {
  const ok = numberToBits(1);

  it('rejects bad vectors and a non-bit control', () => {
    expect(() => addSub(ok.slice(0, 4), ok, 0)).toThrow(RangeError);
    expect(() => addSub(ok, [...ok, 1], 0)).toThrow(RangeError);
    expect(() => addSub(ok, ok, 2 as Bit)).toThrow(TypeError);
  });

  it('addSubUnsigned rejects out-of-range numbers and unknown operations', () => {
    expect(() => addSubUnsigned(256, 0, 'ADD')).toThrow(RangeError);
    expect(() => addSubUnsigned(0, -1, 'SUB')).toThrow(RangeError);
    expect(() => addSubUnsigned(1.5, 0, 'ADD')).toThrow(RangeError);
    expect(() => addSubUnsigned(1, 1, 'MUL' as AddSubOperation)).toThrow(RangeError);
  });
});

describe('addSub: exhaustive check against ordinary arithmetic (test-only oracle)', () => {
  it.each(['ADD', 'SUB'] as AddSubOperation[])(
    '%s: result, carry, borrow, zero, sign and overflow for all 65,536 operand pairs',
    (op) => {
      for (let a = 0; a <= 255; a += 1) {
        for (let b = 0; b <= 255; b += 1) {
          const got = summarize(addSubUnsigned(a, b, op));
          const want = referenceAddSub(a, b, op);
          const same =
            got.unsigned === want.result &&
            got.C === want.carry &&
            got.borrow === want.borrow &&
            got.Z === want.zero &&
            got.S === want.sign &&
            got.V === want.overflow;
          if (!same) {
            throw new Error(`Mismatch for ${a} ${op} ${b}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
          }
          if (op === 'SUB' && got.borrow === got.C) {
            throw new Error(`borrow must be the inverse of carry for ${a} - ${b}`);
          }
        }
      }
    },
    60_000,
  );
});
