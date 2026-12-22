import { traceGate } from './gates';
import type { AluOperation, GateEvaluation, Signal } from './types';

export interface ResultSelectInputs {
  /** The decoder's one-hot select wires. */
  readonly selects: Readonly<Record<AluOperation, Signal>>;
  /** ADD OR SUB, from the decoder. */
  readonly arith: Signal;
  /** The adder's 8 sum bits (used for both ADD and SUB). */
  readonly sum: readonly Signal[];
  readonly and: readonly Signal[];
  readonly or: readonly Signal[];
  readonly xor: readonly Signal[];
  readonly not: readonly Signal[];
  readonly shl: readonly Signal[];
  readonly shr: readonly Signal[];
}

export interface ResultSelectResult {
  /** The 8 selected result bits, LSB first. */
  readonly result: readonly Signal[];
  /** All 104 gates (13 per bit), in evaluation order. */
  readonly gates: readonly GateEvaluation[];
}

/**
 * Result select: an 8-input multiplexer for every result bit, built from
 * gates. This is the "operation selector".
 *
 * Each bit has seven data inputs (ADD and SUB share the adder's output):
 * sum, and, or, xor, not, shl, shr. The decoder's select wires are ONE-HOT:
 * only one is 1. So per bit:
 *
 *   term_k = select_k AND data_k          (7 AND gates)
 *   result = term_1 OR term_2 OR ... OR term_7   (6 OR gates, balanced tree)
 *
 * Every term whose select is 0 is forced to 0 by its AND gate, so the OR
 * passes along exactly the selected input and nothing else. That is the
 * behaviour of a multiplexer: result = data[select]. A conventional mux with
 * a binary select is the same thing with the decoder built in.
 *
 *   sum  --AND(arith)--+
 *   and  --AND(sel_and)-+--OR--+
 *   or   --AND(sel_or)--+      +--OR--+
 *   xor  --AND(sel_xor)-+--OR--+      |
 *   not  --AND(sel_not)-+      +--OR--+--> result[i]
 *   shl  --AND(sel_shl)-+--OR--+
 *   shr  --AND(sel_shr)--------+
 *
 * 8 bits x 13 gates = 104 gates.
 *
 * Gates `${id}.b{i}.and_arith|and_and|and_or|and_xor|and_not|and_shl|and_shr`,
 * `${id}.b{i}.or_01|or_23|or_45|or_0123|or_456|or_out`; the final output net
 * of bit i is `${id}.result[{i}]`.
 */
export function buildResultSelect(id: string, input: ResultSelectInputs): ResultSelectResult {
  const { selects, arith } = input;
  const result: Signal[] = [];
  const gates: GateEvaluation[] = [];

  input.sum.forEach((sumBit, i) => {
    const bit = `${id}.b${i}`;

    // Level 1: gate every data input with its select line.
    const tArith = traceGate(`${bit}.and_arith`, 'AND', [arith, sumBit], `${bit}.t_arith`);
    const tAnd = traceGate(`${bit}.and_and`, 'AND', [selects.AND, input.and[i]], `${bit}.t_and`);
    const tOr = traceGate(`${bit}.and_or`, 'AND', [selects.OR, input.or[i]], `${bit}.t_or`);
    const tXor = traceGate(`${bit}.and_xor`, 'AND', [selects.XOR, input.xor[i]], `${bit}.t_xor`);
    const tNot = traceGate(`${bit}.and_not`, 'AND', [selects.NOT, input.not[i]], `${bit}.t_not`);
    const tShl = traceGate(`${bit}.and_shl`, 'AND', [selects.SHL, input.shl[i]], `${bit}.t_shl`);
    const tShr = traceGate(`${bit}.and_shr`, 'AND', [selects.SHR, input.shr[i]], `${bit}.t_shr`);

    // Levels 2..4: balanced OR tree over the seven terms.
    const or01 = traceGate(`${bit}.or_01`, 'OR', [tArith.output, tAnd.output], `${bit}.o01`);
    const or23 = traceGate(`${bit}.or_23`, 'OR', [tOr.output, tXor.output], `${bit}.o23`);
    const or45 = traceGate(`${bit}.or_45`, 'OR', [tNot.output, tShl.output], `${bit}.o45`);
    const or0123 = traceGate(`${bit}.or_0123`, 'OR', [or01.output, or23.output], `${bit}.o0123`);
    const or456 = traceGate(`${bit}.or_456`, 'OR', [or45.output, tShr.output], `${bit}.o456`);
    const orOut = traceGate(`${bit}.or_out`, 'OR', [or0123.output, or456.output], `${id}.result[${i}]`);

    gates.push(
      tArith, tAnd, tOr, tXor, tNot, tShl, tShr,
      or01, or23, or45, or0123, or456, orOut,
    );
    result.push(orOut.output);
  });

  return { result, gates };
}
