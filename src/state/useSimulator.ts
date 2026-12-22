import { useEffect, useReducer, type Dispatch } from 'react';
import {
  SPEED_LEVELS_MS,
  createInitialState,
  simulatorReducer,
  type SimulatorAction,
  type SimulatorState,
} from './simulator';

export interface SimulatorHandle {
  readonly state: SimulatorState;
  readonly dispatch: Dispatch<SimulatorAction>;
  /** Milliseconds between automatic steps at the current speed. */
  readonly intervalMs: number;
}

/**
 * Connects the pure reducer to React and owns the only timer in the app.
 * While `playing` is true it dispatches TICK at the chosen speed; the
 * reducer decides what a tick means and when to stop.
 */
export function useSimulator(): SimulatorHandle {
  const [state, dispatch] = useReducer(simulatorReducer, undefined, () => createInitialState());
  const intervalMs = SPEED_LEVELS_MS[state.speedLevel];

  useEffect(() => {
    if (!state.playing) return undefined;
    const timer = window.setInterval(() => dispatch({ type: 'TICK' }), intervalMs);
    return () => window.clearInterval(timer);
  }, [state.playing, intervalMs]);

  return { state, dispatch, intervalMs };
}
