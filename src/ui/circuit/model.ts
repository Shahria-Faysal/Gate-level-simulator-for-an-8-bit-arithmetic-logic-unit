import type { AluResult, GateEvaluation, Signal } from '../../engine';
import type { WireKey } from './layout';
import { GATE_ROLES, STAGE_GATE_ROLES, parseGateId, type GateRoleKey } from './roles';

/**
 * Everything the drawing of one bit needs, taken straight from the engine's
 * result: the six gate evaluations and the engine's own Signal for each wire.
 * Nothing is derived by calculation, so the picture can only show what the
 * engine produced.
 */
export interface StageModel {
  readonly bit: number;
  readonly gates: Readonly<Record<GateRoleKey, GateEvaluation>>;
  readonly signals: Readonly<Record<WireKey, Signal>>;
}

export function buildStageModels(sim: AluResult): StageModel[] {
  const conditioning = sim.blocks.find((block) => block.kind === 'operand-conditioner');
  if (!conditioning) throw new Error('The ALU result has no operand-conditioner block');

  return sim.units.adder.stages.map((stage, bit) => {
    const gates: Partial<Record<GateRoleKey, GateEvaluation>> = { xor_b: conditioning.gates[bit] };
    for (const gate of stage.gates) {
      const parsed = parseGateId(gate.gateId);
      if (parsed) gates[parsed.role] = gate;
    }
    for (const role of [...STAGE_GATE_ROLES, 'xor_b' as const]) {
      if (!gates[role]) throw new Error(`Bit ${bit} is missing its ${GATE_ROLES[role].title} gate`);
    }
    const complete = gates as Record<GateRoleKey, GateEvaluation>;
    const conditioner = complete.xor_b;

    return {
      bit,
      gates: complete,
      signals: {
        B: conditioner.inputs[0],
        sub: conditioner.inputs[1],
        bcond: conditioner.output,
        a: stage.inputs.a,
        p: stage.p,
        g: stage.g,
        h: stage.h,
        cin: stage.inputs.cin,
        sum: stage.sum,
        cout: stage.cout,
      },
    };
  });
}
