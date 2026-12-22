#!/usr/bin/env node
/**
 * Builds a genuine, standalone, double-clickable Windows x64 desktop build
 * (`THRESHOLD.exe` + Electron v35 runtime + compiled Vite `dist/`) and packs it
 * into `release/THRESHOLD-Windows-x64.zip` with zero Wine dependency.
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const ELECTRON_VERSION = 'v45.8.2';
const ELECTRON_ZIP_NAME = `electron-${ELECTRON_VERSION}-win32-x64.zip`;
const ELECTRON_URL = `https://github.com/electron/electron/releases/download/${ELECTRON_VERSION}/${ELECTRON_ZIP_NAME}`;

const CACHE_DIR = path.join(ROOT, '.cache');
const CACHED_ELECTRON_ZIP = path.join(CACHE_DIR, ELECTRON_ZIP_NAME);
const STAGE_ROOT = path.join(CACHE_DIR, 'win-stage');
const APP_FOLDER_NAME = 'THRESHOLD-Windows-x64';
const STAGE_DIR = path.join(STAGE_ROOT, APP_FOLDER_NAME);
const RELEASE_DIR = path.join(ROOT, 'release');
const OUTPUT_ZIP = path.join(RELEASE_DIR, `${APP_FOLDER_NAME}.zip`);

const skipVite = process.argv.includes('--skip-vite');

function run(cmd, args, opts = {}) {
  execFileSync(cmd, args, { stdio: 'inherit', cwd: ROOT, ...opts });
}

function main() {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.mkdirSync(RELEASE_DIR, { recursive: true });

  // 1. Build production Vite bundle into dist/
  const distDir = path.join(ROOT, 'dist');
  if (!skipVite || !fs.existsSync(path.join(distDir, 'index.html'))) {
    console.log('[build-win-zip] Running Vite production build...');
    run('npm', ['run', 'build']);
  } else {
    console.log('[build-win-zip] Reusing existing dist/ (--skip-vite).');
  }

  // 2. Download & cache official Electron Windows x64 runtime
  if (!fs.existsSync(CACHED_ELECTRON_ZIP) || fs.statSync(CACHED_ELECTRON_ZIP).size < 50_000_000) {
    console.log(`[build-win-zip] Downloading official Windows x64 runtime (${ELECTRON_ZIP_NAME})...`);
    const tmpDownload = `${CACHED_ELECTRON_ZIP}.part`;
    if (fs.existsSync(tmpDownload)) fs.rmSync(tmpDownload, { force: true });
    run('curl', ['-fL', '--retry', '3', '--silent', '--show-error', '-o', tmpDownload, ELECTRON_URL]);
    fs.renameSync(tmpDownload, CACHED_ELECTRON_ZIP);
  } else {
    console.log(`[build-win-zip] Using cached ${ELECTRON_ZIP_NAME}.`);
  }

  // 3. Extract Electron runtime into clean staging directory
  console.log('[build-win-zip] Staging THRESHOLD-Windows-x64 folder...');
  fs.rmSync(STAGE_ROOT, { recursive: true, force: true });
  fs.mkdirSync(STAGE_DIR, { recursive: true });
  run('unzip', ['-q', '-o', CACHED_ELECTRON_ZIP, '-d', STAGE_DIR]);

  // Rename electron.exe -> THRESHOLD.exe
  const oldExe = path.join(STAGE_DIR, 'electron.exe');
  const newExe = path.join(STAGE_DIR, 'THRESHOLD.exe');
  if (!fs.existsSync(oldExe)) {
    throw new Error('electron.exe was not found in extracted Windows Electron runtime.');
  }
  fs.renameSync(oldExe, newExe);

  // Remove default Electron sample app so our resources/app/ boots directly
  const defaultAsar = path.join(STAGE_DIR, 'resources', 'default_app.asar');
  if (fs.existsSync(defaultAsar)) {
    fs.rmSync(defaultAsar, { force: true });
  }

  // 4. Copy compiled app + desktop shell into resources/app/
  const appResourcesDir = path.join(STAGE_DIR, 'resources', 'app');
  fs.mkdirSync(path.join(appResourcesDir, 'electron'), { recursive: true });
  fs.cpSync(distDir, path.join(appResourcesDir, 'dist'), { recursive: true });
  fs.copyFileSync(
    path.join(ROOT, 'electron', 'main.cjs'),
    path.join(appResourcesDir, 'electron', 'main.cjs'),
  );
  fs.copyFileSync(
    path.join(ROOT, 'electron', 'preload.cjs'),
    path.join(appResourcesDir, 'electron', 'preload.cjs'),
  );

  // Minimal desktop package.json for Electron runtime entry point
  fs.writeFileSync(
    path.join(appResourcesDir, 'package.json'),
    JSON.stringify(
      {
        name: 'threshold',
        productName: 'THRESHOLD',
        version: '1.0.0',
        description: 'THRESHOLD — Liminal Survival Horror (Native Windows x64)',
        main: 'electron/main.cjs',
      },
      null,
      2,
    ),
    'utf8',
  );

  // Add quick-start README next to THRESHOLD.exe
  fs.writeFileSync(
    path.join(STAGE_DIR, 'README.txt'),
    [
      'THRESHOLD — Standalone Windows x64 Edition',
      '==========================================',
      '',
      'HOW TO PLAY:',
      '1. Extract this entire ZIP folder to any location on your PC.',
      '2. Double-click THRESHOLD.exe to launch with hardware-accelerated 60 FPS graphics.',
      '',
      'BUILT-IN SETTINGS (Title Screen or Press Esc in-game):',
      '- Display & Resolution: Native, 1280x720, 1600x900, 1920x1080, 2560x1440',
      '- Display Mode: Windowed, Borderless, Fullscreen',
      '- Render Scale (60%-125%), 60 FPS Auto-Scale (DRS), FPS Counter',
      '- Graphics Quality (Low / Medium / High / Ultra), Dynamic Shadows, VHS Filter',
      '- Master Volume, Spatial Audio, Entity Mode, GOD MODE AI',
      '- Camera FOV (60-105 deg), Mouse Sensitivity, Invert Y-Axis, Head Bob',
      '',
      'CONTROLS:',
      '- WASD / Arrow Keys : Move',
      '- Mouse             : Look (click screen to lock cursor)',
      '- Shift             : Sprint',
      '- Space             : Interact / Open Threshold Doors / Activate Relays',
      '- F                 : Toggle Flashlight',
      '- G                 : Synthesize New AI Level on the fly',
      '- X                 : Trigger Autonomous AI Director Pulse',
      '- V                 : Open Exclusive AI Operations Console (Live 3D AI POV)',
      '- Esc               : Pause & Settings Menu',
      '',
      'OPTIONAL FEATURES:',
      '- Opt-In Memory Artifact Vault: Click "Grant Folder" to let the AI gradually project',
      '  your chosen folder\'s images/audio/text into 3D corridors (100% local, never uploaded).',
      '- Local Ollama LLM: If Ollama is running on http://127.0.0.1:11434, the Enemy AI',
      '  automatically upgrades its psychological dialogue using your local model.',
      '',
    ].join('\r\n'),
    'utf8',
  );

  // 5. Compress staging folder into release/THRESHOLD-Windows-x64.zip via Python3 zipfile
  console.log(`[build-win-zip] Compressing ${OUTPUT_ZIP}...`);
  const tmpZip = `${OUTPUT_ZIP}.tmp`;
  if (fs.existsSync(tmpZip)) fs.rmSync(tmpZip, { force: true });

  const pyScript = `
import os, sys, zipfile
stage_root = sys.argv[1]
folder_name = sys.argv[2]
out_zip = sys.argv[3]
src_dir = os.path.join(stage_root, folder_name)
has_exe = False
with zipfile.ZipFile(out_zip, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=5) as zf:
    for root, dirs, files in os.walk(src_dir):
        dirs.sort()
        files.sort()
        for fname in files:
            full = os.path.join(root, fname)
            arc = os.path.relpath(full, stage_root).replace(os.sep, '/')
            if arc == f'{folder_name}/THRESHOLD.exe':
                has_exe = True
            zf.write(full, arc)
if not has_exe:
    raise RuntimeError('THRESHOLD.exe missing from archive!')
`;
  run('python3', ['-c', pyScript, STAGE_ROOT, APP_FOLDER_NAME, tmpZip]);
  fs.renameSync(tmpZip, OUTPUT_ZIP);

  // 6. Clean temporary staging folder (keep cached Electron zip for instant rebuilds)
  fs.rmSync(STAGE_ROOT, { recursive: true, force: true });

  const sizeMb = (fs.statSync(OUTPUT_ZIP).size / (1024 * 1024)).toFixed(1);
  console.log(`[build-win-zip] SUCCESS -> ${OUTPUT_ZIP} (${sizeMb} MB)`);
}

main();
