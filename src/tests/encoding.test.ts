import { describe, expect, it } from 'vitest';
import {
  bitsToBinaryString,
  bitsToSigned,
  bitsToUnsigned,
  isUnsigned8,
  numberToBits,
} from '../engine';
import type { Bit } from '../engine';

describe('numberToBits (LSB first)', () => {
  it.each([
    [0, [0, 0, 0, 0, 0, 0, 0, 0]],
    [1, [1, 0, 0, 0, 0, 0, 0, 0]],
    [5, [1, 0, 1, 0, 0, 0, 0, 0]],
    [13, [1, 0, 1, 1, 0, 0, 0, 0]],
    [128, [0, 0, 0, 0, 0, 0, 0, 1]],
    [255, [1, 1, 1, 1, 1, 1, 1, 1]],
  ] as [number, Bit[]][])('%i -> %j', (value, bits) => {
    expect(numberToBits(value)).toEqual(bits);
  });

  it.each([-1, 256, 1000, 1.5, NaN, Infinity, '5' as unknown as number, null as unknown as number])(
    'rejects %j',
    (value) => {
      expect(() => numberToBits(value)).toThrow(RangeError);
    },
  );

  it('isUnsigned8 accepts exactly the integers 0..255', () => {
    expect(isUnsigned8(0)).toBe(true);
    expect(isUnsigned8(255)).toBe(true);
    expect(isUnsigned8(256)).toBe(false);
    expect(isUnsigned8(-1)).toBe(false);
    expect(isUnsigned8(2.5)).toBe(false);
  });
});

describe('bit readers', () => {
  it('round-trips every value from 0 to 255', () => {
    for (let value = 0; value <= 255; value += 1) {
      expect(bitsToUnsigned(numberToBits(value))).toBe(value);
    }
  });

  it.each([
    [0, 0],
    [1, 1],
    [127, 127],
    [128, -128],
    [200, -56],
    [255, -1],
  ])('unsigned %i reads as signed %i', (unsigned, signed) => {
    expect(bitsToSigned(numberToBits(unsigned))).toBe(signed);
  });

  it('formats MSB first', () => {
    expect(bitsToBinaryString(numberToBits(18))).toBe('00010010');
  });
});
