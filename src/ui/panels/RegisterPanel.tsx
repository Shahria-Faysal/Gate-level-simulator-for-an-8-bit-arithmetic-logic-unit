import { bitsToBinaryString, bitsToUnsigned, type Bit } from '../../engine';
import { BitSwitch } from '../components/BitSwitch';
import { NumberField } from '../components/NumberField';
import { Panel } from '../components/Panel';
import {
  formatDecimal,
  formatHex,
  groupNibbles,
  isHexIncomplete,
  parseDecimal,
  parseHex,
} from '../format';

/** Display order: most significant bit on the left, as binary is written. */
const BIT_INDEXES = [7, 6, 5, 4, 3, 2, 1, 0] as const;
const WEIGHTS = [1, 2, 4, 8, 16, 32, 64, 128] as const;

interface RegisterPanelProps {
  name: 'A' | 'B';
  /** Register contents, LSB first. */
  bits: readonly Bit[];
  onToggleBit: (index: number) => void;
  onSetValue: (value: number) => void;
  /** True when the selected operation ignores this register. */
  notUsed?: boolean;
}

export function RegisterPanel({ name, bits, onToggleBit, onSetValue, notUsed = false }: RegisterPanelProps) {
  const registerLabel = `Register ${name}`;
  const value = bitsToUnsigned(bits);

  return (
    <Panel
      title={registerLabel}
      actions={
        notUsed ? (
          <span className="rounded-[2px] border border-bench-600 px-1.5 py-0.5 text-[10px] text-bench-400">
            not used by this operation
          </span>
        ) : undefined
      }
    >
      <div className={notUsed ? 'opacity-60' : undefined}>
        <div role="group" aria-label={`${registerLabel} bits`} className="grid grid-cols-8 gap-1.5 sm:gap-2">
          {BIT_INDEXES.map((index) => (
            <BitSwitch
              key={index}
              bit={bits[index]}
              index={index}
              weight={WEIGHTS[index]}
              register={registerLabel}
              onToggle={() => onToggleBit(index)}
            />
          ))}
        </div>

        <div
          className="mt-3 flex items-baseline justify-between gap-3 rounded-[3px] border border-bench-700 bg-bench-950 px-3 py-2"
          aria-label={`${registerLabel} in binary`}
          role="group"
        >
          <span className="text-[11px] text-bench-400">Binary</span>
          <span className="glow-signal font-mono text-lg tracking-[0.12em] text-signal">
            {groupNibbles(bitsToBinaryString(bits))}
          </span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <NumberField
            label="Decimal"
            accessibleName={`${registerLabel} decimal`}
            value={value}
            format={formatDecimal}
            parse={parseDecimal}
            onCommit={onSetValue}
            maxLength={3}
            inputMode="numeric"
            hint="Enter a whole number from 0 to 255."
          />
          <NumberField
            label="Hexadecimal"
            accessibleName={`${registerLabel} hexadecimal`}
            value={value}
            format={formatHex}
            parse={parseHex}
            isIncomplete={isHexIncomplete}
            onCommit={onSetValue}
            maxLength={4}
            prefix="0x"
            hint="Enter one or two hex digits, 00 to FF."
          />
        </div>
      </div>
    </Panel>
  );
}
