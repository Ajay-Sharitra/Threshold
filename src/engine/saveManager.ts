import {
  AccessibilitySettings,
  AudioBusVolumes,
  BiomeType,
  EngineSettings,
  GameModeId,
  GraphicsQuality,
  KeybindMap,
  MenuBackdropId,
} from './types';

export const SAVE_SCHEMA_VERSION = 3;
export const SAVE_STORAGE_KEY = 'threshold_master_save_v3';
export const SAVE_BACKUP_KEY = 'threshold_master_save_v3_backup';
export const LEGACY_SETTINGS_KEY = 'threshold_settings_v1';
export const LEGACY_CAMPAIGN_KEY = 'threshold_campaign_save_v1';

export const DEFAULT_AUDIO_BUSES: AudioBusVolumes = {
  master: 0.78,
  ambience: 0.75,
  music: 0.62,
  environment: 0.85,
  player: 0.82,
  predator: 0.92,
  ui: 0.55,
  voice: 0.88,
};

export const DEFAULT_KEYBINDS: KeybindMap = {
  moveForward: 'KeyW',
  moveBack: 'KeyS',
  moveLeft: 'KeyA',
  moveRight: 'KeyD',
  sprint: 'ShiftLeft',
  crouch: 'KeyC',
  interact: 'KeyE',
  flashlight: 'KeyF',
  inventory: 'KeyI',
  map: 'Tab',
  recorder: 'KeyJ',
  decoy: 'KeyQ',
  flare: 'KeyG',
  medkit: 'KeyH',
  mission: 'KeyM',
  aiConsole: 'KeyV',
};

export const DEFAULT_ACCESSIBILITY: AccessibilitySettings = {
  subtitlesEnabled: true,
  subtitleSize: 'standard',
  textScale: 1.0,
  highContrast: false,
  colorblindIndicators: false,
  cameraShake: true,
  interactionSensitivity: 1.0,
  uiScale: 1.0,
};

export interface GraphicsPresetProfile {
  label: string;
  summary: string;
  shadowsEnabled: boolean;
  renderScalePct: number;
  exposure: number;
  optics: {
    filmGrain: number;
    chromaticAberration: number;
    vignette: number;
    bloom: number;
    lensDistortion: number;
  };
}

export const GRAPHICS_PRESET_PROFILES: Record<
  Exclude<GraphicsQuality, 'custom'>,
  GraphicsPresetProfile
> = {
  cinematic: {
    label: 'Cinematic',
    summary: 'Highest-quality PSX geometry, full texture detail, vertex snapping and optional legacy shadows.',
    shadowsEnabled: true,
    renderScalePct: 110,
    exposure: 1.08,
    optics: {
      filmGrain: 0.34,
      chromaticAberration: 0.28,
      vignette: 0.52,
      bloom: 0.68,
      lensDistortion: 0.22,
    },
  },
  ultra: {
    label: 'Cinematic',
    summary: 'Maximum PSX output quality with the full virtual pixel grid and texture detail.',
    shadowsEnabled: true,
    renderScalePct: 110,
    exposure: 1.08,
    optics: {
      filmGrain: 0.34,
      chromaticAberration: 0.28,
      vignette: 0.52,
      bloom: 0.68,
      lensDistortion: 0.22,
    },
  },
  high: {
    label: 'High',
    summary: 'Balanced PSX rendering with full-resolution output scaling and optional legacy shadows.',
    shadowsEnabled: true,
    renderScalePct: 100,
    exposure: 1.04,
    optics: {
      filmGrain: 0.38,
      chromaticAberration: 0.35,
      vignette: 0.46,
      bloom: 0.5,
      lensDistortion: 0.28,
    },
  },
  medium: {
    label: 'Medium',
    summary: 'Stable frame pacing with reduced render scale, disabled real-time shadows and the full PSX palette treatment.',
    shadowsEnabled: false,
    renderScalePct: 85,
    exposure: 1.02,
    optics: {
      filmGrain: 0.28,
      chromaticAberration: 0.2,
      vignette: 0.4,
      bloom: 0.28,
      lensDistortion: 0.16,
    },
  },
  low: {
    label: 'Low',
    summary: 'Performance-first PSX rendering with reduced output scale and disabled dynamic shadows.',
    shadowsEnabled: false,
    renderScalePct: 75,
    exposure: 1.0,
    optics: {
      filmGrain: 0.14,
      chromaticAberration: 0.0,
      vignette: 0.28,
      bloom: 0.0,
      lensDistortion: 0.0,
    },
  },
};

export interface MissionHistoryEntry {
  id: string;
  title: string;
  biome: BiomeType;
  seed: number;
  mode: GameModeId;
  completedAtIso: string;
  durationSec: number;
  outcome: 'completed' | 'aborted' | 'yielded';
  modifiers: string[];
}

export interface PersistentSaveData {
  version: number;
  updatedAtIso: string;
  campaign: {
    currentChapter: number;
    highestUnlockedChapter: number;
    totalClears: number;
    bestClearTimeSec: number | null;
  };
  progression: {
    unlockedEnvironments: BiomeType[];
    discoveredLoreIds: string[];
    predatorEncountersLogged: number;
    completedMissionCount: number;
    dailyBestSeedCompleted: number | null;
    achievements: string[];
  };
  lastSession: {
    mode: GameModeId;
    biome: BiomeType;
    seed: number;
    sectorNumber: number;
  } | null;
  missionHistory: MissionHistoryEntry[];
  worldMutationLog: Array<{ seed: number; biome: BiomeType; summary: string; timestampIso: string }>;
  predatorMemoryEnabled: boolean;
}

const STARTER_BIOMES: BiomeType[] = [
  'backrooms',
  'hospital',
  'mall',
  'research',
  'hotel',
  'bunker',
  'office',
  'metro',
];

export function createDefaultSaveData(): PersistentSaveData {
  return {
    version: SAVE_SCHEMA_VERSION,
    updatedAtIso: new Date().toISOString(),
    campaign: {
      currentChapter: 0,
      highestUnlockedChapter: 0,
      totalClears: 0,
      bestClearTimeSec: null,
    },
    progression: {
      unlockedEnvironments: [...STARTER_BIOMES],
      discoveredLoreIds: [],
      predatorEncountersLogged: 0,
      completedMissionCount: 0,
      dailyBestSeedCompleted: null,
      achievements: [],
    },
    lastSession: null,
    missionHistory: [],
    worldMutationLog: [],
    predatorMemoryEnabled: true,
  };
}

/** Deterministic daily seed computed from current UTC calendar date (YYYYMMDD). */
export function getDailyNightmareSeed(date: Date = new Date()): {
  seed: number;
  dateLabel: string;
  biome: BiomeType;
} {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  const dateLabel = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const raw = ((y * 10000 + m * 100 + d) ^ 0x5f3759df) >>> 0;
  const seed = ((raw * 2654435761) >>> 0) % 8999999 + 1000000;
  const dailyPool: BiomeType[] = [
    'hospital',
    'research',
    'bunker',
    'hotel',
    'metro',
    'industrial',
    'water_treatment',
    'warehouse',
    'office',
    'airport',
    'parking',
    'cavern',
    'apartments',
    'fracture',
  ];
  const biome = dailyPool[seed % dailyPool.length];
  return { seed, dateLabel, biome };
}

/** Resolves the cinematic menu 3D environment based on user preference or player progression. */
export function resolveMenuBackdropForProgress(
  pref: MenuBackdropId | 'auto' | undefined,
  save: PersistentSaveData,
): MenuBackdropId {
  if (pref && pref !== 'auto') return pref;
  const completed = save.progression.completedMissionCount + save.campaign.highestUnlockedChapter;
  const sequence: MenuBackdropId[] = [
    'security_room',
    'research_corridor',
    'empty_mall',
    'hotel_reception',
    'institutional_hallway',
  ];
  return sequence[completed % sequence.length];
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/** Validates and migrates any save payload (v1, v2, or partial v3) into a clean v3 PersistentSaveData. */
export function migrateSavePayload(raw: unknown): PersistentSaveData {
  const base = createDefaultSaveData();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;

  // Migrate legacy v1 campaign-only structure if detected
  if (typeof obj.highestUnlockedChapter === 'number' && !obj.campaign) {
    base.campaign.currentChapter = Math.max(0, Math.min(5, Number(obj.currentChapter ?? 0)));
    base.campaign.highestUnlockedChapter = Math.max(0, Math.min(5, Number(obj.highestUnlockedChapter)));
    base.campaign.totalClears = Math.max(0, Number(obj.totalClears ?? 0));
    base.campaign.bestClearTimeSec =
      typeof obj.bestClearTimeSec === 'number' ? obj.bestClearTimeSec : null;
    return base;
  }

  const c = (obj.campaign ?? {}) as Record<string, unknown>;
  base.campaign.currentChapter = Math.max(0, Math.min(5, Number(c.currentChapter ?? 0) || 0));
  base.campaign.highestUnlockedChapter = Math.max(
    base.campaign.currentChapter,
    Math.min(5, Number(c.highestUnlockedChapter ?? 0) || 0),
  );
  base.campaign.totalClears = Math.max(0, Number(c.totalClears ?? 0) || 0);
  base.campaign.bestClearTimeSec =
    typeof c.bestClearTimeSec === 'number' && Number.isFinite(c.bestClearTimeSec)
      ? c.bestClearTimeSec
      : null;

  const p = (obj.progression ?? {}) as Record<string, unknown>;
  if (Array.isArray(p.unlockedEnvironments)) {
    const merged = new Set<BiomeType>([
      ...STARTER_BIOMES,
      ...(p.unlockedEnvironments.filter((x): x is BiomeType => typeof x === 'string') as BiomeType[]),
    ]);
    base.progression.unlockedEnvironments = Array.from(merged);
  }
  if (Array.isArray(p.discoveredLoreIds)) {
    base.progression.discoveredLoreIds = Array.from(
      new Set(p.discoveredLoreIds.filter((x): x is string => typeof x === 'string')),
    );
  }
  base.progression.predatorEncountersLogged = Math.max(0, Number(p.predatorEncountersLogged ?? 0) || 0);
  base.progression.completedMissionCount = Math.max(0, Number(p.completedMissionCount ?? 0) || 0);
  base.progression.dailyBestSeedCompleted =
    typeof p.dailyBestSeedCompleted === 'number' ? p.dailyBestSeedCompleted : null;
  if (Array.isArray(p.achievements)) {
    base.progression.achievements = Array.from(
      new Set(p.achievements.filter((x): x is string => typeof x === 'string')),
    );
  }

  if (obj.lastSession && typeof obj.lastSession === 'object') {
    const ls = obj.lastSession as Record<string, unknown>;
    if (typeof ls.mode === 'string' && typeof ls.biome === 'string' && typeof ls.seed === 'number') {
      base.lastSession = {
        mode: ls.mode as GameModeId,
        biome: ls.biome as BiomeType,
        seed: ls.seed,
        sectorNumber: Math.max(1, Number(ls.sectorNumber ?? 1) || 1),
      };
    }
  }

  if (Array.isArray(obj.missionHistory)) {
    base.missionHistory = obj.missionHistory
      .filter((m): m is MissionHistoryEntry => Boolean(m && typeof m === 'object' && typeof (m as MissionHistoryEntry).title === 'string'))
      .slice(0, 40);
  }
  if (Array.isArray(obj.worldMutationLog)) {
    base.worldMutationLog = obj.worldMutationLog.slice(0, 30) as PersistentSaveData['worldMutationLog'];
  }
  if (typeof obj.predatorMemoryEnabled === 'boolean') {
    base.predatorMemoryEnabled = obj.predatorMemoryEnabled;
  }

  base.version = SAVE_SCHEMA_VERSION;
  base.updatedAtIso =
    typeof obj.updatedAtIso === 'string' ? obj.updatedAtIso : new Date().toISOString();
  return base;
}

export function loadPersistentSave(): { data: PersistentSaveData; recoveredFromBackup: boolean } {
  const storage = getSafeStorage();
  if (!storage) return { data: createDefaultSaveData(), recoveredFromBackup: false };

  const primaryRaw = storage.getItem(SAVE_STORAGE_KEY);
  if (primaryRaw) {
    try {
      const parsed = JSON.parse(primaryRaw);
      return { data: migrateSavePayload(parsed), recoveredFromBackup: false };
    } catch {
      // Primary corrupted -> attempt backup recovery!
      const backupRaw = storage.getItem(SAVE_BACKUP_KEY);
      if (backupRaw) {
        try {
          const recovered = migrateSavePayload(JSON.parse(backupRaw));
          storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(recovered));
          return { data: recovered, recoveredFromBackup: true };
        } catch {
          // Fall through to legacy/default
        }
      }
    }
  }

  // Migrate legacy v1 campaign save automatically
  const legacyRaw = storage.getItem(LEGACY_CAMPAIGN_KEY);
  if (legacyRaw) {
    try {
      const migrated = migrateSavePayload(JSON.parse(legacyRaw));
      savePersistentData(migrated);
      return { data: migrated, recoveredFromBackup: false };
    } catch {
      // Ignore corrupt legacy data
    }
  }

  return { data: createDefaultSaveData(), recoveredFromBackup: false };
}

export function savePersistentData(data: PersistentSaveData): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    const previous = storage.getItem(SAVE_STORAGE_KEY);
    if (previous) {
      // Always keep a verified backup snapshot before overwriting primary
      storage.setItem(SAVE_BACKUP_KEY, previous);
    }
    const payload: PersistentSaveData = {
      ...data,
      version: SAVE_SCHEMA_VERSION,
      updatedAtIso: new Date().toISOString(),
    };
    storage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors cleanly
  }
}

export function exportSaveJson(data: PersistentSaveData): string {
  return JSON.stringify(data, null, 2);
}

export function resetPersistentSave(): PersistentSaveData {
  const fresh = createDefaultSaveData();
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.removeItem(SAVE_STORAGE_KEY);
      storage.removeItem(SAVE_BACKUP_KEY);
      storage.removeItem(LEGACY_CAMPAIGN_KEY);
    } catch {
      // Ignore
    }
  }
  savePersistentData(fresh);
  return fresh;
}

export function normalizeSettings(partial: Partial<EngineSettings>, base: EngineSettings): EngineSettings {
  return {
    ...base,
    ...partial,
    optics: {
      ...base.optics,
      ...(partial.optics ?? {}),
    },
    audioBuses: {
      ...DEFAULT_AUDIO_BUSES,
      ...(base.audioBuses ?? {}),
      ...(partial.audioBuses ?? {}),
    },
    keybinds: {
      ...DEFAULT_KEYBINDS,
      ...(base.keybinds ?? {}),
      ...(partial.keybinds ?? {}),
    },
    accessibility: {
      ...DEFAULT_ACCESSIBILITY,
      ...(base.accessibility ?? {}),
      ...(partial.accessibility ?? {}),
    },
    menuBackdrop: partial.menuBackdrop ?? base.menuBackdrop ?? 'auto',
  };
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  switch (code) {
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'Shift';
    case 'ControlLeft':
    case 'ControlRight':
      return 'Ctrl';
    case 'Space':
      return 'Space';
    case 'Tab':
      return 'Tab';
    case 'Escape':
      return 'Esc';
    default:
      return code;
  }
}
