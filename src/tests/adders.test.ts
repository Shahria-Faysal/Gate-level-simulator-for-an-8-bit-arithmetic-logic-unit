import { describe, expect, it } from 'vitest';
import { evaluateGate, fullAdder, halfAdder } from '../engine';
import type { Bit, FullAdderResult, GateEvaluation, Signal } from '../engine';
import { BITS, referenceAdd } from './reference';

/* ------------------------------------------------------------------ */
/* Hand-written truth tables                                           */
/* ------------------------------------------------------------------ */

// a  b  | sum carry
const HALF_ADDER_TABLE: [Bit, Bit, Bit, Bit][] = [
  [0, 0, 0, 0],
  [0, 1, 1, 0],
  [1, 0, 1, 0],
  [1, 1, 0, 1],
];

// a  b  cin | p  g  sum h  cout
const FULL_ADDER_TABLE: [Bit, Bit, Bit, Bit, Bit, Bit, Bit, Bit][] = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 1, 0, 0, 1, 0, 0],
  [0, 1, 0, 1, 0, 1, 0, 0],
  [0, 1, 1, 1, 0, 0, 1, 1],
  [1, 0, 0, 1, 0, 1, 0, 0],
  [1, 0, 1, 1, 0, 0, 1, 1],
  [1, 1, 0, 0, 1, 0, 0, 1],
  [1, 1, 1, 0, 1, 1, 0, 1],
];

/* ------------------------------------------------------------------ */
/* Half adder                                                          */
/* ------------------------------------------------------------------ */

describe('halfAdder', () => {
  it.each(HALF_ADDER_TABLE)('a=%i b=%i -> sum=%i carry=%i', (a, b, sum, carry) => {
    const result = halfAdder(a, b);
    expect(result.sum.value).toBe(sum);
    expect(result.carry.value).toBe(carry);
  });

  it('exposes both gates with ids, types, inputs and outputs', () => {
    const result = halfAdder(1, 1);
    expect(result.gates).toEqual([
      {
        gateId: 'ha.xor_sum',
        type: 'XOR',
        inputs: [{ net: 'ha.a', value: 1 }, { net: 'ha.b', value: 1 }],
        output: { net: 'ha.sum', value: 0 },
      },
      {
        gateId: 'ha.and_carry',
        type: 'AND',
        inputs: [{ net: 'ha.a', value: 1 }, { net: 'ha.b', value: 1 }],
        output: { net: 'ha.carry', value: 1 },
      },
    ]);
  });

  it('agrees with the arithmetic reference model for all inputs', () => {
    for (const a of BITS) {
      for (const b of BITS) {
        const ref = referenceAdd(a, b, 0);
        const result = halfAdder(a, b);
        expect(result.sum.value).toBe(ref.sum);
        expect(result.carry.value).toBe(ref.carry);
      }
    }
  });

  it('rejects non-binary inputs', () => {
    expect(() => halfAdder(2 as Bit, 0)).toThrow(TypeError);
    expect(() => halfAdder(0, '1' as unknown as Bit)).toThrow(TypeError);
  });

  it('honours a custom id and external net names', () => {
    const result = halfAdder(1, 0, { id: 'h7', nets: { a: 'X', b: 'Y' } });
    expect(result.gates.map((g) => g.gateId)).toEqual(['h7.xor_sum', 'h7.and_carry']);
    expect(result.inputs.a.net).toBe('X');
    expect(result.inputs.b.net).toBe('Y');
    expect(result.sum.net).toBe('h7.sum');
  });
});

/* ------------------------------------------------------------------ */
/* Full adder: values                                                  */
/* ------------------------------------------------------------------ */

describe('fullAdder: truth table', () => {
  it.each(FULL_ADDER_TABLE)(
    'a=%i b=%i cin=%i -> p=%i g=%i sum=%i h=%i cout=%i',
    (a, b, cin, p, g, sum, h, cout) => {
      const result = fullAdder(a, b, cin);
      expect(result.p.value).toBe(p);
      expect(result.g.value).toBe(g);
      expect(result.sum.value).toBe(sum);
      expect(result.h.value).toBe(h);
      expect(result.cout.value).toBe(cout);
    },
  );

  it('covers every one of the 8 input combinations exactly once', () => {
    const keys = FULL_ADDER_TABLE.map(([a, b, cin]) => `${a}${b}${cin}`);
    expect(new Set(keys).size).toBe(8);
  });

  it('agrees with the arithmetic reference model for all 8 combinations', () => {
    for (const a of BITS) {
      for (const b of BITS) {
        for (const cin of BITS) {
          const ref = referenceAdd(a, b, cin);
          const result = fullAdder(a, b, cin);
          expect(result.sum.value).toBe(ref.sum);
          expect(result.cout.value).toBe(ref.carry);
        }
      }
    }
  });

  it('rejects non-binary inputs', () => {
    expect(() => fullAdder(2 as Bit, 0, 0)).toThrow(TypeError);
    expect(() => fullAdder(0, -1 as Bit, 0)).toThrow(TypeError);
    expect(() => fullAdder(0, 0, null as unknown as Bit)).toThrow(TypeError);
  });
});

/* ------------------------------------------------------------------ */
/* Full adder: structure and traceability                              */
/* ------------------------------------------------------------------ */

const EXPECTED_STRUCTURE = [
  { suffix: 'xor_p', type: 'XOR', inputs: ['a', 'b'], output: 'p' },
  { suffix: 'and_g', type: 'AND', inputs: ['a', 'b'], output: 'g' },
  { suffix: 'xor_sum', type: 'XOR', inputs: ['p', 'cin'], output: 'sum' },
  { suffix: 'and_h', type: 'AND', inputs: ['p', 'cin'], output: 'h' },
  { suffix: 'or_cout', type: 'OR', inputs: ['g', 'h'], output: 'cout' },
] as const;

function allCombinations(): [Bit, Bit, Bit][] {
  return FULL_ADDER_TABLE.map(([a, b, cin]) => [a, b, cin]);
}

describe('fullAdder: gate-level trace', () => {
  it.each(allCombinations())('a=%i b=%i cin=%i has exactly the 5 specified gates, wired as specified', (a, b, cin) => {
    const { gates } = fullAdder(a, b, cin);
    expect(gates).toHaveLength(5);
    gates.forEach((gate, index) => {
      const expected = EXPECTED_STRUCTURE[index];
      expect(gate.gateId).toBe(`fa.${expected.suffix}`);
      expect(gate.type).toBe(expected.type);
      expect(gate.inputs.map((s) => s.net)).toEqual(expected.inputs.map((n) => `fa.${n}`));
      expect(gate.output.net).toBe(`fa.${expected.output}`);
    });
  });

  it.each(allCombinations())('a=%i b=%i cin=%i: gates are in topological order and every wire value is consistent', (a, b, cin) => {
    const result = fullAdder(a, b, cin);
    const wires = new Map<string, Bit>();
    for (const input of Object.values(result.inputs)) wires.set(input.net, input.value);

    for (const gate of result.gates) {
      // Every input wire must already exist (driven by an input or an earlier gate)...
      for (const signal of gate.inputs) {
        expect(wires.has(signal.net)).toBe(true);
        // ...and the value recorded on the gate pin equals the value on the wire.
        expect(signal.value).toBe(wires.get(signal.net));
      }
      // Re-evaluating the gate from its recorded inputs reproduces its recorded output.
      const recomputed = evaluateGate(gate.type, gate.inputs.map((s) => s.value));
      expect(gate.output.value).toBe(recomputed);
      // Each wire has exactly one driver.
      expect(wires.has(gate.output.net)).toBe(false);
      wires.set(gate.output.net, gate.output.value);
    }
  });

  it('the named result signals are the gate outputs, not separate copies', () => {
    const result = fullAdder(1, 0, 1);
    const byGate = new Map<string, GateEvaluation>(result.gates.map((g) => [g.gateId, g]));
    expect(result.p).toBe(byGate.get('fa.xor_p')!.output);
    expect(result.g).toBe(byGate.get('fa.and_g')!.output);
    expect(result.sum).toBe(byGate.get('fa.xor_sum')!.output);
    expect(result.h).toBe(byGate.get('fa.and_h')!.output);
    expect(result.cout).toBe(byGate.get('fa.or_cout')!.output);
  });

  it('gate ids and output nets are unique within one adder', () => {
    const { gates } = fullAdder(1, 1, 1);
    expect(new Set(gates.map((g) => g.gateId)).size).toBe(5);
    expect(new Set(gates.map((g) => g.output.net)).size).toBe(5);
  });

  it('reports the external inputs it was given', () => {
    const { inputs } = fullAdder(1, 0, 1);
    expect(inputs).toEqual({
      a: { net: 'fa.a', value: 1 },
      b: { net: 'fa.b', value: 0 },
      cin: { net: 'fa.cin', value: 1 },
    });
  });
});

/* ------------------------------------------------------------------ */
/* Full adder: naming and composition                                  */
/* ------------------------------------------------------------------ */

describe('fullAdder: naming and chaining', () => {
  it('namespaces every gate and output net with the id', () => {
    const result = fullAdder(1, 1, 0, { id: 'fa3' });
    for (const gate of result.gates) {
      expect(gate.gateId.startsWith('fa3.')).toBe(true);
      expect(gate.output.net.startsWith('fa3.')).toBe(true);
    }
  });

  it('two adders with different ids never share gate ids or output nets', () => {
    const first = fullAdder(1, 1, 0, { id: 'fa0' });
    const second = fullAdder(0, 1, 1, { id: 'fa1' });
    const ids = [...first.gates, ...second.gates].map((g) => g.gateId);
    const nets = [...first.gates, ...second.gates].map((g) => g.output.net);
    expect(new Set(ids).size).toBe(10);
    expect(new Set(nets).size).toBe(10);
  });

  it('input wire names can be overridden to connect to existing wires', () => {
    const result = fullAdder(1, 0, 1, {
      id: 'fa3',
      nets: { a: 'A[3]', b: 'B[3]', cin: 'c3' },
    });
    expect(result.inputs.a.net).toBe('A[3]');
    expect(result.inputs.b.net).toBe('B[3]');
    expect(result.inputs.cin.net).toBe('c3');
    expect(result.gates[0].inputs.map((s) => s.net)).toEqual(['A[3]', 'B[3]']);
    expect(result.gates[2].inputs.map((s) => s.net)).toEqual(['fa3.p', 'c3']);
  });

  it('a carry-out can be wired into the next adder (same net name, same value)', () => {
    // 1 + 1 in two bit positions: bit 0 produces 0 and a carry, bit 1 absorbs it.
    const bit0: FullAdderResult = fullAdder(1, 1, 0, { id: 'fa0' });
    const carry: Signal = bit0.cout;
    const bit1: FullAdderResult = fullAdder(0, 0, carry.value, {
      id: 'fa1',
      nets: { cin: carry.net },
    });

    expect(bit1.inputs.cin).toEqual(carry);
    expect(bit0.sum.value).toBe(0);
    expect(bit1.sum.value).toBe(1);
    expect(bit1.cout.value).toBe(0);
  });
});
