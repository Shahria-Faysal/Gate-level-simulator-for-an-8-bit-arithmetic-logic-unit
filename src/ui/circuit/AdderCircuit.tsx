import './circuit.css';
import { useMemo, type KeyboardEvent } from 'react';
import type { AluResult, GateEvaluation, GateType, Signal } from '../../engine';
import {
  activeGateId,
  circuitSignalAt,
  gateStatus,
  nextGateId,
  type CircuitTimeline,
  type GateStatus,
} from '../../state/circuit';
import type { SignalState } from '../../state/timeline';
import {
  BADGES,
  GATE_H,
  GATE_ORIGIN,
  GATE_W,
  STAGE_H,
  STAGE_W,
  STAGE_WIRES,
  VIEW_HEIGHT,
  VIEW_WIDTH,
  carryLink,
  stageOrigin,
  subBusJunctions,
  subBusPaths,
  type Point,
  type WireDef,
} from './layout';
import { buildStageModels, type StageModel } from './model';
import { GATE_ROLES, STAGE_GATE_ROLES, type GateRoleKey } from './roles';

interface AdderCircuitProps {
  sim: AluResult;
  timeline: CircuitTimeline;
  tick: number;
  selectedGateId: string | null;
  onSelectGate: (gateId: string) => void;
}

type Focus = 'active' | 'selected';

const glyph = (state: SignalState) => (state === 'X' ? '\u00b7' : String(state));
const pathData = (points: readonly Point[]) =>
  points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');

/* ---------- gate symbols (ANSI shapes, 44 x 30, pins on the left edge at 8 and 22) ---------- */

interface Shape {
  readonly body: string;
  /** Extra back curve of the XOR symbol. */
  readonly arc: string | null;
  /** Short lead lines that join the input pins to a curved back edge. */
  readonly stubs: readonly string[];
  readonly labelX: number;
}

/** The adder uses only these three; a NOT symbol is not needed here. */
const SHAPES: Partial<Record<GateType, Shape>> = {
  AND: { body: 'M0,0 H26 A18,15 0 0 1 26,30 H0 Z', arc: null, stubs: [], labelX: 19 },
  OR: {
    body: 'M0,0 C15,0 36,4 44,15 C36,26 15,30 0,30 C7,21 7,9 0,0 Z',
    arc: null,
    stubs: ['M0,8 H4.2', 'M0,22 H4.2'],
    labelX: 23,
  },
  XOR: {
    body: 'M6,0 C19,0 37,4 44,15 C37,26 19,30 6,30 C13,21 13,9 6,0 Z',
    arc: 'M0,0 C7,9 7,21 0,30',
    stubs: ['M0,8 H4.2', 'M0,22 H4.2'],
    labelX: 26,
  },
};

interface GateViewProps {
  gate: GateEvaluation;
  role: GateRoleKey;
  status: GateStatus;
  out: SignalState;
  selected: boolean;
  onSelect: (gateId: string) => void;
}

function GateView({ gate, role, status, out, selected, onSelect }: GateViewProps) {
  const [x, y] = GATE_ORIGIN[role];
  const shape = SHAPES[gate.type];
  if (!shape) throw new Error(`The adder circuit has no symbol for ${gate.type} gates`);
  const executed = status === 'done' || status === 'active';
  const roleInfo = GATE_ROLES[role];
  const record = executed ? `${gate.inputs.map((pin) => pin.value).join(',')} \u2192 ${gate.output.value}` : null;
  const label = `${gate.gateId}: ${gate.type} gate, ${
    executed ? `evaluated, output ${gate.output.value}` : status === 'next' ? 'next to execute' : 'not evaluated yet'
  }`;

  const select = () => onSelect(gate.gateId);
  const onKeyDown = (event: KeyboardEvent<SVGGElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      select();
    }
  };

  return (
    <g
      className="gate"
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={-1}
      aria-label={label}
      aria-pressed={selected}
      data-testid={`gate-${gate.gateId}`}
      data-gate-id={gate.gateId}
      data-type={gate.type}
      data-role={role}
      data-status={status}
      data-out={out}
      data-selected={selected}
      onClick={select}
      onKeyDown={onKeyDown}
    >
      <title>{`${label}. ${roleInfo.equation}`}</title>
      <rect className="gate-hit" x={-8} y={-8} width={GATE_W + 16} height={GATE_H + 16} />
      <rect className="gate-focus" x={-6} y={-6} width={GATE_W + 12} height={GATE_H + 12} rx={3} />
      {shape.stubs.map((d) => (
        <path key={d} className="gate-stub" d={d} />
      ))}
      {shape.arc && <path className="gate-arc" d={shape.arc} />}
      <path className="gate-body" d={shape.body} />
      <text className="gate-type" x={shape.labelX} y={18.5}>
        {gate.type}
      </text>
      {record && (
        <text className="gate-eq" x={GATE_W / 2} y={role === 'xor_b' ? -5 : GATE_H + 11}>
          {record}
        </text>
      )}
    </g>
  );
}

/* ---------- wires and value badges ---------- */

interface WireViewProps {
  paths: readonly (readonly Point[])[];
  junctions?: readonly Point[];
  state: SignalState;
  carry?: boolean;
  focus?: Focus;
  testId: string;
  net: string;
}

function WireView({ paths, junctions = [], state, carry = false, focus, testId, net }: WireViewProps) {
  return (
    <g data-testid={testId} data-net={net} data-state={state} data-carry={carry}>
      {focus && paths.map((points, i) => <path key={`h${i}`} className="wire-halo" data-focus={focus} d={pathData(points)} />)}
      {paths.map((points, i) => (
        <path key={i} className="wire" data-state={state} data-carry={carry} d={pathData(points)} />
      ))}
      {junctions.map(([x, y]) => (
        <circle key={`${x}-${y}`} className="junction" data-state={state} cx={x} cy={y} r={2.5} />
      ))}
    </g>
  );
}

interface BadgeViewProps {
  at: Point;
  state: SignalState;
  testId: string;
  title: string;
}

function BadgeView({ at, state, testId, title }: BadgeViewProps) {
  return (
    <g data-testid={testId} data-bit={state}>
      <title>{title}</title>
      <circle className="badge" data-state={state} cx={at[0]} cy={at[1]} r={6.5} />
      <text className="badge-text" data-state={state} x={at[0]} y={at[1] + 3.2}>
        {glyph(state)}
      </text>
    </g>
  );
}

/* ---------- one bit: conditioning gate plus a full adder ---------- */

interface StageViewProps {
  model: StageModel;
  timeline: CircuitTimeline;
  tick: number;
  focus: ReadonlyMap<string, Focus>;
  selectedGateId: string | null;
  onSelectGate: (gateId: string) => void;
}

function StageView({ model, timeline, tick, focus, selectedGateId, onSelectGate }: StageViewProps) {
  const { bit, gates, signals } = model;
  const [sx, sy] = stageOrigin(bit);
  const at = (signal: Signal) => circuitSignalAt(timeline, tick, signal);
  const statuses = STAGE_GATE_ROLES.map((role) => gateStatus(timeline, tick, gates[role].gateId)!);
  const stageStatus = statuses.some((s) => s === 'active')
    ? 'active'
    : statuses.every((s) => s === 'done')
      ? 'done'
      : 'pending';
  const conditionerActive = gateStatus(timeline, tick, gates.xor_b.gateId) === 'active';
  const outlined = stageStatus === 'active' || conditionerActive ? 'active' : stageStatus;

  const wireLabel = (key: WireDef['key']) => {
    switch (key) {
      case 'B': return `B${bit}`;
      case 'a': return `A${bit}`;
      case 'bcond': return `b\u2032${bit}`;
      case 'cin': return bit === 0 ? 'c0 (SUB)' : `c${bit}`;
      default: return key;
    }
  };

  return (
    <g transform={`translate(${sx} ${sy})`} data-testid={`stage-${bit}`} data-status={outlined}>
      <rect className="stage" data-status={outlined} x={0} y={0} width={STAGE_W} height={STAGE_H} rx={3} />
      <circle className="stage-dot" data-status={outlined} cx={12} cy={10.5} r={3.5} />
      <text className="stage-title" x={22} y={14.5}>
        {`Full adder ${bit}`}
      </text>
      <text className="stage-note" x={STAGE_W - 8} y={14} textAnchor="end">
        {`bit ${bit}${bit === 0 ? ' (least significant)' : bit === 7 ? ' (most significant)' : ''}`}
      </text>
      <text className="sig-name" x={106} y={40}>
        {"b\u2032 = B xor SUB"}
      </text>

      {STAGE_WIRES.map((def) => {
        const signal = signals[def.key];
        return (
          <WireView
            key={def.key}
            testId={`wire-${bit}-${def.key}`}
            net={signal.net}
            paths={def.paths}
            junctions={def.junctions}
            state={at(signal)}
            carry={def.carry}
            focus={focus.get(signal.net)}
          />
        );
      })}

      {(['xor_b', ...STAGE_GATE_ROLES] as GateRoleKey[]).map((role) => {
        const gate = gates[role];
        return (
          <GateView
            key={role}
            gate={gate}
            role={role}
            status={gateStatus(timeline, tick, gate.gateId)!}
            out={at(gate.output)}
            selected={selectedGateId === gate.gateId}
            onSelect={onSelectGate}
          />
        );
      })}

      <text className="sig-name" x={279} y={113.5}>
        {`S${bit}`}
      </text>

      {BADGES.map((badge) => (
        <g key={badge.wire}>
          <text className="sig-name" x={badge.labelAt[0]} y={badge.labelAt[1]} textAnchor={badge.anchor}>
            {wireLabel(badge.wire)}
          </text>
          <BadgeView
            at={badge.at}
            state={at(signals[badge.wire])}
            testId={`value-${bit}-${badge.wire}`}
            title={`${signals[badge.wire].net}`}
          />
        </g>
      ))}
    </g>
  );
}

/* ---------- the whole circuit ---------- */

export function AdderCircuit({ sim, timeline, tick, selectedGateId, onSelectGate }: AdderCircuitProps) {
  const models = useMemo(() => buildStageModels(sim), [sim]);
  const at = (signal: Signal) => circuitSignalAt(timeline, tick, signal);

  // Which wires to emphasise: the output of the gate the latest event executed,
  // and every wire attached to the gate the user is inspecting.
  const focus = new Map<string, Focus>();
  const selectedIndex = selectedGateId ? timeline.eventIndex.get(selectedGateId) : undefined;
  if (selectedIndex !== undefined) {
    const selected = timeline.events[selectedIndex];
    for (const pin of selected.inputs) focus.set(pin.net, 'selected');
    focus.set(selected.output.net, 'selected');
  }
  const activeId = activeGateId(timeline, tick);
  if (activeId !== null) {
    focus.set(timeline.events[timeline.eventIndex.get(activeId)!].output.net, 'active');
  }

  const subSignal = models[0].signals.sub;
  const subState = at(subSignal);
  const next = nextGateId(timeline, tick);
  const summary = activeId
    ? `Gate-level ripple-carry adder. Latest event executed ${activeId}.${next ? ` Next: ${next}.` : ' All gates executed.'}`
    : 'Gate-level ripple-carry adder. No gate executed yet.';

  return (
    <div className="overflow-x-auto pb-1">
      <svg
        className="circuit h-auto w-full min-w-[1100px]"
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        role="group"
        aria-label={summary}
        data-testid="adder-circuit"
      >
        {models.map((model) => (
          <StageView
            key={model.bit}
            model={model}
            timeline={timeline}
            tick={tick}
            focus={focus}
            selectedGateId={selectedGateId}
            onSelectGate={onSelectGate}
          />
        ))}

        {/* SUB control line: terminal, trunk, one bus per row, tap into carry-in of bit 0 (drawn over the stages so the taps connect) */}
        <WireView
          testId="wire-sub-bus"
          net={subSignal.net}
          paths={subBusPaths()}
          junctions={subBusJunctions()}
          state={subState}
          focus={focus.get(subSignal.net)}
        />
        <BadgeView at={[8, 12]} state={subState} testId="value-sub" title={subSignal.net} />
        <text className="terminal-label" x={22} y={16}>
          SUB, from the opcode decoder
        </text>

        {/* carry wires between the stages */}
        {models.map((model) => {
          const link = carryLink(model.bit);
          const signal = model.signals.cout;
          const state = at(signal);
          return (
            <g key={model.bit}>
              <WireView
                testId={`carry-link-${model.bit}`}
                net={signal.net}
                paths={link.paths}
                state={state}
                carry
                focus={focus.get(signal.net)}
              />
              <text className="sig-name" x={link.labelAt[0]} y={link.labelAt[1]} textAnchor="middle">
                {`c${model.bit + 1}`}
              </text>
              <BadgeView
                at={link.badge}
                state={state}
                testId={`value-carry-${model.bit + 1}`}
                title={`Carry c${model.bit + 1}: ${signal.net}`}
              />
              {link.caption && (
                <text className="caption" x={link.caption.at[0]} y={link.caption.at[1]} textAnchor={link.caption.anchor}>
                  {link.caption.text}
                </text>
              )}
            </g>
          );
        })}

      </svg>
    </div>
  );
}
