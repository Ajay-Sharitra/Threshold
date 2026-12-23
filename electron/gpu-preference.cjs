const { spawnSync } = require('child_process');

const GPU_PREFERENCE_KEY = 'HKCU\\Software\\Microsoft\\DirectX\\UserGpuPreferences';
const HIGH_PERFORMANCE_GPU_VALUE = 'GpuPreference=2;';
const REG_OPTIONS = Object.freeze({ encoding: 'utf8', windowsHide: true });

/**
 * Register Windows' per-executable High performance graphics preference.
 * GpuPreference=2 requests the highest-performance adapter available to the app.
 * On an Intel + NVIDIA Optimus laptop this normally selects the NVIDIA dGPU.
 *
 * Windows reads this preference when the process starts, so callers should
 * restart the app once when changed is true.
 */
function ensureHighPerformanceGpuPreference(executablePath, run = spawnSync) {
  if (typeof executablePath !== 'string' || executablePath.trim().length === 0) {
    return { applied: false, changed: false, error: 'Executable path is missing.' };
  }

  const target = executablePath.trim();
  try {
    const query = run('reg.exe', ['query', GPU_PREFERENCE_KEY, '/v', target], REG_OPTIONS);
    const existing = String(query.stdout || '');
    if (query.status === 0 && existing.includes(HIGH_PERFORMANCE_GPU_VALUE)) {
      return { applied: true, changed: false, error: null };
    }

    const write = run(
      'reg.exe',
      ['add', GPU_PREFERENCE_KEY, '/v', target, '/t', 'REG_SZ', '/d', HIGH_PERFORMANCE_GPU_VALUE, '/f'],
      REG_OPTIONS,
    );

    if (write.status !== 0) {
      const details = String(write.stderr || write.stdout || '').trim();
      return {
        applied: false,
        changed: false,
        error: details || ('reg.exe exited with status ' + write.status + '.'),
      };
    }

    return { applied: true, changed: true, error: null };
  } catch (error) {
    return {
      applied: false,
      changed: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

module.exports = {
  GPU_PREFERENCE_KEY,
  HIGH_PERFORMANCE_GPU_VALUE,
  ensureHighPerformanceGpuPreference,
};
