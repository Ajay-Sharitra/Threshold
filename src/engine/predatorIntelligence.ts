import { AI_PERSONALITY_META, normalizePersonalityId } from './gameModes';
import { DynamicNavObstacle, SectorNavigationMesh } from './navigationMesh';
import { AutonomousWorldDirector, ContextualHorrorCommand } from './predatorDirector';
import { PredatorStrategicPlanner } from './predatorGoap';
import { SectorBlueprint } from './sectorBlueprint';
import {
  AcousticEvent,
  AcousticSurface,
  AiDifficulty,
  AiPersonalityId,
  BiomeType,
  EnvironmentalDisturbance,
  EnvironmentSystemSnapshot,
  GoapPlanSnapshot,
  MissionGraph,
  NavMeshTelemetrySnapshot,
  PlayerActionWeights,
  PlayerArchetype,
  PlayerBehaviorModelSnapshot,
  PredatorAnimationState,
  PredatorDecisionRecord,
  PredatorEvolutionProfile,
  PredatorFsmState,
  PredatorPerceptionSnapshot,
  UncertaintyClassification,
} from './types';

const MEMORY_STORAGE_KEY = 'threshold_predator_intelligence_v3';

export interface PredatorNavStep {
  cx: number;
  cz: number;
  x: number;
  z: number;
  floor: number;
}

export interface PredatorManipulationAction {
  kind:
    | 'none'
    | 'localized_blackout'
    | 'close_door'
    | 'trigger_machinery'
    | 'mimic_sound'
    | 'trip_security'
    | 'shift_corridor';
  cellX: number;
  cellZ: number;
  cost: number;
  reason: string;
}

export interface PersistentPredatorMemory {
  version: number;
  sessions: number;
  totalSoundInvestigations: number;
  successfulPredictions: number;
  totalPredictions: number;
  dirTransitions: Record<string, Record<string, number>>;
  hidingSpots: Record<string, number>;
  escapeCorridors: Record<string, number>;
  lockerHidesObserved: number;
  decoysObserved: number;
  powerTogglesObserved: number;
  sprintSecondsTotal: number;
  activeSecondsTotal: number;
  tacticRewards: Record<string, { tries: number; wins: number }>;
  encounterHistory: Array<{
    timeIso: string;
    biome: BiomeType;
    archetype: PlayerArchetype;
    outcome: 'observed' | 'evaded' | 'ambushed' | 'escaped';
  }>;
  lastSavedAt: number;
}

export interface PredatorIntelligenceUpdateInput {
  dt: number;
  elapsed: number;
  playerX: number;
  playerY: number;
  playerZ: number;
  playerCellX: number;
  playerCellZ: number;
  playerFloor: number;
  playerSpeed: number;
  playerSprinting: boolean;
  playerCrouching: boolean;
  playerHiding: boolean;
  playerVisibility01: number;
  playerFlashlightOn: boolean;
  playerBatteryPct: number;
  playerStaminaPct: number;
  playerLookAtEntityDot: number;
  entityX: number;
  entityY: number;
  entityZ: number;
  entityYaw: number;
  entityCellX: number;
  entityCellZ: number;
  entityFloor: number;
  entityHasLos: boolean;
  biome: BiomeType;
  pw: PlayerActionWeights;
  observerMode: boolean;
  envSystems: EnvironmentSystemSnapshot;
  activeMission: MissionGraph | null;
  activeBlueprint: SectorBlueprint | null;
  barricadedDoors?: Set<string>;
  dynamicObstacles?: DynamicNavObstacle[];
  getOpenNeighbors: (cx: number, cz: number) => Array<{ cx: number; cz: number; floor?: number }>;
  countWallsBetween?: (x1: number, z1: number, x2: number, z2: number) => number;
  cellSize: number;
}

export interface PredatorTickOutput {
  directorCommand: ContextualHorrorCommand;
  manipulation: PredatorManipulationAction;
  moveSpeedMps: number;
  shouldReveal: boolean;
  animationState: PredatorAnimationState;
  desiredLookAt: { x: number; z: number } | null;
}

function createEmptyMemory(): PersistentPredatorMemory {
  return {
    version: 3,
    sessions: 1,
    totalSoundInvestigations: 0,
    successfulPredictions: 0,
    totalPredictions: 0,
    dirTransitions: {},
    hidingSpots: {},
    escapeCorridors: {},
    lockerHidesObserved: 0,
    decoysObserved: 0,
    powerTogglesObserved: 0,
    sprintSecondsTotal: 0,
    activeSecondsTotal: 0,
    tacticRewards: {},
    encounterHistory: [],
    lastSavedAt: Date.now(),
  };
}

function getSafeStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * THRESHOLD APOCALYPSE PART 2 — 12-Layer Autonomous Predator AI Core
 *
 * Modules unified in a budgeted real-time architecture:
 * 1. Perception Engine (strictly non-omniscient: distinguishes Confirmed Sightings vs Uncertain Clues)
 * 2. Vision System (distance, 108° FOV cone, lighting/flashlight/blackout, crouch/hiding, wall LOS)
 * 3. Hearing System (loudness, distance, wall occlusion, closed-door attenuation, ambient noise masking)
 * 4. Environmental Awareness (tracks open/closed/barricaded doors, pumps, power, vents, security, lockers)
 * 5. Player Behavioral Modeling (archetype, sprint/flashlight/hiding/decoy/escape habits)
 * 6. Persistent Memory (localStorage with cross-session decay, confidence weighting, export & reset)
 * 7. Strategic Planner (GOAP goal selection driven by belief state + mission infrastructure)
 * 8. Tactical Decision Engine (Utility AI + 15-State Hierarchical FSM + verifiable decision history)
 * 9. Navigation Intelligence (Multi-floor A* pathfinding respecting walls, barricades & stairs)
 * 10. Learning & Evolution System (Bayesian Markov predictor + gradual imperfect counter-adaptations)
 * 11. Constrained Environmental Manipulation System (limited influence energy, cooldowns, mutual trade-offs)
 * 12. 8 Distinct Predator Personalities with genuinely different utility & behavioral weights
 */
export class PredatorIntelligenceCore {
  public fsmState: PredatorFsmState = 'DORMANT';
  public currentGoal = 'acoustic_standby';
  public animationState: PredatorAnimationState = 'idle';
  public personality: AiPersonalityId = 'watcher';
  public personalityLocked = false;
  public difficulty: AiDifficulty = 'adaptive';
  public playerArchetype: PlayerArchetype = 'ANALYZING';

  // Integrated Autonomous World Director, Multi-Floor NavMesh & Hybrid GOAP+BT Planner
  public readonly director = new AutonomousWorldDirector();
  public readonly navMesh = new SectorNavigationMesh();
  public readonly planner = new PredatorStrategicPlanner();

  // Layer 1-4: Non-Omniscient Perception & 6-Category Uncertainty Belief State
  public visionRangeM = 18;
  public visionFovDeg = 108;
  public hearingRangeM = 24;
  public ambientMasking01 = 0.08;
  public hasConfirmedSighting = false;
  public visualExposureScore = 0;
  public lastLightExposure01 = 0.7;
  public beliefState: PredatorPerceptionSnapshot['beliefState'] = 'NONE';
  public uncertaintyClassification: UncertaintyClassification = 'OLD_LOCATION';
  public beliefConfidencePct = 0;
  public falseDistractionsIdentified = 0;
  public environmentalNoisesFiltered = 0;
  public lastConfirmedPos: {
    x: number;
    z: number;
    cellX: number;
    cellZ: number;
    floor: number;
    timeSec: number;
  } | null = null;

  public soundEvents: AcousticEvent[] = [];
  public disturbances: EnvironmentalDisturbance[] = [];
  public lastHeardLabel: string | null = null;
  public activeInvestigationTarget: {
    x: number;
    z: number;
    cellX: number;
    cellZ: number;
    floor: number;
    label: string;
    confidence: number;
    isDecoySuspect?: boolean;
  } | null = null;
  public guardedCell: { cx: number; cz: number; floor: number } | null = null;

  private nextSoundId = 1;
  private nextDisturbanceId = 1;
  private nextDecisionId = 1;

  // Layer 9: Multi-Floor A* Navigation Intelligence
  public navPath: PredatorNavStep[] = [];
  private navRecalcAccum = 0;
  private lastKnownBarricadeCount = 0;
  private lastDynamicObstacleCount = 0;
  private lastGetOpenNeighbors: ((cx: number, cz: number) => Array<{ cx: number; cz: number; floor?: number }>) | null = null;
  private lastEntityCellX = 0;
  private lastEntityCellZ = 0;
  private lastYawChangeRad = 0;
  private lastDistToPlayerM = 20;

  // Layer 10: Real Bayesian Directional Predictor & Online Q-Learning Reinforcement
  private lastObservedCellX = 0;
  private lastObservedCellZ = 0;
  private hasObservedCell = false;
  private lastMoveDir = 'N';
  private pendingPredictedDir: string | null = null;
  public bayesianConfidencePct = 25;
  public bayesianAccuracyPct = 0;
  private sessionPredHits = 0;
  private sessionPredTotal = 0;
  private mispredictionStreak = 0;
  private tacticQValues: Record<string, number> = {
    direct_pursuit: 0.1,
    distant_observe: 0.08,
    tactical_retreat: 0.05,
    inspect_disturbance: 0.14,
    sound_investigate: 0.12,
    room_search: 0.1,
    route_intercept: 0.12,
    guard_chokepoint: 0.08,
    distant_stalk: 0.08,
    env_manipulate: 0.08,
  };

  // Layer 5: Behavioral Modeling Accumulators (only updated from perceptible / gameplay events)
  private dwellSecInCell = 0;
  private visitedUniqueCells = new Set<string>();
  private walkTimeAccum = 0;
  private sprintTimeAccum = 0;
  private crouchTimeAccum = 0;
  private hideTimeAccum = 0;
  private totalActiveTime = 0;
  private flashlightTimeAccum = 0;
  private cartDisturbancesObserved = 0;
  private successfulInvestigations = 0;
  private failedHunts = 0;
  private stateTimerSec = 0;
  private planningAccum = 0;
  private perceptionAccum = 0;
  private activeTacticKey = 'patrol_sector';

  // Layer 11: Constrained Environmental Manipulation Budget
  public influenceEnergy = 55; // 0..100 — regenerates slowly, caps Predator's power
  private manipulationCooldownSec = 10;

  // Layer 8: Verifiable Runtime Decision History
  public decisionHistory: PredatorDecisionRecord[] = [];
  public diagnosticMode = false;

  // Layer 6: Persistent Cross-Session Memory
  public persistentMemoryEnabled = true;
  private memory: PersistentPredatorMemory = createEmptyMemory();
  private saveThrottleAccum = 0;
  private lastElapsedSec = 0;

  // Backwards-compatible accessors for director state used across engine/UI
  public get directorPaused(): boolean {
    return this.director.paused;
  }
  public set directorPaused(v: boolean) {
    this.director.paused = v;
  }
  public get directorTensionPct(): number {
    return this.director.tensionPct;
  }
  public get directorStage(): string {
    return this.director.stage;
  }

  constructor() {
    this.loadMemoryWithDecay();
  }

  private loadMemoryWithDecay(): void {
    const storage = getSafeStorage();
    if (!storage) return;
    try {
      const raw = storage.getItem(MEMORY_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistentPredatorMemory>;
      if (parsed.version !== 3) return;
      const mem = createEmptyMemory();
      mem.sessions = (parsed.sessions ?? 0) + 1;
      mem.totalSoundInvestigations = parsed.totalSoundInvestigations ?? 0;
      mem.successfulPredictions = Math.round((parsed.successfulPredictions ?? 0) * 0.88);
      mem.totalPredictions = Math.round((parsed.totalPredictions ?? 0) * 0.88);
      mem.lockerHidesObserved = Math.floor((parsed.lockerHidesObserved ?? 0) * 0.85);
      mem.decoysObserved = Math.floor((parsed.decoysObserved ?? 0) * 0.85);
      mem.powerTogglesObserved = Math.floor((parsed.powerTogglesObserved ?? 0) * 0.85);
      mem.sprintSecondsTotal = (parsed.sprintSecondsTotal ?? 0) * 0.82;
      mem.activeSecondsTotal = (parsed.activeSecondsTotal ?? 0) * 0.82;

      if (parsed.dirTransitions) {
        for (const [k, row] of Object.entries(parsed.dirTransitions)) {
          mem.dirTransitions[k] = {};
          for (const [d, v] of Object.entries(row)) {
            const decayed = Number(v) * 0.86;
            if (decayed >= 0.2) mem.dirTransitions[k][d] = decayed;
          }
        }
      }
      if (parsed.hidingSpots) {
        for (const [k, v] of Object.entries(parsed.hidingSpots)) {
          const decayed = Number(v) * 0.82;
          if (decayed >= 0.4) mem.hidingSpots[k] = decayed;
        }
      }
      if (parsed.escapeCorridors) {
        for (const [k, v] of Object.entries(parsed.escapeCorridors)) {
          const decayed = Number(v) * 0.84;
          if (decayed >= 0.5) mem.escapeCorridors[k] = decayed;
        }
      }
      if (parsed.tacticRewards) {
        mem.tacticRewards = { ...parsed.tacticRewards };
      }
      if (Array.isArray(parsed.encounterHistory)) {
        mem.encounterHistory = parsed.encounterHistory.slice(-28);
      }
      this.memory = mem;
    } catch {
      this.memory = createEmptyMemory();
    }
  }

  public saveMemory(): void {
    if (!this.persistentMemoryEnabled) return;
    const storage = getSafeStorage();
    if (!storage) return;
    try {
      this.memory.lastSavedAt = Date.now();
      storage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(this.memory));
    } catch {
      // Ignore quota errors
    }
  }

  public setPersistentMemoryEnabled(enabled: boolean): void {
    this.persistentMemoryEnabled = enabled;
    const storage = getSafeStorage();
    if (!enabled) {
      try {
        storage?.removeItem(MEMORY_STORAGE_KEY);
      } catch {
        // Ignore
      }
    } else {
      this.saveMemory();
    }
  }

  public resetPersistentMemory(): void {
    this.memory = createEmptyMemory();
    this.navMesh.reset();
    this.sessionPredHits = 0;
    this.sessionPredTotal = 0;
    this.bayesianAccuracyPct = 0;
    this.bayesianConfidencePct = 25;
    this.soundEvents = [];
    this.disturbances = [];
    this.decisionHistory = [];
    this.activeInvestigationTarget = null;
    this.lastConfirmedPos = null;
    this.guardedCell = null;
    this.beliefState = 'NONE';
    this.uncertaintyClassification = 'OLD_LOCATION';
    this.beliefConfidencePct = 0;
    this.falseDistractionsIdentified = 0;
    this.environmentalNoisesFiltered = 0;
    this.cartDisturbancesObserved = 0;
    this.successfulInvestigations = 0;
    this.failedHunts = 0;
    this.walkTimeAccum = 0;
    this.sprintTimeAccum = 0;
    this.crouchTimeAccum = 0;
    this.hideTimeAccum = 0;
    for (const k of Object.keys(this.tacticQValues)) {
      this.tacticQValues[k] = 0.08;
    }
    try {
      getSafeStorage()?.removeItem(MEMORY_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  /**
   * Online Q-Learning reward update: incrementally shifts tactical weights based on
   * real hunt/investigation/ambush successes and failures without instant perfection.
   */
  public recordTacticOutcome(tactic: string, success: boolean): void {
    const rec = this.memory.tacticRewards[tactic] ?? { tries: 0, wins: 0 };
    rec.tries++;
    if (success) rec.wins++;
    this.memory.tacticRewards[tactic] = rec;

    const curQ = this.tacticQValues[tactic] ?? 0.08;
    const reward = success ? 0.35 : -0.22;
    const alpha = this.personality === 'adaptive' || this.personality === 'predator_prime' ? 0.28 : 0.16;
    this.tacticQValues[tactic] = Math.max(-0.28, Math.min(0.42, curQ + alpha * (reward - curQ)));
  }

  public getTacticQBonus(tactic: string): number {
    const q = this.tacticQValues[tactic] ?? 0;
    const scale = this.personality === 'adaptive' ? 1.55 : this.personality === 'predator_prime' ? 1.35 : 0.9;
    return q * scale;
  }

  public getBehaviorModelSnapshot(): PlayerBehaviorModelSnapshot {
    const total = Math.max(1, this.totalActiveTime);
    const walkingFreq = Number(Math.min(1, this.walkTimeAccum / total).toFixed(2));
    const sprintFreq = Number(Math.min(1, this.sprintTimeAccum / total).toFixed(2));
    const crouchFreq = Number(Math.min(1, this.crouchTimeAccum / total).toFixed(2));
    const hideFreq = Number(Math.min(1, this.hideTimeAccum / total).toFixed(2));
    const flashlightReliance = Number(Math.min(1, this.flashlightTimeAccum / total).toFixed(2));
    const riskTolerance = Number(
      Math.max(0, Math.min(1, 0.45 + sprintFreq * 0.45 - hideFreq * 0.45 - crouchFreq * 0.25)).toFixed(2),
    );
    const investigationRate = Number(
      Math.min(1, this.visitedUniqueCells.size / Math.max(6, total * 0.14)).toFixed(2),
    );
    const anomalyReaction: PlayerBehaviorModelSnapshot['anomalyReaction'] =
      hideFreq > 0.28
        ? 'FREEZE'
        : sprintFreq > 0.38
          ? 'FLEE'
          : investigationRate > 0.55
            ? 'INVESTIGATE'
            : 'EVADE';

    const preferredRoutes = Object.entries(this.memory.escapeCorridors)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([cell, score]) => `${cell} (${score.toFixed(1)})`);

    const tacticQValues = Object.entries(this.tacticQValues)
      .map(([tactic, qValue]) => {
        const rec = this.memory.tacticRewards[tactic] ?? { tries: 0, wins: 0 };
        return {
          tactic,
          qValue: Number(qValue.toFixed(2)),
          tries: rec.tries,
          wins: rec.wins,
        };
      })
      .sort((a, b) => b.qValue - a.qValue);

    return {
      walkingFreq,
      sprintFreq,
      crouchFreq,
      hideFreq,
      flashlightReliance,
      riskTolerance,
      investigationRate,
      anomalyReaction,
      cartDisturbancesObserved: this.cartDisturbancesObserved,
      falsePredictions: Math.max(0, this.sessionPredTotal - this.sessionPredHits),
      successfulInvestigations: this.successfulInvestigations,
      failedHunts: this.failedHunts,
      preferredRoutes,
      tacticQValues,
    };
  }

  public getGoapPlanSnapshot(): GoapPlanSnapshot {
    return {
      ...this.planner.currentPlan,
      steps: this.planner.currentPlan.steps.map((s) => ({ ...s })),
    };
  }

  public getNavMeshSnapshot(
    getOpenNeighbors?: (cx: number, cz: number) => Array<{ cx: number; cz: number; floor?: number }>,
  ): NavMeshTelemetrySnapshot {
    const fn = getOpenNeighbors ?? this.lastGetOpenNeighbors;
    if (!fn) {
      return {
        nodeCount: 0,
        edgeCount: 0,
        offMeshLinks: 0,
        dynamicObstacles: 0,
        blockedEdges: 0,
        visitedRoomCount: 0,
        changedPathCount: 0,
        alternatePath: [],
        roomLinks: [],
      };
    }
    return this.navMesh.getTelemetrySnapshot(fn, this.lastEntityCellX, this.lastEntityCellZ);
  }

  public exportMemoryJson(): string {
    return JSON.stringify(
      {
        personality: this.personality,
        personalityLabel: this.getPersonalityLabel(),
        playerArchetype: this.playerArchetype,
        difficulty: this.difficulty,
        bayesianAccuracyPct: this.bayesianAccuracyPct,
        bayesianConfidencePct: this.bayesianConfidencePct,
        evolution: this.getEvolutionProfile(),
        memory: this.memory,
      },
      null,
      2,
    );
  }

  public getMemoryRecordCount(): number {
    return (
      Object.keys(this.memory.dirTransitions).length +
      Object.keys(this.memory.hidingSpots).length +
      Object.keys(this.memory.escapeCorridors).length +
      this.memory.encounterHistory.length
    );
  }

  public setPersonality(id: AiPersonalityId | string, lock = true): void {
    this.personality = normalizePersonalityId(id);
    this.personalityLocked = lock;
  }

  public getPersonalityLabel(): string {
    return AI_PERSONALITY_META[this.personality].label;
  }

  /**
   * Computes measurable, gradual counter-adaptations learned strictly from observed gameplay.
   * Evolves incrementally and imperfectly (never jumps straight to 100% omni-counter).
   */
  public getEvolutionProfile(): PredatorEvolutionProfile {
    const lockerSearchBias = Math.min(0.85, this.memory.lockerHidesObserved * 0.16);
    const totalActive = Math.max(15, this.memory.activeSecondsTotal + this.totalActiveTime);
    const sprintFrac = (this.memory.sprintSecondsTotal + this.sprintTimeAccum) / totalActive;
    const routeInterceptBias = Math.min(0.88, Math.max(0, (sprintFrac - 0.14) * 1.45));
    const powerMonitorBias = Math.min(0.85, this.memory.powerTogglesObserved * 0.18);
    const decoySkepticism = Math.min(0.78, this.memory.decoysObserved * 0.19);

    let topEscapeCorridor: string | null = null;
    let topEscapeScore = 0;
    for (const [k, score] of Object.entries(this.memory.escapeCorridors)) {
      if (score > topEscapeScore) {
        topEscapeScore = score;
        topEscapeCorridor = k;
      }
    }
    const corridorGuardBias = Math.min(0.86, Math.max(0, (topEscapeScore - 1.5) * 0.14));

    const activeAdaptations: string[] = [];
    if (lockerSearchBias >= 0.3) activeAdaptations.push('Sweeping utility lockers during searches');
    if (routeInterceptBias >= 0.3) activeAdaptations.push('Intercepting sprint corridors via Bayesian prediction');
    if (powerMonitorBias >= 0.3) activeAdaptations.push('Monitoring electrical relays & breakers');
    if (corridorGuardBias >= 0.3 && topEscapeCorridor) {
      activeAdaptations.push(`Guarding repeated escape lane (${topEscapeCorridor})`);
    }
    if (decoySkepticism >= 0.3) activeAdaptations.push('Skeptical evaluation of repeated acoustic decoys');

    const adaptationLevel = Math.round(
      ((lockerSearchBias + routeInterceptBias + powerMonitorBias + corridorGuardBias + decoySkepticism) / 5) * 100,
    );

    return {
      adaptationLevel,
      lockerSearchBias: Number(lockerSearchBias.toFixed(2)),
      routeInterceptBias: Number(routeInterceptBias.toFixed(2)),
      powerMonitorBias: Number(powerMonitorBias.toFixed(2)),
      corridorGuardBias: Number(corridorGuardBias.toFixed(2)),
      decoySkepticism: Number(decoySkepticism.toFixed(2)),
      topEscapeCorridor,
      lockerHidesObserved: this.memory.lockerHidesObserved,
      decoysObserved: this.memory.decoysObserved,
      powerTogglesObserved: this.memory.powerTogglesObserved,
      activeAdaptations,
    };
  }

  /**
   * Layer 4: Register an environmental disturbance the Predator can notice during patrol/search.
   */
  public recordEnvironmentalDisturbance(
    kind: EnvironmentalDisturbance['kind'],
    cellX: number,
    cellZ: number,
    floor: number,
    timeSec: number,
    label: string,
  ): void {
    this.disturbances.unshift({
      id: this.nextDisturbanceId++,
      kind,
      cellX,
      cellZ,
      floor,
      timeSec,
      label,
      inspected: false,
    });
    if (this.disturbances.length > 18) this.disturbances.length = 18;

    // Feed genuine behavioral evolution counters (including Part 1 shopping cart & prop disturbances!)
    if (kind === 'locker_used') {
      this.memory.lockerHidesObserved++;
      const key = `${cellX},${cellZ}`;
      this.memory.hidingSpots[key] = (this.memory.hidingSpots[key] ?? 0) + 1.5;
    } else if (kind === 'power_changed') {
      this.memory.powerTogglesObserved++;
    } else if (kind === 'corridor_revisited') {
      const key = `${cellX},${cellZ}`;
      this.memory.escapeCorridors[key] = (this.memory.escapeCorridors[key] ?? 0) + 1.1;
    } else if (kind === 'cart_moved' || kind === 'object_disturbed') {
      this.cartDisturbancesObserved++;
      this.navMesh.markRoomDanger(cellX, cellZ, 1.4);
      // If Predator isn't currently locked onto a confirmed visual target, prioritize checking the moved cart/object!
      if (!this.hasConfirmedSighting) {
        this.activeInvestigationTarget = {
          x: cellX * 8,
          z: cellZ * 8,
          cellX,
          cellZ,
          floor,
          label: label.toUpperCase(),
          confidence: 0.78,
          isDecoySuspect: false,
        };
        this.beliefState = 'UNCERTAIN_CLUE';
        this.uncertaintyClassification = 'SUSPECTED_PRESENCE';
        this.beliefConfidencePct = Math.max(this.beliefConfidencePct, 66);
      }
    }
  }

  /**
   * Layer 3: Hearing System — Accounts for loudness, distance, wall occlusion,
   * floor separation, ambient noise masking (pumps/alarms), and decoy skepticism.
   */
  public emitAcousticEvent(
    kind: AcousticEvent['kind'],
    x: number,
    y: number,
    z: number,
    cellSize: number,
    loudness: number,
    radiusM: number,
    timeSec: number,
    entityX: number,
    entityZ: number,
    opts?: {
      occludingWalls?: number;
      closedDoorBetween?: boolean;
      floor?: number;
      entityFloor?: number;
      suspiciousDecoy?: boolean;
      surface?: AcousticSurface;
    },
  ): boolean {
    const cellX = Math.round(x / cellSize);
    const cellZ = Math.round(z / cellSize);
    const floor = opts?.floor ?? (y > 3.2 ? 2 : 1);
    const entityFloor = opts?.entityFloor ?? 1;
    const occludingWalls = Math.max(0, opts?.occludingWalls ?? 0);
    const closedDoorAtten = opts?.closedDoorBetween ? 0.62 : 1.0;
    const floorAtten = floor === entityFloor ? 1.0 : 0.68;
    const wallAtten = Math.pow(0.76, occludingWalls);

    const diffHearingMul =
      this.difficulty === 'nightmare'
        ? 1.32
        : this.difficulty === 'relentless'
          ? 1.16
          : this.difficulty === 'forgiving'
            ? 0.78
            : 1.0;

    const dist = Math.hypot(x - entityX, z - entityZ);
    const effectiveRange = Math.max(this.hearingRangeM, radiusM) * diffHearingMul;
    const distAtten = Math.max(0, 1 - dist / Math.max(1, effectiveRange));
    const maskingPenalty = this.ambientMasking01 * 0.35;
    const perceivedLoudness = Math.max(
      0,
      Math.min(1, loudness * distAtten * wallAtten * closedDoorAtten * floorAtten - maskingPenalty),
    );

    const isDecoy = Boolean(opts?.suspiciousDecoy || kind === 'decoy_chime' || kind === 'machinery_clatter');
    if (isDecoy) {
      this.memory.decoysObserved++;
    }

    const event: AcousticEvent = {
      id: this.nextSoundId++,
      kind,
      position: { x, y, z },
      cellX,
      cellZ,
      floor,
      loudness: Math.max(0.05, Math.min(1, loudness)),
      perceivedLoudness: Number(perceivedLoudness.toFixed(3)),
      occludingWalls,
      radiusM,
      timeSec,
      investigated: false,
      suspiciousDecoy: isDecoy,
      surface: opts?.surface,
    };
    this.soundEvents.unshift(event);
    if (this.soundEvents.length > 16) this.soundEvents.length = 16;

    // Ambient environmental machinery hum vs genuine acoustic clues (6-category uncertainty filter!)
    if (kind === 'machinery_clatter' && this.ambientMasking01 > 0.45 && !opts?.suspiciousDecoy) {
      this.environmentalNoisesFiltered++;
      if (!this.hasConfirmedSighting && !this.activeInvestigationTarget) {
        this.uncertaintyClassification = 'ENVIRONMENTAL_NOISE';
      }
    }

    // Hearing threshold: quiet or heavily occluded sounds go unheard!
    const hearThreshold = this.difficulty === 'forgiving' ? 0.24 : 0.14;
    if (perceivedLoudness < hearThreshold) {
      return false;
    }

    // Evolved decoy skepticism: if player abuses decoys, Predator discounts confidence & classifies FALSE_DISTRACTION
    const evo = this.getEvolutionProfile();
    const confidenceMul = isDecoy ? Math.max(0.28, 1 - evo.decoySkepticism * 0.78) : 1.0;
    const clueConfidence = Math.min(0.88, perceivedLoudness * 1.15 * confidenceMul);

    if (isDecoy && evo.decoySkepticism >= 0.45 && clueConfidence < 0.36) {
      this.falseDistractionsIdentified++;
      if (!this.hasConfirmedSighting) {
        this.uncertaintyClassification = 'FALSE_DISTRACTION';
      }
      this.lastHeardLabel = `DISMISSED DECOY (${Math.round(dist)}m)`;
      return false;
    }

    const label = `${kind.replace(/_/g, ' ').toUpperCase()} (${Math.round(dist)}m, ${occludingWalls}w)`;
    this.lastHeardLabel = label;

    // Never overwrite a fresh confirmed visual sighting with a lower-confidence distant sound
    const existingConf = this.activeInvestigationTarget?.confidence ?? 0;
    if (!this.hasConfirmedSighting && clueConfidence >= existingConf * 0.75) {
      this.activeInvestigationTarget = {
        x,
        z,
        cellX,
        cellZ,
        floor,
        label,
        confidence: clueConfidence,
        isDecoySuspect: isDecoy,
      };
      this.beliefState = 'UNCERTAIN_SOUND';
      this.uncertaintyClassification = isDecoy && evo.decoySkepticism > 0.3 ? 'FALSE_DISTRACTION' : 'UNVERIFIED_SOUND';
      this.beliefConfidencePct = Math.max(this.beliefConfidencePct, Math.round(clueConfidence * 82));
      this.memory.totalSoundInvestigations++;
    }
    return true;
  }

  /**
   * Layer 2: Realistic Vision System — Distance, FOV Cone, Lighting, Obstructions, Crouch/Hiding, Motion.
   */
  public evaluateVision(input: PredatorIntelligenceUpdateInput): {
    canSee: boolean;
    exposureScore: number;
    inFov: boolean;
    distanceM: number;
  } {
    const dx = input.playerX - input.entityX;
    const dz = input.playerZ - input.entityZ;
    const distanceM = Math.hypot(dx, dz);
    const floorDiff = Math.abs(input.playerFloor - input.entityFloor);

    const diffScale =
      this.difficulty === 'nightmare'
        ? 1.24
        : this.difficulty === 'relentless'
          ? 1.12
          : this.difficulty === 'forgiving'
            ? 0.8
            : 1.0;

    // Lighting factor: power outage narrows Predator vision too (mutual consequence!)
    const roomLightFactor = input.envSystems.powerOnline ? 1.0 : 0.64;
    const flashlightBonus = input.playerFlashlightOn ? 1.38 : 0.85;
    this.visionRangeM = Math.max(8, 17.5 * roomLightFactor * flashlightBonus * diffScale);
    this.visionFovDeg = this.difficulty === 'nightmare' ? 124 : this.difficulty === 'forgiving' ? 92 : 108;

    // Entity facing vector (Three.js forward is (sin(yaw), cos(yaw)) for lookAt)
    const faceX = Math.sin(input.entityYaw);
    const faceZ = Math.cos(input.entityYaw);
    const dirX = dx / Math.max(0.001, distanceM);
    const dirZ = dz / Math.max(0.001, distanceM);
    const cosHalfFov = Math.cos(((this.visionFovDeg * 0.5) * Math.PI) / 180);
    const fovDot = faceX * dirX + faceZ * dirZ;
    const inFov = fovDot >= cosHalfFov || distanceM < 2.6;

    // Complete occlusion checks: walls, different closed floors, or closed hiding locker!
    if (!input.entityHasLos || !inFov || floorDiff > 0 || distanceM > this.visionRangeM) {
      return { canSee: false, exposureScore: 0, inFov, distanceM };
    }
    if (input.playerHiding) {
      // Hidden inside locker — invisible unless Predator is actively searching the locker right next to it
      const lockerExposure =
        this.fsmState === 'SEARCHING' && distanceM < 3.2 ? this.getEvolutionProfile().lockerSearchBias * 0.75 : 0;
      return { canSee: lockerExposure > 0.55, exposureScore: lockerExposure, inFov, distanceM };
    }

    const distFactor = Math.max(0, 1 - distanceM / this.visionRangeM);
    const crouchMul = input.playerCrouching ? 0.66 : 1.0;
    const motionBonus = input.playerSprinting ? 0.25 : input.playerSpeed > 0.5 ? 0.1 : -0.08;
    const exposureScore = Math.max(
      0,
      Math.min(1, distFactor * (0.42 + input.playerVisibility01 * 0.68) * crouchMul + motionBonus),
    );

    const detectThreshold = this.difficulty === 'forgiving' ? 0.36 : 0.24;
    return {
      canSee: exposureScore >= detectThreshold,
      exposureScore,
      inFov,
      distanceM,
    };
  }

  private transitionState(
    next: PredatorFsmState,
    goal: string,
    utilityScore: number,
    reason: string,
    elapsed: number,
  ): void {
    this.currentGoal = goal;
    if (this.fsmState === next) return;
    const prev = this.fsmState;
    this.fsmState = next;
    this.stateTimerSec = 0;

    this.decisionHistory.unshift({
      id: this.nextDecisionId++,
      timeSec: elapsed,
      fromState: prev,
      toState: next,
      goal,
      utilityScore: Number(utilityScore.toFixed(2)),
      confidencePct: Math.round(this.beliefConfidencePct),
      reason,
    });
    if (this.decisionHistory.length > 30) {
      this.decisionHistory.length = 30;
    }
  }

  /**
   * Layer 10: Real Bayesian Markov directional predictor — updated ONLY when the Predator
   * actually observes or infers player cell transitions (sighting or close acoustic clue!).
   */
  public observePlayerCellTransition(cx: number, cz: number, elapsed: number): void {
    if (!this.hasObservedCell) {
      this.hasObservedCell = true;
      this.lastObservedCellX = cx;
      this.lastObservedCellZ = cz;
      this.visitedUniqueCells.add(`${cx},${cz}`);
      return;
    }
    if (cx === this.lastObservedCellX && cz === this.lastObservedCellZ) return;

    const dx = cx - this.lastObservedCellX;
    const dz = cz - this.lastObservedCellZ;
    let actualDir = 'N';
    if (Math.abs(dx) >= Math.abs(dz)) {
      actualDir = dx > 0 ? 'E' : 'W';
    } else {
      actualDir = dz > 0 ? 'S' : 'N';
    }

    // Score prior Bayesian prediction & trigger ADAPTING on consecutive misses
    if (this.pendingPredictedDir) {
      this.sessionPredTotal++;
      this.memory.totalPredictions++;
      if (this.pendingPredictedDir === actualDir) {
        this.sessionPredHits++;
        this.memory.successfulPredictions++;
        this.mispredictionStreak = 0;
      } else {
        this.mispredictionStreak++;
        if (this.mispredictionStreak >= 3) {
          this.transitionState(
            'ADAPTING',
            'recalibrate_bayesian_model',
            0.84,
            '3 consecutive directional mispredictions — recalibrating route weights',
            elapsed,
          );
          this.mispredictionStreak = 0;
        }
      }
      this.bayesianAccuracyPct = Math.round((this.sessionPredHits / Math.max(1, this.sessionPredTotal)) * 100);
    }

    const key = this.lastMoveDir;
    if (!this.memory.dirTransitions[key]) {
      this.memory.dirTransitions[key] = { N: 1, S: 1, E: 1, W: 1 };
    }
    this.memory.dirTransitions[key][actualDir] = (this.memory.dirTransitions[key][actualDir] ?? 1) + 1.4;

    const nextRow = this.memory.dirTransitions[actualDir] ?? { N: 1, S: 1, E: 1, W: 1 };
    let bestDir = actualDir;
    let bestVal = -1;
    let sum = 0;
    for (const d of ['N', 'S', 'E', 'W']) {
      const v = nextRow[d] ?? 1;
      sum += v;
      if (v > bestVal) {
        bestVal = v;
        bestDir = d;
      }
    }
    this.pendingPredictedDir = bestDir;
    this.bayesianConfidencePct = Math.round((bestVal / Math.max(1, sum)) * 100);

    // Record cell in escape-corridor histogram
    const cKey = `${cx},${cz}`;
    this.memory.escapeCorridors[cKey] = (this.memory.escapeCorridors[cKey] ?? 0) + 1.0;

    this.lastMoveDir = actualDir;
    this.lastObservedCellX = cx;
    this.lastObservedCellZ = cz;
    this.dwellSecInCell = 0;
    this.visitedUniqueCells.add(cKey);
  }

  private getPredictedInterceptCell(baseCx: number, baseCz: number): { cx: number; cz: number } {
    const d = this.pendingPredictedDir ?? this.lastMoveDir;
    switch (d) {
      case 'E':
        return { cx: baseCx + 2, cz: baseCz };
      case 'W':
        return { cx: baseCx - 2, cz: baseCz };
      case 'S':
        return { cx: baseCx, cz: baseCz + 2 };
      default:
        return { cx: baseCx, cz: baseCz - 2 };
    }
  }

  private classifyPlayerArchetype(pw: PlayerActionWeights): void {
    if (this.totalActiveTime < 12) {
      this.playerArchetype = 'ANALYZING';
      return;
    }
    const sprintRatio = this.sprintTimeAccum / Math.max(1, this.totalActiveTime);
    const flashRatio = this.flashlightTimeAccum / Math.max(1, this.totalActiveTime);

    if (sprintRatio > 0.42 && this.visitedUniqueCells.size > 6) {
      this.playerArchetype = 'SPEEDRUNNER';
    } else if (this.memory.lockerHidesObserved >= 2 || pw.stillnessFreeze > 0.56 || this.dwellSecInCell > 14) {
      this.playerArchetype = 'HIDER';
    } else if (flashRatio > 0.82 && pw.flashlightReliance > 0.7) {
      this.playerArchetype = 'FLASHLIGHT_RELIANT';
    } else if (pw.chaseBoldness > 0.55) {
      this.playerArchetype = 'AGGRESSIVE';
    } else if (this.visitedUniqueCells.size > 9 && pw.propCuriosity > 0.4) {
      this.playerArchetype = 'EXPLORER';
    } else if (pw.turnBackParanoia > 0.52) {
      this.playerArchetype = 'CAUTIOUS';
    } else {
      this.playerArchetype = 'AVOIDANT';
    }

    if (!this.personalityLocked && this.totalActiveTime > 28) {
      switch (this.playerArchetype) {
        case 'SPEEDRUNNER':
          this.personality = 'trapper';
          break;
        case 'HIDER':
          this.personality = 'hunter';
          break;
        case 'FLASHLIGHT_RELIANT':
          this.personality = 'opportunist';
          break;
        case 'CAUTIOUS':
          this.personality = 'stalker';
          break;
        case 'EXPLORER':
          this.personality = 'architect';
          break;
        case 'AGGRESSIVE':
          this.personality = 'territorial';
          break;
        case 'AVOIDANT':
          this.personality = 'patient';
          break;
        default:
          this.personality = 'adaptive';
          break;
      }
    }
  }

  /**
   * Layer 9: Multi-Floor A* Corridor Navigation Intelligence.
   * Respects open wall edges, barricaded doors (higher traversal cost / detour),
   * and multi-floor elevation transitions.
   */
  public computeAStarPath(
    startCx: number,
    startCz: number,
    goalCx: number,
    goalCz: number,
    getOpenNeighbors: (cx: number, cz: number) => Array<{ cx: number; cz: number; floor?: number }>,
    cellSize: number,
    maxExpansions = 64,
    barricadedDoors?: Set<string>,
    startFloor = 1,
  ): PredatorNavStep[] {
    if (startCx === goalCx && startCz === goalCz) return [];

    const keyOf = (x: number, z: number) => `${x},${z}`;
    const open: Array<{ cx: number; cz: number; floor: number; f: number }> = [
      {
        cx: startCx,
        cz: startCz,
        floor: startFloor,
        f: Math.abs(goalCx - startCx) + Math.abs(goalCz - startCz),
      },
    ];
    const cameFrom = new Map<string, { cx: number; cz: number; floor: number }>();
    const floorOf = new Map<string, number>([[keyOf(startCx, startCz), startFloor]]);
    const gScore = new Map<string, number>([[keyOf(startCx, startCz), 0]]);
    const closed = new Set<string>();

    let expansions = 0;
    let bestKey = keyOf(startCx, startCz);
    let bestH = Math.abs(goalCx - startCx) + Math.abs(goalCz - startCz);

    while (open.length > 0 && expansions < maxExpansions) {
      open.sort((a, b) => a.f - b.f);
      const cur = open.shift()!;
      const curKey = keyOf(cur.cx, cur.cz);
      if (closed.has(curKey)) continue;
      closed.add(curKey);
      expansions++;

      const curH = Math.abs(goalCx - cur.cx) + Math.abs(goalCz - cur.cz);
      if (curH < bestH) {
        bestH = curH;
        bestKey = curKey;
      }
      if (cur.cx === goalCx && cur.cz === goalCz) {
        bestKey = curKey;
        break;
      }

      const neighbors = getOpenNeighbors(cur.cx, cur.cz);
      for (const n of neighbors) {
        const nk = keyOf(n.cx, n.cz);
        if (closed.has(nk)) continue;
        // Barricaded doorways impose heavy cost so Predator routes around if another flank exists!
        const edgeA = `${cur.cx},${cur.cz}|${n.cx},${n.cz}`;
        const edgeB = `${n.cx},${n.cz}|${cur.cx},${cur.cz}`;
        const isBarricaded = Boolean(
          barricadedDoors && (barricadedDoors.has(edgeA) || barricadedDoors.has(edgeB)),
        );
        const stepCost = isBarricaded ? 6.5 : 1.0;
        const tentG = (gScore.get(curKey) ?? 0) + stepCost;
        if (tentG < (gScore.get(nk) ?? Infinity)) {
          cameFrom.set(nk, { cx: cur.cx, cz: cur.cz, floor: cur.floor });
          gScore.set(nk, tentG);
          const nf = n.floor ?? cur.floor;
          floorOf.set(nk, nf);
          const h = Math.abs(goalCx - n.cx) + Math.abs(goalCz - n.cz);
          open.push({ cx: n.cx, cz: n.cz, floor: nf, f: tentG + h });
        }
      }
    }

    const path: PredatorNavStep[] = [];
    let walkKey: string | undefined = bestKey;
    while (walkKey && cameFrom.has(walkKey)) {
      const [xs, zs] = walkKey.split(',');
      const cx = Number(xs);
      const cz = Number(zs);
      path.push({
        cx,
        cz,
        x: cx * cellSize,
        z: cz * cellSize,
        floor: floorOf.get(walkKey) ?? startFloor,
      });
      const prev = cameFrom.get(walkKey)!;
      walkKey = keyOf(prev.cx, prev.cz);
    }
    path.reverse();
    return path.slice(0, 16);
  }

  /**
   * Layer 7 & 8: Hybrid Strategic Planner (GOAP + Behavior Tree + Utility AI + 15-State FSM)
   * across ALL 12 Personalities & 6 Uncertainty Categories — strictly non-omniscient!
   */
  public evaluateUtilityDecision(
    input: PredatorIntelligenceUpdateInput,
    vision: { canSee: boolean; exposureScore: number; distanceM: number },
  ): void {
    const w = AI_PERSONALITY_META[this.personality].weights;
    const evo = this.getEvolutionProfile();
    const elapsed = input.elapsed;

    if (input.observerMode) {
      this.transitionState(
        this.activeInvestigationTarget ? 'INVESTIGATING' : 'OBSERVING',
        this.activeInvestigationTarget ? 'investigate_disturbance' : 'observe_subject',
        0.9,
        'Observer safe mode active',
        elapsed,
      );
      return;
    }

    if (this.totalActiveTime < 5.0) {
      this.transitionState('DORMANT', 'acoustic_standby', 1.0, 'Initial sector entry listening window', elapsed);
      return;
    }

    const lastConfirmedAge = this.lastConfirmedPos ? elapsed - this.lastConfirmedPos.timeSec : Infinity;
    const hasRecentSighting = lastConfirmedAge < 9.5;
    const hasClue = Boolean(this.activeInvestigationTarget);
    const hasDisturbedCartOrObject = this.disturbances.some(
      (d) => !d.inspected && (d.kind === 'cart_moved' || d.kind === 'object_disturbed') && elapsed - d.timeSec < 45,
    );
    const hasDisturbance = this.disturbances.some((d) => !d.inspected && elapsed - d.timeSec < 40);
    const playerVulnerable =
      (this.hasConfirmedSighting || lastConfirmedAge < 14) &&
      (input.playerBatteryPct < 28 ||
        input.playerStaminaPct < 25 ||
        !input.envSystems.powerOnline ||
        input.envSystems.waterLevelM > 0.35 ||
        input.envSystems.airQualityPct < 60);

    const staredAtLong = vision.canSee && input.playerLookAtEntityDot > 0.82 && vision.distanceM < 16;
    const diffAggro =
      this.difficulty === 'nightmare'
        ? 1.24
        : this.difficulty === 'relentless'
          ? 1.12
          : this.difficulty === 'forgiving'
            ? 0.78
            : 1.0;

    // 1. Evaluate Hybrid GOAP + Behavior Tree Strategic Plan
    const estTravelSec = Math.max(0.8, (this.navPath.length * input.cellSize) / Math.max(1.5, 2.6 * w.baseSpeedMul));
    const goapBest = this.planner.evaluatePlan({
      hasConfirmedSighting: vision.canSee,
      uncertaintyClass: this.uncertaintyClassification,
      confidence01: this.beliefConfidencePct / 100,
      distanceM: vision.distanceM,
      travelTimeSec: estTravelSec,
      playerVulnerable,
      staredDown: staredAtLong,
      hasSoundClue: hasClue,
      hasDisturbedCartOrObject,
      hasRecentSighting,
      powerOnline: input.envSystems.powerOnline,
      influenceEnergy: this.influenceEnergy,
      personality: this.personality,
      fsmState: this.fsmState,
      evolution: evo,
      missionActive: Boolean(input.activeMission),
      tacticBonus: (t) => this.getTacticQBonus(t),
    });

    // 2. Score candidate FSM states blending GOAP recommendation + Utility AI + Q-learning bonuses
    const scores: Array<{ state: PredatorFsmState; goal: string; tactic: string; score: number; reason: string }> = [
      {
        state: goapBest.targetFsm,
        goal: goapBest.id,
        tactic: goapBest.id,
        score: goapBest.utility * diffAggro * 1.04,
        reason: `[GOAP] ${goapBest.reason}`,
      },
    ];

    if (vision.canSee) {
      const vulnBonus = playerVulnerable ? 0.38 * w.opportunismBias : 0;
      scores.push({
        state: 'HUNTING',
        goal: 'pursue_confirmed_target',
        tactic: 'direct_pursuit',
        score:
          (0.72 + vision.exposureScore * 0.45 + vulnBonus + this.getTacticQBonus('direct_pursuit')) *
          w.pursuitBias *
          diffAggro,
        reason: `Confirmed visual contact (${vision.distanceM.toFixed(1)}m, exp ${Math.round(vision.exposureScore * 100)}%)`,
      });
    }

    if (vision.canSee && vision.distanceM >= 9.5) {
      scores.push({
        state: 'OBSERVING',
        goal: 'observe_subject_habits',
        tactic: 'distant_observe',
        score: (0.66 + (vision.distanceM > 14 ? 0.25 : 0) + this.getTacticQBonus('distant_observe')) * w.observeBias,
        reason: `Maintaining distant observation (${vision.distanceM.toFixed(1)}m) to learn patterns`,
      });
    }

    if ((staredAtLong && w.retreatCaution > 0.95) || (this.fsmState === 'HUNTING' && this.stateTimerSec > 9.5)) {
      if (this.fsmState === 'HUNTING' && this.stateTimerSec > 9.5 && !vision.canSee) {
        this.failedHunts++;
        this.recordTacticOutcome('direct_pursuit', false);
      }
      scores.push({
        state: 'RETREATING',
        goal: 'tactical_disengage',
        tactic: 'tactical_retreat',
        score: (0.82 + (staredAtLong ? 0.35 : 0.15)) * w.retreatCaution,
        reason: staredAtLong
          ? 'Subject locked direct gaze — retreating to break line of sight'
          : 'Concluding unsuccessful pursuit burst to preserve tactical positioning',
      });
    }

    if (hasClue || hasDisturbance) {
      const conf = this.activeInvestigationTarget?.confidence ?? 0.56;
      scores.push({
        state: 'INVESTIGATING',
        goal: hasDisturbedCartOrObject ? 'inspect_disturbed_cart' : 'investigate_acoustic_or_env_clue',
        tactic: hasDisturbedCartOrObject ? 'inspect_disturbance' : 'sound_investigate',
        score:
          (0.64 + conf * 0.42 + (hasDisturbedCartOrObject ? 0.16 : 0)) *
          w.investigationPreference *
          0.85 *
          diffAggro,
        reason: hasDisturbedCartOrObject
          ? 'Moved cart or physical object disturbance detected — inspecting room'
          : this.activeInvestigationTarget
            ? `Investigating ${this.activeInvestigationTarget.label}`
            : 'Inspecting recent environmental disturbance',
      });
    }

    if (!vision.canSee && (hasRecentSighting || (this.fsmState === 'INVESTIGATING' && this.stateTimerSec > 4.2))) {
      const lockerBoost = evo.lockerSearchBias * 0.35;
      scores.push({
        state: 'SEARCHING',
        goal: evo.lockerSearchBias > 0.35 ? 'sweep_area_and_lockers' : 'sweep_last_known_rooms',
        tactic: 'room_search',
        score: (0.7 + lockerBoost + this.getTacticQBonus('room_search')) * diffAggro,
        reason:
          evo.lockerSearchBias > 0.35
            ? 'Lost sightline — sweeping nearby rooms & inspecting utility lockers'
            : 'Lost sightline — sweeping rooms around last known coordinate',
      });
    }

    if (this.bayesianConfidencePct >= 38 && (hasRecentSighting || hasClue)) {
      const interceptBoost = evo.routeInterceptBias * 0.4;
      scores.push({
        state: 'AMBUSHING',
        goal: 'intercept_predicted_vector',
        tactic: 'route_intercept',
        score:
          (0.58 + (this.bayesianConfidencePct / 100) * 0.42 + interceptBoost + this.getTacticQBonus('route_intercept')) *
          w.ambushBias *
          diffAggro,
        reason: `Bayesian vector ${this.pendingPredictedDir ?? this.lastMoveDir} (${this.bayesianConfidencePct}% conf) — staging corridor ambush`,
      });
    }

    if (evo.corridorGuardBias > 0.25 || w.guardBias > 1.08 || (input.activeMission && evo.powerMonitorBias > 0.25)) {
      scores.push({
        state: 'GUARDING',
        goal:
          this.personality === 'territorial'
            ? 'defend_core_territory'
            : evo.powerMonitorBias > evo.corridorGuardBias
              ? 'guard_power_infrastructure'
              : 'guard_escape_chokepoint',
        tactic: 'guard_chokepoint',
        score:
          (0.54 + Math.max(evo.corridorGuardBias, evo.powerMonitorBias) * 0.48 + this.getTacticQBonus('guard_chokepoint')) *
          w.guardBias,
        reason:
          this.personality === 'territorial'
            ? 'Territorial defense — controlling core sector wing & approach doors'
            : evo.topEscapeCorridor
              ? `Holding remembered escape chokepoint (${evo.topEscapeCorridor})`
              : 'Holding strategic sector junction',
      });
    }

    if (this.influenceEnergy >= 25 && (w.mimicBias > 1.0 || w.manipulateBias > 1.1)) {
      scores.push({
        state: 'MISDIRECTING',
        goal: w.mimicBias >= w.manipulateBias ? 'stage_acoustic_mimicry' : 'manipulate_facility_systems',
        tactic: 'env_manipulate',
        score: 0.58 * Math.max(w.mimicBias, w.manipulateBias) + this.getTacticQBonus('env_manipulate'),
        reason:
          w.mimicBias >= w.manipulateBias
            ? 'Staging misleading directional sounds to herd subject'
            : 'Manipulating facility lights/machinery to force route mistake',
      });
    }

    if (hasClue || hasRecentSighting) {
      scores.push({
        state: 'SHADOWING',
        goal: 'shadow_flank_corridor',
        tactic: 'distant_stalk',
        score: 0.56 * (w.observeBias * 0.6 + w.ambushBias * 0.5),
        reason: 'Shadowing suspected route from flanking corridor',
      });
      scores.push({
        state: 'STALKING',
        goal: 'close_distance_stealthily',
        tactic: 'distant_stalk',
        score: 0.62 * (w.pursuitBias * 0.55 + w.ambushBias * 0.5) + (this.personality === 'stalker' ? 0.22 : 0),
        reason: 'Closing distance silently along dark sightlines',
      });
    }

    if (this.fsmState === 'RETREATING' && this.stateTimerSec > 3.6) {
      scores.push({
        state: 'REPOSITIONING',
        goal: 'flank_to_new_sector',
        tactic: 'tactical_retreat',
        score: 1.25,
        reason: 'Completed retreat — repositioning via alternate NavMesh wing',
      });
    }
    if (this.influenceEnergy < 18 && !vision.canSee) {
      scores.push({
        state: 'RECOVERING',
        goal: 'recover_tactical_influence',
        tactic: 'tactical_retreat',
        score: 0.68,
        reason: 'Low influence budget — holding quiet recovery stance',
      });
    }

    scores.push({
      state: 'PATROLLING',
      goal: 'patrol_interconnected_rooms',
      tactic: 'patrol_sector',
      score: 0.54,
      reason: 'No confirmed target — patrolling connected NavMesh rooms & checking doors',
    });

    for (const s of scores) {
      if (s.state === this.fsmState && this.stateTimerSec < 4.5) {
        s.score += 0.14;
      }
    }
    scores.sort((a, b) => b.score - a.score);
    const best = scores[0];
    this.activeTacticKey = best.tactic;
    this.transitionState(best.state, best.goal, best.score, best.reason, elapsed);
  }

  /**
   * Layer 11: Constrained Environmental Manipulation — limited by Influence Energy & Cooldowns.
   */
  public evaluateEnvironmentalManipulation(
    input: PredatorIntelligenceUpdateInput,
  ): PredatorManipulationAction {
    const none: PredatorManipulationAction = {
      kind: 'none',
      cellX: input.entityCellX,
      cellZ: input.entityCellZ,
      cost: 0,
      reason: '',
    };

    if (input.observerMode || this.manipulationCooldownSec > 0 || this.influenceEnergy < 24) {
      return none;
    }

    const w = AI_PERSONALITY_META[this.personality].weights;
    const evo = this.getEvolutionProfile();
    const wantsManipulate =
      this.fsmState === 'MISDIRECTING' ||
      this.fsmState === 'AMBUSHING' ||
      this.fsmState === 'GUARDING' ||
      this.fsmState === 'STALKING';
    if (!wantsManipulate) return none;

    const targetCellX = this.activeInvestigationTarget?.cellX ?? this.lastConfirmedPos?.cellX ?? input.entityCellX;
    const targetCellZ = this.activeInvestigationTarget?.cellZ ?? this.lastConfirmedPos?.cellZ ?? input.entityCellZ;

    // 1. Mimic sound decoy (costs 24 influence)
    if (this.personality === 'mimic' || (this.fsmState === 'MISDIRECTING' && w.mimicBias >= 1.0)) {
      this.influenceEnergy -= 24;
      this.manipulationCooldownSec = 16;
      return {
        kind: 'mimic_sound',
        cellX: targetCellX + 1,
        cellZ: targetCellZ,
        cost: 24,
        reason: 'Mimicked footsteps & knock in adjacent lane to misdirect subject',
      };
    }

    // 2. Localized blackout when power is online & Manipulator/Opportunist/evolved power monitor (costs 34)
    if (
      input.envSystems.powerOnline &&
      this.influenceEnergy >= 34 &&
      (this.personality === 'manipulator' ||
        this.personality === 'opportunist' ||
        evo.powerMonitorBias >= 0.35)
    ) {
      this.influenceEnergy -= 34;
      this.manipulationCooldownSec = 22;
      return {
        kind: 'localized_blackout',
        cellX: input.entityCellX,
        cellZ: input.entityCellZ,
        cost: 34,
        reason: 'Tripped local breaker — darkens corridor (reduces both player & Predator vision)',
      };
    }

    // 3. Architect corridor topology shift — ONLY if validated mission-safe! (costs 38)
    if (
      this.personality === 'architect' &&
      this.influenceEnergy >= 38 &&
      this.director.canSafelyMutateCell(
        targetCellX,
        targetCellZ,
        input.activeBlueprint,
        input.activeMission,
      )
    ) {
      this.influenceEnergy -= 38;
      this.manipulationCooldownSec = 24;
      return {
        kind: 'shift_corridor',
        cellX: targetCellX,
        cellZ: targetCellZ,
        cost: 38,
        reason: 'The Architect subtly reconfigured an accessible secondary corridor',
      };
    }

    // 4. Close accessible door / trigger machinery distraction (costs 26)
    if (this.influenceEnergy >= 26) {
      this.influenceEnergy -= 26;
      this.manipulationCooldownSec = 18;
      const useMachinery = this.personality === 'manipulator';
      return {
        kind: useMachinery ? 'trigger_machinery' : 'close_door',
        cellX: input.entityCellX,
        cellZ: input.entityCellZ,
        cost: 26,
        reason: useMachinery
          ? 'Triggered nearby machinery to mask footsteps & redirect subject'
          : 'Shut nearby interior door to reshape sightline & acoustic propagation',
      };
    }

    return none;
  }

  private resolveStrategicNavigationGoal(
    input: PredatorIntelligenceUpdateInput,
  ): { cx: number; cz: number; floor: number; label: string } {
    const evo = this.getEvolutionProfile();

    // 1. Confirmed sighting -> navigate directly toward confirmed location (or Bayesian intercept if Hunter/Trapper)
    if (this.hasConfirmedSighting && this.lastConfirmedPos) {
      if (
        (this.fsmState === 'AMBUSHING' || evo.routeInterceptBias > 0.48) &&
        Math.hypot(input.entityX - this.lastConfirmedPos.x, input.entityZ - this.lastConfirmedPos.z) > 9
      ) {
        const ic = this.getPredictedInterceptCell(this.lastConfirmedPos.cellX, this.lastConfirmedPos.cellZ);
        return { cx: ic.cx, cz: ic.cz, floor: this.lastConfirmedPos.floor, label: 'Bayesian Intercept' };
      }
      return {
        cx: this.lastConfirmedPos.cellX,
        cz: this.lastConfirmedPos.cellZ,
        floor: this.lastConfirmedPos.floor,
        label: 'Confirmed Sighting',
      };
    }

    // 2. Retreating -> move AWAY from last confirmed position!
    if (this.fsmState === 'RETREATING' && this.lastConfirmedPos) {
      const awayX = input.entityCellX + Math.sign(input.entityCellX - this.lastConfirmedPos.cellX || 1) * 3;
      const awayZ = input.entityCellZ + Math.sign(input.entityCellZ - this.lastConfirmedPos.cellZ || -1) * 3;
      return { cx: awayX, cz: awayZ, floor: input.entityFloor, label: 'Retreat Vector' };
    }

    // 3. Guarding -> hold top remembered escape corridor or power/security room in blueprint
    if (this.fsmState === 'GUARDING') {
      if (evo.topEscapeCorridor) {
        const [gx, gz] = evo.topEscapeCorridor.split(',').map(Number);
        if (Number.isFinite(gx) && Number.isFinite(gz)) {
          this.guardedCell = { cx: gx, cz: gz, floor: 1 };
          return { cx: gx, cz: gz, floor: 1, label: `Guarding Escape (${gx},${gz})` };
        }
      }
      if (input.activeBlueprint) {
        const keyRoom = input.activeBlueprint.rooms.get(input.activeBlueprint.powerKey);
        if (keyRoom) {
          const roomFloor = keyRoom.hasSecondFloor ? 2 : 1;
          this.guardedCell = { cx: keyRoom.dx, cz: keyRoom.dz, floor: roomFloor };
          return { cx: keyRoom.dx, cz: keyRoom.dz, floor: roomFloor, label: `Guarding ${keyRoom.label}` };
        }
      }
    }

    // 4. Investigating -> move toward heard sound or uninspected environmental disturbance
    if (this.activeInvestigationTarget) {
      return {
        cx: this.activeInvestigationTarget.cellX,
        cz: this.activeInvestigationTarget.cellZ,
        floor: this.activeInvestigationTarget.floor,
        label: this.activeInvestigationTarget.label,
      };
    }

    const uninspected = this.disturbances.find((d) => !d.inspected);
    if (uninspected) {
      return {
        cx: uninspected.cellX,
        cz: uninspected.cellZ,
        floor: uninspected.floor,
        label: uninspected.label,
      };
    }

    // 5. Searching -> sweep rooms around last confirmed sighting
    if (this.fsmState === 'SEARCHING' && this.lastConfirmedPos) {
      const phase = Math.floor(input.elapsed / 3.5) % 4;
      const offsets: Array<[number, number]> = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ];
      const [ox, oz] = offsets[phase];
      return {
        cx: this.lastConfirmedPos.cellX + ox,
        cz: this.lastConfirmedPos.cellZ + oz,
        floor: this.lastConfirmedPos.floor,
        label: 'Room Search Sweep',
      };
    }

    // 6. Patrolling -> pick blueprint rooms or deterministic sector patrol ring (NEVER peeks at player position!)
    if (input.activeBlueprint && input.activeBlueprint.rooms.size > 0) {
      const rooms = Array.from(input.activeBlueprint.rooms.values());
      const idx = Math.floor(input.elapsed / 9.0) % rooms.length;
      const r = rooms[idx];
      return { cx: r.dx, cz: r.dz, floor: r.hasSecondFloor ? 2 : 1, label: `Patrol · ${r.label}` };
    }
    const patrolPhase = Math.floor(input.elapsed / 8.0) % 4;
    const patrolRing: Array<[number, number]> = [
      [2, -2],
      [-2, -2],
      [-2, 2],
      [2, 2],
    ];
    const [px, pz] = patrolRing[patrolPhase];
    return { cx: px, cz: pz, floor: 1, label: 'Sector Patrol' };
  }

  private resolveMovementAndAnimation(): { speedMps: number; anim: PredatorAnimationState; reveal: boolean } {
    const w = AI_PERSONALITY_META[this.personality].weights;
    const diffSpeed =
      this.difficulty === 'nightmare'
        ? 1.18
        : this.difficulty === 'relentless'
          ? 1.08
          : this.difficulty === 'forgiving'
            ? 0.85
            : 1.0;
    const mul = w.baseSpeedMul * diffSpeed;

    // Context-sensitive overrides for all 14 body-language states
    const nextStepClosedDoor =
      this.navPath.length > 0 &&
      this.navMesh.isDoorClosedBetween(
        this.lastEntityCellX,
        this.lastEntityCellZ,
        this.navPath[0].cx,
        this.navPath[0].cz,
      );
    const inspectingDisturbance =
      this.fsmState === 'INVESTIGATING' &&
      this.navPath.length === 0 &&
      this.disturbances.some((d) => d.kind === 'cart_moved' || d.kind === 'object_disturbed');

    if (nextStepClosedDoor) {
      return { speedMps: 0.7 * mul, anim: 'opening_door', reveal: true };
    }
    if (this.fsmState === 'HUNTING' && this.lastDistToPlayerM < 3.4 && this.hasConfirmedSighting) {
      return { speedMps: 4.5 * mul, anim: 'attacking', reveal: true };
    }
    if (this.lastYawChangeRad > 0.55 && this.fsmState !== 'HUNTING' && this.fsmState !== 'RETREATING') {
      return { speedMps: 0.9 * mul, anim: 'turning', reveal: true };
    }

    switch (this.fsmState) {
      case 'DORMANT':
        return { speedMps: 0, anim: 'dormant', reveal: false };
      case 'RECOVERING':
        return { speedMps: 0, anim: 'recovering', reveal: false };
      case 'OBSERVING':
        return { speedMps: 0.35 * mul, anim: 'observing', reveal: true };
      case 'GUARDING':
        return {
          speedMps: this.navPath.length > 0 ? 1.8 * mul : 0,
          anim: this.navPath.length > 0 ? 'walking' : 'listening',
          reveal: true,
        };
      case 'PATROLLING':
        return { speedMps: 2.1 * mul, anim: 'walking', reveal: w.revealThreshold < 0.72 };
      case 'INVESTIGATING':
        if (inspectingDisturbance) {
          return { speedMps: 0.25 * mul, anim: 'inspecting', reveal: true };
        }
        return {
          speedMps: this.stateTimerSec < 1.1 ? 0.55 * mul : 2.75 * mul,
          anim: this.stateTimerSec < 1.1 ? 'listening' : 'investigating',
          reveal: true,
        };
      case 'SEARCHING':
        return {
          speedMps: 2.35 * mul,
          anim: this.stateTimerSec % 5 > 3.6 ? 'inspecting' : 'searching',
          reveal: true,
        };
      case 'SHADOWING':
      case 'STALKING':
        return { speedMps: 2.55 * mul, anim: 'stalking', reveal: w.revealThreshold < 0.85 };
      case 'MISDIRECTING':
        return { speedMps: 1.4 * mul, anim: 'opening_door', reveal: false };
      case 'AMBUSHING':
        return {
          speedMps: this.navPath.length > 0 ? 3.2 * mul : 0.15,
          anim: this.navPath.length > 0 ? 'stalking' : 'listening',
          reveal: true,
        };
      case 'HUNTING':
        return { speedMps: 4.35 * mul, anim: 'running', reveal: true };
      case 'RETREATING':
        return { speedMps: 4.8 * mul, anim: 'retreating', reveal: true };
      case 'REPOSITIONING':
      case 'ADAPTING':
        return { speedMps: 3.1 * mul, anim: 'walking', reveal: false };
    }
  }

  public getPerceptionSnapshot(): PredatorPerceptionSnapshot {
    const ageSec = this.lastConfirmedPos ? Math.max(0, this.lastElapsedSec - this.lastConfirmedPos.timeSec) : 0;
    return {
      visionRangeM: Number(this.visionRangeM.toFixed(1)),
      visionFovDeg: this.visionFovDeg,
      hearingRangeM: Number(this.hearingRangeM.toFixed(1)),
      ambientMasking01: Number(this.ambientMasking01.toFixed(2)),
      hasConfirmedSighting: this.hasConfirmedSighting,
      visualExposureScore: Number(this.visualExposureScore.toFixed(2)),
      beliefState: this.beliefState,
      uncertaintyClass: this.uncertaintyClassification,
      beliefConfidencePct: Math.round(this.beliefConfidencePct),
      lastConfirmedPos: this.lastConfirmedPos
        ? {
            x: Number(this.lastConfirmedPos.x.toFixed(1)),
            z: Number(this.lastConfirmedPos.z.toFixed(1)),
            cellX: this.lastConfirmedPos.cellX,
            cellZ: this.lastConfirmedPos.cellZ,
            floor: this.lastConfirmedPos.floor,
            ageSec: Number(ageSec.toFixed(1)),
          }
        : null,
      strategicTarget: this.activeInvestigationTarget
        ? {
            x: Number(this.activeInvestigationTarget.x.toFixed(1)),
            z: Number(this.activeInvestigationTarget.z.toFixed(1)),
            cellX: this.activeInvestigationTarget.cellX,
            cellZ: this.activeInvestigationTarget.cellZ,
            floor: this.activeInvestigationTarget.floor,
            label: this.activeInvestigationTarget.label,
          }
        : null,
      recentDisturbances: this.disturbances.slice(0, 6),
      lightExposure01: Number(this.lastLightExposure01.toFixed(2)),
      falseDistractionsIdentified: this.falseDistractionsIdentified,
      environmentalNoisesFiltered: this.environmentalNoisesFiltered,
    };
  }

  public update(input: PredatorIntelligenceUpdateInput): PredatorTickOutput {
    const { dt, elapsed } = input;
    this.lastElapsedSec = elapsed;
    this.lastGetOpenNeighbors = input.getOpenNeighbors;
    this.lastEntityCellX = input.entityCellX;
    this.lastEntityCellZ = input.entityCellZ;
    this.lastLightExposure01 = input.envSystems.powerOnline ? (input.playerFlashlightOn ? 1.0 : 0.72) : input.playerFlashlightOn ? 0.55 : 0.18;

    this.stateTimerSec += dt;
    this.totalActiveTime += dt;
    this.dwellSecInCell += dt;
    if (input.playerSprinting) this.sprintTimeAccum += dt;
    else if (input.playerSpeed > 0.4 && !input.playerCrouching) this.walkTimeAccum += dt;
    if (input.playerCrouching) this.crouchTimeAccum += dt;
    if (input.playerHiding) this.hideTimeAccum += dt;
    if (input.playerFlashlightOn) this.flashlightTimeAccum += dt;

    // Mark Predator's current room visited in Multi-Floor NavMesh
    this.navMesh.markVisited(input.entityCellX, input.entityCellZ, elapsed);

    // Regenerate constrained Predator Influence energy slowly (max 100)
    this.influenceEnergy = Math.min(100, this.influenceEnergy + dt * 2.2);
    this.manipulationCooldownSec = Math.max(0, this.manipulationCooldownSec - dt);

    // Ambient masking rises when pumps, machinery, or alarms are loud (helps player sneak!)
    this.ambientMasking01 =
      0.06 +
      (input.envSystems.pumpsRunning ? 0.42 : 0) +
      (input.envSystems.machineryDistractionSec > 0 ? 0.35 : 0) +
      (input.envSystems.camerasAlerted ? 0.18 : 0);

    const diffHearing =
      this.difficulty === 'nightmare'
        ? 1.28
        : this.difficulty === 'relentless'
          ? 1.15
          : this.difficulty === 'forgiving'
            ? 0.8
            : 1.0;
    this.hearingRangeM = 22 * diffHearing * (1 - this.ambientMasking01 * 0.28);

    // Expire stale sounds (>14s) and evaluate arrival at investigation target (detect false decoys!)
    this.soundEvents = this.soundEvents.filter((e) => elapsed - e.timeSec < 14);
    if (this.activeInvestigationTarget) {
      const distToClue = Math.hypot(
        input.entityX - this.activeInvestigationTarget.x,
        input.entityZ - this.activeInvestigationTarget.z,
      );
      if (distToClue < 2.2) {
        const wasDecoy = Boolean(this.activeInvestigationTarget.isDecoySuspect);
        this.activeInvestigationTarget = null;
        if (!this.hasConfirmedSighting) {
          if (wasDecoy) {
            this.falseDistractionsIdentified++;
            this.memory.decoysObserved++;
            this.uncertaintyClassification = 'FALSE_DISTRACTION';
            this.recordTacticOutcome('sound_investigate', false);
          } else {
            this.uncertaintyClassification = 'OLD_LOCATION';
            this.recordTacticOutcome(this.activeTacticKey, false);
          }
          this.beliefConfidencePct = Math.max(12, this.beliefConfidencePct - 25);
        } else {
          this.successfulInvestigations++;
          this.recordTacticOutcome('sound_investigate', true);
        }
      }
    }
    for (const d of this.disturbances) {
      if (!d.inspected && d.cellX === input.entityCellX && d.cellZ === input.entityCellZ) {
        d.inspected = true;
        if (d.kind === 'cart_moved' || d.kind === 'object_disturbed') {
          this.recordTacticOutcome('inspect_disturbance', this.hasConfirmedSighting);
        }
      }
    }

    // Budgeted Perception Check (10 Hz)
    this.perceptionAccum += dt;
    let vision = {
      canSee: this.hasConfirmedSighting,
      exposureScore: this.visualExposureScore,
      inFov: false,
      distanceM: Math.hypot(input.playerX - input.entityX, input.playerZ - input.entityZ),
    };
    this.lastDistToPlayerM = vision.distanceM;
    if (this.perceptionAccum >= 0.1) {
      this.perceptionAccum = 0;
      const prevSaw = this.hasConfirmedSighting;
      vision = this.evaluateVision(input);
      this.hasConfirmedSighting = vision.canSee;
      this.visualExposureScore = vision.exposureScore;
      this.lastDistToPlayerM = vision.distanceM;

      if (vision.canSee) {
        if (!prevSaw && (this.fsmState === 'INVESTIGATING' || this.fsmState === 'SEARCHING' || this.fsmState === 'AMBUSHING')) {
          this.successfulInvestigations++;
          this.recordTacticOutcome(this.activeTacticKey, true);
        }
        this.lastConfirmedPos = {
          x: input.playerX,
          z: input.playerZ,
          cellX: input.playerCellX,
          cellZ: input.playerCellZ,
          floor: input.playerFloor,
          timeSec: elapsed,
        };
        this.beliefState = 'CONFIRMED_VISUAL';
        this.uncertaintyClassification = 'CONFIRMED_SIGHTING';
        this.beliefConfidencePct = Math.min(100, Math.round(68 + vision.exposureScore * 32));
        this.observePlayerCellTransition(input.playerCellX, input.playerCellZ, elapsed);
      } else {
        // Decay belief confidence cleanly when player breaks LOS!
        this.beliefConfidencePct = Math.max(0, this.beliefConfidencePct - 4.2);
        if (this.beliefConfidencePct <= 8) {
          this.beliefState = 'NONE';
          this.uncertaintyClassification =
            this.ambientMasking01 > 0.45 ? 'ENVIRONMENTAL_NOISE' : 'OLD_LOCATION';
        } else if (this.activeInvestigationTarget) {
          this.beliefState = 'UNCERTAIN_SOUND';
          this.uncertaintyClassification = this.activeInvestigationTarget.isDecoySuspect
            ? 'FALSE_DISTRACTION'
            : 'UNVERIFIED_SOUND';
        } else if (this.lastConfirmedPos && elapsed - this.lastConfirmedPos.timeSec < 14) {
          this.beliefState = 'SUSPECTED_ROUTE';
          this.uncertaintyClassification = 'SUSPECTED_PRESENCE';
        } else {
          this.beliefState = 'UNCERTAIN_CLUE';
          this.uncertaintyClassification = 'OLD_LOCATION';
        }
      }
    }

    // If a loud nearby sound reveals player's cell transition, feed Bayesian learner too
    if (this.soundEvents.length > 0 && this.soundEvents[0].perceivedLoudness > 0.42 && !this.soundEvents[0].suspiciousDecoy) {
      this.observePlayerCellTransition(this.soundEvents[0].cellX, this.soundEvents[0].cellZ, elapsed);
    }

    this.classifyPlayerArchetype(input.pw);

    // Budgeted Strategic Utility & GOAP+BT Planning (4 Hz)
    this.planningAccum += dt;
    let manipulation: PredatorManipulationAction = {
      kind: 'none',
      cellX: input.entityCellX,
      cellZ: input.entityCellZ,
      cost: 0,
      reason: '',
    };
    if (this.planningAccum >= 0.25) {
      this.planningAccum = 0;
      this.evaluateUtilityDecision(input, vision);
      manipulation = this.evaluateEnvironmentalManipulation(input);
      if (manipulation.kind === 'close_door' && this.navPath.length > 0) {
        this.navMesh.setDoorClosed(
          input.entityCellX,
          input.entityCellZ,
          this.navPath[0].cx,
          this.navPath[0].cz,
          true,
        );
      }
    }

    // Budgeted Multi-Floor NavMesh Sync & Primary + Alternate Flank A* Pathfinding
    const curBarricades = input.barricadedDoors?.size ?? 0;
    const curObstacles = input.dynamicObstacles?.length ?? 0;
    const topologyChanged =
      curBarricades !== this.lastKnownBarricadeCount || curObstacles !== this.lastDynamicObstacleCount;
    this.lastKnownBarricadeCount = curBarricades;
    this.lastDynamicObstacleCount = curObstacles;
    this.navRecalcAccum += dt;
    if (this.navRecalcAccum >= 0.4 || topologyChanged) {
      this.navRecalcAccum = 0;
      this.navMesh.syncFromWorld(
        input.cellSize,
        input.activeBlueprint,
        input.entityCellX,
        input.entityCellZ,
        input.getOpenNeighbors,
        {
          barricadedDoors: input.barricadedDoors,
          elevatorPowered: input.envSystems.elevatorPowered,
          obstacles: input.dynamicObstacles,
        },
      );
      const navGoal = this.resolveStrategicNavigationGoal(input);
      const useFlank =
        this.fsmState === 'AMBUSHING' ||
        this.fsmState === 'SHADOWING' ||
        this.fsmState === 'REPOSITIONING' ||
        this.personality === 'stalker' ||
        this.personality === 'trapper';
      const { primary, alternate } = this.navMesh.findPrimaryAndAlternatePaths(
        input.entityCellX,
        input.entityCellZ,
        navGoal.cx,
        navGoal.cz,
        input.getOpenNeighbors,
        {
          startFloor: input.entityFloor,
          barricadedDoors: input.barricadedDoors,
          avoidDangerWeight: this.personality === 'patient' || this.personality === 'watcher' ? 0.45 : 0.2,
        },
      );
      const chosenPath = useFlank && alternate.length > 0 ? alternate : primary;
      this.navPath = chosenPath.map((s) => ({
        cx: s.cx,
        cz: s.cz,
        x: s.x,
        z: s.z,
        floor: s.floor,
      }));
    }

    // Periodic persistent memory save
    this.saveThrottleAccum += dt;
    if (this.saveThrottleAccum >= 12) {
      this.saveThrottleAccum = 0;
      this.memory.sprintSecondsTotal += this.sprintTimeAccum * 0.2;
      this.memory.activeSecondsTotal += this.totalActiveTime * 0.2;
      this.saveMemory();
    }

    // Autonomous World Director Tick
    const directorCommand = this.director.update({
      dt,
      elapsed,
      biome: input.biome,
      playerCellX: input.playerCellX,
      playerCellZ: input.playerCellZ,
      playerSprinting: input.playerSprinting,
      playerHiding: input.playerHiding,
      playerFlashlightOn: input.playerFlashlightOn,
      playerDistToPredator: vision.distanceM,
      predatorState: this.fsmState,
      predatorHasSighting: this.hasConfirmedSighting,
      personality: this.personality,
      difficulty: this.difficulty,
      observerMode: input.observerMode,
      envSystems: input.envSystems,
      activeMission: input.activeMission,
      activeBlueprint: input.activeBlueprint,
    });

    const loco = this.resolveMovementAndAnimation();
    this.animationState = loco.anim;

    const desiredLookAt = this.hasConfirmedSighting && this.lastConfirmedPos
      ? { x: this.lastConfirmedPos.x, z: this.lastConfirmedPos.z }
      : this.navPath.length > 0
        ? { x: this.navPath[0].x, z: this.navPath[0].z }
        : this.activeInvestigationTarget
          ? { x: this.activeInvestigationTarget.x, z: this.activeInvestigationTarget.z }
          : null;

    return {
      directorCommand,
      manipulation,
      moveSpeedMps: loco.speedMps,
      shouldReveal: loco.reveal,
      animationState: loco.anim,
      desiredLookAt,
    };
  }
}
