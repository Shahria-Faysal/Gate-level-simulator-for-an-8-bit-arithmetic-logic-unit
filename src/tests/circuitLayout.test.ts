import { describe, expect, it } from 'vitest';
import { ALU_OPERATIONS, aluUnsigned } from '../engine';
import {
  BADGES,
  CARRY_Y,
  GATE_H,
  GATE_ORIGIN,
  GATE_W,
  STAGES_PER_ROW,
  STAGE_H,
  STAGE_W,
  STAGE_WIRES,
  VIEW_HEIGHT,
  VIEW_WIDTH,
  carryLink,
  inputPin,
  outputPin,
  stageOrigin,
  type Point,
  type WireDef,
} from '../ui/circuit/layout';
import { buildStageModels } from '../ui/circuit/model';
import { GATE_ROLES, STAGE_GATE_ROLES, parseGateId, type GateRoleKey } from '../ui/circuit/roles';

const ALL_ROLES = Object.keys(GATE_ROLES) as GateRoleKey[];
const same = (p: Point, q: Point) => p[0] === q[0] && p[1] === q[1];
const endpoints = (def: WireDef) => def.paths.flatMap((path) => [path[0], path[path.length - 1]]);

function onSegment(point: Point, a: Point, b: Point): boolean {
  const [x, y] = point;
  return x >= Math.min(a[0], b[0]) && x <= Math.max(a[0], b[0]) && y >= Math.min(a[1], b[1]) && y <= Math.max(a[1], b[1]);
}
const onWire = (point: Point, def: WireDef) =>
  def.paths.some((path) => path.slice(1).some((next, i) => onSegment(point, path[i], next)));

describe('every segment is horizontal or vertical', () => {
  it('uses only orthogonal wires', () => {
    for (const def of STAGE_WIRES) {
      for (const path of def.paths) {
        path.slice(1).forEach((next, i) => {
          const prev = path[i];
          expect(prev[0] === next[0] || prev[1] === next[1], `${def.key}: ${prev} to ${next}`).toBe(true);
        });
      }
    }
  });
});

describe('the drawing matches the pins', () => {
  it('every wire reaches the pin of every gate it feeds', () => {
    for (const def of STAGE_WIRES) {
      for (const sink of def.sinks) {
        const pin = inputPin(sink.gate, sink.pin);
        expect(endpoints(def).some((p) => same(p, pin)), `${def.key} -> ${sink.gate}.${sink.pin}`).toBe(true);
      }
    }
  });

  it('every gate-driven wire starts at its gate output pin', () => {
    for (const def of STAGE_WIRES) {
      if ('gate' in def.source) {
        const pin = outputPin(def.source.gate);
        expect(def.paths.some((path) => same(path[0], pin)), def.key).toBe(true);
      }
    }
  });

  it('each gate input pin is fed by exactly one wire, and each gate output drives exactly one wire', () => {
    for (const role of ALL_ROLES) {
      for (const pin of [0, 1] as const) {
        const feeders = STAGE_WIRES.filter((w) => w.sinks.some((s) => s.gate === role && s.pin === pin));
        expect(feeders, `${role}.${pin}`).toHaveLength(1);
      }
      const drivers = STAGE_WIRES.filter((w) => 'gate' in w.source && w.source.gate === role);
      expect(drivers, role).toHaveLength(1);
    }
  });

  it('junction dots and value badges sit on the wires they belong to', () => {
    for (const def of STAGE_WIRES) {
      for (const dot of def.junctions) expect(onWire(dot, def), `${def.key} junction ${dot}`).toBe(true);
    }
    for (const badge of BADGES) {
      const def = STAGE_WIRES.find((w) => w.key === badge.wire)!;
      expect(onWire(badge.at, def), `badge ${badge.wire}`).toBe(true);
    }
  });
});

describe('the drawing stays inside the stage and clear of the gates', () => {
  it('all points are inside the stage cell', () => {
    for (const def of STAGE_WIRES) {
      for (const [x, y] of def.paths.flat()) {
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(STAGE_W);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(STAGE_H);
      }
    }
    for (const role of ALL_ROLES) {
      const [x, y] = GATE_ORIGIN[role];
      expect(x + GATE_W).toBeLessThanOrEqual(STAGE_W);
      expect(y + GATE_H).toBeLessThanOrEqual(STAGE_H);
    }
  });

  it('no two gates overlap', () => {
    for (const a of ALL_ROLES) {
      for (const b of ALL_ROLES) {
        if (a >= b) continue;
        const [ax, ay] = GATE_ORIGIN[a];
        const [bx, by] = GATE_ORIGIN[b];
        const overlap = ax < bx + GATE_W && bx < ax + GATE_W && ay < by + GATE_H && by < ay + GATE_H;
        expect(overlap, `${a} overlaps ${b}`).toBe(false);
      }
    }
  });

  it('no wire passes through the body of a gate', () => {
    for (const def of STAGE_WIRES) {
      for (const path of def.paths) {
        path.slice(1).forEach((next, i) => {
          const prev = path[i];
          for (const role of ALL_ROLES) {
            const [gx, gy] = GATE_ORIGIN[role];
            const insideX = (x: number) => x > gx && x < gx + GATE_W;
            const insideY = (y: number) => y > gy && y < gy + GATE_H;
            const horizontal = prev[1] === next[1];
            const crosses = horizontal
              ? insideY(prev[1]) && Math.max(prev[0], next[0]) > gx && Math.min(prev[0], next[0]) < gx + GATE_W
              : insideX(prev[0]) && Math.max(prev[1], next[1]) > gy && Math.min(prev[1], next[1]) < gy + GATE_H;
            expect(crosses, `${def.key} ${prev}->${next} crosses ${role}`).toBe(false);
          }
        });
      }
    }
  });
});

describe('the drawing matches the engine netlist', () => {
  for (const op of ['ADD', 'SUB'] as const) {
    const sim = aluUnsigned(200, 77, op);
    const models = buildStageModels(sim);

    it(`${op}: eight stages, each with 2 XOR, 2 AND and 1 OR full-adder gates plus one conditioning XOR`, () => {
      expect(models).toHaveLength(8);
      for (const model of models) {
        const fa = STAGE_GATE_ROLES.map((role) => model.gates[role].type);
        expect(fa.filter((t) => t === 'XOR')).toHaveLength(2);
        expect(fa.filter((t) => t === 'AND')).toHaveLength(2);
        expect(fa.filter((t) => t === 'OR')).toHaveLength(1);
        expect(model.gates.xor_b.type).toBe('XOR');
        for (const role of ALL_ROLES) {
          expect(model.gates[role].type).toBe(GATE_ROLES[role].type);
          expect(parseGateId(model.gates[role].gateId)).toEqual({ role, bit: model.bit });
        }
      }
    });

    it(`${op}: every wire is drawn into the pins the engine wired it to`, () => {
      for (const model of models) {
        for (const def of STAGE_WIRES) {
          const net = model.signals[def.key].net;
          for (const sink of def.sinks) {
            expect(model.gates[sink.gate].inputs[sink.pin].net, `bit ${model.bit} ${def.key}`).toBe(net);
          }
          if ('gate' in def.source) {
            expect(model.gates[def.source.gate].output.net, `bit ${model.bit} ${def.key} source`).toBe(net);
          }
        }
      }
    });

    it(`${op}: the carry out of each stage is the carry in of the next (same wire)`, () => {
      models.slice(1).forEach((model, i) => {
        expect(model.signals.cin.net).toBe(models[i].signals.cout.net);
        expect(model.signals.cin.value).toBe(models[i].signals.cout.value);
      });
      expect(models[0].signals.cin.net).toBe(sim.selects.SUB.net);
    });

    it(`${op}: all eight conditioning gates read the same SUB wire`, () => {
      for (const model of models) expect(model.signals.sub.net).toBe(sim.selects.SUB.net);
    });
  }

  it('the wire definitions use exactly the engine signals (same objects, not copies)', () => {
    const sim = aluUnsigned(13, 5, 'ADD');
    const stage = sim.units.adder.stages[3];
    const model = buildStageModels(sim)[3];
    expect(model.signals.p).toBe(stage.p);
    expect(model.signals.g).toBe(stage.g);
    expect(model.signals.h).toBe(stage.h);
    expect(model.signals.sum).toBe(stage.sum);
    expect(model.signals.cout).toBe(stage.cout);
    expect(model.signals.a).toBe(stage.inputs.a);
  });

  it('works for every operation', () => {
    for (const op of ALU_OPERATIONS) expect(buildStageModels(aluUnsigned(1, 2, op))).toHaveLength(8);
  });
});

describe('stage placement', () => {
  it('lays the eight stages out in two rows of four inside the view', () => {
    const origins = Array.from({ length: 8 }, (_u, bit) => stageOrigin(bit));
    expect(STAGES_PER_ROW).toBe(4);
    for (const [x, y] of origins) {
      expect(x + STAGE_W).toBeLessThanOrEqual(VIEW_WIDTH);
      expect(y + STAGE_H).toBeLessThanOrEqual(VIEW_HEIGHT);
    }
    expect(new Set(origins.map((o) => o[1])).size).toBe(2);
    for (let i = 0; i < 8; i += 1) {
      for (let j = i + 1; j < 8; j += 1) {
        const [ax, ay] = origins[i];
        const [bx, by] = origins[j];
        const overlap = ax < bx + STAGE_W && bx < ax + STAGE_W && ay < by + STAGE_H && by < ay + STAGE_H;
        expect(overlap, `stage ${i} overlaps stage ${j}`).toBe(false);
      }
    }
  });

  it('each carry link starts where the stage cout wire ends and ends where the next cin wire begins', () => {
    const coutEnd = STAGE_WIRES.find((w) => w.key === 'cout')!.paths[0].at(-1)!;
    const cinStart = STAGE_WIRES.find((w) => w.key === 'cin')!.paths[0][0];
    for (let bit = 0; bit < 7; bit += 1) {
      const [sx, sy] = stageOrigin(bit);
      const [nx, ny] = stageOrigin(bit + 1);
      const path = carryLink(bit).paths[0];
      expect(path[0]).toEqual([sx + coutEnd[0], sy + coutEnd[1]]);
      expect(path.at(-1)).toEqual([nx + cinStart[0], ny + cinStart[1]]);
    }
    expect(coutEnd[1]).toBe(CARRY_Y);
    expect(cinStart[1]).toBe(CARRY_Y);
  });

  it('the last carry leaves the adder inside the view', () => {
    const exit = carryLink(7).paths[0].at(-1)!;
    expect(exit[0]).toBeLessThanOrEqual(VIEW_WIDTH);
  });
});
