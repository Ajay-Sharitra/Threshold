import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import {
  AiMindTelemetry,
  AiOverrideCommand,
  BiomeType,
  EngineSettings,
  HudSnapshot,
  InteractableItem,
  VhsPreset,
} from './types';
import { createMaterialLibrary, MaterialLibrary } from './textures';
import { CELL_SIZE, InfiniteLiminalWorld } from './worldGenerator';
import { AtmosphericLightingRig } from './lighting';
import { VhsCamcorderShader } from './vhsShader';
import { LiminalSpatialAudio } from './spatialAudio';
import { AnomalyDirector } from './anomalySystem';

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDir = new THREE.Vector3();
const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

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

export class LiminalEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;
  private readonly onAutoWalkChange: (active: boolean) => void;
  private readonly onOpenIntakeTerminal?: () => void;
  private inputPaused = false;

  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly composer: EffectComposer | null;
  private readonly bloomPass: UnrealBloomPass | null;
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

  // First-person kinematics (with multi-floor Mall elevation support)
  private readonly playerPos = new THREE.Vector3(0, EYE_HEIGHT, 2.2);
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
  private currentInteractable: InteractableItem | null = null;
  private inspectMessage: string | null = null;
  private inspectIsTrauma = false;
  private inspectMessageUntil = 0;
  private readonly comfortPropUseCount = new Map<BiomeType, number>();
  private lastSprinting = false;

  // Real-time 3D Threshold Door swing-open animation state
  private activeDoorTransition: {
    doorPivot?: THREE.Group;
    targetBiome: BiomeType;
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
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.onHudUpdate = onHudUpdate;
    this.onAutoWalkChange = onAutoWalkChange;
    this.onOpenIntakeTerminal = onOpenIntakeTerminal;

    this.isSoftwareGl = detectSoftwareWebGL();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2),
    );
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
        `I built ${spec.name} out of your mistakes. You are not leaving.`,
        this.elapsed,
        { harsh: true, forceInterrupt: true },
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

    // Every run opens cleanly from the beginning in quiet humming Level 0 Backrooms
    // (the AI silently carries over learned neural weights & movement patterns until Phase 1+ awakening).

    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      // Restrained dark gritty bloom (only true bulbs/beacons glow — ZERO harsh tile glare!)
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.floor(width / 2), Math.floor(height / 2)),
        0.24,
        0.42,
        0.92,
      );
      this.composer.addPass(this.bloomPass);

      this.vhsPass = new ShaderPass(VhsCamcorderShader);
      this.vhsPass.uniforms.uIntensity.value = presetToIntensity(initialSettings.vhsPreset);
      this.vhsPass.uniforms.uResolution.value.set(width, height);
      this.composer.addPass(this.vhsPass);

      this.renderer.compile(this.scene, this.camera);
    } else {
      this.composer = null;
      this.bloomPass = null;
      this.vhsPass = null;
    }

    this.bindEvents();
    this.emitHud();
    this.startLoop();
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
    const prevBiome = this.settings.biomePreference;
    this.settings = { ...next };

    if (next.biomePreference !== prevBiome) {
      this.footY = 0;
      this.playerPos.y = EYE_HEIGHT;
      this.world.setBiomePreference(next.biomePreference, this.playerPos);
      this.pickNextAutoWaypoint();
      this.emitHud();
    }

    if (this.vhsPass) {
      this.vhsPass.uniforms.uIntensity.value = presetToIntensity(next.vhsPreset);
    }

    if (next.monsterMode !== this.anomalies.monsterMode) {
      this.anomalies.setMonsterMode(next.monsterMode);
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

  public setVisualizerOpen(open: boolean): void {
    this.anomalies.visualizerOpen = open;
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
          'Observer Opened Neural Console (Phase 0)',
          'Remaining silent while listening. Use "Evolve AI" to step through awakening stages immediately.',
        );
      } else {
        const greeting =
          'I can see you staring inside my mind. Go ahead. Click your controls and see who really runs this maze.';
        this.anomalies.lastVoiceLine = greeting;
        this.anomalies.pushThought(
          this.elapsed,
          'challenge',
          'Observer Detected In Neural Console',
          'Auto-walk engaged. Preparing override countermeasures.',
        );
        this.anomalies.voice.speakWhisper(greeting, this.elapsed, {
          harsh: true,
          forceInterrupt: true,
        });
        this.showInspectMessage(greeting, 5.8, true);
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
    if (this.activeDoorTransition || !this.currentInteractable) return;

    const item = this.currentInteractable;
    if (item.kind === 'intake_terminal') {
      this.setInputPaused(true);
      this.audio.playSpatialStinger(item.position, 'flicker');
      this.onOpenIntakeTerminal?.();
      return;
    }

    if (item.kind === 'portal' && item.targetBiome) {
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
      this.anomalies.voice.speakWhisper(text, this.elapsed, {
        harsh: isTraumaSlip,
        forceInterrupt: true,
      });

      if (isTraumaSlip) {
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
    this.anomalies.voice.speakWhisper(item.inspectText, this.elapsed, {
      harsh: false,
      forceInterrupt: true,
    });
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
    this.anomalies.glitchPulse = 0.48;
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
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.floor(width / 2), Math.floor(height / 2));
    }
    if (this.vhsPass) {
      this.vhsPass.uniforms.uResolution.value.set(width, height);
    }
  };

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.inputPaused) return;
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
    if (e.button !== 0) return;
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
    if (this.pointerLocked) {
      const sensitivity = 0.0021;
      this.targetYaw -= e.movementX * sensitivity;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - e.movementY * sensitivity,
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
      this.targetYaw -= dx * 0.004;
      this.targetPitch = THREE.MathUtils.clamp(
        this.targetPitch - dy * 0.004,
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

      sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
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
      }
      this.lastBobSin = curSin;
    }

    const bobAmp = Math.min(1, moveSpeed / 3.2) * (sprinting ? 0.056 : 0.036);
    const idleBreath = Math.sin(this.elapsed * 1.45) * 0.011;

    const shake = this.anomalies.cameraShake;
    const shakeX = shake > 0.002 ? Math.sin(this.elapsed * 53) * shake * 0.16 : 0;
    const shakeY = shake > 0.002 ? Math.cos(this.elapsed * 47) * shake * 0.16 : 0;

    const camY = this.footY + EYE_HEIGHT + Math.sin(this.bobPhase) * bobAmp + idleBreath + shakeY;

    const swayRoll = Math.cos(this.bobPhase * 0.5) * bobAmp * 0.3;
    this.roll = THREE.MathUtils.damp(
      this.roll,
      this.anomalies.cameraRollTarget + swayRoll,
      3.8,
      dt,
    );

    this.camera.position.set(this.playerPos.x + shakeX, camY, this.playerPos.z);
    _euler.set(this.pitch + shakeY * 0.15, this.yaw, this.roll, 'YXZ');
    this.camera.quaternion.setFromEuler(_euler);

    const targetFov = BASE_FOV + this.anomalies.fovOffsetTarget + (sprinting ? 4.5 : 0);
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

    this.onHudUpdate({
      biomeLabel: this.world.getBiomeDisplayName(biomeType),
      biomeType,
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
      playerName: this.anomalies.identity.rawName,
      nameRevealed: this.anomalies.identity.revealed,
      hudHijackText: this.anomalies.hudHijackText,
      activeAnomalyLabel: this.anomalies.active?.label ?? null,
      interactionPrompt: this.currentInteractable?.prompt ?? null,
      inspectMessage: activeMessage,
      inspectIsTrauma: Boolean(activeMessage && this.inspectIsTrauma),
      tapeSeconds: Math.floor(this.elapsed),
      pointerLocked: this.pointerLocked,
      webglFailed: this.contextLost,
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
      const dt = Math.min(0.08, Math.max(0.001, (now - this.lastTimestamp) / 1000));
      this.lastTimestamp = now;
      this.elapsed += dt;

      if (!this.contextLost) {
        const currentCell = this.world.getCellAtWorld(this.playerPos.x, this.playerPos.z);
        const currentBiome = currentCell?.biome ?? 'backrooms';

        // Animate smooth 3D Threshold Door swing-open & seamless stride into destination world!
        if (this.activeDoorTransition) {
          const tr = this.activeDoorTransition;
          tr.progress = Math.min(1, tr.progress + dt / tr.duration);
          // Smooth cubic ease-out swing of the solid paneled door (0 -> 108 degrees open!)
          const swingEase = 1 - Math.pow(1 - Math.min(1, tr.progress * 1.25), 3);
          if (tr.doorPivot) {
            tr.doorPivot.rotation.y = swingEase * (Math.PI * 0.6);
          }
          // Gently face & step forward toward the opening doorway as the other world is revealed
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
            const doorVoice = 'That door behind you is already gone. You walked straight into another trap.';
            this.anomalies.voice.speakWhisper(doorVoice, this.elapsed, {
              harsh: true,
              forceInterrupt: true,
            });
            this.showInspectMessage(
              `Stepped through the shifting door into ${this.world.getBiomeDisplayName(actualBiome)}. The door behind you now leads somewhere else.`,
              5.8,
              true,
            );
            this.pickNextAutoWaypoint();
            this.activeDoorTransition = null;
            this.emitHud();
          }
        } else {
          this.updateMovement(dt, currentBiome);
          this.world.updateAround(this.playerPos);

          // Check if player walked all the way through a 24m Dark Transition Corridor into a new level!
          const tunnelWarp = this.world.checkTransitionTunnelArrival(this.playerPos);
          if (tunnelWarp) {
            this.playerPos.copy(tunnelWarp.dest);
            this.footY = 0;
            this.playerPos.y = EYE_HEIGHT;
            this.velocity.set(0, 0, 0);
            this.anomalies.glitchPulse = 0.35;
            this.audio.playSpatialStinger(tunnelWarp.dest, 'portal');
            this.anomalies.voice.speakWhisper(
              'You kept walking through the dark. You should have turned back.',
              this.elapsed,
              { harsh: true, forceInterrupt: true },
            );
            this.showInspectMessage(
              `Emerged from the dark transition corridor into ${this.world.getBiomeDisplayName(tunnelWarp.actualBiome)}.`,
              5.5,
              true,
            );
            this.pickNextAutoWaypoint();
            this.emitHud();
          }
        }

        // Track room visits & mutate rooms on 2nd+ pass into "NO EXIT / YOU CANNOT ESCAPE"
        const visitInfo = this.world.recordPlayerCell(this.playerPos);
        this.currentVisitCount = visitInfo.visitCount;
        if (visitInfo.justRevisited) {
          this.anomalies.glitchPulse = Math.max(this.anomalies.glitchPulse, 0.35);
          this.audio.playSpatialStinger(this.playerPos, 'creak');
          if (this.anomalies.aiPhase >= 1) {
            const loopLine = 'You already walked through this room. There is no exit.';
            this.anomalies.voice.speakWhisper(loopLine, this.elapsed, {
              harsh: this.anomalies.aiPhase >= 2,
              forceInterrupt: true,
            });
            this.showInspectMessage(loopLine, 5.2, true);
          }
          this.emitHud();
        }

        // Feed full player telemetry (Pw, Lw, path heatmap, camera paranoia checks) to Predator Brain!
        const activeBiome = visitInfo.cell?.biome ?? currentBiome;
        this.anomalies.observePlayer(
          dt,
          activeBiome,
          this.playerPos,
          visitInfo.cell?.cx ?? Math.round(this.playerPos.x / CELL_SIZE),
          visitInfo.cell?.cz ?? Math.round(this.playerPos.z / CELL_SIZE),
          this.lastMoveSpeed,
          this.lastSprinting,
          this.settings.flashlightOn,
          this.yaw,
          visitInfo.justRevisited,
          this.world,
        );

        this.camera.getWorldDirection(_forward);

        // Animate Backrooms shrinking/distortion, shifting rooms, and tracking mannequins/bunnies
        this.world.animateWorld(dt, this.elapsed, this.playerPos, _forward);

        // Find nearest interactable prop or World-Threshold Portal Door in front of player
        this.currentInteractable = this.world.findNearestInteractable(this.playerPos, _forward, 3.6);

        // Silent background non-Euclidean layout rearrangement behind the player (only once AI awakens past Phase 0!)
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
          this.settings.flashlightOn,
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

        if (this.vhsPass && this.composer) {
          this.vhsPass.uniforms.uTime.value = this.elapsed;
          this.vhsPass.uniforms.uGlitch.value = this.anomalies.glitchPulse;
          this.composer.render();
        } else {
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
