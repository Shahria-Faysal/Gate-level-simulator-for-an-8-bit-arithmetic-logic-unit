/** Areas 7-9: logic operations, shifts, opcode decoder and result multiplexer. */
import { describe, expect, it } from 'vitest';
import {
  ALU_OPERATION_INFO, aluUnsigned, buildResultSelect, decodeOpcode,
  type AluOperation, type Bit, type Signal,
} from '../../engine';
import { bit, bits, EDGES, expected, num, OPS, rng } from './oracle';

const check = (a: number, b: number, op: AluOperation) => {
  const r = aluUnsigned(a, b, op);
  expect(
    { result: num(r.result), carry: r.flags.carry.value, zero: r.flags.zero.value, sign: r.flags.sign.value, overflow: r.flags.overflow.value },
    `${a} ${op} ${b}`,
  ).toEqual(expected(a, b, op));
};

describe('7. logical operations', () => {
  it.each(['AND', 'OR', 'XOR', 'NOT'] as AluOperation[])('%s: all edge pairs and 2,000 random pairs', (op) => {
    for (const a of EDGES) for (const b of EDGES) check(a, b, op);
    const next = rng(11);
    for (let n = 0; n < 2000; n += 1) check(next(256), next(256), op);
  });
});

describe('8. shift operations', () => {
  it.each(['SHL', 'SHR'] as AluOperation[])('%s: all 256 values of A', (op) => {
    for (let a = 0; a < 256; a += 1) check(a, 0, op);
  });

  it.each(['NOT', 'SHL', 'SHR'] as AluOperation[])('%s ignores B completely', (op) => {
    for (const a of EDGES) {
      const first = aluUnsigned(a, 0, op);
      for (let b = 1; b < 256; b += 1) {
        const r = aluUnsigned(a, b, op);
        expect([num(r.result), r.flags.carry.value]).toEqual([num(first.result), first.flags.carry.value]);
      }
    }
  });

  it('a shift is wiring: the outputs are the very same signal objects as the inputs', () => {
    const r = aluUnsigned(0b10110101, 0, 'SHL');
    for (let i = 1; i < 8; i += 1) expect(r.units.shift.left[i]).toBe(r.inputs.a[i - 1]);
    for (let i = 0; i < 7; i += 1) expect(r.units.shift.right[i]).toBe(r.inputs.a[i + 1]);
    expect(r.units.shift.left[0]).toBe(r.inputs.zero);
    expect(r.units.shift.right[7]).toBe(r.inputs.zero);
  });
});

describe('9. decoder and multiplexer', () => {
  const sig = (net: string, value: Bit): Signal => ({ net, value });

  it.each(OPS.map((op, code) => [code, op] as const))('opcode %i selects only %s', (code, op) => {
    const d = decodeOpcode('d', bits(code, 3).map((v, i) => sig(`op${i}`, v)));
    expect(OPS.filter((name) => d.selects[name].value === 1)).toEqual([op]);
    expect(d.arith.value).toBe(code < 2 ? 1 : 0);
    expect(ALU_OPERATION_INFO[op].opcodeText).toBe(code.toString(2).padStart(3, '0'));
  });

  const DATA = ['sum', 'and', 'or', 'xor', 'not', 'shl', 'shr'] as const;
  const ROUTE: Record<AluOperation, (typeof DATA)[number]> = {
    ADD: 'sum', SUB: 'sum', AND: 'and', OR: 'or', XOR: 'xor', NOT: 'not', SHL: 'shl', SHR: 'shr',
  };
  const mux = (active: readonly AluOperation[], pattern: number) => {
    const selects = Object.fromEntries(OPS.map((op) => [op, sig(`s_${op}`, active.includes(op) ? 1 : 0)])) as Record<AluOperation, Signal>;
    const data = Object.fromEntries(
      DATA.map((name, k) => [name, Array.from({ length: 8 }, (_u, i) => sig(`${name}${i}`, bit(pattern, k)))]),
    ) as Record<(typeof DATA)[number], Signal[]>;
    const arith = sig('arith', active.includes('ADD') || active.includes('SUB') ? 1 : 0);
    return num(buildResultSelect('m', { selects, arith, ...data }).result);
  };

  it.each(OPS)('select %s passes only its own input, for all 128 data patterns', (op) => {
    for (let pattern = 0; pattern < 128; pattern += 1) {
      expect(mux([op], pattern)).toBe(bit(pattern, DATA.indexOf(ROUTE[op])) * 255);
    }
  });

  it('depends on one-hot selects: none gives 0, two give the OR of both inputs', () => {
    expect(mux([], 127)).toBe(0);
    expect(mux(['AND', 'OR'], 0b0000010)).toBe(255);
    expect(mux(['AND', 'OR'], 0b0000100)).toBe(255);
  });
});
