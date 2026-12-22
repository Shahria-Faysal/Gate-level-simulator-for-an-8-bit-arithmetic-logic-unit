import { describe, expect, it } from 'vitest';
import {
  ALU_OPERATIONS,
  aluUnsigned,
  bitsToUnsigned,
  signalValues,
} from '../engine';
import {
  buildTimeline,
  nextGateTick,
  nextStageTick,
  progressAt,
  signalAt,
  stageStatus,
} from '../state/timeline';

const sim = aluUnsigned(13, 5, 'ADD');
const timeline = buildTimeline(sim);

describe('timeline stages', () => {
  it('splits the 215 gates into five stages plus the register latch', () => {
    expect(timeline.stages.map((s) => s.id)).toEqual([
      'decode', 'arithmetic', 'logic', 'multiplex', 'flags', 'register',
    ]);
    expect(timeline.stages.map((s) => s.gateCount)).toEqual([16, 48, 32, 104, 15, 0]);
    expect(timeline.stages.map((s) => s.endTick)).toEqual([16, 64, 96, 200, 215, 216]);
    expect(timeline.gateCount).toBe(215);
    expect(timeline.totalTicks).toBe(216);
  });

  it('stages are contiguous: each starts where the previous one ended', () => {
    timeline.stages.forEach((stage, i) => {
      expect(stage.startTick).toBe(i === 0 ? 0 : timeline.stages[i - 1].endTick);
    });
  });

  it('is identical for every operation (the circuit does not change, only its values)', () => {
    for (const op of ALU_OPERATIONS) {
      const other = buildTimeline(aluUnsigned(200, 99, op));
      expect(other.stages.map((s) => s.endTick)).toEqual(timeline.stages.map((s) => s.endTick));
    }
  });
});

describe('signalAt: what is visible at each tick', () => {
  const inputs = [...sim.inputs.a, ...sim.inputs.b, ...sim.inputs.opcode, sim.inputs.zero];

  it('at tick 0 only the primary inputs are visible', () => {
    for (const signal of inputs) expect(signalAt(timeline, 0, signal)).toBe(signal.value);
    for (const gate of sim.gates) expect(signalAt(timeline, 0, gate.output)).toBe('X');
  });

  it.each([1, 16, 64, 100, 214, 215])('at tick %i exactly the first %i gate outputs are visible', (tick) => {
    sim.gates.forEach((gate, index) => {
      const expected = index < tick ? gate.output.value : 'X';
      expect(signalAt(timeline, tick, gate.output)).toBe(expected);
    });
  });

  it('at the final tick every wire shows exactly the value the engine computed', () => {
    for (const gate of sim.gates) {
      expect(signalAt(timeline, timeline.totalTicks, gate.output)).toBe(gate.output.value);
    }
    const resultBits = sim.result.map((s) => signalAt(timeline, timeline.totalTicks, s));
    expect(bitsToUnsigned(resultBits as (0 | 1)[])).toBe(18);
    expect(resultBits).toEqual(signalValues(sim.result));
  });

  it('shifter outputs are wires, so they are visible from tick 0', () => {
    for (const signal of [...sim.units.shift.left, ...sim.units.shift.right]) {
      expect(signalAt(timeline, 0, signal)).not.toBe('X');
    }
  });

  it('a wire nobody drives is never visible', () => {
    expect(signalAt(timeline, 999, { net: 'not-a-wire', value: 1 })).toBe('X');
  });

  it('visibility only ever grows as the tick increases', () => {
    for (const gate of sim.gates) {
      let seen = false;
      for (let tick = 0; tick <= timeline.totalTicks; tick += 1) {
        const visible = signalAt(timeline, tick, gate.output) !== 'X';
        if (seen) expect(visible).toBe(true);
        seen = seen || visible;
      }
    }
  });
});

describe('stepping', () => {
  it('stage steps land on the stage boundaries', () => {
    const ticks: number[] = [];
    let tick = 0;
    for (let i = 0; i < 8; i += 1) {
      tick = nextStageTick(timeline, tick);
      ticks.push(tick);
    }
    expect(ticks).toEqual([16, 64, 96, 200, 215, 216, 216, 216]);
  });

  it('a stage step from the middle of a stage finishes that stage', () => {
    expect(nextStageTick(timeline, 20)).toBe(64);
    expect(nextStageTick(timeline, 64)).toBe(96);
  });

  it('gate steps advance by one and stop at the end', () => {
    expect(nextGateTick(timeline, 0)).toBe(1);
    expect(nextGateTick(timeline, 215)).toBe(216);
    expect(nextGateTick(timeline, 216)).toBe(216);
  });
});

describe('stage status and progress', () => {
  const [decode, arithmetic, , , , register] = timeline.stages;

  it('stageStatus moves pending -> active -> done', () => {
    expect(stageStatus(decode, 0)).toBe('pending');
    expect(stageStatus(decode, 1)).toBe('active');
    expect(stageStatus(decode, 15)).toBe('active');
    expect(stageStatus(decode, 16)).toBe('done');
    expect(stageStatus(arithmetic, 16)).toBe('pending');
    expect(stageStatus(arithmetic, 17)).toBe('active');
  });

  it('the output register is pending until the final tick, then done', () => {
    expect(stageStatus(register, 215)).toBe('pending');
    expect(stageStatus(register, 216)).toBe('done');
  });

  it('progressAt reports phase, stage and gate counts', () => {
    expect(progressAt(timeline, 0)).toMatchObject({ phase: 'idle', stageNumber: 1, gatesDone: 0 });
    expect(progressAt(timeline, 20)).toMatchObject({ phase: 'partial', stageNumber: 2, gatesDone: 20 });
    expect(progressAt(timeline, 216)).toMatchObject({ phase: 'complete', stage: null, gatesDone: 215, stageNumber: 6 });
    expect(progressAt(timeline, 20).stage?.id).toBe('arithmetic');
  });
});
