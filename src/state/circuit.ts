import type { AluBlockKind, AluResult, GateEvaluation, Signal } from '../engine';
import { SPEED_LEVELS_MS } from './simulator';
import type { SignalState } from './timeline';

/**
 * Playback of the gate-level adder circuit.
 *
 * The engine has already evaluated every gate. This module decides how many of
 * the adder's gate evaluations ("events") have been revealed, and nothing
 * else: it never computes a value. A wire is visible once the gate that drives
 * it has been executed; the value shown is always the one the engine recorded.
 *
 *   tick 0          no gate executed yet; only the circuit's inputs are visible
 *   tick k          the first k events have been executed
 *   tick total      all events executed
 *
 * The events are the gates of the engine's B-conditioning block followed by its
 * ripple-carry adder block, in the exact order the engine evaluated them
 * (8 conditioning XORs, then the five gates of each full adder from bit 0 up).
 */

/** Engine blocks that make up the circuit shown in the gate-level view. */
export const CIRCUIT_BLOCK_KINDS: readonly AluBlockKind[] = ['operand-conditioner', 'ripple-adder'];

export type GateStatus = 'pending' | 'next' | 'active' | 'done';

export interface CircuitTimeline {
  /** Gate evaluations in the order the engine executed them. */
  readonly events: readonly GateEvaluation[];
  readonly total: number;
  /** Gate id -> index in `events`. */
  readonly eventIndex: ReadonlyMap<string, number>;
  /** Net -> tick at which its value becomes visible (0 for the circuit's inputs). */
  readonly revealTick: ReadonlyMap<string, number>;
  /** Net -> id of the gate that drives it (absent for inputs). */
  readonly drivers: ReadonlyMap<string, string>;
  /** Net -> ids of the circuit's gates that read it. */
  readonly consumers: ReadonlyMap<string, readonly string[]>;
  /** Description of each input of the circuit, by net name. */
  readonly inputLabels: ReadonlyMap<string, string>;
}

/** Builds the event list and wire-visibility table from a finished engine result. */
export function buildCircuitTimeline(sim: AluResult): CircuitTimeline {
  const events = sim.blocks
    .filter((block) => CIRCUIT_BLOCK_KINDS.includes(block.kind))
    .flatMap((block) => block.gates);

  const eventIndex = new Map<string, number>();
  const revealTick = new Map<string, number>();
  const drivers = new Map<string, string>();
  const readers = new Map<string, string[]>();
  const inputLabels = new Map<string, string>();

  const addInput = (signal: Signal, label: string) => {
    revealTick.set(signal.net, 0);
    inputLabels.set(signal.net, label);
  };
  sim.inputs.a.forEach((signal, bit) => addInput(signal, `Register A bit ${bit}`));
  sim.inputs.b.forEach((signal, bit) => addInput(signal, `Register B bit ${bit}`));
  addInput(sim.selects.SUB, 'SUB select line from the opcode decoder');

  events.forEach((gate, index) => {
    eventIndex.set(gate.gateId, index);
    revealTick.set(gate.output.net, index + 1);
    drivers.set(gate.output.net, gate.gateId);
    for (const pin of gate.inputs) {
      readers.set(pin.net, [...(readers.get(pin.net) ?? []), gate.gateId]);
    }
  });

  return {
    events,
    total: events.length,
    eventIndex,
    revealTick,
    drivers,
    consumers: readers,
    inputLabels,
  };
}

/** The value of a wire at a tick, or 'X' if its driving gate has not executed yet. */
export function circuitSignalAt(timeline: CircuitTimeline, tick: number, signal: Signal): SignalState {
  const visibleFrom = timeline.revealTick.get(signal.net);
  return visibleFrom !== undefined && visibleFrom <= tick ? signal.value : 'X';
}

/**
 * Where a gate stands at a tick:
 *   done     executed by an earlier event
 *   active   executed by the most recent event
 *   next     will be executed by the next event
 *   pending  further ahead
 */
export function gateStatus(timeline: CircuitTimeline, tick: number, gateId: string): GateStatus | undefined {
  const index = timeline.eventIndex.get(gateId);
  if (index === undefined) return undefined;
  if (index < tick - 1) return 'done';
  if (index === tick - 1) return 'active';
  if (index === tick) return 'next';
  return 'pending';
}

/** The gate executed by the latest event, or null at tick 0. */
export function activeGateId(timeline: CircuitTimeline, tick: number): string | null {
  return tick > 0 && tick <= timeline.total ? timeline.events[tick - 1].gateId : null;
}

/** The gate the next event will execute, or null when everything has run. */
export function nextGateId(timeline: CircuitTimeline, tick: number): string | null {
  return tick >= 0 && tick < timeline.total ? timeline.events[tick].gateId : null;
}

/* ---------------- playback state ---------------- */

export const DEFAULT_CIRCUIT_SPEED_LEVEL = 4;

export interface CircuitState {
  /** Number of events in the timeline (fixed for a run). */
  readonly total: number;
  readonly tick: number;
  readonly playing: boolean;
  readonly speedLevel: number;
  /** Gate chosen for inspection by the user, or null to follow the latest event. */
  readonly selectedGateId: string | null;
}

export type CircuitAction =
  | { type: 'STEP' }
  | { type: 'RUN' }
  | { type: 'TOGGLE_AUTO' }
  | { type: 'TICK' }
  | { type: 'RESET' }
  /** The engine ran again: replay from the start, but keep the speed and the inspected gate. */
  | { type: 'NEW_RUN' }
  | { type: 'SET_SPEED'; level: number }
  | { type: 'SELECT_GATE'; gateId: string | null };

export function createCircuitState(total: number): CircuitState {
  return {
    total,
    tick: 0,
    playing: false,
    speedLevel: DEFAULT_CIRCUIT_SPEED_LEVEL,
    selectedGateId: null,
  };
}

export function circuitReducer(state: CircuitState, action: CircuitAction): CircuitState {
  switch (action.type) {
    case 'STEP':
      if (state.playing || state.tick >= state.total) return state;
      return { ...state, tick: state.tick + 1 };

    case 'RUN':
      return state.tick >= state.total && !state.playing
        ? state
        : { ...state, tick: state.total, playing: false };

    case 'TOGGLE_AUTO': {
      if (state.playing) return { ...state, playing: false };
      // Starting from a finished run replays it from the first event.
      return { ...state, tick: state.tick >= state.total ? 0 : state.tick, playing: true };
    }

    case 'TICK': {
      if (!state.playing) return state;
      const tick = Math.min(state.tick + 1, state.total);
      return { ...state, tick, playing: tick < state.total };
    }

    case 'RESET':
    case 'NEW_RUN':
      return { ...state, tick: 0, playing: false };

    case 'SET_SPEED': {
      if (Number.isNaN(action.level)) return state;
      const level = Math.min(Math.max(Math.round(action.level), 0), SPEED_LEVELS_MS.length - 1);
      return level === state.speedLevel ? state : { ...state, speedLevel: level };
    }

    case 'SELECT_GATE':
      return action.gateId === state.selectedGateId ? state : { ...state, selectedGateId: action.gateId };
  }
}

