export interface CadenceStep {
  ready: boolean;
  deltaSec: number;
  remainderSec: number;
}

/**
 * Accumulate variable render-frame deltas into a bounded simulation cadence.
 * A long frame may advance the simulation by at most maxCatchUpSec and never
 * causes the caller to run multiple expensive updates in one render frame.
 */
export function consumeCadence(
  accumulatorSec: number,
  frameDeltaSec: number,
  periodSec: number,
  maxCatchUpSec = 0.2,
): CadenceStep {
  const safeAccumulator = Number.isFinite(accumulatorSec) ? Math.max(0, accumulatorSec) : 0;
  const safeFrameDelta = Number.isFinite(frameDeltaSec) ? Math.max(0, frameDeltaSec) : 0;
  const period = Math.max(0.001, Number.isFinite(periodSec) ? periodSec : 0.1);
  const total = safeAccumulator + safeFrameDelta;
  const ready = total + 1e-8 >= period;

  const elapsedPeriods = ready ? Math.max(1, Math.floor((total + 1e-8) / period)) : 0;
  const remainderSec = ready
    ? Math.max(0, total - elapsedPeriods * period)
    : total;

  return {
    ready,
    deltaSec: ready ? Math.min(Math.max(period, maxCatchUpSec), total) : 0,
    remainderSec,
  };
}
