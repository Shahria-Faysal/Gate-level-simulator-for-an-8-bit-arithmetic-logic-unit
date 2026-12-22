import {
  ALU_OPERATION_INFO,
  bitsToBinaryString,
  bitsToSigned,
  bitsToUnsigned,
  signalValues,
  type AluResult,
  type FlagName,
} from '../../engine';
import { Panel } from '../components/Panel';
import { formatHex, formatSigned, groupNibbles } from '../format';

const FLAGS: readonly { key: FlagName; letter: string; name: string }[] = [
  { key: 'carry', letter: 'C', name: 'Carry' },
  { key: 'zero', letter: 'Z', name: 'Zero' },
  { key: 'sign', letter: 'S', name: 'Sign' },
  { key: 'overflow', letter: 'V', name: 'Overflow' },
];

const WEIGHTS = [128, 64, 32, 16, 8, 4, 2, 1] as const;

interface FlagLampProps {
  letter: string;
  name: string;
  /** Undefined until the output register has latched. */
  value: 0 | 1 | undefined;
  meaningful: boolean;
  operation: string;
}

function FlagLamp({ letter, name, value, meaningful, operation }: FlagLampProps) {
  const lit = value === 1;
  const text = value === undefined ? 'not latched' : String(value);
  return (
    <div
      role="group"
      aria-label={`${name} flag: ${text}`}
      title={meaningful ? undefined : `${operation} always clears ${name} to 0.`}
      className={`flex items-center gap-3 rounded-[3px] border px-3 py-2 ${
        lit ? 'border-signal/60 bg-signal-dim/40' : 'border-bench-700 bg-bench-950'
      } ${meaningful ? '' : 'opacity-50'}`}
    >
      <span
        aria-hidden="true"
        className={`h-3 w-3 shrink-0 rounded-full border ${
          lit
            ? 'border-signal bg-signal shadow-[0_0_10px_rgb(95_224_138/0.8)]'
            : value === undefined
              ? 'border-dashed border-bench-600 bg-transparent'
              : 'border-bench-600 bg-bench-800'
        }`}
      />
      <div className="min-w-0 leading-tight">
        <div className="text-[12px] text-bench-200">
          <span className="font-mono font-semibold text-bench-100">{letter}</span> {name}
        </div>
        <div aria-hidden="true" className={`font-mono text-sm ${lit ? 'glow-signal text-signal' : 'text-bench-400'}`}>
          {value === undefined ? '-' : value}
        </div>
      </div>
    </div>
  );
}

interface ResultPanelProps {
  sim: AluResult;
  /** True once the output register has captured the result. */
  latched: boolean;
}

/** The output register: its contents in three bases, and the four status flags. */
export function ResultPanel({ sim, latched }: ResultPanelProps) {
  const info = ALU_OPERATION_INFO[sim.operation];
  const bits = signalValues(sim.result);
  const valueA = bitsToUnsigned(signalValues(sim.inputs.a));
  const valueB = bitsToUnsigned(signalValues(sim.inputs.b));
  const expression = info.usesB ? `${valueA} ${sim.operation} ${valueB}` : `${sim.operation} ${valueA}`;

  const binary = bitsToBinaryString(bits);
  const unsigned = bitsToUnsigned(bits);
  const signed = bitsToSigned(bits);

  const spoken = latched
    ? `Result of ${expression}: binary ${binary}, decimal ${unsigned}, hexadecimal ${formatHex(unsigned)}.`
    : 'No result yet.';

  return (
    <Panel
      title="Output register"
      actions={<span className="truncate font-mono text-[12px] text-bench-300">{expression}</span>}
    >
      <p className="sr-only" role="status">
        {spoken}
      </p>

      <div
        className="grid grid-cols-8 gap-1.5"
        aria-hidden="true"
        data-testid="result-bits"
        data-bits={latched ? binary : 'XXXXXXXX'}
      >
        {WEIGHTS.map((weight, i) => (
          <div key={weight} className="flex flex-col items-center gap-1">
            <span className="font-mono text-[9px] text-bench-500">{weight}</span>
            <span
              data-bit={latched ? bits[7 - i] : 'X'}
              className={`flex h-10 w-full items-center justify-center rounded-[3px] border font-mono text-lg ${
                !latched
                  ? 'border-dashed border-bench-700 text-bench-600'
                  : bits[7 - i] === 1
                    ? 'glow-signal border-signal/60 bg-signal-dim/60 text-signal'
                    : 'border-bench-600 bg-bench-950 text-bench-500'
              }`}
            >
              {latched ? bits[7 - i] : '\u00b7'}
            </span>
          </div>
        ))}
      </div>

      <dl className="mt-3 divide-y divide-bench-700 rounded-[3px] border border-bench-700 bg-bench-950">
        <div className="flex items-baseline justify-between gap-3 px-3 py-2">
          <dt className="text-[12px] text-bench-400">Binary</dt>
          <dd className="font-mono text-base tracking-[0.12em] text-bench-100" data-testid="result-binary">
            {latched ? groupNibbles(binary) : '---- ----'}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 px-3 py-2">
          <dt className="text-[12px] text-bench-400">Decimal</dt>
          <dd className="text-right font-mono text-base text-bench-100" data-testid="result-decimal">
            {latched ? unsigned : '---'}
            {latched && signed !== unsigned && (
              <span className="ml-2 text-[11px] text-bench-400">signed {formatSigned(signed)}</span>
            )}
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 px-3 py-2">
          <dt className="text-[12px] text-bench-400">Hexadecimal</dt>
          <dd className="font-mono text-base text-bench-100" data-testid="result-hex">
            {latched ? `0x${formatHex(unsigned)}` : '0x--'}
          </dd>
        </div>
      </dl>

      <div role="group" aria-label="Status flags" className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {FLAGS.map((flag) => (
          <FlagLamp
            key={flag.key}
            letter={flag.letter}
            name={flag.name}
            value={latched ? sim.flags[flag.key].value : undefined}
            meaningful={info.meaningfulFlags.includes(flag.key)}
            operation={sim.operation}
          />
        ))}
      </div>
    </Panel>
  );
}
