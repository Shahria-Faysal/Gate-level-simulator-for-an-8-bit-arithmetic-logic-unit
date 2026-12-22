import type { Bit, BitVector, Signal } from './types';

/**
 * Encoding boundary between ordinary numbers (what a user types or sees) and
 * the bits the gate-level engine works on.
 *
 * Nothing in this file COMPUTES a result. It only converts representations:
 * a number into its binary digits and back. The engine never calls these
 * helpers while simulating; they run before and after the circuit.
 *
 * Like the rest of the engine this file uses no arithmetic operators; the
 * purity test scans it too.
 */

export const WIDTH = 8;
export const MAX_UNSIGNED = 255;

/** Type guard for a whole number in the 8-bit unsigned range 0..255. */
export function isUnsigned8(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_UNSIGNED;
}

/**
 * 13 -> [1,0,1,1,0,0,0,0]  (LSB first, always 8 entries).
 * Rejects anything that is not an integer from 0 to 255.
 */
export function numberToBits(value: number): Bit[] {
  if (!isUnsigned8(value)) {
    throw new RangeError(`Expected an integer from 0 to ${MAX_UNSIGNED}, received ${String(value)}`);
  }
  // toString(2) yields MSB-first text; reverse it so index 0 is the LSB.
  return [...value.toString(2).padStart(WIDTH, '0')].reverse().map((ch): Bit => (ch === '1' ? 1 : 0));
}

/** The values of a list of signals, in the same order. */
export function signalValues(signals: readonly Signal[]): Bit[] {
  return signals.map((signal) => signal.value);
}

/** [1,0,1,1,0,0,0,0] -> 13. Reads the bits as an unsigned number. */
export function bitsToUnsigned(bits: BitVector): number {
  return Number.parseInt([...bits].reverse().join(''), 2);
}

/**
 * The same 8 bits read as a two's complement SIGNED number (-128..127).
 * 0b01111111 -> 127, 0b10000000 -> -128, 0b11111111 -> -1.
 *
 * An Int8Array stores a byte as a signed 8-bit value, so putting the unsigned
 * reading into one reinterprets the same bits as two's complement. This is a
 * presentation helper only: the engine never uses signed numbers.
 */
export function bitsToSigned(bits: BitVector): number {
  return new Int8Array([bitsToUnsigned(bits)])[0];
}

/** MSB-first text such as "00010010", for display and test messages. */
export function bitsToBinaryString(bits: BitVector): string {
  return [...bits].reverse().join('');
}
