const assert = require('node:assert/strict');
const {
  GPU_PREFERENCE_KEY,
  HIGH_PERFORMANCE_GPU_VALUE,
  ensureHighPerformanceGpuPreference,
} = require('./gpu-preference.cjs');

const exe = 'C:\\Program Files\\THRESHOLD\\THRESHOLD.exe';

// Existing High performance setting is left untouched.
{
  const calls = [];
  const result = ensureHighPerformanceGpuPreference(exe, (...args) => {
    calls.push(args);
    return { status: 0, stdout: GPU_PREFERENCE_KEY + '\n    ' + exe + '    REG_SZ    ' + HIGH_PERFORMANCE_GPU_VALUE + '\n' };
  });
  assert.deepEqual(result, { applied: true, changed: false, error: null });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][1].slice(0, 3), ['query', GPU_PREFERENCE_KEY, '/v']);
}

// Power-saving/Intel preference is replaced with High performance.
{
  const calls = [];
  const result = ensureHighPerformanceGpuPreference(exe, (...args) => {
    calls.push(args);
    if (calls.length === 1) return { status: 0, stdout: 'GpuPreference=1;' };
    return { status: 0, stdout: 'The operation completed successfully.' };
  });
  assert.deepEqual(result, { applied: true, changed: true, error: null });
  assert.equal(calls.length, 2);
  assert.equal(calls[1][1][0], 'add');
  assert.equal(calls[1][1][calls[1][1].indexOf('/d') + 1], HIGH_PERFORMANCE_GPU_VALUE);
}

// Missing registry entry is created without requiring administrator elevation.
{
  const calls = [];
  const result = ensureHighPerformanceGpuPreference(exe, (...args) => {
    calls.push(args);
    return calls.length === 1
      ? { status: 1, stdout: '' }
      : { status: 0, stdout: 'The operation completed successfully.' };
  });
  assert.deepEqual(result, { applied: true, changed: true, error: null });
}

// Registry write failure is reported and does not request an app restart.
{
  const result = ensureHighPerformanceGpuPreference(exe, () => ({ status: 1, stderr: 'Access denied' }));
  assert.deepEqual(result, { applied: false, changed: false, error: 'Access denied' });
}

// Invalid paths are rejected without launching reg.exe.
{
  let called = false;
  const result = ensureHighPerformanceGpuPreference('', () => { called = true; return { status: 0 }; });
  assert.equal(called, false);
  assert.equal(result.applied, false);
}

console.log('Windows GPU preference validation passed: existing preference, discrete-GPU override, missing key, errors and invalid paths.');
