import { computeReachableRooms, SectorBlueprint } from './sectorBlueprint';
import {
  AiDifficulty,
  AiPersonalityId,
  BiomeType,
  EnvironmentSystemSnapshot,
  HorrorEventRecord,
  MissionGraph,
  PredatorFsmState,
} from './types';

export type DirectorPacingStage = 'SILENCE' | 'BUILDUP' | 'SUSPENSE' | 'PEAK' | 'BREATHER';

export type DirectorEventCategory = 'visual' | 'audio' | 'architectural' | 'entity';

export interface ContextualHorrorCommand {
  kind:
    | 'none'
    | 'visual_silhouette'
    | 'visual_shadow_sweep'
    | 'visual_room_alteration'
    | 'visual_optical_glitch'
    | 'audio_distant_footsteps'
    | 'audio_pa_announcement'
    | 'audio_environmental_knock'
    | 'audio_distant_voice'
    | 'audio_machinery_surge'
    | 'audio_mimic_decoy'
    | 'arch_door_state_shift'
    | 'arch_corridor_mutation'
    | 'arch_gravity_pulse'
    | 'arch_revisited_loop'
    | 'entity_distant_observe'
    | 'entity_shadow_flank'
    | 'entity_blackout_pressure'
    | 'entity_ambush_intercept';
  category: DirectorEventCategory;
  reason: string;
  targetCellX: number;
  targetCellZ: number;
  announceText?: string;
}

export interface WorldDirectorInput {
  dt: number;
  elapsed: number;
  biome: BiomeType;
  playerCellX: number;
  playerCellZ: number;
  playerSprinting: boolean;
  playerHiding: boolean;
  playerFlashlightOn: boolean;
  playerDistToPredator: number;
  predatorState: PredatorFsmState;
  predatorHasSighting: boolean;
  personality: AiPersonalityId;
  difficulty: AiDifficulty;
  observerMode: boolean;
  envSystems: EnvironmentSystemSnapshot;
  activeMission: MissionGraph | null;
  activeBlueprint: SectorBlueprint | null;
}

/**
 * THRESHOLD APOCALYPSE PART 2 — Autonomous World Director & Contextual Horror Event Engine.
 * Coordinates Predator state, procedural missions, environmental systems, architectural mutations,
 * and deliberate psychological pacing (including mandatory silence intervals).
 * Never issues mutations that softlock or invalidate an active Part 1 MissionGraph.
 */
export class AutonomousWorldDirector {
  public paused = false;
  public tensionPct = 14;
  public stage: DirectorPacingStage = 'SILENCE';
  public silenceRemainingSec = 10;
  public eventHistory: HorrorEventRecord[] = [];
  private nextEventId = 1;
  private cooldownSec = 11;
  private recentKinds: string[] = [];

  // Pattern detection: tracks how often the player visits each corridor cell
  private cellVisitCounts = new Map<string, number>();
  private lastCellKey = '';
  private corridorEscalationStage = new Map<string, number>();

  public reset(): void {
    this.tensionPct = 14;
    this.stage = 'SILENCE';
    this.silenceRemainingSec = 10;
    this.cooldownSec = 11;
    this.recentKinds = [];
    this.cellVisitCounts.clear();
    this.corridorEscalationStage.clear();
    this.lastCellKey = '';
  }

  /**
   * Validates that an architectural mutation never breaks Part 1 blueprint reachability.
   */
  public canSafelyMutateCell(
    cellX: number,
    cellZ: number,
    blueprint: SectorBlueprint | null,
    mission: MissionGraph | null,
  ): boolean {
    if (!blueprint) return true;
    const key = `${cellX},${cellZ}`;
    if (key === blueprint.entryKey || key === blueprint.extractionKey) {
      return false;
    }
    if (mission) {
      const hasActiveMissionNode = mission.nodes.some(
        (n) => !n.completed && n.dx === cellX && n.dz === cellZ,
      );
      if (hasActiveMissionNode) return false;
    }
    // Verify current graph remains 100% reachable
    const reachable = computeReachableRooms(blueprint);
    return reachable.size >= blueprint.rooms.size;
  }

  public triggerDiagnosticEvent(
    category: DirectorEventCategory,
    elapsed: number,
    cellX: number,
    cellZ: number,
    biome: BiomeType,
  ): ContextualHorrorCommand {
    let cmd: ContextualHorrorCommand;
    switch (category) {
      case 'visual':
        cmd = {
          kind: 'visual_silhouette',
          category: 'visual',
          reason: 'Diagnostic visual silhouette event triggered',
          targetCellX: cellX,
          targetCellZ: cellZ,
        };
        break;
      case 'audio':
        cmd = {
          kind: 'audio_pa_announcement',
          category: 'audio',
          reason: 'Diagnostic directional audio & announcement cue triggered',
          targetCellX: cellX,
          targetCellZ: cellZ,
          announceText: `SECTOR ${biome.toUpperCase()} · UNSCHEDULED MOVEMENT DETECTED ON ADJACENT CORRIDOR.`,
        };
        break;
      case 'architectural':
        cmd = {
          kind: 'arch_corridor_mutation',
          category: 'architectural',
          reason: 'Diagnostic mission-safe corridor mutation triggered',
          targetCellX: cellX,
          targetCellZ: cellZ,
        };
        break;
      case 'entity':
        cmd = {
          kind: 'entity_shadow_flank',
          category: 'entity',
          reason: 'Diagnostic Predator shadowing flank cue triggered',
          targetCellX: cellX,
          targetCellZ: cellZ,
        };
        break;
    }
    this.recordEvent(cmd, elapsed);
    return cmd;
  }

  private recordEvent(cmd: ContextualHorrorCommand, elapsed: number): void {
    this.eventHistory.unshift({
      id: this.nextEventId++,
      timeSec: elapsed,
      category: cmd.category,
      kind: cmd.kind,
      summary: cmd.reason,
      tensionPct: Math.round(this.tensionPct),
      cellX: cmd.targetCellX,
      cellZ: cmd.targetCellZ,
    });
    if (this.eventHistory.length > 28) {
      this.eventHistory.length = 28;
    }
    this.recentKinds.push(cmd.kind);
    if (this.recentKinds.length > 4) this.recentKinds.shift();
  }

  public update(input: WorldDirectorInput): ContextualHorrorCommand {
    const none: ContextualHorrorCommand = {
      kind: 'none',
      category: 'audio',
      reason: '',
      targetCellX: input.playerCellX,
      targetCellZ: input.playerCellZ,
    };

    if (this.paused || input.observerMode) {
      return none;
    }

    const diffPace =
      input.difficulty === 'nightmare'
        ? 1.38
        : input.difficulty === 'relentless'
          ? 1.18
          : input.difficulty === 'forgiving'
            ? 0.72
            : 1.0;

    // Track repeated visits to the same corridor cell for reactive architectural sequences!
    const cellKey = `${input.playerCellX},${input.playerCellZ}`;
    let repeatedCorridorEscalation = 0;
    if (cellKey !== this.lastCellKey) {
      this.lastCellKey = cellKey;
      const visits = (this.cellVisitCounts.get(cellKey) ?? 0) + 1;
      this.cellVisitCounts.set(cellKey, visits);
      if (visits >= 2) {
        const nextEsc = (this.corridorEscalationStage.get(cellKey) ?? 0) + 1;
        this.corridorEscalationStage.set(cellKey, nextEsc);
        repeatedCorridorEscalation = nextEsc;
      }
    }

    // Deliberate silence & pacing state machine (SILENCE -> BUILDUP -> SUSPENSE -> PEAK -> BREATHER)
    if (this.stage === 'SILENCE') {
      this.silenceRemainingSec = Math.max(0, this.silenceRemainingSec - dtSafe(input.dt));
      this.tensionPct = Math.max(10, this.tensionPct - input.dt * 1.4);
      if (this.silenceRemainingSec <= 0) {
        this.stage = 'BUILDUP';
      }
      return none;
    }

    if (this.stage === 'BREATHER') {
      this.tensionPct = Math.max(14, this.tensionPct - input.dt * 5.2);
      if (this.tensionPct <= 24) {
        this.stage = 'SILENCE';
        // Patient, Watcher, and Stalker personalities enforce longer unnerving silence windows!
        this.silenceRemainingSec =
          input.personality === 'patient' || input.personality === 'watcher' || input.personality === 'stalker'
            ? 14
            : input.personality === 'hunter' || input.personality === 'predator_prime'
              ? 6
              : 9;
      }
      return none;
    }

    // Tension climbs organically from proximity, visual contact, darkness, hazards & active mission stress
    const proximityGain = Math.max(0, 1 - input.playerDistToPredator / 28) * 5.8;
    const hazardStress =
      (!input.envSystems.powerOnline ? 1.8 : 0) +
      (input.envSystems.waterLevelM > 0.3 ? 1.4 : 0) +
      (input.envSystems.airQualityPct < 60 ? 1.5 : 0) +
      (input.envSystems.camerasAlerted ? 2.4 : 0);
    const visualSpike = input.predatorHasSighting ? 5.2 : 0;
    const hideRelief = input.playerHiding ? -1.4 : 0;
    const tensionDelta = (0.85 + proximityGain + hazardStress + visualSpike + hideRelief) * diffPace;

    this.tensionPct = Math.max(10, Math.min(100, this.tensionPct + input.dt * tensionDelta));
    if (this.tensionPct >= 82) this.stage = 'PEAK';
    else if (this.tensionPct >= 48) this.stage = 'SUSPENSE';
    else this.stage = 'BUILDUP';

    this.cooldownSec -= input.dt * diffPace;
    if (this.cooldownSec > 0) return none;

    // 1. Contextual Reactive Corridor Sequence when player revisits the same corridor repeatedly!
    if (repeatedCorridorEscalation >= 1 && this.stage !== 'PEAK') {
      const safeToMutate = this.canSafelyMutateCell(
        input.playerCellX,
        input.playerCellZ,
        input.activeBlueprint,
        input.activeMission,
      );
      if (repeatedCorridorEscalation === 1) {
        const cmd: ContextualHorrorCommand = {
          kind: 'arch_door_state_shift',
          category: 'architectural',
          reason: `Revisited corridor (${cellKey}) — distant door state subtly altered`,
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        };
        this.cooldownSec = 13;
        this.recordEvent(cmd, input.elapsed);
        return cmd;
      }
      if (repeatedCorridorEscalation === 2) {
        const cmd: ContextualHorrorCommand = {
          kind: 'visual_room_alteration',
          category: 'visual',
          reason: `Familiar room (${cellKey}) subtly altered on revisit`,
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        };
        this.cooldownSec = 14;
        this.recordEvent(cmd, input.elapsed);
        return cmd;
      }
      if (repeatedCorridorEscalation >= 3 && safeToMutate) {
        const cmd: ContextualHorrorCommand = {
          kind: 'arch_revisited_loop',
          category: 'architectural',
          reason: `Repeated loop at (${cellKey}) — world redirects route & opens alternate passage`,
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        };
        this.cooldownSec = 18;
        this.recordEvent(cmd, input.elapsed);
        return cmd;
      }
    }

    // 2. Build contextual candidates tailored to pacing stage, personality, and mission/environment state
    const candidates: ContextualHorrorCommand[] = [];
    const safeMutate = this.canSafelyMutateCell(
      input.playerCellX,
      input.playerCellZ,
      input.activeBlueprint,
      input.activeMission,
    );

    if (this.stage === 'BUILDUP') {
      candidates.push(
        {
          kind: 'audio_distant_footsteps',
          category: 'audio',
          reason: 'Distant echoing footsteps in adjacent wing to test player caution',
          targetCellX: input.playerCellX + 1,
          targetCellZ: input.playerCellZ,
        },
        {
          kind: 'audio_environmental_knock',
          category: 'audio',
          reason: 'Structural knocking behind partition wall during low-tension buildup',
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ + 1,
        },
        {
          kind: 'visual_shadow_sweep',
          category: 'visual',
          reason: 'Moving shadow silhouette swept across far intersection',
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ - 1,
        },
      );
      if (
        input.personality === 'watcher' ||
        input.personality === 'patient' ||
        input.personality === 'stalker'
      ) {
        candidates.push({
          kind: 'entity_distant_observe',
          category: 'entity',
          reason: `${input.personality.toUpperCase()} chose silent upper-floor or long-range observation`,
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        });
      }
      if (input.personality === 'territorial' || input.personality === 'predator_prime') {
        candidates.push({
          kind: 'arch_door_state_shift',
          category: 'architectural',
          reason: `${input.personality.toUpperCase()} secured adjacent wing door to narrow approach`,
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        });
      }
    } else if (this.stage === 'SUSPENSE') {
      candidates.push(
        {
          kind: 'audio_pa_announcement',
          category: 'audio',
          reason: 'Misleading facility intercom broadcast referencing active sector',
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
          announceText: input.activeMission
            ? `ATTENTION: ${input.activeMission.sectorCode} PERSONNEL — RETURN TO ${input.activeMission.regionName}.`
            : `FACILITY INTERCOM: CORRIDOR LIGHTS SCHEDULED FOR MAINTENANCE SHUTDOWN.`,
        },
        {
          kind: 'audio_distant_voice',
          category: 'audio',
          reason: 'Low directional voice murmur drifting through ventilation ducts',
          targetCellX: input.playerCellX - 1,
          targetCellZ: input.playerCellZ,
        },
        {
          kind: 'visual_silhouette',
          category: 'visual',
          reason: 'Brief distant figure sighted down corridor sightline',
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        },
      );
      if (input.personality === 'mimic') {
        candidates.push({
          kind: 'audio_mimic_decoy',
          category: 'audio',
          reason: 'The Mimic imitated player cadence from an adjacent flank corridor',
          targetCellX: input.playerCellX + 1,
          targetCellZ: input.playerCellZ - 1,
        });
      }
      if ((input.personality === 'manipulator' || input.envSystems.powerOnline) && !input.playerHiding) {
        candidates.push({
          kind: 'audio_machinery_surge',
          category: 'audio',
          reason: 'Unscheduled facility machinery startup masking ambient footsteps',
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ + 1,
        });
      }
      if (
        safeMutate &&
        (input.personality === 'architect' ||
          input.personality === 'predator_prime' ||
          input.biome === 'fracture' ||
          input.biome === 'backrooms')
      ) {
        candidates.push({
          kind: 'arch_corridor_mutation',
          category: 'architectural',
          reason: 'Validated corridor geometry shift behind player (mission path preserved)',
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        });
      }
      if (input.personality === 'stalker' || input.personality === 'adaptive') {
        candidates.push({
          kind: 'entity_shadow_flank',
          category: 'entity',
          reason: `${input.personality.toUpperCase()} silently shifted to flanking wing after quiet interval`,
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        });
      }
    } else {
      // PEAK tension — decisive but restrained, never cheap spam
      candidates.push(
        {
          kind: 'entity_ambush_intercept',
          category: 'entity',
          reason: 'Peak tension interception positioned along suspected escape route',
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        },
        {
          kind: 'entity_blackout_pressure',
          category: 'entity',
          reason: 'Localized circuit blackout spike during peak tension',
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        },
        {
          kind: 'visual_optical_glitch',
          category: 'visual',
          reason: 'Electromagnetic camcorder surge synced with Predator proximity',
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        },
      );
      if (input.biome === 'fracture' || input.personality === 'architect') {
        candidates.push({
          kind: 'arch_gravity_pulse',
          category: 'architectural',
          reason: 'Localized metric gravity pulse inside fractured sector',
          targetCellX: input.playerCellX,
          targetCellZ: input.playerCellZ,
        });
      }
    }

    const fresh = candidates.filter((c) => !this.recentKinds.includes(c.kind));
    const pool = fresh.length > 0 ? fresh : candidates;
    if (pool.length === 0) return none;

    // Deterministic-leaning contextual pick (weighted toward first non-repeating match)
    const idx = Math.floor(Math.abs(Math.sin(input.elapsed * 3.17 + this.tensionPct)) * pool.length) % pool.length;
    const chosen = pool[idx];
    this.recordEvent(chosen, input.elapsed);

    if (this.stage === 'PEAK') {
      this.stage = 'BREATHER';
      this.cooldownSec = 17;
    } else if (this.stage === 'SUSPENSE') {
      this.cooldownSec = 13;
    } else {
      this.cooldownSec = 12;
    }

    return chosen;
  }
}

function dtSafe(dt: number): number {
  return Number.isFinite(dt) && dt > 0 ? Math.min(0.25, dt) : 0;
}
