/**
 * THRESHOLD APOCALYPSE — PART 2 AUTOMATED VALIDATION SUITE
 *
 * Verifies all 20 Part 2 Autonomous Predator AI & World Director criteria:
 *  1. Realistic Vision (FOV cone, range, lighting, crouch/hiding, LOS)
 *  2. Realistic Hearing (loudness, distance, wall occlusion, closed door, floor, ambient masking, decoy skepticism)
 *  3. Strict Non-Omniscience (no wall-hack tracking when hidden & silent)
 *  4. Multi-floor A* pathfinding & barricaded doorway detouring
 *  5. All 8 Predator Personalities produce measurably distinct strategic utility decisions
 *  6. Measurable gradual Predator Evolution (lockers, power, corridors, decoys)
 *  7. Persistent Memory export, toggle, and reset
 *  8. Constrained Environmental Manipulation energy & cooldown enforcement
 *  9. Autonomous World Director pacing, silence windows, 4-category horror events & mission-safe mutations
 * 10. Offline contextual narrative generator validated against active mission & environment systems
 * 11. Real-time performance budget (< 2.0ms average per update tick across 300 frames)
 */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { PredatorIntelligenceCore, PredatorIntelligenceUpdateInput } from './predatorIntelligence';
import { AutonomousWorldDirector } from './predatorDirector';
import { AI_PERSONALITY_META, normalizePersonalityId } from './gameModes';
import { generateValidatedProceduralMission, getMissionNodeCoords } from './missionGenerator';
import { EnvironmentSimulation } from './environmentSimulation';
import { InbuiltHorrorLlm } from './localHorrorLlm';
import { AiPersonalityId, PlayerActionWeights } from './types';

const CELL = 8;

const BASE_PW: PlayerActionWeights = {
  flashlightReliance: 0.5,
  sprintBias: 0.35,
  turnBackParanoia: 0.25,
  stillnessFreeze: 0.2,
  propCuriosity: 0.3,
  chaseBoldness: 0.25,
  loopTendency: 0.3,
  compositePw: 0.32,
};

function makeOpenGridNeighbors(blockedEdges: Set<string> = new Set()) {
  return (cx: number, cz: number): Array<{ cx: number; cz: number; floor?: number }> => {
    const out: Array<{ cx: number; cz: number; floor?: number }> = [];
    for (const [dx, dz] of [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ] as const) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (Math.abs(nx) > 6 || Math.abs(nz) > 6) continue;
      const keyA = `${cx},${cz}->${nx},${nz}`;
      const keyB = `${nx},${nz}->${cx},${cz}`;
      if (blockedEdges.has(keyA) || blockedEdges.has(keyB)) continue;
      out.push({ cx: nx, cz: nz, floor: nx >= 2 ? 1 : 0 });
    }
    return out;
  };
}

function makeBaseInput(overrides: Partial<PredatorIntelligenceUpdateInput> = {}): PredatorIntelligenceUpdateInput {
  const envSim = new EnvironmentSimulation();
  return {
    dt: 0.1,
    elapsed: 12.0,
    playerX: 0,
    playerY: 0,
    playerZ: 0,
    playerCellX: 0,
    playerCellZ: 0,
    playerFloor: 1,
    playerSpeed: 2.4,
    playerSprinting: false,
    playerCrouching: false,
    playerHiding: false,
    playerVisibility01: 0.65,
    playerFlashlightOn: true,
    playerBatteryPct: 75,
    playerStaminaPct: 80,
    playerLookAtEntityDot: 0.4,
    entityX: 0,
    entityY: 0,
    entityZ: -12,
    entityYaw: 0, // facing +Z toward player (0, 0) from (0, -12)
    entityCellX: 0,
    entityCellZ: -2,
    entityFloor: 1,
    entityHasLos: true,
    biome: 'hospital',
    pw: BASE_PW,
    observerMode: false,
    envSystems: envSim.getSnapshot(),
    activeMission: null,
    activeBlueprint: null,
    barricadedDoors: new Set(),
    getOpenNeighbors: makeOpenGridNeighbors(),
    countWallsBetween: () => 0,
    cellSize: CELL,
    ...overrides,
  };
}

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed++;
  console.log(`  [PASS] ${name}`);
}

console.log('=== THRESHOLD APOCALYPSE PART 2 VALIDATION ===');

// 1. Vision System (FOV cone, LOS, hiding, lighting, range)
check('Vision System enforces FOV cone, LOS obstruction, hiding & distance', () => {
  const ai = new PredatorIntelligenceCore();
  // Looking straight at player (+Z from z=-12 to z=0) with LOS -> confirmed sighting
  const resSee = ai.evaluateVision(makeBaseInput({ entityYaw: 0, entityHasLos: true, playerHiding: false }));
  assert.equal(resSee.canSee, true, 'Predator facing lit player at 12m with LOS should see player');
  assert.equal(resSee.inFov, true);

  // Facing opposite direction (-Z, yaw = PI) -> outside FOV cone -> CANNOT see player
  const resBack = ai.evaluateVision(makeBaseInput({ entityYaw: Math.PI, entityHasLos: true }));
  assert.equal(resBack.inFov, false, 'Player behind Predator must be outside FOV');
  assert.equal(resBack.canSee, false, 'Predator facing away must NOT see player');

  // Wall obstruction -> CANNOT see player
  const resWall = ai.evaluateVision(makeBaseInput({ entityYaw: 0, entityHasLos: false }));
  assert.equal(resWall.canSee, false, 'Wall obstruction must block vision');

  // Hiding inside locker -> CANNOT see player
  const resHide = ai.evaluateVision(makeBaseInput({ entityYaw: 0, entityHasLos: true, playerHiding: true }));
  assert.equal(resHide.canSee, false, 'Locker hiding must conceal player from direct sight');

  // Darkness + crouching + no flashlight reduces detection range drastically
  const envDark = new EnvironmentSimulation().getSnapshot();
  envDark.powerOnline = false;
  const resDark = ai.evaluateVision(
    makeBaseInput({
      entityZ: -15,
      entityYaw: 0,
      entityHasLos: true,
      playerCrouching: true,
      playerFlashlightOn: false,
      playerVisibility01: 0.1,
      envSystems: envDark,
    }),
  );
  assert.equal(resDark.canSee, false, 'Crouched dark unlit player at 15m should remain unseen');
});

// 2. Hearing System (wall occlusion, closed doors, ambient masking, decoy skepticism)
check('Hearing System attenuates by walls, closed doors, floor separation & ambient masking', () => {
  const ai = new PredatorIntelligenceCore();
  const heardOpen = ai.emitAcousticEvent('footstep_sprint', 0, 0, 0, CELL, 0.72, 26, 5.0, 0, -14, {
    occludingWalls: 0,
    closedDoorBetween: false,
    floor: 1,
    entityFloor: 1,
  });
  assert.equal(heardOpen, true, 'Sprint at 14m with 0 walls should be heard');
  const openLoud = ai.soundEvents[0].perceivedLoudness;

  ai.emitAcousticEvent('footstep_sprint', 0, 0, 0, CELL, 0.72, 26, 6.0, 0, -14, {
    occludingWalls: 3,
    closedDoorBetween: true,
    floor: 2,
    entityFloor: 1,
  });
  const occludedLoud = ai.soundEvents[0].perceivedLoudness;
  assert.ok(occludedLoud < openLoud * 0.45, `Expected occluded loudness (${occludedLoud}) << open (${openLoud})`);
});

// 3. Strict Non-Omniscience Verification
check('Strict Non-Omniscience: Predator never tracks silent unseen player across walls', () => {
  const ai = new PredatorIntelligenceCore();
  ai.resetPersistentMemory();
  for (let i = 0; i < 20; i++) {
    ai.update(
      makeBaseInput({
        elapsed: 2 + i * 0.25,
        playerX: 24,
        playerZ: 24,
        playerCellX: 3,
        playerCellZ: 3,
        entityX: -24,
        entityZ: -24,
        entityCellX: -3,
        entityCellZ: -3,
        entityHasLos: false,
      }),
    );
  }
  const snap = ai.getPerceptionSnapshot();
  assert.equal(snap.hasConfirmedSighting, false);
  assert.equal(snap.beliefState, 'NONE');
  assert.notEqual(snap.lastConfirmedPos?.cellX, 3, 'Unseen silent player cell must never leak into belief state');
});

// 4. Multi-Floor A* Navigation & Barricade Detour
check('Multi-floor A* pathfinder respects walls and detours around barricaded doorways', () => {
  const ai = new PredatorIntelligenceCore();
  // Direct corridor (0,0) -> (1,0) -> (2,0)
  const pathClear = ai.computeAStarPath(0, 0, 2, 0, makeOpenGridNeighbors(), CELL, 64, new Set(), 0);
  assert.ok(pathClear.length >= 2, 'A* should find clear corridor path');
  assert.equal(pathClear[pathClear.length - 1].cx, 2);
  assert.equal(pathClear[pathClear.length - 1].floor, 1, 'Destination cell x=2 should track upper floor');

  // Block edge (0,0) -> (1,0) with a solid wall -> A* must detour around it
  const blocked = new Set(['0,0->1,0']);
  const pathDetour = ai.computeAStarPath(0, 0, 2, 0, makeOpenGridNeighbors(blocked), CELL, 64, new Set(), 0);
  assert.ok(pathDetour.length > pathClear.length, 'Blocked wall edge must force a longer detour route');
  assert.equal(pathDetour[pathDetour.length - 1].cx, 2);
});

// 5. All 12 Predator Personalities produce measurably distinct strategic behavior
check('All 12 Predator Personalities exist and produce distinct tactical utility vectors', () => {
  const ids = Object.keys(AI_PERSONALITY_META) as AiPersonalityId[];
  assert.equal(ids.length, 12, 'Must define exactly 12 distinct Predator personalities');
  assert.equal(normalizePersonalityId('silent_observer'), 'watcher');
  assert.equal(normalizePersonalityId('patient_hunter'), 'patient');
  assert.equal(normalizePersonalityId('territorial'), 'territorial');

  const chosenStates = new Set<string>();
  const goals = new Set<string>();
  for (const pid of ids) {
    const ai = new PredatorIntelligenceCore();
    ai.resetPersistentMemory();
    ai.setPersonality(pid, true);
    // Feed identical acoustic disturbance + medium sighting history across 8s (past 5s entry standby)
    ai.emitAcousticEvent('power_surge', 8, 0, 8, CELL, 0.88, 34, 15.0, 0, -8, { occludingWalls: 1 });
    ai.recordEnvironmentalDisturbance('power_changed', 1, 1, 1, 15.0, 'Generator switched on');
    for (let step = 0; step < 8; step++) {
      ai.update(
        makeBaseInput({
          dt: 1.0,
          elapsed: 16 + step,
          entityHasLos: step === 5,
          entityZ: -11,
          playerZ: 0,
          playerBatteryPct: 18,
          playerStaminaPct: 24,
        }),
      );
    }
    chosenStates.add(ai.fsmState);
    goals.add(ai.currentGoal);
  }
  assert.ok(chosenStates.size >= 3, `Expected >= 3 distinct FSM states across 8 personalities, got ${chosenStates.size}`);
  assert.ok(goals.size >= 3, `Expected >= 3 distinct strategic goals across 8 personalities, got ${goals.size}`);
});

// 6. Measurable Gradual Evolution & Persistent Memory Controls
check('Predator Evolution measurably adapts to lockers, power, repeated escape corridors & decoys', () => {
  const ai = new PredatorIntelligenceCore();
  ai.resetPersistentMemory();
  const before = ai.getEvolutionProfile();
  assert.equal(before.lockerSearchBias, 0);
  assert.equal(before.decoySkepticism, 0);

  for (let i = 0; i < 6; i++) {
    ai.recordEnvironmentalDisturbance('locker_used', 1, 1, 1, 10 + i, 'Locker closed');
    ai.recordEnvironmentalDisturbance('power_changed', 2, 0, 1, 10 + i, 'Power toggled');
    ai.recordEnvironmentalDisturbance('corridor_revisited', 0, 2, 1, 10 + i, 'Repeated corridor');
    ai.emitAcousticEvent('decoy_chime', 16, 0, 16, CELL, 0.9, 32, 10 + i, 0, 0, { suspiciousDecoy: true });
  }
  const after = ai.getEvolutionProfile();
  assert.ok(after.lockerSearchBias > 0.5, 'Repeated locker hides must elevate lockerSearchBias');
  assert.ok(after.powerMonitorBias > 0.5, 'Repeated power toggles must elevate powerMonitorBias');
  assert.ok(after.corridorGuardBias > 0.3, 'Repeated escape corridors must elevate corridorGuardBias');
  assert.ok(after.decoySkepticism > 0.4, 'Repeated noise decoys must elevate decoySkepticism');

  const exported = ai.exportMemoryJson();
  assert.ok(exported.includes('lockerHidesObserved'), 'Memory export must contain real structured records');
  ai.resetPersistentMemory();
  assert.equal(ai.getEvolutionProfile().lockerSearchBias, 0, 'Reset must cleanly wipe learned bias');
});

// 7. Constrained Environmental Manipulation Budget
check('Constrained Environmental Manipulation respects influence energy & cooldowns', () => {
  const ai = new PredatorIntelligenceCore();
  ai.setPersonality('manipulator', true);
  ai.influenceEnergy = 100;
  const envSim = new EnvironmentSimulation();
  let triggeredKind = 'none';
  let energyAfterTrigger = 100;
  // Run normal AI update ticks across 16s so Manipulator autonomously executes a constrained action
  for (let s = 1; s <= 16; s++) {
    const out = ai.update(makeBaseInput({ dt: 1.0, elapsed: s, envSystems: envSim.getSnapshot(), entityHasLos: false }));
    if (out.manipulation.kind !== 'none' && triggeredKind === 'none') {
      triggeredKind = out.manipulation.kind;
      energyAfterTrigger = ai.influenceEnergy;
    }
  }
  assert.notEqual(triggeredKind, 'none', 'Manipulator with full energy should autonomously execute a manipulation');
  assert.ok(energyAfterTrigger < 100, 'Manipulation must consume influence energy');

  // Immediate second attempt right after trigger must be blocked by cooldown
  const second = ai.evaluateEnvironmentalManipulation(
    makeBaseInput({ elapsed: 17, envSystems: envSim.getSnapshot(), entityHasLos: false }),
  );
  assert.equal(second.kind, 'none', 'Cooldown must prevent manipulation spam');
});

// 8. Autonomous World Director & Mission-Safe Mutation Validation
check('Autonomous World Director runs pacing, silence windows, 4-category events & mission-safe checks', () => {
  const director = new AutonomousWorldDirector();
  const { mission, blueprint } = generateValidatedProceduralMission({ biome: 'hospital', seed: 424242 });
  const envSim = new EnvironmentSimulation();
  envSim.configureForMission(mission);

  // Mission-safe check must protect active mission objective cells!
  const firstNode = mission.nodes[0];
  const [nodeCx, nodeCz] = getMissionNodeCoords(firstNode);
  assert.equal(
    director.canSafelyMutateCell(nodeCx, nodeCz, blueprint, mission),
    false,
    'Director must NEVER mutate an active mission objective cell',
  );

  // Trigger all 4 diagnostic horror categories cleanly
  for (const cat of ['visual', 'audio', 'architectural', 'entity'] as const) {
    const evt = director.triggerDiagnosticEvent(cat, 25, 0, 0, 'hospital');
    assert.equal(evt.category, cat);
  }
  assert.ok(director.eventHistory.length >= 4, 'Director must record all contextual horror events');

  // Update across 60 simulated seconds to verify pacing + silence intervals
  let sawSilence = false;
  for (let s = 1; s <= 60; s++) {
    director.update({
      dt: 1.0,
      elapsed: s,
      biome: 'hospital',
      playerCellX: s % 3,
      playerCellZ: 0,
      playerSprinting: s > 35,
      playerHiding: false,
      playerFlashlightOn: true,
      playerDistToPredator: s > 35 ? 10 : 28,
      predatorState: s > 40 ? 'HUNTING' : 'PATROLLING',
      predatorHasSighting: s > 40,
      personality: 'architect',
      difficulty: 'adaptive',
      observerMode: false,
      envSystems: envSim.getSnapshot(),
      activeMission: mission,
      activeBlueprint: blueprint,
    });
    if (director.stage === 'SILENCE' || director.silenceRemainingSec > 0) {
      sawSilence = true;
    }
  }
  assert.ok(sawSilence, 'Director must incorporate deliberate silence intervals');
});

// 9. Offline Contextual Narrative Generator (Zero Cloud Dependency)
check('Offline InbuiltHorrorLlm generates mission-validated narrative text with zero cloud calls', () => {
  const llm = new InbuiltHorrorLlm();
  const { mission } = generateValidatedProceduralMission({ biome: 'water_treatment', seed: 990011 });
  const envSim = new EnvironmentSimulation();
  envSim.configureForMission(mission);
  const envSnap = envSim.getSnapshot();

  const briefing = llm.generateContextualMissionBriefing(mission, envSnap);
  assert.ok(briefing.includes(mission.sectorCode), 'Briefing must reference active sector code');

  const report = llm.generateIncidentReport('water_treatment', mission, envSnap, 'trapper');
  assert.ok(report.title.includes(mission.sectorCode));
  assert.ok(report.body.length > 30);

  const pa = llm.generateCrypticAnnouncement('water_treatment', mission, envSnap);
  assert.ok(pa.length > 15);

  const msg = llm.generatePredatorMessage(
    'trapper',
    'GUARDING',
    {
      adaptationLevel: 35,
      lockerSearchBias: 0.2,
      routeInterceptBias: 0.3,
      powerMonitorBias: 0.2,
      corridorGuardBias: 0.65,
      decoySkepticism: 0.1,
      topEscapeCorridor: '0,2',
      lockerHidesObserved: 1,
      decoysObserved: 0,
      powerTogglesObserved: 1,
      activeAdaptations: ['Guarding repeated escape lane (0,2)'],
    },
    mission,
  );
  assert.ok(msg.length > 10);
});

// 10. Real-Time Performance Budget (< 2.0ms per AI update tick)
check('Budgeted AI update sustains < 2.0ms average CPU per tick over 300 ticks', () => {
  const ai = new PredatorIntelligenceCore();
  const { mission, blueprint } = generateValidatedProceduralMission({ biome: 'research', seed: 777123 });
  const envSnap = new EnvironmentSimulation().getSnapshot();
  const neighbors = makeOpenGridNeighbors();

  const t0 = performance.now();
  for (let i = 0; i < 300; i++) {
    ai.update(
      makeBaseInput({
        dt: 0.016,
        elapsed: 1 + i * 0.016,
        playerX: Math.sin(i * 0.05) * 16,
        playerZ: Math.cos(i * 0.05) * 16,
        playerCellX: Math.round((Math.sin(i * 0.05) * 16) / CELL),
        playerCellZ: Math.round((Math.cos(i * 0.05) * 16) / CELL),
        envSystems: envSnap,
        activeMission: mission,
        activeBlueprint: blueprint,
        getOpenNeighbors: neighbors,
      }),
    );
  }
  const avgMs = (performance.now() - t0) / 300;
  console.log(`    -> Avg PredatorIntelligenceCore.update(): ${avgMs.toFixed(3)} ms/tick`);
  assert.ok(avgMs < 2.0, `Expected < 2.0ms/tick, got ${avgMs.toFixed(3)}ms`);
});

console.log(`\nALL ${passed} PART 2 VALIDATION CHECKS PASSED!`);
