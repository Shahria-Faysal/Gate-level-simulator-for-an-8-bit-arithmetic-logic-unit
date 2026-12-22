import { progressAt, type Timeline } from '../state/timeline';

/** One plain sentence describing where the run is. */
export function describeProgress(timeline: Timeline, tick: number): string {
  const progress = progressAt(timeline, tick);

  if (progress.phase === 'idle') {
    return 'Ready. Press Run, Step or Auto Run.';
  }
  if (progress.phase === 'complete') {
    return `Complete. The result is latched in the output register after ${progress.gateCount} gates.`;
  }

  const stage = progress.stage;
  if (stage === null) return 'Running.';

  const justFinished = timeline.stages.find((candidate) => candidate.endTick === tick);
  if (justFinished) {
    return `${justFinished.label} complete. Next: ${stage.label}.`;
  }
  return `Evaluating ${stage.label}: gate ${progress.gatesDone} of ${progress.gateCount}.`;
}

export type RunStatus = 'Ready' | 'Running' | 'Paused' | 'Complete';

/** Short status word for the header lamp. */
export function runStatus(timeline: Timeline, tick: number, playing: boolean): RunStatus {
  if (playing) return 'Running';
  const { phase } = progressAt(timeline, tick);
  if (phase === 'complete') return 'Complete';
  return phase === 'partial' ? 'Paused' : 'Ready';
}
