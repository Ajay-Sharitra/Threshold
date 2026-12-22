import { consumeCadence } from './runtimeBudget';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Frame budget validation failed: ${message}`);
}

function runAtRate(frameRate: number, seconds: number): { ticks: number; remainder: number } {
  let accumulator = 0;
  let ticks = 0;
  const frames = Math.round(frameRate * seconds);
  for (let frame = 0; frame < frames; frame++) {
    const step = consumeCadence(accumulator, 1 / frameRate, 0.1);
    accumulator = step.remainderSec;
    if (step.ready) ticks += 1;
  }
  return { ticks, remainder: accumulator };
}

for (const rate of [30, 60, 90, 120, 144]) {
  const result = runAtRate(rate, 10);
  assert(result.ticks >= 99 && result.ticks <= 101, `${rate} Hz render loop produces about 10 AI ticks per second`);
  assert(result.remainder >= 0 && result.remainder < 0.1, `${rate} Hz cadence remainder stays bounded`);
}

const hitch = consumeCadence(0.04, 0.42, 0.1);
assert(hitch.ready, 'large frame hitches release one scheduled simulation tick');
assert(hitch.deltaSec <= 0.2, 'large frame hitches cannot inject unbounded catch-up work');
assert(hitch.remainderSec < 0.1, 'missed intervals are discarded instead of bursting multiple updates next frame');

const early = consumeCadence(0.02, 0.03, 0.1);
assert(!early.ready && early.deltaSec === 0, 'sub-period frames do not trigger expensive simulation work');

console.log('Frame budget validation passed: 10 Hz AI cadence, bounded hitch catch-up and 30–144 Hz render rates verified.');
