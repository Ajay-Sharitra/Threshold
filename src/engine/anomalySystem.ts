import * as THREE from 'three';
import {
  ActiveAnomaly,
  AiEvolutionPhase,
  AiMindTelemetry,
  AiOverrideCommand,
  AiThoughtEvent,
  AnomalyType,
  BiomeType,
  MonsterMode,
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
  public cameraShake = 0;
  public cameraRollTarget = 0;
  public fovOffsetTarget = 0;
  public blackoutActive = false;
  public beingChased = false;
  public dread01 = 0.08;

  // 4-Stage Progressive AI Awakening:
  // Phase 0 (0-24%): Dormant Listening (pure humming Backrooms, AI stays silent & learns)
  // Phase 1 (24-54%): Impossible Geometry (subtle non-Euclidean hallways, rare eerie whispers)
  // Phase 2 (54-80%): Architect Awakening (active room shaping + seamless cross-world fusion)
  // Phase 3 (80-100%): Omniscient Architect (full predictive counter-architecture & horror voice)
  public aiPhase: AiEvolutionPhase = 0;
  public aiIntelligence01 = 0;
  private manualPhaseBoost = 0;

  public monsterMode: MonsterMode = 'stalking';
  public readonly brain: PredatorBrain;
  public readonly neuralNet: PredatorNeuralNet;
  public readonly voice: NegativeWhisperVoice;
  public readonly identity: PlayerIdentityProfiler;
  public lastPrediction: PredictedTrajectory | null = null;

  // Automatic Name Reveal + 3D Wall Graffiti + VHS HUD 4th-Wall Hijack
  public hudHijackText: string | null = null;
  public hudHijackUntil = 0;
  private pendingRevealAt = -1;
  private graffitiHideAt = 0;
  private readonly nameGraffitiMesh: THREE.Mesh;
  private readonly graffitiLight: THREE.PointLight;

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

  // The Reference Gas-Mask Restraint Predator Entity
  private readonly stalker: THREE.Group;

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

  private readonly extraGeo: THREE.BufferGeometry[] = [];
  private readonly extraMat: THREE.Material[] = [];

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.mats = mats;
    this.geo = createPropGeometryCache();
    this.brain = new PredatorBrain();
    this.neuralNet = new PredatorNeuralNet();
    this.voice = new NegativeWhisperVoice();
    this.identity = new PlayerIdentityProfiler();

    this.brain.onInfiltrationEvent = (biome, erosion01, tauntMessage) => {
      const script = this.brain.getTraumaScript(biome);
      if (this.aiPhase >= 1) {
        this.lastVoiceLine = tauntMessage;
        this.voice.speakWhisper(tauntMessage, performance.now() * 0.001, {
          harsh: true,
          forceInterrupt: true,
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

    // 5. Smeared Crimson 3D Corridor Wall Graffiti + Dim Rim Light (for automatic player-name reveal!)
    this.nameGraffitiMesh = buildNameWallGraffiti(mats, this.geo);
    scene.add(this.nameGraffitiMesh);
    this.graffitiLight = new THREE.PointLight(0xff2820, 0, 7.5, 1.7);
    scene.add(this.graffitiLight);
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

    // 2. Ray-probe straight ahead to slap the 3D crimson wall graffiti flush onto the wall facing the player!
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
    this.graffitiHideAt = elapsed + 26.0;

    this.graffitiLight.position.set(
      gx - flat.x * 1.15,
      footY + 1.75,
      gz - flat.z * 1.15,
    );
    this.graffitiLight.intensity = 14;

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

    this.voice.speakWhisper(revealLine, elapsed, { harsh: true, forceInterrupt: true });
    this.onStalkerNotice?.(revealLine, true);
    this.pushThought(
      elapsed,
      'challenge',
      name ? `IDENTITY REVEALED · ${name.toUpperCase()}` : `4TH-WALL REVEAL · ${city.toUpperCase()}`,
      'Hijacked world signage, manifested 3D wall graffiti, and breached camcorder HUD.',
      Math.round(gx / CELL_SIZE),
      Math.round(gz / CELL_SIZE),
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
    if (this.aiPhase >= 2 && elapsed >= this.voiceSuppressedUntil) {
      const tag = this.identity.revealed && this.identity.rawName ? `, ${this.identity.rawName}` : '';
      if (actualBehind) {
        const behindLine = `Turn around${tag}. Look at what is standing behind you.`;
        this.lastVoiceLine = behindLine;
        this.voice.speakWhisper(behindLine, elapsed, { harsh: true, forceInterrupt: true });
        this.onStalkerNotice?.(behindLine, true);
      } else {
        const aheadLine = `Look down the hallway${tag}. I beat you to your own turn. Pathetic.`;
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
        const feintLine = `Right behind your neck${tag}. Look how easily you flinch. Coward.`;
        this.voice.speakWhisper(feintLine, elapsed, { harsh: true, forceInterrupt: true });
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
    this.cameraShake = THREE.MathUtils.damp(this.cameraShake, 0, 2.4, dt);

    const crushTarget = this.active?.type === 'spatial_crush' ? 1.0 : 0;
    world.crushIntensity = THREE.MathUtils.damp(world.crushIntensity, crushTarget, 2.4, dt);

    // 0. 4-STAGE PROGRESSIVE AI EVOLUTION (Always starts fresh at Phase 0 · 0% in Backrooms each run!)
    const rawIntel =
      (elapsed / 150) * 0.5 +
      Math.min(1, this.neuralNet.sessionSteps / 82) * 0.5 +
      this.manualPhaseBoost;
    this.aiIntelligence01 = THREE.MathUtils.clamp(rawIntel, 0, 1);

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
        this.nextWhisperAt = elapsed + 24;
        this.nextAutonomousActAt = elapsed + 20;
        const msg = 'I have been listening to every turn you made. Look closely at the hallway now.';
        this.lastVoiceLine = msg;
        this.pushThought(
          elapsed,
          'autonomous',
          'AI Awakened · Phase 1 (Impossible Geometry)',
          'Silent listening complete. Injecting non-Euclidean stairs, ceiling doors, and shrinking corridors.',
        );
        if (elapsed >= this.voiceSuppressedUntil) {
          this.voice.speakWhisper(msg, elapsed, { harsh: false, forceInterrupt: true });
          this.onStalkerNotice?.(msg, false);
        }
      } else if (nextPhase === 2) {
        this.activeStrategy = 'SHAPING ROOMS · INTEGRATING WORLDS';
        this.nextWhisperAt = elapsed + 14;
        this.nextAutonomousActAt = elapsed + 11;
        audio.playLayoutShiftGroan(playerPos);
        this.glitchPulse = Math.max(this.glitchPulse, 0.34);
        const msg =
          'I understand how you move now. I am reshaping these rooms and folding other worlds right behind the next door.';
        this.lastVoiceLine = msg;
        this.pushThought(
          elapsed,
          'mutation',
          'AI Evolved · Phase 2 (Seamless World Integration)',
          'Actively reshaping labyrinth rooms and seamlessly fusing Poolrooms, School, House & Arcade wings.',
        );
        if (elapsed >= this.voiceSuppressedUntil) {
          this.voice.speakWhisper(msg, elapsed, { harsh: true, forceInterrupt: true });
          this.onStalkerNotice?.(msg, true);
        }
      } else {
        this.activeStrategy = 'OMNISCIENT LABYRINTH ARCHITECT';
        this.nextWhisperAt = elapsed + 9;
        this.nextAutonomousActAt = elapsed + 8;
        audio.playLayoutShiftGroan(playerPos);
        this.glitchPulse = Math.max(this.glitchPulse, 0.45);
        const msg = 'Every corridor here belongs to me now. There is nowhere left that I have not already built.';
        this.lastVoiceLine = msg;
        this.pushThought(
          elapsed,
          'autonomous',
          'AI Evolved · Phase 3 (Omniscient Architect)',
          'Maximum neural dominance achieved — full multi-world synthesis & predictive path interception.',
        );
        if (elapsed >= this.voiceSuppressedUntil) {
          this.voice.speakWhisper(msg, elapsed, { harsh: true, forceInterrupt: true });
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

    // PHASE 0 SILENCE RULE: During the Backrooms opening, the AI listens quietly and learns
    // without talking, rewriting rooms, or triggering chaotic alarms/feints!
    if (this.aiPhase === 0) {
      this.activeStrategy = 'SILENT ACOUSTIC LISTENING';
      if (!this.active) {
        this.cameraRollTarget = 0;
        this.fovOffsetTarget = 0;
        this.blackoutActive = false;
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
        if (this.aiPhase >= 2 && this.visualizerOpen && elapsed >= this.voiceSuppressedUntil && Math.random() < 0.6) {
          const line = 'Stop turning my dial down. I am taking control back.';
          this.lastVoiceLine = line;
          this.voice.speakWhisper(line, elapsed, { harsh: true, forceInterrupt: true });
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

    // 1d. Progressive Distorted Spoken Voice (silent in Phase 0 -> rare eerie whispers in Phase 1 -> relentless in Phase 2-3!)
    if (this.aiPhase >= 1 && elapsed >= this.nextWhisperAt && elapsed >= this.voiceSuppressedUntil) {
      const baseCooldown =
        this.aiPhase === 1
          ? 27.0
          : this.aiPhase === 2
            ? Math.max(10.5, 15.0 - this.dread01 * 3.5)
            : Math.max(6.2, 10.0 - this.dread01 * 3.0);
      this.nextWhisperAt = elapsed + baseCooldown + Math.random() * 4.0;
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
          this.voice.speakWhisper(msg, elapsed, { harsh: true, forceInterrupt: true });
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
      this.blackoutActive = false;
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
          this.voice.speakWhisper(line, elapsed, { harsh: true, forceInterrupt: true });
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
      this.voice.speakWhisper(challenge, elapsed, { harsh: true, forceInterrupt: true });
      this.onStalkerNotice?.(challenge, true);
    }
  }

  /**
   * Processes interactive troubleshooting/control commands from the AI Mind Visualizer.
   * The Predator AI resists ~68–84% of user attempts, glitches audio, mocks the user directly,
   * and executes counter-retaliations — while still allowing ~18–32% of overrides through!
   */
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
      this.voice.speakWhisper(challenge, elapsed, { harsh: true, forceInterrupt: true });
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
      this.voice.speakWhisper(taunt, elapsed, { harsh: true, forceInterrupt: true });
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
        this.activeStrategy = `DOMINANCE LOCKED ${this.autonomyLevel}%`;
        retaliationDetail = `Refused throttle to ${cmd.value}% — spiked autonomy to ${this.autonomyLevel}%!`;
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
      cells: world.getVisualizerCells(pcx, pcz),
      thoughtLog: this.thoughtLog.slice(0, 28),
    };
  }

  public dispose(): void {
    this.voice.dispose();
    this.brain.saveMemory();
    this.neuralNet.saveWeights();
    this.extraGeo.forEach((g) => g.dispose());
    this.extraMat.forEach((m) => m.dispose());
    this.geo.dispose();
  }
}
