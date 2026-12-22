import type { AluOperation, Bit, FlagName } from './types';

/** Joins pieces of documentation text (keeps long strings readable without the + operator). */
const joinText = (...parts: string[]): string => parts.join('');

/** The eight operations, in opcode order (000 .. 111). */
export const ALU_OPERATIONS: readonly AluOperation[] = [
  'ADD',
  'SUB',
  'AND',
  'OR',
  'XOR',
  'NOT',
  'SHL',
  'SHR',
];

export type AluCategory = 'arithmetic' | 'logical' | 'shift';

export interface AluOperationInfo {
  readonly name: AluOperation;
  readonly category: AluCategory;
  /** Opcode as wires, LSB first: [OP0, OP1, OP2]. */
  readonly opcode: readonly [Bit, Bit, Bit];
  /** Opcode as text, MSB first ("OP2 OP1 OP0"), for display. */
  readonly opcodeText: string;
  /** False for NOT, SHL and SHR: operand B is ignored. */
  readonly usesB: boolean;
  /** Flags with a defined meaning for this operation. The others are always 0. */
  readonly meaningfulFlags: readonly FlagName[];
  /** One-line description for a UI label. */
  readonly summary: string;
  /** How the operation is carried out by the circuit, for documentation and tooltips. */
  readonly howItWorks: string;
}

/**
 * Documentation of every operation, as data.
 *
 * The decoder decides which operation runs from the three opcode wires; this
 * table is only the human-readable description of that mapping, used for the
 * UI, tooltips and the project report.
 */
export const ALU_OPERATION_INFO: Readonly<Record<AluOperation, AluOperationInfo>> = {
  ADD: {
    name: 'ADD',
    category: 'arithmetic',
    opcode: [0, 0, 0],
    opcodeText: '000',
    usesB: true,
    meaningfulFlags: ['carry', 'zero', 'sign', 'overflow'],
    summary: 'A plus B',
    howItWorks: joinText(
      'The ripple-carry adder adds A and B with carry-in 0. C is the carry out of bit 7 ',
      '(the unsigned result did not fit in 8 bits). V is signed overflow: the carry into ',
      'bit 7 differs from the carry out of bit 7.',
    ),
  },
  SUB: {
    name: 'SUB',
    category: 'arithmetic',
    opcode: [1, 0, 0],
    opcodeText: '001',
    usesB: true,
    meaningfulFlags: ['carry', 'zero', 'sign', 'overflow'],
    summary: 'A minus B',
    howItWorks: joinText(
      "Two's complement through the same adder: A + NOT B + 1. XOR gates invert B and the ",
      'carry-in is 1. C = 1 means NO borrow (A >= B unsigned); C = 0 means a borrow occurred. ',
      'V is signed overflow, computed exactly as for ADD.',
    ),
  },
  AND: {
    name: 'AND',
    category: 'logical',
    opcode: [0, 1, 0],
    opcodeText: '010',
    usesB: true,
    meaningfulFlags: ['zero', 'sign'],
    summary: 'A AND B, bit by bit',
    howItWorks: 'Eight AND gates: result[i] = A[i] AND B[i]. C and V are cleared to 0.',
  },
  OR: {
    name: 'OR',
    category: 'logical',
    opcode: [1, 1, 0],
    opcodeText: '011',
    usesB: true,
    meaningfulFlags: ['zero', 'sign'],
    summary: 'A OR B, bit by bit',
    howItWorks: 'Eight OR gates: result[i] = A[i] OR B[i]. C and V are cleared to 0.',
  },
  XOR: {
    name: 'XOR',
    category: 'logical',
    opcode: [0, 0, 1],
    opcodeText: '100',
    usesB: true,
    meaningfulFlags: ['zero', 'sign'],
    summary: 'A XOR B, bit by bit',
    howItWorks: 'Eight XOR gates: result[i] = A[i] XOR B[i]. C and V are cleared to 0.',
  },
  NOT: {
    name: 'NOT',
    category: 'logical',
    opcode: [1, 0, 1],
    opcodeText: '101',
    usesB: false,
    meaningfulFlags: ['zero', 'sign'],
    summary: 'NOT A (every bit inverted)',
    howItWorks:
      'Eight NOT gates: result[i] = NOT A[i]. Operand B is ignored. C and V are cleared to 0.',
  },
  SHL: {
    name: 'SHL',
    category: 'shift',
    opcode: [0, 1, 1],
    opcodeText: '110',
    usesB: false,
    meaningfulFlags: ['carry', 'zero', 'sign'],
    summary: 'Logical shift left by 1',
    howItWorks: joinText(
      'Pure wiring, no gates: result[i] = A[i-1] and result[0] = 0. C is the bit shifted ',
      'out of the top (the old A[7]). Operand B is ignored. V is cleared to 0.',
    ),
  },
  SHR: {
    name: 'SHR',
    category: 'shift',
    opcode: [1, 1, 1],
    opcodeText: '111',
    usesB: false,
    meaningfulFlags: ['carry', 'zero', 'sign'],
    summary: 'Logical shift right by 1',
    howItWorks: joinText(
      'Pure wiring, no gates: result[i] = A[i+1] and result[7] = 0 (a logical shift always ',
      'fills with 0, so S is always 0). C is the bit shifted out of the bottom (the old ',
      'A[0]). Operand B is ignored. V is cleared to 0.',
    ),
  },
};

/** The three opcode bits (LSB first) that select an operation. A fresh array each call. */
export function opcodeFor(operation: AluOperation): Bit[] {
  const info = ALU_OPERATION_INFO[operation];
  if (info === undefined) {
    throw new RangeError(`Unknown ALU operation: ${String(operation)}`);
  }
  return [...info.opcode];
}
