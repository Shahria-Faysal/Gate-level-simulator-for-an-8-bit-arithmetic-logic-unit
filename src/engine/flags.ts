import { traceGate } from './gates';
import type { FlagSet, GateEvaluation, Signal } from './types';

export interface FlagsComputation {
  readonly flags: FlagSet;
  /** Only the gates the flag logic added (carry and sign are plain wires and add none). */
  readonly gates: readonly GateEvaluation[];
}

export interface ZeroComputation {
  readonly zero: Signal;
  readonly gates: readonly GateEvaluation[];
}

/**
 * Zero detector: zero = NOT(r0 OR r1 OR ... OR r7).
 *
 * Seven OR gates in a balanced tree (depth 3, as real hardware would do it)
 * followed by one NOT:
 *
 *   r0 r1   r2 r3   r4 r5   r6 r7
 *    \ /     \ /     \ /     \ /
 *    or_01   or_23   or_45   or_67
 *       \     /         \     /
 *       or_0123         or_4567
 *             \          /
 *              or_all  -> NOT -> zero
 *
 * Gates `${id}.or_01` ... `${id}.or_all`, `${id}.not_zero`; the output net is `${id}.zero`.
 */
export function computeZero(id: string, result: readonly Signal[]): ZeroComputation {
  const [r0, r1, r2, r3, r4, r5, r6, r7] = result;

  const or01 = traceGate(`${id}.or_01`, 'OR', [r0, r1], `${id}.n01`);
  const or23 = traceGate(`${id}.or_23`, 'OR', [r2, r3], `${id}.n23`);
  const or45 = traceGate(`${id}.or_45`, 'OR', [r4, r5], `${id}.n45`);
  const or67 = traceGate(`${id}.or_67`, 'OR', [r6, r7], `${id}.n67`);
  const or0123 = traceGate(`${id}.or_0123`, 'OR', [or01.output, or23.output], `${id}.n0123`);
  const or4567 = traceGate(`${id}.or_4567`, 'OR', [or45.output, or67.output], `${id}.n4567`);
  const orAll = traceGate(`${id}.or_all`, 'OR', [or0123.output, or4567.output], `${id}.any_bit_set`);
  const notZero = traceGate(`${id}.not_zero`, 'NOT', [orAll.output], `${id}.zero`);

  return {
    zero: notZero.output,
    gates: [or01, or23, or45, or67, or0123, or4567, orAll, notZero],
  };
}

/**
 * Flags for the stand-alone add/subtract unit (Phase 3).
 *
 *   Carry (C)     = c8, the carry-out of stage 7. A tap on that wire: no gate.
 *   Sign (S)      = result[7], the most significant bit. A tap: no gate.
 *   Overflow (V)  = c7 XOR c8. One XOR gate.
 *   Zero (Z)      = see computeZero.
 *
 * Why V = c7 XOR c8: in two's complement, signed overflow means the result's
 * sign is wrong. Look at the last stage: the carry INTO the sign bit (c7) and
 * the carry OUT of it (c8) normally agree. If they differ, the sign bit was
 * flipped by a carry that either arrived without leaving, or left without
 * arriving, which is exactly signed overflow. For example 127 + 1: c7 = 1 but
 * c8 = 0, so V = 1. And 255 + 1: c7 = 1 and c8 = 1, so V = 0 (it is -1 + 1,
 * which fits in signed 8 bits even though the unsigned carry is 1).
 *
 * The same formula holds for subtraction, because SUB runs through the same
 * adder (A + NOT B + 1).
 *
 * @param id       prefix for the gates and nets created here
 * @param result   the 8 result signals, LSB first
 * @param carries  the 9 carry signals c0..c8
 */
export function computeFlags(
  id: string,
  result: readonly Signal[],
  carries: readonly Signal[],
): FlagsComputation {
  const c7 = carries[7];
  const c8 = carries[8];

  const xorOverflow = traceGate(`${id}.xor_overflow`, 'XOR', [c7, c8], `${id}.overflow`);
  const zero = computeZero(id, result);

  return {
    flags: {
      carry: c8,
      zero: zero.zero,
      sign: result[7],
      overflow: xorOverflow.output,
    },
    gates: [xorOverflow, ...zero.gates],
  };
}

export interface BorrowComputation {
  readonly borrow: Signal;
  readonly gates: readonly GateEvaluation[];
}

/**
 * Unsigned borrow, derived from the carry-out and the SUB control wire.
 *
 *   borrow = SUB AND NOT(carry-out)
 *
 * Subtraction is done as A + NOT B + 1. The carry-out of that addition is 1
 * exactly when A >= B (no borrow was needed), so a borrow is the INVERSE of
 * the carry: borrow = NOT carry. During ADD there is no borrow concept, so
 * the AND with SUB forces it to 0.
 *
 *   13 - 5 :  carry = 1  ->  borrow = 0
 *    0 - 1 :  carry = 0  ->  borrow = 1
 */
export function computeBorrow(id: string, carryOut: Signal, sub: Signal): BorrowComputation {
  const notCarry = traceGate(`${id}.not_carry`, 'NOT', [carryOut], `${id}.no_carry`);
  const andBorrow = traceGate(`${id}.and_borrow`, 'AND', [sub, notCarry.output], `${id}.borrow`);
  return { borrow: andBorrow.output, gates: [notCarry, andBorrow] };
}

export interface AluFlagInputs {
  /** The final 8 result signals (the multiplexer output), LSB first. */
  readonly result: readonly Signal[];
  /** The adder's carry chain c0..c8. */
  readonly carries: readonly Signal[];
  /** ADD OR SUB select line. */
  readonly arith: Signal;
  /** SHL select line. */
  readonly shiftLeft: Signal;
  /** SHR select line. */
  readonly shiftRight: Signal;
  /** The bit SHL pushes out (A[7]). */
  readonly leftOut: Signal;
  /** The bit SHR pushes out (A[0]). */
  readonly rightOut: Signal;
}

/**
 * Flags for the full ALU. Every flag is computed from the FINAL result and
 * the select lines, so a unit that was not selected can never leak into them.
 *
 *   Sign (S)     = result[7]                                       (wire, no gate)
 *   Zero (Z)     = NOR of the 8 final result bits                  (8 gates)
 *   Carry (C)    = (arith AND c8) OR (shl AND A[7]) OR (shr AND A[0])   (5 gates)
 *                  ADD/SUB: adder carry-out. SHL/SHR: the bit shifted out.
 *                  Logical operations: all three terms are 0, so C = 0.
 *   Overflow (V) = arith AND (c7 XOR c8)                           (2 gates)
 *                  Signed overflow exists only for ADD/SUB; 0 for everything else.
 *
 * Total: 15 gates.
 *
 *   gates  `${id}.and_c_arith`, `and_c_shl`, `and_c_shr`, `or_c_shift`, `or_carry`,
 *          `xor_ov_raw`, `and_overflow`, plus the zero tree (`or_01` ... `not_zero`)
 *   nets   `${id}.carry`, `${id}.overflow`, `${id}.zero`
 */
export function computeAluFlags(id: string, input: AluFlagInputs): FlagsComputation {
  const { result, carries, arith, shiftLeft, shiftRight, leftOut, rightOut } = input;
  const c7 = carries[7];
  const c8 = carries[8];

  // Carry
  const andCArith = traceGate(`${id}.and_c_arith`, 'AND', [arith, c8], `${id}.c_arith`);
  const andCShl = traceGate(`${id}.and_c_shl`, 'AND', [shiftLeft, leftOut], `${id}.c_shl`);
  const andCShr = traceGate(`${id}.and_c_shr`, 'AND', [shiftRight, rightOut], `${id}.c_shr`);
  const orCShift = traceGate(`${id}.or_c_shift`, 'OR', [andCShl.output, andCShr.output], `${id}.c_shift`);
  const orCarry = traceGate(`${id}.or_carry`, 'OR', [andCArith.output, orCShift.output], `${id}.carry`);

  // Overflow
  const xorOvRaw = traceGate(`${id}.xor_ov_raw`, 'XOR', [c7, c8], `${id}.ov_raw`);
  const andOverflow = traceGate(`${id}.and_overflow`, 'AND', [arith, xorOvRaw.output], `${id}.overflow`);

  // Zero
  const zero = computeZero(id, result);

  return {
    flags: {
      carry: orCarry.output,
      zero: zero.zero,
      sign: result[7],
      overflow: andOverflow.output,
    },
    gates: [
      andCArith, andCShl, andCShr, orCShift, orCarry,
      xorOvRaw, andOverflow,
      ...zero.gates,
    ],
  };
}
