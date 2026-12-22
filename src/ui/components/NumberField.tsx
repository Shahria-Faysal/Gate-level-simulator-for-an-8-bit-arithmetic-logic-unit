import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';

interface NumberFieldProps {
  /** Short visible label, e.g. "Decimal". */
  label: string;
  /** Full accessible name, e.g. "Register A decimal". */
  accessibleName: string;
  value: number;
  format: (value: number) => string;
  /** Returns the number for a complete valid entry, otherwise null. */
  parse: (text: string) => number | null;
  /** True while the text is just unfinished (for example only "0x"), so no error is shown yet. */
  isIncomplete?: (text: string) => boolean;
  onCommit: (value: number) => void;
  maxLength: number;
  inputMode?: 'numeric' | 'text';
  /** Fixed text drawn inside the field before the digits, e.g. "0x". */
  prefix?: string;
  /** Shown when the entry is not valid. */
  hint: string;
}

/**
 * A text field for a register value in one number base.
 *
 * While you type, the field keeps your text. Each time the text forms a valid
 * value it is committed immediately, so the switches follow as you type. When
 * the register changes from elsewhere (a switch, the other base) the text is
 * rewritten to match.
 *
 * Because valid text is committed while you type, "256" passes through 2 and
 * 25 before it is rejected. So the field remembers the value it had when you
 * entered it, and leaving with an invalid or unfinished entry puts it back.
 */
export function NumberField({
  label,
  accessibleName,
  value,
  format,
  parse,
  isIncomplete,
  onCommit,
  maxLength,
  inputMode = 'text',
  prefix,
  hint,
}: NumberFieldProps) {
  const inputId = useId();
  const errorId = useId();
  const [text, setText] = useState(() => format(value));
  const [invalid, setInvalid] = useState(false);
  const valueOnFocus = useRef(value);

  // Follow changes made elsewhere, but keep what the user typed if it already means the same value.
  useEffect(() => {
    setText((current) => (parse(current) === value ? current : format(value)));
    setInvalid(false);
  }, [value, parse, format]);

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.value;
    setText(next);
    const parsed = parse(next);
    if (parsed !== null) {
      setInvalid(false);
      if (parsed !== value) onCommit(parsed);
    } else {
      setInvalid(next.trim() !== '' && !(isIncomplete?.(next) ?? false));
    }
  };

  const handleFocus = () => {
    valueOnFocus.current = value;
  };

  const handleBlur = () => {
    const restored = parse(text) === null ? valueOnFocus.current : value;
    if (restored !== value) onCommit(restored);
    setText(format(restored));
    setInvalid(false);
  };

  return (
    <div className="min-w-0">
      <label htmlFor={inputId} className="mb-1 block text-[11px] text-bench-400">
        {label}
      </label>
      <div
        className={`flex items-center rounded-[3px] border bg-bench-950 px-2 focus-within:ring-2 focus-within:ring-amber ${
          invalid ? 'border-danger' : 'border-bench-600'
        }`}
      >
        {prefix && (
          <span aria-hidden="true" className="select-none font-mono text-sm text-bench-500">
            {prefix}
          </span>
        )}
        <input
          id={inputId}
          aria-label={accessibleName}
          aria-invalid={invalid}
          aria-describedby={invalid ? errorId : undefined}
          value={text}
          maxLength={maxLength}
          inputMode={inputMode}
          autoComplete="off"
          spellCheck={false}
          onChange={handleChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          className="h-9 w-full min-w-0 bg-transparent font-mono text-sm text-bench-100 outline-none"
        />
      </div>
      {invalid && (
        <p id={errorId} role="alert" className="mt-1 text-[11px] text-danger">
          {hint}
        </p>
      )}
    </div>
  );
}
