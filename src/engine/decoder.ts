import { traceGate } from './gates';
import type { AluOperation, GateEvaluation, Signal } from './types';

export interface DecoderResult {
  /** One-hot select wires: exactly one is 1 for any valid opcode. */
  readonly selects: Readonly<Record<AluOperation, Signal>>;
  /** ADD OR SUB: true for either arithmetic operation. */
  readonly arith: Signal;
  /** All 16 gates, in evaluation order. */
  readonly gates: readonly GateEvaluation[];
}

/**
 * 3-to-8 opcode decoder built from NOT and AND gates, plus one OR gate.
 *
 * Opcode (OP2 OP1 OP0):  000 ADD  001 SUB  010 AND  011 OR
 *                        100 XOR  101 NOT  110 SHL  111 SHR
 *
 * Each select wire is the AND of three opcode literals (a bit or its
 * inverse). With 2-input gates this is done in two levels, sharing the
 * (OP2, OP1) pairs between selects:
 *
 *   level 1   nOP0 = NOT OP0, nOP1 = NOT OP1, nOP2 = NOT OP2
 *   level 2   p00 = nOP2 AND nOP1     p01 = nOP2 AND OP1
 *             p10 = OP2  AND nOP1     p11 = OP2  AND OP1
 *   level 3   sel_add = p00 AND nOP0  sel_sub = p00 AND OP0
 *             sel_and = p01 AND nOP0  sel_or  = p01 AND OP0
 *             sel_xor = p10 AND nOP0  sel_not = p10 AND OP0
 *             sel_shl = p11 AND nOP0  sel_shr = p11 AND OP0
 *   extra     arith   = sel_add OR sel_sub
 *
 * Because every select is a different combination of the three bits, exactly
 * one of them is 1 for any opcode. That one-hot property is what makes the
 * AND-OR result multiplexer work.
 *
 * Gates `${id}.not_op0` ... `${id}.and_sel_shr`, `${id}.or_arith`;
 * select nets `${id}.sel_add` ... `${id}.sel_shr`, `${id}.arith`.
 *
 * @param opcode  the three opcode wires, LSB first: [OP0, OP1, OP2]
 */
export function decodeOpcode(id: string, opcode: readonly Signal[]): DecoderResult {
  const [op0, op1, op2] = opcode;

  const notOp0 = traceGate(`${id}.not_op0`, 'NOT', [op0], `${id}.n_op0`);
  const notOp1 = traceGate(`${id}.not_op1`, 'NOT', [op1], `${id}.n_op1`);
  const notOp2 = traceGate(`${id}.not_op2`, 'NOT', [op2], `${id}.n_op2`);

  const p00 = traceGate(`${id}.and_p00`, 'AND', [notOp2.output, notOp1.output], `${id}.p00`);
  const p01 = traceGate(`${id}.and_p01`, 'AND', [notOp2.output, op1], `${id}.p01`);
  const p10 = traceGate(`${id}.and_p10`, 'AND', [op2, notOp1.output], `${id}.p10`);
  const p11 = traceGate(`${id}.and_p11`, 'AND', [op2, op1], `${id}.p11`);

  const selAdd = traceGate(`${id}.and_sel_add`, 'AND', [p00.output, notOp0.output], `${id}.sel_add`);
  const selSub = traceGate(`${id}.and_sel_sub`, 'AND', [p00.output, op0], `${id}.sel_sub`);
  const selAnd = traceGate(`${id}.and_sel_and`, 'AND', [p01.output, notOp0.output], `${id}.sel_and`);
  const selOr = traceGate(`${id}.and_sel_or`, 'AND', [p01.output, op0], `${id}.sel_or`);
  const selXor = traceGate(`${id}.and_sel_xor`, 'AND', [p10.output, notOp0.output], `${id}.sel_xor`);
  const selNot = traceGate(`${id}.and_sel_not`, 'AND', [p10.output, op0], `${id}.sel_not`);
  const selShl = traceGate(`${id}.and_sel_shl`, 'AND', [p11.output, notOp0.output], `${id}.sel_shl`);
  const selShr = traceGate(`${id}.and_sel_shr`, 'AND', [p11.output, op0], `${id}.sel_shr`);

  const orArith = traceGate(`${id}.or_arith`, 'OR', [selAdd.output, selSub.output], `${id}.arith`);

  return {
    selects: {
      ADD: selAdd.output,
      SUB: selSub.output,
      AND: selAnd.output,
      OR: selOr.output,
      XOR: selXor.output,
      NOT: selNot.output,
      SHL: selShl.output,
      SHR: selShr.output,
    },
    arith: orArith.output,
    gates: [
      notOp0, notOp1, notOp2,
      p00, p01, p10, p11,
      selAdd, selSub, selAnd, selOr, selXor, selNot, selShl, selShr,
      orArith,
    ],
  };
}
