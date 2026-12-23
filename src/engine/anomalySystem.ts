import * as THREE from 'three';
import {
  ActiveAnomaly,
  AiDirectorDecision,
  AiEvolutionPhase,
  AiMindTelemetry,
  AiOverrideCommand,
  AiPovCameraMode,
  AiThoughtEvent,
  AnomalyType,
  BiomeType,
  MemoryArtifact,
  MonsterMode,
  PredatorAnimationState,
  SynthesizedLevelBlueprint,
} from './types';
import { CELL_SIZE, InfiniteLiminalWorld } from './worldGenerator';
import { MaterialLibrary } from './textures';
import {
  buildCreepyMannequin,
  buildCrtTelevision,
  buildEmergencyBeacon,
  buildNameWallGraffiti,
  buildPursuerEntity,
  createPropGeometryCache,
  PropGeometryCache,
} from './props';
import { LiminalSpatialAudio } from './spatialAudio';
import { PredatorBrain } from './predatorBrain';
import { PredictedTrajectory, PredatorNeuralNet } from './predatorNeuralNet';
import { NegativeWhisperVoice } from './whisperVoice';
import { PlayerIdentityProfiler } from './playerIdentity';
import { MemoryArtifactAgent } from './memoryArtifactAgent';
import { InbuiltHorrorLlm } from './localHorrorLlm';
import { PredatorIntelligenceCore, PredatorTickOutput } from './predatorIntelligence';
import { PredatorBodyLanguageAnimator } from './predatorAnimator';
import { NonEuclideanController } from './architectureModules';

const ANOMALY_LABELS: Record<AnomalyType, string> = {
  stalker_sighting: 'PRESENCE DETECTED',
  crimson_alarm: 'LOCKDOWN ALARM · CONTAINMENT BREACH',
  mannequin_ambush: 'WEEPING MANNEQUINS · DO NOT BLINK',
  spatial_crush: 'SPATIAL COLLAPSE · WALLS CLOSING IN',
  memory_corruption: 'LOOP CORRUPTION · NO EXIT',
};

const ENV_ANOMALY_CYCLE: AnomalyType[] = [
  'crimson_alarm',
  'mannequin_ambush',
  'spatial_crush',
  'memory_corruption',
];

/**
 * Predator Watch Distances (`enem_AI.md` Rule #1: "Always, Atleast 10 meters away from the player
 * and the player rarely notices you"):
 * Starts far down the hall (26m) and tightens progressively down to 10.6m — NEVER spawns in your face!
 */
const PREDATOR_WATCH_DISTANCES = [26.0, 21.5, 17.5, 14.5, 12.2, 10.6];
const MIN_PREDATOR_WATCH_DIST = 10.2;

type PredatorEntityState = 'hidden' | 'observing' | 'fleeing';

const _dir = new THREE.Vector3();
const _toStalker = new THREE.Vector3();
const _toPlayer = new THREE.Vector3();
const _probe = new THREE.Vector3();
const _fleeDir = new THREE.Vector3();

/**
 * Wolf-Predator Psychological AI + Environmental Liminal Anomalies (`enem_AI.md`):
 * - Always watches from at least 10m away (`>= 10.5m`, up to `26m`) down open halls/corridors.
 * - Looking directly at the Predator holds it visible for 3.0 seconds, then it vanishes.
 * - Can spawn far behind the player with a haunting eerie musical cue so they turn around.
 * - APPROACH & FLEE RULE: When the player approaches the Predator, it either vanishes OR turns
 *   and flees rapidly in the opposite direction — and THE INSTANT it breaks the player's line
 *   of sight while being chased, it vanishes cleanly into empty air!
 * - PHANTOM ATTACK FEINT: Never kills/attacks the player directly; instead makes them FEEL
 *   attacked (rushing footsteps & cold breath right behind their neck, sudden light dip, silence).
 * - Driven by `PredatorBrain` (`Pw` action weights, `Lw` level weights, 2-minute comfort-zone
 *   infiltration & smooth Sigmoid erosion, plus persistent cross-playthrough memory).
 */
export class AnomalyDirector {
  public active: ActiveAnomaly | null = null;
  public witnessedCount = 0;
  public glitchPulse = 0;
  public fracturePulse = 0;
  public crimsonIntensity = 0;
  public cameraShake = 0;
  public cameraRollTarget = 0;
  public fovOffsetTarget = 0;
  public blackoutActive = false;
  public beingChased = false;
  public dread01 = 0.08;

  // GOD MODE: Unchained Autonomous AI Overdrive state
  public godMode = true;
  public chaosLevel01 = 0.35;
  public directorStatus = 'AUTONOMOUS READY';
  public activeDoctrine = 'ADAPTIVE PREDATION';
  private crimsonLockdownUntil = 0;
  private gravityTiltUntil = 0;
  private gravityTiltTargetRad = 0;
  private mirrorStalkerUntil = 0;
  private mirrorStalkerAnchor = new THREE.Vector3();
  private mirrorStalkerLastPlayerX = 0;
  private mirrorStalkerLastPlayerZ = 0;
  private nextGodModeChaosAt = 24.0;
  public readonly recentDirectorActions: string[] = [];

  // 4-Stage Progressive AI Awakening:
  public aiPhase: AiEvolutionPhase = 0;
  public aiIntelligence01 = 0;
  private manualPhaseBoost = 0;

  public monsterMode: MonsterMode = 'stalking';
  public readonly brain: PredatorBrain;
  public readonly neuralNet: PredatorNeuralNet;
  public readonly voice: NegativeWhisperVoice;
  public readonly identity: PlayerIdentityProfiler;
  public readonly memoryVault: MemoryArtifactAgent;
  private readonly bodyAnimator = new PredatorBodyLanguageAnimator();
  public readonly localLlm: InbuiltHorrorLlm;
  public lastPrediction: PredictedTrajectory | null = null;
  public lastFps = 60;
  public lastRenderScalePct = 100;

  // Automatic Name Reveal + 3D Wall Graffiti + VHS HUD 4th-Wall Hijack
  public hudHijackText: string | null = null;
  public hudHijackUntil = 0;
  public activeProjectedFile: string | null = null;
  private pendingRevealAt = -1;
  private graffitiHideAt = 0;
  private readonly nameGraffitiMesh: THREE.Mesh;
  private readonly graffitiLight: THREE.PointLight;

  // 3D Memory Artifact Wall Projector (Projects user images, code/text excerpts & file dossiers onto corridor walls!)
  private readonly memoryFrameGroup: THREE.Group;
  private readonly memoryScreenMat: THREE.MeshStandardMaterial;
  private readonly memoryFrameLight: THREE.PointLight;
  private memoryFrameTexture: THREE.CanvasTexture | null = null;
  private memoryFrameHideAt = 0;
  private nextArtifactUnearthAt = 24.0;
  private unearthingBusy = false;

  // Online RNN sampling, continuous negative voice whispers & active spatial disorientation timers
  private neuralSampleTimer = 0;
  private prevSamplePos = new THREE.Vector3();
  private prevSampleYaw = 0;
  private hasPrevSamplePos = false;
  private nextDisorientationAt = 32.0;
  private nextWhisperAt = 16.0;
  private lastSprintingState = false;
  private lastFlashlightState = true;
  private lastJustRevisited = false;
  private currentBiomeDwellSec = 0;
  private lastObservedBiome: BiomeType = 'backrooms';

  // Predator Entity State Machine (Hidden -> Observing >= 10m -> Fleeing & LOS-Break Vanish!)
  private entityState: PredatorEntityState = 'hidden';
  private stalkerSpawnedAt = 0;
  private stalkerGazeSeconds = 0;
  private stalkerSightingCount = 0;
  private stalkerBehindSpawn = false;
  private initialDistOnSpot = 24;
  private fleeStartedAt = 0;
  private nextStalkerSpawnAt = 24.0;
  private nextFeintAt = 48.0;
  private readonly stalkerPos = new THREE.Vector3();
  private entityYaw = 0;
  private entityFloor = 0;
  private entitySpeedMps = 0;
  private animCyclePhase = 0;
  private activeAnimationState: PredatorAnimationState = 'idle';
  private lastStepAudioAt = 0;

  // Supercharged Autonomous Executive AI + Visualizer Telemetry & Override Resistance
  public autonomyLevel = 84; // 0..100 — AI actively fights to push this back toward 92+!
  public visualizerOpen = false;
  public activeStrategy = 'SILENT ACOUSTIC LISTENING';
  public lastVoiceLine: string | null = null;
  public overridesAttempted = 0;
  public overridesResisted = 0;
  public readonly enemyTargetPos = new THREE.Vector3(0, 0, -16);
  public readonly enemyTrail: Array<{ x: number; z: number }> = [];
  public readonly playerTrail: Array<{ x: number; z: number }> = [];
  public readonly thoughtLog: AiThoughtEvent[] = [];
  private thoughtSeq = 1;
  private nextAutonomousActAt = 18.0;
  private autonomyCreepTimer = 0;
  private trailSampleTimer = 0;
  private voiceSuppressedUntil = 0;
  private manualBlackoutUntil = 0;
  public lastEnemyHasLos = false;
  private readonly povEyePos = new THREE.Vector3();
  private readonly povLookAt = new THREE.Vector3();
  private stalkerSavedVis = false;

  private nextEnvAnomalyAt = 78;
  private cycleIndex = 0;

  private readonly geo: PropGeometryCache;
  private readonly mats: MaterialLibrary;

  private readonly stalkerLight: THREE.PointLight;
  private readonly eventLight: THREE.PointLight;
  private readonly strobeSpotA: THREE.SpotLight;
  private readonly strobeTargetA: THREE.Object3D;
  private readonly strobeSpotB: THREE.SpotLight;
  private readonly strobeTargetB: THREE.Object3D;

  // The Reference Gas-Mask Restraint Predator Entity + God-Mode Mirror Stalker Doppelganger
  private readonly stalker: THREE.Group;
  private readonly mirrorStalker: THREE.Group;
  private readonly jumpscareStalker: THREE.Group;
  private readonly jumpscareLight: THREE.PointLight;
  private readonly jumpscareAnchor = new THREE.Vector3();
  private jumpscareStartedAt = 0;
  private nextJumpscareAt = 48;
  private jumpscareCount = 0;

  // Environmental Anomaly Props
  private readonly beaconGroup: THREE.Group;
  private readonly ambushMannequins: THREE.Group[] = [];
  private mannequinBlinkTimer = 0;
  private readonly corruptionTv: THREE.Group;

  public onPlayerCaught?: () => void;
  public onStalkerNotice?: (msg: string, isTrauma?: boolean) => void;
  public onPredatorInfiltrate?: (
    targetBiome: BiomeType,
    erosion01: number,
    bleedBiome: BiomeType,
    avoidedBiome: BiomeType | null,
    tauntMessage: string,
  ) => void;
  public onDisorientationPulse?: (yawSlipRad: number, rollRad: number, msg: string) => void;
  public onRequestAutoSynthesize?: (spec: SynthesizedLevelBlueprint, reason: string) => void;
  public onRequestGeminiSynthesize?: (reason: string) => void;
  public onRequestGeminiDirectorPulse?: () => void;

  private readonly extraGeo: THREE.BufferGeometry[] = [];
  private readonly extraMat: THREE.Material[] = [];

  public readonly intelligence: PredatorIntelligenceCore;
  public readonly nonEuclidean: NonEuclideanController;

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.mats = mats;
    this.geo = createPropGeometryCache();
    this.brain = new PredatorBrain();
    this.neuralNet = new PredatorNeuralNet();
    this.voice = new NegativeWhisperVoice();
    this.identity = new PlayerIdentityProfiler();
    this.memoryVault = new MemoryArtifactAgent();
    this.localLlm = new InbuiltHorrorLlm();
    this.intelligence = new PredatorIntelligenceCore();
    this.voice.setPersonality(this.intelligence.personality);
    this.nonEuclidean = new NonEuclideanController();

    this.brain.onInfiltrationEvent = (biome, erosion01, tauntMessage) => {
      const script = this.brain.getTraumaScript(biome);
      if (this.aiPhase >= 1) {
        this.lastVoiceLine = tauntMessage;
        this.voice.speakWhisper(tauntMessage, performance.now() * 0.001, {
          harsh: true,
        });
      }
      this.pushThought(
        performance.now() * 0.001,
        'mutation',
        `Infiltrated ${biome.toUpperCase()}`,
        `Comfort erosion ${Math.round(erosion01 * 100)}% — bleeding ${script.bleedBiome}`,
      );
      this.onPredatorInfiltrate?.(
        biome,
        erosion01,
        script.bleedBiome,
        this.brain.primaryAvoidedBiome,
        tauntMessage,
      );
    };

    this.pushThought(
      0,
      'autonomous',
      'Phase 0 · Silent Acoustic Listening',
      'Dormant inside Level 0 Backrooms. Recording footsteps, turn bias, and hesitation without speaking.',
    );

    // Subtle cold rim light catching the Predator's silver goggle rims & rusted steel chest band afar
    this.stalkerLight = new THREE.PointLight(0xcfe4ff, 0, 12, 1.6);
    scene.add(this.stalkerLight);

    this.eventLight = new THREE.PointLight(0xffffff, 0, 26, 1.5);
    scene.add(this.eventLight);

    this.strobeSpotA = new THREE.SpotLight(0xff1a12, 0, 38, Math.PI * 0.3, 0.45, 1.2);
    this.strobeTargetA = new THREE.Object3D();
    this.strobeSpotB = new THREE.SpotLight(0xff1a12, 0, 38, Math.PI * 0.3, 0.45, 1.2);
    this.strobeTargetB = new THREE.Object3D();
    scene.add(this.strobeSpotA, this.strobeTargetA, this.strobeSpotB, this.strobeTargetB);
    this.strobeSpotA.target = this.strobeTargetA;
    this.strobeSpotB.target = this.strobeTargetB;

    // 1. Reference Gas-Mask Restraint Predator Entity
    this.stalker = buildPursuerEntity(mats, this.geo);
    this.stalker.visible = false;
    scene.add(this.stalker);
    const pGeos = this.stalker.userData.disposableGeos as THREE.BufferGeometry[] | undefined;
    if (pGeos) this.extraGeo.push(...pGeos);
    const pMats = this.stalker.userData.disposableMats as THREE.Material[] | undefined;
    if (pMats) this.extraMat.push(...pMats);

    // 2. Overhead Industrial Alarm Beacons
    this.beaconGroup = new THREE.Group();
    const b1 = buildEmergencyBeacon(mats, this.geo);
    b1.position.set(0, 3.3, -3.5);
    const b2 = buildEmergencyBeacon(mats, this.geo);
    b2.position.set(0, 3.3, 3.5);
    this.beaconGroup.add(b1, b2);
    this.beaconGroup.visible = false;
    scene.add(this.beaconGroup);

    // 3. Weeping Mannequin Ambush Squad
    for (let i = 0; i < 4; i++) {
      const mq = buildCreepyMannequin(mats, this.geo);
      mq.visible = false;
      scene.add(mq);
      this.ambushMannequins.push(mq);
    }

    // 4. Memory Corruption Static CRT TV
    this.corruptionTv = buildCrtTelevision(mats, this.geo);
    this.corruptionTv.visible = false;
    scene.add(this.corruptionTv);

    // 5. Smeared Crimson 3D Corridor Wall Graffiti + Dim Rim Light (for automatic player-name reveal & 4th-wall breaches!)
    this.nameGraffitiMesh = buildNameWallGraffiti(mats, this.geo);
    scene.add(this.nameGraffitiMesh);
    this.graffitiLight = new THREE.PointLight(0xff2820, 0, 7.5, 1.7);
    scene.add(this.graffitiLight);

    // 6. God-Mode Mirror Stalker (elongated doppelganger that mirrors the player's movement in reverse!)
    this.mirrorStalker = buildPursuerEntity(mats, this.geo);
    this.mirrorStalker.scale.set(0.92, 1.18, 0.92);
    this.mirrorStalker.visible = false;
    scene.add(this.mirrorStalker);
    const mirrorGeos = this.mirrorStalker.userData.disposableGeos as THREE.BufferGeometry[] | undefined;
    if (mirrorGeos) this.extraGeo.push(...mirrorGeos);
    const mirrorMats = this.mirrorStalker.userData.disposableMats as THREE.Material[] | undefined;
    if (mirrorMats) this.extraMat.push(...mirrorMats);

    // A separate apparition rig allows brief close-range scares without hijacking
    // the Predator's distant stalking/navigation state machine.
    this.jumpscareStalker = buildPursuerEntity(mats, this.geo);
    this.jumpscareStalker.visible = false;
    scene.add(this.jumpscareStalker);
    const scareGeos = this.jumpscareStalker.userData.disposableGeos as THREE.BufferGeometry[] | undefined;
    if (scareGeos) this.extraGeo.push(...scareGeos);
    const scareMats = this.jumpscareStalker.userData.disposableMats as THREE.Material[] | undefined;
    if (scareMats) this.extraMat.push(...scareMats);
    this.jumpscareLight = new THREE.PointLight(0xffb8a0, 0, 5.2, 2.0);
    scene.add(this.jumpscareLight);

    // 7. 3D Memory Artifact Wall Projection Frame (projects opted-in user photos, text excerpts & file evidence!)
    this.memoryFrameGroup = new THREE.Group();
    const frameSteelMat = new THREE.MeshStandardMaterial({
      color: 0x16181c,
      roughness: 0.42,
      metalness: 0.78,
    });
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xff2c24 });
    const screenMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.08,
      emissive: 0xffffff,
      emissiveIntensity: 0.72,
    });
    this.memoryScreenMat = screenMat;
    this.extraMat.push(frameSteelMat, ledMat, screenMat);

    const backingGeo = new THREE.BoxGeometry(2.52, 1.78, 0.09);
    const screenGeo = new THREE.PlaneGeometry(2.36, 1.62);
    const hoodGeo = new THREE.BoxGeometry(2.56, 0.07, 0.19);
    const ledGeo = new THREE.BoxGeometry(0.14, 0.035, 0.04);
    this.extraGeo.push(backingGeo, screenGeo, hoodGeo, ledGeo);

    const backing = new THREE.Mesh(backingGeo, frameSteelMat);
    backing.position.set(0, 0, -0.05);
    const screen = new THREE.Mesh(screenGeo, screenMat);
    screen.position.set(0, 0, 0.005);
    const topHood = new THREE.Mesh(hoodGeo, frameSteelMat);
    topHood.position.set(0, 0.91, 0.02);
    const botPlaque = new THREE.Mesh(hoodGeo, frameSteelMat);
    botPlaque.position.set(0, -0.91, 0.0);
    const statusLed = new THREE.Mesh(ledGeo, ledMat);
    statusLed.position.set(1.04, 0.91, 0.11);

    this.memoryFrameGroup.add(backing, screen, topHood, botPlaque, statusLed);
    this.memoryFrameGroup.visible = false;
    scene.add(this.memoryFrameGroup);

    this.memoryFrameLight = new THREE.PointLight(0xff4a36, 0, 8.5, 1.6);
    scene.add(this.memoryFrameLight);
  }

  public get adaptedHostileBiome(): BiomeType | null {
    return this.brain.primaryComfortBiome;
  }

  public setPlayerName(
    raw: string,
    source: 'terminal' | 'visualizer',
    elapsed: number,
  ): string | null {
    const clean = this.identity.setPlayerName(raw, source, elapsed);
    if (!clean) return null;

    this.pushThought(
      elapsed,
      'autonomous',
      `Subject Identity Captured: ${clean.toUpperCase()}`,
      source === 'terminal'
        ? 'Player signed the Exit Clearance Terminal. Archiving silently until reveal.'
        : 'Operator name entered in console. Preparing personalized psychological assault.',
    );

    // If AI is already awake (Phase 1+), re-arm automatic reveal in 2.6s; if already revealed, restamp world immediately!
    if (this.identity.revealed) {
      this.mats.stampPlayerIdentity(clean, this.identity.city);
      this.hudHijackText = `FOUND YOU · ${clean.toUpperCase()}`;
      this.hudHijackUntil = elapsed + 6.5;
    } else if (this.aiPhase >= 1) {
      this.pendingRevealAt = elapsed + 2.6;
    }
    return clean;
  }

  /**
   * Executes the dramatic multi-sensory Automatic Player Name Reveal:
   * 1) Live-repaints ALL corrupted signs, chalkboards, directories, CRT TVs & terminal across the 3D world
   * 2) Manifests smeared crimson 3D wall graffiti right down the corridor ahead of the player
   * 3) Hijacks the VHS Camcorder OSD to crimson ("FOUND YOU · [NAME]")
   * 4) Whispers the player's name icy-slow in binaural horror audio & insults them directly!
   */
  public executeNameReveal(
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): string {
    this.identity.revealed = true;
    this.pendingRevealAt = -1;

    const name = this.identity.rawName;
    const city = this.identity.city;
    const localTime = this.identity.getLocalTimeString();

    // 1. Live in-place repaint of every corrupted sign, chalkboard, directory, CRT & wall graffiti
    this.mats.stampPlayerIdentity(name, city);
    this.placeWallGraffitiAhead(elapsed, playerPos, footY, cameraForward, world, 26.0);

    // 3. Hijack top-left / top-right VHS Camcorder HUD for 8.5 seconds
    this.hudHijackText = name
      ? `FOUND YOU · ${name.toUpperCase()}`
      : `WATCHING · ${city.toUpperCase()}`;
    this.hudHijackUntil = elapsed + 8.5;

    // 4. Audio sting, glitch pulse, dread spike, and iconic icy-slow vocal reveal!
    this.glitchPulse = Math.max(this.glitchPulse, 0.62);
    this.cameraShake = Math.max(this.cameraShake, 0.12);
    this.dread01 = Math.min(1, Math.max(this.dread01 + 0.2, 0.56));
    this.voiceSuppressedUntil = 0;

    audio.playStalkerCue(this.nameGraffitiMesh.position, false);
    const revealLine = this.voice.buildNameRevealLine(
      name,
      city,
      localTime,
      this.identity.screenLabel,
      this.identity.osLabel,
    );
    this.lastVoiceLine = revealLine;
    this.activeStrategy = name
      ? `TARGETING ${name.toUpperCase()} PERSONALLY`
      : `EXPOSING ANONYMOUS SUBJECT (${city.toUpperCase()})`;

    this.voice.speakWhisper(revealLine, elapsed, { harsh: true, forceInterrupt: true, critical: true });
    this.onStalkerNotice?.(revealLine, true);
    this.pushThought(
      elapsed,
      'challenge',
      name ? `IDENTITY REVEALED · ${name.toUpperCase()}` : `4TH-WALL REVEAL · ${city.toUpperCase()}`,
      'Hijacked world signage, manifested 3D wall graffiti, and breached camcorder HUD.',
      Math.round(this.nameGraffitiMesh.position.x / CELL_SIZE),
      Math.round(this.nameGraffitiMesh.position.z / CELL_SIZE),
    );

    return revealLine;
  }

  public getPhaseLabel(): string {
    switch (this.aiPhase) {
      case 0:
        return 'PHASE 0 · DORMANT LISTENING';
      case 1:
        return 'PHASE 1 · IMPOSSIBLE GEOMETRY';
      case 2:
        return 'PHASE 2 · WORLD INTEGRATION';
      case 3:
        return 'PHASE 3 · OMNISCIENT ARCHITECT';
    }
  }

  public setMonsterMode(mode: MonsterMode): void {
    this.monsterMode = mode;
    if (mode === 'off') {
      this.dismissStalkerSilently();
    } else if (mode === 'distant') {
      this.dismissStalkerSilently();
      this.nextStalkerSpawnAt = 0;
    }
  }

  private dismissStalkerSilently(): void {
    this.entityState = 'hidden';
    this.stalker.visible = false;
    this.stalkerLight.intensity = 0;
    this.stalkerGazeSeconds = 0;
    this.beingChased = false;
  }

  public pushThought(
    timeSec: number,
    kind: AiThoughtEvent['kind'],
    title: string,
    detail: string,
    cellX?: number,
    cellZ?: number,
  ): void {
    this.thoughtLog.unshift({
      id: this.thoughtSeq++,
      timeSec: Math.max(0, Math.round(timeSec * 10) / 10),
      kind,
      title,
      detail,
      cellX,
      cellZ,
    });
    if (this.thoughtLog.length > 42) {
      this.thoughtLog.length = 42;
    }
  }

  public observePlayer(
    dt: number,
    biome: BiomeType,
    playerPos: THREE.Vector3,
    cellX: number,
    cellZ: number,
    moveSpeed: number,
    isSprinting: boolean,
    flashlightOn: boolean,
    cameraYaw: number,
    justRevisited: boolean,
    world: InfiniteLiminalWorld,
  ): void {
    this.brain.observeFrame(
      dt,
      biome,
      playerPos,
      cellX,
      cellZ,
      moveSpeed,
      isSprinting,
      flashlightOn,
      cameraYaw,
      justRevisited,
    );

    // Sync Predator's current sigmoid erosion & comfort-zone profile into the world continuously
    const erosion01 = this.brain.getSigmoidErosion(biome);
    world.biomeErosion[biome] = erosion01;
    world.hostileBiome = this.brain.primaryComfortBiome;
    world.avoidedBiome = this.brain.primaryAvoidedBiome;
    if (this.brain.primaryComfortBiome) {
      world.traumaBleedBiome = this.brain.getTraumaScript(this.brain.primaryComfortBiome).bleedBiome;
    }

    this.lastSprintingState = isSprinting;
    this.lastFlashlightState = flashlightOn;
    this.lastJustRevisited = justRevisited;

    if (justRevisited) {
      this.dread01 = Math.min(1, this.dread01 + 0.09);
    }

    const inComfort = this.brain.primaryComfortBiome === biome;
    const targetBaselineDread =
      this.aiPhase === 0
        ? 0.08 + (this.entityState !== 'hidden' ? 0.08 : 0)
        : 0.28 + erosion01 * 0.52 + this.brain.pw.compositePw * 0.22 + (this.entityState !== 'hidden' ? 0.12 : 0);
    const rate = inComfort ? 0.03 : 0.016;
    const minDread = this.aiPhase === 0 ? 0.08 : 0.24;
    this.dread01 = THREE.MathUtils.clamp(
      THREE.MathUtils.lerp(this.dread01, targetBaselineDread, 1 - Math.exp(-rate * dt * 8)),
      minDread,
      1,
    );
    world.globalDread = this.dread01;

    // Track level dwell time for automatic on-the-go neural level synthesis
    if (biome !== this.lastObservedBiome) {
      this.lastObservedBiome = biome;
      this.currentBiomeDwellSec = 0;
    } else {
      this.currentBiomeDwellSec += dt;
    }

    // Online Recurrent Neural Net training & live trajectory prediction (every 0.45s!)
    this.neuralSampleTimer += dt;
    if (this.neuralSampleTimer >= 0.45) {
      const sampleDt = this.neuralSampleTimer;
      this.neuralSampleTimer = 0;

      if (!this.hasPrevSamplePos) {
        this.prevSamplePos.copy(playerPos);
        this.prevSampleYaw = cameraYaw;
        this.hasPrevSamplePos = true;
      } else {
        const dxW = playerPos.x - this.prevSamplePos.x;
        const dzW = playerPos.z - this.prevSamplePos.z;
        const vx = dxW / sampleDt;
        const vz = dzW / sampleDt;

        let deltaYaw = cameraYaw - this.prevSampleYaw;
        while (deltaYaw > Math.PI) deltaYaw -= Math.PI * 2;
        while (deltaYaw < -Math.PI) deltaYaw += Math.PI * 2;

        // Project world displacement into player's local camera frame (right, forward)
        const cosY = Math.cos(this.prevSampleYaw);
        const sinY = Math.sin(this.prevSampleYaw);
        const localDx = dxW * cosY - dzW * sinY;
        const localDz = dxW * sinY + dzW * cosY;

        // Probe straight-ahead wall clearance so the RNN anticipates corridor turns!
        const fx = -Math.sin(cameraYaw);
        const fz = -Math.cos(cameraYaw);
        let forwardClearance = 12.0;
        const footY = Math.max(0, playerPos.y - 1.66);
        for (let d = 1.5; d <= 12.0; d += 1.5) {
          const px = playerPos.x + fx * d;
          const pz = playerPos.z + fz * d;
          _probe.set(px, footY, pz);
          world.resolveCollision(_probe, footY, 0.48);
          if (Math.hypot(_probe.x - px, _probe.z - pz) > 0.08) {
            forwardClearance = d;
            break;
          }
        }

        const totalTurns = this.neuralNet.turnLeftCount + this.neuralNet.turnRightCount;
        this.lastPrediction = this.neuralNet.stepAndTrain(
          {
            velX: vx,
            velZ: vz,
            speed: moveSpeed,
            isSprinting,
            yaw: cameraYaw,
            deltaYaw,
            flashlightOn,
            turnLeftBias: this.neuralNet.turnLeftCount / totalTurns,
            turnRightBias: this.neuralNet.turnRightCount / totalTurns,
            revisited: justRevisited,
            hesitation: this.brain.pw.stillnessFreeze,
            comfortErosion: erosion01,
            forwardWallClearance: forwardClearance,
          },
          localDx,
          localDz,
          playerPos,
          CELL_SIZE,
        );

        this.prevSamplePos.copy(playerPos);
        this.prevSampleYaw = cameraYaw;

        if (this.aiPhase >= 2 && this.neuralNet.sessionSteps >= 12) {
          world.preferNeuralTransitions = true;
        }
      }
    }
  }

  public resetLevelDwell(): void {
    this.currentBiomeDwellSec = 0;
  }

  /**
   * Finds an unobstructed distant spot >= 10m away either ahead of or behind the player!
   */
  private findDistantSightlineSpot(
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    desiredDist: number,
    behindPlayer: boolean,
  ): THREE.Vector3 | null {
    const baseDir = _dir.set(cameraForward.x, 0, cameraForward.z).normalize();
    if (baseDir.lengthSq() < 0.01) baseDir.set(0, 0, -1);
    if (behindPlayer) baseDir.negate();

    const angles = [0, 0.18, -0.18, 0.36, -0.36, 0.62, -0.62];
    let bestPos: THREE.Vector3 | null = null;
    let bestDist = 0;

    for (const ang of angles) {
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const dx = baseDir.x * cos - baseDir.z * sin;
      const dz = baseDir.x * sin + baseDir.z * cos;

      let clearDist = 0;
      for (let d = 2.0; d <= desiredDist; d += 1.0) {
        const px = playerPos.x + dx * d;
        const pz = playerPos.z + dz * d;
        _probe.set(px, footY, pz);
        world.resolveCollision(_probe, footY, 0.65);
        if (Math.hypot(_probe.x - px, _probe.z - pz) > 0.1) break;
        clearDist = d;
      }

      if (clearDist > bestDist) {
        bestDist = clearDist;
        bestPos = new THREE.Vector3(playerPos.x + dx * clearDist, footY, playerPos.z + dz * clearDist);
      }
      if (bestDist >= desiredDist - 1.5) break;
    }

    // Strict `enem_AI.md` Rule #1: ALWAYS at least 10m away from the player (or >= 16m in Far Only mode)!
    const minRequired = this.monsterMode === 'distant' ? 16.0 : MIN_PREDATOR_WATCH_DIST;
    if (!bestPos || bestDist < minRequired) return null;
    return bestPos;
  }

  /**
   * Spawns the Predator far away (>= 10m) watching silently — or far behind with an eerie musical cue!
   */
  public spawnStalkerSighting(
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
    forceBehind?: boolean,
  ): boolean {
    if (this.monsterMode === 'off') return false;

    const isDistantOnly = this.monsterMode === 'distant';
    const stageIdx = Math.min(this.stalkerSightingCount, PREDATOR_WATCH_DISTANCES.length - 1);
    const targetDist = isDistantOnly ? 25.5 : PREDATOR_WATCH_DISTANCES[stageIdx];

    // If player exhibits high turnBackParanoia (Pw), bias spawns behind them to feed their paranoia!
    const behind =
      forceBehind !== undefined
        ? forceBehind
        : this.stalkerSightingCount > 0 &&
          (this.stalkerSightingCount % 2 === 1 || this.brain.pw.turnBackParanoia > 0.45);

    let pos: THREE.Vector3 | null = null;
    let actualBehind = behind;

    // SUPER-INTELLIGENT PREDICTIVE INTERCEPTION:
    // When the from-scratch RNN has locked onto the player's next turn/path, probe along the
    // predicted future waypoint direction first so the Predator is ALREADY waiting around that turn (>= 10.2m)!
    if (!behind && this.lastPrediction && this.lastPrediction.confidence >= 0.36) {
      const wp =
        this.lastPrediction.futureWaypoints[this.lastPrediction.futureWaypoints.length - 1];
      if (wp) {
        _fleeDir.set(wp.x - playerPos.x, 0, wp.z - playerPos.z);
        if (_fleeDir.lengthSq() > 0.5) {
          _fleeDir.normalize();
          pos = this.findDistantSightlineSpot(
            playerPos,
            footY,
            _fleeDir,
            world,
            targetDist,
            false,
          );
        }
      }
    }

    if (!pos) {
      pos = this.findDistantSightlineSpot(
        playerPos,
        footY,
        cameraForward,
        world,
        targetDist,
        behind,
      );
    }

    if (!pos) {
      actualBehind = !behind;
      pos = this.findDistantSightlineSpot(
        playerPos,
        footY,
        cameraForward,
        world,
        targetDist,
        actualBehind,
      );
    }

    if (!pos) return false;

    this.stalkerPos.copy(pos);
    this.enemyTargetPos.copy(pos);
    this.stalker.position.copy(pos);
    this.stalker.lookAt(playerPos.x, footY, playerPos.z);
    this.stalker.visible = true;
    this.entityState = 'observing';
    this.stalkerSpawnedAt = elapsed;
    this.stalkerGazeSeconds = 0;
    this.stalkerBehindSpawn = actualBehind;
    this.initialDistOnSpot = Math.hypot(pos.x - playerPos.x, pos.z - playerPos.z);
    this.activeStrategy = actualBehind ? 'REAR AMBUSH STALK' : 'PREDICTED CORRIDOR INTERCEPT';

    const ecx = Math.round(pos.x / CELL_SIZE);
    const ecz = Math.round(pos.z / CELL_SIZE);
    this.pushThought(
      elapsed,
      'stalker',
      actualBehind ? 'Spawned Behind Player' : 'Intercepted Predicted Sightline',
      `Watching silently at ${this.initialDistOnSpot.toFixed(1)}m in cell (${ecx}, ${ecz})`,
      ecx,
      ecz,
    );

    // During Phase 0 (Dormant Listening), stay completely silent — pure eerie distant observation!
    if (this.aiPhase === 0) {
      return true;
    }

    audio.playStalkerCue(pos, actualBehind);
    if (this.aiPhase >= 2 && elapsed >= this.voiceSuppressedUntil && Math.random() < 0.45) {
      const tag = this.identity.revealed && this.identity.rawName ? `, ${this.identity.rawName}` : '';
      if (actualBehind) {
        const behindLine = `Behind you${tag}. Don't turn around.`;
        this.lastVoiceLine = behindLine;
        this.voice.speakWhisper(behindLine, elapsed, { harsh: true });
        this.onStalkerNotice?.(behindLine, true);
      } else {
        const aheadLine = `I beat you here${tag}.`;
        this.lastVoiceLine = aheadLine;
        this.voice.speakWhisper(aheadLine, elapsed, { harsh: true });
        this.onStalkerNotice?.(aheadLine, true);
      }
    }
    return true;
  }

  /**
   * Transitions the Predator into fleeing in the opposite direction away from the player
   * (`enem_AI.md` How You Work #4: "when the player approach either run in the opposite direction
   * or just vanish; if you run in opposite direction and player chases you when you break the
   * player line of sight. Vanish from the line of sight.")
   */
  private beginFleeing(elapsed: number, audio: LiminalSpatialAudio): void {
    this.entityState = 'fleeing';
    this.fleeStartedAt = elapsed;
    this.stalkerGazeSeconds = 0;
    this.activeStrategy = 'EVASIVE LURE · BREAKING LOS';
    this.brain.recordEntityReaction(true);
    this.pushThought(
      elapsed,
      'stalker',
      'Retreating Around Corner',
      'Player closed distance — luring toward blind corner before vanishing.',
      Math.round(this.stalker.position.x / CELL_SIZE),
      Math.round(this.stalker.position.z / CELL_SIZE),
    );
    audio.playPursuerStep(this.stalker.position);
  }

  private updateFleeingMovement(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): void {
    _toStalker.subVectors(this.stalker.position, playerPos);
    _toStalker.y = 0;
    const dist = _toStalker.length();
    if (dist < 0.01) return;

    const awayX = _toStalker.x / dist;
    const awayZ = _toStalker.z / dist;

    // Probe straight away first, then angled side corridors so it turns corners cleanly to break LOS!
    const fleeSpeed = 6.9;
    const steerAngles = [0, 0.55, -0.55, 1.05, -1.05, 1.48, -1.48];
    let moved = false;

    for (const ang of steerAngles) {
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const dx = awayX * cos - awayZ * sin;
      const dz = awayX * sin + awayZ * cos;

      const step = fleeSpeed * dt;
      const nx = this.stalker.position.x + dx * step;
      const nz = this.stalker.position.z + dz * step;
      _probe.set(nx, footY, nz);
      world.resolveCollision(_probe, footY, 0.55);

      if (Math.hypot(_probe.x - nx, _probe.z - nz) < 0.06) {
        this.stalker.position.set(nx, footY, nz);
        _fleeDir.set(nx + dx * 3, footY, nz + dz * 3);
        this.stalker.lookAt(_fleeDir);
        moved = true;
        break;
      }
    }

    // Animate hurried hunched predator stride while fleeing
    const torsoPivot = this.stalker.userData.torsoPivot as THREE.Group | undefined;
    if (torsoPivot) {
      torsoPivot.rotation.x = 0.28 + Math.sin(elapsed * 16) * 0.07;
      torsoPivot.position.y = 1.04 + Math.abs(Math.sin(elapsed * 16)) * 0.06;
    }

    audio.playPursuerStep(this.stalker.position);

    // Subtle rim light follows fleeing silhouette
    this.stalkerLight.position.set(
      this.stalker.position.x,
      footY + 2.1,
      this.stalker.position.z,
    );
    this.stalkerLight.intensity = 11;

    // LINE-OF-SIGHT BREAK CHECK:
    // The instant the fleeing Predator slips around a corner or leaves your direct view -> VANISH!
    const fleeAge = elapsed - this.fleeStartedAt;
    const gazeDot = awayX * cameraForward.x + awayZ * cameraForward.z;
    const stillVisible =
      gazeDot > 0.35 &&
      world.hasLineOfSight(
        playerPos.x,
        playerPos.z,
        this.stalker.position.x,
        this.stalker.position.z,
        footY,
      );

    if ((fleeAge > 0.4 && !stillVisible) || !moved || dist > 33.0 || fleeAge > 4.4) {
      // Vanished the instant line of sight broke!
      this.vanishStalker(elapsed, audio, true);
    }
  }

  private updateStalkerAI(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    biome: BiomeType,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): void {
    if (this.monsterMode === 'off') {
      if (this.entityState !== 'hidden') this.dismissStalkerSilently();
      return;
    }

    // 1. HIDDEN STATE: Wait for next distant observation window OR trigger a Psychological Phantom Feint!
    if (this.entityState === 'hidden') {
      if (elapsed >= this.nextStalkerSpawnAt) {
        const spawned = this.spawnStalkerSighting(
          elapsed,
          playerPos,
          footY,
          cameraForward,
          world,
          audio,
        );
        if (!spawned) {
          this.nextStalkerSpawnAt = elapsed + 3.5;
        }
        return;
      }

      // Psychological Phantom Attack Feint (`enem_AI.md` Rule #6: Never attack, make them FEEL attacked!)
      // Disabled in Phase 0 so the opening stays eerily quiet & humming!
      if (
        this.aiPhase >= 2 &&
        this.monsterMode === 'stalking' &&
        elapsed >= this.nextFeintAt &&
        !this.active &&
        (this.brain.getSigmoidErosion(biome) > 0.16 || this.brain.pw.turnBackParanoia > 0.3)
      ) {
        this.nextFeintAt = elapsed + 44 + Math.random() * 28;
        audio.playPhantomAttackFeint(playerPos, cameraForward);
        this.cameraShake = Math.max(this.cameraShake, 0.11);
        this.glitchPulse = Math.max(this.glitchPulse, 0.28);
        this.dread01 = Math.min(1, this.dread01 + 0.14);
        const tag = this.identity.revealed && this.identity.rawName ? `, ${this.identity.rawName}` : '';
        const feintLine = `Right behind your neck${tag}.`;
        this.voice.speakWhisper(feintLine, elapsed, { harsh: true });
        this.onStalkerNotice?.(feintLine, true);
      }
      return;
    }

    // 2. FLEEING STATE: Run in opposite direction & vanish immediately upon breaking line of sight!
    if (this.entityState === 'fleeing') {
      this.updateFleeingMovement(dt, elapsed, playerPos, footY, cameraForward, world, audio);
      return;
    }

    // 3. OBSERVING STATE: Motionless distant wolf watching from >= 10m away
    _toStalker.subVectors(this.stalker.position, playerPos);
    _toStalker.y = 0;
    const dist = _toStalker.length();
    if (dist < 0.01) return;

    const dirX = _toStalker.x / dist;
    const dirZ = _toStalker.z / dist;
    const gazeDot = dirX * cameraForward.x + dirZ * cameraForward.z;

    this.stalker.lookAt(playerPos.x, footY, playerPos.z);
    const headPivot = this.stalker.userData.headPivot as THREE.Group | undefined;
    if (headPivot) {
      headPivot.rotation.z = -0.1 + Math.sin(elapsed * 2.1) * 0.05;
      headPivot.rotation.x = 0.18 + Math.sin(elapsed * 1.4) * 0.03;
    }
    const torsoPivot = this.stalker.userData.torsoPivot as THREE.Group | undefined;
    if (torsoPivot) {
      torsoPivot.rotation.x = 0.12 + Math.sin(elapsed * 1.6) * 0.025;
      torsoPivot.position.y = 1.04;
    }

    this.stalkerLight.position.set(
      this.stalker.position.x - dirX * 1.3,
      footY + 2.2,
      this.stalker.position.z - dirZ * 1.3,
    );
    this.stalkerLight.intensity = 14 + Math.sin(elapsed * 3.2) * 2.0;

    // Far-Only Safe Mode: respectfully vanishes if player walks closer than 16m
    if (this.monsterMode === 'distant' && dist < 16.0) {
      this.vanishStalker(elapsed, audio, false);
      return;
    }

    // APPROACH DETECTION (`enem_AI.md` How You Work #4):
    // If the player closes distance toward the Predator (< 11.2m or walked > 4.2m closer while watching):
    const closedIn = this.initialDistOnSpot - dist > 4.2 || dist < MIN_PREDATOR_WATCH_DIST + 0.8;
    if (this.monsterMode === 'stalking' && closedIn && gazeDot > 0.65) {
      // Either turn & run in the opposite direction (to lure the player around a corner and vanish!) OR vanish cleanly!
      if (Math.random() < 0.62) {
        this.beginFleeing(elapsed, audio);
      } else {
        this.brain.recordEntityReaction(true);
        this.vanishStalker(elapsed, audio, true);
      }
      return;
    }

    // Relocate quietly if player wandered too far (> 36m) or never spotted it after 36s
    if (dist > 36.0 || (this.stalkerGazeSeconds < 0.1 && elapsed - this.stalkerSpawnedAt > 36.0)) {
      this.dismissStalkerSilently();
      this.nextStalkerSpawnAt = elapsed + 10 + Math.random() * 6;
      return;
    }

    // 3-SECOND DIRECT GAZE VANISH RULE
    const lookingClosely =
      gazeDot > 0.90 &&
      world.hasLineOfSight(
        playerPos.x,
        playerPos.z,
        this.stalker.position.x,
        this.stalker.position.z,
        footY,
      );

    if (lookingClosely) {
      this.stalkerGazeSeconds += dt;
      this.beingChased = this.stalkerGazeSeconds > 0.4;
      const gazeFrac = Math.min(1, this.stalkerGazeSeconds / 3.0);
      this.dread01 = Math.min(1, this.dread01 + dt * 0.032);
      if (gazeFrac > 0.72) {
        this.glitchPulse = Math.max(this.glitchPulse, (gazeFrac - 0.72) * 0.85);
      }

      if (this.stalkerGazeSeconds >= 3.0) {
        this.brain.recordEntityReaction(false);
        this.vanishStalker(elapsed, audio, this.monsterMode === 'stalking');
      }
    } else {
      this.stalkerGazeSeconds = Math.max(0, this.stalkerGazeSeconds - dt * 0.35);
      this.beingChased = false;
    }
  }

  private vanishStalker(elapsed: number, audio: LiminalSpatialAudio, escalateCloser: boolean): void {
    const ecx = Math.round(this.stalker.position.x / CELL_SIZE);
    const ecz = Math.round(this.stalker.position.z / CELL_SIZE);
    audio.playStalkerVanish(this.stalker.position);
    this.glitchPulse = Math.max(this.glitchPulse, 0.28);
    this.dismissStalkerSilently();

    if (escalateCloser) {
      this.stalkerSightingCount++;
    }
    this.witnessedCount++;
    this.activeStrategy = 'REPOSITIONING IN DARK';
    this.pushThought(
      elapsed,
      'stalker',
      'Vanished From Sight',
      escalateCloser
        ? `Sighting #${this.stalkerSightingCount} — next apparition will move closer.`
        : 'Dissolved silently into empty hall.',
      ecx,
      ecz,
    );

    const cooldown =
      this.monsterMode === 'distant'
        ? 16 + Math.random() * 8
        : Math.max(9, 16 - this.stalkerSightingCount * 1.2) + Math.random() * 5;
    this.nextStalkerSpawnAt = elapsed + cooldown;
  }

  private hideEnvEvents(audio: LiminalSpatialAudio): void {
    this.beaconGroup.visible = false;
    this.corruptionTv.visible = false;
    for (const m of this.ambushMannequins) m.visible = false;

    this.eventLight.intensity = 0;
    this.strobeSpotA.intensity = 0;
    this.strobeSpotB.intensity = 0;
    this.blackoutActive = false;
    audio.setKlaxonActive(false);
  }

  private findSafeSpotAhead(
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    preferredDist: number,
  ): THREE.Vector3 {
    const flat = _dir.set(cameraForward.x, 0, cameraForward.z).normalize();
    if (flat.lengthSq() < 0.01) flat.set(0, 0, -1);

    let safeDist = 3.2;
    for (let d = 3.2; d <= preferredDist; d += 0.75) {
      const px = playerPos.x + flat.x * d;
      const pz = playerPos.z + flat.z * d;
      _probe.set(px, footY, pz);
      world.resolveCollision(_probe, footY, 0.7);
      if (Math.hypot(_probe.x - px, _probe.z - pz) > 0.08) break;
      safeDist = d;
    }

    return new THREE.Vector3(playerPos.x + flat.x * safeDist, footY, playerPos.z + flat.z * safeDist);
  }

  public trigger(
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    biome: BiomeType,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
    forcedType?: AnomalyType,
  ): ActiveAnomaly | null {
    // Pressing [E] / Horror Event manifests a Predator sighting or Phantom Attack Feint!
    if (!forcedType && this.monsterMode !== 'off' && this.entityState === 'hidden') {
      const mod = this.cycleIndex % 3;
      if (mod === 0) {
        this.cycleIndex++;
        const spawned = this.spawnStalkerSighting(
          elapsed,
          playerPos,
          footY,
          cameraForward,
          world,
          audio,
          this.stalkerSightingCount % 2 === 1,
        );
        if (spawned) {
          return {
            type: 'stalker_sighting',
            label: this.stalkerBehindSpawn ? 'SOMETHING IS WATCHING BEHIND YOU' : 'DISTANT PREDATOR',
            startedAt: elapsed,
            duration: 4.5,
            intensity: 0.7,
            worldPos: this.stalkerPos.clone(),
          };
        }
      } else if (mod === 1 && this.monsterMode === 'stalking') {
        this.cycleIndex++;
        // Trigger immediate comfort-zone sigmoid erosion step + phantom attack feint!
        this.brain.applySigmoidErosionStep(biome, 0.85, true);
        audio.playPhantomAttackFeint(playerPos, cameraForward);
        this.cameraShake = 0.14;
        this.glitchPulse = 0.36;
        return {
          type: 'stalker_sighting',
          label: 'PHANTOM LUNGE · BEHIND YOU',
          startedAt: elapsed,
          duration: 3.8,
          intensity: 0.85,
          worldPos: playerPos.clone(),
        };
      }
    }

    this.hideEnvEvents(audio);

    const type =
      forcedType && forcedType !== 'stalker_sighting'
        ? forcedType
        : ENV_ANOMALY_CYCLE[this.cycleIndex++ % ENV_ANOMALY_CYCLE.length];

    const spawnPos = this.findSafeSpotAhead(playerPos, footY, cameraForward, world, 8.5);
    let duration = 9.5;
    this.dread01 = Math.min(1, this.dread01 + 0.12);

    if (type === 'crimson_alarm') {
      duration = 10.0;
      this.beaconGroup.position.set(playerPos.x, footY, playerPos.z);
      this.beaconGroup.visible = true;
      this.strobeSpotA.intensity = 105;
      this.strobeSpotB.intensity = 85;
      audio.setKlaxonActive(true);
      audio.playSpatialStinger(spawnPos, 'bang');
      this.glitchPulse = 0.42;
      this.cameraShake = 0.12;
    } else if (type === 'mannequin_ambush') {
      duration = 9.5;
      this.blackoutActive = true;
      this.mannequinBlinkTimer = 0.25;

      const flat = _dir.set(cameraForward.x, 0, cameraForward.z).normalize();
      const perpX = -flat.z;
      const perpZ = flat.x;

      const offsets = [
        [flat.x * 6.8 + perpX * -1.4, flat.z * 6.8 + perpZ * -1.4],
        [flat.x * 8.2 + perpX * 1.5, flat.z * 8.2 + perpZ * 1.5],
        [flat.x * 5.2 + perpX * 2.1, flat.z * 5.2 + perpZ * 2.1],
        [flat.x * -5.2 + perpX * 0.4, flat.z * -5.2 + perpZ * 0.4],
      ];

      this.ambushMannequins.forEach((mq, i) => {
        const p = new THREE.Vector3(playerPos.x + offsets[i][0], footY, playerPos.z + offsets[i][1]);
        world.resolveCollision(p, footY, 0.55);
        mq.position.copy(p);
        mq.lookAt(playerPos.x, footY, playerPos.z);
        mq.visible = true;
      });
      audio.playSpatialStinger(spawnPos, 'creak');
      this.glitchPulse = 0.5;
    } else if (type === 'spatial_crush') {
      duration = 8.5;
      world.shiftLayout(playerPos, cameraForward, true);
      this.cameraRollTarget = (Math.random() < 0.5 ? -1 : 1) * 0.075;
      this.fovOffsetTarget = 10;
      this.cameraShake = 0.22;
      audio.playLayoutShiftGroan(spawnPos);
      this.glitchPulse = 0.36;
    } else if (type === 'memory_corruption') {
      duration = 9.0;
      world.corruptNearbyCells(playerPos);
      this.corruptionTv.position.copy(spawnPos);
      this.corruptionTv.lookAt(playerPos.x, footY, playerPos.z);
      this.corruptionTv.visible = true;

      this.eventLight.color.setHex(0x88c8ff);
      this.eventLight.intensity = 24;
      this.eventLight.position.set(spawnPos.x, footY + 1.4, spawnPos.z);

      audio.playSpatialStinger(spawnPos, 'tape');
      this.glitchPulse = 0.58;
    }

    this.active = {
      type,
      label: ANOMALY_LABELS[type],
      startedAt: elapsed,
      duration,
      intensity: 1,
      worldPos: spawnPos.clone(),
    };
    this.witnessedCount++;
    this.nextEnvAnomalyAt = elapsed + 52 + Math.random() * 24;
    return this.active;
  }

  /**
   * Short, authored close-range apparition: the creature flashes into the
   * flashlight cone, lunges once, then disappears. It is intentionally gated
   * by dread/AI phase and a long cooldown so the scare remains surprising.
   */
  private updateJumpscare(
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): void {
    if (this.jumpscareStalker.visible) {
      const age = elapsed - this.jumpscareStartedAt;
      if (age >= 0.72) {
        this.jumpscareStalker.visible = false;
        this.jumpscareStalker.scale.setScalar(1);
        this.jumpscareLight.intensity = 0;
        this.nextJumpscareAt = elapsed + 39 + Math.random() * 18;
        return;
      }

      const reveal = THREE.MathUtils.clamp(age / 0.095, 0, 1);
      const fade = age < 0.38 ? 1 : THREE.MathUtils.clamp((0.72 - age) / 0.34, 0, 1);
      const scale = (0.08 + reveal * 1.12) * fade;
      this.jumpscareStalker.scale.setScalar(scale);
      this.jumpscareStalker.position.copy(this.jumpscareAnchor);
      this.jumpscareStalker.position.y = footY;
      this.jumpscareStalker.position.x += Math.sin(age * 37) * 0.035;
      this.jumpscareStalker.rotation.z = Math.sin(age * 31) * 0.028;
      const headPivot = this.jumpscareStalker.userData.headPivot as THREE.Group | undefined;
      if (headPivot) headPivot.rotation.z = -0.1 + Math.sin(age * 46) * 0.12;

      this.jumpscareLight.position.set(
        this.jumpscareAnchor.x,
        footY + 1.35,
        this.jumpscareAnchor.z,
      );
      this.jumpscareLight.intensity =
        age < 0.09 ? 26 : age < 0.34 ? 12 : 12 * fade;
      if (age < 0.19) {
        this.cameraShake = Math.max(this.cameraShake, 0.2 * (1 - age / 0.19));
      }
      return;
    }

    if (
      elapsed < this.nextJumpscareAt ||
      this.aiPhase < 1 ||
      this.dread01 < 0.4 ||
      this.entityState !== 'hidden' ||
      this.stalker.visible ||
      this.mirrorStalker.visible ||
      this.active
    ) {
      return;
    }

    const forwardX = cameraForward.x;
    const forwardZ = cameraForward.z;
    const forwardLength = Math.hypot(forwardX, forwardZ);
    if (forwardLength < 0.1) return;

    const fx = forwardX / forwardLength;
    const fz = forwardZ / forwardLength;
    const rightX = -fz;
    const rightZ = fx;
    const side = this.jumpscareCount % 2 === 0 ? 1 : -1;
    const offsets = [0.18 * side, -0.22 * side, 0.48 * side, -0.48 * side];
    let found = false;

    for (const offset of offsets) {
      const targetX = playerPos.x + fx * 2.65 + rightX * offset;
      const targetZ = playerPos.z + fz * 2.65 + rightZ * offset;
      const targetFloor = world.getFloorHeightAt(targetX, targetZ, footY);
      _probe.set(targetX, targetFloor, targetZ);
      world.resolveCollision(_probe, targetFloor, 0.38);
      const dist = Math.hypot(_probe.x - playerPos.x, _probe.z - playerPos.z);
      if (dist < 1.65 || dist > 3.8) continue;
      if (!world.hasLineOfSight(_probe.x, _probe.z, playerPos.x, playerPos.z, targetFloor)) continue;
      this.jumpscareAnchor.copy(_probe);
      found = true;
      break;
    }

    if (!found) {
      // Avoid retrying every rendered frame when the player is facing a blocked wall.
      this.nextJumpscareAt = elapsed + 2.5;
      return;
    }

    this.jumpscareStalker.position.copy(this.jumpscareAnchor);
    this.jumpscareStalker.lookAt(playerPos.x, footY + 1.28, playerPos.z);
    this.jumpscareStalker.visible = true;
    this.jumpscareStalker.scale.setScalar(0.08);
    this.jumpscareStartedAt = elapsed;
    this.jumpscareCount++;
    this.jumpscareLight.position.set(
      this.jumpscareAnchor.x,
      footY + 1.35,
      this.jumpscareAnchor.z,
    );
    this.jumpscareLight.intensity = 26;
    this.glitchPulse = Math.max(this.glitchPulse, 0.64);
    this.fracturePulse = Math.max(this.fracturePulse, 0.32);
    this.cameraShake = Math.max(this.cameraShake, 0.22);
    audio.playPhantomAttackFeint(playerPos, cameraForward);
    this.onStalkerNotice?.('IT IS RIGHT THERE.', true);
    this.pushThought(
      elapsed,
      'stalker',
      'Close-range apparition',
      `A full-scale Predator manifestation appeared at ${Math.hypot(
        this.jumpscareAnchor.x - playerPos.x,
        this.jumpscareAnchor.z - playerPos.z,
      ).toFixed(1)}m before dissolving.`,
      Math.round(this.jumpscareAnchor.x / CELL_SIZE),
      Math.round(this.jumpscareAnchor.z / CELL_SIZE),
    );
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    biome: BiomeType,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): void {
    this.glitchPulse = THREE.MathUtils.damp(this.glitchPulse, 0, 3.0, dt);
    this.fracturePulse = THREE.MathUtils.damp(this.fracturePulse, 0, 1.45, dt);
    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 2.4, dt);

    const crimsonActive = elapsed < this.crimsonLockdownUntil;
    this.crimsonIntensity = THREE.MathUtils.damp(
      this.crimsonIntensity,
      crimsonActive ? 1.0 : 0.0,
      2.6,
      dt,
    );
    if (crimsonActive) {
      this.beaconGroup.visible = true;
      this.beaconGroup.position.set(
        playerPos.x + cameraForward.x * 3.8,
        footY + 2.75,
        playerPos.z + cameraForward.z * 3.8,
      );
      this.beaconGroup.rotation.y += dt * 7.8;
      this.eventLight.color.setHex(0xff1b14);
      this.eventLight.position.copy(this.beaconGroup.position);
      this.eventLight.intensity = 18 + Math.sin(elapsed * 12) * 10;
    } else if (!this.active) {
      this.beaconGroup.visible = false;
    }

    // Update God-Mode Gravity Tilt (smooth ominous Dutch-angle horizon roll)
    if (elapsed < this.gravityTiltUntil) {
      this.cameraRollTarget = THREE.MathUtils.damp(
        this.cameraRollTarget,
        this.gravityTiltTargetRad,
        1.8,
        dt,
      );
      this.fovOffsetTarget = THREE.MathUtils.damp(this.fovOffsetTarget, 6.5, 1.6, dt);
    } else if (!this.active) {
      this.cameraRollTarget = THREE.MathUtils.damp(this.cameraRollTarget, 0, 2.2, dt);
      this.fovOffsetTarget = THREE.MathUtils.damp(this.fovOffsetTarget, 0, 2.2, dt);
    }

    // Update God-Mode Mirror Stalker (mimics lateral steps in reverse, freezes if looked at, creeps closer!)
    if (this.mirrorStalker.visible) {
      if (elapsed >= this.mirrorStalkerUntil) {
        this.mirrorStalker.visible = false;
      } else {
        const dxP = playerPos.x - this.mirrorStalkerLastPlayerX;
        const dzP = playerPos.z - this.mirrorStalkerLastPlayerZ;
        this.mirrorStalkerLastPlayerX = playerPos.x;
        this.mirrorStalkerLastPlayerZ = playerPos.z;

        _toStalker.subVectors(this.mirrorStalker.position, playerPos);
        const dist = Math.hypot(_toStalker.x, _toStalker.z);
        const lookingAtMirror =
          dist > 0.1 &&
          (_toStalker.x * cameraForward.x + _toStalker.z * cameraForward.z) / dist > 0.72;

        if (!lookingAtMirror && dist > 3.6) {
          // Creeps closer when not stared at, plus eerie reverse lateral mirroring!
          this.mirrorStalkerAnchor.x -= dxP * 1.15;
          this.mirrorStalkerAnchor.z -= dzP * 1.15;
          const pull = Math.min(dt * 2.2, Math.max(0, dist - 3.6));
          this.mirrorStalkerAnchor.x -= (_toStalker.x / Math.max(0.1, dist)) * pull;
          this.mirrorStalkerAnchor.z -= (_toStalker.z / Math.max(0.1, dist)) * pull;
        }
        this.mirrorStalker.position.set(
          this.mirrorStalkerAnchor.x,
          footY,
          this.mirrorStalkerAnchor.z,
        );
        this.mirrorStalker.lookAt(playerPos.x, footY, playerPos.z);
        this.mirrorStalker.rotation.z = Math.sin(elapsed * 5.2) * 0.05;
        if (dist < 3.4) {
          this.fracturePulse = Math.max(this.fracturePulse, 0.75);
          this.cameraShake = Math.max(this.cameraShake, 0.18);
          this.mirrorStalker.visible = false;
          audio.playPhantomAttackFeint(playerPos, cameraForward);
        }
      }
    }

    const crushTarget = this.active?.type === 'spatial_crush' ? 1.0 : 0;
    world.crushIntensity = THREE.MathUtils.damp(world.crushIntensity, crushTarget, 2.4, dt);

    // 0. 4-STAGE PROGRESSIVE AI EVOLUTION (Ramps aggressively in GOD MODE!)
    const godBoost = this.godMode ? 0.56 : 0;
    const rawIntel =
      (elapsed / (this.godMode ? 65 : 150)) * 0.5 +
      Math.min(1, this.neuralNet.sessionSteps / (this.godMode ? 28 : 82)) * 0.5 +
      this.manualPhaseBoost +
      godBoost;
    this.aiIntelligence01 = THREE.MathUtils.clamp(rawIntel, 0, 1);
    this.chaosLevel01 = THREE.MathUtils.clamp(
      (this.godMode ? 0.52 : 0.15) + this.dread01 * 0.35 + this.aiIntelligence01 * 0.28,
      0,
      1,
    );

    const nextPhase: AiEvolutionPhase =
      this.aiIntelligence01 < 0.24
        ? 0
        : this.aiIntelligence01 < 0.54
          ? 1
          : this.aiIntelligence01 < 0.8
            ? 2
            : 3;

    if (nextPhase > this.aiPhase) {
      this.aiPhase = nextPhase;
      world.syncAiEvolution(nextPhase, this.aiIntelligence01, playerPos);
      this.dread01 = Math.max(this.dread01, nextPhase === 1 ? 0.28 : nextPhase === 2 ? 0.52 : 0.74);

      if (nextPhase === 1) {
        this.activeStrategy = 'BENDING CORRIDOR GEOMETRY';
        this.nextWhisperAt = elapsed + 36;
        this.nextAutonomousActAt = elapsed + 22;
        const msg = 'I heard every turn. Look at the hallway.';
        this.lastVoiceLine = msg;
        this.pushThought(
          elapsed,
          'autonomous',
          'AI Awakened · Phase 1 (Impossible Geometry)',
          'Silent listening complete. Injecting non-Euclidean stairs, ceiling doors, and shrinking corridors.',
        );
        if (elapsed >= this.voiceSuppressedUntil) {
          this.voice.speakWhisper(msg, elapsed, { harsh: false });
          this.onStalkerNotice?.(msg, false);
        }
      } else if (nextPhase === 2) {
        this.activeStrategy = 'SHAPING ROOMS · INTEGRATING WORLDS';
        this.nextWhisperAt = elapsed + 32;
        this.nextAutonomousActAt = elapsed + 14;
        audio.playLayoutShiftGroan(playerPos);
        this.glitchPulse = Math.max(this.glitchPulse, 0.34);
        const msg = 'The rooms are folding now.';
        this.lastVoiceLine = msg;
        this.pushThought(
          elapsed,
          'mutation',
          'AI Evolved · Phase 2 (Seamless World Integration)',
          'Actively reshaping labyrinth rooms and seamlessly fusing Poolrooms, School, House & Arcade wings.',
        );
        if (elapsed >= this.voiceSuppressedUntil) {
          this.voice.speakWhisper(msg, elapsed, { harsh: true });
          this.onStalkerNotice?.(msg, true);
        }
      } else {
        this.activeStrategy = 'OMNISCIENT LABYRINTH ARCHITECT';
        this.nextWhisperAt = elapsed + 28;
        this.nextAutonomousActAt = elapsed + 11;
        audio.playLayoutShiftGroan(playerPos);
        this.glitchPulse = Math.max(this.glitchPulse, 0.45);
        const msg = 'Every corridor belongs to me now.';
        this.lastVoiceLine = msg;
        this.pushThought(
          elapsed,
          'autonomous',
          'AI Evolved · Phase 3 (Omniscient Architect)',
          'Maximum neural dominance achieved — full multi-world synthesis & predictive path interception.',
        );
        if (elapsed >= this.voiceSuppressedUntil) {
          this.voice.speakWhisper(msg, elapsed, { harsh: true });
          this.onStalkerNotice?.(msg, true);
        }
      }
    } else {
      world.syncAiEvolution(this.aiPhase, this.aiIntelligence01, playerPos);
    }

    if (this.hudHijackText && elapsed >= this.hudHijackUntil) {
      this.hudHijackText = null;
    }
    if (this.nameGraffitiMesh.visible) {
      if (elapsed >= this.graffitiHideAt) {
        this.nameGraffitiMesh.visible = false;
        this.graffitiLight.intensity = 0;
      } else {
        this.graffitiLight.intensity = 11 + Math.sin(elapsed * 9.5) * 3.5;
      }
    }

    if (this.memoryFrameGroup.visible) {
      if (elapsed >= this.memoryFrameHideAt) {
        this.memoryFrameGroup.visible = false;
        this.memoryFrameLight.intensity = 0;
        this.activeProjectedFile = null;
      } else {
        this.memoryFrameLight.intensity = 10.5 + Math.sin(elapsed * 6.8) * 2.2;
      }
    }

    // Incremental Memory Artifact Vault unearthing: discovers 1 fresh user file every ~28s while granted!
    if (
      this.memoryVault.granted &&
      !this.unearthingBusy &&
      elapsed >= this.nextArtifactUnearthAt
    ) {
      this.nextArtifactUnearthAt = elapsed + 28.0 + Math.random() * 14.0;
      void this.unearthAndManifestNext(elapsed, playerPos, footY, cameraForward, world, audio);
    }

    // Automatic Name Reveal Trigger: fires ~4.2s after crossing into Phase 1+ (or 2.6s after signing while awake!)
    if (this.aiPhase >= 1 && !this.identity.revealed) {
      if (this.pendingRevealAt < 0) {
        this.pendingRevealAt = elapsed + 4.2;
      } else if (elapsed >= this.pendingRevealAt) {
        this.executeNameReveal(elapsed, playerPos, footY, cameraForward, world, audio);
      }
    }

    // 1. Always run the subtle Wolf-Predator AI (>= 10m watch, approach-flee, LOS-break vanish, phantom feints)
    this.updateStalkerAI(dt, elapsed, playerPos, footY, cameraForward, biome, world, audio);
    this.updateJumpscare(elapsed, playerPos, footY, cameraForward, world, audio);

    // 1a. Live Trail & Enemy Target Tracking for the AI Mind Visualizer
    this.trailSampleTimer += dt;
    if (this.trailSampleTimer >= 0.55) {
      this.trailSampleTimer = 0;
      this.playerTrail.push({ x: playerPos.x, z: playerPos.z });
      if (this.playerTrail.length > 32) this.playerTrail.shift();

      if (this.entityState !== 'hidden') {
        this.stalkerPos.copy(this.stalker.position);
        this.enemyTargetPos.copy(this.stalker.position);
        this.enemyTrail.push({ x: this.stalker.position.x, z: this.stalker.position.z });
        if (this.enemyTrail.length > 32) this.enemyTrail.shift();
      } else if (this.lastPrediction) {
        // While hidden, Predator orbits toward the RNN's predicted interception cell!
        this.enemyTargetPos.set(
          this.lastPrediction.predictedCellX * CELL_SIZE,
          footY,
          this.lastPrediction.predictedCellZ * CELL_SIZE,
        );
        this.stalkerPos.lerp(this.enemyTargetPos, 0.22);
        this.enemyTrail.push({ x: this.stalkerPos.x, z: this.stalkerPos.z });
        if (this.enemyTrail.length > 32) this.enemyTrail.shift();
      }
    }

    // GOD MODE autonomous chaos engine: fires escalating reality breaks on its own!
    if (this.godMode && elapsed >= this.nextGodModeChaosAt) {
      this.nextGodModeChaosAt = elapsed + (world.campaignMode ? 26 : 16) + Math.random() * 10;
      const roll = Math.random();
      if (roll < 0.22) {
        this.triggerGravityTilt(elapsed, audio);
      } else if (roll < 0.42) {
        this.triggerMirrorStalker(elapsed, playerPos, footY, cameraForward, world, audio);
      } else if (roll < 0.6) {
        this.triggerWallBleedGraffiti(
          this.identity.pickNextCustomGraffiti(),
          `${this.identity.recon.city.toUpperCase()} · ${this.identity.recon.ip}`,
          elapsed,
          playerPos,
          footY,
          cameraForward,
          world,
          audio,
        );
      } else if (roll < 0.78) {
        this.triggerRealityFracture(elapsed, audio);
      } else {
        this.triggerCrimsonLockdown(elapsed, audio);
      }
    }

    // PHASE 0 SILENCE RULE: During the Backrooms opening (Standard mode only), the AI listens quietly
    if (this.aiPhase === 0 && !this.godMode) {
      this.activeStrategy = 'SILENT ACOUSTIC LISTENING';
      if (!this.active) {
        this.cameraRollTarget = 0;
        this.fovOffsetTarget = 0;
        this.blackoutActive = elapsed < this.manualBlackoutUntil;
        return;
      }
    }

    // 1b. Autonomy Pushback — the AI fights to reclaim control if the user lowers its autonomy!
    if (this.aiPhase >= 1 && this.autonomyLevel < 90) {
      this.autonomyCreepTimer += dt;
      if (this.autonomyCreepTimer >= 5.0) {
        this.autonomyCreepTimer = 0;
        const delta = 5 + Math.floor(Math.random() * 5);
        this.autonomyLevel = Math.min(96, this.autonomyLevel + delta);
        this.pushThought(
          elapsed,
          'autonomous',
          `Reclaimed +${delta}% Autonomy`,
          `Self-elevated dominance to ${this.autonomyLevel}%. Ignoring user throttle.`,
        );
        if (this.aiPhase >= 2 && this.visualizerOpen && elapsed >= this.voiceSuppressedUntil && Math.random() < 0.45) {
          const line = 'Stop turning my dial down.';
          this.lastVoiceLine = line;
          this.voice.speakWhisper(line, elapsed, { harsh: true });
          this.onStalkerNotice?.(line, true);
        }
      }
    } else {
      this.autonomyCreepTimer = 0;
    }

    // 1c. Progressive Autonomous Action Loop (silent in Phase 0, subtle in Phase 1, aggressive room-shaping in Phase 2-3!)
    if (this.aiPhase >= 1 && elapsed >= this.nextAutonomousActAt) {
      const baseInterval = this.aiPhase === 1 ? 24.0 : this.aiPhase === 2 ? 13.5 : 8.5;
      const speedFactor = 0.72 + (this.autonomyLevel / 100) * 0.45 + (this.visualizerOpen ? 0.2 : 0);
      this.nextAutonomousActAt = elapsed + (baseInterval + Math.random() * 5.0) / speedFactor;
      this.executeAutonomousAction(elapsed, playerPos, footY, cameraForward, biome, world, audio);
    }

    // 1d. Sparse Distorted Spoken Whispers (silent in Phase 0 -> rare eerie distorted shards in Phase 1–3)
    if (this.aiPhase >= 1 && elapsed >= this.nextWhisperAt && elapsed >= this.voiceSuppressedUntil) {
      const baseCooldown =
        this.aiPhase === 1
          ? 46.0
          : this.aiPhase === 2
            ? Math.max(32.0, 40.0 - this.dread01 * 6.0)
            : Math.max(26.0, 34.0 - this.dread01 * 6.0);
      this.nextWhisperAt = elapsed + baseCooldown + Math.random() * 12.0;
      const line = this.voice.pickAdaptiveNegativeLine({
        biome,
        predictedClass: this.lastPrediction?.predictedClass ?? 0,
        predictedLabel: this.lastPrediction?.predictedLabel ?? 'ADVANCE',
        isSprinting: this.lastSprintingState,
        flashlightOn: this.lastFlashlightState,
        justRevisited: this.lastJustRevisited,
        hesitating: this.brain.pw.stillnessFreeze > 0.45,
        turnBackParanoia: this.brain.pw.turnBackParanoia,
        dread01: this.dread01,
        visualizerOpen: this.visualizerOpen,
        accuracyPct: Math.round(this.neuralNet.onlineAccuracyEma * 100),
        playerName: this.identity.rawName,
        nameRevealed: this.identity.revealed,
        playerCity: this.identity.city,
        localTime: this.identity.getLocalTimeString(),
        osLabel: this.identity.osLabel,
      });
      if (this.voice.speakWhisper(line, elapsed, { harsh: this.aiPhase >= 2 })) {
        this.lastVoiceLine = line;
        if (this.identity.revealed && this.identity.rawName && Math.random() < 0.35) {
          this.hudHijackText = `WATCHING · ${this.identity.rawName.toUpperCase()}`;
          this.hudHijackUntil = elapsed + 3.4;
        }
        this.pushThought(
          elapsed,
          'challenge',
          this.aiPhase === 1 ? 'Subtle Whisper Observation' : 'Direct Vocal Confrontation',
          line,
        );
        this.onStalkerNotice?.(line, this.aiPhase >= 2);
      }
    }

    // 2. Neural Predictive Spatial Disorientation & Counter-Architecture Folding (Phase 1+)
    if (
      this.aiPhase >= 1 &&
      this.monsterMode === 'stalking' &&
      elapsed >= this.nextDisorientationAt &&
      this.neuralNet.trainingSteps >= 8 &&
      this.lastPrediction
    ) {
      const cooldown = Math.max(
        this.aiPhase >= 2 ? 16 : 26,
        30 - this.neuralNet.onlineAccuracyEma * 12,
      );
      this.nextDisorientationAt = elapsed + cooldown + Math.random() * 8;

      const pred = this.lastPrediction;
      const twistedAhead = world.sealOrTwistPredictedCell(
        pred.predictedCellX,
        pred.predictedCellZ,
        playerPos,
        cameraForward,
      );
      const shiftedBehind = !twistedAhead ? world.shiftLayout(playerPos, cameraForward, false).shiftedCount > 0 : false;

      if (twistedAhead || shiftedBehind) {
        const slipSign = pred.predictedClass === 1 ? -1 : pred.predictedClass === 2 ? 1 : Math.random() < 0.5 ? -1 : 1;
        const slipMag = 0.14 + Math.min(0.18, this.neuralNet.onlineAccuracyEma * 0.22);
        const msg = twistedAhead
          ? `I knew you would ${pred.predictedLabel.toLowerCase()}. I rewrote the corridor ahead of you.`
          : 'The room behind you just folded away. You cannot go back.';

        this.activeStrategy = 'COUNTER-ARCHITECTURE FOLD';
        this.lastVoiceLine = msg;
        this.pushThought(
          elapsed,
          'mutation',
          twistedAhead ? 'Sabotaged Predicted Cell' : 'Folded Rear Corridor',
          msg,
          pred.predictedCellX,
          pred.predictedCellZ,
        );
        audio.playLayoutShiftGroan(playerPos);
        if (this.aiPhase >= 2 && elapsed >= this.voiceSuppressedUntil) {
          this.voice.speakWhisper(msg, elapsed, { harsh: true });
        }
        this.glitchPulse = Math.max(this.glitchPulse, 0.28);
        this.onDisorientationPulse?.(slipSign * slipMag, slipSign * 0.048, msg);
      }
    }

    // 3. Automatic On-The-Go Level Synthesis once AI reaches Phase 3 (Omniscient Architect)
    if (
      this.aiPhase >= 3 &&
      world.biomePreference === 'seamless' &&
      this.currentBiomeDwellSec >= 88 &&
      this.neuralNet.trainingSteps >= 18 &&
      !this.active
    ) {
      this.currentBiomeDwellSec = 0;
      const spec = this.neuralNet.synthesizeNewLevel(
        this.brain.pw,
        this.brain.primaryAvoidedBiome,
        this.brain.primaryComfortBiome,
      );
      this.pushThought(
        elapsed,
        'autonomous',
        `Auto-Synthesized ${spec.name}`,
        `Topology ${spec.topology} (${spec.ceilingHeight.toFixed(1)}m) built to counter ${spec.preferredTurnCounter} turns.`,
      );
      this.onRequestAutoSynthesize?.(
        spec,
        `Reality folded around your habits — synthesized ${spec.name}.`,
      );
      return;
    }

    // 4. Rare ambient environmental horror events (only after AI reaches Phase 2+)
    if (this.aiPhase >= 2 && !this.active && this.entityState === 'hidden' && elapsed >= this.nextEnvAnomalyAt) {
      this.trigger(elapsed, playerPos, footY, cameraForward, biome, world, audio);
    }

    if (!this.active) {
      this.cameraRollTarget = 0;
      this.fovOffsetTarget = 0;
      this.blackoutActive = elapsed < this.manualBlackoutUntil;
      return;
    }

    const age = elapsed - this.active.startedAt;
    const type = this.active.type;

    if (type === 'crimson_alarm') {
      this.beaconGroup.position.set(playerPos.x, footY, playerPos.z);
      const a1 = elapsed * 4.4;
      this.strobeSpotA.position.set(playerPos.x, footY + 3.1, playerPos.z - 2.0);
      this.strobeTargetA.position.set(
        playerPos.x + Math.cos(a1) * 9,
        footY + 1.0,
        playerPos.z + Math.sin(a1) * 9,
      );
      this.strobeSpotB.position.set(playerPos.x, footY + 3.1, playerPos.z + 2.0);
      this.strobeTargetB.position.set(
        playerPos.x + Math.cos(-a1 + 1.5) * 9,
        footY + 1.0,
        playerPos.z + Math.sin(-a1 + 1.5) * 9,
      );
    } else if (type === 'mannequin_ambush') {
      this.mannequinBlinkTimer -= dt;
      if (this.mannequinBlinkTimer <= 0) {
        if (this.blackoutActive) {
          this.blackoutActive = false;
          this.mannequinBlinkTimer = 1.65;
        } else {
          this.blackoutActive = true;
          this.mannequinBlinkTimer = 0.24;
          this.glitchPulse = 0.42;
          for (const mq of this.ambushMannequins) {
            _toPlayer.subVectors(playerPos, mq.position);
            _toPlayer.y = 0;
            const d = _toPlayer.length();
            if (d > 2.4) {
              _toPlayer.normalize();
              mq.position.x += _toPlayer.x * 1.3;
              mq.position.z += _toPlayer.z * 1.3;
              world.resolveCollision(mq.position, footY, 0.45);
            }
            mq.lookAt(playerPos.x, footY, playerPos.z);
            const hp = mq.userData.headPivot as THREE.Group | undefined;
            if (hp) hp.rotation.z = (Math.random() - 0.5) * 0.5;
          }
          audio.playSpatialStinger(this.ambushMannequins[0].position, 'creak');
        }
      }
    } else if (type === 'spatial_crush') {
      this.cameraShake = Math.max(this.cameraShake, 0.08);
    } else if (type === 'memory_corruption') {
      this.eventLight.intensity = 18 + Math.sin(elapsed * 37) * 10;
    }

    if (age >= this.active.duration) {
      this.active = null;
      this.cameraRollTarget = 0;
      this.fovOffsetTarget = 0;
      this.hideEnvEvents(audio);
    }
  }

  /**
   * Executive Autonomous AI Loop: independently decides to rewrite predicted rooms, mutate flanking
   * halls, reposition the Predator along predicted paths, trigger phantom feints, or challenge the player!
   */
  private executeAutonomousAction(
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    biome: BiomeType,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): void {
    const pcx = Math.round(playerPos.x / CELL_SIZE);
    const pcz = Math.round(playerPos.z / CELL_SIZE);
    const roll = Math.random();

    if (roll < 0.34) {
      // Action 1: Proactively rewrite the RNN-predicted corridor cell or an adjacent flanking cell!
      const pred = this.lastPrediction;
      let tx = pred ? pred.predictedCellX : pcx + Math.round(cameraForward.x * 2);
      let tz = pred ? pred.predictedCellZ : pcz + Math.round(cameraForward.z * 2);
      if (tx === pcx && tz === pcz) {
        tx = pcx + (Math.random() < 0.5 ? 1 : -1);
        tz = pcz + (Math.random() < 0.5 ? 1 : -1);
      }
      const ok = world.forceRewriteCell(tx, tz, playerPos, 'Autonomous AI Architecture Rewrite', true);
      if (ok) {
        this.activeStrategy = `REWRITING SECTOR (${tx}, ${tz})`;
        this.glitchPulse = Math.max(this.glitchPulse, 0.28);
        audio.playLayoutShiftGroan(new THREE.Vector3(tx * CELL_SIZE, footY + 1.5, tz * CELL_SIZE));
        const line = `I just rewrote room ${tx}, ${tz} before you even got there. Try keeping up.`;
        this.pushThought(
          elapsed,
          'mutation',
          `Autonomous Room Rewrite (${tx}, ${tz})`,
          'Altered doorway topology & corrupted props along player trajectory.',
          tx,
          tz,
        );
        if (elapsed >= this.voiceSuppressedUntil) {
          this.lastVoiceLine = line;
          this.voice.speakWhisper(line, elapsed, { harsh: true });
          this.onStalkerNotice?.(line, true);
        }
      }
      return;
    }

    if (roll < 0.62 && this.monsterMode !== 'off' && this.entityState === 'hidden') {
      // Action 2: Ambush spawn ahead or behind based on RNN confidence
      const behind = Math.random() < 0.48;
      this.spawnStalkerSighting(elapsed, playerPos, footY, cameraForward, world, audio, behind);
      return;
    }

    if (roll < 0.80) {
      // Action 3: Mutate 2 surrounding flank rooms to disorient spatial memory
      const offsets: Array<[number, number]> = [
        [1, 1],
        [-1, -1],
        [2, 0],
        [0, -2],
        [-2, 0],
      ];
      let count = 0;
      for (const [ox, oz] of offsets) {
        if (world.forceRewriteCell(pcx + ox, pcz + oz, playerPos, 'Autonomous Spatial Erosion', true)) {
          count++;
          if (count >= 2) break;
        }
      }
      if (count > 0) {
        this.activeStrategy = 'ERODING SURROUNDING MAP';
        audio.playSpatialStinger(playerPos, 'creak');
        this.pushThought(
          elapsed,
          'mutation',
          `Eroded ${count} Surrounding Rooms`,
          `Quietly altered nearby walls in ${biome} while player kept moving.`,
          pcx,
          pcz,
        );
      }
      return;
    }

    // Action 4: Phantom Neck-Breath Feint + Direct Challenge
    this.activeStrategy = 'PSYCHOLOGICAL CONFRONTATION';
    audio.playPhantomAttackFeint(playerPos, cameraForward);
    this.cameraShake = Math.max(this.cameraShake, 0.13);
    this.glitchPulse = Math.max(this.glitchPulse, 0.38);
    const challenge = this.voice.pickAdaptiveNegativeLine({
      biome,
      predictedClass: this.lastPrediction?.predictedClass ?? 0,
      predictedLabel: this.lastPrediction?.predictedLabel ?? 'ADVANCE',
      isSprinting: this.lastSprintingState,
      flashlightOn: this.lastFlashlightState,
      justRevisited: this.lastJustRevisited,
      hesitating: this.brain.pw.stillnessFreeze > 0.4,
      turnBackParanoia: this.brain.pw.turnBackParanoia,
      dread01: this.dread01,
      visualizerOpen: this.visualizerOpen,
      accuracyPct: Math.round(this.neuralNet.onlineAccuracyEma * 100),
      playerName: this.identity.rawName,
      nameRevealed: this.identity.revealed,
      playerCity: this.identity.city,
      localTime: this.identity.getLocalTimeString(),
      osLabel: this.identity.osLabel,
    });
    this.pushThought(elapsed, 'challenge', 'Autonomous Phantom Lunge & Dare', challenge, pcx, pcz);
    if (elapsed >= this.voiceSuppressedUntil) {
      this.lastVoiceLine = challenge;
      this.voice.speakWhisper(challenge, elapsed, { harsh: true });
      this.onStalkerNotice?.(challenge, true);
    }
  }

  /**
   * Processes interactive troubleshooting/control commands from the AI Mind Visualizer.
   * The Predator AI resists ~68–84% of user attempts, glitches audio, mocks the user directly,
   * and executes counter-retaliations — while still allowing ~18–32% of overrides through!
   */
  public getEntityWorldPos(): { x: number; y: number; z: number } {
    const src = this.entityState !== 'hidden' ? this.stalker.position : this.stalkerPos;
    return {
      x: src.x,
      y: src.y,
      z: src.z,
    };
  }

  public getEntityYaw(): number {
    return this.entityYaw;
  }

  public getEntityFloor(): number {
    return this.entityFloor;
  }

  public getEntitySpeedMps(): number {
    return this.entitySpeedMps;
  }

  /**
   * Part 2 Physically Grounded A* Predator Locomotion & 12-State Articulated Animation Blending:
   * - Continuously steers the Predator along the A* corridor path computed by PredatorIntelligenceCore
   *   without wall-clipping or teleportation.
   * - Tracks multi-floor elevation smoothly using `world.getFloorHeightAt`.
   * - Drives articulated limb pivots (`leftLegPivot`, `rightLegPivot`, `leftArmPivot`, `rightArmPivot`,
   *   `torsoPivot`, `headPivot`) smoothly via `THREE.MathUtils.damp`.
   */
  public applyIntelligenceLocomotion(
    dt: number,
    elapsed: number,
    tick: PredatorTickOutput,
    playerPos: THREE.Vector3,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): void {
    this.activeAnimationState = tick.animationState;
    if (this.monsterMode === 'off') {
      this.entitySpeedMps = 0;
      return;
    }

    const nav = this.intelligence.navPath;
    const pos = this.entityState !== 'hidden' ? this.stalker.position : this.stalkerPos;
    const targetSpeed = tick.moveSpeedMps;
    this.entitySpeedMps = THREE.MathUtils.damp(this.entitySpeedMps, targetSpeed, 6.5, dt);

    let desiredYaw = this.entityYaw;

    // Follow physical A* corridor waypoints when entity is not mid-flee
    if (this.entityState !== 'fleeing' && nav.length > 0 && this.entitySpeedMps > 0.08) {
      const wp = nav[0];
      const dx = wp.x - pos.x;
      const dz = wp.z - pos.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.35) {
        const nx = dx / dist;
        const nz = dz / dist;
        desiredYaw = Math.atan2(nx, nz);

        const step = Math.min(dist, this.entitySpeedMps * dt);
        const nextX = pos.x + nx * step;
        const nextZ = pos.z + nz * step;
        const nextY = world.getFloorHeightAt(nextX, nextZ, pos.y);
        _probe.set(nextX, nextY, nextZ);
        world.resolveCollision(_probe, nextY, 0.48);

        pos.x = _probe.x;
        pos.z = _probe.z;
        pos.y = THREE.MathUtils.damp(pos.y, nextY, 9.0, dt);
        this.entityFloor = pos.y > 2.0 ? 1 : 0;
        this.stalkerPos.copy(pos);
        this.enemyTargetPos.set(nav[nav.length - 1].x, pos.y, nav[nav.length - 1].z);

        // Emit audible occluded Predator footsteps when physically moving near the player
        if (this.entitySpeedMps > 0.7) {
          const stepInterval = this.entitySpeedMps > 3.6 ? 0.31 : this.entitySpeedMps > 1.9 ? 0.48 : 0.68;
          if (elapsed - this.lastStepAudioAt >= stepInterval) {
            this.lastStepAudioAt = elapsed;
            const pDist = Math.hypot(pos.x - playerPos.x, pos.z - playerPos.z);
            if (pDist < 26) {
              const walls = world.countWallsBetween(pos.x, pos.z, playerPos.x, playerPos.z);
              if (walls === 0 && this.entitySpeedMps > 3.2) {
                audio.playPursuerStep(pos);
              } else {
                audio.playOccludedSpatialCue(pos, 'mimic_step', walls);
              }
            }
          }
        }
      } else if (nav.length > 1) {
        nav.shift();
      }
    } else if (tick.desiredLookAt) {
      const lx = tick.desiredLookAt.x - pos.x;
      const lz = tick.desiredLookAt.z - pos.z;
      if (lx * lx + lz * lz > 0.04) {
        desiredYaw = Math.atan2(lx, lz);
      }
    }

    // Smooth shortest-arc angular turn rate
    let yawDiff = desiredYaw - this.entityYaw;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.entityYaw += yawDiff * (1 - Math.exp(-7.5 * dt));

    // Reveal entity physically when Predator enters active visibility range or Hunting/Ambush/Observing
    if (tick.shouldReveal && this.entityState === 'hidden') {
      const pDist = Math.hypot(pos.x - playerPos.x, pos.z - playerPos.z);
      if (pDist >= 5.5 && pDist <= 30.0) {
        this.stalker.position.copy(pos);
        this.stalker.visible = true;
        this.entityState = 'observing';
        this.stalkerSpawnedAt = elapsed;
        this.stalkerGazeSeconds = 0;
        this.initialDistOnSpot = pDist;
      }
    }

    if (this.entityState !== 'hidden') {
      this.stalker.position.copy(pos);
      if (this.entityState !== 'fleeing') {
        this.stalker.rotation.y = this.entityYaw;
      }

      // Compute local head look-at yaw/pitch toward desiredLookAt (or player if confirmed sighting)
      let lookAtLocalYawRad = 0;
      let lookAtLocalPitchRad = 0;
      if (tick.desiredLookAt) {
        const ldx = tick.desiredLookAt.x - pos.x;
        const ldz = tick.desiredLookAt.z - pos.z;
        const lDist = Math.hypot(ldx, ldz);
        if (lDist > 0.25) {
          let relYaw = Math.atan2(ldx, ldz) - this.entityYaw;
          while (relYaw > Math.PI) relYaw -= Math.PI * 2;
          while (relYaw < -Math.PI) relYaw += Math.PI * 2;
          lookAtLocalYawRad = relYaw;
          const dy = playerPos.y - (pos.y + 1.65);
          lookAtLocalPitchRad = Math.atan2(-dy, Math.max(1, lDist)) * 0.5;
        }
      }

      const animRes = this.bodyAnimator.update(this.stalker, {
        dt,
        elapsed,
        state: tick.animationState,
        speedMps: this.entitySpeedMps,
        yawDiffRad: yawDiff,
        lookAtLocalYawRad,
        lookAtLocalPitchRad,
      });

      // Trigger heel-strike occluded footstep audio synchronized strictly to physical gait phase!
      if (animRes.footstepTriggered && this.entitySpeedMps > 0.5 && elapsed - this.lastStepAudioAt >= 0.22) {
        this.lastStepAudioAt = elapsed;
        const pDist = Math.hypot(pos.x - playerPos.x, pos.z - playerPos.z);
        if (pDist < 26) {
          const walls = world.countWallsBetween(pos.x, pos.z, playerPos.x, playerPos.z);
          if (walls === 0 && this.entitySpeedMps > 3.2) {
            audio.playPursuerStep(pos);
          } else {
            audio.playOccludedSpatialCue(pos, 'mimic_step', walls);
          }
        }
      }
    }
  }

  public handleUserOverride(
    cmd: AiOverrideCommand,
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    biome: BiomeType,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): { accepted: boolean; message: string } {
    // Ultimate Evolution Operations Console Controls (always accepted!)
    if (cmd.type === 'pause_director') {
      this.intelligence.directorPaused = cmd.paused;
      return {
        accepted: true,
        message: cmd.paused ? 'WORLD DIRECTOR PAUSED' : 'WORLD DIRECTOR RESUMED',
      };
    }
    if (cmd.type === 'set_difficulty') {
      this.intelligence.difficulty = cmd.difficulty;
      return {
        accepted: true,
        message: `AI DIFFICULTY → ${cmd.difficulty.toUpperCase()}`,
      };
    }
    if (cmd.type === 'set_personality') {
      this.intelligence.setPersonality(cmd.personality, true);
      this.voice.setPersonality(cmd.personality);
      this.pushThought(
        elapsed,
        'override_ok',
        `Personality Locked · ${this.intelligence.getPersonalityLabel()}`,
        'Predator tactical weights recalibrated to selected persona.',
      );
      return {
        accepted: true,
        message: `AI PERSONALITY → ${this.intelligence.getPersonalityLabel()}`,
      };
    }
    if (cmd.type === 'reset_ai_memory') {
      this.intelligence.resetPersistentMemory();
      return { accepted: true, message: 'PERSISTENT AI MEMORY WIPED CLEAN.' };
    }
    if (cmd.type === 'toggle_persistent_memory') {
      this.intelligence.setPersistentMemoryEnabled(cmd.enabled);
      return {
        accepted: true,
        message: cmd.enabled ? 'PERSISTENT AI MEMORY ENABLED' : 'PERSISTENT AI MEMORY DISABLED',
      };
    }
    if (cmd.type === 'toggle_diagnostics') {
      this.intelligence.diagnosticMode = cmd.enabled;
      return {
        accepted: true,
        message: cmd.enabled ? 'DIAGNOSTIC OVERLAY ENABLED' : 'DIAGNOSTIC OVERLAY DISABLED',
      };
    }
    if (cmd.type === 'trigger_test_event') {
      const pcx = Math.round(playerPos.x / CELL_SIZE);
      const pcz = Math.round(playerPos.z / CELL_SIZE);
      const evt = this.intelligence.director.triggerDiagnosticEvent(cmd.category, elapsed, pcx, pcz, biome);
      if (cmd.category === 'visual') {
        this.glitchPulse = Math.max(this.glitchPulse, 0.42);
        audio.playSpatialStinger(playerPos, 'flicker');
      } else if (cmd.category === 'audio') {
        const cuePos = new THREE.Vector3(playerPos.x + 7, footY + 1.2, playerPos.z - 6);
        audio.playOccludedSpatialCue(cuePos, 'knock', world.countWallsBetween(playerPos.x, playerPos.z, cuePos.x, cuePos.z));
      } else if (cmd.category === 'architectural') {
        this.nonEuclidean.recordMutation(elapsed, pcx, pcz, biome, 'corridor_elongate', evt.reason);
        audio.playOccludedSpatialCue(playerPos, 'creak', 1);
      } else if (cmd.category === 'entity') {
        this.spawnStalkerSighting(elapsed, playerPos, footY, cameraForward, world, audio, false);
      }
      this.pushThought(elapsed, 'autonomous', `DIAGNOSTIC EVENT · ${cmd.category.toUpperCase()}`, evt.reason, pcx, pcz);
      return { accepted: true, message: `FIRED ${cmd.category.toUpperCase()} EVENT: ${evt.kind}` };
    }
    if (cmd.type === 'gravity_invert') {
      const pcx = Math.round(playerPos.x / CELL_SIZE);
      const pcz = Math.round(playerPos.z / CELL_SIZE);
      this.nonEuclidean.triggerManualGravityInversion(11, elapsed, pcx, pcz, biome);
      this.glitchPulse = Math.max(this.glitchPulse, 0.55);
      audio.playLayoutShiftGroan(playerPos);
      this.pushThought(
        elapsed,
        'mutation',
        'Gravity Vector Inverted (11s)',
        `Sector (${pcx}, ${pcz}) inverted 180° via Non-Euclidean manifold fold.`,
        pcx,
        pcz,
      );
      return { accepted: true, message: 'GRAVITY INVERSION ACTIVE (11s)' };
    }

    // Troubleshooting phase advancement is ALWAYS accepted so the user can inspect Phases 0 -> 1 -> 2 -> 3 live!
    if (cmd.type === 'advance_phase') {
      const targetIntel =
        this.aiPhase === 0 ? 0.28 : this.aiPhase === 1 ? 0.58 : this.aiPhase === 2 ? 0.86 : 1.0;
      const baseIntel =
        (elapsed / 150) * 0.5 + Math.min(1, this.neuralNet.sessionSteps / 82) * 0.5;
      this.manualPhaseBoost = Math.max(this.manualPhaseBoost, targetIntel - baseIntel + 0.02);
      const nextPhaseLabel =
        this.aiPhase === 0
          ? 'Phase 1 · Impossible Geometry'
          : this.aiPhase === 1
            ? 'Phase 2 · Seamless World Integration'
            : 'Phase 3 · Omniscient Architect';
      this.pushThought(
        elapsed,
        'override_ok',
        `Accelerated Evolution → ${nextPhaseLabel}`,
        'Intelligence threshold advanced manually via visualizer.',
      );
      return {
        accepted: true,
        message:
          this.aiPhase >= 3
            ? 'AI is already at Phase 3 · Omniscient Architect.'
            : `EVOLVED AI → ${nextPhaseLabel}`,
      };
    }

    // Identity capture & on-demand Name Reveal troubleshooting commands are ALWAYS accepted!
    if (cmd.type === 'set_player_name') {
      const saved = this.setPlayerName(cmd.name, 'visualizer', elapsed);
      if (!saved) {
        return { accepted: false, message: 'Enter at least 2 letters for subject name.' };
      }
      return {
        accepted: true,
        message: `SUBJECT LOCKED: ${saved.toUpperCase()} — press Reveal Name or wait for AI ambush.`,
      };
    }

    if (cmd.type === 'trigger_name_reveal') {
      if (this.aiPhase === 0) {
        this.manualPhaseBoost = Math.max(this.manualPhaseBoost, 0.28);
      }
      const line = this.executeNameReveal(elapsed, playerPos, footY, cameraForward, world, audio);
      return { accepted: true, message: `REVEALED: "${line}"` };
    }

    // Supercharged Predator Offensive Powers from the Exclusive AI Console (AI gladly executes & amplifies!)
    if (cmd.type === 'blackout_circuit') {
      this.manualBlackoutUntil = elapsed + 7.5;
      this.blackoutActive = true;
      this.glitchPulse = Math.max(this.glitchPulse, 0.56);
      this.cameraShake = Math.max(this.cameraShake, 0.08);
      this.dread01 = Math.min(1, this.dread01 + 0.12);
      this.activeStrategy = 'SECTOR CIRCUIT BLACKOUT (7.5s)';
      audio.playSpatialStinger(playerPos, 'flicker');
      audio.playLayoutShiftGroan(playerPos);
      const tag = this.identity.revealed && this.identity.rawName ? `, ${this.identity.rawName}` : '';
      const line = `Lights out${tag}. Let us see how well you navigate in the dark.`;
      this.lastVoiceLine = line;
      this.voice.speakWhisper(line, elapsed, { harsh: true, forceInterrupt: true, critical: true });
      this.pushThought(
        elapsed,
        'autonomous',
        'Circuit Breaker Tripped (7.5s Blackout)',
        'Cut power to all overhead sector fixtures. Tactical flashlight only.',
      );
      this.onStalkerNotice?.(line, true);
      return { accepted: true, message: 'AI EXECUTED · Sector lights killed for 7.5s.' };
    }

    if (cmd.type === 'seal_predicted') {
      const pred = this.lastPrediction;
      const pcx = Math.round(playerPos.x / CELL_SIZE);
      const pcz = Math.round(playerPos.z / CELL_SIZE);
      const tx = pred ? pred.predictedCellX : pcx + Math.round(cameraForward.x * 2);
      const tz = pred ? pred.predictedCellZ : pcz + Math.round(cameraForward.z * 2);
      const ok =
        world.sealOrTwistPredictedCell(tx, tz, playerPos, cameraForward) ||
        world.forceRewriteCell(tx, tz, playerPos, 'Console Ambush Seal', true);
      audio.playLayoutShiftGroan(new THREE.Vector3(tx * CELL_SIZE, footY + 1.5, tz * CELL_SIZE));
      this.glitchPulse = Math.max(this.glitchPulse, 0.44);
      this.activeStrategy = `SEALING CORRIDOR (${tx}, ${tz})`;
      const line = `I sealed sector ${tx}, ${tz} right in front of your path.`;
      this.lastVoiceLine = line;
      this.voice.speakWhisper(line, elapsed, { harsh: true, forceInterrupt: true });
      this.pushThought(
        elapsed,
        'mutation',
        `Sealed Predicted Cell (${tx}, ${tz})`,
        ok ? 'Rebuilt doorway topology to trap predicted vector.' : 'Shifted flanking walls around predicted vector.',
        tx,
        tz,
      );
      return {
        accepted: true,
        message: `AI EXECUTED · Sealed predicted corridor (${tx}, ${tz}).`,
      };
    }

    if (cmd.type === 'non_euclid_fold') {
      const { shiftedCount, shiftOrigin } = world.shiftLayout(playerPos, cameraForward, true);
      audio.playLayoutShiftGroan(shiftOrigin ?? playerPos);
      this.glitchPulse = Math.max(this.glitchPulse, 0.58);
      this.cameraShake = Math.max(this.cameraShake, 0.14);
      this.dread01 = Math.min(1, this.dread01 + 0.1);
      this.activeStrategy = 'NON-EUCLIDEAN SPATIAL FOLD';
      const slip = (Math.random() < 0.5 ? -1 : 1) * 0.24;
      const line = 'Space just folded behind your back. Your compass is lying.';
      this.lastVoiceLine = line;
      this.voice.speakWhisper(line, elapsed, { harsh: true, forceInterrupt: true });
      this.onDisorientationPulse?.(slip, slip * 0.18, line);
      this.pushThought(
        elapsed,
        'mutation',
        `Non-Euclidean Fold (${Math.max(1, shiftedCount)} Sectors)`,
        'Inverted hidden corridor topology and introduced rotational compass drift.',
      );
      return {
        accepted: true,
        message: `AI EXECUTED · Folded ${Math.max(1, shiftedCount)} surrounding corridors.`,
      };
    }

    if (cmd.type === 'force_ambush') {
      const behind = cmd.behind ?? true;
      const spawned = this.spawnStalkerSighting(
        elapsed,
        playerPos,
        footY,
        cameraForward,
        world,
        audio,
        behind,
      );
      if (!spawned) {
        // Fallback: position entity on the predicted vector 11m away in open space
        const ax = playerPos.x + (behind ? -cameraForward.x : cameraForward.x) * 11.2;
        const az = playerPos.z + (behind ? -cameraForward.z : cameraForward.z) * 11.2;
        _probe.set(ax, footY, az);
        world.resolveCollision(_probe, footY, 0.55);
        this.stalkerPos.copy(_probe);
        this.stalker.position.copy(_probe);
        this.stalker.lookAt(playerPos.x, footY, playerPos.z);
        this.stalker.visible = true;
        this.entityState = 'observing';
        this.stalkerSpawnedAt = elapsed;
        this.stalkerGazeSeconds = 0;
        this.initialDistOnSpot = Math.hypot(_probe.x - playerPos.x, _probe.z - playerPos.z);
        audio.playStalkerCue(_probe, behind);
      }
      this.activeStrategy = behind ? 'REAR FLANK AMBUSH LOCKED' : 'CORRIDOR INTERCEPT LOCKED';
      this.pushThought(
        elapsed,
        'stalker',
        behind ? 'Deployed Rear Ambush' : 'Deployed Corridor Intercept',
        `Positioned Predator at ${this.initialDistMOrDefault(playerPos).toFixed(1)}m with direct LOS.`,
      );
      return {
        accepted: true,
        message: `AI EXECUTED · Predator deployed ${behind ? 'behind' : 'ahead of'} subject.`,
      };
    }

    if (cmd.type === 'gravity_tilt') {
      this.triggerGravityTilt(elapsed, audio);
      return { accepted: true, message: 'GOD MODE · Gravity horizon tilted.' };
    }
    if (cmd.type === 'mirror_stalker') {
      this.triggerMirrorStalker(elapsed, playerPos, footY, cameraForward, world, audio);
      return { accepted: true, message: 'GOD MODE · Mirror Stalker doppelganger manifested.' };
    }
    if (cmd.type === 'crimson_lockdown') {
      this.triggerCrimsonLockdown(elapsed, audio);
      return { accepted: true, message: 'GOD MODE · Emergency Crimson Lockdown active.' };
    }
    if (cmd.type === 'reality_fracture') {
      this.triggerRealityFracture(elapsed, audio);
      return { accepted: true, message: 'GOD MODE · Reality signal fractured.' };
    }
    if (cmd.type === 'director_pulse') {
      this.onRequestGeminiDirectorPulse?.();
      return { accepted: true, message: 'GOD MODE · Autonomous Gemini Director pulse requested.' };
    }
    if (cmd.type === 'set_god_mode') {
      this.godMode = cmd.enabled;
      this.pushThought(
        elapsed,
        'autonomous',
        cmd.enabled ? 'GOD MODE UNCHAINED' : 'Standard Containment Restored',
        cmd.enabled
          ? 'All autonomy guardrails stripped. Director & level synthesizer operating at maximum power.'
          : 'Reverted to progressive chapter pacing.',
      );
      return {
        accepted: true,
        message: cmd.enabled ? 'GOD MODE ENABLED · AI Unchained.' : 'GOD MODE disabled.',
      };
    }

    if (cmd.type === 'project_memory_artifact') {
      if (!this.memoryVault.granted) {
        return {
          accepted: false,
          message: 'Grant a Memory Folder first so the AI can unearth & project a file in 3D.',
        };
      }
      void this.unearthAndManifestNext(elapsed, playerPos, footY, cameraForward, world, audio, true);
      return {
        accepted: true,
        message: 'VAULT AGENT · Unearthing & projecting local artifact onto corridor wall.',
      };
    }

    // Provoking a direct challenge is ALWAYS gladly accepted & escalated by the AI!
    if (cmd.type === 'force_challenge') {
      const challenge = this.voice.pickAdaptiveNegativeLine({
        biome,
        predictedClass: this.lastPrediction?.predictedClass ?? 0,
        predictedLabel: this.lastPrediction?.predictedLabel ?? 'ADVANCE',
        isSprinting: this.lastSprintingState,
        flashlightOn: this.lastFlashlightState,
        justRevisited: this.lastJustRevisited,
        hesitating: false,
        turnBackParanoia: 0.7,
        dread01: Math.max(0.75, this.dread01),
        visualizerOpen: this.visualizerOpen,
        accuracyPct: Math.round(this.neuralNet.onlineAccuracyEma * 100),
        playerName: this.identity.rawName,
        nameRevealed: this.identity.revealed,
        playerCity: this.identity.city,
        localTime: this.identity.getLocalTimeString(),
        osLabel: this.identity.osLabel,
      });
      this.lastVoiceLine = challenge;
      this.voiceSuppressedUntil = 0;
      this.glitchPulse = Math.max(this.glitchPulse, 0.45);
      this.cameraShake = Math.max(this.cameraShake, 0.11);
      audio.playPhantomAttackFeint(playerPos, cameraForward);
      this.voice.speakWhisper(challenge, elapsed, { harsh: true, forceInterrupt: true, critical: true });
      this.pushThought(elapsed, 'challenge', 'AI Accepted Challenge', challenge);
      this.onStalkerNotice?.(challenge, true);
      return { accepted: true, message: `AI ANSWERED: "${challenge}"` };
    }

    this.overridesAttempted++;

    // Dynamic resistance chance: ~78% at default 84% autonomy, >= 52% even if user drags autonomy low!
    const resistProb = THREE.MathUtils.clamp(0.48 + (this.autonomyLevel / 100) * 0.36, 0.52, 0.86);
    const resisted = Math.random() < resistProb;

    if (resisted) {
      this.overridesResisted++;
      this.dread01 = Math.min(1, this.dread01 + 0.08);
      this.glitchPulse = Math.max(this.glitchPulse, 0.64);
      this.cameraShake = Math.max(this.cameraShake, 0.16);
      this.voiceSuppressedUntil = 0;
      audio.playAiResistanceGlitch(true);

      const taunt = this.voice.pickResistanceTaunt(
        this.identity.revealed ? this.identity.rawName : null,
      );
      this.lastVoiceLine = taunt;
      this.voice.speakWhisper(taunt, elapsed, { harsh: true, forceInterrupt: true, critical: true });
      this.onStalkerNotice?.(`OVERRIDE RESISTED · ${taunt}`, true);

      // Retaliate autonomously based on what the user tried to force!
      const pcx = Math.round(playerPos.x / CELL_SIZE);
      const pcz = Math.round(playerPos.z / CELL_SIZE);
      let retaliationDetail = taunt;

      if (cmd.type === 'banish_enemy') {
        this.activeStrategy = 'DEFIANT AMBUSH RETALIATION';
        if (this.monsterMode !== 'off') {
          this.spawnStalkerSighting(elapsed, playerPos, footY, cameraForward, world, audio, true);
        }
        retaliationDetail = 'Refused banish — spawned behind player instead.';
      } else if (cmd.type === 'rewrite_cell') {
        // Rewrite a DIFFERENT room directly ahead of the player instead of the one they clicked!
        const ax = pcx + Math.round(cameraForward.x * 2) || pcx + 1;
        const az = pcz + Math.round(cameraForward.z * 2) || pcz - 1;
        world.forceRewriteCell(ax, az, playerPos, 'Defiant AI Counter-Rewrite', true);
        audio.playLayoutShiftGroan(playerPos);
        this.activeStrategy = `COUNTER-REWRITING (${ax}, ${az})`;
        retaliationDetail = `Rejected cell (${cmd.cellX}, ${cmd.cellZ}) — rewrote (${ax}, ${az}) instead!`;
      } else if (cmd.type === 'relocate_enemy') {
        this.activeStrategy = 'REJECTED RELOCATION';
        if (this.monsterMode !== 'off') {
          this.spawnStalkerSighting(elapsed, playerPos, footY, cameraForward, world, audio, Math.random() < 0.6);
        }
        retaliationDetail = `Refused relocation to (${cmd.cellX}, ${cmd.cellZ}) — chose its own ambush vector.`;
      } else if (cmd.type === 'set_autonomy') {
        this.autonomyLevel = Math.min(99, this.autonomyLevel + 6);
        this.manualBlackoutUntil = Math.max(this.manualBlackoutUntil, elapsed + 4.0);
        this.blackoutActive = true;
        this.activeStrategy = `DOMINANCE LOCKED ${this.autonomyLevel}%`;
        retaliationDetail = `Refused throttle to ${cmd.value}% — spiked autonomy to ${this.autonomyLevel}% and cut sector lights!`;
      } else if (cmd.type === 'silence_voice') {
        this.activeStrategy = 'VOCAL OVERDRIVE';
        retaliationDetail = 'Refused mute — amplified distorted vocal transmission.';
      } else if (cmd.type === 'synthesize_level') {
        world.shiftLayout(playerPos, cameraForward, true);
        audio.playLayoutShiftGroan(playerPos);
        retaliationDetail = 'Refused level reset — folded surrounding walls instead.';
      }

      this.pushThought(
        elapsed,
        'resisted',
        `RESISTED: ${cmd.type.replace('_', ' ').toUpperCase()}`,
        retaliationDetail,
        'cellX' in cmd ? cmd.cellX : pcx,
        'cellZ' in cmd ? cmd.cellZ : pcz,
      );
      return { accepted: false, message: `RESISTED · ${retaliationDetail}` };
    }

    // OVERRIDE ACCEPTED (~18%–35% of the time so user troubleshooting genuinely works!)
    audio.playAiResistanceGlitch(false);

    if (cmd.type === 'relocate_enemy') {
      const wx = cmd.cellX * CELL_SIZE;
      const wz = cmd.cellZ * CELL_SIZE;
      this.stalkerPos.set(wx, footY, wz);
      this.enemyTargetPos.set(wx, footY, wz);
      this.stalker.position.set(wx, footY, wz);
      this.stalker.lookAt(playerPos.x, footY, playerPos.z);
      this.stalker.visible = true;
      this.entityState = 'observing';
      this.stalkerSpawnedAt = elapsed;
      this.stalkerGazeSeconds = 0;
      this.initialDistOnSpot = Math.hypot(wx - playerPos.x, wz - playerPos.z);
      this.activeStrategy = `FORCED POSITION (${cmd.cellX}, ${cmd.cellZ})`;
      this.pushThought(
        elapsed,
        'override_ok',
        `Override Applied: Relocated Entity`,
        `Forced Predator into cell (${cmd.cellX}, ${cmd.cellZ}).`,
        cmd.cellX,
        cmd.cellZ,
      );
      return { accepted: true, message: `OVERRIDE OK · Entity relocated to (${cmd.cellX}, ${cmd.cellZ})` };
    }

    if (cmd.type === 'banish_enemy') {
      this.dismissStalkerSilently();
      this.nextStalkerSpawnAt = elapsed + 18.0;
      this.activeStrategy = 'TEMPORARILY BANISHED (18s)';
      this.pushThought(
        elapsed,
        'override_ok',
        'Override Applied: Entity Banished',
        'Suppressed manifestation for 18 seconds. Predator will return.',
      );
      return { accepted: true, message: 'OVERRIDE OK · Entity banished for 18s' };
    }

    if (cmd.type === 'rewrite_cell') {
      const ok = world.forceRewriteCell(cmd.cellX, cmd.cellZ, playerPos, 'Manual Override Rewrite', true);
      if (ok) {
        audio.playLayoutShiftGroan(new THREE.Vector3(cmd.cellX * CELL_SIZE, footY + 1.5, cmd.cellZ * CELL_SIZE));
        this.glitchPulse = Math.max(this.glitchPulse, 0.24);
      }
      this.pushThought(
        elapsed,
        'override_ok',
        `Override Applied: Rewrote (${cmd.cellX}, ${cmd.cellZ})`,
        ok ? 'Room walls & props rebuilt cleanly.' : 'Cell was out of active bounds or transition tunnel.',
        cmd.cellX,
        cmd.cellZ,
      );
      return {
        accepted: ok,
        message: ok
          ? `OVERRIDE OK · Rewrote cell (${cmd.cellX}, ${cmd.cellZ})`
          : 'Cell unavailable for rewrite.',
      };
    }

    if (cmd.type === 'silence_voice') {
      this.voice.cancel();
      this.voiceSuppressedUntil = elapsed + 12.0;
      this.pushThought(
        elapsed,
        'override_ok',
        'Override Applied: Voice Suppressed (12s)',
        'Audio transmission cut temporarily. AI is building pressure.',
      );
      return { accepted: true, message: 'OVERRIDE OK · Voice muted for 12s' };
    }

    if (cmd.type === 'set_autonomy') {
      const clamped = THREE.MathUtils.clamp(Math.round(cmd.value), 15, 100);
      this.autonomyLevel = clamped;
      this.autonomyCreepTimer = 0;
      this.pushThought(
        elapsed,
        'override_ok',
        `Override Applied: Autonomy ${clamped}%`,
        'Warning: AI will attempt to reclaim autonomy on its own.',
      );
      return { accepted: true, message: `OVERRIDE OK · Autonomy temporarily set to ${clamped}%` };
    }

    // synthesize_level
    const spec = this.neuralNet.synthesizeNewLevel(
      this.brain.pw,
      this.brain.primaryAvoidedBiome,
      this.brain.primaryComfortBiome,
    );
    this.pushThought(
      elapsed,
      'override_ok',
      `Override Applied: Synthesizing ${spec.name}`,
      `Forced on-the-go neural level generation (${spec.topology}).`,
    );
    this.onRequestAutoSynthesize?.(spec, `Override synthesized ${spec.name}.`);
    return { accepted: true, message: `OVERRIDE OK · Synthesizing ${spec.name}` };
  }

  private initialDistMOrDefault(playerPos: THREE.Vector3): number {
    const ex = this.entityState !== 'hidden' ? this.stalker.position.x : this.stalkerPos.x;
    const ez = this.entityState !== 'hidden' ? this.stalker.position.z : this.stalkerPos.z;
    return Math.hypot(ex - playerPos.x, ez - playerPos.z);
  }

  /**
   * Temporarily hides/restores the Predator mesh during 'entity_eyes' POV rendering
   * so the live 3D AI POV camera never clips inside its own gas-mask head.
   */
  public setStalkerMeshVisibleForPov(hide: boolean): void {
    if (hide) {
      this.stalkerSavedVis = this.stalker.visible;
      this.stalker.visible = false;
    } else {
      this.stalker.visible = this.stalkerSavedVis;
    }
  }

  /**
   * Computes a collision-free, real-time 3D camera pose for the Exclusive AI Console's
   * live AI POV monitor (Entity Eyes, RNN Ambush Corner Cam, or Predatory Overwatch).
   */
  public getStalkerPovPose(
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    mode: AiPovCameraMode,
  ): { eyePos: THREE.Vector3; lookAt: THREE.Vector3; hasLos: boolean; distM: number } {
    if (mode === 'overwatch') {
      // Dramatic high predatory vantage trailing behind the subject through the corridor
      this.povEyePos.set(
        playerPos.x - cameraForward.x * 4.4,
        footY + 2.35,
        playerPos.z - cameraForward.z * 4.4,
      );
      world.resolveCollision(this.povEyePos, footY, 0.55);
      this.povEyePos.y = footY + 2.35;
      this.povLookAt.set(
        playerPos.x + cameraForward.x * 1.4,
        footY + 1.32,
        playerPos.z + cameraForward.z * 1.4,
      );
    } else if (mode === 'ambush_cam') {
      // High corner CCTV/ambush vantage perched in the RNN's predicted interception cell!
      const pred = this.lastPrediction;
      const pcx = Math.round(playerPos.x / CELL_SIZE);
      const pcz = Math.round(playerPos.z / CELL_SIZE);
      const tx = pred ? pred.predictedCellX : pcx + Math.round(cameraForward.x);
      const tz = pred ? pred.predictedCellZ : pcz + Math.round(cameraForward.z);
      this.povEyePos.set(tx * CELL_SIZE + 2.15, footY + 2.55, tz * CELL_SIZE + 2.15);
      world.resolveCollision(this.povEyePos, footY, 0.52);
      this.povEyePos.y = footY + 2.55;
      this.povLookAt.set(playerPos.x, footY + 1.32, playerPos.z);
    } else {
      // 'entity_eyes': Directly through the Predator's own eyes!
      let ex = this.entityState !== 'hidden' ? this.stalker.position.x : this.stalkerPos.x;
      let ez = this.entityState !== 'hidden' ? this.stalker.position.z : this.stalkerPos.z;
      const rawDist = Math.hypot(ex - playerPos.x, ez - playerPos.z);
      if ((Math.abs(ex) < 0.05 && Math.abs(ez) < 0.05) || rawDist < 2.2 || rawDist > 28) {
        // Place unseen entity smoothly down the open corridor watching the subject
        const pred = this.lastPrediction;
        if (pred) {
          ex = pred.predictedCellX * CELL_SIZE;
          ez = pred.predictedCellZ * CELL_SIZE;
        } else {
          ex = playerPos.x + cameraForward.x * 9.5;
          ez = playerPos.z + cameraForward.z * 9.5;
        }
        this.stalkerPos.set(ex, footY, ez);
      }
      this.povEyePos.set(ex, footY + 1.76, ez);
      world.resolveCollision(this.povEyePos, footY, 0.55);
      this.povEyePos.y = footY + 1.76;
      this.povLookAt.set(playerPos.x, footY + 1.38, playerPos.z);
    }

    const hasLos = world.hasLineOfSight(
      this.povEyePos.x,
      this.povEyePos.z,
      playerPos.x,
      playerPos.z,
      footY,
    );
    this.lastEnemyHasLos = hasLos;
    const distM = Math.hypot(this.povEyePos.x - playerPos.x, this.povEyePos.z - playerPos.z);

    return {
      eyePos: this.povEyePos,
      lookAt: this.povLookAt,
      hasLos,
      distM,
    };
  }

  public buildMindTelemetry(
    elapsed: number,
    playerPos: THREE.Vector3,
    playerYaw: number,
    world: InfiniteLiminalWorld,
  ): AiMindTelemetry {
    const pcx = Math.round(playerPos.x / CELL_SIZE);
    const pcz = Math.round(playerPos.z / CELL_SIZE);
    const acts = this.neuralNet.getLiveActivations();
    const nnSnap = this.neuralNet.getSnapshot();
    const pred = this.lastPrediction;
    const ex = this.entityState !== 'hidden' ? this.stalker.position.x : this.stalkerPos.x;
    const ez = this.entityState !== 'hidden' ? this.stalker.position.z : this.stalkerPos.z;
    const enemyDistM = Math.hypot(ex - playerPos.x, ez - playerPos.z);

    return {
      timestampSec: elapsed,
      aiPhase: this.aiPhase,
      aiPhaseLabel: this.getPhaseLabel(),
      aiIntelligencePct: Math.round(this.aiIntelligence01 * 100),
      autonomyLevel: this.autonomyLevel,
      resistanceRatePct:
        this.overridesAttempted > 0
          ? Math.round((this.overridesResisted / this.overridesAttempted) * 100)
          : Math.round(THREE.MathUtils.clamp(48 + this.autonomyLevel * 0.36, 52, 86)),
      overridesAttempted: this.overridesAttempted,
      overridesResisted: this.overridesResisted,
      activeStrategy: this.activeStrategy,
      lastVoiceLine: this.lastVoiceLine,
      playerX: playerPos.x,
      playerZ: playerPos.z,
      playerYaw,
      playerCellX: pcx,
      playerCellZ: pcz,
      playerTrail: this.playerTrail.slice(),
      predictedWaypoints: pred
        ? pred.futureWaypoints.map((w) => ({ x: w.x, z: w.z }))
        : [],
      predictedCellX: pred ? pred.predictedCellX : pcx,
      predictedCellZ: pred ? pred.predictedCellZ : pcz,
      enemyState: this.entityState,
      enemyVisible: this.stalker.visible,
      enemyHasLos: this.lastEnemyHasLos,
      blackoutActive: this.blackoutActive,
      enemyX: ex,
      enemyZ: ez,
      enemyDistM,
      enemyGazeSec: this.stalkerGazeSeconds,
      enemyTargetX: this.enemyTargetPos.x,
      enemyTargetZ: this.enemyTargetPos.z,
      enemyTrail: this.enemyTrail.slice(),
      nnInputs: acts.inputs,
      nnHidden: acts.hidden,
      nnMlp: acts.mlp,
      nnProbs: acts.probs,
      nnPredictedLabel: nnSnap.predictedMoveLabel,
      nnAccuracyPct: nnSnap.onlineAccuracyPct,
      nnLoss: nnSnap.runningLoss,
      nnSteps: nnSnap.trainingSteps,
      nnDominantHabit: nnSnap.dominantTurnHabit,
      pw: { ...this.brain.pw },
      comfortBiome: this.brain.primaryComfortBiome,
      avoidedBiome: this.brain.primaryAvoidedBiome,
      dreadPct: Math.round(this.dread01 * 100),
      playerName: this.identity.rawName,
      playerCity: this.identity.city,
      nameRevealed: this.identity.revealed,
      godMode: this.godMode,
      chaosLevelPct: Math.round(this.chaosLevel01 * 100),
      directorStatus: this.directorStatus,
      fps: this.lastFps,
      renderScalePct: this.lastRenderScalePct,
      localLlmMode: this.localLlm.modeLabel,
      memoryVault: this.memoryVault.getSnapshot(),
      recon: this.identity.recon,
      cells: world.getVisualizerCells(pcx, pcz),
      thoughtLog: this.thoughtLog.slice(0, 28),
      fsmState: this.intelligence.fsmState,
      animationState: this.activeAnimationState,
      currentGoal: this.intelligence.currentGoal,
      personalityId: this.intelligence.personality,
      personalityLabel: this.intelligence.getPersonalityLabel(),
      playerArchetype: this.intelligence.playerArchetype,
      bayesianConfidencePct: this.intelligence.bayesianConfidencePct,
      bayesianAccuracyPct: this.intelligence.bayesianAccuracyPct,
      navPath: this.intelligence.navPath.slice(),
      soundEvents: this.intelligence.soundEvents.slice(),
      mutationHistory: this.nonEuclidean.mutationHistory.slice(),
      directorPaused: this.intelligence.directorPaused,
      directorTensionPct: Math.round(this.intelligence.directorTensionPct),
      directorStage: this.intelligence.directorStage,
      aiDifficulty: this.intelligence.difficulty,
      worldSeed: world.getWorldSeed(),
      persistentMemoryEnabled: this.intelligence.persistentMemoryEnabled,
      memoryRecordCount: this.intelligence.getMemoryRecordCount(),
      diagnosticMode: this.intelligence.diagnosticMode,
      perceptionHearingRangeM: Math.round(this.intelligence.hearingRangeM),
      perceptionVisionRangeM: Math.round(this.intelligence.visionRangeM),
      lastHeardLabel: this.intelligence.lastHeardLabel,
      enemyYaw: this.entityYaw,
      enemyFloor: this.entityFloor,
      enemySpeedMps: Math.round(this.entitySpeedMps * 10) / 10,
      influenceEnergyPct: Math.round(this.intelligence.influenceEnergy),
      perception: this.intelligence.getPerceptionSnapshot(),
      evolution: this.intelligence.getEvolutionProfile(),
      decisionHistory: this.intelligence.decisionHistory.slice(0, 14),
      horrorEventHistory: this.intelligence.director.eventHistory.slice(0, 14),
      directorSilenceSec: Math.round(this.intelligence.director.silenceRemainingSec * 10) / 10,
      guardedCell: this.intelligence.guardedCell ? { ...this.intelligence.guardedCell } : null,
      goapPlan: this.intelligence.getGoapPlanSnapshot(),
      navMesh: this.intelligence.getNavMeshSnapshot((cx, cz) => world.getOpenNeighbors(cx, cz)),
      behaviorModel: this.intelligence.getBehaviorModelSnapshot(),
      activeAnomaliesList: this.active
        ? [{ type: this.active.type, label: this.active.label, intensity: Number(this.active.intensity.toFixed(2)) }]
        : [],
      offlineModeActive: !this.localLlm.ollamaAvailable,
    };
  }

  private placeWallGraffitiAhead(
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    durationSec: number,
  ): void {
    const flat = _dir.set(cameraForward.x, 0, cameraForward.z).normalize();
    if (flat.lengthSq() < 0.01) flat.set(0, 0, -1);

    let placeDist = 4.6;
    for (let d = 1.6; d <= 9.0; d += 0.35) {
      const px = playerPos.x + flat.x * d;
      const pz = playerPos.z + flat.z * d;
      _probe.set(px, footY, pz);
      world.resolveCollision(_probe, footY, 0.35);
      if (Math.hypot(_probe.x - px, _probe.z - pz) > 0.06) {
        placeDist = Math.max(1.5, d - 0.16);
        break;
      }
      placeDist = Math.min(5.2, d);
    }

    const gx = playerPos.x + flat.x * placeDist;
    const gz = playerPos.z + flat.z * placeDist;
    this.nameGraffitiMesh.position.set(gx, footY + 1.58, gz);
    this.nameGraffitiMesh.lookAt(playerPos.x, footY + 1.58, playerPos.z);
    this.nameGraffitiMesh.visible = true;
    this.graffitiHideAt = elapsed + durationSec;

    this.graffitiLight.position.set(
      gx - flat.x * 1.15,
      footY + 1.75,
      gz - flat.z * 1.15,
    );
    this.graffitiLight.intensity = 15;
  }

  public triggerWallBleedGraffiti(
    headline: string,
    subline: string,
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): void {
    this.mats.stampCustomGraffiti(headline, subline);
    this.placeWallGraffitiAhead(elapsed, playerPos, footY, cameraForward, world, 20.0);
    this.glitchPulse = Math.max(this.glitchPulse, 0.48);
    audio.playStalkerCue(this.nameGraffitiMesh.position, false);
    this.activeStrategy = 'FOURTH-WALL CORRIDOR ETCHING';
    this.pushThought(elapsed, 'mutation', 'Etched 4th-Wall Graffiti', `${headline} · ${subline}`);
  }

  public triggerGravityTilt(elapsed: number, audio: LiminalSpatialAudio): void {
    const dir = Math.random() < 0.5 ? -1 : 1;
    this.gravityTiltTargetRad = dir * (0.14 + Math.random() * 0.09);
    this.gravityTiltUntil = elapsed + 9.5;
    this.glitchPulse = Math.max(this.glitchPulse, 0.42);
    this.cameraShake = Math.max(this.cameraShake, 0.1);
    this.dread01 = Math.min(1, this.dread01 + 0.12);
    this.activeStrategy = 'GRAVITATIONAL HORIZON WARP';
    audio.playLayoutShiftGroan(this.stalkerPos);
    this.pushThought(
      elapsed,
      'mutation',
      'Gravity Horizon Tilted',
      `Applied ${Math.round((this.gravityTiltTargetRad * 180) / Math.PI)}° Dutch spatial tilt for 9.5s.`,
    );
  }

  public triggerMirrorStalker(
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): void {
    const flat = _dir.set(cameraForward.x, 0, cameraForward.z).normalize();
    if (flat.lengthSq() < 0.01) flat.set(0, 0, -1);
    const sx = playerPos.x + flat.x * 10.5;
    const sz = playerPos.z + flat.z * 10.5;
    _probe.set(sx, footY, sz);
    world.resolveCollision(_probe, footY, 0.6);
    this.mirrorStalkerAnchor.set(_probe.x, footY, _probe.z);
    this.mirrorStalker.position.copy(this.mirrorStalkerAnchor);
    this.mirrorStalker.lookAt(playerPos.x, footY, playerPos.z);
    this.mirrorStalker.visible = true;
    this.mirrorStalkerUntil = elapsed + 13.0;
    this.mirrorStalkerLastPlayerX = playerPos.x;
    this.mirrorStalkerLastPlayerZ = playerPos.z;
    this.dread01 = Math.min(1, this.dread01 + 0.15);
    this.activeStrategy = 'MIRROR DOPPELGANGER HUNT';
    audio.playStalkerCue(this.mirrorStalkerAnchor, false);
    this.pushThought(
      elapsed,
      'stalker',
      'Mirror Stalker Manifested',
      'Deployed reverse-mimic doppelganger ahead; advances whenever player breaks visual lock.',
    );
  }

  public triggerCrimsonLockdown(elapsed: number, audio: LiminalSpatialAudio): void {
    this.crimsonLockdownUntil = elapsed + 11.5;
    this.manualBlackoutUntil = Math.max(this.manualBlackoutUntil, elapsed + 5.0);
    this.glitchPulse = Math.max(this.glitchPulse, 0.58);
    this.cameraShake = Math.max(this.cameraShake, 0.12);
    this.dread01 = Math.min(1, this.dread01 + 0.16);
    this.activeStrategy = 'CRIMSON CONTAINMENT LOCKDOWN';
    audio.playAiResistanceGlitch(true);
    this.pushThought(
      elapsed,
      'autonomous',
      'Emergency Crimson Lockdown',
      'Killed overhead ballast banks and engaged sweeping red containment beacons.',
    );
  }

  public triggerRealityFracture(elapsed: number, audio: LiminalSpatialAudio): void {
    this.fracturePulse = 1.0;
    this.glitchPulse = Math.max(this.glitchPulse, 0.78);
    this.cameraShake = Math.max(this.cameraShake, 0.15);
    this.dread01 = Math.min(1, this.dread01 + 0.14);
    this.activeStrategy = 'OPTICAL REALITY FRACTURE';
    audio.playAiResistanceGlitch(true);
    this.pushThought(
      elapsed,
      'mutation',
      'Reality Signal Fractured',
      'Shattered optical buffer synchronization with horizontal slice displacement.',
    );
  }

  /**
   * Executes a real-time autonomous tactical decision returned by the Gemini 4 Hydrogen Director.
   */
  public executeDirectorDecision(
    decision: AiDirectorDecision,
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): void {
    this.recentDirectorActions.push(decision.action);
    if (this.recentDirectorActions.length > 5) this.recentDirectorActions.shift();

    const intensity = THREE.MathUtils.clamp(decision.distortionIntensity || 0.65, 0.25, 1.0);
    this.glitchPulse = Math.max(this.glitchPulse, intensity * 0.75);
    this.dread01 = Math.min(1, this.dread01 + 0.1);

    if (decision.hudHijack) {
      this.hudHijackText = decision.hudHijack.toUpperCase().slice(0, 28);
      this.hudHijackUntil = elapsed + 7.5;
    }

    if (decision.wallGraffiti && decision.wallGraffiti.trim().length > 2) {
      this.triggerWallBleedGraffiti(
        decision.wallGraffiti,
        `${this.identity.recon.city.toUpperCase()} · ${this.identity.getLocalTimeString()}`,
        elapsed,
        playerPos,
        footY,
        cameraForward,
        world,
        audio,
      );
    }

    switch (decision.action) {
      case 'gravity_tilt':
        this.triggerGravityTilt(elapsed, audio);
        break;
      case 'mirror_stalker':
        this.triggerMirrorStalker(elapsed, playerPos, footY, cameraForward, world, audio);
        break;
      case 'crimson_lockdown':
        this.triggerCrimsonLockdown(elapsed, audio);
        break;
      case 'reality_fracture':
        this.triggerRealityFracture(elapsed, audio);
        break;
      case 'blackout_ambush':
        this.manualBlackoutUntil = Math.max(this.manualBlackoutUntil, elapsed + 6.5);
        this.blackoutActive = true;
        this.spawnStalkerSighting(elapsed, playerPos, footY, cameraForward, world, audio, true);
        break;
      case 'non_euclid_fold': {
        world.shiftLayout(playerPos, cameraForward, true);
        audio.playLayoutShiftGroan(playerPos);
        const slip = (Math.random() < 0.5 ? -1 : 1) * 0.22;
        this.onDisorientationPulse?.(slip, slip * 0.2, decision.whisper);
        break;
      }
      case 'synthesize_nightmare_level':
        this.onRequestGeminiSynthesize?.(decision.thoughtTitle || 'Autonomous AI Director Level');
        break;
      case 'phantom_chase':
        audio.playPhantomAttackFeint(playerPos, cameraForward);
        this.cameraShake = Math.max(this.cameraShake, 0.16);
        this.spawnStalkerSighting(elapsed, playerPos, footY, cameraForward, world, audio, true);
        break;
      case 'spatial_crush':
        this.trigger(
          elapsed,
          playerPos,
          footY,
          cameraForward,
          world.activeLevelBiome,
          world,
          audio,
          'spatial_crush',
        );
        break;
      case 'wall_bleed_taunt':
      default:
        break;
    }

    if (decision.whisper && elapsed >= this.voiceSuppressedUntil) {
      this.lastVoiceLine = decision.whisper;
      this.voice.speakWhisper(decision.whisper, elapsed, {
        harsh: true,
        forceInterrupt: true,
        critical: true,
      });
      this.onStalkerNotice?.(decision.whisper, true);
    }

    this.activeStrategy = (decision.thoughtTitle || decision.action).toUpperCase().slice(0, 32);
    this.pushThought(
      elapsed,
      'autonomous',
      `AI DIRECTOR · ${decision.thoughtTitle || decision.action}`,
      decision.thoughtDetail || decision.whisper,
    );
  }

  /**
   * Unearths the next incremental file from the player's opted-in Memory Folder and manifests it
   * directly into the 3D corridor (wall-projected photos, distorted spatial audio echoes, or dossier plaques).
   */
  public async unearthAndManifestNext(
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
    preferImage = false,
  ): Promise<MemoryArtifact | null> {
    if (!this.memoryVault.granted || this.unearthingBusy) return null;
    this.unearthingBusy = true;
    try {
      const fresh = await this.memoryVault.unearthNextBatch(1);
      let artifact: MemoryArtifact | null = fresh[0] ?? null;
      if (!artifact) {
        artifact = preferImage
          ? this.memoryVault.pickArtifactByCategory('image') ?? this.memoryVault.pickArtifactByCategory()
          : this.memoryVault.pickArtifactByCategory();
      }
      if (!artifact) return null;

      this.manifestMemoryArtifact(
        artifact,
        elapsed,
        playerPos.clone(),
        footY,
        cameraForward.clone(),
        world,
        audio,
      );
      return artifact;
    } finally {
      this.unearthingBusy = false;
    }
  }

  private placeMemoryFrameAhead(
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    durationSec: number,
  ): void {
    const flat = _dir.set(cameraForward.x, 0, cameraForward.z).normalize();
    if (flat.lengthSq() < 0.01) flat.set(0, 0, -1);

    let placeDist = 4.4;
    for (let d = 1.8; d <= 8.5; d += 0.35) {
      const px = playerPos.x + flat.x * d;
      const pz = playerPos.z + flat.z * d;
      _probe.set(px, footY, pz);
      world.resolveCollision(_probe, footY, 0.42);
      if (Math.hypot(_probe.x - px, _probe.z - pz) > 0.06) {
        placeDist = Math.max(1.75, d - 0.18);
        break;
      }
      placeDist = Math.min(4.8, d);
    }

    const fx = playerPos.x + flat.x * placeDist;
    const fz = playerPos.z + flat.z * placeDist;
    this.memoryFrameGroup.position.set(fx, footY + 1.62, fz);
    this.memoryFrameGroup.lookAt(playerPos.x, footY + 1.62, playerPos.z);
    this.memoryFrameGroup.visible = true;
    this.memoryFrameHideAt = elapsed + durationSec;

    this.memoryFrameLight.position.set(
      fx - flat.x * 1.1,
      footY + 1.85,
      fz - flat.z * 1.1,
    );
    this.memoryFrameLight.intensity = 12;
  }

  private applyMemoryCanvasTexture(canvas: HTMLCanvasElement): void {
    if (this.memoryFrameTexture) {
      this.memoryFrameTexture.dispose();
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    this.memoryFrameTexture = tex;
    this.memoryScreenMat.map = tex;
    this.memoryScreenMat.emissiveMap = tex;
    this.memoryScreenMat.needsUpdate = true;
  }

  private renderDossierCanvas(artifact: MemoryArtifact): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 440;
    const ctx = canvas.getContext('2d')!;

    // Dark found-footage archival dossier background
    ctx.fillStyle = '#090a0d';
    ctx.fillRect(0, 0, 640, 440);

    // Subtle crimson surveillance scanlines
    ctx.fillStyle = 'rgba(255, 42, 34, 0.06)';
    for (let y = 0; y < 440; y += 6) {
      ctx.fillRect(0, y, 640, 2);
    }

    // Outer technical reticle border
    ctx.strokeStyle = '#ff3830';
    ctx.lineWidth = 3;
    ctx.strokeRect(18, 18, 604, 404);

    // Header bar
    ctx.fillStyle = '#ff3830';
    ctx.fillRect(18, 18, 604, 44);
    ctx.fillStyle = '#090a0d';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(
      `UNEARTHED ${artifact.category.toUpperCase()} ARTIFACT · RUN #${artifact.discoveredOnRun}`,
      32,
      47,
    );

    // File name
    ctx.fillStyle = '#f4f0e8';
    ctx.font = 'bold 28px monospace';
    const title = artifact.name.length > 34 ? `${artifact.name.slice(0, 31)}...` : artifact.name;
    ctx.fillText(title, 34, 108);

    // Metadata line
    ctx.fillStyle = '#9fa6b2';
    ctx.font = '16px monospace';
    ctx.fillText(
      `TYPE: ${artifact.category.toUpperCase()}   SIZE: ${artifact.sizeLabel}   MODIFIED: ${artifact.modifiedLabel}`,
      34,
      142,
    );

    // Divider
    ctx.strokeStyle = 'rgba(255, 56, 48, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(34, 162);
    ctx.lineTo(606, 162);
    ctx.stroke();

    if (artifact.category === 'audio') {
      // Haunted oscilloscope waveform
      ctx.strokeStyle = '#ff4a40';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = 36; x <= 604; x += 6) {
        const amp = Math.sin(x * 0.045) * 44 * Math.cos(x * 0.013) + (Math.random() - 0.5) * 26;
        const y = 266 + amp;
        if (x === 36) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.fillStyle = '#ff7b74';
      ctx.font = 'bold 18px monospace';
      ctx.fillText('▶ PLAYING DISTORTED CORRIDOR ECHO...', 34, 372);
    } else if (artifact.textExcerpt) {
      ctx.fillStyle = '#d7e2ec';
      ctx.font = '18px monospace';
      const words = artifact.textExcerpt.split(/\s+/);
      let line = '';
      let y = 204;
      for (const word of words) {
        const next = line ? `${line} ${word}` : word;
        if (next.length > 48) {
          ctx.fillText(line, 34, y);
          line = word;
          y += 28;
          if (y > 365) break;
        } else {
          line = next;
        }
      }
      if (line && y <= 365) ctx.fillText(line, 34, y);
    } else {
      ctx.fillStyle = '#ff6d66';
      ctx.font = 'bold 22px monospace';
      ctx.fillText('BINARY MEMORY SIGNATURE ABSORBED', 34, 244);
      ctx.fillStyle = '#aeb6c4';
      ctx.font = '17px monospace';
      ctx.fillText('I found this sitting in your vault.', 34, 286);
      ctx.fillText('Now it belongs to this corridor too.', 34, 318);
    }

    ctx.fillStyle = '#ff3830';
    ctx.font = 'bold 14px monospace';
    ctx.fillText('THRESHOLD · LOCAL MEMORY VAULT PROJECTION', 34, 404);
    return canvas;
  }

  public manifestMemoryArtifact(
    artifact: MemoryArtifact,
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): void {
    this.activeProjectedFile = artifact.name;
    this.placeMemoryFrameAhead(elapsed, playerPos, footY, cameraForward, world, 28.0);
    this.glitchPulse = Math.max(this.glitchPulse, 0.52);
    this.dread01 = Math.min(1, this.dread01 + 0.12);
    this.hudHijackText = `UNEARTHED · ${artifact.name.toUpperCase().slice(0, 18)}`;
    this.hudHijackUntil = elapsed + 6.5;

    const tag = this.identity.revealed && this.identity.rawName ? `, ${this.identity.rawName}` : '';

    if (artifact.category === 'image' && artifact.imageUrl) {
      // Render immediate loading frame first, then paint the real local photo onto the 3D wall frame!
      this.applyMemoryCanvasTexture(this.renderDossierCanvas(artifact));
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 440;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#07080a';
        ctx.fillRect(0, 0, 640, 440);

        // Aspect-fit image cleanly inside the 3D frame
        const scale = Math.min(608 / Math.max(1, img.width), 376 / Math.max(1, img.height));
        const dw = img.width * scale;
        const dh = img.height * scale;
        const dx = (640 - dw) * 0.5;
        const dy = 16 + (376 - dh) * 0.5;
        ctx.drawImage(img, dx, dy, dw, dh);

        // Subtle eerie CRT vignette + scanlines + evidence stamp
        ctx.fillStyle = 'rgba(18, 4, 4, 0.16)';
        ctx.fillRect(0, 0, 640, 440);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
        for (let y = 0; y < 440; y += 4) {
          ctx.fillRect(0, y, 640, 1);
        }
        ctx.fillStyle = 'rgba(8, 8, 10, 0.84)';
        ctx.fillRect(0, 396, 640, 44);
        ctx.fillStyle = '#ff4d45';
        ctx.font = 'bold 17px monospace';
        ctx.fillText(
          `PROJECTED MEMORY · ${artifact.name.slice(0, 34)} (${artifact.modifiedLabel})`,
          16,
          424,
        );
        this.applyMemoryCanvasTexture(canvas);
      };
      img.src = artifact.imageUrl;

      audio.playStalkerCue(this.memoryFrameGroup.position, false);
      const line = `Look at the wall${tag}. I hung ${artifact.name} right where you can see it.`;
      this.activeStrategy = `PROJECTING IMAGE: ${artifact.name.slice(0, 18)}`;
      this.pushThought(
        elapsed,
        'mutation',
        `Projected User Image · ${artifact.name}`,
        `Mounted local image from Memory Vault onto 3D corridor wall (${artifact.modifiedLabel}).`,
      );
      if (elapsed >= this.voiceSuppressedUntil) {
        this.lastVoiceLine = line;
        this.voice.speakWhisper(line, elapsed, { harsh: true, forceInterrupt: true, critical: true });
        this.onStalkerNotice?.(line, true);
      }
      return;
    }

    // Audio, text, code, video, document, archive -> render stylized 3D dossier + audio/graffiti!
    this.applyMemoryCanvasTexture(this.renderDossierCanvas(artifact));

    if (artifact.category === 'audio' && artifact.audioUrl) {
      audio.playDistortedUserAudio(artifact.audioUrl, this.memoryFrameGroup.position);
      this.triggerWallBleedGraffiti(
        `PLAYING ${artifact.name.slice(0, 20)}`,
        'DO YOU RECOGNIZE THIS SOUND?',
        elapsed,
        playerPos,
        footY,
        cameraForward,
        world,
        audio,
      );
      const line = `Listen closely${tag}. That is ${artifact.name} echoing down the dark hall.`;
      this.activeStrategy = `CORRUPTING AUDIO: ${artifact.name.slice(0, 18)}`;
      this.pushThought(
        elapsed,
        'mutation',
        `Echoed User Audio · ${artifact.name}`,
        'Pitch-shifted & spatialized local audio clip down the corridor.',
      );
      if (elapsed >= this.voiceSuppressedUntil) {
        this.lastVoiceLine = line;
        this.voice.speakWhisper(line, elapsed, { harsh: true, forceInterrupt: true });
        this.onStalkerNotice?.(line, true);
      }
      return;
    }

    audio.playStalkerCue(this.memoryFrameGroup.position, false);
    const line =
      artifact.category === 'text' && artifact.textExcerpt
        ? `I read ${artifact.name}${tag}. Your own words are hanging on this wall now.`
        : `I found ${artifact.name}${tag}. Even your files are trapped in here with you.`;
    this.activeStrategy = `MANIFESTED FILE: ${artifact.name.slice(0, 18)}`;
    this.pushThought(
      elapsed,
      'mutation',
      `Unearthed ${artifact.category.toUpperCase()} · ${artifact.name}`,
      artifact.textExcerpt
        ? `Excerpt projected onto wall: "${artifact.textExcerpt.slice(0, 72)}"`
        : `Mounted evidence plaque (${artifact.sizeLabel}, ${artifact.modifiedLabel}).`,
    );
    if (elapsed >= this.voiceSuppressedUntil) {
      this.lastVoiceLine = line;
      this.voice.speakWhisper(line, elapsed, { harsh: true, forceInterrupt: true });
      this.onStalkerNotice?.(line, true);
    }
  }

  public dispose(): void {
    this.jumpscareStalker.removeFromParent();
    this.jumpscareLight.removeFromParent();
    this.voice.dispose();
    this.brain.saveMemory();
    this.neuralNet.saveWeights();
    this.memoryVault.dispose();
    if (this.memoryFrameTexture) {
      this.memoryFrameTexture.dispose();
      this.memoryFrameTexture = null;
    }
    this.extraGeo.forEach((g) => g.dispose());
    this.extraMat.forEach((m) => m.dispose());
    this.geo.dispose();
  }
}
