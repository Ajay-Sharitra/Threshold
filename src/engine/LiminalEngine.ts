import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  AiMindTelemetry,
  AiOverrideCommand,
  AiPovCameraMode,
  BiomePreference,
  BiomeType,
  CustomNightmareConfig,
  DisplayMode,
  EncounterRecord,
  EngineSettings,
  ExpeditionProgress,
  ExpeditionSectorOption,
  GameModeId,
  GameScreenState,
  GraphicsQuality,
  HudSnapshot,
  InteractableItem,
  InventoryItemId,
  InventorySlotItem,
  InventoryState,
  LoadingStageSnapshot,
  LoreDocument,
  MemoryVaultSnapshot,
  MenuBackdropId,
  MissionGraph,
  MissionNode,
  PortableMapRoom,
  RecorderTapeEntry,
  ResolutionPreset,
  SubjectEnvironmentRecon,
  SubjectIntakeProfile,
  VhsPreset,
  ViewportRect,
} from './types';
import { DynamicNavObstacle } from './navigationMesh';
import { CAMPAIGN_CHAPTERS, CHAPTER_OBJECTIVE_PRESENTATION, CHAPTER_OBJECTIVE_STEPS } from './gameCampaign';
import type { CampaignObjectiveInput } from './gameCampaign';
import {
  DEFAULT_CUSTOM_NIGHTMARE,
  DESCENT_BIOME_SEQUENCE,
  GAME_MODE_DEFINITIONS,
  getDynamicObjectiveForBiome,
  LORE_DOCUMENTS,
} from './gameModes';
import {
  DEFAULT_AUDIO_BUSES,
  DEFAULT_KEYBINDS,
  getDailyNightmareSeed,
  GRAPHICS_PRESET_PROFILES,
} from './saveManager';
import { EnvironmentSimulation } from './environmentSimulation';
import {
  createInitialExpeditionProgress,
  generateExpeditionBranchOptions,
  generateValidatedProceduralMission,
  refreshMissionActiveStates,
} from './missionGenerator';
import { getFloorSurfaceForBiome, RigidBodyState } from './physicsWorld';
import { JoltDebrisSimulation } from './joltDebris';
import { SectorBlueprint } from './sectorBlueprint';
import { PlayerPushArmsRig, ShoppingCartController } from './shoppingCartSystem';
import { createMaterialLibrary, MaterialLibrary } from './textures';
import { CELL_SIZE, InfiniteLiminalWorld } from './worldGenerator';
import { AtmosphericLightingRig } from './lighting';
import { VhsCamcorderShader } from './vhsShader';
import { LiminalSpatialAudio } from './spatialAudio';
import { AnomalyDirector } from './anomalySystem';
import type { PredatorTickOutput } from './predatorIntelligence';
import { consumeCadence } from './runtimeBudget';
import { getFootstepAcousticProfile, getStealthNoiseTargetPct } from './stealthAcoustics';
import {
  requestAutonomousDirectorDecision,
  requestGeminiSynthesizedLevel,
} from './aiDirectorClient';

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');
const _prevClearColor = new THREE.Color();
const _cartStandPos = new THREE.Vector3();
const _holdPos = new THREE.Vector3();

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
  // The 1996 profile is now clean PSX presentation. VHS damage is reserved for
  // the explicitly degraded preset and anomaly-driven glitch/fracture events.
  switch (preset) {
    case 'degraded':
      return 0.78;
    case 'cinematic':
      return 0.04;
    default:
      return 0.08;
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
      return Math.min(nativeDpr, 0.85);
    case 'medium':
      return Math.min(nativeDpr, 1.0);
    case 'high':
      return Math.min(nativeDpr, 1.15);
    case 'cinematic':
    case 'ultra':
      return Math.min(nativeDpr, 1.35);
    case 'custom':
      return Math.min(nativeDpr, 1.05);
    default:
      return Math.min(nativeDpr, 1.0);
  }
}

function qualityToLightingTier(quality: GraphicsQuality): 'low' | 'medium' | 'high' | 'ultra' {
  if (quality === 'low' || quality === 'medium' || quality === 'high' || quality === 'ultra') {
    return quality;
  }
  return quality === 'cinematic' ? 'ultra' : 'high';
}

const MENU_BACKDROP_BIOME_MAP: Record<MenuBackdropId, BiomeType> = {
  security_room: 'bunker',
  empty_mall: 'mall',
  research_corridor: 'research',
  hotel_reception: 'hotel',
  institutional_hallway: 'hospital',
};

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
  private onLoadingChange?: (snapshot: LoadingStageSnapshot | null) => void;
  private inputPaused = false;
  private gameState: GameScreenState = 'title';
  private menuBackdrop: MenuBackdropId = 'security_room';
  private menuSilhouetteGroup: THREE.Group | null = null;
  private menuSilhouetteTimer = 6.5;
  private menuSilhouetteActiveUntil = 0;
  private hudFeedbackPulse: HudSnapshot['hudFeedbackPulse'] = null;
  private currentExposure = 1.06;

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
  private gameMode: GameModeId = 'expedition';
  private descentFloor = 1;
  private customConfig: CustomNightmareConfig = { ...DEFAULT_CUSTOM_NIGHTMARE };
  private readonly collectedLoreIds = new Set<string>();
  private activeLoreDoc: LoreDocument | null = null;

  // THRESHOLD APOCALYPSE PART 1: Procedural Mission Engine, Interconnected Env Simulation, Stealth & Tactical Inventory
  private readonly envSim = new EnvironmentSimulation();
  private activeMission: MissionGraph | null = null;
  private activeBlueprint: SectorBlueprint | null = null;
  private expedition: ExpeditionProgress = createInitialExpeditionProgress();
  private inventory: InventoryState = {
    noiseDecoys: 1,
    chemFlares: 2,
    medKits: 1,
    flashLures: 0,
    bypassCharges: 0,
    equippedTool: 'flashlight',
    keyItems: [],
    decodedCodes: [],
    items: [],
  };
  private isCrouching = false;
  private crouchHeightOffset = 0;
  private isHiding = false;
  private readonly hideReturnPos = new THREE.Vector3();
  private noiseLevelPct = 0;
  private visibilityPct = 28;
  private activePuzzleNode: MissionNode | null = null;
  private activeMoralNode: MissionNode | null = null;
  private securityAlertCooldown = 0;
  private readonly deployedFlares: Array<{
    mesh: THREE.Mesh;
    light: THREE.PointLight;
    lifeSec: number;
  }> = [];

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
  private readonly consoleViewScene: THREE.Scene;
  private readonly consoleViewCamera: THREE.OrthographicCamera;
  private readonly consoleViewMaterial: THREE.ShaderMaterial;
  private readonly consoleViewQuad: THREE.Mesh;
  private readonly consoleViewTarget: THREE.WebGLRenderTarget;
  private aiPovMode: AiPovCameraMode = 'entity_eyes';
  private aiPovRect: ViewportRect | null = null;
  private subjectCamRect: ViewportRect | null = null;
  private readonly consoleClearColor = new THREE.Color(0x07090d);

  private readonly composer: EffectComposer | null;
  private readonly vhsPass: ShaderPass | null;

  private readonly mats: MaterialLibrary;
  private readonly world: InfiniteLiminalWorld;
  private readonly joltDebris: JoltDebrisSimulation;
  private readonly lighting: AtmosphericLightingRig;
  private readonly audio: LiminalSpatialAudio;
  private readonly anomalies: AnomalyDirector;
  // THRESHOLD APOCALYPSE PART 1 OF 3 — World Reborn Physics, Cart Arms, Held Prop & PMREM Studio Env
  private readonly pushArms = new PlayerPushArmsRig();
  private activeCart: ShoppingCartController | null = null;
  private heldPropBody: RigidBodyState | null = null;
  private cartSteerInput = 0;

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
  private frameTimeEmaMs = 16.67;
  private slowFrameStreak = 0;
  private fastFrameStreak = 0;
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

  // THRESHOLD APOCALYPSE PART 2 OF 3 — Field Tools (Fog-of-War Portable Map, Microcassette Recorder, Encounter Log)
  private readonly exploredRooms = new Map<string, PortableMapRoom>();
  private readonly recorderEntries: RecorderTapeEntry[] = [];
  private readonly encounterRecords: EncounterRecord[] = [];
  private nextEncounterId = 1;
  private lastCartDisturbanceAt = -10;
  private lastEncounterLoggedAt = -20;
  private modifierPulseTimer = 18;
  private lastTrackedMissionId = '';
  private fogMapRefreshAccumSec = 0;
  private lastFogMapCellKey = '';

  // Cache AI world snapshots and expensive entity/player LOS checks at 10 Hz.
  // The Predator's own perception cadence is 10 Hz, so faster sampling was redundant.
  private aiWorldSnapshotAccumSec = 0;
  private aiEnvironmentSnapshot: ReturnType<EnvironmentSimulation['getSnapshot']> | null = null;
  private cachedEntityHasLos = false;

  // Predator decisions run at 10 Hz; locomotion and animation stay frame-rate smooth.
  private predatorAiTickAccumSec = 0;
  private cachedPredatorTick: PredatorTickOutput | null = null;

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
  private readonly dynamicObstacleScratch: DynamicNavObstacle[] = [];
  private readonly barricadedDoorScratch = new Set<string>();
  private readonly physicsEventPosition = new THREE.Vector3();
  private readonly manipulationPosition = new THREE.Vector3();
  private readonly directorCuePosition = new THREE.Vector3();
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
    // Full-resolution cinematic rendering; the final shader applies an ACES-fitted filmic curve.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 1.0;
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
    // Deliberately omit the synthetic studio environment: it creates modern PBR
    // reflections that fight the intended low-poly, matte PSX visual language.

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, width / Math.max(1, height), 0.12, 95);
    this.camera.position.copy(this.playerPos);
    this.camera.add(this.pushArms.root);
    this.scene.add(this.camera);
    this.aiPovCamera = new THREE.PerspectiveCamera(66, 16 / 9, 0.12, 85);

    // Secondary surveillance cameras use their own low-resolution target and
    // the same palette/dither shader as the main game. This prevents the AI
    // console from switching back to a modern full-resolution renderer.
    this.consoleViewTarget = new THREE.WebGLRenderTarget(426, 240, {
      type: THREE.UnsignedByteType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.consoleViewScene = new THREE.Scene();
    this.consoleViewCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    this.consoleViewCamera.position.z = 1;
    this.consoleViewMaterial = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(VhsCamcorderShader.uniforms),
      vertexShader: VhsCamcorderShader.vertexShader,
      fragmentShader: VhsCamcorderShader.fragmentShader,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.consoleViewQuad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      this.consoleViewMaterial,
    );
    this.consoleViewQuad.frustumCulled = false;
    this.consoleViewScene.add(this.consoleViewQuad);

    this.mats = createMaterialLibrary(this.renderer, this.isSoftwareGl);
    this.world = new InfiniteLiminalWorld(this.mats, this.isSoftwareGl);
    this.world.biomePreference = initialSettings.biomePreference;
    this.scene.add(this.world.root);
    this.world.updateAround(this.playerPos, true);
    this.joltDebris = new JoltDebrisSimulation(this.world.root);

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

    {
      // Every renderer, including software WebGL, uses the same 240-line PSX frame.
      // Software renderers use an 8-bit target for broader compatibility and lower memory use.
      const rt = new THREE.WebGLRenderTarget(width, height, {
        type: this.isSoftwareGl ? THREE.UnsignedByteType : THREE.HalfFloatType,
        samples: 0,
      });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      const ssaoPass = new SSAOPass(this.scene, this.camera, width, height);
      ssaoPass.kernelRadius = this.isSoftwareGl ? 5 : 10;
      ssaoPass.minDistance = 0.004;
      ssaoPass.maxDistance = 0.16;
      this.composer.addPass(ssaoPass);

      const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.24, 0.34, 0.9);
      this.composer.addPass(bloomPass);

      this.vhsPass = new ShaderPass(VhsCamcorderShader);
      this.vhsPass.uniforms.uIntensity.value = presetToIntensity(initialSettings.vhsPreset);
      this.vhsPass.uniforms.uResolution.value.set(width, height);
      this.vhsPass.uniforms.uPixelResolution.value.set(width, height);
      this.vhsPass.uniforms.uColorLevels.value = 256;
      this.vhsPass.uniforms.uDitherStrength.value = 0.025;
      if (initialSettings.vhsPreset === 'degraded' && initialSettings.optics) {
        // VHS damage is an explicit degraded mode, not the default PSX presentation.
        this.vhsPass.uniforms.uGrainScale.value = initialSettings.optics.filmGrain;
        this.vhsPass.uniforms.uChromaticScale.value = initialSettings.optics.chromaticAberration;
        this.vhsPass.uniforms.uVignetteScale.value = initialSettings.optics.vignette;
        this.vhsPass.uniforms.uBloomScale.value = initialSettings.optics.bloom;
        this.vhsPass.uniforms.uDistortionScale.value = initialSettings.optics.lensDistortion;
      } else {
        this.vhsPass.uniforms.uGrainScale.value = 0.035;
        this.vhsPass.uniforms.uChromaticScale.value = 0.0;
        this.vhsPass.uniforms.uVignetteScale.value = 0.12;
        this.vhsPass.uniforms.uBloomScale.value = 0.12;
        this.vhsPass.uniforms.uDistortionScale.value = 0.0;
      }
      this.composer.addPass(this.vhsPass);

      this.renderer.compile(this.scene, this.camera);
    }

    this.applyDisplayAndGraphicsSettings(this.settings, undefined, false);
    this.bindEvents();
    this.emitHud();
    this.startLoop();
  }

  private computePSXComposerPixelRatio(): number {
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);
    // Render the full scene at the active display resolution; only the optional
    // surveillance feed remains deliberately low-resolution.
    const drsRatio = this.maxRenderScale > 0.001
      ? THREE.MathUtils.clamp(this.currentRenderScale / this.maxRenderScale, 0.55, 1.0)
      : 1.0;
    return THREE.MathUtils.clamp(drsRatio, 0.55, 1.0);
  }

  /**
   * Render a secondary 3D camera to a 240-line target, then upscale it through
   * the same PSX palette and ordered-dither pass used by the primary camera.
   * The scissor rectangle confines the final quad to its monitor viewport.
   */
  private renderPSXConsoleFeed(
    camera: THREE.PerspectiveCamera,
    x: number,
    y: number,
    width: number,
    height: number,
  ): void {
    const targetHeight = 240;
    const targetWidth = Math.max(
      160,
      Math.round(targetHeight * (Math.max(1, width) / Math.max(1, height))),
    );
    if (
      this.consoleViewTarget.width !== targetWidth ||
      this.consoleViewTarget.height !== targetHeight
    ) {
      this.consoleViewTarget.setSize(targetWidth, targetHeight);
    }

    const previousTarget = this.renderer.getRenderTarget();
    const pixelRatio = Math.max(0.1, this.renderer.getPixelRatio());

    this.renderer.setRenderTarget(this.consoleViewTarget);
    this.renderer.setViewport(
      0,
      0,
      targetWidth / pixelRatio,
      targetHeight / pixelRatio,
    );
    this.renderer.setScissorTest(false);
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, camera);

    this.renderer.setRenderTarget(previousTarget);
    this.renderer.setViewport(x, y, width, height);
    this.renderer.setScissor(x, y, width, height);
    this.renderer.setScissorTest(true);

    const uniforms = this.consoleViewMaterial.uniforms;
    uniforms.tDiffuse.value = this.consoleViewTarget.texture;
    uniforms.uTime.value = this.elapsed;
    uniforms.uIntensity.value = 0;
    uniforms.uGlitch.value = 0;
    uniforms.uFracture.value = 0;
    uniforms.uCrimson.value = 0;
    uniforms.uExposure.value = 1.0;
    (uniforms.uResolution.value as THREE.Vector2).set(targetWidth, targetHeight);
    (uniforms.uPixelResolution.value as THREE.Vector2).set(targetWidth, targetHeight);
    uniforms.uColorLevels.value = 32;
    uniforms.uDitherStrength.value = 0.72;
    uniforms.uGrainScale.value = 0;
    uniforms.uChromaticScale.value = 0;
    uniforms.uVignetteScale.value = 0.18;
    uniforms.uBloomScale.value = 0;
    uniforms.uDistortionScale.value = 0;

    this.renderer.render(this.consoleViewScene, this.consoleViewCamera);
    this.renderer.setScissorTest(false);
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
      this.composer.setPixelRatio(this.computePSXComposerPixelRatio());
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
      if (next.vhsPreset === 'degraded' && next.optics) {
        this.vhsPass.uniforms.uGrainScale.value = next.optics.filmGrain;
        this.vhsPass.uniforms.uChromaticScale.value = next.optics.chromaticAberration;
        this.vhsPass.uniforms.uVignetteScale.value = next.optics.vignette;
        this.vhsPass.uniforms.uBloomScale.value = next.optics.bloom;
        this.vhsPass.uniforms.uDistortionScale.value = next.optics.lensDistortion;
      } else {
        this.vhsPass.uniforms.uGrainScale.value = 0.02;
        this.vhsPass.uniforms.uChromaticScale.value = 0.0;
        this.vhsPass.uniforms.uVignetteScale.value = 0.22;
        this.vhsPass.uniforms.uBloomScale.value = 0.03;
        this.vhsPass.uniforms.uDistortionScale.value = 0.0;
      }
    }

    if (next.monsterMode !== this.anomalies.monsterMode) {
      this.anomalies.setMonsterMode(next.monsterMode);
    }

    this.lighting.setQualityTier(qualityToLightingTier(next.graphicsQuality));
    this.anomalies.godMode = next.godMode;
    this.anomalies.intelligence.difficulty = next.aiDifficulty ?? 'adaptive';
    this.anomalies.identity.setTelemetryAllowed(next.allowTelemetry ?? true);
    this.anomalies.intelligence.setPersistentMemoryEnabled(next.allowPersistentMemory ?? true);

    if (next.menuBackdrop && next.menuBackdrop !== 'auto' && next.menuBackdrop !== this.menuBackdrop) {
      this.setMenuBackdrop(next.menuBackdrop);
    }

    // Emit subtle flashlight click to Predator perception when toggled during play
    if (next.flashlightOn !== prev.flashlightOn && this.gameState === 'playing') {
      this.triggerHudPulse('flashlight', next.flashlightOn ? 'TORCH ON' : 'TORCH OFF', 0.45);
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
        {
          occludingWalls: this.world.countWallsBetween(this.playerPos.x, this.playerPos.z, ep.x, ep.z),
          floor: this.footY > 2.0 ? 2 : 1,
          entityFloor: this.anomalies.getEntityFloor() + 1,
        },
      );
    }

    const buses = next.audioBuses ?? { ...DEFAULT_AUDIO_BUSES, master: next.audioVolume };
    this.audio.setEnabled(next.audioEnabled);
    this.audio.setBusVolumes(buses);
    this.anomalies.voice.setEnabled(next.audioEnabled);
    this.anomalies.voice.setVolume(buses.voice * buses.master);
  }

  public setLoadingCallback(cb: (snapshot: LoadingStageSnapshot | null) => void): void {
    this.onLoadingChange = cb;
  }

  public playUiCue(kind: 'hover' | 'click' | 'confirm' | 'alert' | 'error'): void {
    this.audio.playUiCue(kind);
  }

  private triggerHudPulse(
    kind: NonNullable<HudSnapshot['hudFeedbackPulse']>['kind'],
    label: string,
    intensity01 = 0.7,
  ): void {
    this.hudFeedbackPulse = {
      kind,
      label,
      intensity01,
      atSec: this.elapsed,
    };
  }

  /** Switches the live animated 3D Main Menu scene between 5 atmospheric institutional environments */
  public setMenuBackdrop(backdrop: MenuBackdropId): void {
    this.menuBackdrop = backdrop;
    const biome = MENU_BACKDROP_BIOME_MAP[backdrop] ?? 'bunker';
    if (this.gameState === 'title' || this.gameState === 'intake') {
      this.world.campaignMode = false;
      this.world.setBiomePreference(biome, this.playerPos);
      this.ensureMenuSilhouette();
      this.emitHud();
    }
  }

  private ensureMenuSilhouette(): void {
    if (this.menuSilhouetteGroup) return;
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: 0x050608,
      roughness: 0.96,
      metalness: 0.05,
    });
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 1.35, 10), mat);
    torso.position.y = 1.48;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 10), mat);
    head.position.y = 2.28;
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.85, 8), mat);
    legL.position.set(-0.1, 0.42, 0);
    const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.85, 8), mat);
    legR.position.set(0.1, 0.42, 0);
    group.add(torso, head, legL, legR);
    group.visible = false;
    this.scene.add(group);
    this.menuSilhouetteGroup = group;
  }

  private buildStructuredInventoryItems(): InventorySlotItem[] {
    const items: InventorySlotItem[] = [
      {
        id: 'med_oxygen_kit',
        name: 'Field Stabilizer Kit',
        category: 'consumable',
        quantity: this.inventory.medKits,
        conditionPct: 100,
        description: 'Portable trauma pack and pressurized O2 canister. Stabilizes Composure, Oxygen, and Stamina.',
        usable: this.inventory.medKits > 0,
        droppable: false,
      },
      {
        id: 'noise_decoy',
        name: 'Acoustic Decoy Relay',
        category: 'tactical',
        quantity: this.inventory.noiseDecoys,
        conditionPct: 100,
        description: 'Short-range resonant chime beacon. Draws Predator acoustic investigation away from your corridor.',
        usable: this.inventory.noiseDecoys > 0,
        droppable: this.inventory.noiseDecoys > 0,
        combinableWith: ['chem_flare'],
        equipped: this.inventory.equippedTool === 'noise_decoy',
      },
      {
        id: 'chem_flare',
        name: 'Chemical Flare Tube',
        category: 'tactical',
        quantity: this.inventory.chemFlares,
        conditionPct: 100,
        description: 'Cold-burn phosphor flare (38s). Illuminates blacked-out sectors and marks cleared hallways.',
        usable: this.inventory.chemFlares > 0,
        droppable: this.inventory.chemFlares > 0,
        combinableWith: ['noise_decoy'],
        equipped: this.inventory.equippedTool === 'chem_flare',
      },
    ];

    if ((this.inventory.flashLures ?? 0) > 0) {
      items.push({
        id: 'flash_lure',
        name: 'Improvised Flash-Lure',
        category: 'crafted',
        quantity: this.inventory.flashLures ?? 0,
        conditionPct: 100,
        description: 'Combined Chemical Flare + Acoustic Decoy. Emits intense corridor illumination and a long-range decoy signature.',
        usable: true,
        droppable: true,
        equipped: this.inventory.equippedTool === 'flash_lure',
      });
    }

    if ((this.inventory.bypassCharges ?? 0) > 0) {
      items.push({
        id: 'bypass_charge',
        name: 'Circuit Bypass Cell',
        category: 'crafted',
        quantity: this.inventory.bypassCharges ?? 0,
        conditionPct: 100,
        description: 'Improvised jumper charge. Recharges Flashlight Battery (+40%) and clears local lockouts.',
        usable: true,
        droppable: true,
        equipped: this.inventory.equippedTool === 'bypass_charge',
      });
    }

    const keyLabels: Record<string, { name: string; desc: string; combo?: InventoryItemId[] }> = {
      security_keycard: {
        name: 'Level-3 Security Keycard',
        desc: 'Magnetic stripe credential granting access to sealed containment bulkheads and security terminals.',
      },
      fuel_cell: {
        name: 'Auxiliary Fuel Cell',
        desc: 'Pressurized generator cell used to restart offline auxiliary power substations.',
      },
      repair_toolkit: {
        name: 'Maintenance Toolkit',
        desc: 'Insulated driver set and torque wrench for damaged valves and breaker cabinets.',
        combo: ['wiring_kit'],
      },
      wiring_kit: {
        name: 'Insulated Wiring Kit',
        desc: 'Shielded copper jumpers and diagnostic clips for restoring severed control junctions.',
        combo: ['repair_toolkit'],
      },
      data_cartridge: {
        name: 'Encrypted Data Cartridge',
        desc: 'High-density facility storage cartridge containing recovered incident logs.',
      },
      fuse_module: {
        name: 'High-Load Fuse Module',
        desc: 'Ceramic 480V industrial fuse cartridge for main power panels.',
      },
      containment_key: {
        name: 'Containment Override Key',
        desc: 'Dual-notch physical override key required to arm emergency isolation doors.',
      },
    };

    for (const k of this.inventory.keyItems) {
      const meta = keyLabels[k] ?? {
        name: k.replace(/_/g, ' ').toUpperCase(),
        desc: 'Recovered sector component required for active mission objectives.',
      };
      items.push({
        id: k,
        name: meta.name,
        category: 'key',
        quantity: 1,
        conditionPct: 100,
        description: meta.desc,
        usable: false,
        droppable: false,
        combinableWith: meta.combo,
      });
    }

    return items.filter((it) => it.quantity > 0);
  }

  public useInventoryItem(itemId: InventoryItemId): { ok: boolean; message: string } {
    if (itemId === 'med_oxygen_kit') {
      if (this.inventory.medKits <= 0) return { ok: false, message: 'No Field Stabilizer Kits remaining.' };
      this.useMedKit();
      return { ok: true, message: 'Field Stabilizer Kit applied.' };
    }
    if (itemId === 'noise_decoy') {
      if (this.inventory.noiseDecoys <= 0) return { ok: false, message: 'No Acoustic Decoys remaining.' };
      this.tossNoiseDecoy();
      return { ok: true, message: 'Acoustic Decoy deployed.' };
    }
    if (itemId === 'chem_flare') {
      if (this.inventory.chemFlares <= 0) return { ok: false, message: 'No Chemical Flares remaining.' };
      this.dropChemFlare();
      return { ok: true, message: 'Chemical Flare ignited.' };
    }
    if (itemId === 'flash_lure') {
      if ((this.inventory.flashLures ?? 0) <= 0) return { ok: false, message: 'No Flash-Lures crafted.' };
      this.inventory.flashLures = (this.inventory.flashLures ?? 1) - 1;
      this.inventory.noiseDecoys += 1;
      this.inventory.chemFlares += 1;
      this.tossNoiseDecoy();
      this.dropChemFlare();
      this.triggerHudPulse('objective', 'FLASH-LURE DEPLOYED', 0.8);
      this.showInspectMessage('IMPROVISED FLASH-LURE DEPLOYED · Corridor illuminated & Predator drawn away.', 4.0, false);
      this.emitHud();
      return { ok: true, message: 'Flash-Lure deployed.' };
    }
    if (itemId === 'bypass_charge') {
      if ((this.inventory.bypassCharges ?? 0) <= 0) return { ok: false, message: 'No Circuit Bypass Cells crafted.' };
      this.inventory.bypassCharges = (this.inventory.bypassCharges ?? 1) - 1;
      this.battery = Math.min(100, this.battery + 40);
      this.audio.playUiCue('confirm');
      this.triggerHudPulse('flashlight', 'BATTERY +40%', 0.7);
      this.showInspectMessage('CIRCUIT BYPASS CELL DISCHARGED · Flashlight battery +40%.', 3.4, false);
      this.emitHud();
      return { ok: true, message: 'Bypass Cell used (+40% battery).' };
    }
    return { ok: false, message: 'Key items are automatically applied at matching mission terminals.' };
  }

  public combineInventoryItems(
    itemA: InventoryItemId,
    itemB: InventoryItemId,
  ): { ok: boolean; message: string } {
    const pair = [itemA, itemB].sort().join('+');
    if (pair === 'chem_flare+noise_decoy') {
      if (this.inventory.chemFlares <= 0 || this.inventory.noiseDecoys <= 0) {
        this.audio.playUiCue('error');
        return { ok: false, message: 'Requires 1 Chemical Flare and 1 Acoustic Decoy.' };
      }
      this.inventory.chemFlares -= 1;
      this.inventory.noiseDecoys -= 1;
      this.inventory.flashLures = (this.inventory.flashLures ?? 0) + 1;
      this.audio.playUiCue('confirm');
      this.triggerHudPulse('discovery', 'CRAFTED FLASH-LURE', 0.75);
      this.emitHud();
      return { ok: true, message: 'Assembled Improvised Flash-Lure (Flare + Decoy).' };
    }
    if (pair === 'repair_toolkit+wiring_kit') {
      if (
        !this.inventory.keyItems.includes('repair_toolkit') ||
        !this.inventory.keyItems.includes('wiring_kit')
      ) {
        this.audio.playUiCue('error');
        return { ok: false, message: 'Requires Maintenance Toolkit and Insulated Wiring Kit.' };
      }
      this.inventory.bypassCharges = (this.inventory.bypassCharges ?? 0) + 1;
      this.audio.playUiCue('confirm');
      this.triggerHudPulse('discovery', 'CRAFTED BYPASS CELL', 0.75);
      this.emitHud();
      return { ok: true, message: 'Assembled Circuit Bypass Cell (+40% power boost).' };
    }
    this.audio.playUiCue('error');
    return { ok: false, message: 'Those components cannot be combined.' };
  }

  public dropInventoryItem(itemId: InventoryItemId): { ok: boolean; message: string } {
    if (itemId === 'noise_decoy' && this.inventory.noiseDecoys > 0) {
      this.inventory.noiseDecoys -= 1;
      this.audio.playPropFoley(this.playerPos, 'drop', false);
      this.emitHud();
      return { ok: true, message: 'Dropped 1 Acoustic Decoy.' };
    }
    if (itemId === 'chem_flare' && this.inventory.chemFlares > 0) {
      this.inventory.chemFlares -= 1;
      this.audio.playPropFoley(this.playerPos, 'drop', false);
      this.emitHud();
      return { ok: true, message: 'Dropped 1 Chemical Flare.' };
    }
    if (itemId === 'flash_lure' && (this.inventory.flashLures ?? 0) > 0) {
      this.inventory.flashLures = (this.inventory.flashLures ?? 1) - 1;
      this.audio.playPropFoley(this.playerPos, 'drop', false);
      this.emitHud();
      return { ok: true, message: 'Dropped 1 Flash-Lure.' };
    }
    if (itemId === 'bypass_charge' && (this.inventory.bypassCharges ?? 0) > 0) {
      this.inventory.bypassCharges = (this.inventory.bypassCharges ?? 1) - 1;
      this.audio.playPropFoley(this.playerPos, 'drop', false);
      this.emitHud();
      return { ok: true, message: 'Dropped 1 Circuit Bypass Cell.' };
    }
    return { ok: false, message: 'Mission-critical items cannot be discarded.' };
  }

  public equipInventoryTool(
    tool: NonNullable<InventoryState['equippedTool']>,
  ): void {
    this.inventory.equippedTool = tool;
    this.audio.playUiCue('click');
    this.emitHud();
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
    this.activeMission = null;
    this.activeBlueprint = null;
    this.activePuzzleNode = null;
    this.activeMoralNode = null;
    this.isHiding = false;
    this.isCrouching = false;
    this.clearDeployedFlares();
    this.envSim.configureForMission(null);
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

  /**
   * Launches a validated Part 1 Procedural Survival-Horror Mission inside Endless Expedition.
   * Generates architectural blueprint + DAG mission graph + interconnected EnvironmentSimulation!
   */
  public startProceduralExpedition(
    option?: ExpeditionSectorOption,
    customSeed?: number,
    forcedBiome?: BiomeType,
  ): MissionGraph {
    this.unlockAudio();
    this.clearDeployedFlares();
    this.gameMode = 'expedition';
    this.world.descentMode = false;
    this.activePuzzleNode = null;
    this.activeMoralNode = null;
    this.activeLoreDoc = null;
    this.isHiding = false;
    this.isCrouching = false;

    const nextSectorNum = option
      ? this.expedition.sectorNumber + 1
      : this.expedition.active
        ? this.expedition.sectorNumber + 1
        : 1;
    const seed =
      option?.seed ??
      customSeed ??
      ((Date.now() ^ (nextSectorNum * 7919) ^ Math.floor(Math.random() * 100000)) >>> 0);

    const { mission, blueprint } = generateValidatedProceduralMission({
      seed,
      biome: option?.biome ?? forcedBiome,
      style: option?.architecturalStyle,
      regionIndex: this.expedition.regionIndex,
      sectorNumber: nextSectorNum,
      recentTemplateIds: this.expedition.recentTemplateIds,
      recentBiomes: this.expedition.recentBiomes,
      consequences: this.expedition.activeConsequences,
    });

    this.activeMission = mission;
    this.activeBlueprint = blueprint;
    const discovered = this.expedition.discoveredBiomes.includes(mission.biome)
      ? this.expedition.discoveredBiomes
      : [...this.expedition.discoveredBiomes, mission.biome];

    this.expedition = {
      ...this.expedition,
      active: true,
      sectorNumber: nextSectorNum,
      regionIndex: Math.floor((nextSectorNum - 1) / 2),
      discoveredBiomes: discovered,
      recentTemplateIds: [...this.expedition.recentTemplateIds.slice(-4), mission.templateId],
      recentBiomes: [...this.expedition.recentBiomes.slice(-4), mission.biome],
      nextSectorOptions: [],
    };

    // Configure interconnected EnvironmentSimulation directly from MissionGraph initialSystems!
    this.envSim.configureForMission(mission);

    // Replenish tactical expedition kit while resetting mission-specific key items
    this.inventory = {
      noiseDecoys: Math.max(1, this.inventory.noiseDecoys),
      chemFlares: Math.max(2, this.inventory.chemFlares),
      medKits: Math.max(1, this.inventory.medKits),
      flashLures: this.inventory.flashLures ?? 0,
      bypassCharges: this.inventory.bypassCharges ?? 0,
      equippedTool: this.inventory.equippedTool ?? 'flashlight',
      keyItems: [],
      decodedCodes: [],
      items: [],
    };
    refreshMissionActiveStates(this.activeMission);

    this.onLoadingChange?.({
      active: true,
      title: mission.title,
      subtitle: `${mission.sectorCode} · ${this.world.getBiomeDisplayName(mission.biome)}`,
      seed: mission.seed,
      progressPct: 32,
      stages: [
        { id: 'arch', label: 'Procedural Sector Blueprint', status: 'done' },
        { id: 'mission', label: 'Mission Graph & Solvability Verification', status: 'done' },
        { id: 'props', label: 'Semantic Prop Placement & Physics Rig', status: 'active' },
        { id: 'nav', label: 'Multi-Floor NavMesh & Predator AI Init', status: 'pending' },
      ],
    });

    const { dest } = this.world.startProceduralMission(mission, blueprint, this.envSim.waterLevelM);

    this.onLoadingChange?.({
      active: true,
      title: mission.title,
      subtitle: `${mission.sectorCode} · ${this.world.getBiomeDisplayName(mission.biome)}`,
      seed: mission.seed,
      progressPct: 100,
      stages: [
        { id: 'arch', label: 'Procedural Sector Blueprint', status: 'done' },
        { id: 'mission', label: 'Mission Graph & Solvability Verification', status: 'done' },
        { id: 'props', label: 'Semantic Prop Placement & Physics Rig', status: 'done' },
        { id: 'nav', label: 'Multi-Floor NavMesh & Predator AI Init', status: 'done' },
      ],
    });
    window.setTimeout(() => this.onLoadingChange?.(null), 260);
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

    this.stamina = 100;
    this.staminaExhausted = false;
    this.composure = 100;
    this.oxygenPct = 100;
    this.temperatureC = 20.5;
    this.battery = Math.max(88, this.battery);
    if (nextSectorNum === 1) {
      this.runElapsedSec = 0;
    }

    this.anomalies.resetLevelDwell();
    this.anomalies.nonEuclidean.reset();
    this.anomalies.godMode = false;
    this.showInspectMessage(
      `${mission.sectorCode} · ${mission.title} — ${mission.narrativeContext}`,
      7.4,
      false,
    );
    this.pickNextAutoWaypoint();
    this.setGameState('playing');
    return mission;
  }

  public regenerateMissionDebug(seed?: number, biome?: BiomeType): MissionGraph {
    return this.startProceduralExpedition(undefined, seed, biome);
  }

  public dismissMissionModal(): void {
    this.activePuzzleNode = null;
    this.activeMoralNode = null;
    this.emitHud();
  }

  public submitPuzzleCode(nodeId: string, enteredCode: string): { ok: boolean; message: string } {
    if (!this.activeMission) return { ok: false, message: 'No active mission.' };
    const node = this.activeMission.nodes.find((n) => n.id === nodeId);
    if (!node) return { ok: false, message: 'Terminal node not found.' };
    const clean = enteredCode.trim();
    if (node.puzzleCode && clean !== node.puzzleCode) {
      this.audio.playKeypadBeep(this.playerPos, true);
      const ep = this.anomalies.getEntityWorldPos();
      this.anomalies.intelligence.emitAcousticEvent(
        'keypad_beep',
        this.playerPos.x,
        this.playerPos.y,
        this.playerPos.z,
        CELL_SIZE,
        0.58,
        22,
        this.elapsed,
        ep.x,
        ep.z,
      );
      return { ok: false, message: `ACCESS DENIED — Invalid cipher (${clean || 'empty'}).` };
    }

    if (clean && !this.inventory.decodedCodes.includes(clean)) {
      this.inventory.decodedCodes.push(clean);
    }
    this.completeMissionNode(node);
    this.activePuzzleNode = null;
    this.audio.playKeypadBeep(this.playerPos, false);
    this.showInspectMessage(`DECODED · ${node.title} complete.`, 5.0, false);
    this.emitHud();
    return { ok: true, message: 'ACCESS GRANTED' };
  }

  public selectMoralChoice(nodeId: string, choiceId: string): void {
    if (!this.activeMission) return;
    const node = this.activeMission.nodes.find((n) => n.id === nodeId);
    if (!node || !node.moralChoices) return;
    const choice = node.moralChoices.find((c) => c.id === choiceId);
    if (!choice) return;

    node.selectedMoralChoiceId = choice.id;
    this.expedition = {
      ...this.expedition,
      totalEvidenceRecovered:
        this.expedition.totalEvidenceRecovered + (choice.grantsEvidence ? 1 : 0),
      activeConsequences: [
        ...this.expedition.activeConsequences.slice(-5),
        choice.consequenceTag,
      ],
    };

    this.anomalies.dread01 = THREE.MathUtils.clamp(
      this.anomalies.dread01 + choice.dreadDelta / 100,
      0,
      1,
    );
    if (choice.altersExtraction === 'lockdown_rush') {
      this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.48);
      this.inventory.chemFlares += 1;
    } else if (choice.altersExtraction === 'accelerated') {
      this.composure = Math.min(100, this.composure + 20);
      this.envSim.toggleSecurityNetwork(this.playerPos, true);
    }

    this.completeMissionNode(node);
    this.activeMoralNode = null;
    this.audio.playSpatialStinger(this.playerPos, 'tape');
    this.showInspectMessage(`DECISION LOGGED · ${choice.summary}`, 6.4, true);
    this.emitHud();
  }

  public tossNoiseDecoy(): void {
    if (this.gameState !== 'playing' || this.inventory.noiseDecoys <= 0) {
      this.showInspectMessage('No Noise Decoys remaining — search supply cabinets.', 2.6, false);
      this.emitHud();
      return;
    }
    this.inventory.noiseDecoys -= 1;
    this.camera.getWorldDirection(_forward);
    const targetPos = new THREE.Vector3(
      this.playerPos.x + _forward.x * 10,
      this.footY + 0.3,
      this.playerPos.z + _forward.z * 10,
    );
    this.world.resolveCollision(targetPos, this.footY, 0.4);
    this.audio.playCrateScrape(targetPos);
    this.audio.playSpatialStinger(targetPos, 'bang');
    const ep = this.anomalies.getEntityWorldPos();
    this.anomalies.intelligence.emitAcousticEvent(
      'decoy_chime',
      targetPos.x,
      targetPos.y,
      targetPos.z,
      CELL_SIZE,
      0.96,
      36,
      this.elapsed,
      ep.x,
      ep.z,
      {
        occludingWalls: this.world.countWallsBetween(targetPos.x, targetPos.z, ep.x, ep.z),
        floor: this.footY > 2.0 ? 2 : 1,
        entityFloor: this.anomalies.getEntityFloor() + 1,
        suspiciousDecoy: true,
      },
    );
    this.showInspectMessage('NOISE DECOY DEPLOYED · Acoustic lure pulling Predator away.', 3.8, false);
    this.emitHud();
  }

  public dropChemFlare(): void {
    if (this.gameState !== 'playing' || this.inventory.chemFlares <= 0) {
      this.showInspectMessage('No Chemical Flares remaining — search supply cabinets.', 2.6, false);
      this.emitHud();
      return;
    }
    this.inventory.chemFlares -= 1;
    this.camera.getWorldDirection(_forward);
    const flarePos = new THREE.Vector3(
      this.playerPos.x + _forward.x * 1.4,
      this.footY + 0.08,
      this.playerPos.z + _forward.z * 1.4,
    );
    const geo = new THREE.CylinderGeometry(0.035, 0.035, 0.24, 8);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 5.5,
      roughness: 0.2,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.z = Math.PI * 0.5;
    mesh.position.copy(flarePos);
    const light = new THREE.PointLight(0x34d399, 14, 14, 1.5);
    light.position.set(flarePos.x, flarePos.y + 0.25, flarePos.z);
    this.scene.add(mesh);
    this.scene.add(light);
    this.deployedFlares.push({ mesh, light, lifeSec: 38 });
    this.audio.playKeypadBeep(flarePos, false);
    this.showInspectMessage('CHEMICAL FLARE IGNITED · Corridor illuminated & marked (38s).', 3.4, false);
    this.emitHud();
  }

  public useMedKit(): void {
    if (this.gameState !== 'playing' || this.inventory.medKits <= 0) {
      this.showInspectMessage('No Field Med Kits remaining.', 2.4, false);
      this.emitHud();
      return;
    }
    this.inventory.medKits -= 1;
    this.composure = Math.min(100, this.composure + 45);
    this.oxygenPct = Math.min(100, this.oxygenPct + 45);
    this.stamina = Math.min(100, this.stamina + 35);
    this.audio.playSpatialStinger(this.playerPos, 'tape');
    this.showInspectMessage('FIELD MED KIT APPLIED · Composure, Oxygen & Stamina stabilized.', 3.4, false);
    this.emitHud();
  }

  private clearDeployedFlares(): void {
    for (const f of this.deployedFlares) {
      this.scene.remove(f.mesh);
      this.scene.remove(f.light);
      f.mesh.geometry.dispose();
      (f.mesh.material as THREE.Material).dispose();
    }
    this.deployedFlares.length = 0;
  }

  private completeMissionNode(node: MissionNode): void {
    if (!this.activeMission || node.completed) return;
    node.completed = true;
    node.active = false;
    if (node.grantsItem) {
      if (node.grantsItem === 'chem_flare') {
        this.inventory.chemFlares += 1;
      } else if (node.grantsItem === 'noise_decoy') {
        this.inventory.noiseDecoys += 1;
      } else if (node.grantsItem === 'med_oxygen_kit') {
        this.inventory.medKits += 1;
      } else if (!this.inventory.keyItems.includes(node.grantsItem)) {
        this.inventory.keyItems.push(node.grantsItem);
      }
    }
    this.world.markMissionNodeCompleted(node.id);
    refreshMissionActiveStates(this.activeMission);
  }

  public startSandboxMode(biome: BiomePreference = 'backrooms'): void {
    this.unlockAudio();
    this.activeMission = null;
    this.activeBlueprint = null;
    this.world.clearProceduralMission();
    this.clearDeployedFlares();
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
    if (mode === 'expedition') {
      this.gameMode = 'expedition';
      this.startProceduralExpedition(undefined, custom?.seed, custom?.biome);
      return;
    }
    if (mode === 'investigation') {
      this.gameMode = 'investigation';
      this.anomalies.intelligence.difficulty = 'adaptive';
      this.startProceduralExpedition(undefined, custom?.seed, custom?.biome ?? 'research');
      return;
    }
    if (mode === 'nightmare_contracts') {
      this.gameMode = 'nightmare_contracts';
      this.anomalies.intelligence.difficulty = 'relentless';
      this.startProceduralExpedition(undefined, custom?.seed, custom?.biome ?? 'industrial');
      return;
    }
    if (mode === 'daily_nightmare') {
      const daily = getDailyNightmareSeed();
      this.gameMode = 'daily_nightmare';
      this.anomalies.intelligence.difficulty = 'nightmare';
      const biomes: BiomeType[] = ['hospital', 'research', 'bunker', 'hotel', 'industrial', 'mall'];
      const dailyBiome = biomes[daily.seed % biomes.length];
      this.startProceduralExpedition(undefined, daily.seed, dailyBiome);
      this.showInspectMessage(`DAILY NIGHTMARE · ${daily.dateLabel} · Seed #${daily.seed}`, 6.5, true);
      return;
    }
    if (mode === 'campaign') {
      this.startChapter(0, true);
      return;
    }
    if (mode === 'god_endless') {
      this.activeMission = null;
      this.activeBlueprint = null;
      this.world.clearProceduralMission();
      this.gameMode = 'god_endless';
      this.world.descentMode = false;
      this.startGodModeEndless();
      return;
    }
    if (mode === 'sandbox') {
      this.startSandboxMode(custom?.biome ?? 'hospital');
      return;
    }
    this.activeMission = null;
    this.activeBlueprint = null;
    this.world.clearProceduralMission();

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
    this.settings.biomePreference = mode === 'infinite_descent' ? 'seamless' : startBiome;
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

  /** Launches the dedicated Shopping Cart Physics & Articulated Animation Test Arena ([F8]). */
  public startCartTestArena(): void {
    this.unlockAudio();
    this.releaseCartAndHeldProp();
    this.activeMission = null;
    this.activeBlueprint = null;
    this.isHiding = false;
    this.isCrouching = false;
    this.gameMode = 'sandbox';
    const { dest } = this.world.loadCartTestArena();
    this.playerPos.set(dest.x, EYE_HEIGHT, dest.z);
    this.footY = 0;
    this.velocity.set(0, 0, 0);
    this.yaw = 0;
    this.targetYaw = 0;
    this.pitch = -0.1;
    this.targetPitch = -0.1;
    this.envSim.powerOnline = true;
    this.envSim.ventilationOnline = true;
    this.anomalies.setMonsterMode('off');
    this.setGameState('playing');
    this.setInputPaused(false);
    this.showInspectMessage(
      'SHOPPING CART PHYSICS & ANIMATION ARENA · [E] Grab Cart / Load Box / Pick Up · [WASD] Push & Steer · [G] Throw · [F9] Placement Debug',
      8.0,
      false,
    );
    this.emitHud();
  }

  public togglePlacementDebug(): void {
    const next = !this.world.placementDebugVisible;
    this.world.setPlacementDebugVisible(next);
    this.showInspectMessage(
      next
        ? '[F9] SEMANTIC PLACEMENT DEBUG ENABLED · Green=Corridors/Doors · Yellow=Centre Exclusion · Cyan=Prop AABBs · Purple=Anchors'
        : '[F9] Semantic Placement Debug Overlay hidden.',
      4.2,
      false,
    );
    this.emitHud();
  }

  private releaseCartAndHeldProp(): void {
    if (this.activeCart) {
      this.activeCart.detachPlayer();
      this.activeCart = null;
    }
    if (this.heldPropBody) {
      this.heldPropBody.heldByPlayer = false;
      this.world.physics.wakeBody(this.heldPropBody);
      this.heldPropBody = null;
    }
    this.audio.updateCartRollingAudio(false, 0, 1, 0, this.elapsed);
  }

  private handleObjectiveInput(code: string): boolean {
    const item = this.currentInteractable;
    if (this.gameState !== 'playing' || !item || item.kind !== 'objective_relay' || !item.objectiveId) {
      return false;
    }

    let input: 'left' | 'right' | 'forward' | null = null;
    switch (code) {
      case 'KeyA':
      case 'ArrowLeft':
        input = 'left';
        break;
      case 'KeyD':
      case 'ArrowRight':
        input = 'right';
        break;
      case 'KeyW':
      case 'ArrowUp':
        input = 'forward';
        break;
      default:
        return false;
    }

    const chapter = this.world.getCurrentChapter();
    const slot = chapter.objectives.find((objective) => objective.id === item.objectiveId);
    const mechanic = slot?.mechanic ?? 'circuit_breaker';
    const step = CHAPTER_OBJECTIVE_STEPS[mechanic][Math.max(0, item.objectiveStep ?? 0)];
    if (!step) return false;

    // Keep directional controls captured while a machine is focused. A wrong
    // direction is reported by performCampaignObjectiveAction instead of moving
    // the player away from the objective and dropping interaction focus.
    this.performCampaignObjectiveAction(item, input);
    return true;
  }

  private performCampaignObjectiveAction(
    item: InteractableItem,
    input: CampaignObjectiveInput,
  ): void {
    if (!item.objectiveId) return;
    const chapter = this.world.getCurrentChapter();
    const slot = chapter.objectives.find((objective) => objective.id === item.objectiveId);
    const mechanic = slot?.mechanic ?? 'circuit_breaker';
    const steps = CHAPTER_OBJECTIVE_STEPS[mechanic];
    const stepIndex = Math.max(0, item.objectiveStep ?? 0);
    const step = steps[stepIndex];
    if (!step) return;

    if (step.input !== input) {
      this.showInspectMessage(`CONTROL REQUIRED · ${step.label}`, 2.6, false);
      this.emitHud();
      return;
    }

    const required = Math.max(1, step.repetitions ?? 1);
    const progress = Math.min(required, (item.objectiveActionProgress ?? 0) + 1);
    if (progress < required) {
      item.objectiveActionProgress = progress;
      item.prompt = `${step.label} · ${progress}/${required}`;
      this.world.advanceObjectiveMechanism(
        item.objectiveId,
        mechanic,
        stepIndex + progress / required,
        steps.length,
      );
      this.audio.playObjectiveMechanic(item.position, mechanic, stepIndex + progress / required, steps.length, false);
      this.showInspectMessage(`${step.label.toUpperCase()} · ${progress}/${required}`, 3.0, false);
      this.emitHud();
      return;
    }

    item.objectiveActionProgress = 0;
    const nextStep = stepIndex + 1;
    item.objectiveStep = nextStep;
    this.world.advanceObjectiveMechanism(item.objectiveId, mechanic, nextStep, steps.length);
    this.audio.playObjectiveMechanic(item.position, mechanic, nextStep, steps.length, false);

    if (nextStep < steps.length) {
      item.prompt = steps[nextStep].label;
      this.showInspectMessage(`${step.label.toUpperCase()} · NEXT: ${steps[nextStep].label}.`, 5.0, false);
      this.emitHud();
      return;
    }

    const result = this.world.activateObjective(item.objectiveId);
    if (!result.newlyActivated) return;
    item.objectiveStep = 0;
    item.objectiveActionProgress = 0;
    this.audio.playObjectiveMechanic(item.position, mechanic, steps.length, steps.length, true);
    this.composure = Math.min(100, this.composure + 18);
    this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.24);
    this.anomalies.dread01 = Math.min(1, this.anomalies.dread01 + 0.08);

    if (result.justUnlockedExit) {
      this.audio.playDoorOpen(item.position);
      this.showInspectMessage(
        `ALL ${chapter.objectivePlural.toUpperCase()} COMPLETE · ${chapter.exitDoorName.toUpperCase()} IS NOW UNSEALED!`,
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
      const remaining = result.requiredCount - result.completedCount;
      this.showInspectMessage(
        `${chapter.objectiveNoun} complete (${result.completedCount}/${result.requiredCount}) · ${remaining} remaining.`,
        5.0,
        false,
      );
    }
    this.currentInteractable = null;
    this.emitHud();
  }

  public interact(action: CampaignObjectiveInput = 'interact'): void {
    this.unlockAudio();
    if (this.gameState !== 'playing' || this.activeDoorTransition) return;

    // 0a. If currently pushing an articulated shopping cart, [E] releases the handle cleanly!
    if (this.activeCart) {
      const cartPos = this.activeCart.body.position;
      this.activeCart.detachPlayer();
      this.activeCart = null;
      this.audio.playPropFoley(cartPos, 'drop', false);
      this.showInspectMessage('Released shopping cart handle. Momentum carries it gently to rest.', 3.0, false);
      this.emitHud();
      return;
    }

    // 0b. If carrying a loose dynamic physics prop, [E] loads it into a nearby cart OR places it gently!
    if (this.heldPropBody) {
      const body = this.heldPropBody;
      if (this.currentInteractable?.kind === 'shopping_cart' && this.currentInteractable.cartId) {
        const cart = this.world.carts.get(this.currentInteractable.cartId);
        if (cart && body.mesh) {
          const loaded = cart.loadCargoItem({
            id: body.id,
            label: body.label,
            massKg: body.massKg,
            mesh: body.mesh,
          });
          if (loaded) {
            body.heldByPlayer = false;
            body.carriedInCartId = cart.id;
            body.sleeping = true;
            this.heldPropBody = null;
            this.audio.playPropFoley(cart.body.position, 'load_cart', false);
            this.showInspectMessage(
              `Loaded ${body.label} into cart (${cart.cargo.length}/6 · ${(cart.body.massKg + cart.body.extraCargoMassKg).toFixed(1)} kg total).`,
              4.0,
              false,
            );
            this.emitHud();
            return;
          }
        }
      }
      // Drop prop gently ahead of player with real physics gravity
      this.camera.getWorldDirection(_forward);
      body.position.set(
        this.playerPos.x + _forward.x * 0.85,
        Math.max(this.footY + 0.2, this.playerPos.y - 0.55),
        this.playerPos.z + _forward.z * 0.85,
      );
      body.velocity.set(_forward.x * 0.65, 0.2, _forward.z * 0.65);
      body.heldByPlayer = false;
      this.world.physics.wakeBody(body);
      this.heldPropBody = null;
      this.audio.playPropFoley(body.position, 'drop', body.massKg > 4);
      this.showInspectMessage(`Placed ${body.label} on the floor.`, 2.4, false);
      this.emitHud();
      return;
    }

    if (!this.currentInteractable) return;
    const item = this.currentInteractable;

    // 0c. Grab & push an articulated 3D Shopping Cart!
    if (item.kind === 'shopping_cart' && item.cartId) {
      const cart = this.world.carts.get(item.cartId);
      if (cart) {
        cart.attachPlayer();
        this.activeCart = cart;
        this.isCrouching = false;
        this.audio.playPropFoley(cart.body.position, 'pickup', false);
        this.showInspectMessage(
          `Gripped Shopping Cart (${cart.cargo.length}/6 cargo · ${(cart.body.massKg + cart.body.extraCargoMassKg).toFixed(1)} kg) · [WASD] Push & Steer · [Shift] Fast Push · [E] Release`,
          5.2,
          false,
        );
        this.emitHud();
        return;
      }
    }

    // 0d. Pick up a loose dynamic physics prop (bottle / supply carton)
    if (item.kind === 'pickup_prop' && item.physicsBodyId) {
      const body = this.world.physics.bodies.get(item.physicsBodyId);
      if (body && !body.carriedInCartId) {
        body.heldByPlayer = true;
        body.velocity.set(0, 0, 0);
        this.heldPropBody = body;
        this.audio.playPropFoley(body.position, 'pickup', false);
        this.showInspectMessage(
          `Carrying ${body.label} (${body.massKg.toFixed(1)} kg) · [E] Load into Cart or Drop · [G] Throw`,
          4.4,
          false,
        );
        this.emitHud();
        return;
      }
    }

    if (item.kind === 'intake_terminal') {
      this.setInputPaused(true);
      this.audio.playSpatialStinger(item.position, 'flicker');
      this.onOpenIntakeTerminal?.();
      return;
    }

    // Campaign tasks use distinct mechanical controls and step sequences.
    if (item.kind === 'objective_relay' && item.objectiveId) {
      this.performCampaignObjectiveAction(item, action);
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

    // PART 1 & 2: Hide Inside Utility Locker / Step Back Out (emits subtle locker latch + disturbance)
    if (item.kind === 'hide_cabinet') {
      const ep = this.anomalies.getEntityWorldPos();
      const walls = this.world.countWallsBetween(item.position.x, item.position.z, ep.x, ep.z);
      const lcx = Math.round(item.position.x / CELL_SIZE);
      const lcz = Math.round(item.position.z / CELL_SIZE);
      if (this.isHiding) {
        this.isHiding = false;
        this.playerPos.copy(this.hideReturnPos);
        this.audio.playDoorOpen(item.position);
        this.anomalies.intelligence.emitAcousticEvent(
          'locker_open',
          item.position.x,
          item.position.y,
          item.position.z,
          CELL_SIZE,
          0.32,
          12,
          this.elapsed,
          ep.x,
          ep.z,
          { occludingWalls: walls, floor: this.footY > 2.0 ? 2 : 1, entityFloor: this.anomalies.getEntityFloor() + 1 },
        );
        this.showInspectMessage('Stepped out of the utility locker.', 2.4, false);
      } else {
        this.hideReturnPos.copy(this.playerPos);
        this.isHiding = true;
        this.velocity.set(0, 0, 0);
        this.audio.playDoorOpen(item.position);
        this.anomalies.intelligence.emitAcousticEvent(
          'locker_close',
          item.position.x,
          item.position.y,
          item.position.z,
          CELL_SIZE,
          0.38,
          14,
          this.elapsed,
          ep.x,
          ep.z,
          { occludingWalls: walls, floor: this.footY > 2.0 ? 2 : 1, entityFloor: this.anomalies.getEntityFloor() + 1 },
        );
        this.anomalies.intelligence.recordEnvironmentalDisturbance(
          'locker_used',
          lcx,
          lcz,
          this.footY > 2.0 ? 2 : 1,
          this.elapsed,
          'Utility locker closed recently',
        );
        this.showInspectMessage(
          'HIDDEN INSIDE LOCKER · Visibility 4% · Press [E / SPACE] to exit.',
          4.5,
          false,
        );
      }
      this.emitHud();
      return;
    }

    // PART 1: Searchable Emergency Supply Cabinet
    if (item.kind === 'search_cabinet') {
      if (item.triggered) {
        this.showInspectMessage('Cabinet is already empty.', 2.2, false);
        this.emitHud();
        return;
      }
      item.triggered = true;
      const loot = item.lootItem ?? 'chem_flare';
      let label = '+1 Chemical Flare [G]';
      if (loot === 'noise_decoy') {
        this.inventory.noiseDecoys += 1;
        label = '+1 Noise Decoy [Q]';
      } else if (loot === 'med_oxygen_kit') {
        this.inventory.medKits += 1;
        label = '+1 Field Med/O2 Kit [H]';
      } else {
        this.inventory.chemFlares += 1;
      }
      this.battery = Math.min(100, this.battery + 18);
      this.audio.playSpatialStinger(item.position, 'tape');
      this.showInspectMessage(`SUPPLY CABINET · Recovered ${label} & +18% Battery.`, 4.2, false);
      this.emitHud();
      return;
    }

    // PART 1: Security Doorway Barricade Brace
    if (item.kind === 'barricade_door') {
      if (item.triggered) {
        this.showInspectMessage('Barricade brace is already locked in place.', 2.4, false);
        this.emitHud();
        return;
      }
      item.triggered = true;
      const res = this.envSim.addBarricade(item.id, item.position);
      this.audio.playCrateScrape(item.position);
      const ep = this.anomalies.getEntityWorldPos();
      const bcx = Math.round(item.position.x / CELL_SIZE);
      const bcz = Math.round(item.position.z / CELL_SIZE);
      this.anomalies.intelligence.emitAcousticEvent(
        'barricade_brace',
        item.position.x,
        item.position.y,
        item.position.z,
        CELL_SIZE,
        res.noiseLoudness,
        res.noiseRadiusM,
        this.elapsed,
        ep.x,
        ep.z,
        {
          occludingWalls: this.world.countWallsBetween(item.position.x, item.position.z, ep.x, ep.z),
          floor: this.footY > 2.0 ? 2 : 1,
          entityFloor: this.anomalies.getEntityFloor() + 1,
        },
      );
      this.anomalies.intelligence.recordEnvironmentalDisturbance(
        'door_barricaded',
        bcx,
        bcz,
        this.footY > 2.0 ? 2 : 1,
        this.elapsed,
        'Doorway braced shut with barricade',
      );
      this.showInspectMessage(res.message, 4.6, false);
      this.emitHud();
      return;
    }

    // PART 1: Procedural Mission Graph Objective Nodes
    if (item.kind === 'mission_node' && item.missionNodeId && this.activeMission) {
      const node = this.activeMission.nodes.find((n) => n.id === item.missionNodeId);
      if (!node) return;

      refreshMissionActiveStates(this.activeMission);
      if (node.completed) {
        this.showInspectMessage(`${node.title} is already completed.`, 2.4, false);
        this.emitHud();
        return;
      }

      const missingItem =
        node.requiresItem && !this.inventory.keyItems.includes(node.requiresItem)
          ? `Requires item: ${node.requiresItem.replace(/_/g, ' ')}. `
          : '';
      const missingSys =
        node.requiresSystem?.powerOnline && !this.envSim.powerOnline
          ? 'Requires Sector Power ONLINE. '
          : node.requiresSystem?.waterDrained && this.envSim.waterFlooded
            ? 'Drain floodwater first. '
            : node.requiresSystem?.ventilationOnline && !this.envSim.ventilationOnline
              ? 'Restore Ventilation first. '
              : '';

      if (!node.active || missingItem || missingSys) {
        this.audio.playKeypadBeep(item.position, true);
        this.showInspectMessage(
          `LOCKED · ${missingItem}${missingSys}Complete prerequisite objectives first ([M] Mission Graph).`,
          4.8,
          true,
        );
        this.emitHud();
        return;
      }

      // 1. Terminal Decode Puzzle Modal
      if (node.interactionKind === 'terminal_decode') {
        this.activePuzzleNode = node;
        if (document.pointerLockElement && document.exitPointerLock) {
          try {
            document.exitPointerLock();
          } catch {
            // ignore
          }
        }
        this.emitHud();
        return;
      }

      // 2. Moral / Narrative Branching Choice Modal
      if (node.interactionKind === 'moral_decision' && node.moralChoices?.length) {
        this.activeMoralNode = node;
        if (document.pointerLockElement && document.exitPointerLock) {
          try {
            document.exitPointerLock();
          } catch {
            // ignore
          }
        }
        this.emitHud();
        return;
      }

      // 3. Timed Survival Holdout Start
      if (node.interactionKind === 'survival_holdout' && node.timedDurationSec) {
        if (!node.timedRemainingSec) {
          node.timedRemainingSec = node.timedDurationSec;
          this.audio.playLayoutShiftGroan(item.position);
          const ep = this.anomalies.getEntityWorldPos();
          this.anomalies.intelligence.emitAcousticEvent(
            'switch_clunk',
            item.position.x,
            item.position.y,
            item.position.z,
            CELL_SIZE,
            0.95,
            38,
            this.elapsed,
            ep.x,
            ep.z,
          );
          this.showInspectMessage(
            `HOLDOUT ACTIVE · Survive ${node.timedDurationSec}s while extraction beacon charges!`,
            5.5,
            true,
          );
          this.emitHud();
          return;
        }
        this.showInspectMessage(
          `Beacon charging... ${Math.ceil(node.timedRemainingSec)}s remaining.`,
          2.2,
          false,
        );
        this.emitHud();
        return;
      }

      // 4. Sector Extraction Gate!
      if (node.interactionKind === 'extraction_gate') {
        this.completeMissionNode(node);
        this.audio.playDoorOpen(item.position);
        const updatedProgress: ExpeditionProgress = {
          ...this.expedition,
          missionsCompleted: this.expedition.missionsCompleted + 1,
        };
        updatedProgress.nextSectorOptions = generateExpeditionBranchOptions(
          updatedProgress,
          (this.activeMission.seed ^ (updatedProgress.missionsCompleted * 2654435761)) >>> 0,
        );
        this.expedition = updatedProgress;
        this.setGameState('chapter_clear');
        return;
      }

      // 5. Coupled Environmental Systems (Power, Water Pump, Ventilation, Security, Machinery)
      const ep = this.anomalies.getEntityWorldPos();
      const icx = Math.round(item.position.x / CELL_SIZE);
      const icz = Math.round(item.position.z / CELL_SIZE);
      const iFloor = this.footY > 2.0 ? 2 : 1;
      const iWalls = this.world.countWallsBetween(item.position.x, item.position.z, ep.x, ep.z);
      if (node.interactionKind === 'power_generator') {
        const res = this.envSim.togglePower(item.position, true);
        this.audio.playLayoutShiftGroan(item.position);
        this.anomalies.intelligence.emitAcousticEvent(
          'power_surge',
          item.position.x,
          item.position.y,
          item.position.z,
          CELL_SIZE,
          res.noiseLoudness,
          res.noiseRadiusM,
          this.elapsed,
          ep.x,
          ep.z,
          { occludingWalls: iWalls, floor: iFloor, entityFloor: this.anomalies.getEntityFloor() + 1 },
        );
        this.anomalies.intelligence.recordEnvironmentalDisturbance(
          'power_changed',
          icx,
          icz,
          iFloor,
          this.elapsed,
          'Sector generator brought online',
        );
        this.completeMissionNode(node);
        this.showInspectMessage(`POWER RESTORED · ${res.message}`, 5.5, false);
        this.emitHud();
        return;
      }

      if (node.interactionKind === 'water_pump') {
        const res = this.envSim.activateDrainagePumps(item.position);
        this.audio.playLayoutShiftGroan(item.position);
        this.anomalies.intelligence.emitAcousticEvent(
          'pump_hum',
          item.position.x,
          item.position.y,
          item.position.z,
          CELL_SIZE,
          res.noiseLoudness,
          res.noiseRadiusM,
          this.elapsed,
          ep.x,
          ep.z,
          { occludingWalls: iWalls, floor: iFloor, entityFloor: this.anomalies.getEntityFloor() + 1 },
        );
        this.anomalies.intelligence.recordEnvironmentalDisturbance(
          'pump_activated',
          icx,
          icz,
          iFloor,
          this.elapsed,
          'Drainage pump turbines started',
        );
        this.completeMissionNode(node);
        this.showInspectMessage(`DRAINAGE PUMP ENGAGED · ${res.message}`, 5.8, true);
        this.emitHud();
        return;
      }

      if (node.interactionKind === 'ventilation_control') {
        const res = this.envSim.restoreVentilation(item.position);
        this.audio.playKeypadBeep(item.position, true);
        this.oxygenPct = Math.min(100, this.oxygenPct + 35);
        this.anomalies.intelligence.recordEnvironmentalDisturbance(
          'vent_restored',
          icx,
          icz,
          iFloor,
          this.elapsed,
          'Ventilation purge dampers cycled',
        );
        this.completeMissionNode(node);
        this.showInspectMessage(`VENTILATION PURGED · ${res.message}`, 5.0, false);
        this.emitHud();
        return;
      }

      if (node.interactionKind === 'security_override') {
        const res = this.envSim.toggleSecurityNetwork(item.position, true);
        this.audio.playKeypadBeep(item.position, false);
        this.anomalies.intelligence.recordEnvironmentalDisturbance(
          'security_tripped',
          icx,
          icz,
          iFloor,
          this.elapsed,
          'Security lock network bypassed',
        );
        this.completeMissionNode(node);
        this.showInspectMessage(`SECURITY OVERRIDE · ${res.message}`, 5.2, false);
        this.emitHud();
        return;
      }

      if (node.interactionKind === 'machinery_distraction') {
        const res = this.envSim.triggerMachineryDistraction(item.position);
        this.audio.playCrateScrape(item.position);
        this.anomalies.intelligence.emitAcousticEvent(
          'machinery_clatter',
          item.position.x,
          item.position.y,
          item.position.z,
          CELL_SIZE,
          res.noiseLoudness,
          res.noiseRadiusM,
          this.elapsed,
          ep.x,
          ep.z,
          {
            occludingWalls: iWalls,
            floor: iFloor,
            entityFloor: this.anomalies.getEntityFloor() + 1,
            suspiciousDecoy: true,
          },
        );
        this.completeMissionNode(node);
        this.showInspectMessage(`MACHINERY DISTRACTION · ${res.message}`, 5.2, false);
        this.emitHud();
        return;
      }

      // 6. Standard Investigation, Discovery, Item Pickup, Fuse Repair, Signal Beacon
      this.audio.playKeypadBeep(item.position, false);
      this.completeMissionNode(node);
      const itemGrantMsg = node.grantsItem
        ? ` Acquired [${node.grantsItem.replace(/_/g, ' ').toUpperCase()}].`
        : '';
      this.showInspectMessage(`OBJECTIVE COMPLETE · ${node.title}.${itemGrantMsg}`, 5.2, false);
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
    setPSXRenderResolution(width, height);

    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);

    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.vhsPass) {
      this.vhsPass.uniforms.uResolution.value.set(width, height);
      const psxPixelHeight = 240;
      const psxPixelWidth = Math.max(
        160,
        Math.round(psxPixelHeight * (width / Math.max(1, height))),
      );
      this.vhsPass.uniforms.uPixelResolution.value.set(width, height);
    }
    this.applyDisplayAndGraphicsSettings(this.settings, undefined, false);
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.inputPaused || this.gameState !== 'playing') return;
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    const code = e.code;

    // Objective controls are consumed before movement so A/D/W manipulate the
    // highlighted machine rather than walking the player away from it.
    if (this.handleObjectiveInput(code)) {
      e.preventDefault();
      return;
    }

    // Part 1/3 Stealth, Physics, Remappable Keybinds & Debug hotkeys (single-trigger on non-repeat)
    const kb = this.settings.keybinds ?? DEFAULT_KEYBINDS;
    if (!e.repeat) {
      if (code === 'F9') {
        e.preventDefault();
        this.togglePlacementDebug();
        return;
      } else if (code === 'F8') {
        e.preventDefault();
        this.startCartTestArena();
        return;
      } else if (code === kb.crouch && !this.activeCart) {
        this.isCrouching = !this.isCrouching;
        this.emitHud();
      } else if (code === kb.decoy) {
        this.tossNoiseDecoy();
      } else if (code === kb.flare) {
        if (this.heldPropBody) {
          const body = this.heldPropBody;
          this.camera.getWorldDirection(_forward);
          body.position.set(
            this.playerPos.x + _forward.x * 0.75,
            this.playerPos.y - 0.15,
            this.playerPos.z + _forward.z * 0.75,
          );
          body.velocity.set(0, 0, 0);
          body.heldByPlayer = false;
          const throwSpeed = body.massKg < 1 ? 8.8 : 6.2;
          this.world.physics.applyImpulse(
            body,
            _forward.x * body.massKg * throwSpeed,
            body.massKg * 2.4,
            _forward.z * body.massKg * throwSpeed,
          );
          this.heldPropBody = null;
          this.audio.playPropFoley(body.position, 'throw', body.massKg > 2);
          const ep = this.anomalies.getEntityWorldPos();
          this.anomalies.intelligence.emitAcousticEvent(
            'prop_throw',
            body.position.x,
            body.position.y,
            body.position.z,
            CELL_SIZE,
            0.62,
            24,
            this.elapsed,
            ep.x,
            ep.z,
          );
          this.showInspectMessage(`Threw ${body.label} down the corridor.`, 2.6, false);
          this.emitHud();
          return;
        }
        this.dropChemFlare();
      } else if (code === kb.medkit) {
        this.useMedKit();
      } else if ((code === kb.interact || code === 'Space') && this.isHiding) {
        this.isHiding = false;
        this.playerPos.copy(this.hideReturnPos);
        this.showInspectMessage('Stepped out of the utility locker.', 2.2, false);
        this.emitHud();
        return;
      }
    }

    this.keys.add(code);
    if (
      code === kb.moveForward ||
      code === kb.moveLeft ||
      code === kb.moveBack ||
      code === kb.moveRight ||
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
      const kb = this.settings.keybinds ?? DEFAULT_KEYBINDS;
      const forwardInput =
        (this.keys.has(kb.moveForward) || this.keys.has('ArrowUp') ? 1 : 0) -
        (this.keys.has(kb.moveBack) || this.keys.has('ArrowDown') ? 1 : 0);
      const strafeInput =
        (this.keys.has(kb.moveRight) || this.keys.has('ArrowRight') ? 1 : 0) -
        (this.keys.has(kb.moveLeft) || this.keys.has('ArrowLeft') ? 1 : 0);

      const crouchActive = !this.activeCart && (this.isCrouching || this.keys.has('ControlLeft'));
      const wantsSprint =
        !crouchActive &&
        !this.isHiding &&
        (this.keys.has(kb.sprint) || this.keys.has('ShiftRight')) &&
        (forwardInput !== 0 || strafeInput !== 0);
      if (this.staminaExhausted && this.stamina >= 20) {
        this.staminaExhausted = false;
      }
      sprinting = wantsSprint && !this.staminaExhausted && this.stamina > 2;
      if (sprinting) {
        this.stamina = Math.max(0, this.stamina - dt * 22);
        if (this.stamina <= 1.5) {
          this.staminaExhausted = true;
          this.triggerHudPulse('stamina', 'STAMINA DEPLETED', 0.65);
        }
      } else {
        this.stamina = Math.min(100, this.stamina + dt * 16);
      }

      if (this.activeCart) {
        this.cartSteerInput = strafeInput;
        this.activeCart.applyPlayerPushInput(
          this.world.physics,
          forwardInput,
          strafeInput,
          sprinting,
          dt,
        );
        this.velocity.set(this.activeCart.body.velocity.x, 0, this.activeCart.body.velocity.z);
      } else {
        this.cartSteerInput = 0;
        const maxSpeed = this.isHiding ? 0 : crouchActive ? 1.85 : sprinting ? 6.0 : 3.45;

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
    }

    const crouchActive = !this.activeCart && (this.isCrouching || this.keys.has('ControlLeft'));
    const targetCrouchOffset = crouchActive && !this.isHiding ? -0.62 : 0;
    this.crouchHeightOffset = THREE.MathUtils.damp(this.crouchHeightOffset, targetCrouchOffset, 10, dt);

    if (this.activeCart) {
      // Smoothly position player behind the cart handle & align gaze gently along the cart's heading
      this.activeCart.getPlayerStandPosition(_cartStandPos);
      this.playerPos.x = THREE.MathUtils.damp(this.playerPos.x, _cartStandPos.x, 12, dt);
      this.playerPos.z = THREE.MathUtils.damp(this.playerPos.z, _cartStandPos.z, 12, dt);
      const desiredCamYaw = this.activeCart.body.yaw + Math.PI;
      let yawDiff = ((desiredCamYaw - this.targetYaw + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this.targetYaw += yawDiff * (1 - Math.exp(-6.5 * dt));
    } else if (!this.isHiding) {
      this.playerPos.x += this.velocity.x * dt;
      this.playerPos.z += this.velocity.z * dt;
    }

    // Multi-floor Mall escalator & Level 2 mezzanine elevation tracking
    const targetFootY = this.world.getFloorHeightAt(this.playerPos.x, this.playerPos.z, this.footY);
    this.footY = THREE.MathUtils.damp(this.footY, targetFootY, 10, dt);
    if (!this.isHiding && !this.activeCart) {
      this.world.resolveCollision(this.playerPos, this.footY, 0.46);
    }
    this.playerPos.y = this.footY + EYE_HEIGHT + this.crouchHeightOffset;

    const moveSpeed = this.isHiding ? 0 : Math.hypot(this.velocity.x, this.velocity.z);
    this.lastMoveSpeed = moveSpeed;
    this.lastSprinting = sprinting && moveSpeed > 3.8;

    // Live Stealth Noise & Visibility Exposure Calculation
    const submerged = this.inSubmergedHazard || this.envSim.waterFlooded;
    const noiseState = this.isHiding
      ? 'hidden'
      : moveSpeed <= 0.4
        ? 'idle'
        : this.lastSprinting
          ? 'sprint'
          : crouchActive
            ? 'crouch'
            : 'walk';
    const targetNoise = getStealthNoiseTargetPct(biome, submerged, noiseState, moveSpeed);
    this.noiseLevelPct = THREE.MathUtils.damp(this.noiseLevelPct, targetNoise, 6, dt);

    const lightFactor = this.envSim.powerOnline ? 28 : 10;
    const flashFactor = this.settings.flashlightOn && this.battery > 1 ? 38 : 0;
    const postureFactor = this.isHiding ? -95 : crouchActive ? -18 : sprinting ? 22 : 8;
    const targetVis = THREE.MathUtils.clamp(lightFactor + flashFactor + postureFactor, 4, 100);
    this.visibilityPct = THREE.MathUtils.damp(this.visibilityPct, targetVis, 5, dt);

    this.yaw = THREE.MathUtils.damp(this.yaw, this.targetYaw, 14, dt);
    this.pitch = THREE.MathUtils.damp(this.pitch, this.targetPitch, 14, dt);

    const bobFreq = sprinting ? 11.4 : crouchActive ? 5.4 : 7.6;
    if (moveSpeed > 0.35) {
      this.bobPhase += dt * bobFreq;
      const curSin = Math.sin(this.bobPhase);
      if (this.lastBobSin >= -0.7 && curSin < -0.7) {
        const inWater = this.inSubmergedHazard || this.envSim.waterFlooded;
        const movement = this.lastSprinting ? 'sprint' : crouchActive ? 'crouch' : 'walk';
        const footstepProfile = getFootstepAcousticProfile(biome, inWater, movement, moveSpeed);
        this.audio.playFootstep(biome, this.lastSprinting, crouchActive, inWater, footstepProfile.surface);
        const ep = this.anomalies.getEntityWorldPos();
        this.anomalies.intelligence.emitAcousticEvent(
          footstepProfile.eventKind,
          this.playerPos.x,
          this.playerPos.y,
          this.playerPos.z,
          CELL_SIZE,
          footstepProfile.loudness,
          footstepProfile.radiusM,
          this.elapsed,
          ep.x,
          ep.z,
          {
            occludingWalls: this.world.countWallsBetween(this.playerPos.x, this.playerPos.z, ep.x, ep.z),
            floor: this.footY > 2.0 ? 2 : 1,
            entityFloor: this.anomalies.getEntityFloor() + 1,
            surface: footstepProfile.surface,
          },
        );
      }
      this.lastBobSin = curSin;
    }

    const bobAmp = this.settings.headBob
      ? Math.min(1, moveSpeed / 3.2) * (sprinting ? 0.056 : crouchActive ? 0.018 : 0.036)
      : 0;
    const idleBreath = this.settings.headBob ? Math.sin(this.elapsed * 1.45) * 0.011 : 0;

    const shake = this.anomalies.cameraShake;
    const shakeX = shake > 0.002 ? Math.sin(this.elapsed * 53) * shake * 0.16 : 0;
    const shakeY = shake > 0.002 ? Math.cos(this.elapsed * 47) * shake * 0.16 : 0;

    const camY =
      this.footY + EYE_HEIGHT + this.crouchHeightOffset + Math.sin(this.bobPhase) * bobAmp + idleBreath + shakeY;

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

    let objectiveLabel = !this.world.campaignMode
      ? 'Free-Roam Exploration · Open any closed Threshold Door'
      : this.world.exitUnlocked
        ? `Exit Unsealed · Reach ${ch.exitDoorName}`
        : `${ch.actionVerb} ${ch.objectives.length} ${ch.objectivePlural} (${this.world.completedObjectives.size}/${ch.objectives.length})`;

    // When the player is in front of a task, make the HUD describe the actual
    // machine and the next control rather than repeating the chapter's generic task count.
    if (!this.activeMission && this.currentInteractable?.kind === 'objective_relay' && this.currentInteractable.objectiveId) {
      const slot = ch.objectives.find((objective) => objective.id === this.currentInteractable?.objectiveId);
      if (slot) {
        const steps = CHAPTER_OBJECTIVE_STEPS[slot.mechanic];
        const stepIndex = Math.min(steps.length - 1, Math.max(0, this.currentInteractable.objectiveStep ?? 0));
        const step = steps[stepIndex];
        const presentation = CHAPTER_OBJECTIVE_PRESENTATION[slot.mechanic];
        const repetition = this.currentInteractable.objectiveActionProgress ?? 0;
        const required = Math.max(1, step.repetitions ?? 1);
        objectiveLabel = `${presentation.noun} · ${slot.wingLabel} — ${step.label}${required > 1 ? ` (${repetition}/${required})` : ''}`;
      }
    }

    let objectivesCompleted = this.world.completedObjectives.size;
    let objectivesRequired = ch.objectives.length;
    let exitUnlocked = this.world.exitUnlocked;

    if (this.activeMission) {
      const primaryNodes = this.activeMission.nodes.filter((n) => !n.optional);
      const donePrimary = primaryNodes.filter((n) => n.completed).length;
      const activePrimary = primaryNodes.find((n) => n.active && !n.completed);
      objectivesCompleted = donePrimary;
      objectivesRequired = primaryNodes.length;
      const extNode = this.activeMission.nodes.find((n) => n.interactionKind === 'extraction_gate');
      exitUnlocked = Boolean(extNode && extNode.active && !extNode.completed);
      objectiveLabel = activePrimary
        ? activePrimary.timedRemainingSec
          ? `${activePrimary.title} (${Math.ceil(activePrimary.timedRemainingSec)}s remaining)`
          : `${activePrimary.title} — ${activePrimary.description}`
        : `${this.activeMission.title} · Proceed to Extraction`;
    }

    const activeRoomSpec = this.world.getRoomSpecAtWorld(this.playerPos.x, this.playerPos.z);
    const displayZoneName = activeRoomSpec ? activeRoomSpec.label : zoneName;

    this.onHudUpdate({
      biomeLabel: this.world.getBiomeDisplayName(biomeType),
      biomeType,
      chapterIndex: ch.index,
      chapterNumberLabel: this.activeMission
        ? this.activeMission.sectorCode
        : ch.numberLabel,
      chapterTitle: this.activeMission ? this.activeMission.title : ch.title,
      chapterSubtitle: this.activeMission ? this.activeMission.narrativeContext : ch.subtitle,
      zoneName: displayZoneName,
      campaignMode: this.world.campaignMode || Boolean(this.activeMission),
      objectiveLabel,
      objectivesCompleted,
      objectivesRequired,
      exitUnlocked,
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
      interactionPrompt: this.isHiding
        ? '[E / SPACE] Exit Utility Locker'
        : (this.currentInteractable?.prompt ?? null),
      inspectMessage: activeMessage,
      inspectIsTrauma: Boolean(activeMessage && this.inspectIsTrauma),
      tapeSeconds: Math.floor(this.runElapsedSec),
      pointerLocked: this.pointerLocked,
      webglFailed: this.contextLost,
      gameMode: this.gameMode,
      modeTitle: GAME_MODE_DEFINITIONS[this.gameMode].shortTitle,
      descentFloor: this.descentFloor,
      oxygenPct: Math.round(this.oxygenPct),
      showOxygenHud: this.inSubmergedHazard || this.oxygenPct < 98 || this.envSim.airQualityPct < 60,
      temperatureC: Number(this.temperatureC.toFixed(1)),
      showTemperatureHud: this.inColdHazard || this.temperatureC < 15.5,
      evidenceCollected: this.collectedLoreIds.size,
      evidenceTotal: LORE_DOCUMENTS.length,
      predatorFsmState: this.anomalies.intelligence.fsmState,
      aiPersonalityLabel: this.anomalies.intelligence.getPersonalityLabel(),
      worldSeed: this.world.getWorldSeed(),
      gravityInverted: this.anomalies.nonEuclidean.gravityInverted,
      activeLoreDoc: this.activeLoreDoc,
      activeMission: this.activeMission
        ? { ...this.activeMission, nodes: this.activeMission.nodes.map((n) => ({ ...n })) }
        : null,
      envSystems: this.envSim.getSnapshot(),
      inventory: {
        ...this.inventory,
        keyItems: [...this.inventory.keyItems],
        decodedCodes: [...this.inventory.decodedCodes],
        items: this.buildStructuredInventoryItems(),
      },
      isCrouching: this.isCrouching || this.keys.has('ControlLeft'),
      isHiding: this.isHiding,
      noiseLevelPct: Math.round(this.noiseLevelPct),
      visibilityPct: Math.round(this.visibilityPct),
      architecturalStyle: this.activeBlueprint?.style ?? 'institutional',
      activePuzzleNode: this.activePuzzleNode,
      activeMoralNode: this.activeMoralNode,
      expedition: {
        ...this.expedition,
        activeConsequences: [...this.expedition.activeConsequences],
        discoveredBiomes: [...this.expedition.discoveredBiomes],
        recentTemplateIds: [...this.expedition.recentTemplateIds],
        recentBiomes: [...this.expedition.recentBiomes],
        nextSectorOptions: [...this.expedition.nextSectorOptions],
      },
      activeCartTelemetry: this.activeCart
        ? (() => {
            const surf = getFloorSurfaceForBiome(biomeType, this.envSim.waterFlooded);
            const t = this.activeCart.getTelemetry(surf.material, this.pushArms.getBlend01());
            return {
              id: t.id,
              state: t.state,
              speedMps: t.speedMps,
              cargoCount: t.cargoCount,
              totalMassKg: t.totalMassKg,
              floorMaterial: t.floorMaterial,
              playerAttached: t.playerAttached,
            };
          })()
        : null,
      heldPropLabel: this.heldPropBody?.label ?? null,
      placementDebugEnabled: this.world.placementDebugVisible,
      roomQualityScore: this.world.getRoomQualityAt(this.playerPos.x, this.playerPos.z),
      cartTestArenaActive: this.world.cartTestArenaActive,
      exploredRooms: Array.from(this.exploredRooms.values()).slice(-64),
      recorderEntries: this.recorderEntries.slice(0, 18),
      encounterRecords: this.encounterRecords.slice(0, 18),
      activeModifiers: this.activeMission?.modifiers ? [...this.activeMission.modifiers] : [],
      predatorGoalLabel: this.anomalies.intelligence.currentGoal,
      predatorUncertaintyLabel: this.anomalies.intelligence.uncertaintyClassification,
      predatorAlertLevel01: THREE.MathUtils.clamp(
        this.anomalies.beingChased
          ? 1
          : this.anomalies.intelligence.fsmState === 'STALKING' || this.anomalies.intelligence.fsmState === 'AMBUSHING'
            ? 0.72
            : this.anomalies.dread01,
        0,
        1,
      ),
      hudFeedbackPulse:
        this.hudFeedbackPulse &&
        this.hudFeedbackPulse.atSec !== undefined &&
        this.elapsed - this.hudFeedbackPulse.atSec < 2.2
          ? this.hudFeedbackPulse
          : null,
    });
  }

  public toggleMapRoomPin(cx: number, cz: number): void {
    const key = `${cx},${cz}`;
    const room = this.exploredRooms.get(key);
    if (!room) return;
    room.pinned = !room.pinned;
    this.audio.playKeypadBeep(this.playerPos, false);
    this.emitHud();
  }

  public playRecorderTapeAudio(): void {
    this.audio.playKeypadBeep(this.playerPos, false);
  }

  private pushRecorderTape(
    id: string,
    title: string,
    source: RecorderTapeEntry['source'],
    transcript: string,
    decodedHint?: string,
  ): void {
    if (this.recorderEntries.some((r) => r.id === id)) return;
    this.recorderEntries.unshift({
      id,
      timeSec: Math.floor(this.runElapsedSec),
      title,
      source,
      transcript,
      decodedHint,
    });
    if (this.recorderEntries.length > 24) this.recorderEntries.length = 24;
  }

  private logEncounter(
    biome: BiomeType,
    outcome: EncounterRecord['outcome'],
    summary: string,
  ): void {
    this.encounterRecords.unshift({
      id: this.nextEncounterId++,
      timeSec: Math.floor(this.runElapsedSec),
      biome,
      personality: this.anomalies.intelligence.personality,
      fsmState: this.anomalies.intelligence.fsmState,
      summary,
      outcome,
    });
    if (this.encounterRecords.length > 24) this.encounterRecords.length = 24;
  }

  private updateFogOfWarMap(pcx: number, pcz: number, biome: BiomeType): void {
    const cell = this.world.getCellAtWorld(this.playerPos.x, this.playerPos.z);
    if (!cell) return;
    const key = `${pcx},${pcz}`;
    const neighbors = this.world.getOpenNeighbors(pcx, pcz);
    const hasN = neighbors.some((n) => n.cx === pcx && n.cz === pcz - 1);
    const hasS = neighbors.some((n) => n.cx === pcx && n.cz === pcz + 1);
    const hasE = neighbors.some((n) => n.cx === pcx + 1 && n.cz === pcz);
    const hasW = neighbors.some((n) => n.cx === pcx - 1 && n.cz === pcz);
    const missionNode = this.activeMission?.nodes.find((n) => !n.completed && n.dx === pcx && n.dz === pcz);
    const prev = this.exploredRooms.get(key);
    this.exploredRooms.set(key, {
      cx: pcx,
      cz: pcz,
      biome,
      floor: this.footY > 1.2 ? 2 : 1,
      openN: hasN,
      openS: hasS,
      openE: hasE,
      openW: hasW,
      hasHidingSpot: Boolean(cell.interactables?.some((it) => it.kind === 'locker')),
      hasObjective: Boolean(missionNode),
      objectiveLabel: missionNode?.title,
      pinned: prev?.pinned ?? false,
    });
  }

  private afterDraw(cb: () => void): void {
    // Software WebGL executes synchronously on the CPU. Polling a GPU fence every 5 ms
    // adds timer wakeups and frame jitter without freeing useful GPU work.
    if (!this.disposed) this.frameId = requestAnimationFrame(cb);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();
      const rawDt = Math.max(0.001, (now - this.lastTimestamp) / 1000);
      const dt = Math.min(0.08, rawDt);
      this.lastTimestamp = now;
      this.elapsed += dt;

      // Track both FPS and frame time. The EMA catches sustained GPU pressure while
      // streak counters react to repeated hitches without chasing one isolated spike.
      const instFps = Math.min(144, 1 / rawDt);
      const frameMs = Math.min(250, rawDt * 1000);
      this.fpsEma = this.fpsEma * 0.92 + instFps * 0.08;
      this.frameTimeEmaMs = this.frameTimeEmaMs * 0.88 + frameMs * 0.12;
      this.slowFrameStreak = frameMs > 20.0 ? Math.min(12, this.slowFrameStreak + 1) : Math.max(0, this.slowFrameStreak - 1);
      this.fastFrameStreak = frameMs < 15.5 ? Math.min(48, this.fastFrameStreak + 1) : 0;
      this.anomalies.lastFps = Math.round(this.fpsEma);
      this.anomalies.lastRenderScalePct = Math.round(
        (this.currentRenderScale / Math.max(0.1, this.maxRenderScale)) * 100,
      );

      if (!this.isSoftwareGl && this.settings.adaptiveDrs) {
        this.drsCheckAccum += rawDt;
        if (this.drsCheckAccum >= 0.65) {
          this.drsCheckAccum = 0;
          let nextScale = this.currentRenderScale;
          const minDrsScale = Math.max(0.5, Number((this.maxRenderScale * 0.56).toFixed(2)));
          if ((this.slowFrameStreak >= 3 || this.frameTimeEmaMs > 19.0) && nextScale > minDrsScale) {
            nextScale = Math.max(minDrsScale, Number((nextScale - 0.1).toFixed(2)));
            this.slowFrameStreak = 0;
            this.fastFrameStreak = 0;
          } else if (this.fastFrameStreak >= 36 && this.frameTimeEmaMs < 15.8 && nextScale < this.maxRenderScale) {
            nextScale = Math.min(this.maxRenderScale, Number((nextScale + 0.025).toFixed(3)));
            this.fastFrameStreak = 0;
          }
          if (Math.abs(nextScale - this.currentRenderScale) >= 0.015) {
            this.currentRenderScale = nextScale;
            this.renderer.setPixelRatio(nextScale);
            if (this.composer) {
              this.composer.setPixelRatio(this.computePSXComposerPixelRatio());
            }
          }
        }
      }

      if (!this.contextLost) {
        const currentCell = this.world.getCellAtWorld(this.playerPos.x, this.playerPos.z);
        const currentBiome = currentCell?.biome ?? 'backrooms';

        if (this.gameState === 'title' || this.gameState === 'intake') {
          // 5 Animated 3D Cinematic Menu Environments: slow tripod surveillance drift + subtle flicker + occasional distant silhouette
          this.ensureMenuSilhouette();
          const swayYaw = Math.sin(this.elapsed * 0.16) * 0.18 + Math.cos(this.elapsed * 0.07) * 0.06;
          const swayPitch = -0.025 + Math.cos(this.elapsed * 0.22) * 0.018;
          const driftX = Math.sin(this.elapsed * 0.14) * 0.35;
          const driftZ = 2.1 + Math.sin(this.elapsed * 0.09) * 0.45;
          this.camera.position.set(
            driftX,
            EYE_HEIGHT + Math.sin(this.elapsed * 0.7) * 0.012,
            driftZ,
          );
          _euler.set(swayPitch, swayYaw, 0, 'YXZ');
          this.camera.quaternion.setFromEuler(_euler);
          this.camera.getWorldDirection(_forward);

          // Rare distant non-interfering Predator silhouette crossing far down the corridor
          if (this.menuSilhouetteGroup) {
            this.menuSilhouetteTimer -= dt;
            if (this.menuSilhouetteTimer <= 0) {
              this.menuSilhouetteActiveUntil = this.elapsed + 3.8;
              this.menuSilhouetteTimer = 14 + Math.random() * 12;
            }
            const showSil = this.elapsed < this.menuSilhouetteActiveUntil;
            this.menuSilhouetteGroup.visible = showSil;
            if (showSil) {
              const p = 1 - (this.menuSilhouetteActiveUntil - this.elapsed) / 3.8;
              this.menuSilhouetteGroup.position.set(
                -1.35 + p * 2.7,
                0,
                -11.2,
              );
            }
          }

          const menuFlicker = Math.sin(this.elapsed * 19.3) > 0.96;
          const presetProfile =
            this.settings.graphicsQuality !== 'custom'
              ? GRAPHICS_PRESET_PROFILES[this.settings.graphicsQuality]
              : GRAPHICS_PRESET_PROFILES.high;
          this.currentExposure = THREE.MathUtils.damp(
            this.currentExposure,
            menuFlicker ? presetProfile.exposure * 0.84 : presetProfile.exposure,
            6,
            dt,
          );
          this.renderer.toneMappingExposure = this.currentExposure;

          this.lighting.update(
            dt,
            this.elapsed,
            this.camera,
            _forward,
            MENU_BACKDROP_BIOME_MAP[this.menuBackdrop] ?? currentBiome,
            this.world.getAllLights(),
            false,
            null,
            false,
            false,
            0,
            0xd6b87a,
            this.world.activeNeuralSpec,
          );
        } else if (this.gameState === 'playing') {
          if (this.menuSilhouetteGroup) this.menuSilhouetteGroup.visible = false;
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
            // Let room generation consume a frame only when the previous frame stayed near budget.
            // A slow build therefore pauses the next build instead of creating a chain of hitches.
            this.world.updateAround(this.playerPos, false, rawDt <= 1 / 50);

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

          // WORLD REBORN: Unified 60 Hz Fixed-Timestep Physics + Articulated Shopping Carts + Live Room Animations
          const floorSurface = getFloorSurfaceForBiome(activeBiome, this.envSim.waterFlooded);
          const physEvents = this.world.physics.step(
            dt,
            this.world.getActiveStaticColliders(),
            (x, z) => this.world.getFloorHeightAt(x, z, this.footY),
            floorSurface,
          );
          for (let i = 0; i < physEvents.length; i++) {
            const ev = physEvents[i];
            if (ev.impactSpeed > 0.65) {
              const evPos = this.physicsEventPosition.set(ev.pos.x, ev.pos.y, ev.pos.z);
              const isCartBody = ev.bodyId.startsWith('phys_');
              if (isCartBody) {
                this.audio.playCartImpact(evPos, Math.min(1, ev.impactSpeed / 3.2));
              } else {
                this.audio.playPropFoley(evPos, 'drop', ev.impactSpeed > 2.2);
              }
              const ep = this.anomalies.getEntityWorldPos();
              this.anomalies.intelligence.emitAcousticEvent(
                isCartBody ? 'cart_impact' : 'crate_scrape',
                ev.pos.x,
                ev.pos.y,
                ev.pos.z,
                CELL_SIZE,
                Math.min(0.95, 0.35 + ev.impactSpeed * 0.2),
                28,
                this.elapsed,
                ep.x,
                ep.z,
              );
            }
          }

          // Update every articulated shopping cart + modulate rolling audio
          let bestCartVol = 0;
          let bestCartPitch = 1;
          let bestCartWobble = 0;
          for (const cart of this.world.carts.values()) {
            const dPlayer = Math.hypot(
              cart.body.position.x - this.playerPos.x,
              cart.body.position.z - this.playerPos.z,
            );
            const cRes = cart.update(dt, this.elapsed, dPlayer, floorSurface);
            if (cRes.rollingVolume01 > bestCartVol && dPlayer < 14) {
              bestCartVol = cRes.rollingVolume01 * Math.max(0, 1 - dPlayer / 14);
              bestCartPitch = cRes.rollingPitch;
              bestCartWobble = cart.wobbleIntensity;
            }
            if (cRes.shouldEmitNoise) {
              const ep = this.anomalies.getEntityWorldPos();
              this.anomalies.intelligence.emitAcousticEvent(
                'cart_roll',
                cart.body.position.x,
                cart.body.position.y,
                cart.body.position.z,
                CELL_SIZE,
                cRes.noiseLoudness,
                26,
                this.elapsed,
                ep.x,
                ep.z,
              );
              // Part 1 <-> Part 2 Emergent Gameplay: moving/abandoning a shopping cart creates an observable physical disturbance!
              if (this.elapsed - this.lastCartDisturbanceAt > 4.0) {
                this.lastCartDisturbanceAt = this.elapsed;
                this.anomalies.intelligence.recordEnvironmentalDisturbance(
                  'cart_moved',
                  Math.round(cart.body.position.x / CELL_SIZE),
                  Math.round(cart.body.position.z / CELL_SIZE),
                  cart.body.position.y > 2.0 ? 2 : 1,
                  this.elapsed,
                  'Shopping cart moved in corridor',
                );
              }
            }
          }
          this.audio.updateCartRollingAudio(
            bestCartVol > 0.02,
            bestCartVol,
            bestCartPitch,
            bestCartWobble,
            this.elapsed,
          );

          // Sync held loose dynamic prop smoothly in front-right of player view
          if (this.heldPropBody && this.heldPropBody.mesh) {
            _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
            _holdPos
              .copy(this.playerPos)
              .addScaledVector(_forward, 0.72)
              .addScaledVector(_right, 0.26);
            _holdPos.y -= 0.28;
            this.heldPropBody.position.copy(_holdPos);
            this.heldPropBody.mesh.position.copy(_holdPos);
            this.heldPropBody.mesh.rotation.y = this.yaw;
          }

          // Update articulated first-person pushing arms reaching onto cart handle sockets
          const activeCartSpeed = this.activeCart
            ? Math.hypot(this.activeCart.body.velocity.x, this.activeCart.body.velocity.z)
            : 0;
          this.pushArms.update(
            dt,
            this.camera,
            this.activeCart?.rig ?? null,
            Boolean(this.activeCart),
            activeCartSpeed,
            this.cartSteerInput,
            this.activeCart?.collisionPulse ?? 0,
            this.elapsed,
          );

          // Update context-sensitive room environmental animations (fans, signs, water drips, cameras)
          this.world.envAnimator.update(
            dt,
            this.elapsed,
            this.playerPos,
            this.envSim.powerOnline,
            this.envSim.ventilationOnline,
          );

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
          // Jolt owns a bounded set of ambient loose debris; player/carts remain
          // on the existing world solver to avoid double-integrating any body.
          this.joltDebris.update(dt, this.playerPos, this.footY);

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

          // In GOD MODE Endless Nightmare (non-campaign, non-procedural-expedition), autonomously invent & warp into brand-new 3D levels on the go!
          if (this.anomalies.godMode && !this.world.campaignMode && !this.activeMission) {
            this.autoLevelTimer -= dt;
            if (this.autoLevelTimer <= 0) {
              this.autoLevelTimer = 42 + Math.random() * 16;
              void this.synthesizeAutonomousLevel('AUTONOMOUS REALITY SHIFT');
            }
          }

          // PART 1: Coupled Environment Simulation Tick (Power, Water Draining, Ventilation, Security, Flares, Holdouts)
          const currentRoomSpec = this.world.getRoomSpecAtWorld(this.playerPos.x, this.playerPos.z);
          const inMonitoredRoom = Boolean(currentRoomSpec?.isMonitored);
          const envTick = this.envSim.update(
            dt,
            inMonitoredRoom,
            this.isCrouching || this.keys.has('ControlLeft'),
            this.isHiding,
            this.lastMoveSpeed,
          );
          if (this.activeBlueprint) {
            this.world.updateDynamicWaterLevel(this.envSim.waterLevelM);
          }

          if (envTick.waterJustDrained) {
            this.showInspectMessage('FLOODED PASSAGES DRAINED · Lower access tunnels are now dry.', 4.4, false);
          }

          if (envTick.triggeredCameraAlarm && this.securityAlertCooldown <= 0) {
            this.securityAlertCooldown = 10;
            const ep = this.anomalies.getEntityWorldPos();
            this.anomalies.intelligence.emitAcousticEvent(
              'alarm',
              this.playerPos.x,
              this.playerPos.y,
              this.playerPos.z,
              CELL_SIZE,
              0.82,
              30,
              this.elapsed,
              ep.x,
              ep.z,
            );
            this.showInspectMessage(
              'SECURITY CAMERA ALERT · Motion sensor logged your silhouette (crouch or disable security).',
              4.2,
              true,
            );
          }
          if (this.securityAlertCooldown > 0) this.securityAlertCooldown -= dt;

          // Tick active timed survival holdout mission nodes
          if (this.activeMission) {
            for (const node of this.activeMission.nodes) {
              if (node.active && !node.completed && node.timedRemainingSec && node.timedRemainingSec > 0) {
                node.timedRemainingSec = Math.max(0, node.timedRemainingSec - dt);
                if (node.timedRemainingSec <= 0) {
                  this.completeMissionNode(node);
                  this.audio.playKeypadBeep(this.playerPos, false);
                  this.showInspectMessage(
                    `HOLDOUT SURVIVED · ${node.title} complete — Extraction unsealed!`,
                    5.5,
                    false,
                  );
                }
              }
            }
            refreshMissionActiveStates(this.activeMission);
          }

          // Update & dispose deployed 3D Chemical Flares
          for (let i = this.deployedFlares.length - 1; i >= 0; i--) {
            const fl = this.deployedFlares[i];
            fl.lifeSec -= dt;
            if (fl.lifeSec <= 0) {
              this.scene.remove(fl.mesh);
              this.scene.remove(fl.light);
              fl.mesh.geometry.dispose();
              (fl.mesh.material as THREE.Material).dispose();
              this.deployedFlares.splice(i, 1);
            } else {
              const fade = Math.min(1, fl.lifeSec / 6);
              fl.light.intensity = (12 + Math.sin(this.elapsed * 22 + i) * 1.8) * fade;
            }
          }

          // Survival Hazards: Submerged Oxygen Depletion (Poolrooms/Cavern/Flooded Blueprint), Degraded Ventilation & Cold Exposure
          const hazard = this.world.getHazardAt(this.playerPos.x, this.playerPos.z);
          this.inSubmergedHazard = hazard.submerged;
          this.inColdHazard = hazard.cold;
          const isObserver = GAME_MODE_DEFINITIONS[this.gameMode].observerSafe;
          if (!isObserver && (hazard.submerged || this.envSim.airQualityPct < 42)) {
            const drainRate = hazard.submerged ? 6.5 : 2.1;
            this.oxygenPct = Math.max(0, this.oxygenPct - dt * drainRate);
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

          // Part 2: 12-Layer Autonomous Predator AI Intelligence & Contextual World Director Tick
          const ep = this.anomalies.getEntityWorldPos();
          const pcx = Math.round(this.playerPos.x / CELL_SIZE);
          const pcz = Math.round(this.playerPos.z / CELL_SIZE);
          const ecx = Math.round(ep.x / CELL_SIZE);
          const ecz = Math.round(ep.z / CELL_SIZE);
          const toEntityX = ep.x - this.playerPos.x;
          const toEntityZ = ep.z - this.playerPos.z;
          const toLen = Math.hypot(toEntityX, toEntityZ) || 1;
          const lookDot = (_forward.x * toEntityX + _forward.z * toEntityZ) / toLen;
          const crouchNow = this.isCrouching || this.keys.has('ControlLeft');
          this.aiWorldSnapshotAccumSec += dt;
          if (!this.aiEnvironmentSnapshot || this.aiWorldSnapshotAccumSec >= 0.1) {
            this.aiWorldSnapshotAccumSec %= 0.1;
            this.aiEnvironmentSnapshot = this.envSim.getSnapshot();

            // Dynamic obstacles and barricade topology are consumed by the Predator navmesh
            // at 2.5 Hz. A 10 Hz snapshot is fresh enough and avoids per-frame allocations.
            this.barricadedDoorScratch.clear();
            for (const bId of this.envSim.barricadedDoors) {
              this.barricadedDoorScratch.add(bId);
            }
            this.dynamicObstacleScratch.length = 0;
            for (const cart of this.world.carts.values()) {
              this.dynamicObstacleScratch.push({
                id: cart.id,
                x: cart.body.position.x,
                z: cart.body.position.z,
                radiusM: 0.72,
                massKg: cart.body.massKg,
                kind: 'shopping_cart',
              });
            }

            // Visibility is checked on the same 10 Hz cadence as Predator perception.
            this.cachedEntityHasLos = this.world.hasLineOfSight(
              ep.x,
              ep.z,
              this.playerPos.x,
              this.playerPos.z,
              Math.min(this.footY, ep.y),
            );
          }
          const envSnap = this.aiEnvironmentSnapshot!;
          const barricadedCellSet = this.barricadedDoorScratch;
          const dynamicObstacles = this.dynamicObstacleScratch;
          const entityHasRealLos = this.cachedEntityHasLos;
          this.anomalies.lastEnemyHasLos = entityHasRealLos;

          // Portable map discovery is a 2 Hz task, not a per-render-frame task.
          this.fogMapRefreshAccumSec += dt;
          const fogCellKey = `${pcx},${pcz}`;
          if (fogCellKey !== this.lastFogMapCellKey || this.fogMapRefreshAccumSec >= 0.5) {
            this.fogMapRefreshAccumSec = 0;
            this.lastFogMapCellKey = fogCellKey;
            this.updateFogOfWarMap(pcx, pcz, activeBiome);
          }
          // Seed mission tape entry when a new mission starts.
          if (this.activeMission && this.activeMission.id !== this.lastTrackedMissionId) {
            this.lastTrackedMissionId = this.activeMission.id;
            this.exploredRooms.clear();
            this.updateFogOfWarMap(pcx, pcz, activeBiome);
            this.pushRecorderTape(
              `brief_${this.activeMission.id}`,
              `MISSION BRIEF · ${this.activeMission.title}`,
              'mission',
              this.activeMission.narrativeContext,
              this.activeMission.extractionMethod,
            );
          }

          // Runtime Mission Modifier Systemic Effects (unreliable electricity, unusual predator activity, increased noise)
          if (this.activeMission?.modifiers && this.activeMission.modifiers.length > 0 && !isObserver) {
            this.modifierPulseTimer -= dt;
            if (this.modifierPulseTimer <= 0) {
              this.modifierPulseTimer = 18 + Math.random() * 10;
              const modIds = new Set(this.activeMission.modifiers.map((m) => m.id));
              if (modIds.has('unreliable_electricity') && this.envSim.powerOnline) {
                this.lighting.triggerLocalizedBlackout(this.elapsed, 2.8);
                this.audio.playSpatialStinger(this.playerPos, 'flicker');
              }
              if (modIds.has('unusual_predator_activity')) {
                this.anomalies.intelligence.influenceEnergy = Math.min(
                  100,
                  this.anomalies.intelligence.influenceEnergy + 10,
                );
              }
            }
          }

          const aiCadence = consumeCadence(this.predatorAiTickAccumSec, dt, 0.1);
          this.predatorAiTickAccumSec = aiCadence.remainderSec;
          let freshAiTick: PredatorTickOutput | null = null;
          if (!this.cachedPredatorTick || aiCadence.ready) {
            // The first tick initializes immediately; subsequent decisions stay on a 10 Hz budget.
            const aiDt = aiCadence.ready ? aiCadence.deltaSec : dt;
            if (!aiCadence.ready) this.predatorAiTickAccumSec = 0;
            freshAiTick = this.anomalies.intelligence.update({
              dt: aiDt,
            elapsed: this.elapsed,
            playerX: this.playerPos.x,
            playerY: this.footY,
            playerZ: this.playerPos.z,
            playerCellX: pcx,
            playerCellZ: pcz,
            playerFloor: this.footY > 2.0 ? 2 : 1,
            playerSpeed: this.lastMoveSpeed,
            playerSprinting: this.lastSprinting,
            playerCrouching: crouchNow,
            playerHiding: this.isHiding,
            playerVisibility01: this.visibilityPct / 100,
            playerFlashlightOn: effectiveFlashlightOn,
            playerBatteryPct: this.battery,
            playerStaminaPct: this.stamina,
            playerLookAtEntityDot: lookDot,
            entityX: ep.x,
            entityY: ep.y,
            entityZ: ep.z,
            entityYaw: this.anomalies.getEntityYaw(),
            entityCellX: ecx,
            entityCellZ: ecz,
            entityFloor: this.anomalies.getEntityFloor() + 1,
            entityHasLos: entityHasRealLos,
            biome: activeBiome,
            pw: this.anomalies.brain.pw,
            observerMode: isObserver,
            envSystems: envSnap,
            activeMission: this.activeMission,
            activeBlueprint: this.activeBlueprint,
            barricadedDoors: barricadedCellSet,
            dynamicObstacles,
            getOpenNeighbors: (cx, cz) => this.world.getOpenNeighbors(cx, cz),
            countWallsBetween: (x1, z1, x2, z2) => this.world.countWallsBetween(x1, z1, x2, z2),
            cellSize: CELL_SIZE,
            });
            this.cachedPredatorTick = freshAiTick;
          }
          const aiTick = this.cachedPredatorTick!;


          // Log confirmed sightings & escapes to the Predator Encounter Journal
          if (
            this.anomalies.intelligence.hasConfirmedSighting &&
            this.elapsed - this.lastEncounterLoggedAt > 18
          ) {
            this.lastEncounterLoggedAt = this.elapsed;
            this.logEncounter(
              activeBiome,
              this.anomalies.intelligence.fsmState === 'HUNTING' ? 'ambushed' : 'observed',
              `${this.anomalies.intelligence.getPersonalityLabel()} spotted subject in ${this.anomalies.intelligence.fsmState} stance`,
            );
          }

          // Drive continuous wall-respecting multi-floor A* locomotion & 12-state animation blending
          this.anomalies.applyIntelligenceLocomotion(
            dt,
            this.elapsed,
            aiTick,
            this.playerPos,
            this.world,
            this.audio,
          );

          // Sync deliberate silence ducking for atmospheric contrast
          this.audio.setSilenceDucking(this.anomalies.intelligence.director.stage === 'SILENCE');

          // Execute Constrained Predator Environmental Manipulation Actions
          const manip = freshAiTick?.manipulation;
          if (manip && manip.kind !== 'none' && !isObserver) {
            const mPos = this.manipulationPosition.set(manip.cellX * CELL_SIZE, this.footY + 1.2, manip.cellZ * CELL_SIZE);
            const mWalls = this.world.countWallsBetween(this.playerPos.x, this.playerPos.z, mPos.x, mPos.z);
            if (manip.kind === 'localized_blackout') {
              this.lighting.triggerLocalizedBlackout(this.elapsed, 4.8);
              this.audio.playSpatialStinger(mPos, 'flicker');
              this.anomalies.pushThought(this.elapsed, 'autonomous', 'Predator Cut Sector Power', manip.reason, manip.cellX, manip.cellZ);
            } else if (manip.kind === 'close_door') {
              this.audio.playOccludedSpatialCue(mPos, 'heavy_door', mWalls);
              this.anomalies.pushThought(this.elapsed, 'autonomous', 'Predator Slammed Doorway', manip.reason, manip.cellX, manip.cellZ);
            } else if (manip.kind === 'trigger_machinery') {
              this.audio.playOccludedSpatialCue(mPos, 'machinery', mWalls);
              this.anomalies.pushThought(this.elapsed, 'autonomous', 'Predator Activated Machinery', manip.reason, manip.cellX, manip.cellZ);
            } else if (manip.kind === 'mimic_sound') {
              this.audio.playOccludedSpatialCue(mPos, 'mimic_step', mWalls);
              this.anomalies.pushThought(this.elapsed, 'autonomous', 'Predator Audio Mimicry', manip.reason, manip.cellX, manip.cellZ);
            } else if (manip.kind === 'trip_security') {
              this.audio.playKeypadBeep(mPos, false);
              this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.22);
              this.anomalies.pushThought(this.elapsed, 'autonomous', 'Predator Tripped Security', manip.reason, manip.cellX, manip.cellZ);
            } else if (manip.kind === 'shift_corridor') {
              this.anomalies.nonEuclidean.recordMutation(this.elapsed, manip.cellX, manip.cellZ, activeBiome, 'corridor_elongate', manip.reason);
              this.audio.playOccludedSpatialCue(mPos, 'creak', Math.max(1, mWalls));
              this.anomalies.pushThought(this.elapsed, 'mutation', 'Architect Shifted Corridor', manip.reason, manip.cellX, manip.cellZ);
            }
          }

          // Execute Contextual Autonomous World Director Events (Visual / Audio / Architectural / Entity)
          const dirCmd = freshAiTick?.directorCommand;
          if (dirCmd && dirCmd.kind !== 'none' && !isObserver) {
            const cuePos = this.directorCuePosition.set(
              dirCmd.targetCellX * CELL_SIZE,
              this.footY + 1.4,
              dirCmd.targetCellZ * CELL_SIZE,
            );
            const wallsBetween = this.world.countWallsBetween(this.playerPos.x, this.playerPos.z, cuePos.x, cuePos.z);

            if (dirCmd.kind === 'visual_optical_glitch' || dirCmd.kind === 'visual_room_alteration') {
              this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.28);
              this.audio.playSpatialStinger(cuePos, 'flicker');
            } else if (dirCmd.kind === 'visual_silhouette' || dirCmd.kind === 'visual_shadow_sweep') {
              this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.34);
              this.audio.playSpatialStinger(cuePos, 'silhouette');
            } else if (dirCmd.kind === 'audio_distant_footsteps' || dirCmd.kind === 'audio_mimic_decoy') {
              this.audio.playOccludedSpatialCue(cuePos, 'mimic_step', Math.max(1, wallsBetween));
            } else if (dirCmd.kind === 'audio_distant_voice') {
              this.audio.playOccludedSpatialCue(cuePos, 'creak', wallsBetween);
            } else if (dirCmd.kind === 'audio_pa_announcement') {
              this.audio.playOccludedSpatialCue(cuePos, 'pa_chime', Math.min(2, wallsBetween));
              const paLine =
                dirCmd.announceText ??
                this.anomalies.localLlm.generateCrypticAnnouncement(activeBiome, this.activeMission, envSnap);
              this.showInspectMessage(`PA INTERCOM · "${paLine}"`, 4.8, false);
              this.pushRecorderTape(
                `pa_${Math.floor(this.elapsed)}`,
                `INTERCOM CAPTURE · ${activeBiome.toUpperCase()}`,
                'environment',
                paLine,
              );
            } else if (dirCmd.kind === 'audio_environmental_knock') {
              this.audio.playOccludedSpatialCue(cuePos, 'knock', Math.max(1, wallsBetween));
            } else if (dirCmd.kind === 'audio_machinery_surge') {
              this.audio.playOccludedSpatialCue(cuePos, 'machinery', wallsBetween);
            } else if (dirCmd.kind === 'arch_door_state_shift') {
              this.audio.playOccludedSpatialCue(cuePos, 'heavy_door', Math.max(1, wallsBetween));
              this.anomalies.nonEuclidean.recordMutation(this.elapsed, dirCmd.targetCellX, dirCmd.targetCellZ, activeBiome, 'topology_shift', dirCmd.reason);
            } else if (dirCmd.kind === 'arch_corridor_mutation' || dirCmd.kind === 'arch_revisited_loop') {
              this.anomalies.nonEuclidean.recordMutation(this.elapsed, dirCmd.targetCellX, dirCmd.targetCellZ, activeBiome, 'corridor_elongate', dirCmd.reason);
              this.audio.playLayoutShiftGroan(cuePos);
            } else if (dirCmd.kind === 'arch_gravity_pulse') {
              this.anomalies.nonEuclidean.triggerManualGravityInversion(8.5, this.elapsed, pcx, pcz, activeBiome);
              this.audio.playLayoutShiftGroan(this.playerPos);
            } else if (dirCmd.kind === 'entity_blackout_pressure') {
              this.lighting.triggerLocalizedBlackout(this.elapsed, 4.2);
              this.audio.playSpatialStinger(this.playerPos, 'flicker');
            } else if (dirCmd.kind === 'entity_distant_observe' || dirCmd.kind === 'entity_ambush_intercept') {
              this.anomalies.spawnStalkerSighting(this.elapsed, this.playerPos, this.footY, _forward, this.world, this.audio, false);
            } else if (dirCmd.kind === 'entity_shadow_flank') {
              this.audio.playStalkerCue(cuePos, true);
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
          const blackoutNow =
            this.anomalies.blackoutActive || (Boolean(this.activeMission) && !this.envSim.powerOnline);
          const presetProfile =
            this.settings.graphicsQuality !== 'custom'
              ? GRAPHICS_PRESET_PROFILES[this.settings.graphicsQuality]
              : GRAPHICS_PRESET_PROFILES.high;
          const targetExposure =
            presetProfile.exposure * (blackoutNow && !effectiveFlashlightOn ? 1.14 : effectiveFlashlightOn ? 1.0 : 1.05);
          this.currentExposure = THREE.MathUtils.damp(this.currentExposure, targetExposure, 2.2, dt);
          this.renderer.toneMappingExposure = this.currentExposure;

          const entityPos = this.anomalies.getEntityWorldPos();
          const entityDist = this.playerPos.distanceTo(entityPos);
          const proximity01 = THREE.MathUtils.clamp(1 - entityDist / 26, 0, 1);
          this.audio.setPredatorProximity(
            this.anomalies.beingChased ? Math.max(0.75, proximity01) : proximity01 * 0.85,
          );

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
            blackoutNow,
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

          this.renderer.toneMapping = THREE.NoToneMapping;
          this.renderer.toneMappingExposure = 1.0;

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

          if (this.aiPovMode === 'entity_eyes') {
            this.anomalies.setStalkerMeshVisibleForPov(true);
          }
          this.renderPSXConsoleFeed(this.aiPovCamera, povX, povY, povW, povH);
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
            this.renderPSXConsoleFeed(this.camera, subX, subY, subW, subH);
            this.camera.aspect = prevAspect;
            this.camera.updateProjectionMatrix();
          }

          this.renderer.setScissorTest(false);
          this.renderer.setViewport(0, 0, cw, ch);
          this.renderer.setClearColor(prevClearColor, prevClearAlpha);
        } else if (this.vhsPass && this.composer) {
          // Full-resolution SSAO + HDR bloom + ACES filmic output + anomaly optics
          this.renderer.toneMapping = THREE.NoToneMapping;
          this.vhsPass.uniforms.uTime.value = this.elapsed;
          this.vhsPass.uniforms.uGlitch.value = this.anomalies.glitchPulse;
          this.vhsPass.uniforms.uFracture.value = this.anomalies.fracturePulse;
          this.vhsPass.uniforms.uCrimson.value = this.anomalies.crimsonIntensity;
          this.composer.render();
        } else {
          this.renderer.toneMapping = THREE.NoToneMapping;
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

    this.frameId = requestAnimationFrame(tick);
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

    this.clearDeployedFlares();
    this.pushArms.dispose();
    this.joltDebris.dispose();
    this.anomalies.dispose();
    this.lighting.dispose();
    this.world.dispose();
    this.mats.dispose();
    this.audio.dispose();
    this.composer?.dispose();
    this.consoleViewTarget.dispose();
    this.consoleViewQuad.geometry.dispose();
    this.consoleViewMaterial.dispose();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
