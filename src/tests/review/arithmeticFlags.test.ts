/** Areas 4-6: addition, subtraction, two's complement and the C Z S V flags. */
import { describe, expect, it } from 'vitest';
import { addSubUnsigned, aluUnsigned, bitsToSigned, signalValues, type AluOperation, type AluResult } from '../../engine';
import { expected, num } from './oracle';

const observed = (r: AluResult) => ({
  result: num(r.result),
  carry: r.flags.carry.value,
  zero: r.flags.zero.value,
  sign: r.flags.sign.value,
  overflow: r.flags.overflow.value,
});

describe('4 and 6. ADD and SUB with all four flags, every operand pair', () => {
  it.each(['ADD', 'SUB'] as const)('%s: 65,536 pairs; the ALU and the addSub unit agree with the oracle', (op) => {
    const failures: string[] = [];
    for (let a = 0; a < 256; a += 1) {
      for (let b = 0; b < 256; b += 1) {
        const want = expected(a, b, op);
        const unit = addSubUnsigned(a, b, op);
        const got = observed(aluUnsigned(a, b, op));
        const unitGot = {
          result: num(unit.result), carry: unit.flags.carry.value, zero: unit.flags.zero.value,
          sign: unit.flags.sign.value, overflow: unit.flags.overflow.value,
        };
        const borrowOk = unit.borrow.value === (op === 'SUB' && a < b ? 1 : 0);
        if (JSON.stringify(got) !== JSON.stringify(want) || JSON.stringify(unitGot) !== JSON.stringify(want) || !borrowOk) {
          failures.push(`${a} ${op} ${b}`);
        }
      }
    }
    expect(failures.slice(0, 5)).toEqual([]);
  }, 300_000);
});

describe("5. two's complement", () => {
  it('SUB inverts every B bit and feeds carry-in 1; ADD passes B through with carry-in 0', () => {
    for (let b = 0; b < 256; b += 1) {
      const sub = aluUnsigned(0, b, 'SUB');
      const add = aluUnsigned(0, b, 'ADD');
      expect(num(sub.units.conditionedB)).toBe(255 - b);
      expect(sub.units.adder.carries[0].value).toBe(1);
      expect(num(add.units.conditionedB)).toBe(b);
      expect(add.units.adder.carries[0].value).toBe(0);
      expect(num(sub.result)).toBe((256 - b) % 256); // 0 - b is the negation of b
    }
  });

  it.each([
    // a, op, b, signed result, C, V
    [127, 'ADD', 1, -128, 0, 1],
    [128, 'ADD', 128, 0, 1, 1],
    [255, 'ADD', 1, 0, 1, 0],
    [128, 'SUB', 1, 127, 1, 1],
    [127, 'SUB', 255, -128, 0, 1],
    [0, 'SUB', 128, -128, 0, 1], // -128 has no positive partner
    [0, 'SUB', 1, -1, 0, 0],
    [5, 'SUB', 5, 0, 1, 0],
    [0, 'SUB', 0, 0, 1, 0],
  ] as const)('boundary %i %s %i = %i (C=%i V=%i)', (a, op, b, result, c, v) => {
    const r = aluUnsigned(a, b, op);
    expect([bitsToSigned(signalValues(r.result)), r.flags.carry.value, r.flags.overflow.value]).toEqual([result, c, v]);
  });
});

describe('6. flag rules for operations that do not use the adder result', () => {
  it.each(['AND', 'OR', 'XOR', 'NOT', 'SHL', 'SHR'] as AluOperation[])(
    '%s never reports overflow even when the idle adder overflows',
    (op) => {
      const r = aluUnsigned(127, 1, op); // the adder computes 127+1, which overflows
      expect(r.units.adder.carries[7].value).toBe(1);
      expect(r.units.adder.carries[8].value).toBe(0);
      expect(r.flags.overflow.value).toBe(0);
    },
  );

  it.each(['AND', 'OR', 'XOR', 'NOT'] as AluOperation[])('%s clears carry even when the idle adder carries', (op) => {
    expect(aluUnsigned(255, 255, op).flags.carry.value).toBe(0);
  });
});
