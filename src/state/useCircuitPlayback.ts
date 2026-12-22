import { useEffect, useReducer, useState, type Dispatch } from 'react';
import {
  circuitReducer,
  createCircuitState,
  type CircuitAction,
  type CircuitState,
} from './circuit';
import { SPEED_LEVELS_MS } from './simulator';

export interface CircuitPlayback {
  readonly state: CircuitState;
  readonly dispatch: Dispatch<CircuitAction>;
  /** Milliseconds between automatic events at the current speed. */
  readonly intervalMs: number;
}

/**
 * Playback state for the gate-level view. `run` is the engine result being
 * played: when it changes, playback returns to the first gate while the speed
 * and the inspected gate are kept. The only timer lives here and only
 * dispatches TICK; the reducer decides what a tick means and when to stop.
 */
export function useCircuitPlayback(total: number, run: unknown): CircuitPlayback {
  const [state, dispatch] = useReducer(circuitReducer, total, createCircuitState);
  const [playedRun, setPlayedRun] = useState(() => run);
  // Adjusted during render, not in an effect, so old progress is never drawn over new values.
  if (run !== playedRun) {
    setPlayedRun(run);
    dispatch({ type: 'NEW_RUN' });
  }
  const intervalMs = SPEED_LEVELS_MS[state.speedLevel];

  useEffect(() => {
    if (!state.playing) return undefined;
    const timer = window.setInterval(() => dispatch({ type: 'TICK' }), intervalMs);
    return () => window.clearInterval(timer);
  }, [state.playing, intervalMs]);

  return { state, dispatch, intervalMs };
}
