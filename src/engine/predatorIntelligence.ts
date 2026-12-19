import { AI_PERSONALITY_META } from './gameModes';
import {
  AcousticEvent,
  AiDifficulty,
  AiPersonalityId,
  BiomeType,
  PlayerActionWeights,
  PlayerArchetype,
  PredatorFsmState,
} from './types';

const MEMORY_STORAGE_KEY = 'threshold_predator_intelligence_v2';

export interface PredatorNavStep {
  cx: number;
  cz: number;
  x: number;
  z: number;
}

export interface PersistentPredatorMemory {
  version: number;
  sessions: number;
  totalSoundInvestigations: number;
  successfulPredictions: number;
  totalPredictions: number;
  dirTransitions: Record<string, Record<string, number>>;
  hidingSpots: Record<string, number>;
  encounterHistory: Array<{
    timeIso: string;
    biome: BiomeType;
    archetype: PlayerArchetype;
    outcome: 'observed' | 'evaded' | 'ambushed' | 'escaped';
  }>;
  lastSavedAt: number;
}

export interface DirectorCommand {
  kind:
    | 'none'
    | 'audio_decoy'
    | 'corridor_flicker'
    | 'subtle_mutation'
    | 'gravity_inversion'
    | 'stalker_ambush'
    | 'blackout_pressure';
  reason: string;
  targetCellX: number;
  targetCellZ: number;
}

export interface PredatorIntelligenceUpdateInput {
  dt: number;
  elapsed: number;
  playerX: number;
  playerZ: number;
  playerCellX: number;
  playerCellZ: number;
  playerSpeed: number;
  playerSprinting: boolean;
  playerFlashlightOn: boolean;
  playerBatteryPct: number;
  playerStaminaPct: number;
  playerLookAtEntityDot: number;
  entityX: number;
  entityZ: number;
  entityCellX: number;
  entityCellZ: number;
  entityHasLos: boolean;
  biome: BiomeType;
  pw: PlayerActionWeights;
  observerMode: boolean;
  getOpenNeighbors: (cx: number, cz: number) => Array<{ cx: number; cz: number }>;
  cellSize: number;
}

function createEmptyMemory(): PersistentPredatorMemory {
  return {
    version: 2,
    sessions: 1,
    totalSoundInvestigations: 0,
    successfulPredictions: 0,
    totalPredictions: 0,
    dirTransitions: {},
    hidingSpots: {},
    encounterHistory: [],
    lastSavedAt: Date.now(),
  };
}

/**
 * THRESHOLD: ULTIMATE EVOLUTION — Multi-Layer Predator AI & Autonomous World Director
 * Combines:
 * 1. Real Acoustic & Visual Perception (non-omniscient vision cone + sound event hearing)
 * 2. 13-State Strategic Finite State Machine + Utility Planner
 * 3. 7 Evolving AI Personalities
 * 4. Player Archetype Classifier & Real Bayesian Next-Move Predictor with misprediction adaptation
 * 5. A* Corridor Pathfinding respecting world wall topology
 * 6. Persistent Cross-Session Memory with Decay + Reset/Export/Disable controls
 * 7. Autonomous World Director (Buildup -> Suspense -> Peak -> Breather, non-repeating)
 */
export class PredatorIntelligenceCore {
  public fsmState: PredatorFsmState = 'DORMANT';
  public personality: AiPersonalityId = 'silent_observer';
  public personalityLocked = false;
  public difficulty: AiDifficulty = 'adaptive';
  public playerArchetype: PlayerArchetype = 'ANALYZING';

  // Perception
  public visionRangeM = 18;
  public hearingRangeM = 24;
  public soundEvents: AcousticEvent[] = [];
  public lastHeardLabel: string | null = null;
  public activeInvestigationTarget: { x: number; z: number; cellX: number; cellZ: number; label: string } | null =
    null;
  private nextSoundId = 1;

  // A* Corridor Navigation
  public navPath: PredatorNavStep[] = [];
  private navRecalcAccum = 0;

  // Real Bayesian Directional Predictor
  private lastPlayerCellX = 0;
  private lastPlayerCellZ = 0;
  private lastMoveDir: string = 'N';
  private pendingPredictedDir: string | null = null;
  public bayesianConfidencePct = 28;
  public bayesianAccuracyPct = 0;
  private sessionPredHits = 0;
  private sessionPredTotal = 0;
  private mispredictionStreak = 0;

  // Player behavioral telemetry accumulators
  private dwellSecInCell = 0;
  private visitedUniqueCells = new Set<string>();
  private sprintTimeAccum = 0;
  private totalActiveTime = 0;
  private flashlightTimeAccum = 0;
  private stateTimerSec = 0;

  // Autonomous World Director
  public directorPaused = false;
  public directorTensionPct = 14;
  public directorStage: 'BUILDUP' | 'SUSPENSE' | 'PEAK' | 'BREATHER' = 'BUILDUP';
  private directorCooldownSec = 10;
  private recentDirectorKinds: string[] = [];
  public diagnosticMode = false;

  // Persistent Cross-Session Memory
  public persistentMemoryEnabled = true;
  private memory: PersistentPredatorMemory = createEmptyMemory();
  private saveThrottleAccum = 0;

  constructor() {
    this.loadMemoryWithDecay();
  }

  private loadMemoryWithDecay(): void {
    try {
      const raw = window.localStorage.getItem(MEMORY_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<PersistentPredatorMemory>;
      if (parsed.version !== 2) return;
      const mem = createEmptyMemory();
      mem.sessions = (parsed.sessions ?? 0) + 1;
      mem.totalSoundInvestigations = parsed.totalSoundInvestigations ?? 0;
      mem.successfulPredictions = Math.round((parsed.successfulPredictions ?? 0) * 0.88);
      mem.totalPredictions = Math.round((parsed.totalPredictions ?? 0) * 0.88);
      // Gentle cross-session memory decay (0.86) so old habits gradually fade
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
      if (Array.isArray(parsed.encounterHistory)) {
        mem.encounterHistory = parsed.encounterHistory.slice(-24);
      }
      this.memory = mem;
    } catch {
      this.memory = createEmptyMemory();
    }
  }

  private saveMemory(): void {
    if (!this.persistentMemoryEnabled) return;
    try {
      this.memory.lastSavedAt = Date.now();
      window.localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(this.memory));
    } catch {
      // Ignore quota issues
    }
  }

  public setPersistentMemoryEnabled(enabled: boolean): void {
    this.persistentMemoryEnabled = enabled;
    if (!enabled) {
      try {
        window.localStorage.removeItem(MEMORY_STORAGE_KEY);
      } catch {
        // Ignore
      }
    } else {
      this.saveMemory();
    }
  }

  public resetPersistentMemory(): void {
    this.memory = createEmptyMemory();
    this.sessionPredHits = 0;
    this.sessionPredTotal = 0;
    this.bayesianAccuracyPct = 0;
    this.soundEvents = [];
    this.activeInvestigationTarget = null;
    try {
      window.localStorage.removeItem(MEMORY_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  public exportMemoryJson(): string {
    return JSON.stringify(
      {
        personality: this.personality,
        playerArchetype: this.playerArchetype,
        difficulty: this.difficulty,
        bayesianAccuracyPct: this.bayesianAccuracyPct,
        bayesianConfidencePct: this.bayesianConfidencePct,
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
      this.memory.encounterHistory.length
    );
  }

  public setPersonality(id: AiPersonalityId, lock = true): void {
    this.personality = id;
    this.personalityLocked = lock;
  }

  public getPersonalityLabel(): string {
    return AI_PERSONALITY_META[this.personality].label;
  }

  /**
   * Registers a real world acoustic event. If within Predator hearing range (scaled by difficulty),
   * the Predator genuinely hears it and schedules an investigation!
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
  ): void {
    const cellX = Math.round(x / cellSize);
    const cellZ = Math.round(z / cellSize);
    const event: AcousticEvent = {
      id: this.nextSoundId++,
      kind,
      position: { x, y, z },
      cellX,
      cellZ,
      loudness: Math.max(0.05, Math.min(1, loudness)),
      radiusM,
      timeSec,
      investigated: false,
    };
    this.soundEvents.unshift(event);
    if (this.soundEvents.length > 14) {
      this.soundEvents.length = 14;
    }

    const diffHearingMul =
      this.difficulty === 'nightmare'
        ? 1.45
        : this.difficulty === 'relentless'
          ? 1.25
          : this.difficulty === 'forgiving'
            ? 0.78
            : 1.0;
    const effectiveRange = Math.max(this.hearingRangeM, radiusM) * diffHearingMul;
    const dist = Math.hypot(x - entityX, z - entityZ);
    if (dist <= effectiveRange && loudness >= 0.28) {
      const label = `${kind.replace('_', ' ').toUpperCase()} (${Math.round(dist)}m)`;
      this.lastHeardLabel = label;
      this.activeInvestigationTarget = { x, z, cellX, cellZ, label };
      this.memory.totalSoundInvestigations++;
      if (this.fsmState === 'OBSERVING' || this.fsmState === 'STALKING' || this.fsmState === 'REPOSITIONING') {
        this.transitionState('INVESTIGATING');
      }
    }
  }

  private transitionState(next: PredatorFsmState): void {
    if (this.fsmState === next) return;
    this.fsmState = next;
    this.stateTimerSec = 0;
  }

  private classifyPlayerArchetype(pw: PlayerActionWeights): void {
    if (this.totalActiveTime < 14) {
      this.playerArchetype = 'ANALYZING';
      return;
    }
    const sprintRatio = this.sprintTimeAccum / Math.max(1, this.totalActiveTime);
    const flashRatio = this.flashlightTimeAccum / Math.max(1, this.totalActiveTime);

    if (sprintRatio > 0.42 && this.visitedUniqueCells.size > 10) {
      this.playerArchetype = 'SPEEDRUNNER';
    } else if (pw.stillnessFreeze > 0.56 || this.dwellSecInCell > 14) {
      this.playerArchetype = 'HIDER';
    } else if (flashRatio > 0.82 && pw.flashlightReliance > 0.7) {
      this.playerArchetype = 'FLASHLIGHT_RELIANT';
    } else if (pw.chaseBoldness > 0.55) {
      this.playerArchetype = 'AGGRESSIVE';
    } else if (this.visitedUniqueCells.size > 12 && pw.propCuriosity > 0.4) {
      this.playerArchetype = 'EXPLORER';
    } else if (pw.turnBackParanoia > 0.52) {
      this.playerArchetype = 'CAUTIOUS';
    } else {
      this.playerArchetype = 'AVOIDANT';
    }

    // Dynamically evolve AI personality to counter player archetype unless locked by Custom Nightmare / user
    if (!this.personalityLocked && this.totalActiveTime > 26) {
      switch (this.playerArchetype) {
        case 'SPEEDRUNNER':
          this.personality = 'architect';
          break;
        case 'HIDER':
          this.personality = 'territorial';
          break;
        case 'FLASHLIGHT_RELIANT':
          this.personality = 'opportunist';
          break;
        case 'CAUTIOUS':
          this.personality = 'manipulator';
          break;
        case 'EXPLORER':
          this.personality = 'patient_hunter';
          break;
        case 'AGGRESSIVE':
          this.personality = 'mimic';
          break;
        default:
          this.personality = 'silent_observer';
          break;
      }
    }
  }

  private updateBayesianPrediction(cx: number, cz: number): void {
    if (cx === this.lastPlayerCellX && cz === this.lastPlayerCellZ) return;

    const dx = cx - this.lastPlayerCellX;
    const dz = cz - this.lastPlayerCellZ;
    let actualDir = 'N';
    if (Math.abs(dx) >= Math.abs(dz)) {
      actualDir = dx > 0 ? 'E' : 'W';
    } else {
      actualDir = dz > 0 ? 'S' : 'N';
    }

    // Score previous Bayesian prediction!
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
          this.transitionState('ADAPTING');
          this.mispredictionStreak = 0;
        }
      }
      const denom = Math.max(1, this.sessionPredTotal);
      this.bayesianAccuracyPct = Math.round((this.sessionPredHits / denom) * 100);
    }

    // Update Markov/Bayesian transition table with Laplace smoothing
    const key = this.lastMoveDir;
    if (!this.memory.dirTransitions[key]) {
      this.memory.dirTransitions[key] = { N: 1, S: 1, E: 1, W: 1 };
    }
    this.memory.dirTransitions[key][actualDir] = (this.memory.dirTransitions[key][actualDir] ?? 1) + 1.4;

    // Predict next move from new `actualDir`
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

    this.lastMoveDir = actualDir;
    this.lastPlayerCellX = cx;
    this.lastPlayerCellZ = cz;
    this.dwellSecInCell = 0;
    this.visitedUniqueCells.add(`${cx},${cz}`);
  }

  /**
   * Real A* corridor navigation respecting world wall openness (`getOpenNeighbors`).
   */
  public computeAStarPath(
    startCx: number,
    startCz: number,
    goalCx: number,
    goalCz: number,
    getOpenNeighbors: (cx: number, cz: number) => Array<{ cx: number; cz: number }>,
    cellSize: number,
    maxSteps = 42,
  ): PredatorNavStep[] {
    if (startCx === goalCx && startCz === goalCz) return [];

    const keyOf = (x: number, z: number) => `${x},${z}`;
    const open: Array<{ cx: number; cz: number; f: number }> = [
      { cx: startCx, cz: startCz, f: Math.abs(goalCx - startCx) + Math.abs(goalCz - startCz) },
    ];
    const cameFrom = new Map<string, { cx: number; cz: number }>();
    const gScore = new Map<string, number>([[keyOf(startCx, startCz), 0]]);
    const closed = new Set<string>();

    let expansions = 0;
    let bestKey = keyOf(startCx, startCz);
    let bestH = Math.abs(goalCx - startCx) + Math.abs(goalCz - startCz);

    while (open.length > 0 && expansions < maxSteps) {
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
        const tentG = (gScore.get(curKey) ?? 0) + 1;
        if (tentG < (gScore.get(nk) ?? Infinity)) {
          cameFrom.set(nk, { cx: cur.cx, cz: cur.cz });
          gScore.set(nk, tentG);
          const h = Math.abs(goalCx - n.cx) + Math.abs(goalCz - n.cz);
          open.push({ cx: n.cx, cz: n.cz, f: tentG + h });
        }
      }
    }

    const path: PredatorNavStep[] = [];
    let walkKey: string | undefined = bestKey;
    while (walkKey && cameFrom.has(walkKey)) {
      const [xs, zs] = walkKey.split(',');
      const cx = Number(xs);
      const cz = Number(zs);
      path.push({ cx, cz, x: cx * cellSize, z: cz * cellSize });
      const prev = cameFrom.get(walkKey)!;
      walkKey = keyOf(prev.cx, prev.cz);
    }
    path.reverse();
    return path.slice(0, 12);
  }

  public update(input: PredatorIntelligenceUpdateInput): DirectorCommand {
    const { dt, elapsed } = input;
    this.stateTimerSec += dt;
    this.totalActiveTime += dt;
    this.dwellSecInCell += dt;
    if (input.playerSprinting) this.sprintTimeAccum += dt;
    if (input.playerFlashlightOn) this.flashlightTimeAccum += dt;

    // Record habitual hiding spots if player camps motionless
    if (this.dwellSecInCell > 16) {
      const cellKey = `${input.biome}:${input.playerCellX},${input.playerCellZ}`;
      this.memory.hidingSpots[cellKey] = (this.memory.hidingSpots[cellKey] ?? 0) + dt * 0.1;
    }

    // Expire old acoustic clues after 14s
    this.soundEvents = this.soundEvents.filter((e) => elapsed - e.timeSec < 14);

    // Update Bayesian predictor & Archetype classifier
    this.updateBayesianPrediction(input.playerCellX, input.playerCellZ);
    this.classifyPlayerArchetype(input.pw);

    // Perception ranges scale dynamically with flashlight & difficulty
    const diffScale =
      this.difficulty === 'nightmare'
        ? 1.38
        : this.difficulty === 'relentless'
          ? 1.18
          : this.difficulty === 'forgiving'
            ? 0.78
            : 1.0;
    this.visionRangeM = (input.playerFlashlightOn ? 23 : 13.5) * diffScale;
    this.hearingRangeM = (input.playerSprinting ? 28 : 19) * diffScale;

    const distToPlayer = Math.hypot(input.playerX - input.entityX, input.playerZ - input.entityZ);
    const canSeePlayer = input.entityHasLos && distToPlayer <= this.visionRangeM;
    const playerVulnerable = input.playerBatteryPct < 24 || input.playerStaminaPct < 22;

    // 13-State Strategic Finite State Machine Utility Transitions
    if (input.observerMode) {
      this.transitionState(this.activeInvestigationTarget ? 'INVESTIGATING' : 'OBSERVING');
    } else if (this.totalActiveTime < 6) {
      this.transitionState('DORMANT');
    } else {
      switch (this.fsmState) {
        case 'DORMANT':
          if (this.totalActiveTime >= 6) this.transitionState('OBSERVING');
          break;
        case 'OBSERVING':
          if (this.activeInvestigationTarget) {
            this.transitionState('INVESTIGATING');
          } else if (canSeePlayer && input.playerLookAtEntityDot > 0.78 && this.personality === 'silent_observer') {
            this.transitionState('RETREATING');
          } else if (playerVulnerable && this.personality === 'opportunist') {
            this.transitionState('HUNTING');
          } else if (this.stateTimerSec > 7.5) {
            this.transitionState(this.personality === 'manipulator' ? 'MISDIRECTING' : 'STALKING');
          }
          break;
        case 'INVESTIGATING':
          if (canSeePlayer && distToPlayer < 12) {
            this.transitionState(this.personality === 'patient_hunter' ? 'AMBUSHING' : 'HUNTING');
          } else if (this.stateTimerSec > 6.5) {
            this.activeInvestigationTarget = null;
            this.transitionState('STALKING');
          }
          break;
        case 'STALKING':
          if (canSeePlayer && distToPlayer < 10.5) {
            this.transitionState('HUNTING');
          } else if (this.stateTimerSec > 8) {
            this.transitionState(
              this.personality === 'mimic'
                ? 'SHADOWING'
                : this.personality === 'architect'
                  ? 'TESTING'
                  : 'AMBUSHING',
            );
          }
          break;
        case 'SHADOWING':
          if (distToPlayer < 9) this.transitionState('TESTING');
          else if (this.stateTimerSec > 7) this.transitionState('AMBUSHING');
          break;
        case 'MISDIRECTING':
          if (this.stateTimerSec > 5.5) this.transitionState('AMBUSHING');
          break;
        case 'TESTING':
          if (this.stateTimerSec > 5) this.transitionState(playerVulnerable ? 'HUNTING' : 'REPOSITIONING');
          break;
        case 'AMBUSHING':
          if (canSeePlayer && distToPlayer < 11) this.transitionState('HUNTING');
          else if (this.stateTimerSec > 8) this.transitionState('REPOSITIONING');
          break;
        case 'HUNTING':
          if (this.stateTimerSec > 8.5 || (input.playerLookAtEntityDot > 0.85 && distToPlayer > 14)) {
            this.transitionState('RETREATING');
          }
          break;
        case 'RETREATING':
          if (this.stateTimerSec > 4.2) this.transitionState('REPOSITIONING');
          break;
        case 'REPOSITIONING':
          if (this.stateTimerSec > 5.0) this.transitionState('OBSERVING');
          break;
        case 'ADAPTING':
          if (this.stateTimerSec > 3.5) this.transitionState('REPOSITIONING');
          break;
        case 'RECOVERING':
          if (this.stateTimerSec > 4.0) this.transitionState('OBSERVING');
          break;
      }
    }

    // Recompute A* navigation route at 2.5 Hz
    this.navRecalcAccum += dt;
    if (this.navRecalcAccum >= 0.4) {
      this.navRecalcAccum = 0;
      const goalCx = this.activeInvestigationTarget?.cellX ?? input.playerCellX;
      const goalCz = this.activeInvestigationTarget?.cellZ ?? input.playerCellZ;
      this.navPath = this.computeAStarPath(
        input.entityCellX,
        input.entityCellZ,
        goalCx,
        goalCz,
        input.getOpenNeighbors,
        input.cellSize,
      );
    }

    // Periodic persistent memory save
    this.saveThrottleAccum += dt;
    if (this.saveThrottleAccum >= 12) {
      this.saveThrottleAccum = 0;
      this.saveMemory();
    }

    // Autonomous World Director Pacing Curve (Buildup -> Suspense -> Peak -> Breather)
    return this.updateDirector(dt, input, distToPlayer, canSeePlayer);
  }

  private updateDirector(
    dt: number,
    input: PredatorIntelligenceUpdateInput,
    distToPlayer: number,
    canSeePlayer: boolean,
  ): DirectorCommand {
    const none: DirectorCommand = {
      kind: 'none',
      reason: '',
      targetCellX: input.playerCellX,
      targetCellZ: input.playerCellZ,
    };

    if (this.directorPaused || input.observerMode) {
      return none;
    }

    const diffPace =
      this.difficulty === 'nightmare'
        ? 1.45
        : this.difficulty === 'relentless'
          ? 1.2
          : this.difficulty === 'forgiving'
            ? 0.72
            : 1.0;

    // Tension rises with proximity, LOS, and darkness, and drops during BREATHER
    if (this.directorStage === 'BREATHER') {
      this.directorTensionPct = Math.max(12, this.directorTensionPct - dt * 5.2);
      if (this.directorTensionPct <= 24) this.directorStage = 'BUILDUP';
    } else {
      const proximityGain = Math.max(0, 1 - distToPlayer / 26) * 6.5;
      const baseGain = (1.1 + proximityGain + (canSeePlayer ? 4.5 : 0)) * diffPace;
      this.directorTensionPct = Math.min(100, this.directorTensionPct + dt * baseGain);
      if (this.directorTensionPct >= 82) this.directorStage = 'PEAK';
      else if (this.directorTensionPct >= 48) this.directorStage = 'SUSPENSE';
      else this.directorStage = 'BUILDUP';
    }

    this.directorCooldownSec -= dt * diffPace;
    if (this.directorCooldownSec > 0) return none;

    // Pick a contextual, non-repeating horror beat matched to pacing stage & personality
    const candidates: Array<{ kind: DirectorCommand['kind']; reason: string }> =
      this.directorStage === 'PEAK'
        ? [
            { kind: 'stalker_ambush', reason: 'Peak tension ambush along predicted player vector' },
            { kind: 'blackout_pressure', reason: 'Localized circuit drop during high vulnerability' },
            { kind: 'gravity_inversion', reason: 'Non-Euclidean gravity inversion spike' },
          ]
        : this.directorStage === 'SUSPENSE'
          ? [
              { kind: 'subtle_mutation', reason: 'Subtle corridor topology adjustment behind subject' },
              { kind: 'corridor_flicker', reason: 'Staged fluorescent instability ahead of player' },
              { kind: 'audio_decoy', reason: 'Spatial acoustic misdirection from adjacent wing' },
            ]
          : [
              { kind: 'audio_decoy', reason: 'Distant structural knock to test subject caution' },
              { kind: 'corridor_flicker', reason: 'Early environmental tension buildup' },
            ];

    const filtered = candidates.filter((c) => !this.recentDirectorKinds.includes(c.kind));
    const chosen = (filtered.length > 0 ? filtered : candidates)[
      Math.floor(Math.random() * (filtered.length > 0 ? filtered.length : candidates.length))
    ];

    this.recentDirectorKinds.push(chosen.kind);
    if (this.recentDirectorKinds.length > 3) this.recentDirectorKinds.shift();

    if (this.directorStage === 'PEAK') {
      this.directorStage = 'BREATHER';
      this.directorCooldownSec = 16;
    } else {
      this.directorCooldownSec = 12;
    }

    return {
      kind: chosen.kind,
      reason: chosen.reason,
      targetCellX: input.playerCellX,
      targetCellZ: input.playerCellZ,
    };
  }
}
