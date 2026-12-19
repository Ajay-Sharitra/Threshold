import {
  AiDossierResponse,
  SubjectEnvironmentRecon,
  SubjectIntakeProfile,
} from './types';

const LEGACY_NAME_STORAGE_KEY = 'threshold_operator_name_v1';
const LEGACY_VISITS_STORAGE_KEY = 'threshold_operator_visits_v1';

export interface PlayerIdentitySnapshot {
  rawName: string | null;
  hasRealName: boolean;
  city: string;
  osLabel: string;
  screenLabel: string;
  visitCount: number;
  revealed: boolean;
  source: 'intake' | 'terminal' | 'visualizer' | 'anonymous';
  recon: SubjectEnvironmentRecon;
  intake: SubjectIntakeProfile | null;
}

function sanitizePlayerName(raw: string): string | null {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9\s'-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 22);
  if (cleaned.length < 2) return null;

  return cleaned
    .split(' ')
    .map((part) => (part.length > 0 ? part[0].toUpperCase() + part.slice(1).toLowerCase() : ''))
    .join(' ');
}

function detectCityFromTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz || !tz.includes('/')) return 'Unknown Sector';
    const rawCity = tz.split('/').pop() ?? '';
    const pretty = rawCity.replace(/_/g, ' ').trim();
    if (!pretty || /^(utc|gmt|etc)$/i.test(pretty)) return 'Unknown Sector';
    return pretty;
  } catch {
    return 'Unknown Sector';
  }
}

function detectOsLabel(): string {
  try {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
    if (/Android/i.test(ua)) return 'Android';
    if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/Linux/i.test(ua)) return 'Linux';
    return 'Unknown OS';
  } catch {
    return 'Unknown OS';
  }
}

function detectBrowserLabel(): string {
  try {
    const ua = navigator.userAgent || '';
    if (/Edg\//i.test(ua)) return 'Edge';
    if (/Chrome\//i.test(ua) && !/Chromium/i.test(ua)) return 'Chrome';
    if (/Firefox\//i.test(ua)) return 'Firefox';
    if (/Safari\//i.test(ua)) return 'Safari';
    return 'Browser';
  } catch {
    return 'Browser';
  }
}

function detectScreenLabel(): string {
  try {
    const w = window.screen?.width || window.innerWidth || 1280;
    const h = window.screen?.height || window.innerHeight || 720;
    return `${w}×${h}`;
  } catch {
    return '1280×720';
  }
}

function detectGpuRenderer(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return 'WebGL Software';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const raw = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const cleaned = raw.replace(/^ANGLE \((?:[^,]+,\s*)?/i, '').replace(/\)$/, '').trim();
    return cleaned.slice(0, 48) || 'Hardware GPU';
  } catch {
    return 'Hardware GPU';
  }
}

function detectNetworkType(): string {
  try {
    const nav = navigator as Navigator & {
      connection?: { effectiveType?: string; downlink?: number };
    };
    const conn = nav.connection;
    if (!conn) return 'Broadband';
    const type = conn.effectiveType ? conn.effectiveType.toUpperCase() : 'NET';
    return typeof conn.downlink === 'number' ? `${type} (${conn.downlink} Mbps)` : type;
  } catch {
    return 'Broadband';
  }
}

/**
 * Full Live Browser + Network + Server Reconnaissance & Per-Session Subject Profiler:
 * - Probes real client hardware (GPU, CPU cores, RAM, screen, OS, browser, timezone, battery).
 * - Queries `/api/telemetry` to inspect real IP, city/region/country, ISP/ASN, server node, and ping latency.
 * - Stores pre-game psychological intake answers and AI-generated dossier/wall graffiti.
 * - Starts fresh each run so every session feels genuinely alive and reactive.
 */
export class PlayerIdentityProfiler {
  public rawName: string | null = null;
  public source: PlayerIdentitySnapshot['source'] = 'anonymous';
  public city: string;
  public readonly osLabel: string;
  public readonly screenLabel: string;
  public readonly visitCount = 1;
  public revealed = false;
  public capturedAtSec = -1;

  public recon: SubjectEnvironmentRecon;
  public intake: SubjectIntakeProfile | null = null;
  public customGraffitiQueue: string[] = [];
  private graffitiCursor = 0;
  public telemetryAllowed = true;

  constructor() {
    const tzCity = detectCityFromTimezone();
    this.city = tzCity;
    this.osLabel = detectOsLabel();
    this.screenLabel = detectScreenLabel();

    const nav = navigator as Navigator & { deviceMemory?: number };
    const timezone = (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      } catch {
        return 'UTC';
      }
    })();

    this.recon = {
      ip: 'Scanning...',
      city: tzCity,
      region: '',
      country: '',
      isp: 'Scanning...',
      asn: '',
      latitude: null,
      longitude: null,
      geoSource: 'browser-tz',
      serverHost: window.location.host || 'localhost:3000',
      serverNode: 'Probing...',
      serverRegion: timezone,
      serverRuntime: 'Express + Three.js',
      serverService: 'threshold-core',
      aiEngineOnline: false,
      pingMs: 0,
      gpuRenderer: detectGpuRenderer(),
      cpuCores: navigator.hardwareConcurrency || 4,
      memoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
      osLabel: this.osLabel,
      browserLabel: detectBrowserLabel(),
      screenLabel: this.screenLabel,
      timezone,
      language: navigator.language || 'en-US',
      networkType: detectNetworkType(),
      batteryPct: null,
      batteryCharging: null,
    };

    try {
      window.localStorage.removeItem(LEGACY_NAME_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_VISITS_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  public setTelemetryAllowed(allowed: boolean): void {
    this.telemetryAllowed = allowed;
    if (!allowed) {
      this.applyFictionalizedRecon();
    }
  }

  private applyFictionalizedRecon(): void {
    this.city = 'Sector 04 — Blackwood';
    this.recon = {
      ip: '10.96.4.19 [MASKED]',
      city: 'Sector 04 — Blackwood',
      region: 'Archive District',
      country: 'REDACTED',
      isp: 'Threshold Internal Relay',
      asn: 'AS-0000',
      latitude: null,
      longitude: null,
      geoSource: 'privacy-masked',
      serverHost: 'threshold.local',
      serverNode: 'archive-node-04',
      serverRegion: 'LOCAL-ISOLATED',
      serverRuntime: 'Three.js Local Engine',
      serverService: 'threshold-offline',
      aiEngineOnline: true,
      pingMs: 1,
      gpuRenderer: 'Isolated WebGL Renderer',
      cpuCores: 8,
      memoryGb: 16,
      osLabel: 'Workstation OS',
      browserLabel: 'Terminal Client',
      screenLabel: this.screenLabel,
      timezone: 'UTC+00:00',
      language: 'en-US',
      networkType: 'ISOLATED',
      batteryPct: null,
      batteryCharging: null,
    };
  }

  public async probeLiveEnvironment(): Promise<SubjectEnvironmentRecon> {
    if (!this.telemetryAllowed) {
      this.applyFictionalizedRecon();
      return this.recon;
    }

    // 1. Live Battery API probe (Chrome/Edge/Chromium)
    try {
      const nav = navigator as Navigator & {
        getBattery?: () => Promise<{ level: number; charging: boolean }>;
      };
      if (typeof nav.getBattery === 'function') {
        const bat = await nav.getBattery();
        this.recon.batteryPct = Math.round(bat.level * 100);
        this.recon.batteryCharging = Boolean(bat.charging);
      }
    } catch {
      // Battery API unavailable on this browser
    }

    // 2. Real Server + IP + Geolocation + Ping probe via /api/telemetry
    const t0 = performance.now();
    try {
      const res = await fetch('/api/telemetry', { cache: 'no-store' });
      const pingMs = Math.max(1, Math.round(performance.now() - t0));
      if (res.ok && this.telemetryAllowed) {
        const data = (await res.json()) as {
          ip?: string;
          city?: string;
          region?: string;
          country?: string;
          isp?: string;
          asn?: string;
          latitude?: number | null;
          longitude?: number | null;
          geoSource?: string;
          server?: {
            host?: string;
            nodeHostname?: string;
            region?: string;
            runtime?: string;
            serviceName?: string;
            aiEngineOnline?: boolean;
          };
        };

        this.recon = {
          ...this.recon,
          ip: data.ip || this.recon.ip,
          city: data.city && data.city !== 'Unresolved Sector' ? data.city : this.recon.city,
          region: data.region || '',
          country: data.country || '',
          isp: data.isp || 'Direct Link',
          asn: data.asn || '',
          latitude: typeof data.latitude === 'number' ? data.latitude : null,
          longitude: typeof data.longitude === 'number' ? data.longitude : null,
          geoSource: data.geoSource || 'server',
          serverHost: data.server?.host || this.recon.serverHost,
          serverNode: data.server?.nodeHostname || 'threshold-node',
          serverRegion: data.server?.region || this.recon.serverRegion,
          serverRuntime: data.server?.runtime || this.recon.serverRuntime,
          serverService: data.server?.serviceName || 'threshold-core',
          aiEngineOnline: Boolean(data.server?.aiEngineOnline),
          pingMs,
        };
        if (this.recon.city && this.recon.city !== 'Unknown Sector') {
          this.city = this.recon.city;
        }
      }
    } catch {
      this.recon.pingMs = Math.max(1, Math.round(performance.now() - t0));
    }

    return this.recon;
  }

  public applyIntakeProfile(profile: SubjectIntakeProfile, elapsedSec: number): void {
    this.intake = profile;
    const clean = sanitizePlayerName(profile.name);
    if (clean) {
      this.rawName = clean;
      this.source = 'intake';
      this.capturedAtSec = elapsedSec;
      this.revealed = true;
    }
    if (profile.dossier?.wallGraffitiLines?.length) {
      this.customGraffitiQueue = [...profile.dossier.wallGraffitiLines];
      this.graffitiCursor = 0;
    }
  }

  public setDossier(dossier: AiDossierResponse): void {
    if (this.intake) {
      this.intake = { ...this.intake, dossier };
    }
    if (dossier.wallGraffitiLines?.length) {
      this.customGraffitiQueue = [...dossier.wallGraffitiLines];
      this.graffitiCursor = 0;
    }
  }

  public get hasRealName(): boolean {
    return Boolean(this.rawName && this.rawName.length >= 2);
  }

  public get displayUpper(): string {
    return this.rawName ? this.rawName.toUpperCase() : 'SUBJECT';
  }

  public get phobiaLabel(): string {
    return this.intake?.phobia || 'darkness and being watched';
  }

  public getLocalTimeString(): string {
    try {
      return new Date().toLocaleTimeString([], {
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return 'this hour';
    }
  }

  public pickNextCustomGraffiti(): string {
    if (this.customGraffitiQueue.length > 0) {
      const line = this.customGraffitiQueue[this.graffitiCursor % this.customGraffitiQueue.length];
      this.graffitiCursor++;
      return line;
    }
    const name = this.displayUpper;
    const city = (this.recon.city || this.city || 'HERE').toUpperCase();
    const fallbacks = [
      `WE SEE YOU IN ${city}`,
      `${name} · DO NOT TURN AROUND`,
      `IT IS ${this.getLocalTimeString().toUpperCase()} · STILL AWAKE`,
      this.recon.batteryPct !== null
        ? `BATTERY ${this.recon.batteryPct}% · LIGHTS OUT SOON`
        : `${this.recon.osLabel.toUpperCase()} LINK COMPROMISED`,
      `IP ${this.recon.ip} · LOCKED IN`,
    ];
    const picked = fallbacks[this.graffitiCursor % fallbacks.length];
    this.graffitiCursor++;
    return picked;
  }

  public setPlayerName(
    raw: string,
    source: 'intake' | 'terminal' | 'visualizer',
    elapsedSec: number,
  ): string | null {
    const clean = sanitizePlayerName(raw);
    if (!clean) return null;
    this.rawName = clean;
    this.source = source;
    this.capturedAtSec = elapsedSec;
    return clean;
  }

  public getSnapshot(): PlayerIdentitySnapshot {
    return {
      rawName: this.rawName,
      hasRealName: this.hasRealName,
      city: this.city,
      osLabel: this.osLabel,
      screenLabel: this.screenLabel,
      visitCount: this.visitCount,
      revealed: this.revealed,
      source: this.source,
      recon: this.recon,
      intake: this.intake,
    };
  }
}
