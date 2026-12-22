import type { Bit } from '../../engine';

interface BitSwitchProps {
  bit: Bit;
  /** Bit position, 0 = least significant. */
  index: number;
  /** Positional weight shown under the switch (1, 2, 4 ... 128). */
  weight: number;
  /** Which register this switch belongs to, for the accessible name. */
  register: string;
  onToggle: () => void;
}

/**
 * One input bit, drawn like a DIP switch: the lever up means 1, down means 0.
 * It is a real button with role="switch", so it works with the keyboard
 * (Space or Enter) and with screen readers.
 */
export function BitSwitch({ bit, index, weight, register, onToggle }: BitSwitchProps) {
  const on = bit === 1;
  return (
    <div className="flex min-w-0 flex-col items-center gap-1">
      <span className="font-mono text-[10px] leading-none text-bench-400">b{index}</span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={`${register} bit ${index}`}
        onClick={onToggle}
        className={`relative h-[3.9rem] w-full max-w-[2.9rem] cursor-pointer rounded-[3px] border bg-bench-950 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-amber ${
          on ? 'border-signal/70' : 'border-bench-600 hover:border-bench-400'
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute inset-x-[3px] h-[1.7rem] rounded-[2px] border transition-[top,bottom,background-color] duration-100 ${
            on
              ? 'top-[3px] border-signal/60 bg-bench-500'
              : 'bottom-[3px] border-bench-600 bg-bench-700'
          }`}
        >
          <span className="absolute inset-x-1.5 top-1/2 h-px bg-bench-100/30" />
        </span>
      </button>
      <span
        aria-hidden="true"
        className={`font-mono text-base leading-none ${on ? 'glow-signal text-signal' : 'text-bench-500'}`}
      >
        {bit}
      </span>
      <span className="font-mono text-[9px] leading-none text-bench-500">{weight}</span>
    </div>
  );
}
