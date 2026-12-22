export * from './types';
export { GATE_ARITY, isBit, assertBit, and, or, xor, not, evaluateGate, traceGate } from './gates';
export { halfAdder, fullAdder } from './adders';
export { rippleCarryAdder } from './rippleAdder';
export { addSub, addSubUnsigned, conditionB } from './addSub';
export { computeFlags, computeBorrow, computeZero, computeAluFlags } from './flags';
export {
  WIDTH,
  MAX_UNSIGNED,
  numberToBits,
  bitsToUnsigned,
  bitsToSigned,
  bitsToBinaryString,
  signalValues,
  isUnsigned8,
} from './encoding';
export { alu, aluUnsigned } from './alu';
export { decodeOpcode } from './decoder';
export { buildLogicUnit } from './logicUnit';
export { buildShifter } from './shifter';
export { buildResultSelect } from './resultSelect';
export { ALU_OPERATIONS, ALU_OPERATION_INFO, opcodeFor } from './opcodes';
export type { AluCategory, AluOperationInfo } from './opcodes';
