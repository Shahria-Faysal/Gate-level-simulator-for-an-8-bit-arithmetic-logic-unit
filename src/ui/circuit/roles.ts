import type { GateType } from '../../engine';

/**
 * The six gate roles that appear in the adder circuit. Each full adder has
 * the five roles xor_p, and_g, xor_sum, and_h and or_cout; each bit also has
 * one xor_b gate that conditions operand B (B xor SUB).
 *
 * This file only DESCRIBES the roles (names, equations). It never computes a
 * signal value.
 */
export type GateRoleKey = 'xor_b' | 'xor_p' | 'and_g' | 'xor_sum' | 'and_h' | 'or_cout';

export interface GateRole {
  readonly key: GateRoleKey;
  readonly type: GateType;
  readonly title: string;
  readonly equation: string;
  /** Names of the two input pins, in pin order. */
  readonly inputNames: readonly [string, string];
  readonly outputName: string;
}

export const GATE_ROLES: Readonly<Record<GateRoleKey, GateRole>> = {
  xor_b: {
    key: 'xor_b',
    type: 'XOR',
    title: 'Operand B conditioning',
    equation: "b\u2032 = B xor SUB",
    inputNames: ['B', 'SUB'],
    outputName: "b\u2032",
  },
  xor_p: {
    key: 'xor_p',
    type: 'XOR',
    title: 'Propagate',
    equation: "p = a xor b\u2032",
    inputNames: ['a', "b\u2032"],
    outputName: 'p',
  },
  and_g: {
    key: 'and_g',
    type: 'AND',
    title: 'Generate',
    equation: "g = a and b\u2032",
    inputNames: ['a', "b\u2032"],
    outputName: 'g',
  },
  xor_sum: {
    key: 'xor_sum',
    type: 'XOR',
    title: 'Sum',
    equation: 'sum = p xor cin',
    inputNames: ['p', 'cin'],
    outputName: 'sum',
  },
  and_h: {
    key: 'and_h',
    type: 'AND',
    title: 'Propagated carry',
    equation: 'h = p and cin',
    inputNames: ['p', 'cin'],
    outputName: 'h',
  },
  or_cout: {
    key: 'or_cout',
    type: 'OR',
    title: 'Carry out',
    equation: 'cout = g or h',
    inputNames: ['g', 'h'],
    outputName: 'cout',
  },
};

export const STAGE_GATE_ROLES: readonly GateRoleKey[] = ['xor_p', 'and_g', 'xor_sum', 'and_h', 'or_cout'];

/** Works out which role and bit a gate id stands for, e.g. "alu.rca.fa3.and_h" -> and_h, bit 3. */
export function parseGateId(gateId: string): { role: GateRoleKey; bit: number } | null {
  const stage = /(?:^|\.)fa(\d+)\.(xor_p|and_g|xor_sum|and_h|or_cout)$/.exec(gateId);
  if (stage) return { role: stage[2] as GateRoleKey, bit: Number(stage[1]) };
  const conditioner = /(?:^|\.)xor_b(\d+)$/.exec(gateId);
  if (conditioner) return { role: 'xor_b', bit: Number(conditioner[1]) };
  return null;
}
