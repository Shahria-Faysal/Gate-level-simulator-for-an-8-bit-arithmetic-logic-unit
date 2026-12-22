import { describe, expect, it } from 'vitest';
import { aluUnsigned } from '../engine';
import {
  activeGateId,
  buildCircuitTimeline,
  circuitReducer,
  circuitSignalAt,
  createCircuitState,
  gateStatus,
  nextGateId,
  type CircuitAction,
  type CircuitState,
} from '../state/circuit';
import { SPEED_LEVELS_MS } from '../state/simulator';

const sim = aluUnsigned(13, 5, 'ADD');
const tl = buildCircuitTimeline(sim);

describe('circuit events', () => {
  it('are the 8 conditioning gates followed by the 5 gates of each full adder, 48 in all', () => {
    expect(tl.total).toBe(48);
    const ids = tl.events.map((e) => e.gateId);
    expect(ids.slice(0, 8)).toEqual(Array.from({ length: 8 }, (_u, i) => `alu.xor_b${i}`));
    const stageGates = ['xor_p', 'and_g', 'xor_sum', 'and_h', 'or_cout'];
    for (let bit = 0; bit < 8; bit += 1) {
      const start = 8 + bit * 5;
      expect(ids.slice(start, start + 5)).toEqual(stageGates.map((g) => `alu.rca.fa${bit}.${g}`));
    }
  });

  it('are exactly the engine gates, in the engine order and unchanged (same records)', () => {
    tl.events.forEach((event, i) => expect(event).toBe(sim.gates[16 + i]));
  });

  it('every event can only read wires that are inputs or were produced by an earlier event', () => {
    tl.events.forEach((event, index) => {
      for (const pin of event.inputs) {
        const visibleFrom = tl.revealTick.get(pin.net);
        expect(visibleFrom, `${event.gateId} reads ${pin.net}`).toBeDefined();
        expect(visibleFrom!).toBeLessThanOrEqual(index);
      }
    });
  });

  it('is identical in structure for every operation', () => {
    const other = buildCircuitTimeline(aluUnsigned(200, 99, 'SUB'));
    expect(other.events.map((e) => e.gateId)).toEqual(tl.events.map((e) => e.gateId));
  });
});

describe('wire visibility (circuitSignalAt)', () => {
  const inputs = [...sim.inputs.a, ...sim.inputs.b, sim.selects.SUB];

  it('at tick 0 only the circuit inputs are visible', () => {
    for (const signal of inputs) expect(circuitSignalAt(tl, 0, signal)).toBe(signal.value);
    for (const event of tl.events) expect(circuitSignalAt(tl, 0, event.output)).toBe('X');
  });

  it.each([1, 8, 9, 13, 30, 47])('at tick %i exactly the first %i outputs are visible', (tick) => {
    tl.events.forEach((event, index) => {
      expect(circuitSignalAt(tl, tick, event.output)).toBe(index < tick ? event.output.value : 'X');
    });
  });

  it('at the end every wire shows the value the engine computed', () => {
    for (const event of tl.events) {
      expect(circuitSignalAt(tl, tl.total, event.output)).toBe(event.output.value);
    }
  });

  it('a completed gate keeps its value at every later tick', () => {
    tl.events.forEach((event, index) => {
      for (let tick = index + 1; tick <= tl.total; tick += 1) {
        expect(circuitSignalAt(tl, tick, event.output)).toBe(event.output.value);
      }
    });
  });
});

describe('gate status', () => {
  it('has no active gate and one next gate at tick 0', () => {
    expect(activeGateId(tl, 0)).toBeNull();
    expect(nextGateId(tl, 0)).toBe('alu.xor_b0');
    expect(gateStatus(tl, 0, 'alu.xor_b0')).toBe('next');
    expect(gateStatus(tl, 0, 'alu.xor_b1')).toBe('pending');
  });

  it('marks exactly one gate active and one next while running', () => {
    for (let tick = 1; tick < tl.total; tick += 1) {
      const statuses = tl.events.map((e) => gateStatus(tl, tick, e.gateId));
      expect(statuses.filter((s) => s === 'active')).toHaveLength(1);
      expect(statuses.filter((s) => s === 'next')).toHaveLength(1);
      expect(statuses.filter((s) => s === 'done')).toHaveLength(tick - 1);
      expect(tl.events[tick - 1].gateId).toBe(activeGateId(tl, tick));
      expect(tl.events[tick].gateId).toBe(nextGateId(tl, tick));
    }
  });

  it('has no next gate at the end, and the last gate is the active one', () => {
    expect(nextGateId(tl, tl.total)).toBeNull();
    expect(activeGateId(tl, tl.total)).toBe('alu.rca.fa7.or_cout');
  });

  it('knows nothing about gates outside the circuit', () => {
    expect(gateStatus(tl, 5, 'alu.dec.not_op0')).toBeUndefined();
  });
});

describe('connectivity tables', () => {
  it('drivers and consumers describe the netlist', () => {
    expect(tl.drivers.get('alu.rca.fa0.p')).toBe('alu.rca.fa0.xor_p');
    expect(tl.consumers.get('alu.rca.fa0.p')).toEqual(['alu.rca.fa0.xor_sum', 'alu.rca.fa0.and_h']);
    // the carry out of stage 0 is read by the same two gates of stage 1
    expect(tl.consumers.get('alu.rca.fa0.cout')).toEqual(['alu.rca.fa1.xor_sum', 'alu.rca.fa1.and_h']);
    expect(tl.drivers.has('A[3]')).toBe(false);
    expect(tl.inputLabels.get('A[3]')).toBe('Register A bit 3');
    expect(tl.inputLabels.get(sim.selects.SUB.net)).toMatch(/SUB select line/);
  });
});

describe('circuit playback reducer', () => {
  const base = createCircuitState(tl.total);
  const run = (state: CircuitState, ...actions: CircuitAction[]) => actions.reduce(circuitReducer, state);

  it('starts idle at tick 0 with nothing selected', () => {
    expect(base).toMatchObject({ total: 48, tick: 0, playing: false, selectedGateId: null });
  });

  it('STEP executes one event at a time and stops at the end', () => {
    let state = base;
    const ticks: number[] = [];
    for (let i = 0; i < 50; i += 1) {
      state = circuitReducer(state, { type: 'STEP' });
      ticks.push(state.tick);
    }
    expect(ticks.slice(0, 3)).toEqual([1, 2, 3]);
    expect(ticks[47]).toBe(48);
    expect(ticks[49]).toBe(48);
  });

  it('RUN executes everything; running again changes nothing', () => {
    const done = run(base, { type: 'RUN' });
    expect(done.tick).toBe(48);
    expect(circuitReducer(done, { type: 'RUN' })).toBe(done);
  });

  it('AUTO plays one event per tick, then stops by itself', () => {
    let state = circuitReducer(base, { type: 'TOGGLE_AUTO' });
    expect(state.playing).toBe(true);
    let ticks = 0;
    while (state.playing) {
      state = circuitReducer(state, { type: 'TICK' });
      ticks += 1;
    }
    expect(ticks).toBe(48);
    expect(state.tick).toBe(48);
  });

  it('pause keeps the position; resume continues; a finished run replays from the start', () => {
    const playing = run(base, { type: 'TOGGLE_AUTO' }, { type: 'TICK' }, { type: 'TICK' });
    const paused = circuitReducer(playing, { type: 'TOGGLE_AUTO' });
    expect(paused).toMatchObject({ playing: false, tick: 2 });
    expect(circuitReducer(paused, { type: 'TOGGLE_AUTO' })).toMatchObject({ playing: true, tick: 2 });
    const replay = run(base, { type: 'RUN' }, { type: 'TOGGLE_AUTO' });
    expect(replay).toMatchObject({ playing: true, tick: 0 });
  });

  it('STEP is ignored while playing; TICK is ignored when not playing', () => {
    const playing = circuitReducer(base, { type: 'TOGGLE_AUTO' });
    expect(circuitReducer(playing, { type: 'STEP' })).toBe(playing);
    expect(circuitReducer(base, { type: 'TICK' })).toBe(base);
  });

  it('RESET returns to tick 0 and keeps the selection and the speed', () => {
    const state = run(
      base,
      { type: 'SELECT_GATE', gateId: 'alu.rca.fa2.and_h' },
      { type: 'SET_SPEED', level: 7 },
      { type: 'RUN' },
      { type: 'RESET' },
    );
    expect(state).toMatchObject({ tick: 0, playing: false, selectedGateId: 'alu.rca.fa2.and_h', speedLevel: 7 });
  });

  it('speed is clamped to the available levels', () => {
    expect(circuitReducer(base, { type: 'SET_SPEED', level: -3 }).speedLevel).toBe(0);
    expect(circuitReducer(base, { type: 'SET_SPEED', level: 99 }).speedLevel).toBe(SPEED_LEVELS_MS.length - 1);
  });

  it('selecting a gate does not move the playback position', () => {
    const state = run(base, { type: 'STEP' }, { type: 'STEP' }, { type: 'SELECT_GATE', gateId: 'alu.xor_b5' });
    expect(state.tick).toBe(2);
    expect(state.selectedGateId).toBe('alu.xor_b5');
    expect(circuitReducer(state, { type: 'SELECT_GATE', gateId: null }).selectedGateId).toBeNull();
  });
});
