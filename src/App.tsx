import { ALU_OPERATION_INFO } from './engine';
import { useSimulator } from './state/useSimulator';
import { runStatus } from './ui/progressText';
import { CircuitPanel } from './ui/circuit/CircuitPanel';
import { AluDiagram } from './ui/diagram/AluDiagram';
import { Panel } from './ui/components/Panel';
import { ControlsPanel, StatusIndicator } from './ui/panels/ControlsPanel';
import { GateTracePanel } from './ui/panels/GateTracePanel';
import { OperationPanel } from './ui/panels/OperationPanel';
import { RegisterPanel } from './ui/panels/RegisterPanel';
import { ResultPanel } from './ui/panels/ResultPanel';

export default function App() {
  const { state, dispatch, intervalMs } = useSimulator();
  const { sim, timeline, tick, playing } = state;
  const latched = tick >= timeline.totalTicks;
  const bUsed = ALU_OPERATION_INFO[state.operation].usesB;

  return (
    <div className="min-h-screen pb-12">
      <header className="border-b border-bench-700 bg-bench-900/90">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-3 py-3 sm:px-6">
          <div className="min-w-0">
            <h1 className="font-mono text-lg font-semibold leading-tight text-bench-100">ALU-8</h1>
            <p className="text-[12px] text-bench-400">Gate-level simulator for an 8-bit arithmetic logic unit</p>
          </div>
          <div className="flex items-center gap-5 text-[12px] text-bench-400">
            <span className="hidden sm:inline">
              <span className="font-mono text-bench-200">{sim.gates.length}</span> gates simulated by the engine
            </span>
            <StatusIndicator status={runStatus(timeline, tick, playing)} live={false} />
          </div>
        </div>
      </header>

      <main className="mx-auto mt-4 max-w-[1400px] space-y-4 px-3 sm:px-6">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <RegisterPanel
            name="A"
            bits={state.a}
            onToggleBit={(index) => dispatch({ type: 'TOGGLE_BIT', register: 'a', index })}
            onSetValue={(value) => dispatch({ type: 'SET_VALUE', register: 'a', value })}
          />
          <RegisterPanel
            name="B"
            bits={state.b}
            notUsed={!bUsed}
            onToggleBit={(index) => dispatch({ type: 'TOGGLE_BIT', register: 'b', index })}
            onSetValue={(value) => dispatch({ type: 'SET_VALUE', register: 'b', value })}
          />
          <OperationPanel
            operation={state.operation}
            onSelect={(operation) => dispatch({ type: 'SET_OPERATION', operation })}
          />
        </div>

        <ControlsPanel state={state} dispatch={dispatch} intervalMs={intervalMs} />

        <Panel title="ALU architecture">
          <p className="mb-2 text-[11px] text-bench-400 lg:hidden">Scroll sideways to see the whole diagram.</p>
          <AluDiagram sim={sim} timeline={timeline} tick={tick} playing={playing} />
        </Panel>

        <CircuitPanel sim={sim} />

        <div className="grid gap-4 lg:grid-cols-2">
          <ResultPanel sim={sim} latched={latched} />
          <GateTracePanel sim={sim} gatesDone={Math.min(tick, timeline.gateCount)} />
        </div>
      </main>
    </div>
  );
}
