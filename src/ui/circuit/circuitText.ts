import { bitsToBinaryString, signalValues, type AluResult } from '../../engine';
import { activeGateId, nextGateId, type CircuitTimeline } from '../../state/circuit';

/** One sentence describing the latest event, read from the engine's record of that gate. */
export function describeCircuitProgress(sim: AluResult, timeline: CircuitTimeline, tick: number): string {
  if (tick <= 0) {
    return (
      `Ready. ${timeline.total} gates will be executed one at a time: the eight B-conditioning gates first, ` +
      'then the five gates of each full adder from bit 0 to bit 7.'
    );
  }

  const activeId = activeGateId(timeline, tick);
  const nextId = nextGateId(timeline, tick);
  if (activeId === null) return 'Running.';

  if (nextId === null) {
    const sum = bitsToBinaryString(signalValues(sim.units.adder.sum));
    const carryOut = sim.units.adder.carryOut.value;
    return `Complete: all ${timeline.total} gates executed. Sum ${sum}, carry out ${carryOut}.`;
  }

  const gate = timeline.events[tick - 1];
  const inputs = gate.inputs.map((pin) => pin.value).join(',');
  return `Event ${tick} of ${timeline.total}: ${gate.gateId} computed ${gate.type}(${inputs}) = ${gate.output.value}. Next: ${nextId}.`;
}

/** Says whether the multiplexer actually uses this adder for the chosen operation. */
export function describeAdderUse(sim: AluResult): string {
  return sim.arithSelect.value === 1
    ? `The multiplexer takes this adder's sum for ${sim.operation}.`
    : `This adder runs on every operation, but for ${sim.operation} the multiplexer selects another unit.`;
}
