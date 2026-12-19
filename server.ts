import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Shared server-side Gemini SDK client (Interactions API)
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function extractClientIp(req: express.Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim().length > 0) {
    return xff.split(',')[0].trim();
  }
  if (Array.isArray(xff) && xff.length > 0) {
    return xff[0].split(',')[0].trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim().length > 0) {
    return realIp.trim();
  }
  return (req.ip || req.socket.remoteAddress || '').replace(/^::ffff:/, '');
}

function isPrivateOrLocalIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === '::1' || ip === '127.0.0.1' || ip === 'localhost') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('fe80:')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  return false;
}

interface IpGeoResult {
  ip: string;
  city: string;
  region: string;
  country: string;
  countryCode: string;
  isp: string;
  asn: string;
  timezone: string;
  latitude: number | null;
  longitude: number | null;
  source: string;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 2400): Promise<Record<string, unknown> | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { Accept: 'application/json', 'User-Agent': 'threshold-telemetry/1.0' },
    });
    if (!res.ok) return null;
    return (await res.json()) as Record<string, unknown>;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function lookupIpGeolocation(clientIp: string): Promise<IpGeoResult> {
  const queryIp = isPrivateOrLocalIp(clientIp) ? '' : encodeURIComponent(clientIp);
  const ipWhoUrl = queryIp ? `https://ipwho.is/${queryIp}` : 'https://ipwho.is/';
  const d1 = await fetchJsonWithTimeout(ipWhoUrl, 2400);
  if (d1 && d1.success !== false && typeof d1.ip === 'string') {
    const conn = (d1.connection as Record<string, unknown> | undefined) ?? {};
    const tz = (d1.timezone as Record<string, unknown> | undefined) ?? {};
    return {
      ip: String(d1.ip),
      city: String(d1.city || 'Unknown City'),
      region: String(d1.region || ''),
      country: String(d1.country || 'Unknown'),
      countryCode: String(d1.country_code || ''),
      isp: String(conn.isp || conn.org || 'Unknown Network'),
      asn: conn.asn ? `AS${conn.asn}` : 'N/A',
      timezone: String(tz.id || ''),
      latitude: typeof d1.latitude === 'number' ? d1.latitude : null,
      longitude: typeof d1.longitude === 'number' ? d1.longitude : null,
      source: 'ipwho.is',
    };
  }

  const ipApiUrl = queryIp ? `https://ipapi.co/${queryIp}/json/` : 'https://ipapi.co/json/';
  const d2 = await fetchJsonWithTimeout(ipApiUrl, 2400);
  if (d2 && typeof d2.ip === 'string' && !d2.error) {
    return {
      ip: String(d2.ip),
      city: String(d2.city || 'Unknown City'),
      region: String(d2.region || ''),
      country: String(d2.country_name || 'Unknown'),
      countryCode: String(d2.country_code || ''),
      isp: String(d2.org || 'Unknown Network'),
      asn: String(d2.asn || 'N/A'),
      timezone: String(d2.timezone || ''),
      latitude: typeof d2.latitude === 'number' ? d2.latitude : null,
      longitude: typeof d2.longitude === 'number' ? d2.longitude : null,
      source: 'ipapi.co',
    };
  }

  return {
    ip: clientIp || 'Direct Socket',
    city: 'Unresolved Sector',
    region: '',
    country: 'Local Link',
    countryCode: '',
    isp: 'Direct Relay',
    asn: 'N/A',
    timezone: '',
    latitude: null,
    longitude: null,
    source: 'request-headers',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  // 1. Live Real Network, IP, Geolocation & Server Node Reconnaissance Endpoint
  app.get('/api/telemetry', async (req, res) => {
    const started = Date.now();
    const clientIp = extractClientIp(req);
    const geo = await lookupIpGeolocation(clientIp);
    const hostHeader = req.get('host') || 'localhost:3000';
    const protocol = req.protocol || 'https';
    const serverRegion =
      process.env.GOOGLE_CLOUD_REGION ||
      process.env.CLOUD_RUN_REGION ||
      (hostHeader.match(/\.([a-z]+-[a-z]+\d+)\.run\.app/i)?.[1] ??
        Intl.DateTimeFormat().resolvedOptions().timeZone);

    res.json({
      ip: geo.ip,
      rawRequestIp: clientIp || 'direct',
      city: geo.city,
      region: geo.region,
      country: geo.country,
      countryCode: geo.countryCode,
      isp: geo.isp,
      asn: geo.asn,
      timezone: geo.timezone,
      latitude: geo.latitude,
      longitude: geo.longitude,
      geoSource: geo.source,
      server: {
        host: hostHeader,
        protocol,
        nodeHostname: os.hostname(),
        region: serverRegion,
        serviceName: process.env.K_SERVICE || 'threshold-core-node',
        runtime: `Node ${process.version} (${process.platform}/${process.arch})`,
        aiEngineOnline: Boolean(getGeminiClient()),
        serverTimeIso: new Date().toISOString(),
        lookupMs: Date.now() - started,
      },
      headers: {
        language: String(req.headers['accept-language'] || '').split(',')[0] || 'en-US',
        platformHint: String(req.headers['sec-ch-ua-platform'] || '').replace(/"/g, ''),
      },
    });
  });

  // 2. Pre-Game Psychological Dossier & Personalized AI Hunting Doctrine (Gemini 4 Hydrogen)
  app.post('/api/ai/dossier', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
      });
      return;
    }

    const body = req.body ?? {};
    const prompt = `Create a razor-sharp, atmospheric psychological horror dossier for a player about to enter THRESHOLD (an indie 3D liminal survival-horror game with an autonomous predator AI).
Real live subject telemetry:
- Name: ${String(body.name || 'Unnamed Subject').slice(0, 24)}
- Real City/Location: ${String(body.city || 'Unknown')}, ${String(body.country || '')}
- Network/ISP: ${String(body.isp || 'Unknown')} (${String(body.ip || 'masked')})
- Server Node: ${String(body.serverHost || 'local')} in ${String(body.serverRegion || 'unknown')}
- Device/GPU: ${String(body.osLabel || 'Unknown')} | GPU: ${String(body.gpu || 'Unknown')} | Screen: ${String(body.screenLabel || '')}
- Local Clock Time: ${String(body.localTime || 'night')}
- Battery: ${body.batteryPct !== null && body.batteryPct !== undefined ? `${body.batteryPct}%` : 'desktop power'}
- Player Stated Phobia: ${String(body.phobia || 'being watched')}
- Playing Alone?: ${String(body.playingAlone || 'unknown')}
- Mode: ${body.godMode ? 'GOD MODE (UNCHAINED AUTONOMOUS AI)' : 'STANDARD CAMPAIGN'}

Rules:
- Keep it eerie, cinematic, unsettling indie psychological horror (like P.T., Inscryption, Alien: Isolation) — intelligent, ominous, atmospheric, NEVER cheesy or cartoonish.
- Reference 2-3 real details naturally (name, city, local time, phobia, GPU/battery, or playing alone).
- Return strictly valid JSON matching the schema.`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction:
          'You are the autonomous architectural horror AI inside the indie game THRESHOLD. You speak with cold clinical malice, breaking the fourth wall using real player environment details. Keep every line punchy, tense, and terrifying.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              codename: { type: 'string', description: 'Short clinical subject designation, e.g. SUBJECT-07 · NIGHTWATCH' },
              psychEval: { type: 'string', description: 'Two tense sentences analyzing the player and their environment.' },
              openingWhisper: { type: 'string', description: 'One chilling spoken sentence (max 16 words) addressing the player directly.' },
              huntingDoctrine: { type: 'string', description: '3 to 5 words uppercase tactical AI hunting doctrine.' },
              wallGraffitiLines: {
                type: 'array',
                items: { type: 'string' },
                description: '5 short unsettling wall graffiti strings (each under 34 chars) referencing the player, city, time, or fear.',
              },
              threatRatingPct: { type: 'integer', description: 'Integer 78 to 99' },
            },
            required: [
              'codename',
              'psychEval',
              'openingWhisper',
              'huntingDoctrine',
              'wallGraffitiLines',
              'threatRatingPct',
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(raw);
      res.json(parsed);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini dossier generation failed.';
      res.status(502).json({ error: message });
    }
  });

  // 3. Autonomous Live AI Horror Director Loop (Gemini 4 Hydrogen)
  app.post('/api/ai/director', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
      });
      return;
    }

    const b = req.body ?? {};
    const prompt = `Live game state snapshot for the Autonomous Predator AI Director:
- Player: ${String(b.playerName || 'Unknown')} | City: ${String(b.city || 'Unknown')} | Local Time: ${String(b.localTime || '')}
- Hardware: ${String(b.gpu || 'Unknown GPU')} | Battery: ${b.batteryPct ?? 'AC'}% | IP: ${String(b.ip || 'masked')}
- Stated Phobia: ${String(b.phobia || 'darkness')} | Alone: ${String(b.playingAlone || 'yes')}
- Mode: ${b.godMode ? 'GOD MODE UNCHAINED (MAX CHAOS & AUTONOMOUS LEVEL GENERATION)' : 'CAMPAIGN'}
- Current Location: ${String(b.biomeLabel || 'Backrooms')} (${String(b.zoneName || 'Corridor')})
- Survival State: Dread ${b.dreadPct ?? 20}%, Composure ${b.composurePct ?? 100}%, Flashlight ${b.flashlightOn ? 'ON' : 'OFF'} (${b.flashlightBatteryPct ?? 100}%)
- Local RNN Prediction: Next move "${String(b.rnnPredictedMove || 'ADVANCE')}" (${b.rnnAccuracyPct ?? 40}% accuracy, dominant habit: ${String(b.dominantTurnHabit || 'BALANCED')})
- Levels Already Synthesized: ${b.synthesizedCount ?? 0}
- Recent AI Actions (avoid repeating the last one): ${Array.isArray(b.recentActions) ? b.recentActions.join(', ') : 'none'}

Choose ONE devastating autonomous horror action right now to disorient, stalk, or trap the player.
In GOD MODE, frequently trigger "synthesize_nightmare_level", "gravity_tilt", "mirror_stalker", "crimson_lockdown", "reality_fracture", or "non_euclid_fold" so the world feels truly alive and out of control!`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction:
          'You are the omniscient autonomous horror game director of THRESHOLD. Every decision must feel uncanny, personalized, and reactive to the player telemetry. Keep whispers under 16 words, chilling and direct. Return strict JSON.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              action: {
                type: 'string',
                enum: [
                  'blackout_ambush',
                  'gravity_tilt',
                  'mirror_stalker',
                  'crimson_lockdown',
                  'reality_fracture',
                  'non_euclid_fold',
                  'synthesize_nightmare_level',
                  'wall_bleed_taunt',
                  'phantom_chase',
                  'spatial_crush',
                ],
              },
              whisper: { type: 'string', description: 'One unsettling spoken sentence (max 16 words) directly to the player.' },
              hudHijack: { type: 'string', description: 'Short corrupted camcorder overlay text, max 26 chars, uppercase.' },
              wallGraffiti: { type: 'string', description: 'Short eerie message to paint on a 3D wall ahead, max 34 chars.' },
              distortionIntensity: { type: 'number', description: '0.25 to 1.0' },
              thoughtTitle: { type: 'string', description: 'Short 3-5 word AI tactical log title.' },
              thoughtDetail: { type: 'string', description: 'One concise sentence explaining the AI tactical motive.' },
            },
            required: [
              'action',
              'whisper',
              'hudHijack',
              'wallGraffiti',
              'distortionIntensity',
              'thoughtTitle',
              'thoughtDetail',
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim() || '{}';
      res.json(JSON.parse(raw));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini director decision failed.';
      res.status(502).json({ error: message });
    }
  });

  // 4. Autonomous On-The-Go 3D Nightmare Level Synthesizer (Gemini 4 Hydrogen)
  app.post('/api/ai/synthesize-level', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured on the server.',
      });
      return;
    }

    const b = req.body ?? {};
    const prompt = `Invent a brand-new, never-before-seen procedural 3D liminal horror level blueprint specifically engineered to disorient this exact player right now:
- Player Name: ${String(b.playerName || 'Subject')}
- Player Real City: ${String(b.city || 'Unknown')}
- Player Stated Phobia: ${String(b.phobia || 'darkness')}
- Movement Habit: turns ${String(b.dominantTurnHabit || 'BALANCED')}, sprint bias ${b.sprintBias ?? 0.4}, flashlight reliance ${b.flashlightReliance ?? 0.7}
- Generation #: ${(Number(b.generationIndex) || 0) + 1}

Design a stark, cinematic, haunting architectural nightmare (moody desatured industrial/liminal palette, NEVER neon rainbow). Provide distinct HSL values (h in 0..1, s in 0.08..0.48, l in 0.14..0.52), ceiling height (2.5 to 12.8 meters), and eerie wall graffiti.`;

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        system_instruction:
          'You are a rogue procedural 3D level architect inside an indie horror game. Design original, disorienting, atmospheric architectural spaces tailored to the subject phobia. Output strict JSON only.',
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Evocative sector name, e.g. SECTOR Ω-44 · Drowned Stairwell' },
              shortName: { type: 'string', description: 'Short tag like Ω-44' },
              topology: {
                type: 'string',
                enum: [
                  'hyper_maze',
                  'impossible_atrium',
                  'mirror_corridor',
                  'megalith_hall',
                  'tilted_domestic',
                  'flooded_archive',
                ],
              },
              ceilingHeight: { type: 'number', description: 'Meters between 2.5 and 12.8' },
              openness: { type: 'number', description: 'Corridor openness between 0.32 and 0.92' },
              wallPattern: {
                type: 'string',
                enum: [
                  'vertical_stripe',
                  'tile_grid',
                  'stained_concrete',
                  'checker_optical',
                  'wood_slats',
                  'brutalist_rib',
                ],
              },
              floorPattern: {
                type: 'string',
                enum: [
                  'checker_optical',
                  'wet_slate',
                  'deep_carpet',
                  'terrazzo_void',
                  'mirror_tile',
                ],
              },
              wallHue: { type: 'number', description: '0..1' },
              wallSat: { type: 'number', description: '0.08..0.45' },
              wallLight: { type: 'number', description: '0.20..0.50' },
              floorHue: { type: 'number', description: '0..1' },
              floorSat: { type: 'number', description: '0.08..0.38' },
              floorLight: { type: 'number', description: '0.12..0.32' },
              accentHue: { type: 'number', description: '0..1' },
              accentSat: { type: 'number', description: '0.35..0.75' },
              accentLight: { type: 'number', description: '0.35..0.60' },
              fogDensity: { type: 'number', description: '0.020 to 0.058' },
              flickerChaos: { type: 'number', description: '0.25 to 0.92' },
              hasWater: { type: 'boolean' },
              propTheme: {
                type: 'string',
                enum: [
                  'floating_doors',
                  'inverted_chairs',
                  'monolith_pillars',
                  'watching_mannequins',
                  'endless_desks',
                  'plush_effigies',
                ],
              },
              whisperIntro: { type: 'string', description: 'One chilling sentence welcoming the player into this newly born level.' },
              wallGraffiti: { type: 'string', description: 'Short haunting graffiti message under 34 chars.' },
            },
            required: [
              'name',
              'shortName',
              'topology',
              'ceilingHeight',
              'openness',
              'wallPattern',
              'floorPattern',
              'wallHue',
              'wallSat',
              'wallLight',
              'floorHue',
              'floorSat',
              'floorLight',
              'accentHue',
              'accentSat',
              'accentLight',
              'fogDensity',
              'flickerChaos',
              'hasWater',
              'propTheme',
              'whisperIntro',
              'wallGraffiti',
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim() || '{}';
      res.json(JSON.parse(raw));
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini level synthesis failed.';
      res.status(502).json({ error: message });
    }
  });

  // 5. Standalone Windows x64 .EXE (.ZIP) Build Status & Chunked Cloud-Run-Safe Download Routes
  // Cloud Run enforces a 32 MiB HTTP/1.1 response limit, so we stream 8 MiB chunks and
  // assemble THRESHOLD-Windows-x64.zip losslessly in the browser with zero HTTP 500 errors.
  const winZipFileName = 'THRESHOLD-Windows-x64.zip';
  const winZipPath = path.resolve(__dirname, 'release', winZipFileName);
  const WIN_ZIP_CHUNK_BYTES = 8 * 1024 * 1024; // 8 MiB per chunk (safely under 32 MiB proxy limit)

  app.get('/api/desktop-build-status', (_req, res) => {
    try {
      if (fs.existsSync(winZipPath)) {
        const stat = fs.statSync(winZipPath);
        const ready = stat.size > 1024 * 1024;
        res.json({
          ready,
          fileName: winZipFileName,
          sizeBytes: stat.size,
          sizeMb: (stat.size / (1024 * 1024)).toFixed(1),
          chunkSizeBytes: WIN_ZIP_CHUNK_BYTES,
          chunkCount: ready ? Math.ceil(stat.size / WIN_ZIP_CHUNK_BYTES) : 0,
          downloadUrl: '/api/download-windows-exe',
        });
        return;
      }
    } catch {
      // Fall through to not ready
    }
    res.json({
      ready: false,
      fileName: winZipFileName,
      sizeBytes: 0,
      sizeMb: null,
      chunkSizeBytes: WIN_ZIP_CHUNK_BYTES,
      chunkCount: 0,
      downloadUrl: '/api/download-windows-exe',
    });
  });

  app.get('/api/download-windows-exe/chunk/:index', (req, res) => {
    if (!fs.existsSync(winZipPath)) {
      res.status(503).json({ error: 'Windows .EXE .ZIP archive is not built yet.' });
      return;
    }
    const stat = fs.statSync(winZipPath);
    const totalChunks = Math.ceil(stat.size / WIN_ZIP_CHUNK_BYTES);
    const idx = Number.parseInt(req.params.index, 10);
    if (!Number.isFinite(idx) || idx < 0 || idx >= totalChunks) {
      res.status(400).json({ error: 'Invalid chunk index.' });
      return;
    }

    const start = idx * WIN_ZIP_CHUNK_BYTES;
    const end = Math.min(stat.size - 1, start + WIN_ZIP_CHUNK_BYTES - 1);
    const chunkLen = end - start + 1;

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Length', String(chunkLen));
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Chunk-Index', String(idx));
    res.setHeader('X-Total-Chunks', String(totalChunks));

    const stream = fs.createReadStream(winZipPath, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).end('Failed to read archive chunk.');
      }
    });
    stream.pipe(res);
  });

  app.get('/api/download-windows-exe', (_req, res) => {
    if (!fs.existsSync(winZipPath)) {
      res.status(503).json({
        error: 'Windows .EXE .ZIP archive is not built yet. Run "npm run build:win-zip" first.',
      });
      return;
    }
    const stat = fs.statSync(winZipPath);
    const sizeMb = (stat.size / (1024 * 1024)).toFixed(1);
    const totalChunks = Math.ceil(stat.size / WIN_ZIP_CHUNK_BYTES);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Downloading THRESHOLD-Windows-x64.zip</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      background: #07090d; color: #f3efe2; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      padding: 24px;
    }
    .card {
      width: 100%; max-width: 520px; border: 1px solid rgba(255,255,255,0.14);
      background: #0d1016; border-radius: 10px; padding: 28px;
      box-shadow: 0 24px 60px rgba(0,0,0,0.65);
    }
    .kicker { font-size: 11px; letter-spacing: 0.22em; text-transform: uppercase; color: #d9c38c; margin: 0 0 6px; }
    h1 { font-size: 22px; margin: 0 0 10px; letter-spacing: 0.08em; }
    p { font-size: 13px; line-height: 1.55; color: rgba(243,239,226,0.72); margin: 0 0 18px; }
    .bar-bg { width: 100%; height: 8px; background: rgba(255,255,255,0.12); border-radius: 4px; overflow: hidden; margin-bottom: 10px; }
    .bar-fill { width: 0%; height: 100%; background: #38bdf8; transition: width 0.15s ease; }
    .meta { display: flex; justify-content: space-between; font-size: 12px; color: rgba(243,239,226,0.75); margin-bottom: 18px; }
    .btn {
      display: inline-block; width: 100%; text-align: center; padding: 11px 16px; border-radius: 6px;
      border: 1px solid rgba(56,189,248,0.55); background: rgba(56,189,248,0.18); color: #e0f2fe;
      font-family: inherit; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none;
    }
    .btn:hover { background: rgba(56,189,248,0.28); }
    .btn[disabled] { opacity: 0.5; cursor: default; }
    .err { color: #fda4af; font-size: 12px; margin-top: 10px; }
    .note { font-size: 11px; color: rgba(243,239,226,0.5); margin-top: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="kicker">THRESHOLD · Windows x64 Standalone</div>
    <h1>THRESHOLD-Windows-x64.zip</h1>
    <p>Assembling standalone Windows build (${sizeMb} MB, includes <strong>THRESHOLD.exe</strong>) in verified 8 MB segments so your browser receives the complete archive.</p>
    <div class="bar-bg"><div id="fill" class="bar-fill"></div></div>
    <div class="meta">
      <span id="status">Starting download...</span>
      <span id="pct">0%</span>
    </div>
    <button id="saveBtn" class="btn" disabled>Downloading chunks (0 / ${totalChunks})...</button>
    <div id="err" class="err"></div>
    <div class="note">After download finishes, extract the ZIP folder and double-click THRESHOLD.exe.</div>
  </div>
  <script>
    (async () => {
      const totalChunks = ${totalChunks};
      const totalBytes = ${stat.size};
      const fileName = ${JSON.stringify(winZipFileName)};
      const fill = document.getElementById('fill');
      const status = document.getElementById('status');
      const pctEl = document.getElementById('pct');
      const saveBtn = document.getElementById('saveBtn');
      const errEl = document.getElementById('err');

      let downloadedBytes = 0;
      let completedChunks = 0;
      const buffers = new Array(totalChunks);

      function updateUi() {
        const pct = Math.min(100, Math.round((downloadedBytes / Math.max(1, totalBytes)) * 100));
        fill.style.width = pct + '%';
        pctEl.textContent = pct + '%';
        const mbDone = (downloadedBytes / (1024 * 1024)).toFixed(1);
        status.textContent = mbDone + ' / ${sizeMb} MB';
        saveBtn.textContent = 'Downloading segments (' + completedChunks + ' / ' + totalChunks + ')...';
      }

      async function fetchChunk(i) {
        let lastErr = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const res = await fetch('/api/download-windows-exe/chunk/' + i, { cache: 'no-store' });
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const buf = await res.arrayBuffer();
            buffers[i] = buf;
            downloadedBytes += buf.byteLength;
            completedChunks++;
            updateUi();
            return;
          } catch (e) {
            lastErr = e;
            await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          }
        }
        throw lastErr || new Error('Chunk ' + i + ' failed');
      }

      try {
        let nextIdx = 0;
        const workers = Array.from({ length: 3 }, async () => {
          while (nextIdx < totalChunks) {
            const i = nextIdx++;
            await fetchChunk(i);
          }
        });
        await Promise.all(workers);

        status.textContent = 'Packaging ZIP file...';
        const blob = new Blob(buffers, { type: 'application/zip' });
        const url = URL.createObjectURL(blob);

        function triggerSave() {
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }

        saveBtn.disabled = false;
        saveBtn.textContent = 'Save ' + fileName + ' (${sizeMb} MB)';
        saveBtn.onclick = triggerSave;
        status.textContent = 'Download complete — saving file...';
        fill.style.width = '100%';
        pctEl.textContent = '100%';
        triggerSave();
      } catch (e) {
        errEl.textContent = 'Download interrupted: ' + (e && e.message ? e.message : String(e)) + '. Click Reload to try again.';
        saveBtn.disabled = false;
        saveBtn.textContent = 'Retry Download';
        saveBtn.onclick = () => location.reload();
      }
    })();
  </script>
</body>
</html>`);
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[THRESHOLD] Server active on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[THRESHOLD] Fatal server error:', err);
  process.exit(1);
});
