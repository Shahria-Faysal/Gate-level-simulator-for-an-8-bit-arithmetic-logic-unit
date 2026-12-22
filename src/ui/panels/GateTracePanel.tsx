import type { AluResult } from '../../engine';
import { Panel } from '../components/Panel';

const VISIBLE_ROWS = 12;

interface GateTracePanelProps {
  sim: AluResult;
  /** Number of gates evaluated so far (the playback tick, capped at the gate count). */
  gatesDone: number;
}

/**
 * The most recent gate evaluations, newest first. Every row is a record the
 * engine produced: the gate's id, its type, the input values it saw and the
 * output it drove.
 */
export function GateTracePanel({ sim, gatesDone }: GateTracePanelProps) {
  const total = sim.gates.length;
  const first = Math.max(0, gatesDone - VISIBLE_ROWS);
  const rows = sim.gates.slice(first, gatesDone).map((gate, offset) => ({ gate, index: first + offset }));
  rows.reverse();

  return (
    <Panel
      title="Gate trace"
      actions={
        <span className="font-mono text-[12px] text-bench-300">
          {gatesDone} / {total} gates
        </span>
      }
    >
      {rows.length === 0 ? (
        <p className="text-[12px] leading-relaxed text-bench-400">
          No gates evaluated yet. Each gate that runs is listed here with the values it received and the value it
          produced.
        </p>
      ) : (
        <ol aria-label="Recent gate evaluations, newest first" className="space-y-px font-mono text-[11px]">
          {rows.map(({ gate, index }, position) => (
            <li
              key={gate.gateId}
              className={`grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-baseline gap-2 rounded-[2px] px-2 py-1 ${
                position === 0 ? 'bg-amber-dim/50' : 'bg-bench-950'
              }`}
            >
              <span className="text-bench-500">{String(index + 1).padStart(3, '0')}</span>
              <span className="truncate text-bench-200" title={gate.gateId}>
                {gate.gateId}
              </span>
              <span className="whitespace-nowrap text-bench-300">
                {gate.type}({gate.inputs.map((pin) => pin.value).join(',')}){' '}
                <span className={gate.output.value === 1 ? 'text-signal' : 'text-bench-400'}>
                  = {gate.output.value}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
