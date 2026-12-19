import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import {
  AiMindTelemetry,
  AiOverrideCommand,
  AiPovCameraMode,
  BiomePreference,
  BiomeType,
  CustomNightmareConfig,
  DisplayMode,
  EngineSettings,
  GameModeId,
  GameScreenState,
  GraphicsQuality,
  HudSnapshot,
  InteractableItem,
  LoreDocument,
  MemoryVaultSnapshot,
  ResolutionPreset,
  SubjectEnvironmentRecon,
  SubjectIntakeProfile,
  VhsPreset,
  ViewportRect,
} from './types';
import { CAMPAIGN_CHAPTERS } from './gameCampaign';
import {
  DEFAULT_CUSTOM_NIGHTMARE,
  DESCENT_BIOME_SEQUENCE,
  GAME_MODE_DEFINITIONS,
  getDynamicObjectiveForBiome,
  LORE_DOCUMENTS,
} from './gameModes';
import { createMaterialLibrary, MaterialLibrary } from './textures';
import { CELL_SIZE, InfiniteLiminalWorld } from './worldGenerator';
import { AtmosphericLightingRig } from './lighting';
import { VhsCamcorderShader } from './vhsShader';
import { LiminalSpatialAudio } from './spatialAudio';
import { AnomalyDirector } from './anomalySystem';
import {
  requestAutonomousDirectorDecision,
  requestGeminiSynthesizedLevel,
} from './aiDirectorClient';

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _prevClearColor = new THREE.Color();

const EYE_HEIGHT = 1.66;
const BASE_FOV = 72;

function detectSoftwareWebGL(): boolean {
  const probeCanvas = document.createElement('canvas');
  const gl = probeCanvas.getContext('webgl2');
  if (!gl) return true;
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
  const gpu = String(gl.getParameter(param) ?? '');
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
}

function presetToIntensity(preset: VhsPreset): number {
  switch (preset) {
    case 'degraded':
      return 1.15;
    case 'cinematic':
      return 0.18;
    default:
      return 0.52;
  }
}

const RESOLUTION_DIMENSIONS: Record<Exclude<ResolutionPreset, 'native'>, [number, number]> = {
  '1280x720': [1280, 720],
  '1600x900': [1600, 900],
  '1920x1080': [1920, 1080],
  '2560x1440': [2560, 1440],
};

function qualityToMaxDpr(quality: GraphicsQuality): number {
  const nativeDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  switch (quality) {
    case 'low':
      return 0.85;
    case 'medium':
      return Math.min(nativeDpr, 1.1);
    case 'ultra':
      return Math.min(nativeDpr, 2.0);
    default:
      return Math.min(nativeDpr, 1.4);
  }
}

interface DesktopDisplayBridge {
  setDisplayMode?: (mode: DisplayMode) => Promise<unknown>;
  setWindowResolution?: (width: number, height: number) => Promise<unknown>;
}

export class LiminalEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly onAutoWalkChange: (active: boolean) => void;
  private readonly onOpenIntakeTerminal?: () => void;
  private readonly onGameStateChange?: (state: GameScreenState) => void;
  private inputPaused = false;
  private gameState: GameScreenState = 'intake';

  // Survival Gameplay Resources (Stamina, Flashlight Battery, Psychological Composure, Oxygen & Cold)
  private stamina = 100;
  private staminaExhausted = false;
  private battery = 100;
  private composure = 100;
  private oxygenPct = 100;
  private temperatureC = 20.5;
  private inSubmergedHazard = false;
  private inColdHazard = false;
  private oxygenGaspCooldown = 0;
  private runElapsedSec = 0;

  // Ultimate Evolution Game Mode, Descent Floor, Evidence & Lore Reader State
  private gameMode: GameModeId = 'god_endless';
  private descentFloor = 1;
  private customConfig: CustomNightmareConfig = { ...DEFAULT_CUSTOM_NIGHTMARE };
  private readonly collectedLoreIds = new Set<string>();
  private activeLoreDoc: LoreDocument | null = null;

  // Autonomous Gemini 4 Hydrogen Director & On-The-Go Level Synthesizer Timers
  private directorTimer = 14.0;
  private directorInFlight = false;
  private autoLevelTimer = 46.0;
  private synthInFlight = false;

  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly aiPovCamera: THREE.PerspectiveCamera;
  private aiPovMode: AiPovCameraMode = 'entity_eyes';
  private aiPovRect: ViewportRect | null = null;
  private subjectCamRect: ViewportRect | null = null;
  private readonly consoleClearColor = new THREE.Color(0x07090d);

  private readonly composer: EffectComposer | null;
  private readonly vhsPass: ShaderPass | null;

  private readonly mats: MaterialLibrary;
  private readonly world: InfiniteLiminalWorld;
  private readonly lighting: AtmosphericLightingRig;
  private readonly audio: LiminalSpatialAudio;
  private readonly anomalies: AnomalyDirector;

  private settings: EngineSettings;
  private frameId = 0;
  private disposed = false;
  private contextLost = false;

  private lastTimestamp = performance.now();
  private elapsed = 0;
  private hudEmitAccum = 0;
  private layoutAutoTimer = 26;

  // 60 FPS Adaptive GPU Dynamic Resolution Scaling (keeps full PBR/shadows/lighting intact!)
  private fpsEma = 60;
  private maxRenderScale = 1.4;
  private currentRenderScale = 1.4;
  private drsCheckAccum = 0;

  // First-person kinematics (with multi-floor elevation support)
  private readonly playerPos = new THREE.Vector3(0, EYE_HEIGHT, 2.0);
  private readonly velocity = new THREE.Vector3();
  private footY = 0;
  private lastMoveSpeed = 0;
  private yaw = 0;
  private pitch = -0.02;
  private targetYaw = 0;
  private targetPitch = -0.02;
  private roll = 0;
  private bobPhase = 0;
  private lastBobSin = 0;

  // Room visit & prop interaction state
  private currentVisitCount = 1;
  private lastRevisitCueAt = -60;
  private currentInteractable: InteractableItem | null = null;
  private inspectMessage: string | null = null;
  private inspectIsTrauma = false;
  private inspectMessageUntil = 0;
  private readonly comfortPropUseCount = new Map<BiomeType, number>();
  private lastSprinting = false;

  // Real-time 3D Threshold / Chapter Exit Door swing-open animation state
  private activeDoorTransition: {
    doorPivot?: THREE.Group;
    targetBiome?: BiomeType;
    isChapterExit?: boolean;
    inspectText: string;
    lookPos?: THREE.Vector3;
    doorKey?: string;
    progress: number;
    duration: number;
  } | null = null;

  // Input state
  private readonly keys = new Set<string>();
  private pointerLocked = false;
  private isDragging = false;
  private lastDragX = 0;
  private lastDragY = 0;

  // Autonomous found-footage pathfinder
  private autoTargetX = 0;
  private autoTargetZ = -CELL_SIZE;
  private autoPrevCellX = 0;
  private autoPrevCellZ = 1;
  private autoLookOffset = 0;

  constructor(
    container: HTMLElement,
    initialSettings: EngineSettings,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onAutoWalkChange: (active: boolean) => void,
    onOpenIntakeTerminal?: () => void,
    onGameStateChange?: (state: GameScreenState) => void,
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.onHudUpdate = onHudUpdate;
    this.onAutoWalkChange = onAutoWalkChange;
    this.onOpenIntakeTerminal = onOpenIntakeTerminal;
    this.onGameStateChange = onGameStateChange;

    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    // Cap DPR at 1.4x with adaptive DRS so high-DPI displays & desktop GPUs stay locked at 60 FPS!
    this.maxRenderScale = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.4);
    this.currentRenderScale = this.maxRenderScale;
    this.renderer.setPixelRatio(this.currentRenderScale);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, width / Math.max(1, height), 0.12, 95);
    this.camera.position.copy(this.playerPos);
    this.aiPovCamera = new THREE.PerspectiveCamera(66, 16 / 9, 0.12, 85);

    this.mats = createMaterialLibrary(this.renderer, this.isSoftwareGl);
    this.world = new InfiniteLiminalWorld(this.mats, this.isSoftwareGl);
    this.world.biomePreference = initialSettings.biomePreference;
    this.scene.add(this.world.root);
    this.world.updateAround(this.playerPos, true);

    this.lighting = new AtmosphericLightingRig(this.scene, this.renderer, this.isSoftwareGl);
    this.audio = new LiminalSpatialAudio();
    this.audio.setEnabled(initialSettings.audioEnabled);
    this.audio.setVolume(initialSettings.audioVolume);

    this.anomalies = new AnomalyDirector(this.scene, this.mats);
    this.anomalies.voice.setEnabled(initialSettings.audioEnabled);
    this.anomalies.voice.setVolume(initialSettings.audioVolume);
    this.anomalies.voice.onWhisperAudioBed = (earSide, dur, harsh) => {
      this.camera.getWorldDirection(_forward);
      this.audio.playBinauralWhisperBed(this.playerPos, _forward, earSide, dur, harsh, 1.0);
    };

    this.world.onRequestNeuralBlueprint = () =>
      this.anomalies.neuralNet.synthesizeNewLevel(
        this.anomalies.brain.pw,
        this.anomalies.brain.primaryAvoidedBiome,
        this.anomalies.brain.primaryComfortBiome,
      );

    this.anomalies.setMonsterMode(initialSettings.monsterMode);
    this.anomalies.onPlayerCaught = () => this.handlePlayerCaught();
    this.anomalies.onStalkerNotice = (msg, isTrauma = false) =>
      this.showInspectMessage(msg, isTrauma ? 5.6 : 4.4, isTrauma);
    this.anomalies.onDisorientationPulse = (yawSlipRad, rollRad, msg) => {
      // Subtle non-Euclidean directional drift so the player loses their mental compass!
      this.targetYaw += yawSlipRad;
      this.anomalies.cameraRollTarget = rollRad;
      this.showInspectMessage(msg, 5.2, true);
    };
    this.anomalies.onRequestAutoSynthesize = (spec, reason) => {
      const { dest } = this.world.activateNeuralLevel(spec, this.playerPos);
      this.playerPos.copy(dest);
      this.footY = 0;
      this.playerPos.y = EYE_HEIGHT;
      this.velocity.set(0, 0, 0);
      this.anomalies.glitchPulse = 0.52;
      this.audio.playSpatialStinger(dest, 'portal');
      this.anomalies.voice.speakWhisper(
        `I built ${spec.name} out of your mistakes.`,
        this.elapsed,
        { harsh: true },
      );
      this.showInspectMessage(reason, 6.2, true);
      this.pickNextAutoWaypoint();
      this.emitHud();
    };
    this.anomalies.onPredatorInfiltrate = (
      targetBiome,
      erosion01,
      bleedBiome,
      avoidedBiome,
      tauntMessage,
    ) => {
      this.camera.getWorldDirection(_forward);
      this.world.applyPredatorInfiltration(
        targetBiome,
        erosion01,
        bleedBiome,
        avoidedBiome,
        this.playerPos,
        _forward,
      );
      if (this.world.activeLevelBiome === targetBiome) {
        this.audio.playSpatialStinger(this.playerPos, 'creak');
        this.showInspectMessage(tauntMessage, 5.8, erosion01 > 0.45);
      }
    };
    this.anomalies.godMode = initialSettings.godMode;
    this.anomalies.intelligence.difficulty = initialSettings.aiDifficulty ?? 'adaptive';
    this.anomalies.intelligence.setPersistentMemoryEnabled(
      initialSettings.allowPersistentMemory ?? true,
    );
    this.anomalies.identity.setTelemetryAllowed(initialSettings.allowTelemetry ?? true);
    this.anomalies.onRequestGeminiSynthesize = (reason) => {
      void this.synthesizeAutonomousLevel(reason);
    };
    this.anomalies.onRequestGeminiDirectorPulse = () => {
      void this.runAutonomousDirectorPulse();
    };

    // Every run opens cleanly from the beginning in quiet humming Level 0 Backrooms
    // (the AI silently carries over learned neural weights & movement patterns until Phase 1+ awakening).

    if (!this.isSoftwareGl) {
      // Ultra-fast 2-pass HDR pipeline (RenderPass -> unified ACES Filmic + Emissive Halation + VHS ShaderPass)
      // Eliminates the heavy multi-pass GTAO/UnrealBloom/OutputPass GPU bottleneck for rock-solid 60 FPS!
      const rt = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        samples: 0,
      });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.vhsPass = new ShaderPass(VhsCamcorderShader);
      this.vhsPass.uniforms.uIntensity.value = presetToIntensity(initialSettings.vhsPreset);
      this.vhsPass.uniforms.uResolution.value.set(width, height);
      if (initialSettings.optics) {
        this.vhsPass.uniforms.uGrainScale.value = initialSettings.optics.filmGrain;
        this.vhsPass.uniforms.uChromaticScale.value = initialSettings.optics.chromaticAberration;
        this.vhsPass.uniforms.uVignetteScale.value = initialSettings.optics.vignette;
        this.vhsPass.uniforms.uBloomScale.value = initialSettings.optics.bloom;
        this.vhsPass.uniforms.uDistortionScale.value = initialSettings.optics.lensDistortion;
      }
      this.composer.addPass(this.vhsPass);

      this.renderer.compile(this.scene, this.camera);
    } else {
      this.composer = null;
      this.vhsPass = null;
    }

    this.applyDisplayAndGraphicsSettings(this.settings, undefined, false);
    this.bindEvents();
    this.emitHud();
    this.startLoop();
  }

  private computeTargetRenderScale(s: EngineSettings): number {
    if (this.isSoftwareGl) return 1;
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    const userScale = THREE.MathUtils.clamp((s.renderScalePct || 100) / 100, 0.5, 1.35);

    if (s.resolutionPreset !== 'native') {
      const [presetW, presetH] = RESOLUTION_DIMENSIONS[s.resolutionPreset];
      const ratioW = presetW / width;
      const ratioH = presetH / height;
      const presetRatio = Math.min(ratioW, ratioH) * userScale;
      return THREE.MathUtils.clamp(Number(presetRatio.toFixed(2)), 0.45, 2.0);
    }

    const baseDpr = qualityToMaxDpr(s.graphicsQuality);
    return THREE.MathUtils.clamp(Number((baseDpr * userScale).toFixed(2)), 0.5, 2.0);
  }

  private applyDisplayAndGraphicsSettings(
    next: EngineSettings,
    prev?: EngineSettings,
    syncWindowMode = true,
  ): void {
    // 1. Dynamic Shadows & Graphics Quality
    const shadowsOn =
      !this.isSoftwareGl && next.shadowsEnabled && next.graphicsQuality !== 'low';
    if (this.renderer.shadowMap.enabled !== shadowsOn) {
      this.renderer.shadowMap.enabled = shadowsOn;
      this.renderer.shadowMap.needsUpdate = true;
    }

    // 2. Target Render Resolution / Render Scale
    this.maxRenderScale = this.computeTargetRenderScale(next);
    this.currentRenderScale = this.maxRenderScale;
    this.renderer.setPixelRatio(this.currentRenderScale);
    if (this.composer) {
      this.composer.setPixelRatio(this.currentRenderScale);
    }

    // 3. FOV immediate sync
    const clampedFov = THREE.MathUtils.clamp(next.fov || BASE_FOV, 60, 105);
    if (!prev || prev.fov !== next.fov) {
      this.camera.fov = clampedFov;
      this.camera.updateProjectionMatrix();
    }

    if (!syncWindowMode) return;

    // 4. Native Electron Window / Fullscreen sync or Browser Fullscreen API
    const desktop = (window as unknown as { thresholdDesktop?: DesktopDisplayBridge })
      .thresholdDesktop;

    if (prev && prev.displayMode !== next.displayMode) {
      if (desktop?.setDisplayMode) {
        void desktop.setDisplayMode(next.displayMode);
      } else if (next.displayMode === 'fullscreen' || next.displayMode === 'borderless') {
        if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
      } else if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }

    if (
      prev &&
      prev.resolutionPreset !== next.resolutionPreset &&
      next.resolutionPreset !== 'native' &&
      desktop?.setWindowResolution
    ) {
      const [w, h] = RESOLUTION_DIMENSIONS[next.resolutionPreset];
      void desktop.setWindowResolution(w, h);
    }
  }

  private showInspectMessage(text: string, durationSec = 5.2, isTrauma = false): void {
    this.inspectMessage = text;
    this.inspectIsTrauma = isTrauma;
    this.inspectMessageUntil = this.elapsed + durationSec;
  }

  private handlePlayerCaught(): void {
    const { dest } = this.world.warpThroughPortal('backrooms', this.playerPos);
    this.world.corruptNearbyCells(dest);
    this.playerPos.copy(dest);
    this.footY = 0;
    this.playerPos.y = EYE_HEIGHT;
    this.velocity.set(0, 0, 0);
    this.targetYaw += Math.PI * 0.85;
    this.yaw = this.targetYaw;
    this.pickNextAutoWaypoint();
    this.showInspectMessage('IT CAUGHT YOU · REALITY SHIFTED · THERE IS NO EXIT', 6.0);
    this.emitHud();
  }

  public updateSettings(next: EngineSettings): void {
    const prev = this.settings;
    const prevBiome = prev.biomePreference;
    this.settings = { ...next };

    if (next.biomePreference !== prevBiome) {
      this.footY = 0;
      this.playerPos.y = EYE_HEIGHT;
      this.world.setBiomePreference(next.biomePreference, this.playerPos);
      this.pickNextAutoWaypoint();
      this.emitHud();
    }

    this.applyDisplayAndGraphicsSettings(next, prev, true);

    if (this.vhsPass) {
      this.vhsPass.uniforms.uIntensity.value = presetToIntensity(next.vhsPreset);
      if (next.optics) {
        this.vhsPass.uniforms.uGrainScale.value = next.optics.filmGrain;
        this.vhsPass.uniforms.uChromaticScale.value = next.optics.chromaticAberration;
        this.vhsPass.uniforms.uVignetteScale.value = next.optics.vignette;
        this.vhsPass.uniforms.uBloomScale.value = next.optics.bloom;
        this.vhsPass.uniforms.uDistortionScale.value = next.optics.lensDistortion;
      }
    }

    if (next.monsterMode !== this.anomalies.monsterMode) {
      this.anomalies.setMonsterMode(next.monsterMode);
    }

    this.anomalies.godMode = next.godMode;
    this.anomalies.intelligence.difficulty = next.aiDifficulty ?? 'adaptive';
    this.anomalies.identity.setTelemetryAllowed(next.allowTelemetry ?? true);
    this.anomalies.intelligence.setPersistentMemoryEnabled(next.allowPersistentMemory ?? true);

    // Emit subtle flashlight click to Predator perception when toggled during play
    if (next.flashlightOn !== prev.flashlightOn && this.gameState === 'playing') {
      const ep = this.anomalies.getEntityWorldPos();
      this.anomalies.intelligence.emitAcousticEvent(
        'flashlight_click',
        this.playerPos.x,
        this.playerPos.y,
        this.playerPos.z,
        CELL_SIZE,
        0.34,
        14,
        this.elapsed,
        ep.x,
        ep.z,
      );
    }

    this.audio.setEnabled(next.audioEnabled);
    this.audio.setVolume(next.audioVolume);
    this.anomalies.voice.setEnabled(next.audioEnabled);
    this.anomalies.voice.setVolume(next.audioVolume);
  }

  public unlockAudio(): void {
    this.audio.unlock();
    this.anomalies.voice.unlock();
  }

  public setInputPaused(paused: boolean): void {
    this.inputPaused = paused;
    if (paused) {
      this.keys.clear();
      this.isDragging = false;
      if (document.pointerLockElement && document.exitPointerLock) {
        try {
          document.exitPointerLock();
        } catch {
          // Ignore
        }
      }
    }
  }

  public setGameState(next: GameScreenState): void {
    this.gameState = next;
    if (next !== 'playing') {
      this.keys.clear();
      this.isDragging = false;
      if (document.pointerLockElement && document.exitPointerLock) {
        try {
          document.exitPointerLock();
        } catch {
          // Ignore
        }
      }
    }
    this.onGameStateChange?.(next);
    this.emitHud();
  }

  public startChapter(chapterIndex: number, resetRunClock = false): void {
    this.unlockAudio();
    this.gameMode = 'campaign';
    this.descentFloor = 1;
    this.world.descentMode = false;
    const { dest, chapter } = this.world.loadChapter(chapterIndex);
    this.playerPos.copy(dest);
    this.footY = 0;
    this.playerPos.y = EYE_HEIGHT;
    this.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.targetYaw = 0;
    this.pitch = -0.02;
    this.targetPitch = -0.02;
    this.activeDoorTransition = null;
    this.currentInteractable = null;
    this.activeLoreDoc = null;

    this.stamina = 100;
    this.staminaExhausted = false;
    this.composure = 100;
    this.oxygenPct = 100;
    this.temperatureC = 20.5;
    this.battery = Math.max(this.battery, 90);
    if (resetRunClock) {
      this.runElapsedSec = 0;
    }

    this.anomalies.resetLevelDwell();
    this.anomalies.nonEuclidean.reset();
    this.showInspectMessage(`${chapter.numberLabel} · ${chapter.briefing}`, 6.8, false);
    this.pickNextAutoWaypoint();
    this.setGameState('playing');
  }

  public startSandboxMode(biome: BiomePreference = 'backrooms'): void {
    this.unlockAudio();
    this.gameMode = 'sandbox';
    this.descentFloor = 1;
    this.world.descentMode = false;
    this.settings.biomePreference = biome;
    this.world.campaignMode = false;
    this.world.setBiomePreference(biome, this.playerPos);
    this.playerPos.set(0, EYE_HEIGHT, 2.0);
    this.footY = 0;
    this.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.targetYaw = 0;
    this.stamina = 100;
    this.battery = 100;
    this.composure = 100;
    this.oxygenPct = 100;
    this.temperatureC = 20.5;
    this.activeLoreDoc = null;
    this.anomalies.nonEuclidean.reset();
    this.showInspectMessage(
      `Free-Roam Exploration · ${this.world.getBiomeDisplayName(this.world.activeLevelBiome)}`,
      4.5,
      false,
    );
    this.pickNextAutoWaypoint();
    this.setGameState('playing');
  }

  public startGameMode(mode: GameModeId, custom?: CustomNightmareConfig): void {
    if (mode === 'campaign') {
      this.startChapter(0, true);
      return;
    }
    if (mode === 'god_endless') {
      this.gameMode = 'god_endless';
      this.world.descentMode = false;
      this.startGodModeEndless();
      return;
    }
    if (mode === 'sandbox') {
      this.startSandboxMode(custom?.biome ?? 'hospital');
      return;
    }

    this.unlockAudio();
    this.gameMode = mode;
    this.descentFloor = 1;
    this.activeLoreDoc = null;
    const def = GAME_MODE_DEFINITIONS[mode];

    if (custom) {
      this.customConfig = { ...custom };
      this.world.setWorldSeed(custom.seed);
      this.anomalies.intelligence.setPersonality(custom.aiPersonality, true);
      this.anomalies.intelligence.difficulty = custom.aiDifficulty;
    } else {
      this.anomalies.intelligence.personalityLocked = false;
      this.anomalies.intelligence.difficulty =
        mode === 'nightmare_survival'
          ? 'nightmare'
          : mode === 'containment'
            ? 'relentless'
            : mode === 'observer'
              ? 'forgiving'
              : this.settings.aiDifficulty;
    }

    const startBiome: BiomeType = custom?.biome ?? def.defaultBiome;
    this.world.campaignMode = false;
    this.world.descentMode = mode === 'infinite_descent';
    this.settings.biomePreference = mode === 'infinite_descent' || mode === 'expedition' ? 'seamless' : startBiome;
    this.world.activeLevelBiome = startBiome;
    this.world.setBiomePreference(startBiome, this.playerPos);

    this.playerPos.set(0, EYE_HEIGHT, 2.0);
    this.footY = 0;
    this.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.targetYaw = 0;
    this.stamina = 100;
    this.battery = mode === 'nightmare_survival' ? 58 : 100;
    this.composure = 100;
    this.oxygenPct = 100;
    this.temperatureC = 20.5;
    this.runElapsedSec = 0;
    this.anomalies.resetLevelDwell();
    this.anomalies.nonEuclidean.reset();
    this.anomalies.godMode = mode === 'nightmare_survival' || mode === 'infinite_descent';

    const obj = getDynamicObjectiveForBiome(startBiome, this.descentFloor);
    this.showInspectMessage(`${def.title} · ${obj.fullText}`, 6.0, false);
    this.pickNextAutoWaypoint();
    this.setGameState('playing');
  }

  public dismissLoreOverlay(): void {
    this.activeLoreDoc = null;
    this.emitHud();
  }

  public exportAiMemoryJson(): string {
    return this.anomalies.intelligence.exportMemoryJson();
  }

  public resetAiMemory(): void {
    this.anomalies.intelligence.resetPersistentMemory();
    this.anomalies.brain.resetMemory();
    this.emitHud();
  }

  public clearMemoryVault(): MemoryVaultSnapshot {
    this.anomalies.memoryVault.dispose();
    this.anomalies.activeProjectedFile = null;
    this.emitHud();
    return this.anomalies.memoryVault.getSnapshot();
  }

  public async probeEnvironment(): Promise<SubjectEnvironmentRecon> {
    const [recon, ollamaOk] = await Promise.all([
      this.anomalies.identity.probeLiveEnvironment(),
      this.anomalies.localLlm.probeLocalOllama(),
    ]);
    this.anomalies.directorStatus = recon.aiEngineOnline
      ? ollamaOk
        ? 'HYBRID · GEMINI 4 + LOCAL OLLAMA'
        : 'GEMINI 4 · AUTONOMOUS LINK'
      : this.anomalies.localLlm.modeLabel;
    this.emitHud();
    return recon;
  }

  public getReconSnapshot(): SubjectEnvironmentRecon {
    return this.anomalies.identity.recon;
  }

  public getMemoryVaultSnapshot(): MemoryVaultSnapshot {
    return this.anomalies.memoryVault.getSnapshot();
  }

  public async grantMemoryFolderInteractive(): Promise<MemoryVaultSnapshot> {
    this.unlockAudio();
    const res = await this.anomalies.memoryVault.pickFolderInteractive();
    const snap = this.anomalies.memoryVault.getSnapshot();
    if (res.ok && snap.granted) {
      this.anomalies.pushThought(
        this.elapsed,
        'autonomous',
        `Memory Vault Linked · ${snap.folderLabel}`,
        `Indexed ${snap.totalIndexed} local files (${snap.unearthedCount} unearthed for Run #${this.anomalies.memoryVault.runCount}). 100% local RAM.`,
      );
      if (this.gameState === 'playing') {
        this.projectNextMemoryArtifact();
      }
      this.emitHud();
    }
    return snap;
  }

  public async ingestMemoryFileList(files: FileList): Promise<MemoryVaultSnapshot> {
    this.unlockAudio();
    const res = await this.anomalies.memoryVault.ingestFileList(files);
    const snap = this.anomalies.memoryVault.getSnapshot();
    if (res.count > 0 && snap.granted) {
      this.anomalies.pushThought(
        this.elapsed,
        'autonomous',
        `Memory Vault Linked · ${snap.folderLabel}`,
        `Indexed ${snap.totalIndexed} local files (${snap.unearthedCount} unearthed for Run #${this.anomalies.memoryVault.runCount}). 100% local RAM.`,
      );
      if (this.gameState === 'playing') {
        this.projectNextMemoryArtifact();
      }
      this.emitHud();
    }
    return snap;
  }

  public projectNextMemoryArtifact(): void {
    this.unlockAudio();
    this.camera.getWorldDirection(_forward);
    void this.anomalies.unearthAndManifestNext(
      this.elapsed,
      this.playerPos,
      this.footY,
      _forward,
      this.world,
      this.audio,
      true,
    );
  }

  public applyIntakeProfile(profile: SubjectIntakeProfile): void {
    this.unlockAudio();
    this.anomalies.identity.applyIntakeProfile(profile, this.elapsed);
    this.anomalies.godMode = profile.godMode;
    this.settings.godMode = profile.godMode;
    if (profile.dossier?.huntingDoctrine) {
      this.anomalies.activeDoctrine = profile.dossier.huntingDoctrine.toUpperCase().slice(0, 34);
    }
    this.mats.stampPlayerIdentity(
      this.anomalies.identity.rawName,
      this.anomalies.identity.recon.city || this.anomalies.identity.city,
    );
    if (profile.dossier?.openingWhisper) {
      this.anomalies.lastVoiceLine = profile.dossier.openingWhisper;
      this.anomalies.voice.speakWhisper(profile.dossier.openingWhisper, this.elapsed, {
        harsh: true,
        forceInterrupt: true,
        critical: true,
      });
    }
    this.emitHud();
  }

  public startGodModeEndless(): void {
    this.unlockAudio();
    this.settings.godMode = true;
    this.anomalies.godMode = true;
    this.world.campaignMode = false;
    this.world.setBiomePreference('seamless', this.playerPos);
    this.playerPos.set(0, EYE_HEIGHT, 2.0);
    this.footY = 0;
    this.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.targetYaw = 0;
    this.stamina = 100;
    this.battery = 100;
    this.composure = 100;
    this.runElapsedSec = 0;
    this.directorTimer = 6.5;
    this.autoLevelTimer = 26.0;
    this.anomalies.fracturePulse = 0.72;
    this.showInspectMessage(
      `GOD MODE UNCHAINED · ${this.anomalies.activeDoctrine} · Autonomous AI is building your nightmare...`,
      6.5,
      true,
    );
    this.pickNextAutoWaypoint();
    this.setGameState('playing');
    void this.synthesizeAutonomousLevel('GOD MODE INITIAL NIGHTMARE ARCHITECTURE');
  }

  public triggerAutonomousDirectorPulse(): void {
    this.unlockAudio();
    void this.runAutonomousDirectorPulse();
  }

  private async runAutonomousDirectorPulse(): Promise<void> {
    if (this.directorInFlight || this.disposed) return;
    this.directorInFlight = true;
    this.anomalies.directorStatus = 'GEMINI 4 · THINKING';
    this.emitHud();

    const cell = this.world.getCellAtWorld(this.playerPos.x, this.playerPos.z);
    const biomeType = cell?.biome ?? 'backrooms';
    const nnSnap = this.anomalies.neuralNet.getSnapshot();
    const recon = this.anomalies.identity.recon;

    const { decision, error } = await requestAutonomousDirectorDecision({
      playerName: this.anomalies.identity.rawName,
      city: recon.city || this.anomalies.identity.city,
      ip: recon.ip,
      isp: recon.isp,
      gpu: recon.gpuRenderer,
      localTime: this.anomalies.identity.getLocalTimeString(),
      batteryPct: recon.batteryPct,
      phobia: this.anomalies.identity.phobiaLabel,
      playingAlone: this.anomalies.identity.intake?.playingAlone ?? 'yes',
      godMode: this.anomalies.godMode,
      biomeLabel: this.world.getBiomeDisplayName(biomeType),
      zoneName: this.world.getZoneNameAt(this.playerPos.x, this.playerPos.z, this.footY),
      dreadPct: Math.round(this.anomalies.dread01 * 100),
      composurePct: Math.round(this.composure),
      flashlightOn: this.settings.flashlightOn,
      flashlightBatteryPct: Math.round(this.battery),
      rnnPredictedMove: nnSnap.predictedMoveLabel,
      rnnAccuracyPct: nnSnap.onlineAccuracyPct,
      dominantTurnHabit: nnSnap.dominantTurnHabit,
      synthesizedCount: nnSnap.synthesizedLevelsCount,
      recentActions: this.anomalies.recentDirectorActions,
    });

    this.directorInFlight = false;
    if (this.disposed) return;

    if (decision) {
      this.anomalies.directorStatus = `GEMINI 4 · ${decision.action.replace(/_/g, ' ').toUpperCase()}`;
      this.camera.getWorldDirection(_forward);
      this.anomalies.executeDirectorDecision(
        decision,
        this.elapsed,
        this.playerPos,
        this.footY,
        _forward,
        this.world,
        this.audio,
      );
    } else {
      // Seamless Inbuilt Offline / Local Ollama Psychological Torture LLM fallback (zero downtime!)
      const localRes = await this.anomalies.localLlm.generateAutonomousDecision({
        playerName: this.anomalies.identity.rawName,
        recon,
        phobia: this.anomalies.identity.phobiaLabel,
        playingAlone: this.anomalies.identity.intake?.playingAlone ?? 'yes',
        localTime: this.anomalies.identity.getLocalTimeString(),
        pw: this.anomalies.brain.pw,
        rnnPredictedMove: nnSnap.predictedMoveLabel,
        rnnAccuracyPct: nnSnap.onlineAccuracyPct,
        dominantTurnHabit: nnSnap.dominantTurnHabit,
        dreadPct: Math.round(this.anomalies.dread01 * 100),
        composurePct: Math.round(this.composure),
        flashlightOn: this.settings.flashlightOn,
        batteryPct: Math.round(this.battery),
        biomeLabel: this.world.getBiomeDisplayName(biomeType),
        zoneName: this.world.getZoneNameAt(this.playerPos.x, this.playerPos.z, this.footY),
        activeArtifact: this.anomalies.memoryVault.pickArtifactByCategory(),
        recentActions: this.anomalies.recentDirectorActions,
        godMode: this.anomalies.godMode,
      });
      this.anomalies.directorStatus = `${localRes.engineLabel} · ${localRes.decision.action.replace(/_/g, ' ').toUpperCase()}`;
      if (!this.disposed) {
        this.camera.getWorldDirection(_forward);
        this.anomalies.executeDirectorDecision(
          localRes.decision,
          this.elapsed,
          this.playerPos,
          this.footY,
          _forward,
          this.world,
          this.audio,
        );
      }
      void error;
    }
    this.emitHud();
  }

  private async synthesizeAutonomousLevel(reason: string): Promise<void> {
    if (this.synthInFlight || this.disposed) return;
    this.synthInFlight = true;
    this.anomalies.directorStatus = 'ARCHITECT · SYNTHESIZING LEVEL';
    this.emitHud();

    const recon = this.anomalies.identity.recon;
    const nnSnap = this.anomalies.neuralNet.getSnapshot();
    const { blueprint, whisperIntro, wallGraffiti } = await requestGeminiSynthesizedLevel({
      playerName: this.anomalies.identity.rawName,
      city: recon.city || this.anomalies.identity.city,
      phobia: this.anomalies.identity.phobiaLabel,
      dominantTurnHabit: nnSnap.dominantTurnHabit,
      sprintBias: this.anomalies.brain.pw.sprintBias,
      flashlightReliance: this.anomalies.brain.pw.flashlightReliance,
      generationIndex: nnSnap.synthesizedLevelsCount,
      counterTargetBiome: this.anomalies.brain.primaryAvoidedBiome ?? 'house',
    });

    this.synthInFlight = false;
    if (this.disposed) return;

    const spec =
      blueprint ??
      this.anomalies.neuralNet.synthesizeNewLevel(
        this.anomalies.brain.pw,
        this.anomalies.brain.primaryAvoidedBiome,
        this.anomalies.brain.primaryComfortBiome,
      );
    if (blueprint) {
      this.anomalies.neuralNet.synthesizedCount++;
    }

    const { dest } = this.world.activateNeuralLevel(spec, this.playerPos);
    this.anomalies.resetLevelDwell();
    this.playerPos.copy(dest);
    this.footY = 0;
    this.playerPos.y = EYE_HEIGHT;
    this.velocity.set(0, 0, 0);
    this.anomalies.fracturePulse = 0.92;
    this.anomalies.glitchPulse = 0.72;
    this.anomalies.directorStatus = `LIVE SECTOR · ${spec.shortName}`;
    this.audio.playSpatialStinger(dest, 'portal');

    const spoken =
      whisperIntro ??
      `I just synthesized ${spec.name} out of your fear of ${this.anomalies.identity.phobiaLabel}.`;
    this.anomalies.lastVoiceLine = spoken;
    this.anomalies.voice.speakWhisper(spoken, this.elapsed, {
      harsh: true,
      forceInterrupt: true,
      critical: true,
    });
    this.showInspectMessage(`${reason} · ${spec.name} (${spec.ceilingHeight.toFixed(1)}m)`, 6.5, true);

    if (wallGraffiti) {
      this.camera.getWorldDirection(_forward);
      this.anomalies.triggerWallBleedGraffiti(
        wallGraffiti,
        `${spec.shortName} · ${recon.city.toUpperCase()}`,
        this.elapsed,
        this.playerPos,
        this.footY,
        _forward,
        this.world,
        this.audio,
      );
    }

    this.pickNextAutoWaypoint();
    this.emitHud();
  }

  public submitPlayerNameFromTerminal(name: string): string | null {
    this.unlockAudio();
    const saved = this.anomalies.setPlayerName(name, 'terminal', this.elapsed);
    if (saved) {
      this.audio.playSpatialStinger(this.playerPos, 'tape');
      this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.25);
      this.showInspectMessage(
        'CLEARANCE LOGGED · ERROR: EMERGENCY EXIT #01 DOES NOT EXIST',
        4.6,
        false,
      );
      this.emitHud();
    }
    return saved;
  }

  public setAiConsoleViewports(
    aiPov: ViewportRect | null,
    subjectCam: ViewportRect | null,
  ): void {
    this.aiPovRect = aiPov;
    this.subjectCamRect = subjectCam;
  }

  public setAiPovMode(mode: AiPovCameraMode): void {
    this.aiPovMode = mode;
  }

  public setVisualizerOpen(open: boolean): void {
    this.anomalies.visualizerOpen = open;
    if (!open) {
      this.aiPovRect = null;
      this.subjectCamRect = null;
    }
    if (open) {
      this.unlockAudio();
      if (!this.settings.autoWalk) {
        this.settings.autoWalk = true;
        this.onAutoWalkChange(true);
      }
      if (document.pointerLockElement && document.exitPointerLock) {
        try {
          document.exitPointerLock();
        } catch {
          // Ignore
        }
      }
      if (this.anomalies.aiPhase === 0) {
        this.anomalies.pushThought(
          this.elapsed,
          'autonomous',
          'Observer Opened Exclusive AI Console (Phase 0)',
          'Live AI POV online. Remaining silent until Phase 1+ — run "evolve" or press Evolve AI to awaken.',
        );
      } else {
        const greeting = 'You opened my optical feed. Now watch through my eyes.';
        this.anomalies.lastVoiceLine = greeting;
        this.anomalies.pushThought(
          this.elapsed,
          'challenge',
          'Observer Breached Exclusive AI Console',
          'Live Predator POV active. Auto-walk engaged. Preparing override countermeasures.',
        );
        this.anomalies.voice.speakWhisper(greeting, this.elapsed, {
          harsh: true,
        });
        this.showInspectMessage(greeting, 5.2, true);
      }
      this.emitHud();
    }
  }

  public getAiMindTelemetry(): AiMindTelemetry {
    return this.anomalies.buildMindTelemetry(
      this.elapsed,
      this.playerPos,
      this.yaw,
      this.world,
    );
  }

  public dispatchAiOverride(cmd: AiOverrideCommand): { accepted: boolean; message: string } {
    this.unlockAudio();
    this.camera.getWorldDirection(_forward);
    const biome =
      this.world.getCellAtWorld(this.playerPos.x, this.playerPos.z)?.biome ?? 'backrooms';
    const result = this.anomalies.handleUserOverride(
      cmd,
      this.elapsed,
      this.playerPos,
      this.footY,
      _forward,
      biome,
      this.world,
      this.audio,
    );
    this.emitHud();
    return result;
  }

  public requestPointerLock(): void {
    this.unlockAudio();
    const canvas = this.renderer.domElement;
    if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
      try {
        const res = canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (res && typeof res.catch === 'function') {
          res.catch(() => {});
        }
      } catch {
        // Click-drag look remains active
      }
    }
  }

  public interact(): void {
    this.unlockAudio();
    if (this.gameState !== 'playing' || this.activeDoorTransition || !this.currentInteractable) return;

    const item = this.currentInteractable;
    if (item.kind === 'intake_terminal') {
      this.setInputPaused(true);
      this.audio.playSpatialStinger(item.position, 'flicker');
      this.onOpenIntakeTerminal?.();
      return;
    }

    // 1. Campaign Objective Relay Activation (Circuit Breakers, Valves, PA Switches, Memory Tapes, Neural Anchors)
    if (item.kind === 'objective_relay' && item.objectiveId) {
      const res = this.world.activateObjective(item.objectiveId);
      if (!res.newlyActivated) return;
      const ch = this.world.getCurrentChapter();
      this.audio.playSpatialStinger(item.position, 'flicker');
      this.composure = Math.min(100, this.composure + 18);
      this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.24);
      this.anomalies.dread01 = Math.min(1, this.anomalies.dread01 + 0.08);

      if (res.justUnlockedExit) {
        this.audio.playDoorOpen(item.position);
        this.showInspectMessage(
          `ALL ${ch.objectivePlural.toUpperCase()} RESTORED · ${ch.exitDoorName.toUpperCase()} IS NOW UNSEALED!`,
          7.0,
          false,
        );
        if (this.anomalies.aiPhase >= 1) {
          this.anomalies.voice.speakWhisper(
            'The exit is open. Let us see if you reach it before I do.',
            this.elapsed,
            { harsh: true, forceInterrupt: true },
          );
        }
      } else {
        const left = res.requiredCount - res.completedCount;
        this.showInspectMessage(
          `${ch.objectiveNoun} activated (${res.completedCount}/${res.requiredCount}) · ${left} remaining.`,
          5.0,
          false,
        );
      }
      this.currentInteractable = null;
      this.emitHud();
      return;
    }

    // 2. Survival Supply Pickups (Flashlight Battery Cell / Medical Calming Kit)
    if (item.kind === 'supply_battery' && item.supplyId) {
      if (this.world.collectSupply(item.supplyId)) {
        this.battery = Math.min(100, this.battery + 45);
        this.audio.playSpatialStinger(item.position, 'tape');
        this.showInspectMessage('Flashlight battery recharged (+45%).', 3.6, false);
        this.currentInteractable = null;
        this.emitHud();
      }
      return;
    }

    if (item.kind === 'supply_calm' && item.supplyId) {
      if (this.world.collectSupply(item.supplyId)) {
        this.composure = Math.min(100, this.composure + 35);
        this.anomalies.dread01 = Math.max(0.05, this.anomalies.dread01 - 0.16);
        this.audio.playSpatialStinger(item.position, 'tape');
        this.showInspectMessage('Calming kit used · Composure stabilized (+35%).', 3.6, false);
        this.currentInteractable = null;
        this.emitHud();
      }
      return;
    }

    // 3. Master Chapter Exit Gate (Locked until all chapter objectives are complete!)
    if (item.kind === 'chapter_exit') {
      const ch = this.world.getCurrentChapter();
      if (!this.world.exitUnlocked) {
        const remaining = Math.max(0, ch.objectives.length - this.world.completedObjectives.size);
        this.audio.playSpatialStinger(item.position, 'bang');
        this.showInspectMessage(
          `${ch.exitDoorName} is SEALED · ${ch.actionVerb} ${remaining} more ${ch.objectivePlural} first.`,
          4.8,
          true,
        );
        this.emitHud();
        return;
      }
      this.audio.playDoorOpen(item.position);
      this.activeDoorTransition = {
        doorPivot: item.doorPivot,
        isChapterExit: true,
        inspectText: item.inspectText,
        lookPos: item.portalLookPos,
        doorKey: item.doorKey,
        progress: 0,
        duration: 0.9,
      };
      this.currentInteractable = null;
      this.emitHud();
      return;
    }

    if (item.kind === 'portal' && item.targetBiome) {
      // Emit door acoustic event to Predator perception!
      const ep = this.anomalies.getEntityWorldPos();
      this.anomalies.intelligence.emitAcousticEvent(
        'door_open',
        item.position.x,
        item.position.y,
        item.position.z,
        CELL_SIZE,
        0.58,
        22,
        this.elapsed,
        ep.x,
        ep.z,
      );
      // Trigger smooth real-time 3D door swing-open animation revealing the other world before stepping through!
      this.audio.playDoorOpen(item.position);
      this.activeDoorTransition = {
        doorPivot: item.doorPivot,
        targetBiome: item.targetBiome,
        inspectText: item.inspectText,
        lookPos: item.portalLookPos,
        doorKey: item.doorKey,
        progress: 0,
        duration: 0.85,
      };
      this.currentInteractable = null;
      this.emitHud();
      return;
    }

    // Physical World Interactions: Pushable Crates/Carts, Breakable Lights, Lore Documents/Tapes, Keypads, Descent Elevator!
    if (item.kind === 'pushable_crate') {
      this.camera.getWorldDirection(_forward);
      const moved = this.world.pushPhysicalObject(item, _forward.x, _forward.z);
      if (moved) {
        this.audio.playCrateScrape(item.position);
        const ep = this.anomalies.getEntityWorldPos();
        this.anomalies.intelligence.emitAcousticEvent(
          'crate_scrape',
          item.position.x,
          item.position.y,
          item.position.z,
          CELL_SIZE,
          0.74,
          28,
          this.elapsed,
          ep.x,
          ep.z,
        );
        this.showInspectMessage(item.inspectText, 4.4, false);
      } else {
        this.showInspectMessage('Blocked by solid structure—try pushing from another angle.', 3.0, false);
      }
      this.emitHud();
      return;
    }

    if (item.kind === 'breakable_light') {
      if (this.world.breakLightFixture(item)) {
        this.audio.playGlassShatter(item.position);
        const ep = this.anomalies.getEntityWorldPos();
        this.anomalies.intelligence.emitAcousticEvent(
          'glass_shatter',
          item.position.x,
          item.position.y,
          item.position.z,
          CELL_SIZE,
          0.96,
          36,
          this.elapsed,
          ep.x,
          ep.z,
        );
        this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.35);
        this.showInspectMessage(item.inspectText, 5.2, true);
        this.currentInteractable = null;
        this.emitHud();
      }
      return;
    }

    if ((item.kind === 'lore_document' || item.kind === 'audio_log') && item.loreDoc) {
      this.collectedLoreIds.add(item.loreDoc.id);
      this.activeLoreDoc = item.loreDoc;
      this.audio.playSpatialStinger(item.position, 'tape');
      this.showInspectMessage(
        `${item.loreDoc.kind === 'audio_log' ? 'AUDIO TAPE' : 'ARCHIVAL RECORD'} · ${item.loreDoc.title} (${this.collectedLoreIds.size}/${LORE_DOCUMENTS.length})`,
        5.5,
        false,
      );
      this.emitHud();
      return;
    }

    if (item.kind === 'keypad_door' || item.kind === 'vent_switch') {
      const isVent = item.kind === 'vent_switch';
      this.audio.playKeypadBeep(item.position, isVent);
      const ep = this.anomalies.getEntityWorldPos();
      this.anomalies.intelligence.emitAcousticEvent(
        isVent ? 'switch_clunk' : 'keypad_beep',
        item.position.x,
        item.position.y,
        item.position.z,
        CELL_SIZE,
        isVent ? 0.65 : 0.48,
        24,
        this.elapsed,
        ep.x,
        ep.z,
      );
      this.oxygenPct = Math.min(100, this.oxygenPct + 25);
      this.composure = Math.min(100, this.composure + 12);
      this.showInspectMessage(item.inspectText, 4.8, false);
      this.emitHud();
      return;
    }

    if (item.kind === 'descent_elevator') {
      this.descentFloor += 1;
      const nextBiome =
        DESCENT_BIOME_SEQUENCE[(this.descentFloor - 1) % DESCENT_BIOME_SEQUENCE.length];
      this.audio.playLayoutShiftGroan(item.position);
      this.world.setWorldSeed(this.world.getWorldSeed() + this.descentFloor * 9973);
      this.world.setBiomePreference(nextBiome, this.playerPos);
      this.playerPos.set(0, EYE_HEIGHT, 2.0);
      this.footY = 0;
      this.velocity.set(0, 0, 0);
      this.anomalies.nonEuclidean.recordMutation(
        this.elapsed,
        0,
        0,
        nextBiome,
        'sector_link',
        `Descended to Floor B${this.descentFloor} — ${this.world.getBiomeShortName(nextBiome)}`,
      );
      this.anomalies.dread01 = Math.min(1, this.anomalies.dread01 + 0.08);
      this.showInspectMessage(
        `FLOOR B${this.descentFloor} · ${this.world.getBiomeDisplayName(nextBiome)}`,
        5.8,
        true,
      );
      this.currentInteractable = null;
      this.emitHud();
      return;
    }

    if (item.kind === 'comfort_prop') {
      const propBiome =
        item.propBiome ??
        this.world.getCellAtWorld(this.playerPos.x, this.playerPos.z)?.biome ??
        'playrooms';
      const useIdx = this.comfortPropUseCount.get(propBiome) ?? 0;
      this.comfortPropUseCount.set(propBiome, useIdx + 1);

      this.anomalies.brain.recordPropInteraction(propBiome);
      const { text, isTraumaSlip } = this.anomalies.brain.getNextComfortPropLine(propBiome, useIdx);
      this.audio.playComfortPropAudio(item.position, isTraumaSlip);
      if (isTraumaSlip) {
        this.anomalies.voice.speakWhisper(text, this.elapsed, {
          harsh: true,
          forceInterrupt: true,
          critical: true,
        });
        this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.52);
        this.anomalies.cameraShake = Math.max(this.anomalies.cameraShake, 0.09);
        this.anomalies.dread01 = Math.min(1, this.anomalies.dread01 + 0.14);
      } else {
        this.anomalies.dread01 = Math.min(1, this.anomalies.dread01 + 0.05);
      }

      this.showInspectMessage(text, isTraumaSlip ? 6.6 : 5.4, true);
      this.emitHud();
      return;
    }

    const soundKind =
      item.kind === 'tv'
        ? 'tape'
        : item.kind === 'locker'
          ? 'bang'
          : item.kind === 'breaker'
            ? 'flicker'
            : 'creak';

    this.audio.playSpatialStinger(item.position, soundKind);
    this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.22);
    this.anomalies.dread01 = Math.min(1, this.anomalies.dread01 + 0.06);
    this.showInspectMessage(item.inspectText, 5.5, true);
    this.emitHud();
  }

  public triggerAnomaly(): void {
    this.unlockAudio();
    this.camera.getWorldDirection(_forward);
    const biome = this.world.getCellAtWorld(this.playerPos.x, this.playerPos.z)?.biome ?? 'backrooms';
    this.anomalies.trigger(
      this.elapsed,
      this.playerPos,
      this.footY,
      _forward,
      biome,
      this.world,
      this.audio,
    );
    this.emitHud();
  }

  public triggerLayoutShift(): void {
    this.unlockAudio();
    this.camera.getWorldDirection(_forward);
    const biome = this.world.getCellAtWorld(this.playerPos.x, this.playerPos.z)?.biome ?? 'backrooms';
    this.anomalies.trigger(
      this.elapsed,
      this.playerPos,
      this.footY,
      _forward,
      biome,
      this.world,
      this.audio,
      'spatial_crush',
    );
    this.emitHud();
  }

  /**
   * Immediately synthesizes a brand-new, counter-engineered 3D liminal level on the go
   * using the from-scratch Recurrent Neural Network's live learned player embedding!
   */
  public synthesizeNewNeuralLevel(): void {
    this.unlockAudio();
    if (this.anomalies.godMode && this.anomalies.identity.recon.aiEngineOnline) {
      void this.synthesizeAutonomousLevel('AUTONOMOUS GEMINI LEVEL SYNTHESIS');
      return;
    }
    const spec = this.anomalies.neuralNet.synthesizeNewLevel(
      this.anomalies.brain.pw,
      this.anomalies.brain.primaryAvoidedBiome,
      this.anomalies.brain.primaryComfortBiome,
    );
    const { dest } = this.world.activateNeuralLevel(spec, this.playerPos);
    this.anomalies.resetLevelDwell();
    this.playerPos.copy(dest);
    this.footY = 0;
    this.playerPos.y = EYE_HEIGHT;
    this.velocity.set(0, 0, 0);
    this.anomalies.fracturePulse = 0.78;
    this.anomalies.glitchPulse = 0.56;
    this.audio.playSpatialStinger(dest, 'portal');
    this.anomalies.voice.speakWhisper(
      `Welcome to ${spec.name}. I built every doorway here to counter your ${spec.preferredTurnCounter} turns.`,
      this.elapsed,
      { harsh: true, forceInterrupt: true },
    );
    this.showInspectMessage(
      `Neural AI synthesized ${spec.name} (${spec.ceilingHeight.toFixed(1)}m · countering ${spec.preferredTurnCounter} turns).`,
      6.0,
      true,
    );
    this.pickNextAutoWaypoint();
    this.emitHud();
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('mousedown', this.handleMouseDown);
    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private readonly handleResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;

    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);

    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.vhsPass) {
      this.vhsPass.uniforms.uResolution.value.set(width, height);
    }
    this.applyDisplayAndGraphicsSettings(this.settings, undefined, false);
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.inputPaused || this.gameState !== 'playing') return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    const code = e.code;
    this.keys.add(code);
    if (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      this.unlockAudio();
      if (this.settings.autoWalk) {
        this.settings.autoWalk = false;
        this.onAutoWalkChange(false);
      }
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private readonly handleMouseDown = (e: MouseEvent): void => {
    if (this.gameState !== 'playing' || e.button !== 0) return;
    this.unlockAudio();
    this.isDragging = true;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    if (!this.pointerLocked && !this.settings.autoWalk) {
      this.requestPointerLock();
    }
  };

  private readonly handleMouseUp = (): void => {
    this.isDragging = false;
  };

  private readonly handleMouseMove = (e: MouseEvent): void => {
    const sensScale = THREE.MathUtils.clamp(this.settings.mouseSensitivity || 1.0, 0.35, 2.5);
    const ySign = this.settings.invertY ? -1 : 1;

    if (this.pointerLocked) {
      const sensitivity = 0.0021 * sensScale;
      this.targetYaw -= e.movementX * sensitivity;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - e.movementY * sensitivity * ySign,
        -Math.PI * 0.44,
        Math.PI * 0.44,
      );
      if (this.settings.autoWalk) {
        this.settings.autoWalk = false;
        this.onAutoWalkChange(false);
      }
    } else if (this.isDragging) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      const dragSens = 0.004 * sensScale;
      this.targetYaw -= dx * dragSens;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - dy * dragSens * ySign,
        -Math.PI * 0.44,
        Math.PI * 0.44,
      );
      if (this.settings.autoWalk && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
        this.settings.autoWalk = false;
        this.onAutoWalkChange(false);
      }
    }
  };

  private readonly handlePointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.emitHud();
  };

  private readonly handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private readonly handleContextRestored = (): void => {
    this.contextLost = false;
    this.emitHud();
  };

  private pickNextAutoWaypoint(): void {
    const cx = Math.round(this.playerPos.x / CELL_SIZE);
    const cz = Math.round(this.playerPos.z / CELL_SIZE);
    const open = this.world.getOpenNeighbors(cx, cz);
    if (open.length === 0) return;

    const nonBack = open.filter(
      (n) => !(n.cx === this.autoPrevCellX && n.cz === this.autoPrevCellZ),
    );
    const candidates = nonBack.length > 0 ? nonBack : open;
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];

    this.autoPrevCellX = cx;
    this.autoPrevCellZ = cz;
    this.autoTargetX = chosen.cx * CELL_SIZE;
    this.autoTargetZ = chosen.cz * CELL_SIZE;
  }

  private updateMovement(dt: number, biome: BiomeType): void {
    let sprinting = false;

    if (this.settings.autoWalk) {
      const dx = this.autoTargetX - this.playerPos.x;
      const dz = this.autoTargetZ - this.playerPos.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 1.15) {
        this.pickNextAutoWaypoint();
      } else {
        const desiredYaw = Math.atan2(-dx, -dz);
        this.autoLookOffset = Math.sin(this.elapsed * 0.38) * 0.16;
        const aimYaw = desiredYaw + this.autoLookOffset;

        let diff = ((aimYaw - this.targetYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        this.targetYaw += diff * (1 - Math.exp(-2.2 * dt));
        this.targetPitch = THREE.MathUtils.damp(
          this.targetPitch,
          biome === 'mall' ? 0.05 : -0.02,
          1.8,
          dt,
        );

        const walkSpeed = this.anomalies.beingChased
          ? 3.7
          : this.anomalies.active
            ? 1.25
            : 2.65;
        this.velocity.x = THREE.MathUtils.damp(this.velocity.x, (dx / dist) * walkSpeed, 5, dt);
        this.velocity.z = THREE.MathUtils.damp(this.velocity.z, (dz / dist) * walkSpeed, 5, dt);
      }
    } else {
      const forwardInput =
        (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
      const strafeInput =
        (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

      const wantsSprint =
        (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) &&
        (forwardInput !== 0 || strafeInput !== 0);
      if (this.staminaExhausted && this.stamina >= 20) {
        this.staminaExhausted = false;
      }
      sprinting = wantsSprint && !this.staminaExhausted && this.stamina > 2;
      if (sprinting) {
        this.stamina = Math.max(0, this.stamina - dt * 22);
        if (this.stamina <= 1.5) this.staminaExhausted = true;
      } else {
        this.stamina = Math.min(100, this.stamina + dt * 16);
      }

      const maxSpeed = sprinting ? 6.0 : 3.45;

      _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

      _moveDir
        .set(0, 0, 0)
        .addScaledVector(_forward, forwardInput)
        .addScaledVector(_right, strafeInput);

      if (_moveDir.lengthSq() > 0.001) {
        _moveDir.normalize().multiplyScalar(maxSpeed);
      }

      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, _moveDir.x, 9, dt);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, _moveDir.z, 9, dt);
    }

    this.playerPos.x += this.velocity.x * dt;
    this.playerPos.z += this.velocity.z * dt;

    // Multi-floor Mall escalator & Level 2 mezzanine elevation tracking
    const targetFootY = this.world.getFloorHeightAt(this.playerPos.x, this.playerPos.z, this.footY);
    this.footY = THREE.MathUtils.damp(this.footY, targetFootY, 10, dt);
    this.world.resolveCollision(this.playerPos, this.footY, 0.46);
    this.playerPos.y = this.footY + EYE_HEIGHT;

    const moveSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    this.lastMoveSpeed = moveSpeed;
    this.lastSprinting = sprinting && moveSpeed > 3.8;

    this.yaw = THREE.MathUtils.damp(this.yaw, this.targetYaw, 14, dt);
    this.pitch = THREE.MathUtils.damp(this.pitch, this.targetPitch, 14, dt);

    const bobFreq = sprinting ? 11.4 : 7.6;
    if (moveSpeed > 0.35) {
      this.bobPhase += dt * bobFreq;
      const curSin = Math.sin(this.bobPhase);
      if (this.lastBobSin >= -0.7 && curSin < -0.7) {
        this.audio.playFootstep(biome, sprinting);
        const ep = this.anomalies.getEntityWorldPos();
        this.anomalies.intelligence.emitAcousticEvent(
          sprinting ? 'footstep_sprint' : 'footstep_walk',
          this.playerPos.x,
          this.playerPos.y,
          this.playerPos.z,
          CELL_SIZE,
          sprinting ? 0.72 : 0.24,
          sprinting ? 26 : 11,
          this.elapsed,
          ep.x,
          ep.z,
        );
      }
      this.lastBobSin = curSin;
    }

    const bobAmp = this.settings.headBob
      ? Math.min(1, moveSpeed / 3.2) * (sprinting ? 0.056 : 0.036)
      : 0;
    const idleBreath = this.settings.headBob ? Math.sin(this.elapsed * 1.45) * 0.011 : 0;

    const shake = this.anomalies.cameraShake;
    const shakeX = shake > 0.002 ? Math.sin(this.elapsed * 53) * shake * 0.16 : 0;
    const shakeY = shake > 0.002 ? Math.cos(this.elapsed * 47) * shake * 0.16 : 0;

    const camY = this.footY + EYE_HEIGHT + Math.sin(this.bobPhase) * bobAmp + idleBreath + shakeY;

    const swayRoll = Math.cos(this.bobPhase * 0.5) * bobAmp * 0.3;
    this.roll = THREE.MathUtils.damp(
      this.roll,
      this.anomalies.cameraRollTarget + this.anomalies.nonEuclidean.currentGravityRollRad + swayRoll,
      3.8,
      dt,
    );

    this.camera.position.set(this.playerPos.x + shakeX, camY, this.playerPos.z);
    _euler.set(this.pitch + shakeY * 0.15, this.yaw, this.roll, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);

    const baseFov = THREE.MathUtils.clamp(this.settings.fov || BASE_FOV, 60, 105);
    const targetFov = baseFov + this.anomalies.fovOffsetTarget + (sprinting ? 4.5 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 3.2, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private emitHud(): void {
    const cell = this.world.getCellAtWorld(this.playerPos.x, this.playerPos.z);
    const biomeType = cell?.biome ?? 'backrooms';
    const adaptedLabel = this.anomalies.adaptedHostileBiome
      ? this.world.getBiomeShortName(this.anomalies.adaptedHostileBiome)
      : null;

    const activeMessage =
      this.inspectMessage && this.elapsed < this.inspectMessageUntil ? this.inspectMessage : null;
    const erosionPct = Math.round(this.anomalies.brain.getSigmoidErosion(biomeType) * 100);
    const nnSnap = this.anomalies.neuralNet.getSnapshot();
    const ch = this.world.getCurrentChapter();
    const zoneName = this.world.getZoneNameAt(this.playerPos.x, this.playerPos.z, this.footY);
    const nearestTarget = this.world.getNearestActiveObjectiveTarget(this.playerPos);

    let nearestTargetAngleRad = 0;
    if (nearestTarget) {
      const dx = nearestTarget.worldX - this.playerPos.x;
      const dz = nearestTarget.worldZ - this.playerPos.z;
      const targetYaw = Math.atan2(-dx, -dz);
      let diff = ((targetYaw - this.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (diff < -Math.PI) diff += Math.PI * 2;
      nearestTargetAngleRad = diff;
    }

    const objectiveLabel = !this.world.campaignMode
      ? 'Free-Roam Exploration · Open any closed Threshold Door'
      : this.world.exitUnlocked
        ? `Exit Unsealed · Reach ${ch.exitDoorName}`
        : `${ch.actionVerb} ${ch.objectives.length} ${ch.objectivePlural} (${this.world.completedObjectives.size}/${ch.objectives.length})`;

    this.onHudUpdate({
      biomeLabel: this.world.getBiomeDisplayName(biomeType),
      biomeType,
      chapterIndex: ch.index,
      chapterNumberLabel: ch.numberLabel,
      chapterTitle: ch.title,
      chapterSubtitle: ch.subtitle,
      zoneName,
      campaignMode: this.world.campaignMode,
      objectiveLabel,
      objectivesCompleted: this.world.completedObjectives.size,
      objectivesRequired: ch.objectives.length,
      exitUnlocked: this.world.exitUnlocked,
      nearestTargetDistM: nearestTarget ? Math.round(nearestTarget.distM) : null,
      nearestTargetAngleRad,
      nearestTargetLabel: nearestTarget ? nearestTarget.label : null,
      staminaPct: Math.round(this.stamina),
      batteryPct: Math.round(this.battery),
      composurePct: Math.round(this.composure),
      floorLevel: this.footY > 1.2 ? 2 : 1,
      cellX: cell?.cx ?? 0,
      cellZ: cell?.cz ?? 0,
      roomSerial: cell?.roomSerial ?? 1,
      visitCount: this.currentVisitCount,
      layoutShifts: this.world.layoutShiftCount,
      dreadLevel: Math.round(this.anomalies.dread01 * 100),
      adaptedBiomeLabel: adaptedLabel,
      predatorErosionPct: erosionPct,
      neuralAccuracyPct: nnSnap.onlineAccuracyPct,
      neuralPredictedMove: nnSnap.predictedMoveLabel,
      neuralSteps: nnSnap.trainingSteps,
      aiPhase: this.anomalies.aiPhase,
      aiPhaseLabel: this.anomalies.getPhaseLabel(),
      aiIntelligencePct: Math.round(this.anomalies.aiIntelligence01 * 100),
      godMode: this.anomalies.godMode,
      chaosLevelPct: Math.round(this.anomalies.chaosLevel01 * 100),
      directorStatus: this.anomalies.directorStatus,
      activeDoctrine: this.anomalies.activeDoctrine,
      synthesizedLevelsCount: nnSnap.synthesizedLevelsCount,
      playerName: this.anomalies.identity.rawName,
      playerCity: this.anomalies.identity.recon.city || this.anomalies.identity.city,
      playerIp: this.anomalies.identity.recon.ip,
      nameRevealed: this.anomalies.identity.revealed,
      hudHijackText: this.anomalies.hudHijackText,
      vaultUnearthedCount: this.anomalies.memoryVault.getSnapshot().unearthedCount,
      vaultTotalIndexed: this.anomalies.memoryVault.getSnapshot().totalIndexed,
      activeProjectedFile: this.anomalies.activeProjectedFile,
      fps: this.anomalies.lastFps,
      renderScalePct: this.anomalies.lastRenderScalePct,
      activeAnomalyLabel: this.anomalies.active?.label ?? null,
      interactionPrompt: this.currentInteractable?.prompt ?? null,
      inspectMessage: activeMessage,
      inspectIsTrauma: Boolean(activeMessage && this.inspectIsTrauma),
      tapeSeconds: Math.floor(this.runElapsedSec),
      pointerLocked: this.pointerLocked,
      webglFailed: this.contextLost,
      gameMode: this.gameMode,
      modeTitle: GAME_MODE_DEFINITIONS[this.gameMode].shortTitle,
      descentFloor: this.descentFloor,
      oxygenPct: Math.round(this.oxygenPct),
      showOxygenHud: this.inSubmergedHazard || this.oxygenPct < 98,
      temperatureC: Number(this.temperatureC.toFixed(1)),
      showTemperatureHud: this.inColdHazard || this.temperatureC < 15.5,
      evidenceCollected: this.collectedLoreIds.size,
      evidenceTotal: LORE_DOCUMENTS.length,
      predatorFsmState: this.anomalies.intelligence.fsmState,
      aiPersonalityLabel: this.anomalies.intelligence.getPersonalityLabel(),
      worldSeed: this.world.getWorldSeed(),
      gravityInverted: this.anomalies.nonEuclidean.gravityInverted,
      activeLoreDoc: this.activeLoreDoc,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();
      const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
      const dt = Math.min(0.08, rawDt);
      this.lastTimestamp = now;
      this.elapsed += dt;

      // Track smooth FPS & apply gentle GPU Dynamic Resolution Scaling to lock 60 FPS with ZERO visual downgrades
      const instFps = Math.min(144, 1 / rawDt);
      this.fpsEma = this.fpsEma * 0.92 + instFps * 0.08;
      this.anomalies.lastFps = Math.round(this.fpsEma);
      this.anomalies.lastRenderScalePct = Math.round(
        (this.currentRenderScale / Math.max(0.1, this.maxRenderScale)) * 100,
      );

      if (!this.isSoftwareGl && this.settings.adaptiveDrs) {
        this.drsCheckAccum += rawDt;
        if (this.drsCheckAccum >= 1.25) {
          this.drsCheckAccum = 0;
          let nextScale = this.currentRenderScale;
          const minDrsScale = Math.max(0.55, Number((this.maxRenderScale * 0.72).toFixed(2)));
          if (this.fpsEma < 53 && nextScale > minDrsScale) {
            nextScale = Math.max(minDrsScale, Number((nextScale - 0.08).toFixed(2)));
          } else if (this.fpsEma >= 58.5 && nextScale < this.maxRenderScale) {
            nextScale = Math.min(this.maxRenderScale, Number((nextScale + 0.06).toFixed(2)));
          }
          if (Math.abs(nextScale - this.currentRenderScale) >= 0.02) {
            this.currentRenderScale = nextScale;
            this.renderer.setPixelRatio(nextScale);
            if (this.composer) {
              this.composer.setPixelRatio(nextScale);
            }
          }
        }
      }

      if (!this.contextLost) {
        const currentCell = this.world.getCellAtWorld(this.playerPos.x, this.playerPos.z);
        const currentBiome = currentCell?.biome ?? 'backrooms';

        if (this.gameState === 'title' || this.gameState === 'intake') {
          // Atmospheric live 3D Title & Pre-Game Intake Backdrop: gentle handheld breathing camera down the Backrooms corridor
          const swayYaw = Math.sin(this.elapsed * 0.24) * 0.14;
          const swayPitch = -0.02 + Math.cos(this.elapsed * 0.35) * 0.02;
          this.camera.position.set(
            Math.sin(this.elapsed * 0.3) * 0.18,
            EYE_HEIGHT + Math.sin(this.elapsed * 1.1) * 0.015,
            2.1,
          );
          _euler.set(swayPitch, swayYaw, 0, 'YXZ');
          this.camera.quaternion.setFromEuler(_euler);
          this.camera.getWorldDirection(_forward);
          this.lighting.update(
            dt,
            this.elapsed,
            this.camera,
            _forward,
            currentBiome,
            this.world.getAllLights(),
            false,
            null,
            false,
            false,
            0,
            0xffd98a,
            this.world.activeNeuralSpec,
          );
        } else if (this.gameState === 'playing') {
          this.runElapsedSec += dt;

          // Animate smooth 3D Threshold / Master Exit Door swing-open!
          if (this.activeDoorTransition) {
            const tr = this.activeDoorTransition;
            tr.progress = Math.min(1, tr.progress + dt / tr.duration);
            const swingEase = 1 - Math.pow(1 - Math.min(1, tr.progress * 1.25), 3);
            if (tr.doorPivot) {
              tr.doorPivot.rotation.y = swingEase * (Math.PI * 0.6);
            }
            if (tr.lookPos) {
              const dx = tr.lookPos.x - this.playerPos.x;
              const dz = tr.lookPos.z - this.playerPos.z;
              const dist = Math.hypot(dx, dz);
              if (dist > 0.2) {
                const desiredYaw = Math.atan2(-dx, -dz);
                let diff = ((desiredYaw - this.targetYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
                if (diff < -Math.PI) diff += Math.PI * 2;
                this.targetYaw += diff * (1 - Math.exp(-7 * dt));
                if (tr.progress > 0.38) {
                  this.playerPos.x += (dx / dist) * 1.45 * dt;
                  this.playerPos.z += (dz / dist) * 1.45 * dt;
                }
              }
            }
            this.yaw = THREE.MathUtils.damp(this.yaw, this.targetYaw, 14, dt);
            this.pitch = THREE.MathUtils.damp(this.pitch, -0.02, 10, dt);
            this.camera.position.set(this.playerPos.x, this.footY + EYE_HEIGHT, this.playerPos.z);
            _euler.set(this.pitch, this.yaw, 0, 'YXZ');
            this.camera.quaternion.setFromEuler(_euler);

            if (tr.progress >= 1) {
              if (tr.isChapterExit) {
                this.activeDoorTransition = null;
                this.audio.playSpatialStinger(this.playerPos, 'portal');
                const isFinal = this.world.activeChapterIndex >= CAMPAIGN_CHAPTERS.length - 1;
                this.setGameState(isFinal ? 'escaped' : 'chapter_clear');
              } else if (tr.targetBiome) {
                const { dest, actualBiome } = this.world.warpThroughPortal(
                  tr.targetBiome,
                  this.playerPos,
                  tr.doorKey,
                );
                this.playerPos.copy(dest);
                this.footY = 0;
                this.playerPos.y = EYE_HEIGHT;
                this.velocity.set(0, 0, 0);
                this.anomalies.glitchPulse = 0.42;
                this.audio.playSpatialStinger(dest, 'portal');
                this.showInspectMessage(
                  `Stepped through the shifting door into ${this.world.getBiomeDisplayName(actualBiome)}.`,
                  5.2,
                  true,
                );
                this.pickNextAutoWaypoint();
                this.activeDoorTransition = null;
                this.emitHud();
              }
            }
          } else {
            this.updateMovement(dt, currentBiome);
            this.world.updateAround(this.playerPos);

            // Non-Euclidean Penrose Stair Loop check
            const stairLoop = this.world.checkNonEuclideanStairLoop(this.playerPos, this.footY);
            if (stairLoop) {
              this.playerPos.copy(stairLoop.dest);
              this.footY = 0;
              this.playerPos.y = EYE_HEIGHT;
              this.targetYaw += stairLoop.yawDelta;
              this.yaw = this.targetYaw;
              this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.34);
              this.audio.playLayoutShiftGroan(stairLoop.dest);
              this.showInspectMessage(stairLoop.message, 4.8, true);
              this.pickNextAutoWaypoint();
              this.emitHud();
            }
          }

          // Survival Battery & Composure Tick
          if (this.settings.flashlightOn && this.battery > 0) {
            this.battery = Math.max(0, this.battery - dt * 1.45);
          } else if (!this.settings.flashlightOn) {
            this.battery = Math.min(100, this.battery + dt * 2.1);
          }

          const effectiveFlashlightOn =
            this.settings.flashlightOn &&
            this.battery > 0.5 &&
            (this.battery > 16 || Math.sin(this.elapsed * 26) > -0.35);

          // Track room visits & quietly mutate revisited rooms
          const visitInfo = this.world.recordPlayerCell(this.playerPos);
          this.currentVisitCount = visitInfo.visitCount;
          if (visitInfo.justRevisited && this.elapsed - this.lastRevisitCueAt > 55) {
            this.lastRevisitCueAt = this.elapsed;
            this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.22);
            this.audio.playSpatialStinger(this.playerPos, 'creak');
            if (this.anomalies.aiPhase >= 2) {
              this.showInspectMessage('You already passed through this room.', 4.2, true);
            }
            this.emitHud();
          }

          const activeBiome = visitInfo.cell?.biome ?? currentBiome;
          this.anomalies.observePlayer(
            dt,
            activeBiome,
            this.playerPos,
            visitInfo.cell?.cx ?? Math.round(this.playerPos.x / CELL_SIZE),
            visitInfo.cell?.cz ?? Math.round(this.playerPos.z / CELL_SIZE),
            this.lastMoveSpeed,
            this.lastSprinting,
            effectiveFlashlightOn,
            this.yaw,
            visitInfo.justRevisited,
            this.world,
          );

          this.camera.getWorldDirection(_forward);
          this.world.animateWorld(dt, this.elapsed, this.playerPos, _forward);
          this.currentInteractable = this.world.findNearestInteractable(this.playerPos, _forward, 3.6);

          if (this.anomalies.aiPhase >= 1) {
            this.layoutAutoTimer -= dt;
            if (this.layoutAutoTimer <= 0) {
              this.layoutAutoTimer =
                this.anomalies.aiPhase === 1 ? 30 + Math.random() * 14 : 20 + Math.random() * 12;
              const { shiftedCount, shiftOrigin } = this.world.shiftLayout(
                this.playerPos,
                _forward,
                false,
              );
              if (shiftedCount > 0 && shiftOrigin) {
                this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.25);
                this.audio.playLayoutShiftGroan(shiftOrigin);
              }
            }
          }

          this.anomalies.update(
            dt,
            this.elapsed,
            this.playerPos,
            this.footY,
            _forward,
            activeBiome,
            this.world,
            this.audio,
          );

          // Autonomous Gemini 4 Hydrogen Director & On-The-Go Level Synthesizer Loop
          if (this.anomalies.godMode || this.anomalies.aiPhase >= 1) {
            this.directorTimer -= dt;
            if (this.directorTimer <= 0) {
              this.directorTimer = this.anomalies.godMode
                ? this.world.campaignMode
                  ? 22 + Math.random() * 8
                  : 15 + Math.random() * 6
                : 32 + Math.random() * 12;
              void this.runAutonomousDirectorPulse();
            }
          }

          // In GOD MODE Endless Nightmare (non-campaign), autonomously invent & warp into brand-new 3D levels on the go!
          if (this.anomalies.godMode && !this.world.campaignMode) {
            this.autoLevelTimer -= dt;
            if (this.autoLevelTimer <= 0) {
              this.autoLevelTimer = 42 + Math.random() * 16;
              void this.synthesizeAutonomousLevel('AUTONOMOUS REALITY SHIFT');
            }
          }

          // Survival Hazards: Submerged Oxygen Depletion (Poolrooms/Cavern) & Cold Exposure (Cavern/Airport Hangar)
          const hazard = this.world.getHazardAt(this.playerPos.x, this.playerPos.z);
          this.inSubmergedHazard = hazard.submerged;
          this.inColdHazard = hazard.cold;
          const isObserver = GAME_MODE_DEFINITIONS[this.gameMode].observerSafe;
          if (!isObserver && hazard.submerged) {
            this.oxygenPct = Math.max(0, this.oxygenPct - dt * 6.5);
            this.oxygenGaspCooldown -= dt;
            if (this.oxygenPct < 38 && this.oxygenGaspCooldown <= 0) {
              this.oxygenGaspCooldown = 3.2;
              this.audio.playOxygenGasp();
            }
          } else {
            this.oxygenPct = Math.min(100, this.oxygenPct + dt * 14);
          }

          const targetTemp = hazard.cold ? 3.2 : 20.5;
          this.temperatureC += (targetTemp - this.temperatureC) * Math.min(1, dt * 0.25);
          if (!isObserver && this.temperatureC < 9.5) {
            this.stamina = Math.max(0, this.stamina - dt * 1.4);
          }

          // Non-Euclidean Geometry 2.0 (Gravity Inversion Zones + Rotating Architectural Sections)
          const inGravZone = this.world.isInGravityInversionZone(this.playerPos.x, this.playerPos.z);
          this.anomalies.nonEuclidean.update(
            dt,
            this.elapsed,
            inGravZone,
            this.world.rotatingParts,
            this.anomalies.dread01,
          );

          // Multi-Layer Predator AI Intelligence & Autonomous World Director Tick
          const ep = this.anomalies.getEntityWorldPos();
          const pcx = Math.round(this.playerPos.x / CELL_SIZE);
          const pcz = Math.round(this.playerPos.z / CELL_SIZE);
          const ecx = Math.round(ep.x / CELL_SIZE);
          const ecz = Math.round(ep.z / CELL_SIZE);
          const toEntityX = ep.x - this.playerPos.x;
          const toEntityZ = ep.z - this.playerPos.z;
          const toLen = Math.hypot(toEntityX, toEntityZ) || 1;
          const lookDot = (_forward.x * toEntityX + _forward.z * toEntityZ) / toLen;

          const dirCmd = this.anomalies.intelligence.update({
            dt,
            elapsed: this.elapsed,
            playerX: this.playerPos.x,
            playerZ: this.playerPos.z,
            playerCellX: pcx,
            playerCellZ: pcz,
            playerSpeed: this.lastMoveSpeed,
            playerSprinting: this.lastSprinting,
            playerFlashlightOn: effectiveFlashlightOn,
            playerBatteryPct: this.battery,
            playerStaminaPct: this.stamina,
            playerLookAtEntityDot: lookDot,
            entityX: ep.x,
            entityZ: ep.z,
            entityCellX: ecx,
            entityCellZ: ecz,
            entityHasLos: this.anomalies.lastEnemyHasLos,
            biome: activeBiome,
            pw: this.anomalies.brain.pw,
            observerMode: isObserver,
            getOpenNeighbors: (cx, cz) => this.world.getOpenNeighbors(cx, cz),
            cellSize: CELL_SIZE,
          });

          if (dirCmd.kind !== 'none' && !isObserver) {
            if (dirCmd.kind === 'gravity_inversion') {
              this.anomalies.nonEuclidean.triggerManualGravityInversion(
                9,
                this.elapsed,
                pcx,
                pcz,
                activeBiome,
              );
              this.audio.playLayoutShiftGroan(this.playerPos);
            } else if (dirCmd.kind === 'audio_decoy') {
              const decoyPos = new THREE.Vector3(
                this.playerPos.x + (Math.random() - 0.5) * 14,
                this.playerPos.y,
                this.playerPos.z + (Math.random() - 0.5) * 14,
              );
              this.audio.playSpatialStinger(decoyPos, 'bang');
            } else if (dirCmd.kind === 'corridor_flicker') {
              this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.36);
              this.audio.playSpatialStinger(this.playerPos, 'flicker');
            } else if (dirCmd.kind === 'subtle_mutation') {
              this.anomalies.nonEuclidean.recordMutation(
                this.elapsed,
                pcx,
                pcz,
                activeBiome,
                'corridor_elongate',
                dirCmd.reason,
              );
            } else if (dirCmd.kind === 'blackout_pressure') {
              this.anomalies.blackoutActive = true;
              this.audio.playSpatialStinger(this.playerPos, 'flicker');
            }
          }

          // Psychological Composure Drain vs. Calm Recovery (Predator's goal: make you yield!)
          const hazardScale = GAME_MODE_DEFINITIONS[this.gameMode].hazardScale;
          const threatDrain =
            ((this.anomalies.blackoutActive ? 2.4 : 0) +
              (this.anomalies.active ? 2.6 : 0) +
              (this.oxygenPct < 20 ? 3.5 : 0) +
              (this.anomalies.dread01 > 0.65 ? (this.anomalies.dread01 - 0.65) * 4.5 : 0)) *
            hazardScale;
          if (threatDrain > 0.1 && !this.anomalies.visualizerOpen && !isObserver) {
            this.composure = Math.max(0, this.composure - threatDrain * dt);
          } else {
            this.composure = Math.min(100, this.composure + dt * 1.9);
          }

          if (
            this.composure <= 0.2 &&
            GAME_MODE_DEFINITIONS[this.gameMode].lethalEntity &&
            !this.anomalies.visualizerOpen
          ) {
            this.audio.playAiResistanceGlitch(true);
            this.setGameState('yielded');
          }

          const isHostileZone = this.anomalies.adaptedHostileBiome === activeBiome;
          const activeErosion01 = this.anomalies.brain.getSigmoidErosion(activeBiome);
          const traumaScript = this.anomalies.brain.getTraumaScript(activeBiome);
          const allLights = this.world.getAllLights();
          const { nearestFlickeringPos, nearestLightPos } = this.lighting.update(
            dt,
            this.elapsed,
            this.camera,
            _forward,
            activeBiome,
            allLights,
            effectiveFlashlightOn,
            this.anomalies.active,
            isHostileZone,
            this.anomalies.blackoutActive,
            activeErosion01,
            traumaScript.erosionTintHex,
            this.world.activeNeuralSpec,
          );

          this.audio.update(
            dt,
            this.elapsed,
            this.camera,
            _forward,
            activeBiome,
            nearestFlickeringPos ?? nearestLightPos,
            Boolean(nearestFlickeringPos),
            this.anomalies.dread01,
            this.anomalies.beingChased,
            this.anomalies.aiIntelligence01,
          );
        }

        const useDualConsoleView =
          this.anomalies.visualizerOpen &&
          this.aiPovRect !== null &&
          this.aiPovRect.width > 24 &&
          this.aiPovRect.height > 24;

        if (useDualConsoleView && this.aiPovRect) {
          // Zero-Stall GPU Scissor-Rect Dual-Camera Render for the Exclusive AI Console:
          // Renders the live 3D AI POV directly into the left monitor + live Subject Cam below it!
          const canvasRect = this.renderer.domElement.getBoundingClientRect();
          const cw = Math.max(1, canvasRect.width);
          const ch = Math.max(1, canvasRect.height);

          this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
          this.renderer.toneMappingExposure = 1.06;

          const prevClearColor = this.renderer.getClearColor(_prevClearColor);
          const prevClearAlpha = this.renderer.getClearAlpha();
          this.renderer.setScissorTest(false);
          this.renderer.setViewport(0, 0, cw, ch);
          this.renderer.setClearColor(this.consoleClearColor, 1);
          this.renderer.clear(true, true, true);
          this.renderer.setScissorTest(true);

          // 1. Live 3D AI POV Monitor (Entity Eyes / Ambush Corner Cam / Predatory Overwatch)
          const povPose = this.anomalies.getStalkerPovPose(
            this.playerPos,
            this.footY,
            _forward,
            this.world,
            this.aiPovMode,
          );
          const pr = this.aiPovRect;
          const povX = Math.max(0, pr.x - canvasRect.left);
          const povY = Math.max(0, ch - (pr.y - canvasRect.top + pr.height));
          const povW = Math.max(1, Math.min(cw - povX, pr.width));
          const povH = Math.max(1, Math.min(ch - povY, pr.height));

          this.aiPovCamera.aspect = povW / povH;
          this.aiPovCamera.fov = this.aiPovMode === 'entity_eyes' ? 68 : 62;
          this.aiPovCamera.position.copy(povPose.eyePos);
          this.aiPovCamera.lookAt(povPose.lookAt);
          this.aiPovCamera.updateProjectionMatrix();

          this.renderer.setViewport(povX, povY, povW, povH);
          this.renderer.setScissor(povX, povY, povW, povH);
          if (this.aiPovMode === 'entity_eyes') {
            this.anomalies.setStalkerMeshVisibleForPov(true);
          }
          this.renderer.render(this.scene, this.aiPovCamera);
          if (this.aiPovMode === 'entity_eyes') {
            this.anomalies.setStalkerMeshVisibleForPov(false);
          }

          // 2. Live 3D Subject Cam (First-Person Player Feed)
          if (
            this.subjectCamRect &&
            this.subjectCamRect.width > 24 &&
            this.subjectCamRect.height > 24
          ) {
            const sr = this.subjectCamRect;
            const subX = Math.max(0, sr.x - canvasRect.left);
            const subY = Math.max(0, ch - (sr.y - canvasRect.top + sr.height));
            const subW = Math.max(1, Math.min(cw - subX, sr.width));
            const subH = Math.max(1, Math.min(ch - subY, sr.height));

            const prevAspect = this.camera.aspect;
            this.camera.aspect = subW / subH;
            this.camera.updateProjectionMatrix();
            this.renderer.setViewport(subX, subY, subW, subH);
            this.renderer.setScissor(subX, subY, subW, subH);
            this.renderer.render(this.scene, this.camera);
            this.camera.aspect = prevAspect;
            this.camera.updateProjectionMatrix();
          }

          this.renderer.setScissorTest(false);
          this.renderer.setViewport(0, 0, cw, ch);
          this.renderer.setClearColor(prevClearColor, prevClearAlpha);
        } else if (this.vhsPass && this.composer) {
          // Single-pass ACES Filmic + Alien: Isolation grading + God-Mode Reality Fracture & Crimson Lockdown
          this.renderer.toneMapping = THREE.NoToneMapping;
          this.vhsPass.uniforms.uTime.value = this.elapsed;
          this.vhsPass.uniforms.uGlitch.value = this.anomalies.glitchPulse;
          this.vhsPass.uniforms.uFracture.value = this.anomalies.fracturePulse;
          this.vhsPass.uniforms.uCrimson.value = this.anomalies.crimsonIntensity;
          this.composer.render();
        } else {
          this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
          this.renderer.render(this.scene, this.camera);
        }

        this.hudEmitAccum += dt;
        if (this.hudEmitAccum >= 0.2) {
          this.hudEmitAccum = 0;
          this.emitHud();
        }
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('mousedown', this.handleMouseDown);
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.anomalies.dispose();
    this.lighting.dispose();
    this.world.dispose();
    this.mats.dispose();
    this.audio.dispose();
    this.composer?.dispose();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
