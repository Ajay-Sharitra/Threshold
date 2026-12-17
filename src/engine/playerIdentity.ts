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
  source: 'terminal' | 'visualizer' | 'anonymous';
}

function sanitizePlayerName(raw: string): string | null {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9\s'-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 20);
  if (cleaned.length < 2) return null;

  return cleaned
    .split(' ')
    .map((part) => (part.length > 0 ? part[0].toUpperCase() + part.slice(1).toLowerCase() : ''))
    .join(' ');
}

function detectCityFromTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz || !tz.includes('/')) return 'that room';
    const rawCity = tz.split('/').pop() ?? '';
    const pretty = rawCity.replace(/_/g, ' ').trim();
    if (!pretty || /^(utc|gmt|etc)$/i.test(pretty)) return 'that room';
    return pretty;
  } catch {
    return 'that room';
  }
}

function detectOsLabel(): string {
  try {
    const ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/i.test(ua)) return 'iPhone';
    if (/Android/i.test(ua)) return 'Android';
    if (/Mac OS X|Macintosh/i.test(ua)) return 'Mac';
    if (/Windows/i.test(ua)) return 'Windows';
    if (/Linux/i.test(ua)) return 'Linux';
    return 'screen';
  } catch {
    return 'screen';
  }
}

function detectScreenLabel(): string {
  try {
    const w = window.screen?.width || window.innerWidth || 1280;
    const h = window.screen?.height || window.innerHeight || 720;
    return `${w} by ${h}`;
  } catch {
    return 'that screen';
  }
}

/**
 * Per-Session Fresh Player Identity Profiler:
 * - Always starts completely fresh every run (`rawName = null`, `revealed = false`) so naming,
 *   the Backrooms Exit Clearance Terminal trap, and the dramatic reveal reset every playthrough!
 * - Clears any stale saved name from localStorage on boot.
 * - Captures real live environment signals (timezone city, live local time, OS, screen resolution)
 *   for fourth-wall awareness even before/without signing a name.
 */
export class PlayerIdentityProfiler {
  public rawName: string | null = null;
  public source: PlayerIdentitySnapshot['source'] = 'anonymous';
  public readonly city: string;
  public readonly osLabel: string;
  public readonly screenLabel: string;
  public readonly visitCount = 1;
  public revealed = false;
  public capturedAtSec = -1;

  constructor() {
    this.city = detectCityFromTimezone();
    this.osLabel = detectOsLabel();
    this.screenLabel = detectScreenLabel();

    // Ensure every new run starts with a completely fresh identity (never reuse previous session's name)
    try {
      window.localStorage.removeItem(LEGACY_NAME_STORAGE_KEY);
      window.localStorage.removeItem(LEGACY_VISITS_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
  }

  public get hasRealName(): boolean {
    return Boolean(this.rawName && this.rawName.length >= 2);
  }

  public get displayUpper(): string {
    return this.rawName ? this.rawName.toUpperCase() : 'UNKNOWN';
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

  public setPlayerName(
    raw: string,
    source: 'terminal' | 'visualizer',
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
    };
  }
}
