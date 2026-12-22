import { useRef, type KeyboardEvent } from 'react';
import {
  ALU_OPERATIONS,
  ALU_OPERATION_INFO,
  type AluCategory,
  type AluOperation,
  type FlagName,
} from '../../engine';
import { Panel } from '../components/Panel';

const GROUPS: readonly { category: AluCategory; title: string }[] = [
  { category: 'arithmetic', title: 'Arithmetic' },
  { category: 'logical', title: 'Logical' },
  { category: 'shift', title: 'Shift' },
];

const FLAG_LETTER: Record<FlagName, string> = { carry: 'C', zero: 'Z', sign: 'S', overflow: 'V' };

interface OperationPanelProps {
  operation: AluOperation;
  onSelect: (operation: AluOperation) => void;
}

/**
 * Operation selector: a radio group of the eight ALU operations, grouped by
 * kind, with the engine's own description of the selected one underneath.
 * Arrow keys move the selection, as in any native radio group.
 */
export function OperationPanel({ operation, onSelect }: OperationPanelProps) {
  const refs = useRef(new Map<AluOperation, HTMLButtonElement>());
  const info = ALU_OPERATION_INFO[operation];

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? -1
          : 0;
    if (step === 0) return;
    event.preventDefault();
    const count = ALU_OPERATIONS.length;
    const next = ALU_OPERATIONS[(ALU_OPERATIONS.indexOf(operation) + step + count) % count];
    onSelect(next);
    refs.current.get(next)?.focus();
  };

  return (
    <Panel title="Operation" className="md:col-span-2 lg:col-span-1">
      <div role="radiogroup" aria-label="ALU operation" onKeyDown={handleKeyDown} className="space-y-2.5">
        {GROUPS.map((group) => (
          <div key={group.category} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-3">
            <span className="w-[4.75rem] shrink-0 text-[11px] text-bench-400">{group.title}</span>
            <div className="flex flex-wrap gap-1.5">
              {ALU_OPERATIONS.filter((op) => ALU_OPERATION_INFO[op].category === group.category).map((op) => {
                const selected = op === operation;
                return (
                  <button
                    key={op}
                    ref={(node) => {
                      if (node) refs.current.set(op, node);
                      else refs.current.delete(op);
                    }}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => onSelect(op)}
                    className={`flex h-11 min-w-[3.7rem] cursor-pointer flex-col items-center justify-center rounded-[3px] border px-2 outline-none focus-visible:ring-2 focus-visible:ring-amber ${
                      selected
                        ? 'border-amber bg-amber-dim/60 text-amber'
                        : 'border-bench-600 bg-bench-900 text-bench-200 hover:border-bench-400'
                    }`}
                  >
                    <span className="font-mono text-[13px] font-semibold leading-4">{op}</span>
                    <span className={`font-mono text-[10px] leading-3 ${selected ? 'text-amber/80' : 'text-bench-500'}`}>
                      {ALU_OPERATION_INFO[op].opcodeText}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="mt-3 rounded-[3px] border border-bench-700 bg-bench-950 p-3" aria-live="polite">
        <p className="text-[13px] font-medium text-bench-100">
          <span className="font-mono text-amber">{info.name}</span> {info.summary}
        </p>
        <p className="mt-1.5 text-[12px] leading-relaxed text-bench-300">{info.howItWorks}</p>
        <dl className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[11px] text-bench-400">
          <div className="flex gap-1.5">
            <dt>Opcode</dt>
            <dd className="font-mono text-bench-200">{info.opcodeText}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt>Operand B</dt>
            <dd className="text-bench-200">{info.usesB ? 'used' : 'ignored'}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt>Flags set</dt>
            <dd className="font-mono text-bench-200">
              {info.meaningfulFlags.map((flag) => FLAG_LETTER[flag]).join(' ')}
            </dd>
          </div>
        </dl>
      </div>
    </Panel>
  );
}
