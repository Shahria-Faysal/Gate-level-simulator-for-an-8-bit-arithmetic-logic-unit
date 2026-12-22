/**
 * TEST-ONLY reference model.
 *
 * This file deliberately uses ordinary arithmetic. It is an independent
 * oracle used to cross-check the gate-level engine. It must never be imported
 * by code under src/engine.
 */
import type { Bit } from '../engine/types';

export const BITS: readonly Bit[] = [0, 1];

export function referenceAdd(a: Bit, b: Bit, cin: Bit): { sum: Bit; carry: Bit } {
  const total = a + b + cin; // 0..3
  return {
    sum: (total % 2) as Bit,
    carry: (total >= 2 ? 1 : 0) as Bit,
  };
}

/* ---------- Phase 3 reference model (ordinary arithmetic, tests only) ---------- */

/** Two's complement reading of an 8-bit value, by plain arithmetic. */
export function referenceSigned(value: number): number {
  return value >= 128 ? value - 256 : value;
}

export interface ReferenceAddSub {
  result: number; // 0..255
  carry: Bit; // raw carry-out of bit 7
  borrow: Bit; // unsigned borrow (SUB only)
  zero: Bit;
  sign: Bit;
  overflow: Bit; // signed overflow
}

export function referenceAddSub(a: number, b: number, op: 'ADD' | 'SUB'): ReferenceAddSub {
  const exactSigned =
    op === 'ADD' ? referenceSigned(a) + referenceSigned(b) : referenceSigned(a) - referenceSigned(b);
  const wide = op === 'ADD' ? a + b : a + (255 - b) + 1; // A + NOT B + 1, 9 bits wide
  const result = wide % 256;
  return {
    result,
    carry: (wide >= 256 ? 1 : 0) as Bit,
    borrow: (op === 'SUB' && a < b ? 1 : 0) as Bit,
    zero: (result === 0 ? 1 : 0) as Bit,
    sign: (result >= 128 ? 1 : 0) as Bit,
    overflow: (exactSigned < -128 || exactSigned > 127 ? 1 : 0) as Bit,
  };
}

/* ---------- Phase 4 reference model: all eight ALU operations ---------- */

import type { AluOperation } from '../engine/types';

export interface ReferenceAlu {
  result: number;
  carry: Bit;
  zero: Bit;
  sign: Bit;
  overflow: Bit;
}

/** Independent oracle for the whole ALU, using ordinary arithmetic. Tests only. */
export function referenceAlu(a: number, b: number, op: AluOperation): ReferenceAlu {
  let result = 0;
  let carry: Bit = 0;
  let overflow: Bit = 0;

  switch (op) {
    case 'ADD':
    case 'SUB': {
      const r = referenceAddSub(a, b, op);
      result = r.result;
      carry = r.carry;
      overflow = r.overflow;
      break;
    }
    case 'AND':
      result = a & b;
      break;
    case 'OR':
      result = a | b;
      break;
    case 'XOR':
      result = a ^ b;
      break;
    case 'NOT':
      result = 255 - a;
      break;
    case 'SHL':
      result = (a * 2) % 256;
      carry = (a >= 128 ? 1 : 0) as Bit; // the bit that fell off the top
      break;
    case 'SHR':
      result = Math.floor(a / 2);
      carry = (a % 2) as Bit; // the bit that fell off the bottom
      break;
  }

  return {
    result,
    carry,
    zero: (result === 0 ? 1 : 0) as Bit,
    sign: (result >= 128 ? 1 : 0) as Bit,
    overflow,
  };
}
