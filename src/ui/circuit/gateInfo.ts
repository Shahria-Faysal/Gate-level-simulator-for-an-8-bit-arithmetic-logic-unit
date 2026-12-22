import { evaluateGate, type Bit, type GateType } from '../../engine';
import {
  circuitSignalAt,
  gateStatus,
  type CircuitTimeline,
  type GateStatus,
} from '../../state/circuit';
import type { SignalState } from '../../state/timeline';
import { GATE_ROLES, parseGateId, type GateRole } from './roles';

export interface InspectedInput {
  readonly name: string;
  readonly net: string;
  readonly value: SignalState;
  /** Where the wire comes from: a register bit, the decoder, or another gate. */
  readonly source: string;
  /** Id of the gate that drives this wire, or null when it is a circuit input. */
  readonly sourceGate: string | null;
}

export interface InspectedOutput {
  readonly name: string;
  readonly net: string;
  readonly value: SignalState;
  /** Gates that read this wire. Empty when it leaves the adder. */
  readonly feeds: readonly string[];
}

export interface TruthRow {
  readonly inputs: readonly Bit[];
  readonly output: Bit;
  /** True for the row this gate actually evaluated. */
  readonly current: boolean;
}

export interface GateInspection {
  readonly gateId: string;
  readonly type: GateType;
  readonly role: GateRole;
  readonly bit: number;
  /** 1-based position among the circuit's events. */
  readonly eventNumber: number;
  readonly total: number;
  readonly status: GateStatus;
  /** True once the gate's output is visible. */
  readonly evaluated: boolean;
  readonly inputs: readonly InspectedInput[];
  readonly output: InspectedOutput;
  readonly truthTable: readonly TruthRow[];
  /** The engine's record of the evaluation, e.g. "AND(1,1) = 1"; null until executed. */
  readonly record: string | null;
}

const COMBINATIONS: Readonly<Record<number, readonly (readonly Bit[])[]>> = {
  1: [[0], [1]],
  2: [[0, 0], [0, 1], [1, 0], [1, 1]],
};

const STATUS_TEXT: Readonly<Record<GateStatus, string>> = {
  pending: 'Not evaluated yet',
  next: 'Next gate to execute',
  active: 'Executed by the latest event',
  done: 'Evaluated',
};

export const statusText = (status: GateStatus): string => STATUS_TEXT[status];

/**
 * Everything the gate inspector shows about one gate at the current tick.
 * Values come from the engine's records through circuitSignalAt; the truth
 * table is the engine's own gate function applied to each input combination.
 */
export function inspectGate(
  timeline: CircuitTimeline,
  tick: number,
  gateId: string,
): GateInspection | null {
  const index = timeline.eventIndex.get(gateId);
  const parsed = parseGateId(gateId);
  if (index === undefined || parsed === null) return null;

  const gate = timeline.events[index];
  const role = GATE_ROLES[parsed.role];
  const status = gateStatus(timeline, tick, gateId)!;
  const evaluated = status === 'done' || status === 'active';

  const describeSource = (net: string): string => {
    const driver = timeline.drivers.get(net);
    if (driver) return `output of ${driver}`;
    return timeline.inputLabels.get(net) ?? 'circuit input';
  };

  const recorded = gate.inputs.map((pin) => pin.value);
  const truthTable: TruthRow[] = (COMBINATIONS[gate.inputs.length] ?? []).map((combo) => ({
    inputs: combo,
    output: evaluateGate(gate.type, combo),
    current: evaluated && combo.every((bit, i) => bit === recorded[i]),
  }));

  return {
    gateId,
    type: gate.type,
    role,
    bit: parsed.bit,
    eventNumber: index + 1,
    total: timeline.total,
    status,
    evaluated,
    inputs: gate.inputs.map((pin, i) => ({
      name: role.inputNames[i],
      net: pin.net,
      value: circuitSignalAt(timeline, tick, pin),
      source: describeSource(pin.net),
      sourceGate: timeline.drivers.get(pin.net) ?? null,
    })),
    output: {
      name: role.outputName,
      net: gate.output.net,
      value: circuitSignalAt(timeline, tick, gate.output),
      feeds: timeline.consumers.get(gate.output.net) ?? [],
    },
    truthTable,
    record: evaluated ? `${gate.type}(${recorded.join(',')}) = ${gate.output.value}` : null,
  };
}
