// @vitest-environment jsdom
/** Areas 11-12: step-by-step execution, input validation, edge cases. */
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../../App';
import { alu, aluUnsigned, numberToBits, opcodeFor, type Bit } from '../../engine';
import { circuitReducer, createCircuitState, type CircuitAction } from '../../state/circuit';
import { createInitialState, simulatorReducer, SPEED_LEVELS_MS, type SimulatorAction } from '../../state/simulator';
import { parseDecimal, parseHex } from '../../ui/format';
import { OPS, rng } from './oracle';

afterEach(cleanup);

describe('11. step-by-step execution', () => {
  it('stage mode stops after 16, 64, 96, 200, 215 and 216', () => {
    let state = createInitialState();
    const seen: number[] = [];
    for (let i = 0; i < 8; i += 1) {
      state = simulatorReducer(state, { type: 'STEP' });
      seen.push(state.tick);
    }
    expect(seen).toEqual([16, 64, 96, 200, 215, 216, 216, 216]);
  });

  it('gate mode takes exactly 216 presses, and mixing modes finishes the current stage', () => {
    let state = simulatorReducer(createInitialState(), { type: 'SET_STEP_UNIT', unit: 'gate' });
    for (let i = 1; i <= 216; i += 1) {
      state = simulatorReducer(state, { type: 'STEP' });
      expect(state.tick).toBe(i);
    }
    let mixed = simulatorReducer(createInitialState(), { type: 'SET_STEP_UNIT', unit: 'gate' });
    for (let i = 0; i < 20; i += 1) mixed = simulatorReducer(mixed, { type: 'STEP' });
    mixed = simulatorReducer(simulatorReducer(mixed, { type: 'SET_STEP_UNIT', unit: 'stage' }), { type: 'STEP' });
    expect(mixed.tick).toBe(64);
  });

  it('a stage step taken one gate before a boundary stops on that boundary', () => {
    for (const boundary of [16, 64, 96, 200, 215, 216]) {
      const state = { ...createInitialState(), tick: boundary - 1 };
      expect(simulatorReducer(state, { type: 'STEP' }).tick).toBe(boundary);
    }
  });

  it('5,000 random actions never break the overview state invariants', () => {
    const next = rng(99);
    let state = createInitialState();
    for (let n = 0; n < 5000; n += 1) {
      const actions: SimulatorAction[] = [
        { type: 'STEP' }, { type: 'RUN' }, { type: 'TOGGLE_AUTO' }, { type: 'TICK' }, { type: 'TICK' }, { type: 'RESET' },
        { type: 'SET_STEP_UNIT', unit: next(2) ? 'gate' : 'stage' },
        { type: 'SET_SPEED', level: next(30) - 10 },
        { type: 'TOGGLE_BIT', register: next(2) ? 'a' : 'b', index: next(8) },
        { type: 'SET_VALUE', register: 'a', value: next(400) - 50 },
        { type: 'SET_OPERATION', operation: OPS[next(8)] },
      ];
      const before = state;
      state = simulatorReducer(state, actions[next(actions.length)]);
      expect(state.tick >= 0 && state.tick <= 216).toBe(true);
      expect(state.playing && state.tick >= 216).toBe(false);
      expect(state.speedLevel >= 0 && state.speedLevel < SPEED_LEVELS_MS.length).toBe(true);
      // the cached engine result always belongs to the current inputs
      if (state.revision !== before.revision) {
        expect(state.sim).toEqual(alu(state.a, state.b, opcodeFor(state.operation)));
        expect(state.tick).toBe(0);
      }
    }
  });

  it('5,000 random actions never break the circuit state invariants', () => {
    const next = rng(5);
    let state = createCircuitState(48);
    for (let n = 0; n < 5000; n += 1) {
      const actions: CircuitAction[] = [
        { type: 'STEP' }, { type: 'RUN' }, { type: 'TOGGLE_AUTO' }, { type: 'TICK' }, { type: 'TICK' },
        { type: 'RESET' }, { type: 'SET_SPEED', level: next(30) - 10 },
      ];
      state = circuitReducer(state, actions[next(actions.length)]);
      expect(state.tick >= 0 && state.tick <= 48).toBe(true);
      expect(state.playing && state.tick >= 48).toBe(false);
    }
  });
});

describe('12. input validation', () => {
  it.each([-1, 256, 1.5, NaN, Infinity, '5', null, undefined])('numberToBits and SET_VALUE reject %s', (bad) => {
    expect(() => numberToBits(bad as number)).toThrow(RangeError);
    const state = createInitialState();
    expect(simulatorReducer(state, { type: 'SET_VALUE', register: 'a', value: bad as number })).toBe(state);
  });

  it('the ALU rejects wrong widths and non-bits', () => {
    const ok = numberToBits(0);
    const op = opcodeFor('ADD');
    expect(() => alu(ok.slice(1), ok, op)).toThrow(RangeError);
    expect(() => alu(ok, [...ok, 0], op)).toThrow(RangeError);
    expect(() => alu(ok, ok, [0, 0])).toThrow(RangeError);
    expect(() => alu([2 as Bit, ...ok.slice(1)], ok, op)).toThrow(TypeError);
    expect(() => alu(ok, ok, [0, 0, 2 as Bit])).toThrow(TypeError);
    expect(() => aluUnsigned(1, 2, 'MUL' as never)).toThrow(RangeError);
  });

  it.each(['', ' ', '-1', '+1', '256', '1.5', '1e2', '0x10', 'abc', '1 2'])('decimal parser rejects %j', (text) => {
    expect(parseDecimal(text)).toBeNull();
  });

  it.each(['', '0x', '100', 'g', '-1', '0x100', '1h'])('hex parser rejects %j', (text) => {
    expect(parseHex(text)).toBeNull();
  });

  it('parsers accept the extremes, padding and spaces', () => {
    expect([parseDecimal('0'), parseDecimal(' 255 '), parseDecimal('007')]).toEqual([0, 255, 7]);
    expect([parseHex('0'), parseHex('ff'), parseHex('0XFF'), parseHex(' 0x0d ')]).toEqual([0, 255, 255, 13]);
  });

  it('clearing a field and leaving it keeps the old value', async () => {
    render(<App />);
    const user = userEvent.setup({ delay: null });
    const field = screen.getByRole('textbox', { name: 'Register A decimal' });
    await user.clear(field);
    await user.tab();
    expect(field).toHaveProperty('value', '13');
  });
});
