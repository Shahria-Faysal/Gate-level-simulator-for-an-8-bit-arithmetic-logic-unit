import { memo, useMemo } from 'react';
import type { AluResult } from '../../engine';
import {
  activeGateId,
  buildCircuitTimeline,
  circuitSignalAt,
} from '../../state/circuit';
import { SPEED_LEVELS_MS } from '../../state/simulator';
import { useCircuitPlayback } from '../../state/useCircuitPlayback';
import type { SignalState } from '../../state/timeline';
import { ControlButton } from '../components/ControlButton';
import { AutoIcon, PauseIcon, PlayIcon, ResetIcon, StepIcon } from '../components/Icons';
import { Panel } from '../components/Panel';
import { StatusIndicator } from '../panels/ControlsPanel';
import type { RunStatus } from '../progressText';
import { AdderCircuit } from './AdderCircuit';
import { describeAdderUse, describeCircuitProgress } from './circuitText';
import { GateInspector } from './GateInspector';
import { inspectGate } from './gateInfo';

const CHAIN_CLASSES: Record<string, string> = {
  '1': 'border-signal bg-signal-dim text-signal',
  '0': 'border-bench-600 bg-bench-950 text-bench-300',
  X: 'border-dashed border-bench-700 text-bench-600',
};

const glyph = (state: SignalState) => (state === 'X' ? '\u00b7' : String(state));

interface CircuitPanelProps {
  /** The engine's result for the current inputs. Playback restarts when it changes. */
  sim: AluResult;
}

/**
 * The gate-level view of the ripple-carry adder with its own playback: Step
 * executes the next gate event, Auto plays them at an adjustable speed, Reset
 * returns to the first event. It reads values from the engine result and
 * decides only how many events have been executed.
 */
export const CircuitPanel = memo(function CircuitPanel({ sim }: CircuitPanelProps) {
  const timeline = useMemo(() => buildCircuitTimeline(sim), [sim]);
  const { state, dispatch, intervalMs } = useCircuitPlayback(timeline.total, sim);
  const { tick, playing, speedLevel, selectedGateId } = state;
  const complete = tick >= timeline.total;

  const inspectedId = selectedGateId ?? activeGateId(timeline, tick);
  const inspection = inspectedId === null ? null : inspectGate(timeline, tick, inspectedId);

  const status: RunStatus = playing ? 'Running' : complete ? 'Complete' : tick > 0 ? 'Paused' : 'Ready';

  return (
    <Panel title="Gate-level circuit" actions={<StatusIndicator status={status} live={false} />}>
      <p className="mb-3 max-w-4xl text-[12px] leading-relaxed text-bench-300">
        The 8-bit ripple-carry adder from the arithmetic unit, gate by gate. Each full adder is two XOR gates, two AND
        gates and one OR gate; the carry out of each stage is the carry in of the next. {describeAdderUse(sim)} This view
        has its own playback, separate from the overview above.
      </p>

      <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <div role="group" aria-label="Circuit playback" className="flex flex-wrap gap-2">
          <ControlButton
            label="Step gate"
            icon={<StepIcon />}
            disabled={playing || complete}
            onClick={() => dispatch({ type: 'STEP' })}
            title="Execute the next gate"
          />
          <ControlButton
            label={playing ? 'Pause' : 'Auto play'}
            icon={playing ? <PauseIcon /> : <AutoIcon />}
            tone={playing ? 'active' : 'default'}
            onClick={() => dispatch({ type: 'TOGGLE_AUTO' })}
            title={playing ? 'Pause automatic stepping' : 'Execute the gates one after another'}
          />
          <ControlButton
            label="Run circuit"
            icon={<PlayIcon />}
            tone="run"
            disabled={complete && !playing}
            onClick={() => dispatch({ type: 'RUN' })}
            title="Execute every remaining gate at once"
          />
          <ControlButton
            label="Reset circuit"
            icon={<ResetIcon />}
            onClick={() => dispatch({ type: 'RESET' })}
            title="Return to the first gate. Inputs are kept."
          />
        </div>

        <div className="min-w-[11rem] flex-1 sm:max-w-xs">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[11px] text-bench-400">
            <label htmlFor="circuit-speed">Circuit speed</label>
            <span className="font-mono text-bench-200">{intervalMs} ms per gate</span>
          </div>
          <input
            id="circuit-speed"
            type="range"
            min={0}
            max={SPEED_LEVELS_MS.length - 1}
            step={1}
            value={speedLevel}
            aria-valuetext={`${intervalMs} milliseconds per gate`}
            onChange={(event) => dispatch({ type: 'SET_SPEED', level: Number(event.target.value) })}
            className="h-9 w-full cursor-pointer accent-amber"
          />
          <div className="flex justify-between text-[10px] text-bench-500" aria-hidden="true">
            <span>slower</span>
            <span>faster</span>
          </div>
        </div>
      </div>

      <div className="mt-3">
        <div
          role="progressbar"
          aria-label="Circuit progress"
          aria-valuemin={0}
          aria-valuemax={timeline.total}
          aria-valuenow={tick}
          className="h-1.5 overflow-hidden rounded-full bg-bench-950"
        >
          <div className="h-full bg-amber transition-[width] duration-100" style={{ width: `${(tick / timeline.total) * 100}%` }} />
        </div>
        <p
          className="mt-2 break-words text-[12px] text-bench-300"
          data-testid="circuit-status"
          aria-live={playing ? 'off' : 'polite'}
        >
          {describeCircuitProgress(sim, timeline, tick)}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="text-[11px] text-bench-400" id="carry-chain-label">
          Carry chain
        </span>
        <ol aria-labelledby="carry-chain-label" data-testid="carry-chain" className="flex flex-wrap items-center gap-1">
          {sim.units.adder.carries.map((signal, k) => {
            const value = circuitSignalAt(timeline, tick, signal);
            return (
              <li
                key={signal.net + k}
                data-testid={`chain-c${k}`}
                data-bit={value}
                aria-label={`c${k}: ${value === 'X' ? 'not yet computed' : value}`}
                className={`inline-flex h-7 items-center gap-1.5 rounded-[3px] border px-2 font-mono text-[12px] ${CHAIN_CLASSES[String(value)]}`}
              >
                <span className="text-[10px] text-bench-400">c{k}</span>
                <span aria-hidden="true">{glyph(value)}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <p className="mt-3 text-[11px] text-bench-400 lg:hidden">Scroll sideways to see the whole circuit.</p>
      <div className="mt-1">
        <AdderCircuit
          sim={sim}
          timeline={timeline}
          tick={tick}
          selectedGateId={selectedGateId}
          onSelectGate={(gateId) => dispatch({ type: 'SELECT_GATE', gateId })}
        />
      </div>

      <ul className="circuit-legend" aria-label="Circuit legend">
        <li>
          <span className="circuit-swatch" data-kind="active" aria-hidden="true" />
          gate executed by the latest event
        </li>
        <li>
          <span className="circuit-swatch" data-kind="next" aria-hidden="true" />
          next gate to execute
        </li>
        <li>
          <span className="circuit-swatch" data-kind="done" aria-hidden="true" />
          gate already executed (output 0)
        </li>
        <li>
          <span className="circuit-swatch" data-kind="done-one" aria-hidden="true" />
          gate already executed (output 1)
        </li>
        <li>
          <span className="circuit-swatch" data-kind="pending" aria-hidden="true" />
          not executed yet
        </li>
        <li>
          <span className="circuit-swatch" data-kind="wire-one" aria-hidden="true" />
          wire carrying 1
        </li>
        <li>
          <span className="circuit-swatch" data-kind="wire-zero" aria-hidden="true" />
          wire carrying 0
        </li>
        <li>
          <span className="circuit-swatch" data-kind="wire-x" aria-hidden="true" />
          value not produced yet
        </li>
      </ul>

      <GateInspector
        inspection={inspection}
        timeline={timeline}
        selectedGateId={selectedGateId}
        onSelect={(gateId) => dispatch({ type: 'SELECT_GATE', gateId })}
      />
    </Panel>
  );
});
