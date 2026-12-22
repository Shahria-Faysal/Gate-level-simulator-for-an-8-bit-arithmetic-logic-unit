import type { Dispatch } from 'react';
import { SPEED_LEVELS_MS, type SimulatorAction, type SimulatorState } from '../../state/simulator';
import { ControlButton } from '../components/ControlButton';
import { Panel } from '../components/Panel';
import { AutoIcon, PauseIcon, PlayIcon, ResetIcon, StepIcon } from '../components/Icons';
import { describeProgress, runStatus, type RunStatus } from '../progressText';

const STATUS_LAMP: Record<RunStatus, string> = {
  Ready: 'bg-bench-500',
  Running: 'bg-amber shadow-[0_0_8px_rgb(240_176_58/0.8)]',
  Paused: 'bg-amber/60',
  Complete: 'bg-signal shadow-[0_0_8px_rgb(95_224_138/0.7)]',
};

/** `live` makes screen readers announce changes; only one indicator on the page should do that. */
export function StatusIndicator({ status, live = true }: { status: RunStatus; live?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 text-[12px] text-bench-300" role={live ? 'status' : undefined}>
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${STATUS_LAMP[status]}`} />
      {status}
    </span>
  );
}

interface ControlsPanelProps {
  state: SimulatorState;
  dispatch: Dispatch<SimulatorAction>;
  intervalMs: number;
}

export function ControlsPanel({ state, dispatch, intervalMs }: ControlsPanelProps) {
  const { timeline, tick, playing, stepUnit, speedLevel } = state;
  const complete = tick >= timeline.totalTicks;
  const status = runStatus(timeline, tick, playing);
  const unitWord = stepUnit === 'gate' ? 'gate' : 'stage';

  return (
    <Panel title="Simulation control" actions={<StatusIndicator status={status} />}>
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
        <div role="group" aria-label="Run controls" className="flex flex-wrap gap-2">
          <ControlButton
            label="Run"
            icon={<PlayIcon />}
            tone="run"
            disabled={complete && !playing}
            onClick={() => dispatch({ type: 'RUN' })}
            title="Evaluate every gate at once"
          />
          <ControlButton
            label="Step"
            icon={<StepIcon />}
            disabled={playing || complete}
            onClick={() => dispatch({ type: 'STEP' })}
            title={`Advance one ${unitWord}`}
          />
          <ControlButton
            label={playing ? 'Pause' : 'Auto Run'}
            icon={playing ? <PauseIcon /> : <AutoIcon />}
            tone={playing ? 'active' : 'default'}
            onClick={() => dispatch({ type: 'TOGGLE_AUTO' })}
            title={playing ? 'Pause automatic stepping' : `Step automatically, one ${unitWord} at a time`}
          />
          <ControlButton
            label="Reset"
            icon={<ResetIcon />}
            onClick={() => dispatch({ type: 'RESET' })}
            title="Clear the run. Inputs are kept."
          />
        </div>

        <div role="group" aria-label="Step size">
          <span className="mb-1 block text-[11px] text-bench-400">Step size</span>
          <div className="inline-flex overflow-hidden rounded-[3px] border border-bench-600">
            {(['stage', 'gate'] as const).map((unit) => (
              <button
                key={unit}
                type="button"
                aria-pressed={stepUnit === unit}
                onClick={() => dispatch({ type: 'SET_STEP_UNIT', unit })}
                className={`h-9 cursor-pointer px-3 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber ${
                  stepUnit === unit ? 'bg-amber-dim/70 text-amber' : 'bg-bench-900 text-bench-300 hover:text-bench-100'
                }`}
              >
                {unit === 'stage' ? 'Stage' : 'Single gate'}
              </button>
            ))}
          </div>
        </div>

        <div className="min-w-[11rem] flex-1 sm:max-w-xs">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[11px] text-bench-400">
            <label htmlFor="sim-speed">Simulation speed</label>
            <span className="font-mono text-bench-200">
              {intervalMs} ms per {unitWord}
            </span>
          </div>
          <input
            id="sim-speed"
            type="range"
            min={0}
            max={SPEED_LEVELS_MS.length - 1}
            step={1}
            value={speedLevel}
            aria-valuetext={`${intervalMs} milliseconds per ${unitWord}`}
            onChange={(event) => dispatch({ type: 'SET_SPEED', level: Number(event.target.value) })}
            className="h-9 w-full cursor-pointer accent-amber"
          />
          <div className="flex justify-between text-[10px] text-bench-500" aria-hidden="true">
            <span>slower</span>
            <span>faster</span>
          </div>
        </div>
      </div>

      <div className="mt-4">
        <div
          role="progressbar"
          aria-label="Simulation progress"
          aria-valuemin={0}
          aria-valuemax={timeline.totalTicks}
          aria-valuenow={tick}
          className="h-1.5 overflow-hidden rounded-full bg-bench-950"
        >
          <div
            className="h-full bg-amber transition-[width] duration-100"
            style={{ width: `${(tick / timeline.totalTicks) * 100}%` }}
          />
        </div>
        <p className="mt-2 text-[12px] text-bench-300" data-testid="progress-text">
          {describeProgress(timeline, tick)}
        </p>
      </div>
    </Panel>
  );
}
