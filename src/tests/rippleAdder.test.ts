import { describe, expect, it } from 'vitest';
import { bitsToBinaryString, bitsToUnsigned, numberToBits, rippleCarryAdder, signalValues } from '../engine';
import type { Bit } from '../engine';
import { expectConsistentTrace } from './helpers';

const add = (a: number, b: number, cin: Bit = 0) => rippleCarryAdder(numberToBits(a), numberToBits(b), cin);

describe('rippleCarryAdder: required cases (hand-computed, LSB first)', () => {
  it('13 + 5 = 18, no carry out; carry ripples only through stages 0, 2 and 3', () => {
    const r = add(13, 5);
    expect(signalValues(r.sum)).toEqual([0, 1, 0, 0, 1, 0, 0, 0]);
    expect(bitsToBinaryString(signalValues(r.sum))).toBe('00010010');
    expect(bitsToUnsigned(signalValues(r.sum))).toBe(18);
    // c0 .. c8
    expect(signalValues(r.carries)).toEqual([0, 1, 0, 1, 1, 0, 0, 0, 0]);
    expect(r.carryOut.value).toBe(0);
  });

  it('255 + 1 = 0 with carry out; the carry ripples through all eight stages', () => {
    const r = add(255, 1);
    expect(signalValues(r.sum)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(signalValues(r.carries)).toEqual([0, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(r.carryOut.value).toBe(1);
  });

  it('127 + 1 = 128 (-128 signed): carry reaches the sign bit but does not leave it', () => {
    const r = add(127, 1);
    expect(signalValues(r.sum)).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(signalValues(r.carries)).toEqual([0, 1, 1, 1, 1, 1, 1, 1, 0]);
    expect(r.carryOut.value).toBe(0);
  });
});

describe('rippleCarryAdder: carry propagation in 255 + 1', () => {
  const r = add(255, 1);

  it('stage 0 GENERATES the carry (G = 1, P = 0)', () => {
    expect(r.stages[0].g.value).toBe(1);
    expect(r.stages[0].p.value).toBe(0);
    expect(r.stages[0].cout.value).toBe(1);
  });

  it('stages 1..7 PROPAGATE it (P = 1, G = 0, H = 1)', () => {
    for (const stage of r.stages.slice(1)) {
      expect(stage.p.value).toBe(1);
      expect(stage.g.value).toBe(0);
      expect(stage.h.value).toBe(1);
      expect(stage.cout.value).toBe(1);
    }
  });

  it('every stage input carry is the previous stage output carry (same net, same value)', () => {
    r.stages.forEach((stage, index) => {
      if (index === 0) {
        expect(stage.inputs.cin).toEqual(r.inputs.cin);
      } else {
        expect(stage.inputs.cin.net).toBe(r.stages[index - 1].cout.net);
        expect(stage.inputs.cin.value).toBe(r.stages[index - 1].cout.value);
      }
    });
  });

  it('a stage never evaluates before the stage that feeds its carry-in', () => {
    const order = r.gates.map((g) => g.gateId);
    for (let stage = 0; stage < 7; stage += 1) {
      const producer = order.indexOf(`rca.fa${stage}.or_cout`);
      const consumerSum = order.indexOf(`rca.fa${stage + 1}.xor_sum`);
      const consumerH = order.indexOf(`rca.fa${stage + 1}.and_h`);
      expect(producer).toBeGreaterThanOrEqual(0);
      expect(consumerSum).toBeGreaterThan(producer);
      expect(consumerH).toBeGreaterThan(producer);
    }
  });
});

describe('rippleCarryAdder: carry-in and structure', () => {
  it('honours a carry-in: 0 + 0 + 1 = 1', () => {
    const r = add(0, 0, 1);
    expect(bitsToUnsigned(signalValues(r.sum))).toBe(1);
    expect(r.carryOut.value).toBe(0);
    expect(r.carries[0].value).toBe(1);
  });

  it('255 + 255 + 1 = 255 with carry out', () => {
    const r = add(255, 255, 1);
    expect(bitsToUnsigned(signalValues(r.sum))).toBe(255);
    expect(r.carryOut.value).toBe(1);
  });

  it('keeps all eight stages, each with its five gates and P/G/H intermediates', () => {
    const r = add(13, 5);
    expect(r.stages).toHaveLength(8);
    expect(r.sum).toHaveLength(8);
    expect(r.carries).toHaveLength(9);
    expect(r.gates).toHaveLength(40);
    r.stages.forEach((stage, index) => {
      expect(stage.id).toBe(`rca.fa${index}`);
      expect(stage.gates).toHaveLength(5);
      expect(r.sum[index]).toBe(stage.sum);
      expect(r.carries[index + 1]).toBe(stage.cout);
    });
    expect(r.carryOut).toBe(r.carries[8]);
  });

  it('lists the 40 gates stage by stage in a valid, collision-free order', () => {
    const r = add(200, 100, 1);
    const expectedIds = Array.from({ length: 8 }, (_s, i) =>
      ['xor_p', 'and_g', 'xor_sum', 'and_h', 'or_cout'].map((g) => `rca.fa${i}.${g}`),
    ).flat();
    expect(r.gates.map((g) => g.gateId)).toEqual(expectedIds);
    expect(new Set(r.gates.map((g) => g.output.net)).size).toBe(40);
    expectConsistentTrace(r.gates, [...r.inputs.a, ...r.inputs.b, r.inputs.cin]);
  });

  it('the trace is a coherent circuit for a spread of inputs', () => {
    for (const [a, b, cin] of [[0, 0, 0], [255, 255, 1], [170, 85, 0], [85, 170, 1], [1, 254, 1], [128, 128, 0]] as [number, number, Bit][]) {
      const r = add(a, b, cin);
      expectConsistentTrace(r.gates, [...r.inputs.a, ...r.inputs.b, r.inputs.cin]);
    }
  });

  it('supports custom ids and external net names', () => {
    const names = (p: string) => Array.from({ length: 8 }, (_s, i) => `${p}${i}`);
    const r = rippleCarryAdder(numberToBits(3), numberToBits(1), 0, {
      id: 'x',
      nets: { a: names('p'), b: names('q'), cin: 'carry_in' },
    });
    expect(r.inputs.a[2].net).toBe('p2');
    expect(r.inputs.b[5].net).toBe('q5');
    expect(r.inputs.cin.net).toBe('carry_in');
    expect(r.stages[0].inputs.cin.net).toBe('carry_in');
    expect(r.gates[0].gateId).toBe('x.fa0.xor_p');
    expect(r.gates[0].inputs.map((s) => s.net)).toEqual(['p0', 'q0']);
  });
});

describe('rippleCarryAdder: input validation', () => {
  const ok = numberToBits(1);

  it('rejects vectors that are not exactly 8 bits', () => {
    expect(() => rippleCarryAdder(ok.slice(0, 7), ok, 0)).toThrow(RangeError);
    expect(() => rippleCarryAdder(ok, [...ok, 0], 0)).toThrow(RangeError);
    expect(() => rippleCarryAdder([] as Bit[], ok, 0)).toThrow(RangeError);
  });

  it('rejects non-bit elements and a non-bit carry-in', () => {
    const bad = [...ok] as unknown[];
    bad[3] = 2;
    expect(() => rippleCarryAdder(bad as Bit[], ok, 0)).toThrow(TypeError);
    expect(() => rippleCarryAdder(ok, ok, 2 as Bit)).toThrow(TypeError);
  });

  it('rejects net-name lists of the wrong length', () => {
    expect(() => rippleCarryAdder(ok, ok, 0, { nets: { a: ['only', 'two'] } })).toThrow(RangeError);
  });
});

describe('rippleCarryAdder: exhaustive check against ordinary arithmetic (test-only oracle)', () => {
  it('all 256 x 256 operand pairs, with carry-in 0 and 1', () => {
    for (const cin of [0, 1] as Bit[]) {
      for (let a = 0; a <= 255; a += 1) {
        for (let b = 0; b <= 255; b += 1) {
          const wide = a + b + cin;
          const r = rippleCarryAdder(numberToBits(a), numberToBits(b), cin);
          if (bitsToUnsigned(signalValues(r.sum)) !== wide % 256 || r.carryOut.value !== (wide >= 256 ? 1 : 0)) {
            throw new Error(`Mismatch for ${a} + ${b} + ${cin}`);
          }
        }
      }
    }
  }, 60_000);
});
