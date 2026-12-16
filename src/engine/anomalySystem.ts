import * as THREE from 'three';
import { ActiveAnomaly, AnomalyType, BiomeType, MonsterMode } from './types';
import { InfiniteLiminalWorld } from './worldGenerator';
import { MaterialLibrary } from './textures';
import {
  buildCreepyMannequin,
  buildCrtTelevision,
  buildEmergencyBeacon,
  buildPursuerEntity,
  createPropGeometryCache,
  PropGeometryCache,
} from './props';
import { LiminalSpatialAudio } from './spatialAudio';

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

// Progressive Stalker Sighting Distances: starts far away (26m) & creeps closer every time you spot it!
const STALKER_DISTANCE_STEPS = [26, 20.5, 15.5, 11.5, 8.5, 6.2];

const _dir = new THREE.Vector3();
const _toStalker = new THREE.Vector3();
const _toPlayer = new THREE.Vector3();
const _probe = new THREE.Vector3();

/**
 * Psychological Distant Stalker AI + Environmental Liminal Anomalies:
 * - Monster starts FAR away (26m) watching silently down a hall/corridor.
 * - Looking directly at the Monster holds it visible for 3.0 seconds, then it vanishes!
 * - Can spawn FAR BEHIND the player accompanied by a haunting eerie musical cue so you feel watched and turn around!
 * - Each subsequent sighting spawns progressively closer (26m -> 20.5m -> 15.5m -> 11.5m -> 8.5m -> 6.2m) and vanishes after 3s of gaze!
 * - Monster Mode Toggle:
 *   - 'stalking': Progressive closer sightings every time you see it.
 *   - 'distant': Monster stays visible ONLY far away (>= 22m), never approaches or threatens the player!
 *   - 'off': Monster completely disabled.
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
  public dread01 = 0.1;

  public monsterMode: MonsterMode = 'stalking';

  // Independent Subtle Distant Stalker State Machine
  private stalkerActive = false;
  private stalkerSpawnedAt = 0;
  private stalkerGazeSeconds = 0;
  private stalkerSightingCount = 0;
  private stalkerBehindSpawn = false;
  private nextStalkerSpawnAt = 9.0; // First distant sighting after ~9s of exploring!
  private readonly stalkerPos = new THREE.Vector3();

  // Adaptive Player Behavior Learning Profile
  private readonly biomeDwell = new Map<BiomeType, number>();
  public adaptedHostileBiome: BiomeType | null = null;
  private stillnessTimer = 0;
  private totalRevisits = 0;
  private nextEnvAnomalyAt = 48;
  private cycleIndex = 0;

  private readonly geo: PropGeometryCache;
  private readonly mats: MaterialLibrary;

  private readonly stalkerLight: THREE.PointLight;
  private readonly eventLight: THREE.PointLight;
  private readonly strobeSpotA: THREE.SpotLight;
  private readonly strobeTargetA: THREE.Object3D;
  private readonly strobeSpotB: THREE.SpotLight;
  private readonly strobeTargetB: THREE.Object3D;

  // The Reference Gas-Mask Restraint Monster
  private readonly stalker: THREE.Group;

  // Environmental Anomaly Props
  private readonly beaconGroup: THREE.Group;
  private readonly ambushMannequins: THREE.Group[] = [];
  private mannequinBlinkTimer = 0;
  private readonly corruptionTv: THREE.Group;

  public onPlayerCaught?: () => void;
  public onStalkerNotice?: (msg: string) => void;

  private readonly extraGeo: THREE.BufferGeometry[] = [];
  private readonly extraMat: THREE.Material[] = [];

  constructor(scene: THREE.Scene, mats: MaterialLibrary) {
    this.mats = mats;
    this.geo = createPropGeometryCache();

    // Subtle cold rim light dedicated to catching the Monster's silver goggle rims & rusted steel chest band in the distance!
    this.stalkerLight = new THREE.PointLight(0xcfe4ff, 0, 11, 1.6);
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

    // 1. Reference Gas-Mask Restraint Stalker Entity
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
  }

  public setMonsterMode(mode: MonsterMode): void {
    this.monsterMode = mode;
    if (mode === 'off') {
      this.dismissStalkerSilently();
    } else if (mode === 'distant') {
      // Reset closeness progression so the monster NEVER stays close when switched to Distant Only!
      if (this.stalkerActive && this.stalker.position.distanceTo(this.stalkerPos) >= 0) {
        this.dismissStalkerSilently();
      }
      this.nextStalkerSpawnAt = 0; // Respawn far away on next tick
    }
  }

  private dismissStalkerSilently(): void {
    this.stalkerActive = false;
    this.stalker.visible = false;
    this.stalkerLight.intensity = 0;
    this.stalkerGazeSeconds = 0;
    this.beingChased = false;
  }

  public observePlayer(
    dt: number,
    biome: BiomeType,
    moveSpeed: number,
    justRevisited: boolean,
    world: InfiniteLiminalWorld,
  ): void {
    const prevDwell = this.biomeDwell.get(biome) ?? 0;
    const nextDwell = prevDwell + dt;
    this.biomeDwell.set(biome, nextDwell);

    if (nextDwell > 24 && this.adaptedHostileBiome !== biome) {
      let maxBiome = biome;
      let maxTime = nextDwell;
      for (const [b, t] of this.biomeDwell.entries()) {
        if (t > maxTime) {
          maxTime = t;
          maxBiome = b;
        }
      }
      this.adaptedHostileBiome = maxBiome;
      world.hostileBiome = maxBiome;
    }

    if (moveSpeed < 0.25) {
      this.stillnessTimer += dt;
    } else {
      this.stillnessTimer = Math.max(0, this.stillnessTimer - dt * 2);
    }

    if (justRevisited) {
      this.totalRevisits++;
      this.dread01 = Math.min(1, this.dread01 + 0.1);
    }

    const inHostile = this.adaptedHostileBiome === biome;
    const dreadRate = (inHostile ? 0.009 : 0.003) + (this.stalkerActive ? 0.012 : 0);
    this.dread01 = Math.min(1, this.dread01 + dreadRate * dt);
    world.globalDread = this.dread01;
  }

  /**
   * Finds an unobstructed distant spot either ahead of or behind the player down an open sightline!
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

    // Try straight sightline first, then slight angular offsets so it finds open hallways cleanly
    const angles = [0, 0.18, -0.18, 0.38, -0.38, 0.65, -0.65];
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

    // Never spawn right in the player's face! Must be at least 5.5m (or 15m in Distant Only mode)
    const minRequired = this.monsterMode === 'distant' ? 14.0 : Math.min(desiredDist * 0.55, 6.0);
    if (!bestPos || bestDist < minRequired) return null;
    return bestPos;
  }

  /**
   * Spawns the Gas-Mask Stalker far away (or far behind with an eerie musical cue!).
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
    const stageIdx = Math.min(this.stalkerSightingCount, STALKER_DISTANCE_STEPS.length - 1);
    const targetDist = isDistantOnly ? 25.5 : STALKER_DISTANCE_STEPS[stageIdx];

    // First sighting is always far ahead so you notice it down the hall; subsequent ones alternate behind/ahead!
    const behind =
      forceBehind !== undefined
        ? forceBehind
        : this.stalkerSightingCount > 0 && this.stalkerSightingCount % 2 === 1;

    let pos = this.findDistantSightlineSpot(
      playerPos,
      footY,
      cameraForward,
      world,
      targetDist,
      behind,
    );
    let actualBehind = behind;

    if (!pos) {
      // Fallback to opposite side if corridor behind/ahead is short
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
    this.stalker.position.copy(pos);
    this.stalker.lookAt(playerPos.x, footY, playerPos.z);
    this.stalker.visible = true;
    this.stalkerActive = true;
    this.stalkerSpawnedAt = elapsed;
    this.stalkerGazeSeconds = 0;
    this.stalkerBehindSpawn = actualBehind;

    // Play the spine-chilling eerie musical cue! (Especially unmistakable when spawned far behind!)
    audio.playStalkerCue(pos, actualBehind);
    if (actualBehind) {
      this.onStalkerNotice?.('A cold discordant note hangs in the air behind you...');
    }
    return true;
  }

  private updateStalkerAI(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    footY: number,
    cameraForward: THREE.Vector3,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
  ): void {
    if (this.monsterMode === 'off') {
      if (this.stalkerActive) this.dismissStalkerSilently();
      return;
    }

    if (!this.stalkerActive) {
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
          // Retry softly in 4 seconds when player reaches a longer sightline
          this.nextStalkerSpawnAt = elapsed + 4.0;
        }
      }
      return;
    }

    // Active distant Stalker watches motionless from afar!
    _toStalker.subVectors(this.stalker.position, playerPos);
    _toStalker.y = 0;
    const dist = _toStalker.length();
    if (dist < 0.01) return;

    const dirX = _toStalker.x / dist;
    const dirZ = _toStalker.z / dist;
    const gazeDot = dirX * cameraForward.x + dirZ * cameraForward.z;

    // Slowly face the player & subtly breathe/tilt its gas-mask hood
    this.stalker.lookAt(playerPos.x, footY, playerPos.z);
    const headPivot = this.stalker.userData.headPivot as THREE.Group | undefined;
    if (headPivot) {
      headPivot.rotation.z = -0.1 + Math.sin(elapsed * 2.1) * 0.05;
      headPivot.rotation.x = 0.18 + Math.sin(elapsed * 1.4) * 0.03;
    }
    const torsoPivot = this.stalker.userData.torsoPivot as THREE.Group | undefined;
    if (torsoPivot) {
      torsoPivot.rotation.x = 0.12 + Math.sin(elapsed * 1.6) * 0.025;
    }

    // Subtle rim light in front of monster so you can clearly make out its silhouette & silver goggles at 25m!
    this.stalkerLight.position.set(
      this.stalker.position.x - dirX * 1.3,
      footY + 2.2,
      this.stalker.position.z - dirZ * 1.3,
    );
    this.stalkerLight.intensity = 14 + Math.sin(elapsed * 3.2) * 2.0;

    // Distant-Only Safe Mode: if player intentionally walks closer than 15m, it respectfully vanishes into mist!
    if (this.monsterMode === 'distant' && dist < 15.0) {
      this.vanishStalker(elapsed, audio, false);
      return;
    }

    // Stalking Mode: if player literally walks right up into it (< 2.2m), brief static vanish
    if (this.monsterMode === 'stalking' && dist < 2.2) {
      this.glitchPulse = 0.72;
      this.vanishStalker(elapsed, audio, true);
      return;
    }

    // Too far away because player walked in opposite direction (> 36m) or lingered unseen > 34s -> relocate quietly
    if (dist > 36.0 || (this.stalkerGazeSeconds < 0.1 && elapsed - this.stalkerSpawnedAt > 34.0)) {
      this.dismissStalkerSilently();
      this.nextStalkerSpawnAt = elapsed + 10 + Math.random() * 6;
      return;
    }

    // 3-SECOND GAZE VANISH RULE!
    // When the player looks closely in its direction (within ~25° cone) with clear line-of-sight:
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
      // Subtle creeping psychological tension (tiny camera micro-pulse & faint VHS shimmer as 3s approaches)
      const gazeFrac = Math.min(1, this.stalkerGazeSeconds / 3.0);
      this.dread01 = Math.min(1, this.dread01 + dt * 0.035);
      if (gazeFrac > 0.72) {
        this.glitchPulse = Math.max(this.glitchPulse, (gazeFrac - 0.72) * 0.85);
      }

      if (this.stalkerGazeSeconds >= 3.0) {
        // Looked at it for 3 full seconds -> EERIE VANISH!
        this.vanishStalker(elapsed, audio, this.monsterMode === 'stalking');
      }
    } else {
      // Decay gaze slightly if player glances away before 3s completes
      this.stalkerGazeSeconds = Math.max(0, this.stalkerGazeSeconds - dt * 0.35);
      this.beingChased = false;
    }
  }

  private vanishStalker(elapsed: number, audio: LiminalSpatialAudio, escalateCloser: boolean): void {
    audio.playStalkerVanish(this.stalker.position);
    this.glitchPulse = Math.max(this.glitchPulse, 0.32);
    this.dismissStalkerSilently();

    if (escalateCloser) {
      this.stalkerSightingCount++;
    }
    this.witnessedCount++;

    // Tense quiet interval before it manifests again (closer each time in Stalking mode!)
    const cooldown =
      this.monsterMode === 'distant'
        ? 18 + Math.random() * 10
        : Math.max(11, 19 - this.stalkerSightingCount * 1.4) + Math.random() * 6;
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
    _biome: BiomeType,
    world: InfiniteLiminalWorld,
    audio: LiminalSpatialAudio,
    forcedType?: AnomalyType,
  ): ActiveAnomaly | null {
    // Pressing [E] / Horror Event can manifest a distant Stalker sighting if Monster is enabled!
    if (!forcedType && this.monsterMode !== 'off' && !this.stalkerActive && this.cycleIndex % 2 === 0) {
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
          label: this.stalkerBehindSpawn ? 'SOMETHING IS BEHIND YOU' : 'DISTANT PRESENCE',
          startedAt: elapsed,
          duration: 4.5,
          intensity: 0.7,
          worldPos: this.stalkerPos.clone(),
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
    this.nextEnvAnomalyAt = elapsed + 44 + Math.random() * 20;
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

    // 1. Always run the subtle independent Distant Stalker AI!
    this.updateStalkerAI(dt, elapsed, playerPos, footY, cameraForward, world, audio);

    // 2. Rare ambient environmental horror events (do not spam over the subtle Stalker!)
    if (!this.active && !this.stalkerActive && elapsed >= this.nextEnvAnomalyAt) {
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

  public dispose(): void {
    this.extraGeo.forEach((g) => g.dispose());
    this.extraMat.forEach((m) => m.dispose());
    this.geo.dispose();
  }
}
