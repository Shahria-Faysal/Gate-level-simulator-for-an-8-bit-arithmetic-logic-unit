import { describe, expect, it } from 'vitest';
import { ALU_OPERATIONS, aluUnsigned, bitsToUnsigned, signalValues } from '../engine';
import type { AluOperation } from '../engine';
import { referenceAlu } from './reference';

/**
 * Every operation, every operand pair (256 x 256 = 65,536), result and all
 * four flags, against an independent arithmetic oracle (test-only).
 * 8 operations x 65,536 = 524,288 full gate-level simulations.
 */
describe('ALU exhaustive check against the reference model', () => {
  it.each(ALU_OPERATIONS as AluOperation[])(
    '%s: all 65,536 operand pairs',
    (op) => {
      for (let a = 0; a <= 255; a += 1) {
        for (let b = 0; b <= 255; b += 1) {
          const r = aluUnsigned(a, b, op);
          const want = referenceAlu(a, b, op);
          const got = {
            result: bitsToUnsigned(signalValues(r.result)),
            carry: r.flags.carry.value,
            zero: r.flags.zero.value,
            sign: r.flags.sign.value,
            overflow: r.flags.overflow.value,
          };
          if (JSON.stringify(got) !== JSON.stringify(want) || r.operation !== op) {
            expect.fail(`Mismatch for ${a} ${op} ${b}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
          }
        }
      }
    },
    300_000,
  );
});
