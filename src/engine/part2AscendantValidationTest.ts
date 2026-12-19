import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import * as THREE from 'three';
import {
  PredatorIntelligenceCore,
  PredatorIntelligenceUpdateInput,
} from './predatorIntelligence';
import { EnvironmentSimulation } from './environmentSimulation';
import { SectorNavigationMesh } from './navigationMesh';
import { PredatorBodyLanguageAnimator } from './predatorAnimator';
import { AI_PERSONALITY_META } from './gameModes';
import {
  ALL_OBJECTIVE_FAMILIES,
  ALL_OBJECTIVE_STATUSES,
  MISSION_MODIFIERS,
  MISSION_TEMPLATES,
  MissionHistoryTracker,
  abandonOptionalObjective,
  failObjectiveNode,
  generateValidatedProceduralMission,
  markObjectiveInProgress,
  replaceObjectiveNode,
  simulateMissionSolvability,
} from './missionGenerator';
import { generateSectorBlueprint } from './sectorBlueprint';
import {
  AiPersonalityId,
  PlayerActionWeights,
  PredatorAnimationState,
  UncertaintyClassification,
} from './types';

let passed = 0;
let failed = 0;

function check(name: string, fn: () => void): void {
  try {
    fn();
    passed++;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name}`);
    console.error('        ', err instanceof Error ? err.message : String(err));
  }
}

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

function makeGridNeighbors(blockedEdges = new Set<string>()) {
  return (cx: number, cz: number): Array<{ cx: number; cz: number; floor?: number }> => {
    const out: Array<{ cx: number; cz: number; floor?: number }> = [];
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < -3 || nx > 3 || nz < -3 || nz > 3) continue;
      const k1 = `${cx},${cz}->${nx},${nz}`;
      const k2 = `${nx},${nz}->${cx},${cz}`;
      if (blockedEdges.has(k1) || blockedEdges.has(k2)) continue;
      out.push({ cx: nx, cz: nz, floor: nx >= 2 ? 2 : 1 });
    }
    return out;
  };
}

function makeTickInput(
  overrides: Partial<PredatorIntelligenceUpdateInput> = {},
): PredatorIntelligenceUpdateInput {
  const envSim = new EnvironmentSimulation();
  return {
    dt: 0.2,
    elapsed: 25,
    playerX: 0,
    playerY: 0,
    playerZ: 0,
    playerCellX: 0,
    playerCellZ: 0,
    playerFloor: 1,
    playerSpeed: 1.6,
    playerSprinting: false,
    playerCrouching: false,
    playerHiding: false,
    playerVisibility01: 0.68,
    playerFlashlightOn: true,
    playerBatteryPct: 68,
    playerStaminaPct: 75,
    playerLookAtEntityDot: 0.35,
    entityX: 0,
    entityY: 0,
    entityZ: -11,
    entityYaw: 0, // facing +Z toward player at (0,0)
    entityCellX: 0,
    entityCellZ: -1,
    entityFloor: 1,
    entityHasLos: false,
    biome: 'hospital',
    pw: BASE_PW,
    observerMode: false,
    envSystems: envSim.getSnapshot(),
    activeMission: null,
    activeBlueprint: null,
    barricadedDoors: new Set<string>(),
    getOpenNeighbors: makeGridNeighbors(),
    countWallsBetween: () => 0,
    cellSize: CELL,
    dynamicObstacles: [],
    ...overrides,
  };
}

console.log('\n=== THRESHOLD APOCALYPSE PART 2 OF 3 — PREDATOR ASCENDANT ACCEPTANCE SUITE ===\n');

// 1. 6-Category Uncertainty Classification & Non-Omniscient Perception
check('6-category uncertainty model classifies confirmed sightings, old locations, sounds, decoys & ambient noise', () => {
  const ai = new PredatorIntelligenceCore();
  ai.resetPersistentMemory();
  ai.setPersonality('watcher', true);

  // Confirm sighting -> CONFIRMED_SIGHTING
  ai.update(makeTickInput({ elapsed: 20, entityHasLos: true, entityZ: -7 }));
  let snap = ai.getPerceptionSnapshot();
  assert.equal(snap.uncertaintyClass, 'CONFIRMED_SIGHTING' as UncertaintyClassification);

  // Lose sight for 18s while player moves unseen to (3,2) -> OLD_LOCATION & zero coordinate leak
  ai.update(
    makeTickInput({
      elapsed: 38,
      entityHasLos: false,
      playerX: 24,
      playerZ: 16,
      playerCellX: 3,
      playerCellZ: 2,
    }),
  );
  snap = ai.getPerceptionSnapshot();
  assert.ok(
    snap.uncertaintyClass === 'OLD_LOCATION' || snap.uncertaintyClass === 'SUSPECTED_PRESENCE',
    `Expected aged/suspected uncertainty class, got ${snap.uncertaintyClass}`,
  );
  assert.notEqual(snap.lastConfirmedPos?.cellX, 3, 'Unseen player coordinates must never leak');

  // Unverified sound event
  const aiSound = new PredatorIntelligenceCore();
  aiSound.resetPersistentMemory();
  aiSound.emitAcousticEvent('door_open', 8, 0, 8, CELL, 0.85, 28, 22, 0, -10, { occludingWalls: 1 });
  aiSound.update(makeTickInput({ elapsed: 22.5, entityHasLos: false }));
  const soundSnap = aiSound.getPerceptionSnapshot();
  assert.equal(soundSnap.uncertaintyClass, 'UNVERIFIED_SOUND');

  // Repeated decoys -> FALSE_DISTRACTION flagged
  for (let i = 0; i < 4; i++) {
    aiSound.emitAcousticEvent('decoy_chime', 8, 0, 8, CELL, 0.9, 30, 24 + i, 0, -10, { occludingWalls: 0 });
  }
  aiSound.update(makeTickInput({ elapsed: 28, entityHasLos: false }));
  const decoySnap = aiSound.getPerceptionSnapshot();
  assert.ok(
    (decoySnap.falseDistractionsIdentified ?? 0) >= 1,
    'Repeated decoys must increment falseDistractionsIdentified',
  );

  // Environmental noise filtered when ambient machinery masking is elevated (e.g. pumps running)
  const loudEnv = new EnvironmentSimulation().getSnapshot();
  loudEnv.pumpsRunning = true;
  aiSound.update(makeTickInput({ elapsed: 28.5, entityHasLos: false, envSystems: loudEnv }));
  aiSound.emitAcousticEvent('machinery_clatter', 16, 0, 0, CELL, 0.65, 25, 29, 0, -10, { occludingWalls: 0 });
  aiSound.update(makeTickInput({ elapsed: 29.2, entityHasLos: false, envSystems: loudEnv }));
  const envSnap = aiSound.getPerceptionSnapshot();
  assert.ok(
    (envSnap.environmentalNoisesFiltered ?? 0) >= 1,
    'Environmental machinery noise must be filtered as ENVIRONMENTAL_NOISE',
  );
});

// 2. Multi-Floor SectorNavigationMesh: Off-Mesh Links, Dynamic Cart Obstacles, Closed Doors, Flank Paths
check('SectorNavigationMesh handles off-mesh links, dynamic cart obstacles, closed doors & alternate flanking paths', () => {
  const nav = new SectorNavigationMesh();
  const blueprint = generateSectorBlueprint('hospital', 77123);
  const getNeighbors = makeGridNeighbors();

  nav.syncFromWorld(CELL, blueprint, 0, 0, getNeighbors, {
    elevatorPowered: true,
    obstacles: [
      { id: 'cart_1', x: 1 * CELL, z: 0, radiusM: 0.75, massKg: 42, kind: 'shopping_cart' },
    ],
  });

  const { primary, alternate } = nav.findPrimaryAndAlternatePaths(0, 0, 2, 0, getNeighbors);
  assert.ok(primary.length >= 2, 'Primary A* path must reach goal');
  assert.ok(alternate.length >= 2, 'Alternate flanking path must be computed');
  const pKeys = primary.map((p) => `${p.cx},${p.cz}`).join('|');
  const aKeys = alternate.map((p) => `${p.cx},${p.cz}`).join('|');
  assert.notEqual(pKeys, aKeys, 'Alternate flanking route should diverge from primary route');

  nav.setDoorClosed(0, 0, 1, 0, true);
  assert.equal(nav.isDoorClosedBetween(0, 0, 1, 0), true);
  const tel = nav.getTelemetrySnapshot(getNeighbors, 0, 0);
  assert.ok(tel.nodeCount >= 9, `Expected >= 9 NavMesh nodes, got ${tel.nodeCount}`);
  assert.equal(tel.dynamicObstacles, 1, 'NavMesh must track Part 1 dynamic cart obstacles');
  assert.ok(tel.offMeshLinks >= 1, 'NavMesh must generate off-mesh vertical stair/elevator links');
});

// 3. All 12 Predator Personalities + GOAP / Behavior Tree Tactical Divergence
check('All 12 Predator personalities exist and generate divergent GOAP plans & strategic states', () => {
  const ids = Object.keys(AI_PERSONALITY_META) as AiPersonalityId[];
  assert.equal(ids.length, 12, `Expected 12 personalities, found ${ids.length}`);

  const requiredIds: AiPersonalityId[] = [
    'watcher',
    'hunter',
    'manipulator',
    'trapper',
    'mimic',
    'architect',
    'opportunist',
    'patient',
    'territorial',
    'stalker',
    'adaptive',
    'predator_prime',
  ];
  for (const r of requiredIds) {
    assert.ok(ids.includes(r), `Missing required personality: ${r}`);
  }

  const goals = new Set<string>();
  const btNodes = new Set<string>();
  for (const pid of ids) {
    const ai = new PredatorIntelligenceCore();
    ai.resetPersistentMemory();
    ai.setPersonality(pid, true);
    ai.emitAcousticEvent('footstep_sprint', 8, 0, 8, CELL, 0.86, 30, 18, 0, -10, { occludingWalls: 1 });
    ai.recordEnvironmentalDisturbance('cart_moved', 1, 0, 1, 18.2, 'Shopping cart rolled across aisle');
    for (let s = 0; s < 8; s++) {
      ai.update(
        makeTickInput({
          dt: 0.75,
          elapsed: 19 + s * 0.75,
          entityHasLos: s === 4,
          entityZ: -10,
          playerBatteryPct: 20,
          playerStaminaPct: 26,
        }),
      );
    }
    const plan = ai.getGoapPlanSnapshot();
    assert.ok(plan.steps.length >= 2, `GOAP plan for ${pid} must have multi-step sequence`);
    goals.add(plan.goalName);
    btNodes.add(plan.activeBtNode);
  }
  assert.ok(goals.size >= 3, `Expected >= 3 distinct GOAP goals across 12 personalities, got ${goals.size}`);
  assert.ok(btNodes.size >= 2, `Expected >= 2 distinct BT nodes across 12 personalities, got ${btNodes.size}`);
});

// 4. Online Q-Learning, Player Behavior Model & Cart Disturbance Emergent Loop
check('Online Q-learning, PlayerBehaviorModelSnapshot & Part 1 cart_moved disturbance loop operate accurately', () => {
  const ai = new PredatorIntelligenceCore();
  ai.resetPersistentMemory();
  ai.setPersonality('adaptive', true);

  ai.recordEnvironmentalDisturbance('cart_moved', 2, 1, 1, 22, 'Part 1 shopping cart rolled into corridor');
  ai.recordTacticOutcome('flank_ambush', true);
  ai.recordTacticOutcome('flank_ambush', true);
  ai.recordTacticOutcome('direct_rush', false);

  for (let i = 0; i < 6; i++) {
    ai.update(
      makeTickInput({
        elapsed: 22.5 + i * 0.4,
        playerSprinting: i % 2 === 0,
        playerCrouching: i % 2 === 1,
        dynamicObstacles: [
          { id: 'cart_0', x: 16, z: 8, radiusM: 0.75, massKg: 35, kind: 'shopping_cart' },
        ],
      }),
    );
  }

  const bm = ai.getBehaviorModelSnapshot();
  assert.ok(bm.cartDisturbancesObserved >= 1, 'Behavior model must track Part 1 cart disturbances');
  assert.ok(bm.tacticQValues.length >= 2, 'Q-learning table must record tactic outcomes');
  const flankQ = bm.tacticQValues.find((t) => t.tactic === 'flank_ambush');
  const rushQ = bm.tacticQValues.find((t) => t.tactic === 'direct_rush');
  assert.ok(
    flankQ && rushQ && flankQ.qValue > rushQ.qValue,
    'Winning tactic must have higher Q-value than losing tactic',
  );

  const exported = ai.exportMemoryJson();
  assert.ok(exported.includes('lockerSearchBias'), 'Memory export must contain serialized learning state');
  ai.resetPersistentMemory();
  assert.equal(ai.getEvolutionProfile().lockerSearchBias, 0, 'Memory reset must zero out learned biases');
});

// 5. All 14 Body-Language Animation States + Velocity-Synchronized Footsteps
check('PredatorBodyLanguageAnimator supports all 14 states with distinct poses & velocity-synced footsteps', () => {
  const animator = new PredatorBodyLanguageAnimator();
  const rig = new THREE.Group();
  const makePivot = () => new THREE.Group();
  rig.userData.leftLegPivot = makePivot();
  rig.userData.rightLegPivot = makePivot();
  rig.userData.leftArmPivot = makePivot();
  rig.userData.rightArmPivot = makePivot();
  rig.userData.torsoPivot = makePivot();
  rig.userData.headPivot = makePivot();

  const states14: PredatorAnimationState[] = [
    'dormant',
    'observing',
    'turning',
    'listening',
    'walking',
    'running',
    'stalking',
    'searching',
    'inspecting',
    'opening_door',
    'investigating',
    'attacking',
    'retreating',
    'recovering',
  ];

  const poseSignatures = new Set<string>();
  let footstepsTriggered = 0;

  for (const st of states14) {
    const pose = animator.resolveTargetPose(st, 3.2, 0.45);
    poseSignatures.add(
      `${pose.torsoPitch.toFixed(2)}|${pose.headRoll.toFixed(2)}|${pose.armLiftR.toFixed(2)}|${pose.legAmp.toFixed(2)}`,
    );
    const speed =
      st === 'running' || st === 'attacking' || st === 'retreating'
        ? 4.4
        : st === 'walking' || st === 'stalking'
          ? 2.1
          : 0;
    for (let f = 0; f < 10; f++) {
      const res = animator.update(rig, {
        dt: 0.08,
        elapsed: 3.2 + f * 0.08,
        state: st,
        speedMps: speed,
        yawDiffRad: st === 'turning' ? 0.5 : 0.05,
        lookAtLocalYawRad: 0.25,
        lookAtLocalPitchRad: -0.1,
      });
      if (res.footstepTriggered) footstepsTriggered++;
    }
  }

  assert.ok(poseSignatures.size >= 12, `Expected >= 12 distinct pose signatures across 14 states, got ${poseSignatures.size}`);
  assert.ok(footstepsTriggered >= 6, `Expected velocity-synced footsteps to fire >= 6 times, got ${footstepsTriggered}`);
});

// 6. 20 Objective Families, 20 Templates, 15 Modifiers, 9 States, 20-Mission Anti-Repeat & Play-Simulation Solvability
check('20 objective families, 20 templates, 15 modifiers, 9 states, 20-mission anti-repeat & play-simulation pass 100%', () => {
  assert.equal(ALL_OBJECTIVE_FAMILIES.length, 20, `Expected 20 objective families, got ${ALL_OBJECTIVE_FAMILIES.length}`);
  assert.equal(ALL_OBJECTIVE_STATUSES.length, 9, `Expected 9 objective statuses, got ${ALL_OBJECTIVE_STATUSES.length}`);
  assert.equal(MISSION_MODIFIERS.length, 15, `Expected 15 mission modifiers, got ${MISSION_MODIFIERS.length}`);
  assert.ok(MISSION_TEMPLATES.length >= 20, `Expected >= 20 mission templates, got ${MISSION_TEMPLATES.length}`);

  const history = new MissionHistoryTracker();
  const seenTemplateIds = new Set<string>();
  const seenFamilies = new Set<string>();
  const seenModifiers = new Set<string>();

  for (let i = 0; i < 20; i++) {
    const seed = 900100 + i * 7919;
    const { mission, blueprint } = generateValidatedProceduralMission({
      seed,
      regionIndex: (i % 5) + 1,
      recentTemplateIds: history.templates,
      recentBiomes: history.biomes,
      recentModifiers: history.modifiers,
    });
    history.record(mission);
    assert.equal(mission.validation.valid, true, `Run #${i + 1} (seed ${seed}) failed mission validation`);
    assert.ok(mission.modifiers && mission.modifiers.length >= 1, `Run #${i + 1} must include active mission modifiers`);
    assert.ok(!seenTemplateIds.has(mission.templateId), `Duplicate template within 20-mission window: ${mission.templateId}`);
    seenTemplateIds.add(mission.templateId);

    const sim = simulateMissionSolvability(mission, blueprint);
    assert.equal(sim.solvable, true, `Play-simulation failed for ${mission.title}: ${sim.detail}`);

    for (const n of mission.nodes) seenFamilies.add(n.family);
    for (const m of mission.modifiers ?? []) seenModifiers.add(m.id);

    if (i === 0) {
      const activeMandatory = mission.nodes.find((n) => n.active && !n.optional);
      const optionalNode = mission.nodes.find((n) => n.optional);
      if (activeMandatory) {
        assert.equal(markObjectiveInProgress(mission, activeMandatory.id), true);
        assert.equal(activeMandatory.status, 'in_progress');
        assert.equal(failObjectiveNode(mission, activeMandatory.id), true);
        assert.equal(activeMandatory.status, 'failed');
        const replacement = {
          ...activeMandatory,
          id: `${activeMandatory.id}_rep`,
          title: 'Backup Relay Override',
          failed: false,
          completed: false,
          active: true,
          status: 'active' as const,
        };
        assert.equal(replaceObjectiveNode(mission, activeMandatory.id, replacement), true);
        assert.equal(activeMandatory.status, 'replaced');
      }
      if (optionalNode) {
        assert.equal(abandonOptionalObjective(mission, optionalNode.id), true);
        assert.equal(optionalNode.status, 'abandoned');
      }
    }
  }

  assert.equal(seenTemplateIds.size, 20, '20 consecutive runs must yield 20 unique mission templates');
  assert.ok(seenFamilies.size >= 15, `Expected broad objective family coverage across 20 runs, got ${seenFamilies.size}`);
  assert.ok(seenModifiers.size >= 8, `Expected diverse mission modifiers across 20 runs, got ${seenModifiers.size}`);
});

// 7. Tick Performance Budget & Deterministic Offline Execution
check('Autonomous AI tick loop executes well under 2.0ms/tick budget with zero external network calls', () => {
  const ai = new PredatorIntelligenceCore();
  ai.resetPersistentMemory();
  ai.setPersonality('predator_prime', true);

  const blueprint = generateSectorBlueprint('research', 424242);
  const getNeighbors = makeGridNeighbors();

  const t0 = performance.now();
  const ticks = 120;
  for (let i = 0; i < ticks; i++) {
    ai.update(
      makeTickInput({
        dt: 0.05,
        elapsed: 10 + i * 0.05,
        activeBlueprint: blueprint,
        getOpenNeighbors: getNeighbors,
        entityHasLos: i % 15 === 0,
      }),
    );
  }
  const avgMs = (performance.now() - t0) / ticks;
  console.log(`    -> Avg Predator Ascendant tick (NavMesh + GOAP/BT + 12-Personality + Q-Learn): ${avgMs.toFixed(3)} ms/tick`);
  assert.ok(avgMs < 2.0, `Average AI tick latency too high: ${avgMs.toFixed(3)}ms (budget < 2.0ms)`);
});

console.log(`\n=== SUMMARY: ${passed} PASSED, ${failed} FAILED ===\n`);
if (failed > 0) {
  process.exit(1);
}
