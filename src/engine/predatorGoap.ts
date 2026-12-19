import { AI_PERSONALITY_META } from './gameModes';
import {
  AiPersonalityId,
  GoapPlanSnapshot,
  PredatorEvolutionProfile,
  PredatorFsmState,
  UncertaintyClassification,
} from './types';

export interface GoapWorldState {
  hasConfirmedSighting: boolean;
  uncertaintyClass: UncertaintyClassification;
  confidence01: number;
  distanceM: number;
  travelTimeSec: number;
  playerVulnerable: boolean;
  staredDown: boolean;
  hasSoundClue: boolean;
  hasDisturbedCartOrObject: boolean;
  hasRecentSighting: boolean;
  powerOnline: boolean;
  influenceEnergy: number;
  personality: AiPersonalityId;
  fsmState: PredatorFsmState;
  evolution: PredatorEvolutionProfile;
  missionActive: boolean;
  tacticBonus: (tactic: string) => number;
}

export interface GoapCandidateGoal {
  id: string;
  label: string;
  targetFsm: PredatorFsmState;
  utility: number;
  risk01: number;
  btNode: string;
  steps: Array<{ action: string; cost: number }>;
  reason: string;
}

/**
 * THRESHOLD APOCALYPSE — PART 2 OF 3
 * Hybrid GOAP (Goal-Oriented Action Planner) + Behavior Tree Executive Layer.
 *
 * Evaluates 12 independent Predator goals against perception, uncertainty, risk,
 * distance/travel-time, environmental state, past Q-learning rewards, mission state,
 * and the active personality's distinct priority profile.
 */
export class PredatorStrategicPlanner {
  public currentPlan: GoapPlanSnapshot = {
    goalName: 'acoustic_standby',
    totalCost: 1.0,
    estimatedRisk01: 0.1,
    activeBtNode: 'Selector::DormantListen',
    steps: [{ action: 'HoldSilentPost', cost: 1.0, status: 'active' }],
  };

  public evaluatePlan(ws: GoapWorldState): GoapCandidateGoal {
    const w = AI_PERSONALITY_META[ws.personality].weights;
    const distFactor = Math.max(0.25, 1 - ws.distanceM / 36);
    const travelPenalty = Math.min(0.45, ws.travelTimeSec * 0.03);
    const lightRisk = ws.powerOnline ? 0.38 : 0.12;
    const riskAdjusted = (baseRisk: number) =>
      Math.max(0, Math.min(1, baseRisk * (1.25 - Math.min(0.95, w.riskTolerance * 0.65))));

    const candidates: GoapCandidateGoal[] = [];

    // Goal 1: Pursue Confirmed Target
    if (ws.hasConfirmedSighting) {
      const risk = riskAdjusted(lightRisk + (ws.staredDown ? 0.28 : 0));
      const util =
        (0.76 + ws.confidence01 * 0.42 + (ws.playerVulnerable ? 0.34 * w.opportunismBias : 0)) *
          w.pursuitBias *
          w.visionPriority *
          0.78 +
        ws.tacticBonus('direct_pursuit') -
        risk * 0.35;
      candidates.push({
        id: 'pursue_confirmed',
        label: 'Pursue Confirmed Subject',
        targetFsm: 'HUNTING',
        utility: util,
        risk01: risk,
        btNode: 'Sequence::ConfirmedContact->CloseGap->Attack',
        steps: [
          { action: 'LockVisualBearing', cost: 0.5 },
          { action: 'SprintNavPath', cost: Math.max(1.0, ws.travelTimeSec * 0.4) },
          { action: 'CloseAndEngage', cost: 1.4 },
        ],
        reason: `Confirmed sighting at ${ws.distanceM.toFixed(1)}m (risk ${Math.round(risk * 100)}%)`,
      });
    }

    // Goal 2: Observe Subject from Distance
    if (ws.hasConfirmedSighting && ws.distanceM >= 8.5) {
      const risk = riskAdjusted(0.16);
      const util =
        (0.7 + (ws.distanceM > 13 ? 0.25 : 0)) * w.observeBias * w.visionPriority * 0.72 +
        ws.tacticBonus('distant_observe');
      candidates.push({
        id: 'observe_player',
        label: 'Observe Subject Silently',
        targetFsm: 'OBSERVING',
        utility: util,
        risk01: risk,
        btNode: 'Sequence::HoldSightline->LogBehavior->PrepareVanish',
        steps: [
          { action: 'MaintainSafeSightline', cost: 0.6 },
          { action: 'RecordMovementHabits', cost: 0.8 },
          { action: 'BreakLosOnGazeLock', cost: 0.9 },
        ],
        reason: `Studying subject habits from ${ws.distanceM.toFixed(1)}m without tipping hand`,
      });
    }

    // Goal 3: Retreat & Reposition
    if (ws.staredDown && w.retreatCaution > 0.92) {
      const risk = 0.08;
      const util = (0.88 + 0.32 * w.retreatCaution) + ws.tacticBonus('tactical_retreat');
      candidates.push({
        id: 'retreat_reposition',
        label: 'Retreat & Reposition Flank',
        targetFsm: 'RETREATING',
        utility: util,
        risk01: risk,
        btNode: 'Sequence::BreakSightline->EvadeCorridor->FlankAlternate',
        steps: [
          { action: 'DisengageSightline', cost: 0.7 },
          { action: 'TakeAlternateNavRoute', cost: 1.5 },
          { action: 'ReestablishAmbushPost', cost: 1.2 },
        ],
        reason: 'Direct gaze exposure exceeded personality caution threshold',
      });
    }

    // Goal 4: Inspect Disturbed Shopping Cart / Physical Prop (Part 1 ↔ Part 2 Emergent!)
    if (ws.hasDisturbedCartOrObject && !ws.hasConfirmedSighting) {
      const risk = riskAdjusted(0.22);
      const util =
        (0.76 + ws.evolution.lockerSearchBias * 0.28) * w.investigationPreference * 0.88 -
        travelPenalty +
        ws.tacticBonus('inspect_disturbance');
      candidates.push({
        id: 'inspect_disturbed_cart',
        label: 'Inspect Disturbed Prop & Sweep Nearby',
        targetFsm: 'INVESTIGATING',
        utility: util,
        risk01: risk,
        btNode: 'Sequence::MoveToDisturbedObject->InspectPosition->SweepLockers',
        steps: [
          { action: 'NavigateToDisturbedProp', cost: Math.max(1.0, ws.travelTimeSec * 0.45) },
          { action: 'InspectMovedObject', cost: 1.1 },
          { action: 'SweepAdjacentHidingZones', cost: 1.6 },
        ],
        reason: 'Physical object/cart disturbance detected — inspecting trail and nearby cover',
      });
    }

    // Goal 5: Investigate Unverified Sound
    if (ws.hasSoundClue && ws.uncertaintyClass !== 'FALSE_DISTRACTION' && ws.uncertaintyClass !== 'ENVIRONMENTAL_NOISE') {
      const risk = riskAdjusted(0.24);
      const util =
        (0.66 + ws.confidence01 * 0.38) * w.hearingPriority * w.investigationPreference * 0.72 -
        travelPenalty +
        ws.tacticBonus('sound_investigate');
      candidates.push({
        id: 'investigate_noise',
        label: 'Investigate Acoustic Contact',
        targetFsm: 'INVESTIGATING',
        utility: util,
        risk01: risk,
        btNode: 'Sequence::OrientToAcousticBearing->ApproachQuietly->VerifySource',
        steps: [
          { action: 'ListenAndTriangulate', cost: 0.4 },
          { action: 'TraverseNavToSoundCell', cost: Math.max(1.0, ws.travelTimeSec * 0.5) },
          { action: 'EvaluateGenuineOrDecoy', cost: 0.9 },
        ],
        reason: `Investigating acoustic signature (${Math.round(ws.confidence01 * 100)}% conf)`,
      });
    }

    // Goal 6: Search Last Known Area & Hiding Cabinets
    if (!ws.hasConfirmedSighting && ws.hasRecentSighting) {
      const risk = riskAdjusted(0.28);
      const util =
        (0.72 + ws.evolution.lockerSearchBias * 0.42 * w.memoryPriority) * w.investigationPreference * 0.76 +
        ws.tacticBonus('room_search');
      candidates.push({
        id: 'search_area',
        label: ws.evolution.lockerSearchBias > 0.3 ? 'Search Rooms & Priority Lockers' : 'Search Last Known Sector',
        targetFsm: 'SEARCHING',
        utility: util,
        risk01: risk,
        btNode: 'Sequence::ReachLastKnown->SweepCorners->CheckLearnedCabinets',
        steps: [
          { action: 'MoveToLastKnownRoom', cost: 1.2 },
          { action: 'SweepAdjacentRooms', cost: 1.5 },
          {
            action: ws.evolution.lockerSearchBias > 0.3 ? 'InspectPreferredCabinets' : 'CheckRandomCover',
            cost: 1.1,
          },
        ],
        reason: 'Sightline lost — executing structured room & hiding-zone search',
      });
    }

    // Goal 7: Intercept Likely Escape Route
    if (ws.confidence01 >= 0.34 && (ws.hasRecentSighting || ws.hasSoundClue)) {
      const risk = riskAdjusted(0.3);
      const util =
        (0.62 + ws.evolution.routeInterceptBias * 0.45 * w.memoryPriority + distFactor * 0.2) *
          w.ambushBias *
          0.84 +
        ws.tacticBonus('route_intercept');
      candidates.push({
        id: 'intercept_escape',
        label: 'Intercept Predicted Escape Route',
        targetFsm: 'AMBUSHING',
        utility: util,
        risk01: risk,
        btNode: 'Sequence::PredictBayesianVector->TakeFlankNav->StageAmbush',
        steps: [
          { action: 'ComputeBayesianInterceptCell', cost: 0.5 },
          { action: 'PlanAlternateFlankRoute', cost: 1.4 },
          { action: 'WaitInAmbushPosture', cost: 1.0 },
        ],
        reason: 'Predicting subject trajectory and cutting off downstream corridor',
      });
    }

    // Goal 8: Protect Territory / Guard Important Passage
    if (w.guardBias > 1.05 || ws.evolution.corridorGuardBias > 0.25 || ws.evolution.powerMonitorBias > 0.25) {
      const risk = riskAdjusted(0.18);
      const isTerritorial = ws.personality === 'territorial';
      const util =
        (0.56 + Math.max(ws.evolution.corridorGuardBias, ws.evolution.powerMonitorBias) * 0.46) *
          w.guardBias *
          (ws.missionActive ? 1.08 : 0.96) +
        ws.tacticBonus('guard_chokepoint');
      candidates.push({
        id: isTerritorial ? 'protect_territory' : 'guard_passage',
        label: isTerritorial ? 'Defend Core Wing Territory' : 'Guard Strategic Chokepoint',
        targetFsm: 'GUARDING',
        utility: util,
        risk01: risk,
        btNode: isTerritorial
          ? 'Sequence::ClaimCoreWing->PatrolBoundary->ExpelIntruder'
          : 'Sequence::IdentifyChokepoint->OccupyJunction->MonitorDoors',
        steps: [
          { action: 'SelectStrategicHub', cost: 0.6 },
          { action: 'MoveToGuardPost', cost: 1.3 },
          { action: 'MonitorAdjacentDoors', cost: 0.9 },
        ],
        reason: isTerritorial
          ? 'Defending core sector wing against unauthorized intrusion'
          : 'Controlling high-value chokepoint or remembered escape corridor',
      });
    }

    // Goal 9: Follow at a Distance (Stalker / Patient)
    if (ws.hasSoundClue || ws.hasRecentSighting) {
      const risk = riskAdjusted(0.2);
      const util =
        (0.58 + distFactor * 0.25) * (w.observeBias * 0.55 + w.ambushBias * 0.45) * 0.92 +
        ws.tacticBonus('distant_stalk');
      candidates.push({
        id: 'follow_distant',
        label: 'Shadow Subject at Distance',
        targetFsm: 'STALKING',
        utility: util,
        risk01: risk,
        btNode: 'Sequence::MatchCadence->StayOutsideFlashlight->CloseGradually',
        steps: [
          { action: 'SelectShadowFlankLane', cost: 0.9 },
          { action: 'MatchSubjectPaceSilently', cost: 1.1 },
          { action: 'WaitForMistakeOrDarkness', cost: 1.0 },
        ],
        reason: 'Shadowing suspected route silently while waiting for vulnerability',
      });
    }

    // Goal 10: Manipulate Environmental System / Create Distraction
    if (ws.influenceEnergy >= 24 && (w.manipulateBias > 1.05 || w.mimicBias > 1.05 || w.topologyBias > 1.1)) {
      const risk = riskAdjusted(0.15);
      const isMimic = w.mimicBias >= w.manipulateBias && w.mimicBias >= w.topologyBias;
      const util =
        (0.58 + (ws.powerOnline ? 0.14 : 0.04)) *
          Math.max(w.manipulateBias, w.mimicBias, w.topologyBias) *
          0.74 +
        ws.tacticBonus('env_manipulate');
      candidates.push({
        id: isMimic ? 'create_distraction' : 'manipulate_environment',
        label: isMimic ? 'Stage Acoustic Mimic Distraction' : 'Sabotage Facility Systems',
        targetFsm: 'MISDIRECTING',
        utility: util,
        risk01: risk,
        btNode: isMimic
          ? 'Sequence::SelectAdjacentRoom->EmitMimicAudio->FlankOpposite'
          : 'Sequence::EvaluateBreakerOrDoor->ExecuteSabotage->ExploitDarkness',
        steps: [
          { action: isMimic ? 'SelectEchoCorridor' : 'TargetBreakerOrDoor', cost: 0.8 },
          { action: isMimic ? 'ProjectMimicSoundCue' : 'TriggerSystemManipulation', cost: 1.2 },
          { action: 'RepositionToExploitReaction', cost: 1.1 },
        ],
        reason: isMimic
          ? 'Deploying misleading directional audio to pull subject into ambush'
          : 'Manipulating power, doors, or corridor connections to constrain options',
      });
    }

    // Goal 11: Baseline Sector Patrol
    candidates.push({
      id: 'patrol_sector',
      label: 'Patrol Connected Rooms',
      targetFsm: 'PATROLLING',
      utility: 0.54,
      risk01: 0.1,
      btNode: 'Sequence::PickUnvisitedRoom->FollowNavMesh->ScanDoors',
      steps: [
        { action: 'SelectLeastVisitedRoom', cost: 0.5 },
        { action: 'TraverseMultiFloorNav', cost: 1.6 },
        { action: 'CheckForDisturbances', cost: 0.7 },
      ],
      reason: 'No confirmed contact — patrolling interconnected rooms & listening',
    });

    candidates.sort((a, b) => b.utility - a.utility);
    const chosen = candidates[0];

    const totalCost = chosen.steps.reduce((acc, s) => acc + s.cost, 0);
    this.currentPlan = {
      goalName: chosen.id,
      totalCost: Number(totalCost.toFixed(2)),
      estimatedRisk01: Number(chosen.risk01.toFixed(2)),
      activeBtNode: chosen.btNode,
      steps: chosen.steps.map((s, idx) => ({
        action: s.action,
        cost: Number(s.cost.toFixed(2)),
        status: idx === 0 ? 'active' : 'pending',
      })),
    };

    return chosen;
  }
}
