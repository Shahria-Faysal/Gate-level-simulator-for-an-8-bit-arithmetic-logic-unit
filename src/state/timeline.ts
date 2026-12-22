import type { AluBlockKind, AluResult, Bit, Signal } from '../engine';

/**
 * Playback timeline for one ALU run.
 *
 * The engine has already computed every gate of the circuit. The UI does not
 * recalculate anything; it only decides HOW MUCH of that finished result to
 * reveal, using a position called the tick:
 *
 *   tick t (0 <= t <= gateCount)   the first t gates, in the engine's
 *                                  evaluation order, have been evaluated
 *   tick gateCount + 1             the output register has latched the result
 *
 * A wire is visible at tick t when the gate that drives it is among the first
 * t gates (primary inputs are always visible). That single rule, signalAt, is
 * how every bit, lamp and wire in the interface decides what to show.
 */

/** A wire value as the interface sees it: 0, 1, or 'X' (not driven yet). */
export type SignalState = Bit | 'X';

export type StageId = 'decode' | 'arithmetic' | 'logic' | 'multiplex' | 'flags' | 'register';

export interface Stage {
  readonly id: StageId;
  readonly label: string;
  /** Engine blocks that are evaluated during this stage. */
  readonly blockKinds: readonly AluBlockKind[];
  /** Tick at which the stage begins (gates evaluated before it). */
  readonly startTick: number;
  /** Tick at which the stage is complete. */
  readonly endTick: number;
  readonly gateCount: number;
}

export interface Timeline {
  readonly stages: readonly Stage[];
  /** Number of gates in the circuit (215). */
  readonly gateCount: number;
  /** gateCount + 1: the extra tick is the output-register latch. */
  readonly totalTicks: number;
  /** Tick at which each wire becomes visible. Primary inputs: 0. */
  readonly revealTick: ReadonlyMap<string, number>;
}

export type StageStatus = 'pending' | 'active' | 'done';

/** Display stages, in evaluation order. The shifter has no gates, so it rides with the logic unit. */
const STAGE_PLAN: readonly { id: StageId; label: string; blockKinds: readonly AluBlockKind[] }[] = [
  { id: 'decode', label: 'Opcode decoder', blockKinds: ['decoder'] },
  { id: 'arithmetic', label: 'Arithmetic unit', blockKinds: ['operand-conditioner', 'ripple-adder'] },
  { id: 'logic', label: 'Logic and shift units', blockKinds: ['logic-unit', 'shifter'] },
  { id: 'multiplex', label: 'Multiplexer', blockKinds: ['result-select'] },
  { id: 'flags', label: 'Status flags', blockKinds: ['flags'] },
];

/** Builds the timeline from a finished engine result. */
export function buildTimeline(sim: AluResult): Timeline {
  const stages: Stage[] = [];
  let tick = 0;

  for (const plan of STAGE_PLAN) {
    const gateCount = sim.blocks
      .filter((block) => plan.blockKinds.includes(block.kind))
      .reduce((total, block) => total + block.gates.length, 0);
    stages.push({ ...plan, startTick: tick, endTick: tick + gateCount, gateCount });
    tick += gateCount;
  }

  if (tick !== sim.gates.length) {
    throw new Error(`Stage plan covers ${tick} gates but the ALU has ${sim.gates.length}`);
  }

  stages.push({
    id: 'register',
    label: 'Output register',
    blockKinds: [],
    startTick: tick,
    endTick: tick + 1,
    gateCount: 0,
  });

  // Visibility of every wire: inputs at tick 0, each gate output right after that gate.
  const revealTick = new Map<string, number>();
  const inputs = [...sim.inputs.a, ...sim.inputs.b, ...sim.inputs.opcode, sim.inputs.zero];
  for (const signal of inputs) revealTick.set(signal.net, 0);
  sim.gates.forEach((gate, index) => revealTick.set(gate.output.net, index + 1));

  return { stages, gateCount: tick, totalTicks: tick + 1, revealTick };
}

/** The value of a wire at a tick, or 'X' if the circuit has not produced it yet. */
export function signalAt(timeline: Timeline, tick: number, signal: Signal): SignalState {
  const visibleFrom = timeline.revealTick.get(signal.net);
  return visibleFrom !== undefined && visibleFrom <= tick ? signal.value : 'X';
}

/** Tick after pressing Step in single-gate mode. */
export function nextGateTick(timeline: Timeline, tick: number): number {
  return Math.min(tick + 1, timeline.totalTicks);
}

/** Tick after pressing Step in stage mode: the end of the stage in progress. */
export function nextStageTick(timeline: Timeline, tick: number): number {
  for (const stage of timeline.stages) {
    if (stage.endTick > tick) return stage.endTick;
  }
  return timeline.totalTicks;
}

export function stageStatus(stage: Stage, tick: number): StageStatus {
  if (tick >= stage.endTick) return 'done';
  if (tick > stage.startTick) return 'active';
  return 'pending';
}

export type RunPhase = 'idle' | 'partial' | 'complete';

export interface Progress {
  readonly phase: RunPhase;
  /** The stage being evaluated, or the next one to start. Null once complete. */
  readonly stage: Stage | null;
  /** 1-based position of `stage` in the sequence, or the stage count once complete. */
  readonly stageNumber: number;
  readonly stageCount: number;
  readonly gatesDone: number;
  readonly gateCount: number;
}

export function progressAt(timeline: Timeline, tick: number): Progress {
  const stageCount = timeline.stages.length;
  const gatesDone = Math.min(tick, timeline.gateCount);
  const phase: RunPhase = tick <= 0 ? 'idle' : tick >= timeline.totalTicks ? 'complete' : 'partial';
  const index = timeline.stages.findIndex((stage) => stage.endTick > tick);
  return {
    phase,
    stage: index === -1 ? null : timeline.stages[index],
    stageNumber: index === -1 ? stageCount : index + 1,
    stageCount,
    gatesDone,
    gateCount: timeline.gateCount,
  };
}
