import { fullAdder } from './adders';
import { WIDTH } from './encoding';
import { assertBit } from './gates';
import type {
  Bit,
  BitVector,
  FullAdderResult,
  GateEvaluation,
  RippleAdderOptions,
  RippleAdderResult,
  Signal,
} from './types';

/** Throws unless `bits` is exactly 8 valid bits. */
export function assertBitVector(bits: BitVector, label: string): void {
  if (!Array.isArray(bits) || bits.length !== WIDTH) {
    throw new RangeError(`${label} must be an array of exactly ${WIDTH} bits`);
  }
  // Array.from visits holes as undefined; forEach alone would skip them.
  Array.from(bits).forEach((bit, index) => assertBit(bit, `${label}[${index}]`));
}

/** Default wire names "A[0]" ... "A[7]", or the caller's names after a length check. */
export function resolveNets(
  names: readonly string[] | undefined,
  prefix: string,
  label: string,
): readonly string[] {
  if (names === undefined) {
    return Array.from({ length: WIDTH }, (_unused, index) => `${prefix}[${index}]`);
  }
  if (names.length !== WIDTH) {
    throw new RangeError(`${label} must contain exactly ${WIDTH} net names`);
  }
  return names;
}

/**
 * 8-bit ripple-carry adder: eight Phase 2 full adders in a row.
 *
 *            a7 b7        a2 b2      a1 b1      a0 b0
 *             |  |         |  |       |  |       |  |
 *   c8 <-- [ FA 7 ] <-c7- ... [ FA 2 ] <-c2- [ FA 1 ] <-c1- [ FA 0 ] <-c0 (cin)
 *              |                 |             |            |
 *             s7                s2            s1           s0
 *
 * Stage i adds bit i of A, bit i of B and the carry coming from stage i-1.
 * The carry that leaves stage i IS the carry that enters stage i+1: the same
 * wire, the same value. Nothing here adds numbers; each stage is the
 * five-gate circuit from Phase 2 (fullAdder), and this function only wires
 * the stages together.
 *
 * All bit vectors are LSB first (index 0 = bit 0).
 *
 * Nets, with the default id "rca":
 *   inputs     A[i], B[i], cin            (overridable through options.nets)
 *   stage i    rca.fa{i}.p / g / sum / h / cout
 *   gates      rca.fa{i}.xor_p, and_g, xor_sum, and_h, or_cout
 *   chain      cin of stage i+1 is the net rca.fa{i}.cout
 */
export function rippleCarryAdder(
  a: BitVector,
  b: BitVector,
  cin: Bit,
  options: RippleAdderOptions = {},
): RippleAdderResult {
  assertBitVector(a, 'rippleCarryAdder input a');
  assertBitVector(b, 'rippleCarryAdder input b');
  assertBit(cin, 'rippleCarryAdder input cin');

  const id = options.id ?? 'rca';
  const aNets = resolveNets(options.nets?.a, 'A', 'options.nets.a');
  const bNets = resolveNets(options.nets?.b, 'B', 'options.nets.b');
  const cinNet = options.nets?.cin ?? 'cin';

  // Input signals, reported back so the frontend can draw the input pins.
  const inputsA: Signal[] = a.map((value, index) => ({ net: aNets[index], value }));
  const inputsB: Signal[] = b.map((value, index) => ({ net: bNets[index], value }));
  const inputCin: Signal = { net: cinNet, value: cin };

  const stages: FullAdderResult[] = [];
  const sum: Signal[] = [];
  const carries: Signal[] = [inputCin]; // carries[0] = c0
  const gates: GateEvaluation[] = [];

  // `carry` is the wire entering the stage we are about to build. It starts as
  // the external carry-in and, after each stage, becomes that stage's cout.
  let carry: Signal = inputCin;

  inputsA.forEach((signalA, index) => {
    const stage = fullAdder(signalA.value, inputsB[index].value, carry.value, {
      id: `${id}.fa${index}`,
      nets: { a: signalA.net, b: inputsB[index].net, cin: carry.net },
    });

    stages.push(stage);
    sum.push(stage.sum);
    carries.push(stage.cout);
    gates.push(...stage.gates);

    carry = stage.cout; // <- the ripple: this stage's carry-out feeds the next stage
  });

  return {
    id,
    inputs: { a: inputsA, b: inputsB, cin: inputCin },
    stages,
    sum,
    carries,
    carryOut: carry,
    gates,
  };
}
