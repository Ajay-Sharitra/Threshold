/**
 * THRESHOLD APOCALYPSE — PART 3 OF 3: THE FINAL FORM
 * Automated Validation Suite
 *
 * Verifies:
 * 1. Versioned Save v3 persistence, legacy v1 migration, backup snapshot & corruption recovery, export & reset.
 * 2. Deterministic UTC Daily Nightmare seed stability & progression-reactive 3D Menu Backdrop selection.
 * 3. All 12 Game Modes present with complete definitions & distinct titles.
 * 4. All 5 Graphics Presets, 8 Audio Buses, 16 Remappable Keybinds & Accessibility defaults.
 * 5. Consolidated 8-Domain Feature System Catalogue (100% integrated, >= 900 consolidated concepts).
 * 6. All 8 new Part 3 semantic storytelling props build valid Three.js meshes and place cleanly via SemanticRoomPlanner
 *    with >= 95/100 spatial quality score and zero warnings/center clutter.
 */

import * as THREE from 'three';
import {
  DEFAULT_ACCESSIBILITY,
  DEFAULT_AUDIO_BUSES,
  DEFAULT_KEYBINDS,
  GRAPHICS_PRESET_PROFILES,
  LEGACY_CAMPAIGN_KEY,
  SAVE_BACKUP_KEY,
  SAVE_SCHEMA_VERSION,
  SAVE_STORAGE_KEY,
  createDefaultSaveData,
  exportSaveJson,
  formatKeyCode,
  getDailyNightmareSeed,
  loadPersistentSave,
  migrateSavePayload,
  normalizeSettings,
  resetPersistentSave,
  resolveMenuBackdropForProgress,
  savePersistentData,
} from './saveManager';
import { GAME_MODE_DEFINITIONS } from './gameModes';
import {
  FEATURE_DOMAIN_LABELS,
  FEATURE_SYSTEM_CATALOGUE,
  FeatureDomainId,
  getTotalConsolidatedFeatureIdeas,
} from './featureCatalogue';
import {
  STORYTELLING_PROP_CATALOG,
  SemanticRoomPlanner,
  buildSemanticFurnitureGroup,
} from './semanticPlacement';
import { SeededRandom } from './prng';
import { EngineSettings, GameModeId, MenuBackdropId } from './types';

function assert(cond: boolean, message: string): void {
  if (!cond) {
    throw new Error(`[PART 3 VALIDATION FAILED] ${message}`);
  }
}

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

function testVersionedSaveSystem(): void {
  const mem = createMemoryStorage();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: mem };

  try {
    // 1. Legacy v1 campaign migration
    mem.setItem(
      LEGACY_CAMPAIGN_KEY,
      JSON.stringify({
        currentChapter: 2,
        highestUnlockedChapter: 4,
        totalClears: 3,
        bestClearTimeSec: 412.5,
      }),
    );
    const migrated = loadPersistentSave();
    assert(!migrated.recoveredFromBackup, 'Legacy migration should not flag backup recovery');
    assert(migrated.data.version === SAVE_SCHEMA_VERSION, `Expected schema v${SAVE_SCHEMA_VERSION}`);
    assert(migrated.data.campaign.highestUnlockedChapter === 4, 'Legacy chapter unlock must migrate');
    assert(migrated.data.campaign.totalClears === 3, 'Legacy totalClears must migrate');
    assert(migrated.data.campaign.bestClearTimeSec === 412.5, 'Legacy bestClearTimeSec must migrate');

    // 2. Save v3 persistence + automatic backup creation
    const updated = {
      ...migrated.data,
      progression: {
        ...migrated.data.progression,
        completedMissionCount: 7,
        discoveredLoreIds: ['lore_hosp_01', 'lore_bunk_01'],
        predatorEncountersLogged: 11,
      },
      lastSession: {
        mode: 'expedition' as GameModeId,
        biome: 'research' as const,
        seed: 774219,
        sectorNumber: 3,
      },
    };
    savePersistentData(updated);
    const reloaded = loadPersistentSave();
    assert(reloaded.data.progression.completedMissionCount === 7, 'Save v3 must persist completedMissionCount');
    assert(reloaded.data.lastSession?.seed === 774219, 'Save v3 must persist lastSession');
    assert(Boolean(mem.getItem(SAVE_BACKUP_KEY)), 'Second write must populate backup snapshot');

    // Save once more so backup holds completedMissionCount = 7
    savePersistentData({
      ...updated,
      progression: { ...updated.progression, completedMissionCount: 8 },
    });

    // 3. Corruption recovery from verified backup
    mem.setItem(SAVE_STORAGE_KEY, '{corrupt_json_payload!!!');
    const recovered = loadPersistentSave();
    assert(recovered.recoveredFromBackup, 'Corrupted primary save must recover from backup');
    assert(
      recovered.data.progression.completedMissionCount === 7,
      `Expected backup mission count 7, got ${recovered.data.progression.completedMissionCount}`,
    );

    // 4. Export JSON & Reset
    const exported = exportSaveJson(recovered.data);
    const parsedExport = JSON.parse(exported);
    assert(parsedExport.version === SAVE_SCHEMA_VERSION, 'Exported JSON must preserve schema version');

    const fresh = resetPersistentSave();
    assert(fresh.campaign.highestUnlockedChapter === 0, 'Reset must restore default chapter progress');
    assert(fresh.progression.completedMissionCount === 0, 'Reset must clear completedMissionCount');

    // 5. Defensive migration of null/malformed payloads
    const safeNull = migrateSavePayload(null);
    assert(safeNull.version === SAVE_SCHEMA_VERSION, 'migrateSavePayload(null) must return valid v3 save');
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
}

function testDailySeedAndMenuBackdrops(): void {
  const d1 = new Date('2026-12-19T01:15:00Z');
  const d2 = new Date('2026-12-19T23:45:00Z');
  const d3 = new Date('2026-12-20T00:05:00Z');

  const s1 = getDailyNightmareSeed(d1);
  const s2 = getDailyNightmareSeed(d2);
  const s3 = getDailyNightmareSeed(d3);

  assert(s1.seed === s2.seed && s1.biome === s2.biome, 'Same UTC day must produce identical daily seed & biome');
  assert(s1.dateLabel === '2026-12-19', `Unexpected date label: ${s1.dateLabel}`);
  assert(s1.seed !== s3.seed, 'Next UTC day must rotate to a new daily seed');

  // Verify all 5 progression-reactive menu backdrops are reachable
  const seen = new Set<MenuBackdropId>();
  for (let i = 0; i < 5; i++) {
    const save = createDefaultSaveData();
    save.progression.completedMissionCount = i;
    seen.add(resolveMenuBackdropForProgress('auto', save));
  }
  assert(seen.size === 5, `Expected all 5 auto menu backdrops reachable, got ${seen.size}`);
  assert(
    resolveMenuBackdropForProgress('empty_mall', createDefaultSaveData()) === 'empty_mall',
    'Explicit menuBackdrop override must be respected',
  );
}

function testGameModesAndSettingsProfiles(): void {
  const expectedModes: GameModeId[] = [
    'expedition',
    'nightmare_survival',
    'investigation',
    'containment',
    'infinite_descent',
    'nightmare_contracts',
    'observer',
    'sandbox',
    'daily_nightmare',
    'custom_nightmare',
    'campaign',
    'god_endless',
  ];

  const titles = new Set<string>();
  for (const id of expectedModes) {
    const def = GAME_MODE_DEFINITIONS[id];
    assert(Boolean(def), `Missing GameModeDefinition for ${id}`);
    assert(def.title.length > 3 && def.description.length > 20, `Incomplete metadata for mode ${id}`);
    titles.add(def.title);
  }
  assert(titles.size === expectedModes.length, 'All 12 game modes must have distinct titles');

  // Graphics presets
  const presetKeys: Array<keyof typeof GRAPHICS_PRESET_PROFILES> = [
    'cinematic',
    'ultra',
    'high',
    'medium',
    'low',
  ];
  for (const key of presetKeys) {
    const p = GRAPHICS_PRESET_PROFILES[key];
    assert(p && p.renderScalePct >= 75 && p.renderScalePct <= 115, `Invalid renderScalePct for ${key}`);
  }

  // 8 Audio buses
  const audioKeys = Object.keys(DEFAULT_AUDIO_BUSES);
  assert(audioKeys.length === 8, `Expected 8 audio buses, got ${audioKeys.length}`);
  for (const k of audioKeys) {
    const val = DEFAULT_AUDIO_BUSES[k as keyof typeof DEFAULT_AUDIO_BUSES];
    assert(val >= 0 && val <= 1, `Audio bus ${k} out of range: ${val}`);
  }

  // 16 Remappable keybinds
  const keybindKeys = Object.keys(DEFAULT_KEYBINDS);
  assert(keybindKeys.length === 16, `Expected 16 keybinds, got ${keybindKeys.length}`);
  assert(formatKeyCode('ShiftLeft') === 'Shift', 'formatKeyCode(ShiftLeft) failed');
  assert(formatKeyCode('KeyE') === 'E', 'formatKeyCode(KeyE) failed');

  // Accessibility defaults + normalizeSettings merge
  assert(DEFAULT_ACCESSIBILITY.subtitlesEnabled === true, 'Subtitles should default enabled');
  const baseSettings: EngineSettings = {
    biomePreference: 'seamless',
    vhsPreset: 'cinematic',
    monsterMode: 'stalking',
    flashlightOn: true,
    audioEnabled: true,
    audioVolume: 0.78,
    autoWalk: false,
    godMode: false,
    resolutionPreset: 'native',
    renderScalePct: 100,
    displayMode: 'windowed',
    graphicsQuality: 'high',
    shadowsEnabled: true,
    adaptiveDrs: true,
    showFpsCounter: false,
    fov: 76,
    mouseSensitivity: 1.0,
    invertY: false,
    headBob: true,
    optics: { filmGrain: 0.3, chromaticAberration: 0.25, vignette: 0.45, bloom: 0.5, lensDistortion: 0.2 },
    aiDifficulty: 'adaptive',
    allowTelemetry: true,
    allowPersistentMemory: true,
    audioBuses: { ...DEFAULT_AUDIO_BUSES },
    keybinds: { ...DEFAULT_KEYBINDS },
    accessibility: { ...DEFAULT_ACCESSIBILITY },
    menuBackdrop: 'auto',
  };
  const merged = normalizeSettings(
    { audioBuses: { ...DEFAULT_AUDIO_BUSES, predator: 0.95 }, accessibility: { ...DEFAULT_ACCESSIBILITY, highContrast: true } },
    baseSettings,
  );
  assert(merged.audioBuses?.predator === 0.95, 'normalizeSettings must preserve overridden audio bus');
  assert(merged.accessibility?.highContrast === true, 'normalizeSettings must preserve accessibility overrides');
}

function testFeatureCatalogue(): void {
  const domains: FeatureDomainId[] = [
    'WORLD',
    'PLAYER',
    'PREDATOR',
    'MISSIONS',
    'ENVIRONMENT',
    'GAME_MODES',
    'PRESENTATION',
    'PROGRESSION',
  ];
  for (const domain of domains) {
    assert(Boolean(FEATURE_DOMAIN_LABELS[domain]), `Missing label for domain ${domain}`);
    const modules = FEATURE_SYSTEM_CATALOGUE.filter((m) => m.domain === domain);
    assert(modules.length >= 1, `Domain ${domain} has zero feature modules`);
    for (const mod of modules) {
      assert(mod.status === 'integrated', `Module ${mod.id} must have status 'integrated'`);
    }
  }
  const totalIdeas = getTotalConsolidatedFeatureIdeas();
  assert(totalIdeas >= 900, `Expected >= 900 consolidated feature ideas, got ${totalIdeas}`);
}

function testSemanticStorytellingProps(): void {
  assert(STORYTELLING_PROP_CATALOG.length === 8, `Expected 8 storytelling props, got ${STORYTELLING_PROP_CATALOG.length}`);

  const mats = {
    wood: new THREE.MeshStandardMaterial({ color: 0x6b5138 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x737b84 }),
    accent: new THREE.MeshStandardMaterial({ color: 0xd6b87a }),
    fabric: new THREE.MeshStandardMaterial({ color: 0x454a54 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x1b1e24 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x99b3c4 }),
  };

  for (const entry of STORYTELLING_PROP_CATALOG) {
    // 1. Mesh geometry builder produces non-empty Three.js group with matching positive dimensions
    const built = buildSemanticFurnitureGroup(entry.kind, mats);
    assert(built.group.children.length >= 3, `Storytelling prop ${entry.kind} must have rich composite geometry`);
    assert(built.width > 0 && built.height > 0 && built.depth > 0, `Invalid bounds on ${entry.kind}`);

    // 2. SemanticRoomPlanner places each prop cleanly along walls/corners with zero warnings & score >= 95
    const planner = new SemanticRoomPlanner({
      cellKey: `test_${entry.kind}`,
      cx: 0,
      cz: 0,
      worldX: 0,
      worldZ: 0,
      biome: entry.biomes[0],
      roomType: 'corridor_chamber',
      width: 10,
      depth: 10,
      floorElevation: 0,
      ceilingHeight: 3.6,
      wallThickness: 0.34,
      openN: true,
      openS: false,
      openE: false,
      openW: false,
      hasStairs: false,
      centerSetpieceAllowed: false,
    });
    const rng = new SeededRandom(4242);
    const res = planner.tryPlaceProp(
      {
        id: `prop_${entry.kind}`,
        label: entry.label,
        category: entry.category,
        preferredZones: entry.preferredZones,
        width: entry.width,
        height: entry.height,
        depth: entry.depth,
        allowCenter: false,
      },
      rng,
    );
    assert(res.accepted && Boolean(res.record), `Failed to place storytelling prop ${entry.kind}: ${res.reason}`);

    const score = planner.evaluateQuality();
    assert(
      score.overall >= 95 && score.warnings.length === 0,
      `Spatial quality too low for ${entry.kind}: score=${score.overall}, warnings=${score.warnings.join('; ')}`,
    );
  }
}

function run(): void {
  testVersionedSaveSystem();
  testDailySeedAndMenuBackdrops();
  testGameModesAndSettingsProfiles();
  testFeatureCatalogue();
  testSemanticStorytellingProps();
  console.log(
    '[PART 3 FINAL FORM VALIDATION] PASS — Save v3 (migration/backup/recovery), Daily Seed, 5 Menu Backdrops, 12 Game Modes, 5 Graphics Presets, 8 Audio Buses, 16 Keybinds, 8-Domain Catalogue, and 8 Wall/Corner Storytelling Props verified.',
  );
}

run();
