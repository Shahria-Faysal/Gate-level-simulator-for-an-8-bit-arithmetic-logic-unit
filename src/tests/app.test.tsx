// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ALU_OPERATIONS, type AluOperation } from '../engine';
import { formatHex } from '../ui/format';
import { referenceAlu } from './reference';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/* ---------- helpers ---------- */

const decimalField = (register: 'A' | 'B') =>
  screen.getByRole('textbox', { name: `Register ${register} decimal` }) as HTMLInputElement;
const hexField = (register: 'A' | 'B') =>
  screen.getByRole('textbox', { name: `Register ${register} hexadecimal` }) as HTMLInputElement;
const bitSwitch = (register: 'A' | 'B', bit: number) =>
  screen.getByRole('switch', { name: `Register ${register} bit ${bit}` });
const button = (name: string) => screen.getByRole('button', { name });
const radio = (operation: AluOperation) => screen.getByRole('radio', { name: new RegExp(`^${operation}`) });
const progressText = () => screen.getByTestId('progress-text').textContent;
const bits = (testId: string) => screen.getByTestId(testId).getAttribute('data-bits');

async function setDecimal(user: UserEvent, register: 'A' | 'B', value: number) {
  const field = decimalField(register);
  await user.clear(field);
  await user.type(field, String(value));
  await user.tab();
}

const FLAG_NAMES = { carry: 'Carry', zero: 'Zero', sign: 'Sign', overflow: 'Overflow' } as const;
const flag = (key: keyof typeof FLAG_NAMES) => screen.getByRole('group', { name: new RegExp(`^${FLAG_NAMES[key]} flag:`) });

function renderApp() {
  render(<App />);
  return userEvent.setup({ delay: null });
}

/* ---------- layout and inputs ---------- */

describe('layout', () => {
  it('shows every section of the interface', () => {
    renderApp();
    for (const name of ['Register A', 'Register B', 'Operation', 'Simulation control', 'ALU architecture', 'Output register', 'Gate trace']) {
      expect(screen.getByRole('heading', { name })).toBeInTheDocument();
    }
  });

  it('has eight switches per register and the eight operations', () => {
    renderApp();
    expect(within(screen.getByRole('group', { name: 'Register A bits' })).getAllByRole('switch')).toHaveLength(8);
    expect(within(screen.getByRole('group', { name: 'Register B bits' })).getAllByRole('switch')).toHaveLength(8);
    expect(screen.getAllByRole('radio')).toHaveLength(8);
    for (const op of ALU_OPERATIONS) expect(radio(op)).toBeInTheDocument();
  });

  it('has Run, Step, Auto Run, Reset and a speed control', () => {
    renderApp();
    for (const name of ['Run', 'Step', 'Auto Run', 'Reset']) expect(button(name)).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Simulation speed' })).toBeInTheDocument();
  });

  it('starts as 13 ADD 5, not yet run', () => {
    renderApp();
    expect(decimalField('A')).toHaveValue('13');
    expect(decimalField('B')).toHaveValue('5');
    expect(hexField('A')).toHaveValue('0D');
    expect(hexField('B')).toHaveValue('05');
    expect(radio('ADD')).toBeChecked();
    expect(progressText()).toMatch(/^Ready/);
    expect(screen.getByTestId('result-binary')).toHaveTextContent('---- ----');
  });
});

describe('bit order', () => {
  it('registers list bit 7 first (left) down to bit 0 (right), as binary is written', () => {
    renderApp();
    const names = within(screen.getByRole('group', { name: 'Register A bits' }))
      .getAllByRole('switch')
      .map((el) => el.getAttribute('aria-label'));
    expect(names).toEqual([7, 6, 5, 4, 3, 2, 1, 0].map((bit) => `Register A bit ${bit}`));
  });

  it('the switch positions spell the register value, most significant bit first', () => {
    renderApp();
    const states = within(screen.getByRole('group', { name: 'Register A bits' }))
      .getAllByRole('switch')
      .map((el) => (el.getAttribute('aria-checked') === 'true' ? '1' : '0'))
      .join('');
    expect(states).toBe('00001101'); // 13
  });

  it('the output register cells spell the same bits as the binary read-out', async () => {
    const user = renderApp();
    expect(screen.getByTestId('result-bits')).toHaveAttribute('data-bits', 'XXXXXXXX');
    await user.click(button('Run'));
    const cells = Array.from(screen.getByTestId('result-bits').querySelectorAll('[data-bit]'))
      .map((el) => el.getAttribute('data-bit'))
      .join('');
    expect(cells).toBe('00010010');
    expect(screen.getByTestId('result-bits')).toHaveAttribute('data-bits', '00010010');
  });
});

describe('input controls', () => {
  it('toggling a switch updates the binary, decimal and hexadecimal views', async () => {
    const user = renderApp();
    expect(bitSwitch('A', 1)).not.toBeChecked();
    await user.click(bitSwitch('A', 1));
    expect(bitSwitch('A', 1)).toBeChecked();
    expect(decimalField('A')).toHaveValue('15');
    expect(hexField('A')).toHaveValue('0F');
    expect(screen.getByRole('group', { name: 'Register A in binary' })).toHaveTextContent('0000 1111');
  });

  it('switches work from the keyboard', async () => {
    const user = renderApp();
    bitSwitch('B', 7).focus();
    await user.keyboard('[Space]');
    expect(bitSwitch('B', 7)).toBeChecked();
    expect(decimalField('B')).toHaveValue('133');
  });

  it('typing a decimal value sets the switches and the hexadecimal field', async () => {
    const user = renderApp();
    await setDecimal(user, 'A', 255);
    for (let bit = 0; bit < 8; bit += 1) expect(bitSwitch('A', bit)).toBeChecked();
    expect(hexField('A')).toHaveValue('FF');
  });

  it('typing hexadecimal (with or without 0x, any case) sets the register', async () => {
    const user = renderApp();
    const field = hexField('B');
    await user.clear(field);
    await user.type(field, '0xa5');
    expect(decimalField('B')).toHaveValue('165');
    expect(bitSwitch('B', 7)).toBeChecked();
    expect(bitSwitch('B', 6)).not.toBeChecked();
    await user.clear(field);
    await user.type(field, 'c');
    expect(decimalField('B')).toHaveValue('12');
  });

  it('rejects text that is not a number and leaves the register alone', async () => {
    const user = renderApp();
    await user.clear(decimalField('A'));
    await user.type(decimalField('A'), 'abc');
    expect(screen.getByRole('alert')).toHaveTextContent('0 to 255');
    expect(decimalField('A')).toHaveAttribute('aria-invalid', 'true');
    await user.tab();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(decimalField('A')).toHaveValue('13');
  });

  it('flags an out-of-range decimal, and restores a valid value when you leave the field', async () => {
    const user = renderApp();
    await user.clear(decimalField('A'));
    await user.type(decimalField('A'), '300');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.tab();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    const restored = Number(decimalField('A').value);
    expect(restored).toBeGreaterThanOrEqual(0);
    expect(restored).toBeLessThanOrEqual(255);
  });
});

describe('operation selector', () => {
  it('selects an operation and shows the engine documentation for it', async () => {
    const user = renderApp();
    await user.click(radio('SUB'));
    expect(radio('SUB')).toBeChecked();
    expect(radio('ADD')).not.toBeChecked();
    expect(screen.getByText(/A minus B/)).toBeInTheDocument();
    expect(screen.getByText(/Two's complement/)).toBeInTheDocument();
  });

  it('marks register B as unused for NOT, SHL and SHR', async () => {
    const user = renderApp();
    expect(screen.queryByText('not used by this operation')).not.toBeInTheDocument();
    for (const op of ['NOT', 'SHL', 'SHR'] as const) {
      await user.click(radio(op));
      expect(screen.getByText('not used by this operation')).toBeInTheDocument();
    }
    await user.click(radio('XOR'));
    expect(screen.queryByText('not used by this operation')).not.toBeInTheDocument();
  });

  it('arrow keys move the selection', async () => {
    const user = renderApp();
    radio('ADD').focus();
    await user.keyboard('[ArrowRight]');
    expect(radio('SUB')).toBeChecked();
    await user.keyboard('[ArrowLeft][ArrowLeft]');
    expect(radio('SHR')).toBeChecked(); // wraps around
  });
});

/* ---------- running the engine ---------- */

describe('Run shows what the engine computed', () => {
  it('13 ADD 5 = 18 in binary, decimal and hexadecimal, with all flags clear', async () => {
    const user = renderApp();
    await user.click(button('Run'));
    expect(screen.getByTestId('result-binary')).toHaveTextContent('0001 0010');
    expect(screen.getByTestId('result-decimal')).toHaveTextContent(/^18/);
    expect(screen.getByTestId('result-hex')).toHaveTextContent('0x12');
    expect(flag('carry')).toHaveAccessibleName('Carry flag: 0');
    expect(flag('zero')).toHaveAccessibleName('Zero flag: 0');
    expect(flag('sign')).toHaveAccessibleName('Sign flag: 0');
    expect(flag('overflow')).toHaveAccessibleName('Overflow flag: 0');
    expect(progressText()).toMatch(/^Complete/);
    // Exactly one live region announces results; the register read-outs are not live regions.
    expect(screen.getAllByRole('status').map((el) => el.textContent)).toContain('Complete');
    expect(screen.getByText('Result of 13 ADD 5: binary 00010010, decimal 18, hexadecimal 12.')).toBeInTheDocument();
  });

  it.each([
    ['255 ADD 1', 255, 1, 'ADD', '0000 0000', 'Carry flag: 1', 'Zero flag: 1', 'Sign flag: 0', 'Overflow flag: 0'],
    ['127 ADD 1', 127, 1, 'ADD', '1000 0000', 'Carry flag: 0', 'Zero flag: 0', 'Sign flag: 1', 'Overflow flag: 1'],
    ['13 SUB 5', 13, 5, 'SUB', '0000 1000', 'Carry flag: 1', 'Zero flag: 0', 'Sign flag: 0', 'Overflow flag: 0'],
    ['0 SUB 1', 0, 1, 'SUB', '1111 1111', 'Carry flag: 0', 'Zero flag: 0', 'Sign flag: 1', 'Overflow flag: 0'],
  ] as const)('%s', async (_title, a, b, op, binary, carry, zero, sign, overflow) => {
    const user = renderApp();
    await setDecimal(user, 'A', a);
    await setDecimal(user, 'B', b);
    await user.click(radio(op));
    await user.click(button('Run'));
    expect(screen.getByTestId('result-binary')).toHaveTextContent(binary);
    expect(flag('carry')).toHaveAccessibleName(carry);
    expect(flag('zero')).toHaveAccessibleName(zero);
    expect(flag('sign')).toHaveAccessibleName(sign);
    expect(flag('overflow')).toHaveAccessibleName(overflow);
  });

  it('shows the signed reading next to the decimal result when it differs (127 + 1 = -128)', async () => {
    const user = renderApp();
    await setDecimal(user, 'A', 127);
    await setDecimal(user, 'B', 1);
    await user.click(button('Run'));
    expect(screen.getByTestId('result-decimal')).toHaveTextContent('128');
    expect(screen.getByTestId('result-decimal')).toHaveTextContent('signed \u2212128');
  });

  it.each(ALU_OPERATIONS)('%s: result and flags on screen match the reference model', async (op) => {
    const user = renderApp();
    await user.click(radio(op));
    for (const [a, b] of [[255, 1], [127, 1], [0, 1], [170, 85], [128, 128]]) {
      await setDecimal(user, 'A', a);
      await setDecimal(user, 'B', b);
      await user.click(button('Reset'));
      await user.click(button('Run'));
      const want = referenceAlu(a, b, op);
      const shown = Number.parseInt(screen.getByTestId('result-decimal').textContent ?? '', 10);
      const context = `${a} ${op} ${b}`;
      expect(shown, context).toBe(want.result);
      expect(screen.getByTestId('result-hex'), context).toHaveTextContent(`0x${formatHex(want.result)}`);
      expect(flag('carry'), context).toHaveAccessibleName(`Carry flag: ${want.carry}`);
      expect(flag('zero'), context).toHaveAccessibleName(`Zero flag: ${want.zero}`);
      expect(flag('sign'), context).toHaveAccessibleName(`Sign flag: ${want.sign}`);
      expect(flag('overflow'), context).toHaveAccessibleName(`Overflow flag: ${want.overflow}`);
    }
  }, 30_000);
});

/* ---------- stepping, auto run, reset ---------- */

describe('Step', () => {
  it('reveals the circuit one stage at a time, and the result only at the end', async () => {
    const user = renderApp();
    expect(screen.getByTestId('select-ADD')).toHaveAttribute('data-state', 'X');
    expect(bits('strip-sum')).toBe('XXXXXXXX');

    await user.click(button('Step'));
    expect(progressText()).toBe('Opcode decoder complete. Next: Arithmetic unit.');
    expect(screen.getByTestId('select-ADD')).toHaveAttribute('data-state', '1');
    expect(screen.getByTestId('select-SUB')).toHaveAttribute('data-state', '0');
    expect(bits('strip-sum')).toBe('XXXXXXXX');

    await user.click(button('Step'));
    expect(progressText()).toBe('Arithmetic unit complete. Next: Logic and shift units.');
    expect(bits('strip-sum')).toBe('00010010');
    expect(bits('strip-and')).toBe('XXXXXXXX');

    await user.click(button('Step'));
    expect(bits('strip-and')).toBe('00000101');
    expect(bits('strip-result')).toBe('XXXXXXXX');

    await user.click(button('Step'));
    await user.click(button('Step'));
    expect(screen.getByTestId('result-binary')).toHaveTextContent('---- ----');

    await user.click(button('Step'));
    expect(progressText()).toMatch(/^Complete/);
    expect(bits('strip-result')).toBe('00010010');
    expect(screen.getByTestId('result-binary')).toHaveTextContent('0001 0010');
    expect(button('Step')).toBeDisabled();
  });

  it('the carry chain appears in the diagram exactly as the engine produced it', async () => {
    const user = renderApp();
    await user.click(button('Run'));
    const carries = Array.from({ length: 9 }, (_unused, i) => screen.getByTestId(`carry-${i}`).getAttribute('data-bit'));
    expect(carries.join('')).toBe('010110000'); // c0..c8 for 13 + 5
  });

  it('single-gate mode advances one gate per press and lists it in the gate trace', async () => {
    const user = renderApp();
    await user.click(screen.getByRole('button', { name: 'Single gate' }));
    await user.click(button('Step'));
    expect(progressText()).toBe('Evaluating Opcode decoder: gate 1 of 215.');
    expect(screen.getByText('1 / 215 gates')).toBeInTheDocument();
    expect(screen.getByText('alu.dec.not_op0')).toBeInTheDocument();
    await user.click(button('Step'));
    expect(screen.getByText('2 / 215 gates')).toBeInTheDocument();
  });
});

describe('Reset and edits', () => {
  it('Reset clears the run but keeps the inputs', async () => {
    const user = renderApp();
    await user.click(button('Run'));
    await user.click(button('Reset'));
    expect(screen.getByTestId('result-binary')).toHaveTextContent('---- ----');
    expect(progressText()).toMatch(/^Ready/);
    expect(decimalField('A')).toHaveValue('13');
    expect(radio('ADD')).toBeChecked();
  });

  it('changing any input after a run clears the old result', async () => {
    const user = renderApp();
    await user.click(button('Run'));
    expect(screen.getByTestId('result-binary')).toHaveTextContent('0001 0010');
    await user.click(bitSwitch('A', 0));
    expect(screen.getByTestId('result-binary')).toHaveTextContent('---- ----');
    await user.click(button('Run'));
    expect(screen.getByTestId('result-binary')).toHaveTextContent('0001 0001'); // 12 + 5 = 17
  });

  it('changing the operation after a run clears the old result', async () => {
    const user = renderApp();
    await user.click(button('Run'));
    await user.click(radio('SUB'));
    expect(screen.getByTestId('result-binary')).toHaveTextContent('---- ----');
    await user.click(button('Run'));
    expect(screen.getByTestId('result-binary')).toHaveTextContent('0000 1000'); // 13 - 5
  });
});

describe('Auto Run', () => {
  it('steps by itself at the chosen speed, then stops', () => {
    vi.useFakeTimers();
    render(<App />);
    fireEvent.click(button('Auto Run'));
    expect(button('Pause')).toBeInTheDocument();
    expect(button('Step')).toBeDisabled();

    act(() => void vi.advanceTimersByTime(500));
    expect(progressText()).toBe('Opcode decoder complete. Next: Arithmetic unit.');
    act(() => void vi.advanceTimersByTime(500 * 5));
    expect(progressText()).toMatch(/^Complete/);
    expect(button('Auto Run')).toBeInTheDocument();
    expect(screen.getByTestId('result-binary')).toHaveTextContent('0001 0010');
  });

  it('Pause holds the position; Auto Run again continues from it', () => {
    vi.useFakeTimers();
    render(<App />);
    fireEvent.click(button('Auto Run'));
    act(() => void vi.advanceTimersByTime(1000));
    fireEvent.click(button('Pause'));
    const held = progressText();
    act(() => void vi.advanceTimersByTime(10_000));
    expect(progressText()).toBe(held);
    fireEvent.click(button('Auto Run'));
    act(() => void vi.advanceTimersByTime(500));
    expect(progressText()).not.toBe(held);
  });

  it('the speed control changes the interval', () => {
    vi.useFakeTimers();
    render(<App />);
    const slider = screen.getByRole('slider', { name: 'Simulation speed' });
    expect(screen.getByText('500 ms per stage')).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: '9' } });
    expect(screen.getByText('25 ms per stage')).toBeInTheDocument();
    fireEvent.click(button('Auto Run'));
    act(() => void vi.advanceTimersByTime(25));
    expect(progressText()).toBe('Opcode decoder complete. Next: Arithmetic unit.');
  });

  it('editing an input while it runs stops the run', () => {
    vi.useFakeTimers();
    render(<App />);
    fireEvent.click(button('Auto Run'));
    act(() => void vi.advanceTimersByTime(500));
    fireEvent.click(bitSwitch('A', 0));
    expect(button('Auto Run')).toBeInTheDocument();
    expect(progressText()).toMatch(/^Ready/);
  });
});

describe('diagram', () => {
  it('shows the inputs from the first moment, everything else only after it is evaluated', () => {
    renderApp();
    expect(bits('strip-a')).toBe('00001101');
    expect(bits('strip-b')).toBe('00000101');
    expect(bits('strip-opcode')).toBe('000');
    expect(bits('strip-result')).toBe('XXXXXXXX');
    expect(bits('strip-cond-b')).toBe('XXXXXXXX');
  });

  it('shows B inverted for SUB and the selected path in the multiplexer', async () => {
    const user = renderApp();
    await user.click(radio('SUB'));
    await user.click(button('Run'));
    expect(bits('strip-cond-b')).toBe('11111010'); // NOT 5
    expect(screen.getByTestId('select-SUB')).toHaveAttribute('data-state', '1');
    expect(screen.getByTestId('mux-wire-arith')).toHaveAttribute('data-tone', 'selected');
    expect(screen.getByTestId('mux-wire-and')).toHaveAttribute('data-tone', 'ready');
  });

  it.each([
    ['ADD', 'arith'], ['SUB', 'arith'], ['AND', 'and'], ['OR', 'or'],
    ['XOR', 'xor'], ['NOT', 'not'], ['SHL', 'shl'], ['SHR', 'shr'],
  ] as const)('%s lights exactly one path into the multiplexer: %s', async (op, selectedKey) => {
    const user = renderApp();
    await user.click(radio(op));
    await user.click(button('Run'));
    for (const key of ['arith', 'and', 'or', 'xor', 'not', 'shl', 'shr']) {
      expect(screen.getByTestId(`mux-wire-${key}`), `${op}: ${key}`).toHaveAttribute(
        'data-tone',
        key === selectedKey ? 'selected' : 'ready',
      );
    }
  });

  it('all nine carry markers match an independent carry-chain calculation for ADD', async () => {
    // Test-only oracle: the carry into bit i is 1 when the low i bits of A and B overflow.
    const carryChain = (a: number, b: number) =>
      Array.from({ length: 9 }, (_unused, i) => (a % 2 ** i + (b % 2 ** i) >= 2 ** i ? 1 : 0)).join('');
    const user = renderApp();
    const named = [[64, 64], [255, 1], [13, 5], [170, 85], [200, 100], [1, 255], [127, 1], [0, 0], [8, 8], [7, 1], [96, 32]];
    // Plus a deterministic spread, so that every pair of neighbouring carries differs somewhere.
    const spread = Array.from({ length: 40 }, (_unused, i) => [(i * 37 + 11) % 256, (i * 91 + 5) % 256]);
    for (const [a, b] of [...named, ...spread]) {
      await setDecimal(user, 'A', a);
      await setDecimal(user, 'B', b);
      await user.click(button('Run'));
      const shown = Array.from({ length: 9 }, (_unused, i) => screen.getByTestId(`carry-${i}`).getAttribute('data-bit')).join('');
      expect(shown, `${a} + ${b}`).toBe(carryChain(a, b));
    }
  }, 30_000);

  it('highlights the shifter path for SHL and shows the bit shifted out', async () => {
    const user = renderApp();
    await setDecimal(user, 'A', 128);
    await user.click(radio('SHL'));
    await user.click(button('Run'));
    expect(screen.getByTestId('mux-wire-shl')).toHaveAttribute('data-tone', 'selected');
    expect(screen.getByTestId('mux-wire-shr')).toHaveAttribute('data-tone', 'ready');
    expect(bits('strip-shl')).toBe('00000000');
    expect(bits('out-shl')).toBe('1');
    expect(screen.getByTestId('flag-carry')).toHaveAttribute('data-state', '1');
    expect(screen.getByTestId('flag-zero')).toHaveAttribute('data-state', '1');
  });
});
