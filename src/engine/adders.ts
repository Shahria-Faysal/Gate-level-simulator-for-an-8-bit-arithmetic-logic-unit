import { assertBit, traceGate } from './gates';
import type {
  Bit,
  FullAdderOptions,
  FullAdderResult,
  HalfAdderOptions,
  HalfAdderResult,
  Signal,
} from './types';

/**
 * 1-bit half adder: adds two bits, no carry-in.
 *
 *   sum   = a XOR b
 *   carry = a AND b
 *
 * Gates (ids are prefixed with `options.id`, default "ha"):
 *   ha.xor_sum   XOR(a, b) -> ha.sum
 *   ha.and_carry AND(a, b) -> ha.carry
 *
 * The two input signals are created once and shared by both gates, which is
 * how fan-out works here: one wire feeding two gate pins.
 */
export function halfAdder(a: Bit, b: Bit, options: HalfAdderOptions = {}): HalfAdderResult {
  assertBit(a, 'halfAdder input a');
  assertBit(b, 'halfAdder input b');

  const id = options.id ?? 'ha';

  // External input wires. Names can be overridden so a caller can connect
  // this adder to wires that already exist elsewhere in a larger circuit.
  const inA: Signal = { net: options.nets?.a ?? `${id}.a`, value: a };
  const inB: Signal = { net: options.nets?.b ?? `${id}.b`, value: b };

  const xorSum = traceGate(`${id}.xor_sum`, 'XOR', [inA, inB], `${id}.sum`);
  const andCarry = traceGate(`${id}.and_carry`, 'AND', [inA, inB], `${id}.carry`);

  return {
    id,
    inputs: { a: inA, b: inB },
    sum: xorSum.output,
    carry: andCarry.output,
    gates: [xorSum, andCarry],
  };
}

/**
 * 1-bit full adder: adds a, b and a carry-in.
 *
 *   P    = A XOR B        propagate: "the carry-in would pass through"
 *   G    = A AND B        generate:  "this stage creates a carry by itself"
 *   SUM  = P XOR Cin
 *   H    = P AND Cin      carry-in that propagates through
 *   Cout = G OR H
 *
 * Five gates (ids prefixed with `options.id`, default "fa"):
 *   fa.xor_p    XOR(a, b)    -> fa.p
 *   fa.and_g    AND(a, b)    -> fa.g
 *   fa.xor_sum  XOR(p, cin)  -> fa.sum
 *   fa.and_h    AND(p, cin)  -> fa.h
 *   fa.or_cout  OR(g, h)     -> fa.cout
 *
 * How the result is produced: each gate is evaluated by traceGate, and the
 * `output` signal of one gate object is passed directly as an input to the
 * next. Nothing here adds, compares or counts bits.
 *
 * The `gates` array is in topological order: every gate appears after the
 * gates that drive its inputs.
 */
export function fullAdder(
  a: Bit,
  b: Bit,
  cin: Bit,
  options: FullAdderOptions = {},
): FullAdderResult {
  assertBit(a, 'fullAdder input a');
  assertBit(b, 'fullAdder input b');
  assertBit(cin, 'fullAdder input cin');

  const id = options.id ?? 'fa';

  // External input wires (names overridable, see halfAdder).
  const inA: Signal = { net: options.nets?.a ?? `${id}.a`, value: a };
  const inB: Signal = { net: options.nets?.b ?? `${id}.b`, value: b };
  const inCin: Signal = { net: options.nets?.cin ?? `${id}.cin`, value: cin };

  // Level 1: gates that depend only on the external inputs.
  const xorP = traceGate(`${id}.xor_p`, 'XOR', [inA, inB], `${id}.p`);
  const andG = traceGate(`${id}.and_g`, 'AND', [inA, inB], `${id}.g`);

  // Level 2: gates that consume P.
  const xorSum = traceGate(`${id}.xor_sum`, 'XOR', [xorP.output, inCin], `${id}.sum`);
  const andH = traceGate(`${id}.and_h`, 'AND', [xorP.output, inCin], `${id}.h`);

  // Level 3: carry-out combines the "generated" and "propagated" carries.
  const orCout = traceGate(`${id}.or_cout`, 'OR', [andG.output, andH.output], `${id}.cout`);

  return {
    id,
    inputs: { a: inA, b: inB, cin: inCin },
    p: xorP.output,
    g: andG.output,
    h: andH.output,
    sum: xorSum.output,
    cout: orCout.output,
    gates: [xorP, andG, xorSum, andH, orCout],
  };
}
