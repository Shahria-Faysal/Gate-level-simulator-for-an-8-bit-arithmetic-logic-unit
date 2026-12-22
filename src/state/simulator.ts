import {
  alu,
  isUnsigned8,
  numberToBits,
  opcodeFor,
  type AluOperation,
  type AluResult,
  type Bit,
} from '../engine';
import {
  buildTimeline,
  nextGateTick,
  nextStageTick,
  type Timeline,
} from './timeline';

export type RegisterName = 'a' | 'b';
export type StepUnit = 'stage' | 'gate';

/** Milliseconds per step for each position of the speed control (slowest first). */
export const SPEED_LEVELS_MS: readonly number[] = [1500, 1000, 700, 500, 350, 250, 150, 90, 50, 25];
export const DEFAULT_SPEED_LEVEL = 3;

export interface SimulatorState {
  /** Register contents as bits, LSB first. These are what the switches show. */
  readonly a: readonly Bit[];
  readonly b: readonly Bit[];
  readonly operation: AluOperation;
  /** The engine's complete result for the three fields above. Never edited, only replaced. */
  readonly sim: AluResult;
  readonly timeline: Timeline;
  /** Increases every time the engine is re-run, so views can discard their own playback state. */
  readonly revision: number;
  /** How much of `sim` has been revealed; see timeline.ts. */
  readonly tick: number;
  readonly playing: boolean;
  readonly stepUnit: StepUnit;
  readonly speedLevel: number;
}

export type SimulatorAction =
  | { type: 'TOGGLE_BIT'; register: RegisterName; index: number }
  | { type: 'SET_VALUE'; register: RegisterName; value: number }
  | { type: 'SET_OPERATION'; operation: AluOperation }
  | { type: 'RUN' }
  | { type: 'STEP' }
  | { type: 'TOGGLE_AUTO' }
  | { type: 'TICK' }
  | { type: 'RESET' }
  | { type: 'SET_SPEED'; level: number }
  | { type: 'SET_STEP_UNIT'; unit: StepUnit };

/** Every change to an input runs the engine again and returns to the start of a run. */
function withInputs(
  state: SimulatorState,
  a: readonly Bit[],
  b: readonly Bit[],
  operation: AluOperation,
): SimulatorState {
  const sim = alu(a, b, opcodeFor(operation));
  return {
    ...state,
    a,
    b,
    operation,
    sim,
    timeline: buildTimeline(sim),
    revision: state.revision + 1,
    tick: 0,
    playing: false,
  };
}

export function createInitialState(a = 13, b = 5, operation: AluOperation = 'ADD'): SimulatorState {
  const bitsA = numberToBits(a);
  const bitsB = numberToBits(b);
  const sim = alu(bitsA, bitsB, opcodeFor(operation));
  return {
    a: bitsA,
    b: bitsB,
    operation,
    sim,
    timeline: buildTimeline(sim),
    revision: 0,
    tick: 0,
    playing: false,
    stepUnit: 'stage',
    speedLevel: DEFAULT_SPEED_LEVEL,
  };
}

function advance(state: SimulatorState): number {
  return state.stepUnit === 'gate'
    ? nextGateTick(state.timeline, state.tick)
    : nextStageTick(state.timeline, state.tick);
}

export function simulatorReducer(state: SimulatorState, action: SimulatorAction): SimulatorState {
  switch (action.type) {
    case 'TOGGLE_BIT': {
      const bits = [...state[action.register]];
      if (!Number.isInteger(action.index) || action.index < 0 || action.index >= bits.length) return state;
      bits[action.index] = bits[action.index] === 1 ? 0 : 1;
      return action.register === 'a'
        ? withInputs(state, bits, state.b, state.operation)
        : withInputs(state, state.a, bits, state.operation);
    }

    case 'SET_VALUE': {
      if (!isUnsigned8(action.value)) return state;
      const bits = numberToBits(action.value);
      return action.register === 'a'
        ? withInputs(state, bits, state.b, state.operation)
        : withInputs(state, state.a, bits, state.operation);
    }

    case 'SET_OPERATION':
      return action.operation === state.operation
        ? state
        : withInputs(state, state.a, state.b, action.operation);

    case 'RUN':
      return state.tick >= state.timeline.totalTicks && !state.playing
        ? state
        : { ...state, tick: state.timeline.totalTicks, playing: false };

    case 'STEP':
      if (state.playing || state.tick >= state.timeline.totalTicks) return state;
      return { ...state, tick: advance(state) };

    case 'TOGGLE_AUTO': {
      if (state.playing) return { ...state, playing: false };
      // Starting from a finished run replays it from the beginning.
      const start = state.tick >= state.timeline.totalTicks ? 0 : state.tick;
      return { ...state, tick: start, playing: true };
    }

    case 'TICK': {
      if (!state.playing) return state;
      const tick = advance(state);
      return { ...state, tick, playing: tick < state.timeline.totalTicks };
    }

    case 'RESET':
      return { ...state, tick: 0, playing: false };

    case 'SET_SPEED': {
      if (Number.isNaN(action.level)) return state;
      const level = Math.min(Math.max(Math.round(action.level), 0), SPEED_LEVELS_MS.length - 1);
      return level === state.speedLevel ? state : { ...state, speedLevel: level };
    }

    case 'SET_STEP_UNIT':
      return action.unit === state.stepUnit ? state : { ...state, stepUnit: action.unit };
  }
}
