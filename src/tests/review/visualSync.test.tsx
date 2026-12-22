// @vitest-environment jsdom
/**
 * Area 10: what each view draws at every tick. The reveal schedule below is
 * derived by hand from the block order, NOT from state/timeline.ts.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { aluUnsigned, type AluOperation } from '../../engine';
import { buildCircuitTimeline } from '../../state/circuit';
import { buildTimeline } from '../../state/timeline';
import { CircuitPanel } from '../../ui/circuit/CircuitPanel';
import { AluDiagram } from '../../ui/diagram/AluDiagram';
import { bit, expected, OPS } from './oracle';

afterEach(cleanup);

/* Tick at which a wire first appears. Decoder 0-15, B XOR 16-23, adder 24-63,
   logic 64-95, mux 96-199 (13 per bit), flags 200-214, register 216. */
const AT = {
  select: (k: number) => 8 + k,
  condB: (i: number) => 17 + i,
  sum: (i: number) => 27 + 5 * i,
  carry: (k: number) => (k === 0 ? 9 : 24 + 5 * k),
  logic: (unit: number, i: number) => 65 + 8 * unit + i,
  result: (i: number) => 109 + 13 * i,
  flagC: 205,
  flagV: 207,
  flagZ: 215,
  latch: 216,
};

const CASES: readonly (readonly [number, number])[] = [[13, 5], [255, 1], [127, 128]];

describe.each(OPS)('10. overview diagram, %s', (op: AluOperation) => {
  it.each(CASES)('A=%i B=%i: every bit is correct at every tick 0..216', (a, b) => {
    const sim = aluUnsigned(a, b, op);
    const timeline = buildTimeline(sim);
    const want = expected(a, b, op);
    const bPrime = op === 'SUB' ? 255 - b : b;
    const cin = op === 'SUB' ? 1 : 0;
    const sum = (a + bPrime + cin) % 256;
    const view = render(<AluDiagram sim={sim} timeline={timeline} tick={0} playing={false} />);
    const get = (id: string) => view.container.querySelector(`[data-testid="${id}"]`)!;
    const failures: string[] = [];

    for (let tick = 0; tick <= 216; tick += 1) {
      view.rerender(<AluDiagram sim={sim} timeline={timeline} tick={tick} playing={false} />);
      const see = (visibleFrom: number, value: number) => (tick >= visibleFrom ? String(value) : 'X');
      const word = (value: number, from: (i: number) => number) =>
        Array.from({ length: 8 }, (_u, k) => see(from(7 - k), bit(value, 7 - k))).join('');
      const same = (id: string, attr: string, value: string) => {
        const got = get(id).getAttribute(attr);
        if (got !== value) failures.push(`tick ${tick} ${id}: ${got} != ${value}`);
      };

      same('strip-cond-b', 'data-bits', word(bPrime, AT.condB));
      same('strip-sum', 'data-bits', word(sum, AT.sum));
      [a & b, a | b, a ^ b, 255 - a].forEach((value, unit) =>
        same(`strip-${['and', 'or', 'xor', 'not'][unit]}`, 'data-bits', word(value, (i) => AT.logic(unit, i))),
      );
      for (let k = 0; k <= 8; k += 1) {
        const carry = (a % 2 ** k) + (bPrime % 2 ** k) + cin >= 2 ** k ? 1 : 0;
        same(`carry-${k}`, 'data-bit', see(AT.carry(k), carry));
      }
      OPS.forEach((name, k) => same(`select-${name}`, 'data-state', see(AT.select(k), name === op ? 1 : 0)));
      same('strip-result', 'data-bits', word(want.result, () => AT.latch));
      same('flag-carry', 'data-state', see(AT.flagC, want.carry));
      same('flag-zero', 'data-state', see(AT.flagZ, want.zero));
      same('flag-sign', 'data-state', see(AT.result(7), want.sign));
      same('flag-overflow', 'data-state', see(AT.flagV, want.overflow));
    }
    expect(failures.slice(0, 5)).toEqual([]);
  }, 60_000);
});

describe('10. the two views use independent playback positions', () => {
  it('the circuit treats SUB as an input, so it shows it before the overview has decoded the opcode', () => {
    const sim = aluUnsigned(13, 5, 'SUB');
    expect(buildCircuitTimeline(sim).revealTick.get(sim.selects.SUB.net)).toBe(0);
    expect(buildTimeline(sim).revealTick.get(sim.selects.SUB.net)).toBe(AT.select(1));
    const panel = render(<CircuitPanel sim={sim} />);
    expect(panel.getByTestId('value-sub').getAttribute('data-bit')).toBe('1');
  });
});
