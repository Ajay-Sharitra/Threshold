/**
 * THRESHOLD — Native Hardware-Accelerated Windows Desktop (.EXE) Shell
 *
 * Performance & 60 FPS Graphics Architecture:
 * - Enables hardware GPU rasterization and zero-copy texture uploads for the PSX low-resolution
 *   framebuffer, point-sampled textures, palette quantization and projected-vertex snapping.
 * - Provides an opt-in native Folder Dialog (`threshold:pick-memory-folder`) that reads ONLY the folder
 *   explicitly chosen by the player (never covertly scans C:\ or system drives), streaming local
 *   image/audio/text artifacts directly to RAM with zero external uploads.
 */
const { app, BrowserWindow, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { ensureHighPerformanceGpuPreference } = require('./gpu-preference.cjs');

const SMOKE_TEST = process.argv.includes('--threshold-smoke-test');
const CAPTURE_TEST = process.argv.includes('--threshold-capture');

// Keep the production game on the selected hardware GPU. The CI visual-capture
// path uses SwiftShader because hosted Windows runners can expose a headless
// D3D device that reports WebGL support but produces black capture frames.
if (CAPTURE_TEST) {
  app.commandLine.appendSwitch('use-gl', 'angle');
  app.commandLine.appendSwitch('use-angle', 'swiftshader');
  app.commandLine.appendSwitch('enable-webgl');
} else {
  app.commandLine.appendSwitch('enable-gpu-rasterization');
}
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('enable-accelerated-2d-canvas');
// Use Chromium's Direct3D 11 ANGLE backend on Windows. Windows' per-app High
// performance preference below selects the discrete adapter (normally NVIDIA).
if (process.platform === 'win32' && !CAPTURE_TEST) {
  app.commandLine.appendSwitch('use-angle', 'd3d11');
}

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac']);
const TEXT_EXTS = new Set([
  'txt', 'md', 'json', 'csv', 'log', 'ts', 'tsx', 'js', 'py', 'html', 'css', 'xml', 'yaml', 'yml', 'ini',
]);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'mkv', 'avi']);
const DOC_EXTS = new Set(['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx']);
const ARCHIVE_EXTS = new Set(['zip', 'rar', '7z', 'tar', 'gz']);

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function classifyExt(ext) {
  if (IMAGE_EXTS.has(ext)) return 'image';
  if (AUDIO_EXTS.has(ext)) return 'audio';
  if (TEXT_EXTS.has(ext)) return 'text';
  if (VIDEO_EXTS.has(ext)) return 'video';
  if (DOC_EXTS.has(ext)) return 'document';
  if (ARCHIVE_EXTS.has(ext)) return 'archive';
  return 'other';
}

function getMimeForExt(ext) {
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'bmp') return 'image/bmp';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'mp3') return 'audio/mpeg';
  if (ext === 'wav') return 'audio/wav';
  if (ext === 'ogg') return 'audio/ogg';
  if (ext === 'm4a') return 'audio/mp4';
  return 'application/octet-stream';
}

/**
 * Safely walks ONLY the user-chosen opt-in directory (capped at depth 4 & 400 files).
 * Never scans C:\Windows, Program Files, or hidden OS directories.
 */
function walkOptInFolder(rootDir, currentDir, depth, out) {
  if (depth > 4 || out.length >= 400) return;
  let entries;
  try {
    entries = fs.readdirSync(currentDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.length >= 400) break;
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '$RECYCLE.BIN') {
      continue;
    }
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkOptInFolder(rootDir, fullPath, depth + 1, out);
    } else if (entry.isFile()) {
      try {
        const stat = fs.statSync(fullPath);
        const ext = (entry.name.split('.').pop() || '').toLowerCase();
        const category = classifyExt(ext);
        const relPath = path.relative(rootDir, fullPath);
        const item = {
          name: entry.name,
          relativePath: relPath,
          sizeBytes: stat.size,
          lastModified: stat.mtimeMs,
          mimeType: getMimeForExt(ext),
        };

        // Preload compact local previews for images/audio/text (strictly local IPC -> RAM, never uploaded!)
        if (category === 'image' && stat.size <= 8 * 1024 * 1024) {
          const b64 = fs.readFileSync(fullPath).toString('base64');
          item.dataUrl = `data:${getMimeForExt(ext)};base64,${b64}`;
        } else if (category === 'audio' && stat.size <= 10 * 1024 * 1024) {
          const b64 = fs.readFileSync(fullPath).toString('base64');
          item.dataUrl = `data:${getMimeForExt(ext)};base64,${b64}`;
        } else if (category === 'text' && stat.size <= 256 * 1024) {
          const raw = fs.readFileSync(fullPath, 'utf8');
          item.textExcerpt = raw.replace(/\s+/g, ' ').trim().slice(0, 180);
        }

        out.push(item);
      } catch {
        // Skip unreadable files cleanly
      }
    }
  }
}

function startStaticDistServer(distDir) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const reqUrl = (req.url || '/').split('?')[0];
      if (reqUrl === '/api/desktop-build-status') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ready: false,
            fileName: 'THRESHOLD-Windows-x64.zip',
            sizeMb: null,
            downloadUrl: '/api/download-windows-exe',
          }),
        );
        return;
      }

      if (req.method === 'POST' && reqUrl.startsWith('/api/ai/')) {
        // The desktop build intentionally runs the autonomous Predator locally.
        // Cloud Gemini routes are hosted by server.ts and are not bundled into the
        // offline installer, so return a typed response instead of the SPA HTML.
        res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(
          JSON.stringify({
            error: 'Cloud AI is unavailable in the standalone desktop build. THRESHOLD local Predator intelligence remains active.',
            mode: 'local-autonomous-ai',
          }),
        );
        return;
      }

      if (reqUrl === '/api/telemetry') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ip: '127.0.0.1 (DESKTOP)',
            city: 'Local Host',
            region: process.platform.toUpperCase(),
            country: 'LOCAL',
            isp: 'Desktop Native Runtime',
            asn: 'OFFLINE',
            latitude: null,
            longitude: null,
            geoSource: 'desktop-native',
            server: {
              host: 'THRESHOLD.exe (Local)',
              protocol: 'http',
              nodeHostname: require('os').hostname(),
              region: 'DESKTOP-EXE',
              serviceName: 'threshold-desktop',
              runtime: `Electron ${process.versions.electron} · Node ${process.versions.node}`,
              aiEngineOnline: false,
              serverTimeIso: new Date().toISOString(),
              lookupMs: 1,
            },
          }),
        );
        return;
      }

      const rel = reqUrl === '/' ? 'index.html' : reqUrl.replace(/^\/+/, '');
      let filePath = path.join(distDir, rel);
      if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(distDir, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_MAP[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

let staticServer = null;
let mainWindow = null;

async function createWindow() {
  const win = new BrowserWindow({
    width: 1600,
    height: 900,
    minWidth: 1024,
    show: !SMOKE_TEST,
    minHeight: 640,
    backgroundColor: '#050608',
    title: 'THRESHOLD · Liminal Survival Horror',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  mainWindow = win;
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });

  const devUrl = process.env.THRESHOLD_DEV_URL;
  if (devUrl) {
    await win.loadURL(devUrl);
  } else {
    const distDir = path.join(__dirname, '..', 'dist');
    const started = await startStaticDistServer(distDir);
    staticServer = started.server;
    await win.loadURL(`http://127.0.0.1:${started.port}/`);
  }

  if (CAPTURE_TEST) {
    try {
      // A fixed delay is not a render test: React can mount while the WebGL
      // scene is still blank. Wait for the real renderer surface before capture.
      win.show();
      win.focus();
      await win.webContents.executeJavaScript(`(async () => {
        const deadline = Date.now() + 20000;
        while (Date.now() < deadline) {
          const root = document.getElementById('root');
          const canvases = [...document.querySelectorAll('canvas')];
          const readyCanvas = canvases.find((canvas) => canvas.width > 320 && canvas.height > 200);
          if (document.readyState === 'complete' && root?.childElementCount > 0 && readyCanvas) {
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return { ready: true, canvasCount: canvases.length, width: readyCanvas.width, height: readyCanvas.height };
          }
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
        return { ready: false, canvasCount: document.querySelectorAll('canvas').length };
      })()`, true).then((state) => {
        if (!state.ready) throw new Error('Renderer canvas did not become ready: ' + JSON.stringify(state));
        console.log('[THRESHOLD VISUAL CAPTURE] Renderer ready', JSON.stringify(state));
      });

      const screenshotPath = path.join(process.cwd(), 'release', 'THRESHOLD-visual-check.png');
      fs.mkdirSync(path.dirname(screenshotPath), { recursive: true });
      let screenshot = null;
      let lastMetrics = null;
      // Validate actual captured pixels; never upload an all-black "successful" PNG.
      for (let attempt = 0; attempt < 12; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 750));
        const candidate = await win.webContents.capturePage();
        const size = candidate.getSize();
        const bitmap = candidate.toBitmap();
        const stride = Math.max(4, Math.floor((size.width * size.height) / 12000)) * 4;
        let lit = 0;
        let sampled = 0;
        const colors = new Set();
        for (let offset = 0; offset + 3 < bitmap.length; offset += stride) {
          const b = bitmap[offset], g = bitmap[offset + 1], r = bitmap[offset + 2];
          if (r > 24 || g > 24 || b > 24) lit += 1;
          colors.add((r >> 4) + ':' + (g >> 4) + ':' + (b >> 4));
          sampled += 1;
        }
        const litRatio = sampled ? lit / sampled : 0;
        lastMetrics = { width: size.width, height: size.height, litRatio, colorBuckets: colors.size, bytes: candidate.toPNG().length };
        if (size.width >= 1000 && size.height >= 600 && litRatio > 0.015 && colors.size > 8) {
          screenshot = candidate;
          break;
        }
      }
      if (!screenshot) throw new Error('Captured frame is blank or invalid: ' + JSON.stringify(lastMetrics));
      fs.writeFileSync(screenshotPath, screenshot.toPNG());
      console.log('[THRESHOLD VISUAL CAPTURE] PASS', JSON.stringify(lastMetrics), screenshotPath);
      if (staticServer) staticServer.close();
      app.exit(0);
    } catch (error) {
      console.error('[THRESHOLD VISUAL CAPTURE] FAIL', error);
      if (staticServer) staticServer.close();
      app.exit(1);
    }
  }

  if (SMOKE_TEST) {
    try {
      const result = await win.webContents.executeJavaScript(`(async () => {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const root = document.getElementById('root');
        const title = document.title;
        const telemetryResponse = await fetch('/api/telemetry');
        const telemetry = await telemetryResponse.json();
        const aiResponse = await fetch('/api/ai/director', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        });
        const aiFallback = await aiResponse.json();
        return {
          title,
          rootChildren: root ? root.childElementCount : 0,
          telemetryStatus: telemetryResponse.status,
          telemetryHost: telemetry.server?.host ?? null,
          aiStatus: aiResponse.status,
          aiMode: aiFallback.mode ?? null,
        };
      })()`, true);

      if (!result.title.toUpperCase().includes('THRESHOLD')) {
        throw new Error('Document title did not identify THRESHOLD.');
      }
      if (result.rootChildren < 1) {
        throw new Error('React root did not render any application UI.');
      }
      if (result.telemetryStatus !== 200 || result.telemetryHost !== 'THRESHOLD.exe (Local)') {
        throw new Error('Local desktop telemetry endpoint failed.');
      }
      if (result.aiStatus !== 503 || result.aiMode !== 'local-autonomous-ai') {
        throw new Error('Offline AI fallback endpoint failed.');
      }

      console.log('[THRESHOLD SMOKE TEST] PASS', JSON.stringify(result));
      if (staticServer) staticServer.close();
      app.exit(0);
    } catch (error) {
      console.error('[THRESHOLD SMOKE TEST] FAIL', error);
      if (staticServer) staticServer.close();
      app.exit(1);
    }
  }
}

ipcMain.handle('threshold:set-display-mode', async (_evt, mode) => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (mode === 'fullscreen') {
    mainWindow.setFullScreen(true);
  } else if (mode === 'borderless') {
    mainWindow.setFullScreen(false);
    mainWindow.maximize();
  } else {
    mainWindow.setFullScreen(false);
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
  }
  return true;
});

ipcMain.handle('threshold:set-window-resolution', async (_evt, payload) => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const w = Math.max(1024, Math.min(3840, Number(payload?.width) || 1600));
  const h = Math.max(640, Math.min(2160, Number(payload?.height) || 900));
  if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  mainWindow.setContentSize(w, h);
  mainWindow.center();
  return true;
});

ipcMain.handle('threshold:pick-memory-folder', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Select Memory Artifact Folder (Opt-In · Processed 100% Locally)',
    properties: ['openDirectory'],
  });
  if (result.canceled || !result.filePaths.length) {
    return null;
  }
  const chosenDir = result.filePaths[0];
  const files = [];
  walkOptInFolder(chosenDir, chosenDir, 0, files);
  return {
    folderName: path.basename(chosenDir) || chosenDir,
    files,
  };
});

app.whenReady().then(() => {
  // Windows chooses hybrid-graphics adapters from the per-executable preference
  // at process launch. Register High performance once, then relaunch before
  // creating Chromium's GPU process so the NVIDIA adapter is selected.
  const gpuRelaunchFlag = '--threshold-gpu-preference-relaunch';
  if (process.platform === 'win32' && app.isPackaged && !SMOKE_TEST && !CAPTURE_TEST && !process.argv.includes(gpuRelaunchFlag)) {
    const gpuPreference = ensureHighPerformanceGpuPreference(process.execPath);
    if (gpuPreference.applied && gpuPreference.changed) {
      console.info('[THRESHOLD GPU] High-performance GPU preference registered. Restarting once to apply it.');
      app.relaunch({ args: [...process.argv.slice(1), gpuRelaunchFlag] });
      app.exit(0);
      return;
    }
    if (!gpuPreference.applied) {
      console.warn('[THRESHOLD GPU] Could not register Windows high-performance GPU preference:', gpuPreference.error);
    } else {
      console.info('[THRESHOLD GPU] Windows high-performance GPU preference already active.');
    }
  }

  void createWindow().catch((error) => {
    console.error('[THRESHOLD] Window startup failed:', error);
    if (SMOKE_TEST) app.exit(1);
  });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow();
  });
});

app.on('window-all-closed', () => {
  if (staticServer) {
    try {
      staticServer.close();
    } catch {
      // Ignore
    }
  }
  if (process.platform !== 'darwin') app.quit();
});
