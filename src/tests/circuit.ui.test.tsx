// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { aluUnsigned, bitsToBinaryString, type AluOperation, type AluResult, type GateEvaluation } from '../engine';
import { STAGE_WIRES } from '../ui/circuit/layout';
import { buildStageModels } from '../ui/circuit/model';
import { referenceAddSub } from './reference';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/* ---------- helpers ---------- */

const circuit = () => screen.getByTestId('adder-circuit');
const gateEl = (id: string) => screen.getByTestId(`gate-${id}`);
const stepGate = () => screen.getByRole('button', { name: 'Step gate' });
const runCircuit = () => screen.getByRole('button', { name: 'Run circuit' });
const resetCircuit = () => screen.getByRole('button', { name: 'Reset circuit' });
const autoPlay = () => screen.getByRole('button', { name: 'Auto play' });
const status = () => screen.getByTestId('circuit-status').textContent ?? '';
const chain = () =>
  Array.from(screen.getByTestId('carry-chain').querySelectorAll('[data-bit]'))
    .map((el) => el.getAttribute('data-bit'))
    .join('');

/** One pass over the circuit's DOM, so tests that check hundreds of elements stay fast. */
function snapshot() {
  const byTestId = new Map<string, Element>();
  circuit().querySelectorAll('[data-testid]').forEach((el) => byTestId.set(el.getAttribute('data-testid')!, el));
  return (testId: string): Element => {
    const el = byTestId.get(testId);
    if (!el) throw new Error(`No element with test id ${testId}`);
    return el;
  };
}
const radio = (op: AluOperation) => screen.getByRole('radio', { name: new RegExp(`^${op}`) });

function circuitEvents(sim: AluResult): GateEvaluation[] {
  return sim.blocks
    .filter((b) => b.kind === 'operand-conditioner' || b.kind === 'ripple-adder')
    .flatMap((b) => b.gates);
}

async function setDecimal(user: UserEvent, register: 'A' | 'B', value: number) {
  const field = screen.getByRole('textbox', { name: `Register ${register} decimal` });
  await user.clear(field);
  await user.type(field, String(value));
  await user.tab();
}

function renderApp() {
  render(<App />);
  return userEvent.setup({ delay: null });
}

/** Compares every gate and wire in the DOM with the engine's record, at event count k. */
function expectCircuitMatchesEngine(sim: AluResult, k: number) {
  const find = snapshot();
  const events = circuitEvents(sim);
  const visibleFrom = new Map<string, number>();
  for (const s of [...sim.inputs.a, ...sim.inputs.b, sim.selects.SUB]) visibleFrom.set(s.net, 0);
  events.forEach((e, i) => visibleFrom.set(e.output.net, i + 1));

  events.forEach((event, i) => {
    const el = find(`gate-${event.gateId}`);
    const expectedStatus = i < k - 1 ? 'done' : i === k - 1 ? 'active' : i === k ? 'next' : 'pending';
    expect(el, `${event.gateId} status at ${k}`).toHaveAttribute('data-status', expectedStatus);
    expect(el, `${event.gateId} output at ${k}`).toHaveAttribute('data-out', i < k ? String(event.output.value) : 'X');
  });

  buildStageModels(sim).forEach((model) => {
    for (const def of STAGE_WIRES) {
      const signal = model.signals[def.key];
      const shown = (visibleFrom.get(signal.net) ?? Infinity) <= k ? String(signal.value) : 'X';
      expect(find(`wire-${model.bit}-${def.key}`), `bit ${model.bit} ${def.key} at ${k}`).toHaveAttribute(
        'data-state',
        shown,
      );
    }
  });
}

/* ---------- what is drawn ---------- */

describe('circuit structure', () => {
  it('draws eight full adders, each with two XOR, two AND and one OR gate, plus eight conditioning XORs', () => {
    renderApp();
    const all = Array.from(circuit().querySelectorAll('[data-gate-id]'));
    expect(all).toHaveLength(48);
    for (let bit = 0; bit < 8; bit += 1) {
      const stage = all.filter((el) => el.getAttribute('data-gate-id')!.includes(`.fa${bit}.`));
      const types = stage.map((el) => el.getAttribute('data-type'));
      expect(types.filter((t) => t === 'XOR'), `fa${bit}`).toHaveLength(2);
      expect(types.filter((t) => t === 'AND'), `fa${bit}`).toHaveLength(2);
      expect(types.filter((t) => t === 'OR'), `fa${bit}`).toHaveLength(1);
      expect(all.filter((el) => el.getAttribute('data-gate-id') === `alu.xor_b${bit}`)).toHaveLength(1);
    }
    const count = (type: string) => all.filter((el) => el.getAttribute('data-type') === type).length;
    expect([count('XOR'), count('AND'), count('OR')]).toEqual([24, 16, 8]);
  });

  it('shows the circuit inputs from the start and every gate as not yet executed', () => {
    renderApp();
    // 13 = 00001101 and 5 = 00000101, least significant bit first
    const a = [1, 0, 1, 1, 0, 0, 0, 0];
    const b = [1, 0, 1, 0, 0, 0, 0, 0];
    a.forEach((bit, i) => expect(screen.getByTestId(`value-${i}-a`)).toHaveAttribute('data-bit', String(bit)));
    b.forEach((bit, i) => expect(screen.getByTestId(`value-${i}-B`)).toHaveAttribute('data-bit', String(bit)));
    expect(screen.getByTestId('value-sub')).toHaveAttribute('data-bit', '0');
    expectCircuitMatchesEngine(aluUnsigned(13, 5, 'ADD'), 0);
    expect(gateEl('alu.xor_b0')).toHaveAttribute('data-status', 'next');
    expect(status()).toMatch(/^Ready\. 48 gates/);
  });

  it('has Step gate, Auto play, Run circuit, Reset circuit and a speed control', () => {
    renderApp();
    for (const button of [stepGate(), autoPlay(), runCircuit(), resetCircuit()]) expect(button).toBeInTheDocument();
    expect(screen.getByRole('slider', { name: 'Circuit speed' })).toBeInTheDocument();
    expect(screen.getByText('350 ms per gate')).toBeInTheDocument();
  });
});

/* ---------- Step ---------- */

describe('Step gate executes the next gate-level event', () => {
  it('first step: the first conditioning gate runs, shows its output, and the next gate is marked', async () => {
    const user = renderApp();
    await user.click(stepGate());
    expect(gateEl('alu.xor_b0')).toHaveAttribute('data-status', 'active');
    expect(gateEl('alu.xor_b0')).toHaveAttribute('data-out', '1'); // B0 = 1 xor SUB = 0
    expect(gateEl('alu.xor_b1')).toHaveAttribute('data-status', 'next');
    expect(screen.getByTestId('value-0-bcond')).toHaveAttribute('data-bit', '1');
    expect(screen.getByTestId('wire-0-bcond')).toHaveAttribute('data-state', '1');
    expect(screen.getByTestId('wire-1-bcond')).toHaveAttribute('data-state', 'X');
    expect(status()).toBe('Event 1 of 48: alu.xor_b0 computed XOR(1,0) = 1. Next: alu.xor_b1.');
  });

  it('after every one of the 48 steps, each gate and wire shows exactly what the engine recorded', async () => {
    const user = renderApp();
    const sim = aluUnsigned(13, 5, 'ADD');
    for (let k = 1; k <= 48; k += 1) {
      await user.click(stepGate());
      expectCircuitMatchesEngine(sim, k);
    }
    expect(stepGate()).toBeDisabled();
    expect(status()).toMatch(/^Complete: all 48 gates executed\. Sum 00010010, carry out 0\./);
  }, 30_000);

  it('completed gates keep their state: nothing already shown ever changes on later steps', async () => {
    const user = renderApp();
    await user.click(screen.getByRole('radio', { name: /^SUB/ }));
    await setDecimal(user, 'A', 200);
    await setDecimal(user, 'B', 77);
    const events = circuitEvents(aluUnsigned(200, 77, 'SUB'));
    const seen = new Map<string, string>();
    for (let k = 1; k <= 48; k += 1) {
      await user.click(stepGate());
      const find = snapshot();
      for (const event of events) {
        const out = find(`gate-${event.gateId}`).getAttribute('data-out')!;
        if (seen.has(event.gateId)) expect(out, `${event.gateId} changed`).toBe(seen.get(event.gateId));
        else if (out !== 'X') seen.set(event.gateId, out);
      }
    }
    expect(seen.size).toBe(48);
  }, 30_000);

  it('exactly one gate is highlighted as the latest event and one as next, at every step', async () => {
    const user = renderApp();
    for (let k = 1; k < 48; k += 1) {
      await user.click(stepGate());
      const gates = Array.from(circuit().querySelectorAll('[data-gate-id]'));
      expect(gates.filter((g) => g.getAttribute('data-status') === 'active')).toHaveLength(1);
      expect(gates.filter((g) => g.getAttribute('data-status') === 'next')).toHaveLength(1);
    }
  }, 30_000);

  it('events follow the engine order: 8 conditioning gates, then the five gates of each full adder from bit 0', async () => {
    const user = renderApp();
    const executed: string[] = [];
    for (let k = 1; k <= 48; k += 1) {
      await user.click(stepGate());
      const active = Array.from(circuit().querySelectorAll('[data-status="active"][data-gate-id]'));
      executed.push(active[0].getAttribute('data-gate-id')!);
    }
    expect(executed.slice(0, 8)).toEqual(Array.from({ length: 8 }, (_u, i) => `alu.xor_b${i}`));
    expect(executed.slice(8, 13)).toEqual(
      ['xor_p', 'and_g', 'xor_sum', 'and_h', 'or_cout'].map((r) => `alu.rca.fa0.${r}`),
    );
    expect(executed[47]).toBe('alu.rca.fa7.or_cout');
  }, 30_000);
});

/* ---------- carry propagation ---------- */

describe('carry propagation', () => {
  it('255 + 1: the carry travels through all eight stages and out', async () => {
    const user = renderApp();
    await setDecimal(user, 'A', 255);
    await setDecimal(user, 'B', 1);
    expect(chain()).toBe('1XXXXXXXX'.replace('1', '0')); // c0 = SUB = 0 is an input; c1..c8 not computed yet

    await user.click(runCircuit());
    expect(chain()).toBe('011111111');
    for (let k = 1; k <= 8; k += 1) {
      expect(screen.getByTestId(`value-carry-${k}`)).toHaveAttribute('data-bit', '1');
      expect(screen.getByTestId(`carry-link-${k - 1}`)).toHaveAttribute('data-state', '1');
    }
    expect(status()).toMatch(/Sum 00000000, carry out 1/);
  });

  it('the chain fills in one carry at a time, each when its stage OR gate executes', async () => {
    const user = renderApp();
    await setDecimal(user, 'A', 255);
    await setDecimal(user, 'B', 1);
    for (let k = 1; k <= 48; k += 1) {
      await user.click(stepGate());
      // stage s finishes at event 8 + 5 * (s + 1); its carry c(s+1) appears then
      const finished = Math.max(0, Math.floor((k - 8) / 5));
      const expected = '0' + Array.from({ length: 8 }, (_u, i) => (i < finished ? '1' : 'X')).join('');
      expect(chain(), `after event ${k}`).toBe(expected);
    }
  }, 30_000);

  it('13 + 5 matches the carry pattern worked out by hand (c0..c8 = 0 1 0 1 1 0 0 0 0)', async () => {
    const user = renderApp();
    await user.click(runCircuit());
    expect(chain()).toBe('010110000');
  });

  it('the carry out of each stage is the carry in of the next: the same value on both wires', async () => {
    const user = renderApp();
    await setDecimal(user, 'A', 170);
    await setDecimal(user, 'B', 91);
    await user.click(runCircuit());
    for (let bit = 0; bit < 7; bit += 1) {
      expect(screen.getByTestId(`wire-${bit + 1}-cin`).getAttribute('data-state')).toBe(
        screen.getByTestId(`wire-${bit}-cout`).getAttribute('data-state'),
      );
      expect(screen.getByTestId(`wire-${bit + 1}-cin`).getAttribute('data-net')).toBe(
        screen.getByTestId(`wire-${bit}-cout`).getAttribute('data-net'),
      );
    }
  });
});

/* ---------- the circuit agrees with independent arithmetic ---------- */

describe('the finished circuit shows the right answer', () => {
  it.each([
    [13, 5, 'ADD'], [255, 1, 'ADD'], [127, 1, 'ADD'], [200, 100, 'ADD'], [0, 0, 'ADD'],
    [13, 5, 'SUB'], [0, 1, 'SUB'], [128, 1, 'SUB'], [5, 5, 'SUB'], [127, 255, 'SUB'],
  ] as const)('%i %s %i: sum bits and carry out', async (a, b, op) => {
    const user = renderApp();
    await setDecimal(user, 'A', a);
    await setDecimal(user, 'B', b);
    await user.click(radio(op === 'ADD' || op === 'SUB' ? op : 'ADD'));
    await user.click(runCircuit());
    const bits = Array.from({ length: 8 }, (_u, i) => screen.getByTestId(`value-${i}-sum`).getAttribute('data-bit')).reverse();
    const want = referenceAddSub(a, b, op);
    expect(bits.join('')).toBe(bitsToBinaryString(Array.from({ length: 8 }, (_u, i) => ((want.result >> i) % 2) as 0 | 1)));
    expect(screen.getByTestId('value-carry-8')).toHaveAttribute('data-bit', String(want.carry));
  }, 20_000);

  it('SUB inverts B in the conditioning gates and feeds 1 into bit 0', async () => {
    const user = renderApp();
    await user.click(radio('SUB'));
    await user.click(runCircuit());
    // 5 = 00000101, so b' = NOT B = 11111010; least significant bit first: 0,1,0,1,1,1,1,1
    [0, 1, 0, 1, 1, 1, 1, 1].forEach((bit, i) =>
      expect(screen.getByTestId(`value-${i}-bcond`)).toHaveAttribute('data-bit', String(bit)),
    );
    expect(screen.getByTestId('value-sub')).toHaveAttribute('data-bit', '1');
    expect(screen.getByTestId('value-0-cin')).toHaveAttribute('data-bit', '1');
  });
});

/* ---------- inspecting a gate ---------- */

describe('gate inspector', () => {
  it('starts empty, then follows the gate executed by each Step', async () => {
    const user = renderApp();
    expect(screen.getByTestId('inspector-empty')).toBeInTheDocument();
    await user.click(stepGate());
    expect(screen.getByTestId('inspector')).toHaveAttribute('data-gate-id', 'alu.xor_b0');
    for (let i = 0; i < 8; i += 1) await user.click(stepGate());
    expect(screen.getByTestId('inspector')).toHaveAttribute('data-gate-id', 'alu.rca.fa0.xor_p');
  });

  it('clicking an executed gate shows its inputs, output, record and the truth-table row it used', async () => {
    const user = renderApp();
    await user.click(runCircuit());
    fireEvent.click(gateEl('alu.rca.fa0.and_g')); // a0 = 1, b'0 = 1 -> g = 1
    const inspector = screen.getByTestId('inspector');
    expect(within(inspector).getByTestId('inspector-gate-id')).toHaveTextContent('alu.rca.fa0.and_g');
    expect(within(inspector).getByText(/AND gate, event 10 of 48/)).toBeInTheDocument();
    expect(within(inspector).getByTestId('inspector-record')).toHaveTextContent('AND(1,1) = 1');
    expect(within(inspector).getByTestId('inspector-status')).toHaveAttribute('data-status', 'done');
    const inputs = within(within(inspector).getByTestId('inspector-inputs')).getAllByRole('listitem');
    expect(inputs).toHaveLength(2);
    expect(inputs[0]).toHaveTextContent('a');
    expect(inputs[0]).toHaveTextContent('Register A bit 0');
    expect(inputs[1]).toHaveTextContent('from alu.xor_b0');
    expect(within(inspector).getByTestId('inspector-output')).toHaveTextContent('alu.rca.fa0.or_cout');
    const rows = within(screen.getByTestId('truth-table')).getAllByRole('row').slice(1);
    expect(rows.map((r) => r.getAttribute('data-current'))).toEqual(['false', 'false', 'false', 'true']);
    expect(gateEl('alu.rca.fa0.and_g')).toHaveAttribute('data-selected', 'true');
  });

  it('a gate that has not run yet shows no evaluation and no marked row', async () => {
    const user = renderApp();
    await user.click(stepGate());
    fireEvent.click(gateEl('alu.rca.fa5.or_cout'));
    expect(screen.getByTestId('inspector-status')).toHaveAttribute('data-status', 'pending');
    expect(screen.getByTestId('inspector-record')).toHaveTextContent('No evaluation recorded yet');
    const rows = within(screen.getByTestId('truth-table')).getAllByRole('row').slice(1);
    expect(rows.every((r) => r.getAttribute('data-current') === 'false')).toBe(true);
    expect(within(screen.getByTestId('inspector-output')).getByText('not yet')).toBeInTheDocument();
  });

  it('the truth table comes out right for each gate type', async () => {
    const user = renderApp();
    await user.click(runCircuit());
    const tableFor = (id: string) => {
      fireEvent.click(gateEl(id));
      return within(screen.getByTestId('truth-table'))
        .getAllByRole('row')
        .slice(1)
        .map((row) => within(row).getAllByRole('cell').map((c) => c.textContent).join(''));
    };
    expect(tableFor('alu.rca.fa3.xor_p')).toEqual(['000', '011', '101', '110']);
    expect(tableFor('alu.rca.fa3.and_g')).toEqual(['000', '010', '100', '111']);
    expect(tableFor('alu.rca.fa3.or_cout')).toEqual(['000', '011', '101', '111']);
  });

  it('can be chosen from the list, and linked gates can be followed', async () => {
    const user = renderApp();
    await user.click(runCircuit());
    await user.selectOptions(screen.getByRole('combobox', { name: 'Inspect gate' }), 'alu.rca.fa5.xor_sum');
    expect(screen.getByTestId('inspector')).toHaveAttribute('data-gate-id', 'alu.rca.fa5.xor_sum');
    await user.click(within(screen.getByTestId('inspector-inputs')).getByRole('button', { name: 'alu.rca.fa4.or_cout' }));
    expect(screen.getByTestId('inspector')).toHaveAttribute('data-gate-id', 'alu.rca.fa4.or_cout');
    // the carry out of stage 4 feeds the sum gate and the h gate of stage 5
    expect(within(screen.getByTestId('inspector-output')).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'alu.rca.fa5.xor_sum',
      'alu.rca.fa5.and_h',
    ]);
    await user.click(within(screen.getByTestId('inspector-output')).getByRole('button', { name: 'alu.rca.fa5.and_h' }));
    expect(screen.getByTestId('inspector')).toHaveAttribute('data-gate-id', 'alu.rca.fa5.and_h');
  });

  it('selecting a gate does not stop Step from advancing, and Follow latest gate goes back to the newest event', async () => {
    const user = renderApp();
    await user.click(stepGate());
    fireEvent.click(gateEl('alu.rca.fa7.xor_sum'));
    await user.click(stepGate());
    expect(screen.getByTestId('inspector')).toHaveAttribute('data-gate-id', 'alu.rca.fa7.xor_sum');
    expect(gateEl('alu.xor_b1')).toHaveAttribute('data-status', 'active');
    await user.click(screen.getByRole('button', { name: 'Follow latest gate' }));
    expect(screen.getByTestId('inspector')).toHaveAttribute('data-gate-id', 'alu.xor_b1');
  });

  it('gates can be chosen with the keyboard through the list as well as by clicking', async () => {
    const user = renderApp();
    const select = screen.getByRole('combobox', { name: 'Inspect gate' });
    expect(within(select).getAllByRole('option')).toHaveLength(49); // follow + 48 gates
    await user.selectOptions(select, 'alu.xor_b3');
    expect(screen.getByTestId('inspector-gate-id')).toHaveTextContent('alu.xor_b3');
  });
});

/* ---------- Auto play, speed, Reset ---------- */

describe('automatic simulation', () => {
  it('executes one gate per interval at the chosen speed, then stops by itself', () => {
    vi.useFakeTimers();
    render(<App />);
    fireEvent.click(autoPlay());
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    expect(stepGate()).toBeDisabled();

    act(() => void vi.advanceTimersByTime(350));
    expect(gateEl('alu.xor_b0')).toHaveAttribute('data-status', 'active');
    act(() => void vi.advanceTimersByTime(350 * 2));
    expect(gateEl('alu.xor_b2')).toHaveAttribute('data-status', 'active');
    expect(gateEl('alu.xor_b0')).toHaveAttribute('data-status', 'done');

    act(() => void vi.advanceTimersByTime(350 * 45));
    expect(status()).toMatch(/^Complete/);
    expect(screen.getByRole('button', { name: 'Auto play' })).toBeInTheDocument();
    expectCircuitMatchesEngine(aluUnsigned(13, 5, 'ADD'), 48);
  });

  it('the speed slider changes the interval', () => {
    vi.useFakeTimers();
    render(<App />);
    fireEvent.change(screen.getByRole('slider', { name: 'Circuit speed' }), { target: { value: '9' } });
    expect(screen.getByText('25 ms per gate')).toBeInTheDocument();
    fireEvent.click(autoPlay());
    act(() => void vi.advanceTimersByTime(25 * 10));
    // ten events: eight conditioning gates, then xor_p and and_g of full adder 0
    expect(gateEl('alu.xor_b7')).toHaveAttribute('data-status', 'done');
    expect(gateEl('alu.rca.fa0.xor_p')).toHaveAttribute('data-status', 'done');
    expect(gateEl('alu.rca.fa0.and_g')).toHaveAttribute('data-status', 'active');
    expect(gateEl('alu.rca.fa0.xor_sum')).toHaveAttribute('data-status', 'next');
  });

  it('Pause keeps every gate state; Auto play continues from there', () => {
    vi.useFakeTimers();
    render(<App />);
    fireEvent.click(autoPlay());
    act(() => void vi.advanceTimersByTime(350 * 12));
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    const held = status();
    act(() => void vi.advanceTimersByTime(10_000));
    expect(status()).toBe(held);
    fireEvent.click(autoPlay());
    act(() => void vi.advanceTimersByTime(350));
    expect(status()).not.toBe(held);
  });
});

describe('Reset circuit', () => {
  it('returns every gate to not executed and keeps the inputs and the inspected gate', async () => {
    const user = renderApp();
    await setDecimal(user, 'A', 99);
    await user.click(runCircuit());
    fireEvent.click(gateEl('alu.rca.fa2.and_h'));
    await user.click(resetCircuit());
    expectCircuitMatchesEngine(aluUnsigned(99, 5, 'ADD'), 0);
    expect(status()).toMatch(/^Ready/);
    expect(chain()).toBe('0XXXXXXXX');
    expect(screen.getByTestId('inspector')).toHaveAttribute('data-gate-id', 'alu.rca.fa2.and_h');
    expect(screen.getByRole('textbox', { name: 'Register A decimal' })).toHaveValue('99');
  });

  it('can be stepped again after a reset, giving the same events', async () => {
    const user = renderApp();
    await user.click(runCircuit());
    await user.click(resetCircuit());
    await user.click(stepGate());
    expect(gateEl('alu.xor_b0')).toHaveAttribute('data-status', 'active');
    expect(gateEl('alu.xor_b1')).toHaveAttribute('data-status', 'next');
  });
});

/* ---------- relation to the rest of the app ---------- */

describe('relation to the rest of the app', () => {
  it('has its own playback: stepping the circuit leaves the overview where it was', async () => {
    const user = renderApp();
    await user.click(stepGate());
    await user.click(stepGate());
    expect(screen.getByTestId('progress-text')).toHaveTextContent(/^Ready/);
    await user.click(screen.getByRole('button', { name: 'Step' }));
    expect(status()).toMatch(/^Event 2 of 48/);
  });

  it('changing an input or the operation starts the circuit over with the new values', async () => {
    const user = renderApp();
    await user.click(runCircuit());
    expect(chain()).toBe('010110000');
    await user.click(screen.getByRole('switch', { name: 'Register A bit 1' })); // 13 -> 15
    expect(status()).toMatch(/^Ready/);
    expectCircuitMatchesEngine(aluUnsigned(15, 5, 'ADD'), 0);
    await user.click(stepGate());
    await user.click(radio('SUB'));
    expect(status()).toMatch(/^Ready/);
    expect(screen.getByTestId('value-sub')).toHaveAttribute('data-bit', '1');
  });

  it('says when the adder is idle because another operation is selected, but still shows its work', async () => {
    const user = renderApp();
    expect(screen.getByText(/multiplexer takes this adder's sum for ADD/)).toBeInTheDocument();
    await user.click(radio('AND'));
    expect(screen.getByText(/for AND the multiplexer selects another unit/)).toBeInTheDocument();
    await user.click(runCircuit());
    expect(chain()).toBe('010110000'); // still adds 13 + 5
  });
});
