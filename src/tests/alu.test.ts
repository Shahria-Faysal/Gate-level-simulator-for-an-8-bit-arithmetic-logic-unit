import { beforeAll, describe, expect, it } from 'vitest';
import {
  ALU_OPERATIONS,
  ALU_OPERATION_INFO,
  alu,
  aluUnsigned,
  bitsToBinaryString,
  bitsToSigned,
  bitsToUnsigned,
  numberToBits,
  opcodeFor,
  signalValues,
} from '../engine';
import type { AluOperation, AluResult, Bit } from '../engine';
import { expectConsistentTrace } from './helpers';
import { referenceAlu } from './reference';

/** Everything a UI would show about a finished operation. */
function summarize(r: AluResult) {
  const bits = signalValues(r.result);
  return {
    op: r.operation,
    result: bitsToUnsigned(bits),
    C: r.flags.carry.value,
    Z: r.flags.zero.value,
    S: r.flags.sign.value,
    V: r.flags.overflow.value,
  };
}

const primaryInputs = (r: AluResult) => [...r.inputs.a, ...r.inputs.b, ...r.inputs.opcode, r.inputs.zero];

/* ------------------------------------------------------------------ */
/* Hand-written boundary tables: [op, a, b, result, C, Z, S, V]        */
/* ------------------------------------------------------------------ */

type Row = [AluOperation, number, number, number, Bit, Bit, Bit, Bit];

const BOUNDARY: Record<AluOperation, Row[]> = {
  ADD: [
    ['ADD', 0, 0, 0, 0, 1, 0, 0],
    ['ADD', 13, 5, 18, 0, 0, 0, 0],
    ['ADD', 255, 1, 0, 1, 1, 0, 0], // unsigned carry, no signed overflow
    ['ADD', 127, 1, 128, 0, 0, 1, 1], // signed overflow, no carry
    ['ADD', 255, 255, 254, 1, 0, 1, 0],
    ['ADD', 128, 128, 0, 1, 1, 0, 1], // zero AND overflow
    ['ADD', 128, 127, 255, 0, 0, 1, 0],
  ],
  SUB: [
    ['SUB', 0, 0, 0, 1, 1, 0, 0],
    ['SUB', 13, 5, 8, 1, 0, 0, 0], // C = 1: no borrow
    ['SUB', 0, 1, 255, 0, 0, 1, 0], // C = 0: borrow
    ['SUB', 5, 5, 0, 1, 1, 0, 0],
    ['SUB', 128, 1, 127, 1, 0, 0, 1], // -128 - 1 overflows
    ['SUB', 127, 255, 128, 0, 0, 1, 1],
    ['SUB', 255, 255, 0, 1, 1, 0, 0],
    ['SUB', 255, 0, 255, 1, 0, 1, 0],
  ],
  AND: [
    ['AND', 240, 60, 48, 0, 0, 0, 0],
    ['AND', 255, 0, 0, 0, 1, 0, 0],
    ['AND', 255, 255, 255, 0, 0, 1, 0],
    ['AND', 170, 85, 0, 0, 1, 0, 0],
    ['AND', 128, 255, 128, 0, 0, 1, 0],
  ],
  OR: [
    ['OR', 0, 0, 0, 0, 1, 0, 0],
    ['OR', 170, 85, 255, 0, 0, 1, 0],
    ['OR', 128, 1, 129, 0, 0, 1, 0],
    ['OR', 255, 255, 255, 0, 0, 1, 0],
    ['OR', 1, 2, 3, 0, 0, 0, 0],
  ],
  XOR: [
    ['XOR', 0, 0, 0, 0, 1, 0, 0],
    ['XOR', 255, 255, 0, 0, 1, 0, 0],
    ['XOR', 170, 85, 255, 0, 0, 1, 0],
    ['XOR', 240, 255, 15, 0, 0, 0, 0],
    ['XOR', 128, 0, 128, 0, 0, 1, 0],
  ],
  NOT: [
    ['NOT', 0, 99, 255, 0, 0, 1, 0], // B is ignored
    ['NOT', 255, 99, 0, 0, 1, 0, 0],
    ['NOT', 170, 0, 85, 0, 0, 0, 0],
    ['NOT', 127, 255, 128, 0, 0, 1, 0],
    ['NOT', 128, 7, 127, 0, 0, 0, 0],
  ],
  SHL: [
    ['SHL', 0, 255, 0, 0, 1, 0, 0],
    ['SHL', 1, 0, 2, 0, 0, 0, 0],
    ['SHL', 64, 0, 128, 0, 0, 1, 0],
    ['SHL', 127, 0, 254, 0, 0, 1, 0],
    ['SHL', 128, 0, 0, 1, 1, 0, 0], // the 1 is shifted out: C = 1
    ['SHL', 255, 255, 254, 1, 0, 1, 0],
  ],
  SHR: [
    ['SHR', 0, 255, 0, 0, 1, 0, 0],
    ['SHR', 1, 0, 0, 1, 1, 0, 0], // the 1 is shifted out: C = 1
    ['SHR', 2, 0, 1, 0, 0, 0, 0],
    ['SHR', 128, 0, 64, 0, 0, 0, 0],
    ['SHR', 254, 0, 127, 0, 0, 0, 0],
    ['SHR', 255, 255, 127, 1, 0, 0, 0],
  ],
};

describe.each(ALU_OPERATIONS)('%s: boundary values', (op) => {
  it.each(BOUNDARY[op])('%s %i, %i -> %i  (C=%i Z=%i S=%i V=%i)', (_op, a, b, result, C, Z, S, V) => {
    expect(summarize(aluUnsigned(a, b, op))).toEqual({ op, result, C, Z, S, V });
  });
});

describe('the required arithmetic cases from the project brief', () => {
  it('127 + 1 = -128 when read as signed, with overflow', () => {
    const r = aluUnsigned(127, 1, 'ADD');
    expect(bitsToSigned(signalValues(r.result))).toBe(-128);
    expect(r.flags.overflow.value).toBe(1);
  });

  it('255 + 1 = 0 with carry out', () => {
    const r = aluUnsigned(255, 1, 'ADD');
    expect(bitsToBinaryString(signalValues(r.result))).toBe('00000000');
    expect(r.flags.carry.value).toBe(1);
  });
});

/* ------------------------------------------------------------------ */
/* Opcode decoding                                                     */
/* ------------------------------------------------------------------ */

describe('opcode decoder', () => {
  // opcode value (OP2 OP1 OP0 read as a binary number) -> operation, written out by hand
  const BY_VALUE: AluOperation[] = ['ADD', 'SUB', 'AND', 'OR', 'XOR', 'NOT', 'SHL', 'SHR'];

  it.each(BY_VALUE.map((op, value) => [value, op] as [number, AluOperation]))(
    'opcode %i selects exactly %s (one-hot)',
    (value, op) => {
      const bits: Bit[] = [(value & 1) as Bit, ((value >> 1) & 1) as Bit, ((value >> 2) & 1) as Bit];
      const r = alu(numberToBits(1), numberToBits(1), bits);
      expect(r.operation).toBe(op);
      for (const name of ALU_OPERATIONS) {
        expect(r.selects[name].value).toBe(name === op ? 1 : 0);
      }
      expect(r.arithSelect.value).toBe(op === 'ADD' || op === 'SUB' ? 1 : 0);
    },
  );

  it('the documented opcode table matches what the decoder circuit does', () => {
    for (const op of ALU_OPERATIONS) {
      const info = ALU_OPERATION_INFO[op];
      expect(info.name).toBe(op);
      expect(opcodeFor(op)).toEqual([...info.opcode]);
      expect(info.opcodeText).toBe([...info.opcode].reverse().join(''));
      expect(alu(numberToBits(0), numberToBits(0), opcodeFor(op)).operation).toBe(op);
    }
  });

  it('opcodeFor returns a fresh array each time', () => {
    const first = opcodeFor('SUB');
    first[0] = 0;
    expect(opcodeFor('SUB')).toEqual([1, 0, 0]);
  });

  it('is built from 3 NOT, 4 pair-AND, 8 select-AND and 1 OR gate (16 gates)', () => {
    const decoder = aluUnsigned(0, 0, 'ADD').blocks.find((b) => b.kind === 'decoder')!;
    expect(decoder.gates).toHaveLength(16);
    const count = (type: string) => decoder.gates.filter((g) => g.type === type).length;
    expect([count('NOT'), count('AND'), count('OR')]).toEqual([3, 12, 1]);
    expect(decoder.gates.map((g) => g.gateId)).toContain('alu.dec.and_sel_shr');
  });
});

/* ------------------------------------------------------------------ */
/* Shifter, logic unit and result multiplexer                          */
/* ------------------------------------------------------------------ */

describe('shifter is pure wiring', () => {
  // Built in beforeAll so a broken circuit fails these tests instead of crashing the file at collection time.
  let r: AluResult;
  beforeAll(() => {
    r = aluUnsigned(0b10110010, 0, 'SHL');
  });

  it('contains no gates', () => {
    expect(r.blocks.find((b) => b.kind === 'shifter')!.gates).toHaveLength(0);
  });

  it('SHL: result[i] is the very same wire as A[i-1], with GND at the bottom', () => {
    expect(r.units.shift.left[0]).toBe(r.inputs.zero);
    for (const i of [1, 2, 3, 4, 5, 6, 7]) expect(r.units.shift.left[i]).toBe(r.inputs.a[i - 1]);
    expect(r.units.shift.leftCarryOut).toBe(r.inputs.a[7]);
  });

  it('SHR: result[i] is the very same wire as A[i+1], with GND at the top', () => {
    expect(r.units.shift.right[7]).toBe(r.inputs.zero);
    for (const i of [0, 1, 2, 3, 4, 5, 6]) expect(r.units.shift.right[i]).toBe(r.inputs.a[i + 1]);
    expect(r.units.shift.rightCarryOut).toBe(r.inputs.a[0]);
  });

  it('the constant-0 wire is 0', () => {
    expect(r.inputs.zero).toEqual({ net: 'GND', value: 0 });
  });
});

describe('logic unit', () => {
  it('has 32 gates: 8 each of AND, OR, XOR and NOT', () => {
    const logic = aluUnsigned(0, 0, 'AND').blocks.find((b) => b.kind === 'logic-unit')!;
    expect(logic.gates).toHaveLength(32);
    for (const type of ['AND', 'OR', 'XOR', 'NOT']) {
      expect(logic.gates.filter((g) => g.type === type)).toHaveLength(8);
    }
  });

  it('NOT gates read only A; the others read A and B', () => {
    const r = aluUnsigned(0, 0, 'AND');
    const logic = r.blocks.find((b) => b.kind === 'logic-unit')!;
    const notGate = logic.gates.find((g) => g.gateId === 'alu.logic.not3')!;
    expect(notGate.inputs.map((s) => s.net)).toEqual(['A[3]']);
    const xorGate = logic.gates.find((g) => g.gateId === 'alu.logic.xor3')!;
    expect(xorGate.inputs.map((s) => s.net)).toEqual(['A[3]', 'B[3]']);
  });

  it('all four unit results are available regardless of the selected operation', () => {
    const r = aluUnsigned(0b11001010, 0b10101100, 'ADD');
    const value = (signals: readonly { value: Bit }[]) => bitsToUnsigned(signals.map((s) => s.value));
    expect(value(r.units.logic.and)).toBe(0b10001000);
    expect(value(r.units.logic.or)).toBe(0b11101110);
    expect(value(r.units.logic.xor)).toBe(0b01100110);
    expect(value(r.units.logic.not)).toBe(0b00110101);
  });
});

describe('result select multiplexer', () => {
  const TERM: Record<AluOperation, string> = {
    ADD: 'and_arith', SUB: 'and_arith', AND: 'and_and', OR: 'and_or',
    XOR: 'and_xor', NOT: 'and_not', SHL: 'and_shl', SHR: 'and_shr',
  };
  const source = (op: AluOperation, i: number): string => {
    switch (op) {
      case 'ADD':
      case 'SUB': return `alu.rca.fa${i}.sum`;
      case 'AND': return `alu.logic.and[${i}]`;
      case 'OR': return `alu.logic.or[${i}]`;
      case 'XOR': return `alu.logic.xor[${i}]`;
      case 'NOT': return `alu.logic.not[${i}]`;
      case 'SHL': return i === 0 ? 'GND' : `A[${i - 1}]`;
      case 'SHR': return i === 7 ? 'GND' : `A[${i + 1}]`;
    }
  };

  it('has 104 gates: per bit 7 AND and 6 OR', () => {
    const mux = aluUnsigned(0, 0, 'ADD').blocks.find((b) => b.kind === 'result-select')!;
    expect(mux.gates).toHaveLength(104);
    expect(mux.gates.filter((g) => g.type === 'AND')).toHaveLength(56);
    expect(mux.gates.filter((g) => g.type === 'OR')).toHaveLength(48);
  });

  it.each(ALU_OPERATIONS)('%s: each result bit comes from the selected unit and only that unit', (op) => {
    const r = aluUnsigned(0b10100111, 0b01011100, op);
    const byId = new Map(r.gates.map((g) => [g.gateId, g]));
    const allTerms = Object.values(TERM).filter((t, i, list) => list.indexOf(t) === i);

    for (let i = 0; i < 8; i += 1) {
      const selected = byId.get(`alu.mux.b${i}.${TERM[op]}`)!;
      // The data pin of the selected AND gate is wired to the right unit...
      expect(selected.inputs[1].net).toBe(source(op, i));
      // ...and its output is the result bit.
      expect(selected.output.value).toBe(r.result[i].value);
      // Every other term is forced to 0 by its select line (one-hot behaviour).
      for (const term of allTerms) {
        if (term !== TERM[op]) expect(byId.get(`alu.mux.b${i}.${term}`)!.output.value).toBe(0);
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/* Flags                                                               */
/* ------------------------------------------------------------------ */

describe('flags', () => {
  it('Sign and Carry sources: sign is the result MSB wire; carry has its own gates', () => {
    const r = aluUnsigned(200, 100, 'ADD');
    expect(r.flags.sign).toBe(r.result[7]);
    const flagBlock = r.blocks.find((b) => b.kind === 'flags')!;
    expect(flagBlock.gates).toHaveLength(15);
    expect(flagBlock.gates.map((g) => g.gateId)).toEqual([
      'alu.flag.and_c_arith', 'alu.flag.and_c_shl', 'alu.flag.and_c_shr',
      'alu.flag.or_c_shift', 'alu.flag.or_carry',
      'alu.flag.xor_ov_raw', 'alu.flag.and_overflow',
      'alu.flag.or_01', 'alu.flag.or_23', 'alu.flag.or_45', 'alu.flag.or_67',
      'alu.flag.or_0123', 'alu.flag.or_4567', 'alu.flag.or_all', 'alu.flag.not_zero',
    ]);
  });

  it('logical operations clear C and V even though the adder runs in parallel and overflows', () => {
    // The adder computes 255 + 1 (carry 1) and 127 + 1 (overflow 1) in the background.
    for (const op of ['AND', 'OR', 'XOR', 'NOT'] as AluOperation[]) {
      const carryCase = aluUnsigned(255, 1, op);
      expect(carryCase.units.adder.carryOut.value).toBe(1); // inactive adder DID carry
      expect(carryCase.flags.carry.value).toBe(0); // ...but C is unaffected
      const overflowCase = aluUnsigned(127, 1, op);
      expect(overflowCase.flags.overflow.value).toBe(0);
    }
  });

  it('shifts take C from the shifted-out bit, not from the idle adder', () => {
    // 127 + 255 carries in the adder, but SHL of 127 pushes out a 0.
    const shl = aluUnsigned(127, 255, 'SHL');
    expect(shl.units.adder.carryOut.value).toBe(1);
    expect(shl.flags.carry.value).toBe(0);
    // 2 + 255 carries in the adder, but SHR of 2 pushes out a 0.
    const shr = aluUnsigned(2, 255, 'SHR');
    expect(shr.units.adder.carryOut.value).toBe(1);
    expect(shr.flags.carry.value).toBe(0);
    // And a real shifted-out 1 sets C.
    expect(aluUnsigned(128, 0, 'SHL').flags.carry.value).toBe(1);
    expect(aluUnsigned(1, 0, 'SHR').flags.carry.value).toBe(1);
  });

  it('shifts clear V; SHR always gives S = 0', () => {
    expect(aluUnsigned(64, 0, 'SHL').flags.overflow.value).toBe(0); // 64 << 1 = 128: sign changes, but V stays 0
    for (const a of [0, 1, 127, 128, 255]) {
      expect(aluUnsigned(a, 0, 'SHR').flags.sign.value).toBe(0);
    }
  });

  it('Z and S always describe the FINAL result, never an idle unit', () => {
    // A + B = 0 in the adder (128 + 128), but AND selects 128 & 128 = 128.
    const r = aluUnsigned(128, 128, 'AND');
    expect(bitsToUnsigned(signalValues(r.units.adder.sum))).toBe(0);
    expect(r.flags.zero.value).toBe(0);
    expect(r.flags.sign.value).toBe(1);
  });

  it('only the flags listed as meaningful can ever be 1', () => {
    for (const op of ALU_OPERATIONS) {
      const meaningful = ALU_OPERATION_INFO[op].meaningfulFlags;
      for (const [a, b] of [[255, 255], [128, 128], [127, 1], [1, 0], [0, 0], [200, 100]]) {
        const r = aluUnsigned(a, b, op);
        for (const flag of ['carry', 'zero', 'sign', 'overflow'] as const) {
          if (!meaningful.includes(flag)) expect(r.flags[flag].value).toBe(0);
        }
      }
    }
  });
});

/* ------------------------------------------------------------------ */
/* One consistent structure for every operation                        */
/* ------------------------------------------------------------------ */

describe('consistent output structure', () => {
  // Built in beforeAll (not at collection time) so a broken circuit fails tests instead of crashing the file.
  let results: AluResult[] = [];
  beforeAll(() => {
    results = ALU_OPERATIONS.map((op) => aluUnsigned(170, 85, op));
  });

  it('every operation returns the same fields with the same sizes', () => {
    for (const r of results) {
      expect(Object.keys(r).sort()).toEqual(Object.keys(results[0]).sort());
      expect(r.result).toHaveLength(8);
      expect(Object.keys(r.flags).sort()).toEqual(['carry', 'overflow', 'sign', 'zero']);
      expect(Object.keys(r.selects).sort()).toEqual([...ALU_OPERATIONS].sort());
      expect(r.units.adder.stages).toHaveLength(8);
      expect(r.blocks.map((b) => b.kind)).toEqual([
        'decoder', 'operand-conditioner', 'ripple-adder', 'logic-unit', 'shifter', 'result-select', 'flags',
      ]);
    }
  });

  it('the circuit topology is identical for every operation; only the values differ', () => {
    const topology = (r: AluResult) =>
      r.gates.map((g) => `${g.gateId}|${g.type}|${g.inputs.map((s) => s.net).join(',')}|${g.output.net}`);
    for (const r of results) expect(topology(r)).toEqual(topology(results[0]));
  });

  it('has 215 gates: 16 decoder + 8 conditioning + 40 adder + 32 logic + 104 mux + 15 flags', () => {
    const r = results[0];
    expect(r.blocks.map((b) => b.gates.length)).toEqual([16, 8, 40, 32, 0, 104, 15]);
    expect(r.gates).toHaveLength(215);
    expect(new Set(r.gates.map((g) => g.gateId)).size).toBe(215);
    expect(new Set(r.gates.map((g) => g.output.net)).size).toBe(215);
  });

  it('the flat gate list is the concatenation of the blocks, in order', () => {
    const r = results[0];
    expect(r.gates).toEqual(r.blocks.flatMap((b) => b.gates));
  });

  it('every unit computes on every operation (the multiplexer just picks one)', () => {
    // 13 AND 5 = 5, yet the adder inside still produced 13 + 5 = 18.
    const r = aluUnsigned(13, 5, 'AND');
    expect(bitsToUnsigned(signalValues(r.result))).toBe(5);
    expect(bitsToUnsigned(signalValues(r.units.adder.sum))).toBe(18);
  });

  it('the result is plain serialisable data, ready to send to a UI', () => {
    for (const r of results) expect(JSON.parse(JSON.stringify(r))).toEqual(r);
  });

  it('B is ignored by NOT, SHL and SHR', () => {
    for (const op of ['NOT', 'SHL', 'SHR'] as AluOperation[]) {
      expect(ALU_OPERATION_INFO[op].usesB).toBe(false);
      for (let a = 0; a <= 255; a += 17) {
        const baseline = summarize(aluUnsigned(a, 0, op));
        for (const b of [1, 85, 170, 255]) expect(summarize(aluUnsigned(a, b, op))).toEqual(baseline);
      }
    }
    for (const op of ['ADD', 'SUB', 'AND', 'OR', 'XOR'] as AluOperation[]) {
      expect(ALU_OPERATION_INFO[op].usesB).toBe(true);
    }
  });
});

describe('circuit coherence', () => {
  it('every gate trace is a valid circuit: order, wire values, single driver (all ops, many operands)', () => {
    const operands: [number, number][] = [[0, 0], [255, 255], [170, 85], [127, 1], [128, 128], [13, 5], [1, 254]];
    for (const op of ALU_OPERATIONS) {
      for (const [a, b] of operands) {
        const r = aluUnsigned(a, b, op);
        expectConsistentTrace(r.gates, primaryInputs(r));
      }
    }
  });

  it('SUB uses sel_sub as both the B-inversion control and the adder carry-in', () => {
    const r = aluUnsigned(13, 5, 'SUB');
    expect(r.units.adder.carries[0]).toEqual(r.selects.SUB); // same net, same value
    expect(r.units.adder.carries[0].net).toBe('alu.dec.sel_sub');
    expect(bitsToUnsigned(signalValues(r.units.conditionedB))).toBe(250);
  });

  it('ADD leaves B unchanged and carry-in at 0', () => {
    const r = aluUnsigned(13, 5, 'ADD');
    expect(signalValues(r.units.conditionedB)).toEqual(numberToBits(5));
    expect(r.units.adder.carries[0].value).toBe(0);
  });

  it('supports a custom id and external net names', () => {
    const names = (p: string) => Array.from({ length: 8 }, (_s, i) => `${p}${i}`);
    const r = alu(numberToBits(3), numberToBits(4), opcodeFor('OR'), {
      id: 'cpu',
      nets: { a: names('x'), b: names('y'), opcode: ['o0', 'o1', 'o2'], zero: 'VSS' },
    });
    expect(r.operation).toBe('OR');
    expect(r.inputs.a[0].net).toBe('x0');
    expect(r.inputs.opcode[2].net).toBe('o2');
    expect(r.inputs.zero.net).toBe('VSS');
    expect(r.gates[0].gateId).toBe('cpu.dec.not_op0');
    expect(r.flags.zero.net).toBe('cpu.flag.zero');
    expect(bitsToUnsigned(signalValues(r.result))).toBe(7);
  });
});

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

describe('input validation', () => {
  const eight = numberToBits(1);

  it('rejects an opcode that is not exactly 3 bits', () => {
    expect(() => alu(eight, eight, [0, 0])).toThrow(RangeError);
    expect(() => alu(eight, eight, [0, 0, 0, 0])).toThrow(RangeError);
  });

  it('rejects non-bit values anywhere', () => {
    expect(() => alu(eight, eight, [0, 2 as Bit, 0])).toThrow(TypeError);
    expect(() => alu([...eight.slice(0, 7), 3 as Bit], eight, [0, 0, 0])).toThrow(TypeError);
  });

  it('rejects vectors that are not 8 bits', () => {
    expect(() => alu(eight.slice(0, 4), eight, [0, 0, 0])).toThrow(RangeError);
    expect(() => alu(eight, [...eight, 0], [0, 0, 0])).toThrow(RangeError);
  });

  it('aluUnsigned rejects out-of-range numbers and unknown operations', () => {
    expect(() => aluUnsigned(256, 0, 'ADD')).toThrow(RangeError);
    expect(() => aluUnsigned(0, -1, 'AND')).toThrow(RangeError);
    expect(() => aluUnsigned(1, 1, 'MUL' as AluOperation)).toThrow(RangeError);
  });

  it('the reference model agrees with the circuit on the boundary table too', () => {
    for (const op of ALU_OPERATIONS) {
      for (const [, a, b, result, C, Z, S, V] of BOUNDARY[op]) {
        expect(referenceAlu(a, b, op)).toEqual({ result, carry: C, zero: Z, sign: S, overflow: V });
      }
    }
  });
});
