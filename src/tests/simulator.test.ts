import { describe, expect, it } from 'vitest';
import { bitsToUnsigned, signalValues } from '../engine';
import {
  SPEED_LEVELS_MS,
  createInitialState,
  simulatorReducer as reduce,
  type SimulatorAction,
  type SimulatorState,
} from '../state/simulator';

const resultOf = (state: SimulatorState) => bitsToUnsigned(signalValues(state.sim.result));
const apply = (state: SimulatorState, ...actions: SimulatorAction[]) => actions.reduce(reduce, state);

describe('initial state', () => {
  const state = createInitialState();

  it('starts with 13 ADD 5, idle, and the engine result already available', () => {
    expect(bitsToUnsigned(state.a)).toBe(13);
    expect(bitsToUnsigned(state.b)).toBe(5);
    expect(state.operation).toBe('ADD');
    expect(state.tick).toBe(0);
    expect(state.playing).toBe(false);
    expect(state.stepUnit).toBe('stage');
    expect(resultOf(state)).toBe(18); // produced by the gate-level engine
  });
});

describe('editing inputs re-runs the engine', () => {
  const base = createInitialState();

  it('toggling a bit changes the register and the engine result', () => {
    const next = reduce(base, { type: 'TOGGLE_BIT', register: 'a', index: 1 });
    expect(bitsToUnsigned(next.a)).toBe(15);
    expect(resultOf(next)).toBe(20);
    expect(next.sim).not.toBe(base.sim);
  });

  it('toggling twice restores the value', () => {
    const next = apply(
      base,
      { type: 'TOGGLE_BIT', register: 'b', index: 7 },
      { type: 'TOGGLE_BIT', register: 'b', index: 7 },
    );
    expect(bitsToUnsigned(next.b)).toBe(5);
  });

  it('SET_VALUE writes all eight bits', () => {
    const next = reduce(base, { type: 'SET_VALUE', register: 'a', value: 255 });
    expect(next.a).toEqual([1, 1, 1, 1, 1, 1, 1, 1]);
    expect(resultOf(next)).toBe(4); // 255 + 5 wraps in 8 bits; the carry flag is set
    expect(next.sim.flags.carry.value).toBe(1);
  });

  it.each([256, -1, 1.5, NaN])('SET_VALUE ignores %s', (value) => {
    expect(reduce(base, { type: 'SET_VALUE', register: 'a', value })).toBe(base);
  });

  it('changing the operation selects another circuit path', () => {
    const next = reduce(base, { type: 'SET_OPERATION', operation: 'SUB' });
    expect(next.sim.operation).toBe('SUB');
    expect(resultOf(next)).toBe(8);
    expect(reduce(next, { type: 'SET_OPERATION', operation: 'SUB' })).toBe(next);
  });

  it('any input change stops playback and returns to the start of the run', () => {
    const running = apply(base, { type: 'TOGGLE_AUTO' }, { type: 'TICK' });
    expect(running.playing).toBe(true);
    for (const action of [
      { type: 'TOGGLE_BIT', register: 'a', index: 0 },
      { type: 'SET_VALUE', register: 'b', value: 9 },
      { type: 'SET_OPERATION', operation: 'XOR' },
    ] as SimulatorAction[]) {
      const next = reduce(running, action);
      expect(next.playing).toBe(false);
      expect(next.tick).toBe(0);
    }
  });
});

describe('playback', () => {
  const base = createInitialState();
  const total = base.timeline.totalTicks;

  it('RUN reveals everything at once and does not recompute the circuit', () => {
    const next = reduce(base, { type: 'RUN' });
    expect(next.tick).toBe(total);
    expect(next.sim).toBe(base.sim);
    expect(reduce(next, { type: 'RUN' })).toBe(next);
  });

  it('STEP in stage mode walks the six stages, then stops', () => {
    const ticks: number[] = [];
    let state = base;
    for (let i = 0; i < 8; i += 1) {
      state = reduce(state, { type: 'STEP' });
      ticks.push(state.tick);
    }
    expect(ticks).toEqual([16, 64, 96, 200, 215, 216, 216, 216]);
  });

  it('STEP in gate mode advances one gate at a time', () => {
    const gate = reduce(base, { type: 'SET_STEP_UNIT', unit: 'gate' });
    const next = apply(gate, { type: 'STEP' }, { type: 'STEP' }, { type: 'STEP' });
    expect(next.tick).toBe(3);
  });

  it('AUTO RUN plays to the end and stops by itself', () => {
    let state = reduce(base, { type: 'TOGGLE_AUTO' });
    expect(state.playing).toBe(true);
    const ticks: number[] = [];
    while (state.playing) {
      state = reduce(state, { type: 'TICK' });
      ticks.push(state.tick);
    }
    expect(ticks).toEqual([16, 64, 96, 200, 215, 216]);
    expect(state.playing).toBe(false);
  });

  it('pausing keeps the position, and resuming continues from it', () => {
    const playing = apply(base, { type: 'TOGGLE_AUTO' }, { type: 'TICK' }, { type: 'TICK' });
    const paused = reduce(playing, { type: 'TOGGLE_AUTO' });
    expect(paused.playing).toBe(false);
    expect(paused.tick).toBe(64);
    const resumed = reduce(paused, { type: 'TOGGLE_AUTO' });
    expect(resumed.playing).toBe(true);
    expect(resumed.tick).toBe(64);
  });

  it('AUTO RUN after a finished run replays from the start', () => {
    const done = reduce(base, { type: 'RUN' });
    const replay = reduce(done, { type: 'TOGGLE_AUTO' });
    expect(replay.playing).toBe(true);
    expect(replay.tick).toBe(0);
  });

  it('STEP is ignored while playing; RUN finishes immediately', () => {
    const playing = reduce(base, { type: 'TOGGLE_AUTO' });
    expect(reduce(playing, { type: 'STEP' })).toBe(playing);
    const finished = reduce(playing, { type: 'RUN' });
    expect(finished.tick).toBe(total);
    expect(finished.playing).toBe(false);
  });

  it('TICK does nothing when not playing', () => {
    expect(reduce(base, { type: 'TICK' })).toBe(base);
  });

  it('RESET returns to the start but keeps the inputs', () => {
    const changed = apply(
      base,
      { type: 'SET_VALUE', register: 'a', value: 77 },
      { type: 'SET_OPERATION', operation: 'AND' },
      { type: 'RUN' },
      { type: 'RESET' },
    );
    expect(changed.tick).toBe(0);
    expect(changed.playing).toBe(false);
    expect(bitsToUnsigned(changed.a)).toBe(77);
    expect(changed.operation).toBe('AND');
  });
});

describe('speed', () => {
  const base = createInitialState();

  it('clamps to the available levels', () => {
    expect(reduce(base, { type: 'SET_SPEED', level: -4 }).speedLevel).toBe(0);
    expect(reduce(base, { type: 'SET_SPEED', level: 99 }).speedLevel).toBe(SPEED_LEVELS_MS.length - 1);
  });

  it('levels get faster: milliseconds per step strictly decrease', () => {
    for (let i = 1; i < SPEED_LEVELS_MS.length; i += 1) {
      expect(SPEED_LEVELS_MS[i]).toBeLessThan(SPEED_LEVELS_MS[i - 1]);
    }
  });
});
