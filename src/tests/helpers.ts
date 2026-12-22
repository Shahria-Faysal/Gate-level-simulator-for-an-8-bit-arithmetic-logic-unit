/**
 * Test-only structural checks shared by the Phase 3 tests.
 */
import { expect } from 'vitest';
import { evaluateGate } from '../engine';
import type { Bit, GateEvaluation, Signal } from '../engine';

/**
 * Verifies that a list of gate evaluations is a coherent circuit trace:
 *  - every gate input wire is a primary input or was driven by an EARLIER gate
 *  - the value recorded on each gate pin equals the value on that wire
 *  - re-evaluating each gate from its recorded inputs reproduces its output
 *  - every wire has exactly one driver, and gate ids are unique
 */
export function expectConsistentTrace(
  gates: readonly GateEvaluation[],
  primaryInputs: readonly Signal[],
): void {
  const wires = new Map<string, Bit>();
  for (const input of primaryInputs) {
    // Several signals may legitimately share a net (e.g. SUB feeds 9 gates); they must agree.
    if (wires.has(input.net)) expect(wires.get(input.net)).toBe(input.value);
    wires.set(input.net, input.value);
  }
  const gateIds = new Set<string>();

  for (const gate of gates) {
    expect(gateIds.has(gate.gateId), `duplicate gate id ${gate.gateId}`).toBe(false);
    gateIds.add(gate.gateId);

    for (const pin of gate.inputs) {
      expect(wires.has(pin.net), `${gate.gateId} reads ${pin.net} before it is driven`).toBe(true);
      expect(pin.value, `${gate.gateId} pin ${pin.net}`).toBe(wires.get(pin.net));
    }
    expect(gate.output.value, `${gate.gateId} output`).toBe(
      evaluateGate(gate.type, gate.inputs.map((pin) => pin.value)),
    );
    expect(wires.has(gate.output.net), `${gate.output.net} has two drivers`).toBe(false);
    wires.set(gate.output.net, gate.output.value);
  }
}
