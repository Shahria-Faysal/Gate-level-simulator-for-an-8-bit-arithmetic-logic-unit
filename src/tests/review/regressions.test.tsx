// @vitest-environment jsdom
/**
 * Regression tests for the defects found in review (F1 to F8 in the review
 * notes). Each one failed before its fix.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import App from '../../App';
import { alu, aluUnsigned, opcodeFor } from '../../engine';
import { circuitReducer, createCircuitState } from '../../state/circuit';
import { createInitialState, simulatorReducer } from '../../state/simulator';
import { buildTimeline } from '../../state/timeline';
import { AluDiagram } from '../../ui/diagram/AluDiagram';

afterEach(cleanup);

const typeInto = async (name: string, text: string) => {
  render(<App />);
  const user = userEvent.setup({ delay: null });
  const field = screen.getByRole('textbox', { name });
  await user.clear(field);
  await user.type(field, text);
  await user.tab();
  return (screen.getByRole('textbox', { name: 'Register A decimal' }) as HTMLInputElement).value;
};

describe('fixed defects', () => {
  it('K1: typing 256 (rejected) leaves register A at its old value, not 25', async () => {
    expect(await typeInto('Register A decimal', '256')).toBe('13');
  });

  it('K1: typing hex 1G (rejected) leaves register A at its old value, not 1', async () => {
    expect(await typeInto('Register A hexadecimal', '1G')).toBe('13');
  });

  it('K2: the circuit speed survives an input change', () => {
    render(<App />);
    fireEvent.change(screen.getByRole('slider', { name: 'Circuit speed' }), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('switch', { name: 'Register A bit 0' }));
    expect(screen.getByRole('slider', { name: 'Circuit speed' })).toHaveProperty('value', '9');
  });

  it('K3: the multiplexer status dot is inside the multiplexer shape', () => {
    const sim = aluUnsigned(1, 1, 'ADD');
    const view = render(<AluDiagram sim={sim} timeline={buildTimeline(sim)} tick={0} playing={false} />);
    const block = view.container.querySelector('[data-testid="block-multiplexer"]')!;
    const [p0, p1] = block.querySelector('polygon')!.getAttribute('points')!.split(' ').map((p) => p.split(',').map(Number));
    const dot = block.querySelector('circle')!;
    const cx = Number(dot.getAttribute('cx'));
    const topEdge = p0[1] + ((cx - p0[0]) / (p1[0] - p0[0])) * (p1[1] - p0[1]);
    expect(Number(dot.getAttribute('cy'))).toBeGreaterThan(topEdge);
  });

  it('K4: the circuit drawing exposes no developer notes to screen readers', () => {
    render(<App />);
    expect(screen.getByTestId('adder-circuit').querySelector('desc')?.textContent ?? '').not.toMatch(/Each stage is/);
  });

  it('K5: a non-numeric speed level is ignored (overview)', () => {
    const state = simulatorReducer(createInitialState(), { type: 'SET_SPEED', level: NaN });
    expect(Number.isFinite(state.speedLevel)).toBe(true);
  });

  it('K5: a non-numeric speed level is ignored (circuit)', () => {
    const state = circuitReducer(createCircuitState(48), { type: 'SET_SPEED', level: NaN });
    expect(Number.isFinite(state.speedLevel)).toBe(true);
  });

  it('K6: an out-of-range switch index is ignored', () => {
    const state = createInitialState();
    expect(simulatorReducer(state, { type: 'TOGGLE_BIT', register: 'a', index: -1 })).toBe(state);
  });

  it('K7: an array with holes is rejected by validation, with a clear message', () => {
    expect(() => alu(new Array(8), [0, 0, 0, 0, 0, 0, 0, 0], opcodeFor('ADD'))).toThrow(/must/);
  });

  it.each([
    ['Register A decimal', '300'],
    ['Register A decimal', '999'],
    ['Register A hexadecimal', '0xZ'],
    ['Register A hexadecimal', '0x'],
  ])('F1: leaving %s with "%s" keeps the old value', async (name, text) => {
    expect(await typeInto(name, text)).toBe('13');
  });

  it.each([
    ['Register A decimal', '200', '200'],
    ['Register A decimal', '0', '0'],
    ['Register A hexadecimal', 'FF', '255'],
  ])('F1: a valid entry in %s is still kept ("%s")', async (name, text, decimal) => {
    expect(await typeInto(name, text)).toBe(decimal);
  });

  it('F1: the value restored is the one from the latest visit to the field', async () => {
    render(<App />);
    const user = userEvent.setup({ delay: null });
    const field = screen.getByRole('textbox', { name: 'Register A decimal' }) as HTMLInputElement;
    await user.clear(field);
    await user.type(field, '7');
    await user.tab();
    await user.clear(field);
    await user.type(field, '256');
    await user.tab();
    expect(field.value).toBe('7');
  });

  it('F2: the inspected gate survives an input change, and playback restarts', async () => {
    render(<App />);
    const user = userEvent.setup({ delay: null });
    const inspect = screen.getByRole('combobox', { name: 'Inspect gate' }) as HTMLSelectElement;
    await user.selectOptions(inspect, 'alu.rca.fa5.xor_sum');
    await user.click(screen.getByRole('button', { name: 'Run circuit' }));
    await user.click(screen.getByRole('switch', { name: 'Register A bit 0' }));
    // Query again: a remounted panel would leave `inspect` pointing at the old, detached element.
    expect(screen.getByRole('combobox', { name: 'Inspect gate' })).toHaveProperty('value', 'alu.rca.fa5.xor_sum');
    expect(screen.getByRole('progressbar', { name: 'Circuit progress' }).getAttribute('aria-valuenow')).toBe('0');
  });

  it('F4: a flag holding 1 is drawn in the logic-1 colour', () => {
    render(<App />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Register A decimal' }), { target: { value: '255' } });
    fireEvent.click(screen.getByRole('button', { name: 'Run' }));
    const lamp = screen.getByRole('group', { name: 'Carry flag: 1' }).querySelector('span')!;
    expect(lamp.className).toContain('bg-signal');
    expect(lamp.className).not.toContain('amber');
  });

  it('F5: the tooltip of a cleared flag says one thing', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: /^AND/ }));
    expect(screen.getByRole('group', { name: /^Overflow flag/ }).getAttribute('title')).toBe(
      'AND always clears Overflow to 0.',
    );
  });

  it('F8: the page declares an icon, so no missing favicon is requested', () => {
    expect(readFileSync('index.html', 'utf8')).toMatch(/<link rel="icon" href="data:,"/);
  });
});
