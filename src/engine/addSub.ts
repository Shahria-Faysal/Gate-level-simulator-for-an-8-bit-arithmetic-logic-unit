import { numberToBits } from './encoding';
import { computeBorrow, computeFlags } from './flags';
import { assertBit, traceGate } from './gates';
import { assertBitVector, resolveNets, rippleCarryAdder } from './rippleAdder';
import type {
  AddSubOperation,
  AddSubOptions,
  AddSubResult,
  Bit,
  BitVector,
  GateEvaluation,
  Signal,
} from './types';

/**
 * The B-conditioning stage: eight XOR gates, bx[i] = B[i] XOR SUB.
 *
 * SUB = 0 passes B through; SUB = 1 inverts it (the "NOT B" of two's
 * complement). Shared by addSub and the full ALU so both use the very same
 * circuit.
 *
 *   gates   `${id}.xor_b{i}`      nets `${id}.b_cond[{i}]`
 */
export function conditionB(
  id: string,
  b: readonly Signal[],
  sub: Signal,
): { gates: GateEvaluation[]; outputs: Signal[] } {
  const gates = b.map((signalB, index) =>
    traceGate(`${id}.xor_b${index}`, 'XOR', [signalB, sub], `${id}.b_cond[${index}]`),
  );
  return { gates, outputs: gates.map((gate) => gate.output) };
}

/**
 * 8-bit adder/subtractor with status flags. ONE circuit does both operations.
 *
 * Subtraction uses two's complement:   A - B  =  A + (NOT B) + 1
 *
 *   NOT B is made by 8 XOR gates:  bx[i] = B[i] XOR SUB
 *     SUB = 0 -> bx = B          (XOR with 0 passes the bit through)
 *     SUB = 1 -> bx = NOT B      (XOR with 1 inverts the bit)
 *   The "+ 1" is the adder's carry-in: it is wired to SUB, so it is 1 only
 *   when subtracting.
 *
 * Block diagram:
 *
 *   B[i] --XOR-- SUB          (8 conditioning gates)
 *          |
 *          v   A[i]
 *     [ ripple-carry adder ]  <-- cin = SUB
 *          |        |
 *       result[7:0] carries c0..c8
 *          |        |
 *          +--> flags (C, Z, S, V) and borrow
 *
 * Gate budget: 8 conditioning + 40 adder + 9 flag + 2 borrow = 59 gates.
 *
 * Nets (default id "addsub"):
 *   A[i], B[i], SUB                       external inputs
 *   addsub.b_cond[i]                      conditioned B
 *   addsub.rca.fa{i}.{p,g,sum,h,cout}     adder stages
 *   addsub.zero / overflow / borrow ...   flag and borrow wires
 *
 * @param a    8 bits, LSB first
 * @param b    8 bits, LSB first
 * @param sub  0 = ADD, 1 = SUB
 */
export function addSub(
  a: BitVector,
  b: BitVector,
  sub: Bit,
  options: AddSubOptions = {},
): AddSubResult {
  assertBitVector(a, 'addSub input a');
  assertBitVector(b, 'addSub input b');
  assertBit(sub, 'addSub input sub');

  const id = options.id ?? 'addsub';
  const aNets = resolveNets(options.nets?.a, 'A', 'options.nets.a');
  const bNets = resolveNets(options.nets?.b, 'B', 'options.nets.b');
  const subSignal: Signal = { net: options.nets?.sub ?? 'SUB', value: sub };

  const inputsA: Signal[] = a.map((value, index) => ({ net: aNets[index], value }));
  const inputsB: Signal[] = b.map((value, index) => ({ net: bNets[index], value }));

  // Stage 1: B conditioning. The SUB wire fans out to all eight XOR gates.
  const { gates: conditioning, outputs: conditionedB } = conditionB(id, inputsB, subSignal);

  // Stage 2: ripple-carry adder. It is fed the conditioned B values and the
  // SUB wire as carry-in (the "+ 1" of two's complement).
  const adder = rippleCarryAdder(
    inputsA.map((signal) => signal.value),
    conditionedB.map((signal) => signal.value),
    subSignal.value,
    {
      id: `${id}.rca`,
      nets: {
        a: inputsA.map((signal) => signal.net),
        b: conditionedB.map((signal) => signal.net),
        cin: subSignal.net,
      },
    },
  );

  // Stage 3: flags and borrow, built from the adder's own wires.
  const { flags, gates: flagGates } = computeFlags(id, adder.sum, adder.carries);
  const { borrow, gates: borrowGates } = computeBorrow(id, adder.carryOut, subSignal);

  return {
    id,
    operation: subSignal.value === 1 ? 'SUB' : 'ADD',
    inputs: { a: inputsA, b: inputsB, sub: subSignal },
    conditionedB,
    conditioning,
    adder,
    result: adder.sum,
    carries: adder.carries,
    flags,
    borrow,
    gates: [...conditioning, ...adder.gates, ...flagGates, ...borrowGates],
  };
}

/**
 * Convenience wrapper for 8-bit UNSIGNED numbers (0..255).
 *
 * The numbers are converted to bits (an encoding step, see encoding.ts) and
 * then everything is done by addSub's gates. The returned result contains
 * bits and signals only; no numeric answer is computed here.
 */
export function addSubUnsigned(a: number, b: number, operation: AddSubOperation): AddSubResult {
  if (operation !== 'ADD' && operation !== 'SUB') {
    throw new RangeError(`operation must be 'ADD' or 'SUB', received ${String(operation)}`);
  }
  return addSub(numberToBits(a), numberToBits(b), operation === 'SUB' ? 1 : 0);
}
