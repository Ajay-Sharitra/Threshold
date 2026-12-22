/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { LiminalEngine } from './engine/LiminalEngine';
import {
  AiMindTelemetry,
  AiOverrideCommand,
  AiPovCameraMode,
  BiomePreference,
  BiomeType,
  CustomNightmareConfig,
  EngineSettings,
  ExpeditionSectorOption,
  GameModeId,
  GameScreenState,
  HudSnapshot,
  InventoryItemId,
  LoadingStageSnapshot,
  MemoryVaultSnapshot,
  SubjectEnvironmentRecon,
  SubjectIntakeProfile,
  ViewportRect,
} from './engine/types';
import {
  CAMPAIGN_CHAPTERS,
  CampaignSaveData,
  loadCampaignSave,
  saveCampaignProgress,
} from './engine/gameCampaign';
import { createInitialExpeditionProgress } from './engine/missionGenerator';
import {
  DEFAULT_ACCESSIBILITY,
  DEFAULT_AUDIO_BUSES,
  DEFAULT_KEYBINDS,
  exportSaveJson,
  loadPersistentSave,
  normalizeSettings,
  PersistentSaveData,
  resetPersistentSave,
  resolveMenuBackdropForProgress,
  savePersistentData,
} from './engine/saveManager';
import { CamcorderHud } from './components/CamcorderHud';
import { AiMindVisualizer } from './components/AiMindVisualizer';
import { ExitClearanceTerminal } from './components/ExitClearanceTerminal';
import { GameScreens } from './components/GameScreens';
import { MissionDebuggerModal } from './components/MissionDebuggerModal';
import { MissionInteractiveModal } from './components/MissionInteractiveModal';
import { PreGameDossier } from './components/PreGameDossier';
import { FieldToolsOverlay, FieldToolsTab } from './components/FieldToolsOverlay';
import { InventoryOverlay } from './components/InventoryOverlay';
import { MissionBriefingModal } from './components/MissionBriefingModal';
import { SectorLoadingOverlay } from './components/SectorLoadingOverlay';
import { StoryCutscene } from './components/StoryCutscene';
import { getChapterIntroCutscene, STORY_CUTSCENES, StoryCutsceneId } from './engine/storyCampaign';

const SETTINGS_STORAGE_KEY = 'threshold_settings_v1';
const PERFORMANCE_SETTINGS_MIGRATION_KEY = 'threshold_perf_profile_migrated_v1';

export interface DesktopZipStatus {
  ready: boolean;
  fileName: string;
  sizeMb: string | null;
  downloadUrl: string;
}

const INITIAL_SETTINGS: EngineSettings = {
  biomePreference: 'backrooms',
  vhsPreset: '1996',
  monsterMode: 'stalking',
  flashlightOn: true,
  audioEnabled: true,
  audioVolume: 0.75,
  audioBuses: { ...DEFAULT_AUDIO_BUSES },
  autoWalk: false,
  godMode: true,
  resolutionPreset: 'native',
  renderScalePct: 85,
  displayMode: 'windowed',
  graphicsQuality: 'medium',
  shadowsEnabled: false,
  adaptiveDrs: true,
  showFpsCounter: false,
  fov: 72,
  mouseSensitivity: 1.0,
  invertY: false,
  headBob: true,
  optics: {
    filmGrain: 0.36,
    chromaticAberration: 0.32,
    vignette: 0.48,
    bloom: 0.55,
    lensDistortion: 0.25,
  },
  aiDifficulty: 'adaptive',
  allowTelemetry: true,
  allowPersistentMemory: true,
  keybinds: { ...DEFAULT_KEYBINDS },
  accessibility: { ...DEFAULT_ACCESSIBILITY },
  menuBackdrop: 'security_room',
};

function loadPersistedSettings(saveData: PersistentSaveData): EngineSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      window.localStorage.setItem(PERFORMANCE_SETTINGS_MIGRATION_KEY, '1');
      return {
        ...INITIAL_SETTINGS,
        menuBackdrop: resolveMenuBackdropForProgress('auto', saveData),
      };
    }
    const parsed = JSON.parse(raw) as Partial<EngineSettings>;
    const normalized = normalizeSettings(parsed, INITIAL_SETTINGS);

    // One-time migration: previous builds persisted High/Cinematic settings and
    // shadows, which are too aggressive for the common 8 GB / midrange GPU profile.
    // Start the upgraded build in a stable baseline; players can raise quality manually.
    if (window.localStorage.getItem(PERFORMANCE_SETTINGS_MIGRATION_KEY) !== '1') {
      normalized.graphicsQuality = 'medium';
      normalized.shadowsEnabled = false;
      normalized.renderScalePct = Math.min(normalized.renderScalePct || 85, 85);
      const { autoWalk: _omitAutoWalk, ...migratedSettings } = normalized;
      void _omitAutoWalk;
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(migratedSettings));
      window.localStorage.setItem(PERFORMANCE_SETTINGS_MIGRATION_KEY, '1');
    }

    return {
      ...normalized,
      autoWalk: false,
      menuBackdrop: resolveMenuBackdropForProgress(parsed.menuBackdrop, saveData),
    };
  } catch {
    return INITIAL_SETTINGS;
  }
}

function persistSettings(settings: EngineSettings): void {
  try {
    const { autoWalk: _omit, ...toSave } = settings;
    void _omit;
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(toSave));
  } catch {
    // Ignore storage quota errors
  }
}

const FIRST_CHAPTER = CAMPAIGN_CHAPTERS[0];

const INITIAL_RECON: SubjectEnvironmentRecon = {
  ip: 'Scanning...',
  city: 'Scanning...',
  region: '',
  country: '',
  isp: 'Probing network...',
  asn: '',
  latitude: null,
  longitude: null,
  geoSource: 'browser',
  serverHost: typeof window !== 'undefined' ? window.location.host : 'localhost:3000',
  serverNode: 'Probing...',
  serverRegion: 'Resolving...',
  serverRuntime: 'Express + Three.js',
  serverService: 'threshold-core',
  aiEngineOnline: false,
  pingMs: 0,
  gpuRenderer: 'Scanning GPU...',
  cpuCores: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4,
  memoryGb: null,
  osLabel: 'Detecting...',
  browserLabel: 'Detecting...',
  screenLabel: '1280×720',
  timezone: 'UTC',
  language: 'en-US',
  networkType: 'Broadband',
  batteryPct: null,
  batteryCharging: null,
};

const INITIAL_HUD: HudSnapshot = {
  biomeLabel: FIRST_CHAPTER.title,
  biomeType: FIRST_CHAPTER.biome,
  chapterIndex: 0,
  chapterNumberLabel: FIRST_CHAPTER.numberLabel,
  chapterTitle: FIRST_CHAPTER.title,
  chapterSubtitle: FIRST_CHAPTER.subtitle,
  zoneName: 'Entry Vestibule',
  campaignMode: true,
  gameMode: 'campaign',
  modeTitle: 'Six-Chapter Campaign',
  descentFloor: 1,
  objectiveLabel: `${FIRST_CHAPTER.actionVerb} 3 ${FIRST_CHAPTER.objectivePlural} (0/3)`,
  objectivesCompleted: 0,
  objectivesRequired: 3,
  exitUnlocked: false,
  nearestTargetDistM: null,
  nearestTargetAngleRad: 0,
  nearestTargetLabel: null,
  staminaPct: 100,
  batteryPct: 100,
  composurePct: 100,
  oxygenPct: 100,
  showOxygenHud: false,
  temperatureC: 20.5,
  showTemperatureHud: false,
  evidenceCollected: 0,
  evidenceTotal: 16,
  predatorFsmState: 'DORMANT',
  aiPersonalityLabel: 'The Watcher',
  worldSeed: 19961014,
  gravityInverted: false,
  activeLoreDoc: null,
  floorLevel: 1,
  cellX: 0,
  cellZ: 0,
  roomSerial: 1,
  visitCount: 1,
  layoutShifts: 0,
  dreadLevel: 8,
  adaptedBiomeLabel: null,
  predatorErosionPct: 0,
  neuralAccuracyPct: 20,
  neuralPredictedMove: 'ADVANCE',
  neuralSteps: 0,
  aiPhase: 0,
  aiPhaseLabel: 'PHASE 0 · DORMANT LISTENING',
  aiIntelligencePct: 0,
  godMode: true,
  chaosLevelPct: 35,
  directorStatus: 'AUTONOMOUS READY',
  activeDoctrine: 'ADAPTIVE PREDATION',
  synthesizedLevelsCount: 0,
  playerName: null,
  playerCity: 'Scanning...',
  playerIp: 'Scanning...',
  nameRevealed: false,
  hudHijackText: null,
  vaultUnearthedCount: 0,
  vaultTotalIndexed: 0,
  activeProjectedFile: null,
  fps: 60,
  renderScalePct: 100,
  activeAnomalyLabel: null,
  interactionPrompt: null,
  inspectMessage: null,
  inspectIsTrauma: false,
  tapeSeconds: 0,
  pointerLocked: false,
  webglFailed: false,
  activeMission: null,
  envSystems: {
    powerOnline: true,
    emergencyLighting: false,
    waterFlooded: false,
    waterLevelM: 0,
    pumpsRunning: false,
    ventilationOnline: true,
    airQualityPct: 100,
    securityActive: false,
    camerasAlerted: false,
    elevatorPowered: true,
    machineryDistractionSec: 0,
    barricadesActive: 0,
  },
  inventory: {
    keyItems: [],
    noiseDecoys: 1,
    chemFlares: 2,
    medKits: 1,
    flashLures: 0,
    bypassCharges: 0,
    equippedTool: 'flashlight',
    decodedCodes: [],
    items: [],
  },
  isCrouching: false,
  isHiding: false,
  noiseLevelPct: 0,
  visibilityPct: 28,
  architecturalStyle: 'institutional',
  activePuzzleNode: null,
  activeMoralNode: null,
  expedition: createInitialExpeditionProgress(),
};

const INITIAL_VAULT: MemoryVaultSnapshot = {
  granted: false,
  folderLabel: null,
  totalIndexed: 0,
  unearthedCount: 0,
  imageCount: 0,
  audioCount: 0,
  textCount: 0,
  recentArtifacts: [],
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<LiminalEngine | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [saveData, setSaveData] = useState<PersistentSaveData>(() => loadPersistentSave().data);
  const [gameState, setGameState] = useState<GameScreenState>('title');
  const [recon, setRecon] = useState<SubjectEnvironmentRecon>(INITIAL_RECON);
  const [reconLoading, setReconLoading] = useState(true);
  const [memoryVault, setMemoryVault] = useState<MemoryVaultSnapshot>(INITIAL_VAULT);
  const [campaignSave, setCampaignSave] = useState<CampaignSaveData>(() => loadCampaignSave());
  const [settings, setSettings] = useState<EngineSettings>(() =>
    loadPersistedSettings(loadPersistentSave().data),
  );
  const [desktopZip, setDesktopZip] = useState<DesktopZipStatus>({
    ready: false,
    fileName: 'THRESHOLD-Windows-x64.zip',
    sizeMb: null,
    downloadUrl: '/api/download-windows-exe',
  });
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [loadingStage, setLoadingStage] = useState<LoadingStageSnapshot | null>(null);
  const [visualizerOpen, setVisualizerOpen] = useState(false);
  const [missionDebuggerOpen, setMissionDebuggerOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [fieldToolsOpen, setFieldToolsOpen] = useState(false);
  const [fieldToolsTab, setFieldToolsTab] = useState<FieldToolsTab>('map');
  const [povMode, setPovMode] = useState<AiPovCameraMode>('entity_eyes');
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [mindTelemetry, setMindTelemetry] = useState<AiMindTelemetry | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [storyScene, setStoryScene] = useState<StoryCutsceneId | null>(null);
  const resumeAfterStoryRef = useRef(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const hudRef = useRef(hud);
  hudRef.current = hud;
  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  // Apply Accessibility CSS tokens & High Contrast class live
  useEffect(() => {
    const acc = settings.accessibility ?? DEFAULT_ACCESSIBILITY;
    document.documentElement.style.setProperty('--ui-scale', String(acc.uiScale));
    document.documentElement.style.setProperty('--text-scale', String(acc.textScale));
    if (acc.highContrast) {
      document.documentElement.classList.add('high-contrast');
    } else {
      document.documentElement.classList.remove('high-contrast');
    }
  }, [settings.accessibility]);

  // Persist Lore & Biome discoveries automatically into v3 Save Archive
  useEffect(() => {
    if (hud.activeLoreDoc) {
      const loreId = hud.activeLoreDoc.id;
      setSaveData((prev) => {
        if (prev.progression.discoveredLoreIds.includes(loreId)) return prev;
        const next: PersistentSaveData = {
          ...prev,
          progression: {
            ...prev.progression,
            discoveredLoreIds: [...prev.progression.discoveredLoreIds, loreId],
          },
          updatedAtIso: new Date().toISOString(),
        };
        savePersistentData(next);
        return next;
      });
    }
  }, [hud.activeLoreDoc]);

  useEffect(() => {
    const biome = hud.biomeType;
    setSaveData((prev) => {
      if (prev.progression.unlockedEnvironments.includes(biome)) return prev;
      const next: PersistentSaveData = {
        ...prev,
        progression: {
          ...prev.progression,
          unlockedEnvironments: [...prev.progression.unlockedEnvironments, biome],
        },
        updatedAtIso: new Date().toISOString(),
      };
      savePersistentData(next);
      return next;
    });
  }, [hud.biomeType]);

  const handlePlayUiCue = useCallback(
    (kind: 'hover' | 'click' | 'confirm' | 'alert' | 'error') => {
      engineRef.current?.playUiCue(kind);
    },
    [],
  );

  const handleFinishStoryCutscene = useCallback(() => {
    const shouldResume = resumeAfterStoryRef.current;
    resumeAfterStoryRef.current = false;
    setStoryScene(null);
    if (shouldResume) {
      engineRef.current?.setGameState('playing');
    }
  }, []);

  const updateSettings = useCallback((partial: Partial<EngineSettings>) => {
    setSettings((prev) => {
      const next: EngineSettings = {
        ...prev,
        ...partial,
        optics: partial.optics ? { ...prev.optics, ...partial.optics } : prev.optics,
        audioBuses: partial.audioBuses
          ? { ...(prev.audioBuses ?? DEFAULT_AUDIO_BUSES), ...partial.audioBuses }
          : prev.audioBuses,
        keybinds: partial.keybinds
          ? { ...(prev.keybinds ?? DEFAULT_KEYBINDS), ...partial.keybinds }
          : prev.keybinds,
        accessibility: partial.accessibility
          ? { ...(prev.accessibility ?? DEFAULT_ACCESSIBILITY), ...partial.accessibility }
          : prev.accessibility,
      };
      persistSettings(next);
      engineRef.current?.unlockAudio();
      engineRef.current?.updateSettings(next);
      if (partial.allowTelemetry !== undefined && engineRef.current) {
        setRecon(engineRef.current.getReconSnapshot());
        if (partial.allowTelemetry) {
          setReconLoading(true);
          void engineRef.current.probeEnvironment().then((liveRecon) => {
            setRecon(liveRecon);
            setReconLoading(false);
          });
        } else {
          setReconLoading(false);
        }
      }
      return next;
    });
  }, []);

  const resetSettings = useCallback(() => {
    setSettings(() => {
      persistSettings(INITIAL_SETTINGS);
      engineRef.current?.unlockAudio();
      engineRef.current?.updateSettings(INITIAL_SETTINGS);
      return INITIAL_SETTINGS;
    });
  }, []);

  const setVisualizerState = useCallback(
    (nextOpen: boolean) => {
      setVisualizerOpen(nextOpen);
      updateSettings({ autoWalk: nextOpen });
      engineRef.current?.setVisualizerOpen(nextOpen);
      if (nextOpen && engineRef.current) {
        setMindTelemetry(engineRef.current.getAiMindTelemetry());
      }
    },
    [updateSettings],
  );

  const handleToggleVisualizer = useCallback(() => {
    setVisualizerOpen((prev) => {
      const next = !prev;
      updateSettings({ autoWalk: next });
      engineRef.current?.setVisualizerOpen(next);
      if (next && engineRef.current) {
        setMindTelemetry(engineRef.current.getAiMindTelemetry());
      }
      return next;
    });
  }, [updateSettings]);

  const handleStartChapter = useCallback((chapterIndex: number, resetClock: boolean) => {
    setVisualizerOpen(false);
    setInventoryOpen(false);
    setBriefingOpen(false);
    engineRef.current?.setVisualizerOpen(false);
    engineRef.current?.unlockAudio();
    engineRef.current?.startChapter(chapterIndex, resetClock);
    // Freeze simulation while the chapter's authored cinematic plays.
    engineRef.current?.setGameState('paused');
    resumeAfterStoryRef.current = true;
    setStoryScene(getChapterIntroCutscene(chapterIndex).id);
    setCampaignSave((prev) => {
      const next: CampaignSaveData = {
        ...prev,
        currentChapter: chapterIndex,
        highestUnlockedChapter: Math.max(prev.highestUnlockedChapter, chapterIndex),
      };
      saveCampaignProgress(next);
      return next;
    });
    setSaveData((prev) => {
      const next: PersistentSaveData = {
        ...prev,
        lastSession: {
          mode: 'campaign',
          biome: CAMPAIGN_CHAPTERS[chapterIndex]?.biome ?? 'backrooms',
          seed: hudRef.current.worldSeed,
          sectorNumber: chapterIndex + 1,
        },
        campaign: {
          ...prev.campaign,
          currentChapter: chapterIndex,
          highestUnlockedChapter: Math.max(prev.campaign.highestUnlockedChapter, chapterIndex),
        },
        updatedAtIso: new Date().toISOString(),
      };
      savePersistentData(next);
      return next;
    });
  }, []);

  const handleStartCartArena = useCallback(() => {
    setVisualizerOpen(false);
    setInventoryOpen(false);
    engineRef.current?.setVisualizerOpen(false);
    engineRef.current?.unlockAudio();
    engineRef.current?.startCartTestArena();
  }, []);

  const handleStartGodModeEndless = useCallback(() => {
    setVisualizerOpen(false);
    setMissionDebuggerOpen(false);
    setInventoryOpen(false);
    engineRef.current?.setVisualizerOpen(false);
    setSettings((prev) => ({ ...prev, godMode: true, autoWalk: false }));
    engineRef.current?.startGodModeEndless();
  }, []);

  const handleStartExpedition = useCallback((option?: ExpeditionSectorOption) => {
    setVisualizerOpen(false);
    setMissionDebuggerOpen(false);
    setInventoryOpen(false);
    engineRef.current?.setVisualizerOpen(false);
    setSettings((prev) => ({ ...prev, godMode: false, autoWalk: false }));
    engineRef.current?.startProceduralExpedition(option);
    setSaveData((prev) => {
      const next: PersistentSaveData = {
        ...prev,
        lastSession: {
          mode: 'expedition',
          biome: option?.biome ?? hudRef.current.biomeType,
          seed: option?.seed ?? hudRef.current.worldSeed,
          sectorNumber: hudRef.current.expedition.sectorNumber,
        },
        updatedAtIso: new Date().toISOString(),
      };
      savePersistentData(next);
      return next;
    });
  }, []);

  const handleRegenerateMissionDebug = useCallback((seed?: number, biome?: BiomeType) => {
    setVisualizerOpen(false);
    engineRef.current?.setVisualizerOpen(false);
    engineRef.current?.regenerateMissionDebug(seed, biome);
  }, []);

  const handleSubmitPuzzleCode = useCallback((nodeId: string, code: string) => {
    if (!engineRef.current) return { ok: false, message: 'Engine offline.' };
    return engineRef.current.submitPuzzleCode(nodeId, code);
  }, []);

  const handleSelectMoralChoice = useCallback((nodeId: string, choiceId: string) => {
    engineRef.current?.selectMoralChoice(nodeId, choiceId);
  }, []);

  const handleDismissMissionModal = useCallback(() => {
    engineRef.current?.dismissMissionModal();
  }, []);

  const handleStartSandbox = useCallback((biome: BiomePreference) => {
    setVisualizerOpen(false);
    setInventoryOpen(false);
    engineRef.current?.setVisualizerOpen(false);
    engineRef.current?.unlockAudio();
    setSettings((prev) => ({ ...prev, biomePreference: biome, autoWalk: false }));
    engineRef.current?.startSandboxMode(biome);
  }, []);

  const handleStartGameMode = useCallback(
    (mode: GameModeId, custom?: CustomNightmareConfig) => {
      setVisualizerOpen(false);
      setInventoryOpen(false);
      engineRef.current?.setVisualizerOpen(false);
      engineRef.current?.unlockAudio();
      if (mode === 'campaign') {
        handleStartChapter(0, true);
        return;
      }
      if (mode === 'god_endless') {
        handleStartGodModeEndless();
        return;
      }
      if (mode === 'sandbox') {
        handleStartSandbox('seamless');
        return;
      }
      setSettings((prev) => ({
        ...prev,
        autoWalk: false,
        monsterMode:
          mode === 'observer' ? 'off' : prev.monsterMode === 'off' ? 'stalking' : prev.monsterMode,
        aiDifficulty: custom?.aiDifficulty ?? prev.aiDifficulty,
      }));
      engineRef.current?.startGameMode(mode, custom);
      setSaveData((prev) => {
        const next: PersistentSaveData = {
          ...prev,
          lastSession: {
            mode,
            biome: custom?.biome ?? hudRef.current.biomeType,
            seed: custom?.seed ?? hudRef.current.worldSeed,
            sectorNumber: 1,
          },
          updatedAtIso: new Date().toISOString(),
        };
        savePersistentData(next);
        return next;
      });
    },
    [handleStartChapter, handleStartGodModeEndless, handleStartSandbox],
  );

  const handleDismissLore = useCallback(() => {
    engineRef.current?.dismissLoreOverlay();
  }, []);

  const handleResetAiMemory = useCallback(() => {
    engineRef.current?.resetAiMemory();
    if (engineRef.current && visualizerOpen) {
      setMindTelemetry(engineRef.current.getAiMindTelemetry());
    }
  }, [visualizerOpen]);

  const handleExportAiMemory = useCallback(() => {
    const json = engineRef.current?.exportAiMemoryJson();
    if (!json) return;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `threshold-ai-memory-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, []);

  const handleExportSaveJson = useCallback(() => {
    const json = exportSaveJson(saveData);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `threshold-save-v${saveData.version}-${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }, [saveData]);

  const handleResetSaveData = useCallback(() => {
    const fresh = resetPersistentSave();
    setSaveData(fresh);
    setCampaignSave(fresh.campaign);
    saveCampaignProgress(fresh.campaign);
    engineRef.current?.playUiCue('alert');
  }, []);

  const handleClearMemoryVault = useCallback(() => {
    if (!engineRef.current) return;
    const snap = engineRef.current.clearMemoryVault();
    setMemoryVault(snap);
    if (visualizerOpen) {
      setMindTelemetry(engineRef.current.getAiMindTelemetry());
    }
  }, [visualizerOpen]);

  const handleCompleteIntake = useCallback(
    (profile: SubjectIntakeProfile, launchMode: 'god_endless' | 'campaign' | 'title') => {
      setSettings((prev) => ({ ...prev, godMode: profile.godMode }));
      engineRef.current?.applyIntakeProfile(profile);
      if (launchMode === 'god_endless') {
        handleStartGodModeEndless();
      } else if (launchMode === 'campaign') {
        handleStartChapter(0, true);
      } else {
        engineRef.current?.setGameState('title');
      }
    },
    [handleStartChapter, handleStartGodModeEndless],
  );

  const handleOpenIntake = useCallback(() => {
    engineRef.current?.setGameState('intake');
  }, []);

  const handleGrantMemoryFolder = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const w = window as unknown as {
      thresholdDesktop?: { pickMemoryFolder?: () => Promise<unknown> };
      showDirectoryPicker?: () => Promise<unknown>;
    };
    const canNativePick =
      Boolean(w.thresholdDesktop?.pickMemoryFolder) ||
      (typeof w.showDirectoryPicker === 'function' && window.self === window.top);
    if (canNativePick) {
      void engine.grantMemoryFolderInteractive().then((snap) => {
        setMemoryVault(snap);
        if (visualizerOpen) {
          setMindTelemetry(engine.getAiMindTelemetry());
        }
        if (!snap.granted && !w.thresholdDesktop?.pickMemoryFolder) {
          folderInputRef.current?.click();
        }
      });
    } else {
      folderInputRef.current?.click();
    }
  }, [visualizerOpen]);

  const handleFolderInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files || files.length === 0 || !engineRef.current) return;
      const engine = engineRef.current;
      void engine.ingestMemoryFileList(files).then((snap) => {
        setMemoryVault(snap);
        if (visualizerOpen) {
          setMindTelemetry(engine.getAiMindTelemetry());
        }
      });
      e.target.value = '';
    },
    [visualizerOpen],
  );

  const handleProjectMemoryArtifact = useCallback(() => {
    engineRef.current?.projectNextMemoryArtifact();
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.unlockAudio();
    engineRef.current?.setGameState('playing');
  }, []);

  const handleOpenPause = useCallback(() => {
    if (gameStateRef.current === 'playing') {
      engineRef.current?.setGameState('paused');
    }
  }, []);

  const handleReturnToTitle = useCallback(() => {
    setVisualizerOpen(false);
    setInventoryOpen(false);
    setBriefingOpen(false);
    setFieldToolsOpen(false);
    engineRef.current?.setVisualizerOpen(false);
    engineRef.current?.setGameState('title');
  }, []);

  const handleAiOverride = useCallback((cmd: AiOverrideCommand) => {
    if (!engineRef.current) {
      return { accepted: false, message: 'Engine offline.' };
    }
    const result = engineRef.current.dispatchAiOverride(cmd);
    setMindTelemetry(engineRef.current.getAiMindTelemetry());
    return result;
  }, []);

  const handleUpdateConsoleViewports = useCallback(
    (aiPov: ViewportRect | null, subjectCam: ViewportRect | null) => {
      engineRef.current?.setAiConsoleViewports(aiPov, subjectCam);
    },
    [],
  );

  const handleChangePovMode = useCallback((mode: AiPovCameraMode) => {
    setPovMode(mode);
    engineRef.current?.setAiPovMode(mode);
  }, []);

  const handleTriggerAnomaly = useCallback(() => {
    engineRef.current?.triggerAnomaly();
  }, []);

  const handleTriggerDirectorPulse = useCallback(() => {
    engineRef.current?.triggerAutonomousDirectorPulse();
  }, []);

  const handleShiftLayout = useCallback(() => {
    engineRef.current?.triggerLayoutShift();
  }, []);

  const handleSynthesizeLevel = useCallback(() => {
    engineRef.current?.synthesizeNewNeuralLevel();
  }, []);

  const handleInteract = useCallback(() => {
    engineRef.current?.interact();
  }, []);

  const handleCloseIntake = useCallback(() => {
    setIntakeOpen(false);
    engineRef.current?.setInputPaused(false);
  }, []);

  const handleSubmitTerminalName = useCallback((name: string) => {
    engineRef.current?.submitPlayerNameFromTerminal(name);
    if (engineRef.current) {
      setMindTelemetry(engineRef.current.getAiMindTelemetry());
    }
  }, []);

  const handleUseInventoryItem = useCallback((itemId: InventoryItemId) => {
    if (!engineRef.current) return { ok: false, message: 'Engine offline.' };
    return engineRef.current.useInventoryItem(itemId);
  }, []);

  const handleCombineInventoryItems = useCallback((a: InventoryItemId, b: InventoryItemId) => {
    if (!engineRef.current) return { ok: false, message: 'Engine offline.' };
    return engineRef.current.combineInventoryItems(a, b);
  }, []);

  const handleDropInventoryItem = useCallback((itemId: InventoryItemId) => {
    if (!engineRef.current) return { ok: false, message: 'Engine offline.' };
    return engineRef.current.dropInventoryItem(itemId);
  }, []);

  const handleEquipInventoryTool = useCallback(
    (tool: NonNullable<HudSnapshot['inventory']['equippedTool']>) => {
      engineRef.current?.equipInventoryTool(tool);
    },
    [],
  );

  // Mount Three.js WebGL engine once inside isolated container
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    let cancelled = false;
    try {
      const engine = new LiminalEngine(
        container,
        settingsRef.current,
        (snapshot) => setHud(snapshot),
        (active) => setSettings((prev) => ({ ...prev, autoWalk: active })),
        () => setIntakeOpen(true),
        (nextState) => {
          setGameState(nextState);
          if (nextState === 'escaped') {
            resumeAfterStoryRef.current = false;
            setStoryScene('epilogue');
          }
          if (nextState === 'chapter_clear') {
            const nextChapterIdx = Math.min(
              CAMPAIGN_CHAPTERS.length - 1,
              hudRef.current.chapterIndex + 1,
            );
            setCampaignSave((prev) => {
              const updated: CampaignSaveData = {
                ...prev,
                currentChapter: nextChapterIdx,
                highestUnlockedChapter: Math.max(prev.highestUnlockedChapter, nextChapterIdx),
              };
              saveCampaignProgress(updated);
              return updated;
            });
            setSaveData((prev) => {
              const updated: PersistentSaveData = {
                ...prev,
                progression: {
                  ...prev.progression,
                  completedMissionCount: prev.progression.completedMissionCount + 1,
                },
                campaign: {
                  ...prev.campaign,
                  currentChapter: nextChapterIdx,
                  highestUnlockedChapter: Math.max(
                    prev.campaign.highestUnlockedChapter,
                    nextChapterIdx,
                  ),
                },
                updatedAtIso: new Date().toISOString(),
              };
              savePersistentData(updated);
              return updated;
            });
          } else if (nextState === 'escaped') {
            const clearSec = Math.max(1, Math.round(hudRef.current.tapeSeconds));
            setCampaignSave((prev) => {
              const updated: CampaignSaveData = {
                ...prev,
                highestUnlockedChapter: CAMPAIGN_CHAPTERS.length - 1,
                currentChapter: 0,
                totalClears: prev.totalClears + 1,
                bestClearTimeSec:
                  prev.bestClearTimeSec === null
                    ? clearSec
                    : Math.min(prev.bestClearTimeSec, clearSec),
              };
              saveCampaignProgress(updated);
              return updated;
            });
            setSaveData((prev) => {
              const updated: PersistentSaveData = {
                ...prev,
                progression: {
                  ...prev.progression,
                  completedMissionCount: prev.progression.completedMissionCount + 1,
                },
                campaign: {
                  ...prev.campaign,
                  highestUnlockedChapter: CAMPAIGN_CHAPTERS.length - 1,
                  currentChapter: 0,
                  totalClears: prev.campaign.totalClears + 1,
                  bestClearTimeSec:
                    prev.campaign.bestClearTimeSec === null
                      ? clearSec
                      : Math.min(prev.campaign.bestClearTimeSec, clearSec),
                },
                updatedAtIso: new Date().toISOString(),
              };
              savePersistentData(updated);
              return updated;
            });
          } else if (nextState === 'yielded') {
            setSaveData((prev) => {
              const updated: PersistentSaveData = {
                ...prev,
                progression: {
                  ...prev.progression,
                  predatorEncountersLogged: prev.progression.predatorEncountersLogged + 1,
                },
                updatedAtIso: new Date().toISOString(),
              };
              savePersistentData(updated);
              return updated;
            });
          }
        },
      );
      engine.setLoadingCallback((snap) => setLoadingStage(snap));
      const initialBackdrop = settingsRef.current.menuBackdrop;
      engine.setMenuBackdrop(
        initialBackdrop && initialBackdrop !== 'auto' ? initialBackdrop : 'security_room',
      );
      engineRef.current = engine;
      setRecon(engine.getReconSnapshot());
      void engine.probeEnvironment().then((liveRecon) => {
        if (!cancelled) {
          setRecon(liveRecon);
          setReconLoading(false);
        }
      });

      void fetch('/api/desktop-build-status')
        .then((r) => (r.ok ? r.json() : null))
        .then((data: DesktopZipStatus | null) => {
          if (!cancelled && data && typeof data.ready === 'boolean') {
            setDesktopZip(data);
          }
        })
        .catch(() => {});

      return () => {
        cancelled = true;
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : 'Unable to initialize WebGL 3D context on this device.',
      );
      return undefined;
    }
  }, []);

  // Poll live AI Mind telemetry at ~8Hz ONLY while the Visualizer panel is open
  useEffect(() => {
    if (!visualizerOpen) return;
    const poll = () => {
      if (engineRef.current) {
        setMindTelemetry(engineRef.current.getAiMindTelemetry());
      }
    };
    poll();
    const id = window.setInterval(poll, 125);
    return () => window.clearInterval(id);
  }, [visualizerOpen]);

  // Global keyboard shortcuts respecting custom remapped keybinds
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (intakeOpen) {
        if (e.code === 'Escape') handleCloseIntake();
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      const kb = settingsRef.current.keybinds ?? DEFAULT_KEYBINDS;

      if (e.code === 'Escape') {
        if (storyScene) {
          handleFinishStoryCutscene();
          return;
        }
        if (briefingOpen) {
          setBriefingOpen(false);
          return;
        }
        if (inventoryOpen) {
          setInventoryOpen(false);
          return;
        }
        if (fieldToolsOpen) {
          setFieldToolsOpen(false);
          return;
        }
        if (missionDebuggerOpen) {
          setMissionDebuggerOpen(false);
          return;
        }
        if (hudRef.current.activePuzzleNode || hudRef.current.activeMoralNode) {
          engineRef.current?.dismissMissionModal();
          return;
        }
        if (hudRef.current.activeLoreDoc) {
          engineRef.current?.dismissLoreOverlay();
          return;
        }
        if (visualizerOpen) {
          setVisualizerState(false);
        } else if (gameStateRef.current === 'playing') {
          engineRef.current?.setGameState('paused');
        } else if (gameStateRef.current === 'paused') {
          engineRef.current?.setGameState('playing');
        }
        return;
      }

      if (gameStateRef.current !== 'playing') return;

      if (e.code === kb.inventory) {
        e.preventDefault();
        setInventoryOpen((prev) => !prev);
        engineRef.current?.playUiCue('click');
        return;
      }

      if (e.code === kb.map) {
        e.preventDefault();
        setFieldToolsTab('map');
        setFieldToolsOpen((prev) => (prev && fieldToolsTab === 'map' ? false : true));
        return;
      }

      if (e.code === kb.recorder) {
        setFieldToolsTab('recorder');
        setFieldToolsOpen((prev) => (prev && fieldToolsTab === 'recorder' ? false : true));
        return;
      }

      if (e.code === 'Space' || e.code === kb.interact) {
        if (e.code === 'Space') e.preventDefault();
        if (hudRef.current.activeLoreDoc) {
          engineRef.current?.dismissLoreOverlay();
        } else {
          engineRef.current?.interact(e.code === 'Space' ? 'confirm' : 'interact');
        }
      } else if (e.code === kb.mission) {
        setMissionDebuggerOpen((prev) => !prev);
      } else if (e.code === kb.aiConsole) {
        handleToggleVisualizer();
      } else if (e.code === kb.flashlight) {
        updateSettings({ flashlightOn: !settingsRef.current.flashlightOn });
      } else if (e.code === 'KeyT') {
        engineRef.current?.triggerAnomaly();
      } else if (e.code === 'KeyR') {
        engineRef.current?.triggerLayoutShift();
      } else if (e.code === 'KeyB') {
        engineRef.current?.synthesizeNewNeuralLevel();
      } else if (e.code === 'KeyX') {
        engineRef.current?.triggerAutonomousDirectorPulse();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    updateSettings,
    handleToggleVisualizer,
    setVisualizerState,
    visualizerOpen,
    missionDebuggerOpen,
    inventoryOpen,
    briefingOpen,
    fieldToolsOpen,
    fieldToolsTab,
    intakeOpen,
    handleCloseIntake,
    storyScene,
    handleFinishStoryCutscene,
  ]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#07080a]">
      {/* Dedicated isolated WebGL canvas mount */}
      <div
        ref={canvasMountRef}
        className={`absolute inset-0 h-full w-full ${
          gameState === 'playing' && !visualizerOpen ? 'cursor-crosshair' : 'cursor-default'
        }`}
        aria-label="Interactive 3D liminal horror viewport"
      />

      {/* Graceful fallback if WebGL is unavailable */}
      {(webglError || hud.webglFailed) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#07080a] p-8 text-center">
          <div className="max-w-md space-y-3 border border-[#22262f] bg-[#0d0f13] p-6">
            <h2 className="font-display text-lg font-semibold uppercase text-[#e5e2d9]">
              3D Graphics Context Unavailable
            </h2>
            <p className="text-xs text-[#989b9f]">
              {webglError ??
                'The WebGL rendering context was interrupted. Reload the view to resume real-time 3D rendering.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="bg-[#d6b87a] px-4 py-2 font-mono-tech text-xs font-semibold uppercase text-[#07080a] cursor-pointer"
            >
              RELOAD VIEWPORT
            </button>
          </div>
        </div>
      )}

      {/* Hidden universal opt-in folder picker fallback */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        onChange={handleFolderInputChange}
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
      />

      {/* Real-Stage Sector Initialization Loading Overlay */}
      <SectorLoadingOverlay loading={loadingStage} />

      {/* Optional Subject Recon Dossier (accessible from Main Menu / Settings) */}
      {!webglError && gameState === 'intake' && (
        <PreGameDossier
          recon={recon}
          reconLoading={reconLoading}
          memoryVault={memoryVault}
          settings={settings}
          desktopZip={desktopZip}
          onUpdateSettings={updateSettings}
          onResetSettings={resetSettings}
          onGrantMemoryFolder={handleGrantMemoryFolder}
          onClearMemoryVault={handleClearMemoryVault}
          onResetAiMemory={handleResetAiMemory}
          onExportAiMemory={handleExportAiMemory}
          onCompleteIntake={handleCompleteIntake}
        />
      )}

      {/* Redesigned Industrial Title, Pause, Chapter Clear, Yielded & Escaped Screens */}
      {!webglError && !visualizerOpen && gameState !== 'intake' && (
        <GameScreens
          gameState={gameState}
          hud={hud}
          settings={settings}
          campaignSave={campaignSave}
          saveData={saveData}
          memoryVault={memoryVault}
          desktopZip={desktopZip}
          onStartChapter={handleStartChapter}
          onStartExpedition={handleStartExpedition}
          onStartGodModeEndless={handleStartGodModeEndless}
          onStartSandbox={handleStartSandbox}
          onStartGameMode={handleStartGameMode}
          onStartCartArena={handleStartCartArena}
          onOpenIntake={handleOpenIntake}
          onGrantMemoryFolder={handleGrantMemoryFolder}
          onClearMemoryVault={handleClearMemoryVault}
          onProjectMemoryArtifact={handleProjectMemoryArtifact}
          onResetAiMemory={handleResetAiMemory}
          onExportAiMemory={handleExportAiMemory}
          onExportSaveJson={handleExportSaveJson}
          onResetSaveData={handleResetSaveData}
          onResume={handleResume}
          onReturnToTitle={handleReturnToTitle}
          onOpenAiConsole={() => setVisualizerState(true)}
          onUpdateSettings={updateSettings}
          onResetSettings={resetSettings}
          onTriggerAnomaly={handleTriggerAnomaly}
          onTriggerDirectorPulse={handleTriggerDirectorPulse}
          onShiftLayout={handleShiftLayout}
          onSynthesizeLevel={handleSynthesizeLevel}
          onSubmitSubjectName={handleSubmitTerminalName}
          onPlayUiCue={handlePlayUiCue}
        />
      )}

      {/* Diegetic 1996 Exit Clearance Terminal */}
      {!webglError && intakeOpen && (
        <ExitClearanceTerminal
          existingName={hud.playerName}
          onSubmitName={handleSubmitTerminalName}
          onClose={handleCloseIntake}
        />
      )}

      {/* Exclusive Full-Workspace Predator AI Operations Console */}
      {!webglError && visualizerOpen && (
        <AiMindVisualizer
          telemetry={mindTelemetry}
          hud={hud}
          autoWalk={settings.autoWalk}
          povMode={povMode}
          onChangePovMode={handleChangePovMode}
          onUpdateViewports={handleUpdateConsoleViewports}
          onClose={() => setVisualizerState(false)}
          onOverride={handleAiOverride}
          onGrantMemoryFolder={handleGrantMemoryFolder}
          onExportAiMemory={handleExportAiMemory}
        />
      )}

      {/* Inventory & Equipment Overlay ([I]) */}
      {!webglError && inventoryOpen && (
        <InventoryOverlay
          open={inventoryOpen}
          hud={hud}
          onClose={() => setInventoryOpen(false)}
          onUseItem={handleUseInventoryItem}
          onCombineItems={handleCombineInventoryItems}
          onDropItem={handleDropInventoryItem}
          onEquipTool={handleEquipInventoryTool}
        />
      )}

      {/* Mission Briefing Modal */}
      {!webglError && briefingOpen && hud.activeMission && (
        <MissionBriefingModal
          open={briefingOpen}
          mission={hud.activeMission}
          biomeDisplayName={hud.biomeLabel}
          actionLabel="RETURN TO SECTOR"
          onDeploy={() => setBriefingOpen(false)}
          onCancel={() => setBriefingOpen(false)}
        />
      )}

      {/* Procedural Mission Dependency Graph Debugger ([M]) */}
      {!webglError && missionDebuggerOpen && (
        <MissionDebuggerModal
          open={missionDebuggerOpen}
          mission={hud.activeMission}
          envSystems={hud.envSystems}
          architecturalStyle={hud.architecturalStyle}
          onClose={() => setMissionDebuggerOpen(false)}
          onRegenerate={handleRegenerateMissionDebug}
        />
      )}

      {/* Interactive Terminal Cipher & Moral Decision Modal */}
      {!webglError && (hud.activePuzzleNode || hud.activeMoralNode) && (
        <MissionInteractiveModal
          puzzleNode={hud.activePuzzleNode}
          moralNode={hud.activeMoralNode}
          onSubmitPuzzle={handleSubmitPuzzleCode}
          onSelectMoralChoice={handleSelectMoralChoice}
          onDismiss={handleDismissMissionModal}
        />
      )}

      {/* Fog-of-War Portable Map [Tab] & Microcassette Recorder [J] */}
      {!webglError && fieldToolsOpen && (
        <FieldToolsOverlay
          open={fieldToolsOpen}
          initialTab={fieldToolsTab}
          hud={hud}
          onClose={() => setFieldToolsOpen(false)}
          onTogglePin={(cx, cz) => engineRef.current?.toggleMapRoomPin(cx, cz)}
          onPlayTape={() => engineRef.current?.playRecorderTapeAudio()}
        />
      )}

      {/* Authored campaign cinematics; the gameplay simulation stays paused underneath. */}
      {!webglError && storyScene && (
        <StoryCutscene
          sequence={STORY_CUTSCENES[storyScene]}
          onComplete={handleFinishStoryCutscene}
        />
      )}

      {/* Minimal Industrial Survival HUD */}
      {!webglError && gameState === 'playing' && !visualizerOpen && !storyScene && (
        <CamcorderHud
          hud={hud}
          settings={settings}
          onOpenPause={handleOpenPause}
          onOpenVisualizer={handleToggleVisualizer}
          onOpenMissionDebugger={() => setMissionDebuggerOpen(true)}
          onOpenFieldMap={() => {
            setFieldToolsTab('map');
            setFieldToolsOpen(true);
          }}
          onOpenFieldRecorder={() => {
            setFieldToolsTab('recorder');
            setFieldToolsOpen(true);
          }}
          onOpenInventory={() => setInventoryOpen(true)}
          onOpenBriefing={() => setBriefingOpen(true)}
          onInteract={handleInteract}
          onDismissLore={handleDismissLore}
        />
      )}
    </main>
  );
}
