import type { Signal } from './types';

export interface ShifterResult {
  /** A shifted left by one: [0, A0, A1, ..., A6]. */
  readonly left: readonly Signal[];
  /** A shifted right by one: [A1, A2, ..., A7, 0]. */
  readonly right: readonly Signal[];
  /** The bit SHL pushes out: A[7]. */
  readonly leftCarryOut: Signal;
  /** The bit SHR pushes out: A[0]. */
  readonly rightCarryOut: Signal;
}

/**
 * Logical shifter. A shift by a fixed amount needs NO gates: it is only a
 * different way of connecting wires.
 *
 *   index  :   7   6   5   4   3   2   1   0   (0 = least significant)
 *   A      :  A7  A6  A5  A4  A3  A2  A1  A0
 *   SHL    :  A6  A5  A4  A3  A2  A1  A0   0     result[i] = A[i-1], result[0] = 0
 *   SHR    :   0  A7  A6  A5  A4  A3  A2  A1     result[i] = A[i+1], result[7] = 0
 *
 * The returned arrays contain the very same Signal objects as the input, so
 * the frontend can draw them as re-routed wires. The vacated position is
 * fed by the constant-0 wire. The bit that falls off the end is exposed
 * separately because it becomes the carry flag.
 *
 * Why this is still "gate-level": the shifted bits then pass through the
 * AND gates of the result multiplexer like every other result.
 */
export function buildShifter(a: readonly Signal[], zero: Signal): ShifterResult {
  return {
    left: [zero, ...a.slice(0, 7)],
    right: [...a.slice(1), zero],
    leftCarryOut: a[7],
    rightCarryOut: a[0],
  };
}
