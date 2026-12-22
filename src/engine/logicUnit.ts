import { traceGate } from './gates';
import type { GateEvaluation, Signal } from './types';

export interface LogicUnitResult {
  readonly and: readonly Signal[];
  readonly or: readonly Signal[];
  readonly xor: readonly Signal[];
  readonly not: readonly Signal[];
  /** All 32 gates (8 per operation). */
  readonly gates: readonly GateEvaluation[];
}

/**
 * Bitwise logic unit: for every bit position, one AND, one OR, one XOR and
 * one NOT gate, all fed in parallel.
 *
 *   and[i] = A[i] AND B[i]     or[i]  = A[i] OR B[i]
 *   xor[i] = A[i] XOR B[i]     not[i] = NOT A[i]      (B is not used)
 *
 * All four results exist at the same time; the result multiplexer later
 * lets the selected one through. 8 bits x 4 gates = 32 gates.
 *
 * Gates `${id}.and{i}`, `or{i}`, `xor{i}`, `not{i}`; nets `${id}.and[{i}]`, ...
 */
export function buildLogicUnit(
  id: string,
  a: readonly Signal[],
  b: readonly Signal[],
): LogicUnitResult {
  const and = a.map((sa, i) => traceGate(`${id}.and${i}`, 'AND', [sa, b[i]], `${id}.and[${i}]`));
  const or = a.map((sa, i) => traceGate(`${id}.or${i}`, 'OR', [sa, b[i]], `${id}.or[${i}]`));
  const xor = a.map((sa, i) => traceGate(`${id}.xor${i}`, 'XOR', [sa, b[i]], `${id}.xor[${i}]`));
  const not = a.map((sa, i) => traceGate(`${id}.not${i}`, 'NOT', [sa], `${id}.not[${i}]`));

  return {
    and: and.map((gate) => gate.output),
    or: or.map((gate) => gate.output),
    xor: xor.map((gate) => gate.output),
    not: not.map((gate) => gate.output),
    gates: [...and, ...or, ...xor, ...not],
  };
}
