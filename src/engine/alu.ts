import { conditionB } from './addSub';
import { decodeOpcode } from './decoder';
import { numberToBits } from './encoding';
import { computeAluFlags } from './flags';
import { assertBit } from './gates';
import { buildLogicUnit } from './logicUnit';
import { ALU_OPERATIONS, opcodeFor } from './opcodes';
import { buildResultSelect } from './resultSelect';
import { assertBitVector, resolveNets, rippleCarryAdder } from './rippleAdder';
import { buildShifter } from './shifter';
import type {
  AluBlock,
  AluOperation,
  AluOptions,
  AluResult,
  BitVector,
  Signal,
} from './types';

const DEFAULT_OPCODE_NETS: readonly string[] = ['OP[0]', 'OP[1]', 'OP[2]'];

/**
 * The 8-bit ALU.
 *
 *   A[7:0] ----+---------------------------+---> ripple-carry adder --+
 *   B[7:0] ----|--> XOR with sel_sub ------+                          |
 *              +---> logic unit (AND OR XOR NOT) ---------------------+
 *              +---> shifter (wiring: SHL, SHR) ----------------------+
 *   OP[2:0] --> decoder --> one-hot selects ----------------> result select (mux) --> result[7:0]
 *                                  |                                  |
 *                                  +--------------> flags <-----------+  --> C Z S V
 *
 * HOW IT WORKS. Real ALUs do not "decide" which unit to run. Every unit
 * computes on A and B all the time, in parallel, and a multiplexer picks
 * one answer. This function builds exactly that, as gates:
 *
 *   1. decoder          OP[2:0] -> one-hot select wires (16 gates)
 *   2. B conditioning   B XOR sel_sub: B for ADD, NOT B for SUB (8 gates)
 *   3. ripple adder     A + conditioned B + carry-in sel_sub (40 gates)
 *   4. logic unit       AND, OR, XOR, NOT of every bit (32 gates)
 *   5. shifter          A re-wired one place left/right (0 gates)
 *   6. result select    per-bit AND-OR multiplexer (104 gates)
 *   7. flags            C, Z, S, V from the final result and selects (15 gates)
 *
 * 215 gates in total. All inputs and outputs are LSB-first bit arrays, and
 * every wire is a named Signal, so the whole result is plain data.
 *
 * Operands for the operations (see ALU_OPERATION_INFO for details):
 *   ADD, SUB, AND, OR, XOR   use A and B
 *   NOT, SHL, SHR            use A only; B is ignored
 *
 * Opcodes (OP2 OP1 OP0): 000 ADD, 001 SUB, 010 AND, 011 OR,
 *                        100 XOR, 101 NOT, 110 SHL, 111 SHR.
 *
 * @param a       8 bits, LSB first
 * @param b       8 bits, LSB first
 * @param opcode  3 bits, LSB first: [OP0, OP1, OP2]  (use opcodeFor(name) to build it)
 */
export function alu(
  a: BitVector,
  b: BitVector,
  opcode: BitVector,
  options: AluOptions = {},
): AluResult {
  assertBitVector(a, 'alu input a');
  assertBitVector(b, 'alu input b');
  if (!Array.isArray(opcode) || opcode.length !== 3) {
    throw new RangeError('alu opcode must be an array of exactly 3 bits');
  }
  Array.from(opcode).forEach((bit, index) => assertBit(bit, `alu opcode[${index}]`));

  const id = options.id ?? 'alu';
  const aNets = resolveNets(options.nets?.a, 'A', 'options.nets.a');
  const bNets = resolveNets(options.nets?.b, 'B', 'options.nets.b');
  const opNets = options.nets?.opcode ?? DEFAULT_OPCODE_NETS;
  if (opNets.length !== 3) {
    throw new RangeError('options.nets.opcode must contain exactly 3 net names');
  }

  // Primary inputs: the only signals not produced by a gate.
  const inputsA: Signal[] = a.map((value, index) => ({ net: aNets[index], value }));
  const inputsB: Signal[] = b.map((value, index) => ({ net: bNets[index], value }));
  const inputsOp: Signal[] = opcode.map((value, index) => ({ net: opNets[index], value }));
  const zero: Signal = { net: options.nets?.zero ?? 'GND', value: 0 };

  // 1. Decoder
  const decoder = decodeOpcode(`${id}.dec`, inputsOp);
  const { selects, arith } = decoder;

  // 2. B conditioning (sel_sub plays the role of the SUB control wire)
  const conditioning = conditionB(id, inputsB, selects.SUB);

  // 3. Ripple-carry adder, carry-in = sel_sub (the "+1" of two's complement)
  const adder = rippleCarryAdder(
    inputsA.map((signal) => signal.value),
    conditioning.outputs.map((signal) => signal.value),
    selects.SUB.value,
    {
      id: `${id}.rca`,
      nets: {
        a: inputsA.map((signal) => signal.net),
        b: conditioning.outputs.map((signal) => signal.net),
        cin: selects.SUB.net,
      },
    },
  );

  // 4. Logic unit and 5. shifter (they read the primary inputs directly)
  const logic = buildLogicUnit(`${id}.logic`, inputsA, inputsB);
  const shift = buildShifter(inputsA, zero);

  // 6. Result select multiplexer
  const select = buildResultSelect(`${id}.mux`, {
    selects,
    arith,
    sum: adder.sum,
    and: logic.and,
    or: logic.or,
    xor: logic.xor,
    not: logic.not,
    shl: shift.left,
    shr: shift.right,
  });

  // 7. Flags, from the FINAL result and the select lines
  const flagLogic = computeAluFlags(`${id}.flag`, {
    result: select.result,
    carries: adder.carries,
    arith,
    shiftLeft: selects.SHL,
    shiftRight: selects.SHR,
    leftOut: shift.leftCarryOut,
    rightOut: shift.rightCarryOut,
  });

  // The operation that ran is READ from the decoder's one-hot wires.
  const active = ALU_OPERATIONS.filter((name) => selects[name].value === 1);
  if (active.length !== 1) {
    throw new Error(`Decoder produced ${active.length} active selects; expected exactly 1`);
  }

  // Blocks are listed in a valid evaluation order, so concatenating their
  // gates gives a topologically ordered list for the whole ALU.
  const blocks: AluBlock[] = [
    { id: `${id}.dec`, kind: 'decoder', name: 'Opcode decoder', gates: decoder.gates },
    {
      id: `${id}.bcond`,
      kind: 'operand-conditioner',
      name: 'B conditioning (B XOR SUB)',
      gates: conditioning.gates,
    },
    { id: `${id}.rca`, kind: 'ripple-adder', name: '8-bit ripple-carry adder', gates: adder.gates },
    { id: `${id}.logic`, kind: 'logic-unit', name: 'Logic unit', gates: logic.gates },
    { id: `${id}.shift`, kind: 'shifter', name: 'Shifter (wiring only)', gates: [] },
    { id: `${id}.mux`, kind: 'result-select', name: 'Result select (multiplexer)', gates: select.gates },
    { id: `${id}.flag`, kind: 'flags', name: 'Status flags', gates: flagLogic.gates },
  ];

  return {
    id,
    operation: active[0],
    inputs: { a: inputsA, b: inputsB, opcode: inputsOp, zero },
    selects,
    arithSelect: arith,
    result: select.result,
    flags: flagLogic.flags,
    units: {
      conditionedB: conditioning.outputs,
      adder,
      logic: { and: logic.and, or: logic.or, xor: logic.xor, not: logic.not },
      shift: {
        left: shift.left,
        right: shift.right,
        leftCarryOut: shift.leftCarryOut,
        rightCarryOut: shift.rightCarryOut,
      },
    },
    blocks,
    gates: blocks.flatMap((block) => block.gates),
  };
}

/**
 * Convenience wrapper: run an operation by name on two unsigned numbers
 * (0..255). The numbers and the operation name are converted to bits and
 * the opcode wires (an encoding step); everything after that is gates.
 */
export function aluUnsigned(a: number, b: number, operation: AluOperation): AluResult {
  return alu(numberToBits(a), numberToBits(b), opcodeFor(operation));
}
