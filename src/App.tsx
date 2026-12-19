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
  CustomNightmareConfig,
  EngineSettings,
  GameModeId,
  GameScreenState,
  HudSnapshot,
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
import { CamcorderHud } from './components/CamcorderHud';
import { AiMindVisualizer } from './components/AiMindVisualizer';
import { ExitClearanceTerminal } from './components/ExitClearanceTerminal';
import { GameScreens } from './components/GameScreens';
import { PreGameDossier } from './components/PreGameDossier';

const SETTINGS_STORAGE_KEY = 'threshold_settings_v1';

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
  audioVolume: 0.72,
  autoWalk: false,
  godMode: true,
  resolutionPreset: 'native',
  renderScalePct: 100,
  displayMode: 'windowed',
  graphicsQuality: 'high',
  shadowsEnabled: true,
  adaptiveDrs: true,
  showFpsCounter: false,
  fov: 72,
  mouseSensitivity: 1.0,
  invertY: false,
  headBob: true,
  optics: {
    filmGrain: 0.42,
    chromaticAberration: 0.42,
    vignette: 0.48,
    bloom: 0.55,
    lensDistortion: 0.32,
  },
  aiDifficulty: 'adaptive',
  allowTelemetry: true,
  allowPersistentMemory: true,
};

function loadPersistedSettings(): EngineSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return INITIAL_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<EngineSettings>;
    return {
      ...INITIAL_SETTINGS,
      ...parsed,
      optics: {
        ...INITIAL_SETTINGS.optics,
        ...(parsed.optics ?? {}),
      },
      autoWalk: false,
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
  aiPersonalityLabel: 'Silent Observer',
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

  const [gameState, setGameState] = useState<GameScreenState>('intake');
  const [recon, setRecon] = useState<SubjectEnvironmentRecon>(INITIAL_RECON);
  const [reconLoading, setReconLoading] = useState(true);
  const [memoryVault, setMemoryVault] = useState<MemoryVaultSnapshot>(INITIAL_VAULT);
  const [campaignSave, setCampaignSave] = useState<CampaignSaveData>(() => loadCampaignSave());
  const [settings, setSettings] = useState<EngineSettings>(() => loadPersistedSettings());
  const [desktopZip, setDesktopZip] = useState<DesktopZipStatus>({
    ready: false,
    fileName: 'THRESHOLD-Windows-x64.zip',
    sizeMb: null,
    downloadUrl: '/api/download-windows-exe',
  });
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [visualizerOpen, setVisualizerOpen] = useState(false);
  const [povMode, setPovMode] = useState<AiPovCameraMode>('entity_eyes');
  const [intakeOpen, setIntakeOpen] = useState(false);
  const [mindTelemetry, setMindTelemetry] = useState<AiMindTelemetry | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const hudRef = useRef(hud);
  hudRef.current = hud;
  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const updateSettings = useCallback((partial: Partial<EngineSettings>) => {
    setSettings((prev) => {
      const next: EngineSettings = {
        ...prev,
        ...partial,
        optics: partial.optics ? { ...prev.optics, ...partial.optics } : prev.optics,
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
    engineRef.current?.setVisualizerOpen(false);
    engineRef.current?.unlockAudio();
    engineRef.current?.startChapter(chapterIndex, resetClock);
    setCampaignSave((prev) => {
      const next: CampaignSaveData = {
        ...prev,
        currentChapter: chapterIndex,
        highestUnlockedChapter: Math.max(prev.highestUnlockedChapter, chapterIndex),
      };
      saveCampaignProgress(next);
      return next;
    });
  }, []);

  const handleStartGodModeEndless = useCallback(() => {
    setVisualizerOpen(false);
    engineRef.current?.setVisualizerOpen(false);
    setSettings((prev) => ({ ...prev, godMode: true, autoWalk: false }));
    engineRef.current?.startGodModeEndless();
  }, []);

  const handleStartSandbox = useCallback((biome: BiomePreference) => {
    setVisualizerOpen(false);
    engineRef.current?.setVisualizerOpen(false);
    engineRef.current?.unlockAudio();
    setSettings((prev) => ({ ...prev, biomePreference: biome, autoWalk: false }));
    engineRef.current?.startSandboxMode(biome);
  }, []);

  const handleStartGameMode = useCallback(
    (mode: GameModeId, custom?: CustomNightmareConfig) => {
      setVisualizerOpen(false);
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
        monsterMode: mode === 'observer' ? 'off' : prev.monsterMode === 'off' ? 'stalking' : prev.monsterMode,
        aiDifficulty: custom?.aiDifficulty ?? prev.aiDifficulty,
      }));
      engineRef.current?.startGameMode(mode, custom);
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

  // Mount Three.js WebGL engine once inside isolated container & run live environment recon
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
          }
        },
      );
      engineRef.current = engine;
      setRecon(engine.getReconSnapshot());
      void engine.probeEnvironment().then((liveRecon) => {
        if (!cancelled) {
          setRecon(liveRecon);
          setReconLoading(false);
        }
      });

      // Check whether the packaged Windows x64 .EXE .ZIP build is ready for 1-click download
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

  // Global keyboard shortcuts scoped to active gameplay state
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (intakeOpen) {
        if (e.code === 'Escape') {
          handleCloseIntake();
        }
        return;
      }

      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }

      if (e.code === 'Escape') {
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

      if (e.code === 'Space') {
        e.preventDefault();
        if (hudRef.current.activeLoreDoc) {
          engineRef.current?.dismissLoreOverlay();
        } else {
          engineRef.current?.interact();
        }
      } else if (e.code === 'KeyV') {
        handleToggleVisualizer();
      } else if (e.code === 'KeyF') {
        updateSettings({ flashlightOn: !settingsRef.current.flashlightOn });
      } else if (e.code === 'KeyE') {
        engineRef.current?.triggerAnomaly();
      } else if (e.code === 'KeyR') {
        engineRef.current?.triggerLayoutShift();
      } else if (e.code === 'KeyG') {
        engineRef.current?.synthesizeNewNeuralLevel();
      } else if (e.code === 'KeyX') {
        engineRef.current?.triggerAutonomousDirectorPulse();
      } else if (e.code === 'KeyM') {
        updateSettings({ audioEnabled: !settingsRef.current.audioEnabled });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    updateSettings,
    handleToggleVisualizer,
    setVisualizerState,
    visualizerOpen,
    intakeOpen,
    handleCloseIntake,
  ]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#09090b]">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c0d10] p-8 text-center">
          <div className="max-w-md space-y-3 border border-white/12 bg-[#14161a] p-6 rounded-xl">
            <h2 className="text-lg font-semibold text-[#f0ede2]">
              3D Graphics Context Unavailable
            </h2>
            <p className="text-sm text-white/70">
              {webglError ??
                'The WebGL rendering context was interrupted. Reload the view to resume real-time 3D rendering.'}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#d9c38c] px-4 py-2 text-xs font-semibold text-[#111214] cursor-pointer"
            >
              Reload Viewport
            </button>
          </div>
        </div>
      )}

      {/* Hidden universal opt-in folder picker fallback (works in every browser & iframe) */}
      <input
        ref={folderInputRef}
        type="file"
        multiple
        onChange={handleFolderInputChange}
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
      />

      {/* Pre-Game Subject Reconnaissance & Psychological Intake Dossier */}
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

      {/* Title, Pause, Chapter Clear, Yielded Game Over, and Escaped Victory screens */}
      {!webglError && !visualizerOpen && gameState !== 'intake' && (
        <GameScreens
          gameState={gameState}
          hud={hud}
          settings={settings}
          campaignSave={campaignSave}
          memoryVault={memoryVault}
          desktopZip={desktopZip}
          onStartChapter={handleStartChapter}
          onStartGodModeEndless={handleStartGodModeEndless}
          onStartSandbox={handleStartSandbox}
          onStartGameMode={handleStartGameMode}
          onOpenIntake={handleOpenIntake}
          onGrantMemoryFolder={handleGrantMemoryFolder}
          onClearMemoryVault={handleClearMemoryVault}
          onProjectMemoryArtifact={handleProjectMemoryArtifact}
          onResetAiMemory={handleResetAiMemory}
          onExportAiMemory={handleExportAiMemory}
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
        />
      )}

      {/* Diegetic 1996 Backrooms Exit Clearance Terminal (triggered only by in-world 3D terminal) */}
      {!webglError && intakeOpen && (
        <ExitClearanceTerminal
          existingName={hud.playerName}
          onSubmitName={handleSubmitTerminalName}
          onClose={handleCloseIntake}
        />
      )}

      {/* Exclusive Full-Workspace Predator AI Operations Console with Live 3D AI POV */}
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

      {/* Streamlined In-Game Survival HUD (visible only during active play) */}
      {!webglError && gameState === 'playing' && !visualizerOpen && (
        <CamcorderHud
          hud={hud}
          settings={settings}
          onOpenPause={handleOpenPause}
          onOpenVisualizer={handleToggleVisualizer}
          onInteract={handleInteract}
          onDismissLore={handleDismissLore}
        />
      )}
    </main>
  );
}
