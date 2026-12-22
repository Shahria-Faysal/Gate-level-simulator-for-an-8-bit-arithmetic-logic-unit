import './diagram.css';
import {
  ALU_OPERATIONS,
  ALU_OPERATION_INFO,
  type AluOperation,
  type AluResult,
  type Signal,
} from '../../engine';
import { signalAt, stageStatus, type SignalState, type StageId, type Timeline } from '../../state/timeline';
import { BitStrip, Block, Junction, Lamp, Marker, Wire, CELL_HEIGHT, stripWidth, type Tone } from './primitives';

interface AluDiagramProps {
  sim: AluResult;
  timeline: Timeline;
  tick: number;
  playing: boolean;
}

/* ---------- geometry (viewBox 0 0 1000 490) ---------- */

const STRIP_W = stripWidth(8);
const UNIT_X = 240;
const UNIT_W = 400;
const UNIT_RIGHT = UNIT_X + UNIT_W;
const STRIP_X = UNIT_RIGHT - 12 - STRIP_W;
const MUX_X = 700;
const MUX_OUT_X = 772;

const ARITH_Y = 20;
const LOGIC_Y = 222;
const SHIFT_Y = 362;

// Full-adder row: FA7 on the left, FA0 on the right, carry flowing right to left.
const FA_X0 = 268;
const FA_PITCH = 45;
const FA_W = 28;
const FA_Y = 92;
const FA_H = 58;
const FA_MID = FA_Y + FA_H / 2;

const SUM_STRIP_Y = 172;
const LOGIC_STRIP_Y = 248;
const LOGIC_PITCH = 24;
const SHIFT_STRIP_Y = 388;

const DECODER = { x: 14, y: 186, w: 176, h: 186 };
const REGISTER = { x: 830, y: 186, w: 162, h: 96 };
const FLAGS = { x: 830, y: 306, w: 162, h: 88 };

const center = (stripY: number) => stripY + CELL_HEIGHT / 2;

const FLAG_LETTERS = [
  { key: 'carry', letter: 'C', name: 'Carry' },
  { key: 'zero', letter: 'Z', name: 'Zero' },
  { key: 'sign', letter: 'S', name: 'Sign' },
  { key: 'overflow', letter: 'V', name: 'Overflow' },
] as const;

const allKnown = (states: readonly SignalState[]) => states.every((state) => state !== 'X');

/**
 * The ALU architecture diagram.
 *
 * Nothing here is calculated. Every bit, lamp, carry marker and wire is a
 * value the engine produced, shown only once the playback tick says the gate
 * that drives it has run (see signalAt). Amber marks the path the decoder has
 * selected and the stage being evaluated; green marks logic 1.
 */
export function AluDiagram({ sim, timeline, tick, playing }: AluDiagramProps) {
  const at = (signal: Signal): SignalState => signalAt(timeline, tick, signal);
  const msbFirst = (signals: readonly Signal[]) => [...signals].reverse().map(at);
  const status = (id: StageId) => stageStatus(timeline.stages.find((stage) => stage.id === id)!, tick);

  const latched = tick >= timeline.totalTicks;
  const { adder } = sim.units;

  // Which unit has the decoder selected? Read from the revealed select wires, not from the chosen name.
  const activeOp: AluOperation | undefined = ALU_OPERATIONS.find((op) => at(sim.selects[op]) === 1);
  const selectStates = ALU_OPERATIONS.map((op) => at(sim.selects[op]));

  const sumStates = msbFirst(adder.sum);
  const logicRows = [
    { key: 'and', label: 'A AND B', states: msbFirst(sim.units.logic.and), op: 'AND' as const },
    { key: 'or', label: 'A OR B', states: msbFirst(sim.units.logic.or), op: 'OR' as const },
    { key: 'xor', label: 'A XOR B', states: msbFirst(sim.units.logic.xor), op: 'XOR' as const },
    { key: 'not', label: 'NOT A', states: msbFirst(sim.units.logic.not), op: 'NOT' as const },
  ];
  const shiftRows = [
    {
      key: 'shl',
      label: 'SHL',
      note: 'A shifted left, 0 enters bit 0',
      states: msbFirst(sim.units.shift.left),
      out: at(sim.units.shift.leftCarryOut),
      op: 'SHL' as const,
    },
    {
      key: 'shr',
      label: 'SHR',
      note: 'A shifted right, 0 enters bit 7',
      states: msbFirst(sim.units.shift.right),
      out: at(sim.units.shift.rightCarryOut),
      op: 'SHR' as const,
    },
  ];

  // The seven data inputs of the multiplexer, top to bottom.
  const muxInputs = [
    { key: 'arith', y: center(SUM_STRIP_Y), states: sumStates, active: activeOp === 'ADD' || activeOp === 'SUB' },
    ...logicRows.map((row, i) => ({
      key: row.key,
      y: center(LOGIC_STRIP_Y + i * LOGIC_PITCH),
      states: row.states,
      active: activeOp === row.op,
    })),
    ...shiftRows.map((row, i) => ({
      key: row.key,
      y: center(SHIFT_STRIP_Y + i * LOGIC_PITCH),
      states: row.states,
      active: activeOp === row.op,
    })),
  ];

  const resultStates = msbFirst(sim.result);
  const registerStates: SignalState[] = latched ? resultStates : resultStates.map(() => 'X');
  const resultTone: Tone = allKnown(resultStates) ? 'ready' : 'pending';
  const selectTone: Tone = allKnown(selectStates) ? 'selected' : 'pending';

  const decodeStatus = status('decode');
  const arithStatus = status('arithmetic');
  const logicStatus = status('logic');
  const muxStatus = status('multiplex');
  const flagStatus = status('flags');
  const registerStatus = status('register');

  const summary = activeOp
    ? `ALU architecture. The decoder has selected ${activeOp}.`
    : 'ALU architecture. The operation has not been decoded yet.';

  return (
    <div>
      <div className="overflow-x-auto pb-1">
        <svg
          className="alu-diagram h-auto w-full min-w-[880px]"
          viewBox="0 0 1000 490"
          role="img"
          aria-label={summary}
        >
          <title>{summary}</title>

          {/* ---------- input buses ---------- */}
          <text className="label" x={14} y={24}>
            Register A
          </text>
          <BitStrip x={14} y={30} states={msbFirst(sim.inputs.a)} testId="strip-a" />
          <text className="label" x={14} y={80}>
            Register B
          </text>
          <BitStrip x={14} y={86} states={msbFirst(sim.inputs.b)} testId="strip-b" />
          <text className="label" x={14} y={136}>
            Opcode
          </text>
          <BitStrip x={14} y={142} states={msbFirst(sim.inputs.opcode)} testId="strip-opcode" />

          <Wire points={[[148, 39], [200, 39], [200, 409]]} tone="static" />
          <Wire points={[[200, 121], [UNIT_X, 121]]} tone="static" />
          <Wire points={[[200, 293], [UNIT_X, 293]]} tone="static" />
          <Wire points={[[200, 409], [UNIT_X, 409]]} tone="static" />
          <Wire points={[[148, 95], [216, 95]]} tone="static" />
          <Wire points={[[216, 59], [216, 317]]} tone="static" />
          <Wire points={[[216, 59], [UNIT_X, 59]]} tone="static" />
          <Wire points={[[216, 317], [UNIT_X, 317]]} tone="static" />
          {[[200, 39], [200, 121], [200, 293], [200, 409], [216, 95], [216, 59], [216, 317], [UNIT_X, 121], [UNIT_X, 293], [UNIT_X, 409], [UNIT_X, 59], [UNIT_X, 317]].map(
            ([jx, jy]) => (
              <Junction key={`${jx}-${jy}`} x={jx} y={jy} />
            ),
          )}
          <Wire points={[[31, 160], [31, DECODER.y]]} tone="static" />

          {/* ---------- opcode decoder ---------- */}
          <Block
            x={DECODER.x}
            y={DECODER.y}
            width={DECODER.w}
            height={DECODER.h}
            title="Opcode decoder"
            note="one-hot"
            status={decodeStatus}
            playing={playing}
            testId="block-decoder"
          >
            {ALU_OPERATIONS.map((op, i) => {
              const rowY = DECODER.y + 34 + i * 18;
              return (
                <g key={op}>
                  <text className="op-name" x={DECODER.x + 12} y={rowY + 3.5}>
                    {op}
                  </text>
                  <text className="op-code" x={DECODER.x + 62} y={rowY + 3.5}>
                    {ALU_OPERATION_INFO[op].opcodeText}
                  </text>
                  <Lamp
                    cx={DECODER.x + DECODER.w - 22}
                    cy={rowY}
                    state={selectStates[i]}
                    testId={`select-${op}`}
                    label={`Select line for ${op}`}
                  />
                </g>
              );
            })}
          </Block>

          {/* ---------- arithmetic unit ---------- */}
          <Block
            x={UNIT_X}
            y={ARITH_Y}
            width={UNIT_W}
            height={186}
            title="Arithmetic unit"
            note="B xor SUB, then 8 full adders"
            status={arithStatus}
            playing={playing}
            testId="block-arithmetic"
          >
            <text className="label" x={252} y={63}>
              B xor SUB
            </text>
            <BitStrip x={STRIP_X} y={50} states={msbFirst(sim.units.conditionedB)} testId="strip-cond-b" />

            {Array.from({ length: 9 }, (_unused, k) => {
              const carryIndex = 8 - k;
              const carry = adder.carries[carryIndex];
              const label =
                carryIndex === 0 ? 'Carry in (SUB)' : carryIndex === 8 ? 'Carry out of bit 7' : `Carry into bit ${carryIndex}`;
              return (
                <Marker
                  key={carryIndex}
                  cx={FA_X0 + FA_PITCH * k - 8.5}
                  cy={FA_MID}
                  state={at(carry)}
                  testId={`carry-${carryIndex}`}
                  label={label}
                />
              );
            })}

            {Array.from({ length: 8 }, (_unused, k) => {
              const bit = 7 - k;
              const stage = adder.stages[bit];
              const fx = FA_X0 + FA_PITCH * k;
              const sumState = at(stage.sum);
              return (
                <g key={bit} data-testid={`fa-${bit}`}>
                  <title>{`Full adder ${bit}: inputs a, b and carry-in; outputs sum and carry-out`}</title>
                  <rect className="fa" data-state={sumState === 'X' ? 'X' : 'ready'} x={fx} y={FA_Y} width={FA_W} height={FA_H} rx={2} />
                  <text className="op-code" x={fx + FA_W / 2} y={FA_Y + 11} textAnchor="middle">
                    FA{bit}
                  </text>
                  <BitCell x={fx + 1} y={FA_Y + 16} w={12} h={14} state={at(stage.inputs.a)} />
                  <BitCell x={fx + 15} y={FA_Y + 16} w={12} h={14} state={at(stage.inputs.b)} />
                  <BitCell x={fx + 1} y={FA_Y + 37} w={FA_W - 2} h={16} state={sumState} />
                </g>
              );
            })}
            <text className="note" x={252} y={FA_Y + FA_H + 14}>
              Each adder: inputs a and b on top, sum below. The carry ripples from FA0 to FA7.
            </text>

            <text className="label" x={252} y={center(SUM_STRIP_Y) + 3.5}>
              Sum
            </text>
            <BitStrip x={STRIP_X} y={SUM_STRIP_Y} states={sumStates} testId="strip-sum" />
          </Block>

          {/* ---------- logic unit ---------- */}
          <Block
            x={UNIT_X}
            y={LOGIC_Y}
            width={UNIT_W}
            height={124}
            title="Logic unit"
            note="one gate per bit, per function"
            status={logicStatus}
            playing={playing}
            testId="block-logic"
          >
            {logicRows.map((row, i) => {
              const rowY = LOGIC_STRIP_Y + i * LOGIC_PITCH;
              return (
                <g key={row.key}>
                  <text className="op-name" x={252} y={center(rowY) + 3.5}>
                    {row.label}
                  </text>
                  <BitStrip x={STRIP_X} y={rowY} states={row.states} testId={`strip-${row.key}`} />
                </g>
              );
            })}
          </Block>

          {/* ---------- shift unit ---------- */}
          <Block
            x={UNIT_X}
            y={SHIFT_Y}
            width={UNIT_W}
            height={86}
            title="Shift unit"
            note="wiring only, no gates"
            status="static"
            playing={false}
            testId="block-shift"
          >
            {shiftRows.map((row, i) => {
              const rowY = SHIFT_STRIP_Y + i * LOGIC_PITCH;
              return (
                <g key={row.key}>
                  <text className="op-name" x={252} y={center(rowY) + 3.5}>
                    {row.label}
                  </text>
                  <text className="note" x={292} y={center(rowY) + 3.5}>
                    {row.note}
                  </text>
                  <text className="note" x={468} y={center(rowY) + 3.5} textAnchor="end">
                    out
                  </text>
                  <BitStrip x={474} y={rowY} states={[row.out]} testId={`out-${row.key}`} />
                  <BitStrip x={STRIP_X} y={rowY} states={row.states} testId={`strip-${row.key}`} />
                </g>
              );
            })}
          </Block>

          {/* ---------- wires from the units into the multiplexer ---------- */}
          {muxInputs.map((input) => {
            const ready = allKnown(input.states);
            const tone: Tone = ready ? (input.active ? 'selected' : 'ready') : 'pending';
            return (
              <g key={input.key} data-testid={`mux-wire-${input.key}`} data-tone={tone}>
                <Wire points={[[STRIP_X + STRIP_W, input.y], [MUX_X, input.y]]} tone={tone} />
                <Junction x={MUX_X} y={input.y} tone={tone} />
              </g>
            );
          })}

          {/* ---------- select lines from the decoder to the multiplexer ---------- */}
          <Wire
            points={[
              [DECODER.x + DECODER.w / 2, DECODER.y + DECODER.h],
              [DECODER.x + DECODER.w / 2, 470],
              [736, 470],
              [736, 380],
            ]}
            tone={selectTone}
          />
          <text className="note" x={420} y={464} textAnchor="middle">
            select lines
          </text>

          {/* ---------- multiplexer ---------- */}
          <g data-testid="block-multiplexer" data-status={muxStatus}>
            <polygon
              className="block"
              data-status={muxStatus}
              data-playing={playing && muxStatus === 'active'}
              points={`${MUX_X},30 ${MUX_OUT_X},180 ${MUX_OUT_X},320 ${MUX_X},440`}
            />
            <circle className="status-dot" data-status={muxStatus} cx={736} cy={120} r={3.5} />
            <text className="title" x={736} y={236} textAnchor="middle">
              Multiplexer
            </text>
            <text className="note" x={736} y={252} textAnchor="middle">
              7 inputs to 1
            </text>
            <text className="note" x={736} y={265} textAnchor="middle">
              for each bit
            </text>
          </g>

          {/* ---------- output side ---------- */}
          <Wire
            points={[[MUX_OUT_X, 250], [800, 250], [800, center(226)], [REGISTER.x, center(226)]]}
            tone={resultTone}
          />
          <Wire points={[[800, 250], [800, 350], [FLAGS.x, 350]]} tone={resultTone} />
          <Junction x={800} y={250} tone={resultTone} />

          <Block
            x={REGISTER.x}
            y={REGISTER.y}
            width={REGISTER.w}
            height={REGISTER.h}
            title="Output register"
            status={registerStatus}
            playing={playing}
            testId="block-register"
          >
            <BitStrip x={REGISTER.x + 14} y={226} states={registerStates} testId="strip-result" />
            <text className="note" x={REGISTER.x + 14} y={268}>
              {latched ? 'Result latched' : 'Waiting for the result'}
            </text>
          </Block>

          <Block
            x={FLAGS.x}
            y={FLAGS.y}
            width={FLAGS.w}
            height={FLAGS.h}
            title="Status flags"
            status={flagStatus}
            playing={playing}
            testId="block-flags"
          >
            {FLAG_LETTERS.map((flag, i) => {
              const lampX = FLAGS.x + 26 + i * 38;
              return (
                <g key={flag.key}>
                  <text className="op-name" x={lampX} y={341} textAnchor="middle">
                    {flag.letter}
                  </text>
                  <Lamp
                    cx={lampX}
                    cy={355}
                    state={at(sim.flags[flag.key])}
                    testId={`flag-${flag.key}`}
                    label={`${flag.name} flag`}
                  />
                </g>
              );
            })}
            <text className="note" x={FLAGS.x + 14} y={383}>
              from result, carries and selects
            </text>
          </Block>
        </svg>
      </div>

      <ul className="diagram-legend" aria-label="Diagram legend">
        <li>
          <span className="legend-swatch" data-kind="one" aria-hidden="true" />
          logic 1
        </li>
        <li>
          <span className="legend-swatch" data-kind="zero" aria-hidden="true" />
          logic 0
        </li>
        <li>
          <span className="legend-swatch" data-kind="unknown" aria-hidden="true" />
          not evaluated yet
        </li>
        <li>
          <span className="legend-swatch" data-kind="path" aria-hidden="true" />
          path selected by the decoder
        </li>
        <li>
          <span className="legend-swatch" data-kind="stage" aria-hidden="true" />
          stage being evaluated
        </li>
      </ul>
    </div>
  );
}

interface BitCellProps {
  x: number;
  y: number;
  w: number;
  h: number;
  state: SignalState;
}

/** A single free-standing bit cell of any size. */
function BitCell({ x, y, w, h, state }: BitCellProps) {
  return (
    <g data-bit={state}>
      <rect className="cell" data-state={state} x={x} y={y} width={w} height={h} rx={1.5} />
      <text className="cell-text" data-state={state} x={x + w / 2} y={y + h / 2 + 3.5}>
        {state === 'X' ? '\u00b7' : state}
      </text>
    </g>
  );
}
