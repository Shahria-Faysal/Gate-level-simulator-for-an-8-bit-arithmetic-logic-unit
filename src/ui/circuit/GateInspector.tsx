import { useMemo } from 'react';
import type { CircuitTimeline } from '../../state/circuit';
import type { SignalState } from '../../state/timeline';
import { statusText, type GateInspection } from './gateInfo';
import { GATE_ROLES, parseGateId } from './roles';

const VALUE_CLASSES: Record<string, string> = {
  '1': 'border-signal bg-signal-dim text-signal',
  '0': 'border-bench-600 bg-bench-950 text-bench-300',
  X: 'border-dashed border-bench-600 text-bench-500',
};

function ValueChip({ value }: { value: SignalState }) {
  return (
    <span
      data-bit={value}
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded-[3px] border px-1 font-mono text-[12px] ${VALUE_CLASSES[String(value)]}`}
    >
      {value === 'X' ? 'not yet' : value}
    </span>
  );
}

function GateLink({ gateId, onSelect }: { gateId: string; onSelect: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(gateId)}
      className="cursor-pointer font-mono text-[11px] text-amber underline decoration-amber/40 underline-offset-2 outline-none hover:decoration-amber focus-visible:ring-2 focus-visible:ring-amber"
    >
      {gateId}
    </button>
  );
}

interface GateInspectorProps {
  inspection: GateInspection | null;
  timeline: CircuitTimeline;
  /** The gate the user chose, or null while following the latest event. */
  selectedGateId: string | null;
  onSelect: (gateId: string | null) => void;
}

/**
 * Shows one gate in detail: what feeds it, what it produced, and its truth
 * table with the row it evaluated marked. With nothing chosen it follows the
 * gate the latest event executed, so Step updates it automatically.
 */
export function GateInspector({ inspection, timeline, selectedGateId, onSelect }: GateInspectorProps) {
  const groups = useMemo(() => {
    const result: { label: string; items: { id: string; label: string }[] }[] = [];
    const byLabel = new Map<string, { id: string; label: string }[]>();
    timeline.events.forEach((gate, index) => {
      const parsed = parseGateId(gate.gateId);
      if (!parsed) return;
      const role = GATE_ROLES[parsed.role];
      const groupLabel = parsed.role === 'xor_b' ? 'B conditioning, bits 0 to 7' : `Full adder ${parsed.bit}`;
      const itemLabel =
        parsed.role === 'xor_b'
          ? `${index + 1}. Bit ${parsed.bit} ${role.title.toLowerCase()} (${gate.type})`
          : `${index + 1}. ${role.title}: ${role.equation} (${gate.type})`;
      let items = byLabel.get(groupLabel);
      if (!items) {
        items = [];
        byLabel.set(groupLabel, items);
        result.push({ label: groupLabel, items });
      }
      items.push({ id: gate.gateId, label: itemLabel });
    });
    return result;
  }, [timeline]);

  return (
    <div className="mt-4 rounded-[3px] border border-bench-700 bg-bench-950">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-bench-700 px-3 py-2">
        <h3 className="text-[13px] font-semibold text-bench-100">Gate inspector</h3>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="inspect-gate" className="text-[11px] text-bench-400">
            Inspect gate
          </label>
          <select
            id="inspect-gate"
            value={selectedGateId ?? ''}
            onChange={(event) => onSelect(event.target.value === '' ? null : event.target.value)}
            className="h-8 max-w-[18rem] cursor-pointer rounded-[3px] border border-bench-600 bg-bench-900 px-2 text-[12px] text-bench-100 outline-none focus-visible:ring-2 focus-visible:ring-amber"
          >
            <option value="">Follow the latest gate</option>
            {groups.map((group) => (
              <optgroup key={group.label} label={group.label}>
                {group.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {selectedGateId !== null && (
            <button
              type="button"
              onClick={() => onSelect(null)}
              className="h-8 cursor-pointer rounded-[3px] border border-bench-600 bg-bench-800 px-2.5 text-[12px] text-bench-100 outline-none hover:border-bench-400 focus-visible:ring-2 focus-visible:ring-amber"
            >
              Follow latest gate
            </button>
          )}
        </div>
      </div>

      {inspection === null ? (
        <p className="px-3 py-4 text-[12px] leading-relaxed text-bench-400" data-testid="inspector-empty">
          Click any gate in the diagram, or choose one from the list, to see its inputs, its output and its truth
          table. Press Step gate and this panel follows each gate as it executes.
        </p>
      ) : (
        <div className="grid gap-4 p-3 md:grid-cols-3" data-testid="inspector" data-gate-id={inspection.gateId}>
          <div className="min-w-0">
            <p className="break-all font-mono text-[13px] text-bench-100" data-testid="inspector-gate-id">
              {inspection.gateId}
            </p>
            <p className="mt-1 text-[12px] text-bench-300">
              {inspection.type} gate, event {inspection.eventNumber} of {inspection.total}
            </p>
            <p className="mt-2 text-[12px] text-bench-200">
              {inspection.role.title}:{' '}
              <span className="font-mono text-bench-100">{inspection.role.equation}</span>
            </p>
            <p
              data-testid="inspector-status"
              data-status={inspection.status}
              className={`mt-2 inline-block rounded-[3px] border px-2 py-0.5 text-[11px] ${
                inspection.status === 'active'
                  ? 'border-amber text-amber'
                  : inspection.status === 'next'
                    ? 'border-dashed border-amber/70 text-amber'
                    : 'border-bench-600 text-bench-300'
              }`}
            >
              {statusText(inspection.status)}
            </p>
            <p className="mt-2 font-mono text-[12px] text-bench-300" data-testid="inspector-record">
              {inspection.record ?? 'No evaluation recorded yet'}
            </p>
          </div>

          <div className="min-w-0 space-y-3">
            <div>
              <h4 className="mb-1 text-[11px] text-bench-400">Inputs</h4>
              <ul className="space-y-1.5" data-testid="inspector-inputs">
                {inspection.inputs.map((input) => (
                  <li key={input.net} className="text-[12px]" data-input={input.name}>
                    <div className="flex items-center gap-2">
                      <span className="w-9 font-mono text-bench-200">{input.name}</span>
                      <ValueChip value={input.value} />
                      <span className="min-w-0 truncate font-mono text-[11px] text-bench-400" title={input.net}>
                        {input.net}
                      </span>
                    </div>
                    <div className="pl-11 text-[11px] text-bench-400">
                      {input.sourceGate ? (
                        <>
                          from <GateLink gateId={input.sourceGate} onSelect={onSelect} />
                        </>
                      ) : (
                        input.source
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h4 className="mb-1 text-[11px] text-bench-400">Output</h4>
              <div className="text-[12px]" data-testid="inspector-output">
                <div className="flex items-center gap-2">
                  <span className="w-9 font-mono text-bench-200">{inspection.output.name}</span>
                  <ValueChip value={inspection.output.value} />
                  <span className="min-w-0 truncate font-mono text-[11px] text-bench-400" title={inspection.output.net}>
                    {inspection.output.net}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-11 text-[11px] text-bench-400">
                  {inspection.output.feeds.length === 0 ? (
                    <span>leaves the adder</span>
                  ) : (
                    <>
                      <span>feeds</span>
                      {inspection.output.feeds.map((id) => (
                        <GateLink key={id} gateId={id} onSelect={onSelect} />
                      ))}
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="min-w-0">
            <table className="w-full max-w-[16rem] border-collapse font-mono text-[12px]" data-testid="truth-table">
              <caption className="mb-1 text-left font-sans text-[11px] text-bench-400">
                Truth table of this {inspection.type} gate
              </caption>
              <thead>
                <tr className="text-bench-400">
                  {inspection.role.inputNames.slice(0, inspection.truthTable[0]?.inputs.length ?? 2).map((name) => (
                    <th key={name} scope="col" className="border-b border-bench-700 px-2 py-1 text-left font-normal">
                      {name}
                    </th>
                  ))}
                  <th scope="col" className="border-b border-bench-700 px-2 py-1 text-left font-normal">
                    {inspection.role.outputName}
                  </th>
                </tr>
              </thead>
              <tbody>
                {inspection.truthTable.map((row) => (
                  <tr
                    key={row.inputs.join('')}
                    data-current={row.current}
                    aria-current={row.current ? 'true' : undefined}
                    className={row.current ? 'bg-amber-dim/70 text-amber' : 'text-bench-300'}
                  >
                    {row.inputs.map((bit, i) => (
                      <td key={i} className="px-2 py-1">
                        {bit}
                      </td>
                    ))}
                    <td className="px-2 py-1">{row.output}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-1.5 text-[11px] text-bench-500">
              {inspection.evaluated ? 'The highlighted row is the one this gate evaluated.' : 'No row is marked until the gate executes.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
