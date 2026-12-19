import assert from 'node:assert/strict';
import {
  ALL_OBJECTIVE_FAMILIES,
  createInitialExpeditionProgress,
  generateExpeditionBranchOptions,
  generateValidatedProceduralMission,
  PART1_ENVIRONMENT_LIBRARY,
  refreshMissionActiveStates,
  validateMissionGraph,
} from './missionGenerator';
import {
  ARCHITECTURAL_STYLES,
  computeReachableRooms,
  generateSectorBlueprint,
} from './sectorBlueprint';
import { EnvironmentSimulation } from './environmentSimulation';
import { BiomeType } from './types';

function runPart1ValidationSuite(): void {
  console.log('=== THRESHOLD APOCALYPSE PART 1 — AUTOMATED VALIDATION SUITE ===');

  // 1. Verify objective family count >= 15, environment library >= 20, architectural styles >= 10
  assert.ok(
    ALL_OBJECTIVE_FAMILIES.length >= 15,
    `Expected >= 15 objective families, found ${ALL_OBJECTIVE_FAMILIES.length}`,
  );
  assert.ok(
    PART1_ENVIRONMENT_LIBRARY.length >= 20,
    `Expected >= 20 environments in library, found ${PART1_ENVIRONMENT_LIBRARY.length}`,
  );
  assert.ok(
    Object.keys(ARCHITECTURAL_STYLES).length >= 10,
    `Expected >= 10 architectural styles, found ${Object.keys(ARCHITECTURAL_STYLES).length}`,
  );
  console.log(
    `[PASS] Libraries verified: ${ALL_OBJECTIVE_FAMILIES.length} objective families, ${PART1_ENVIRONMENT_LIBRARY.length} environments, ${Object.keys(ARCHITECTURAL_STYLES).length} architectural styles.`,
  );

  // 2. Validate architectural blueprints for ALL 20 environments
  for (let i = 0; i < PART1_ENVIRONMENT_LIBRARY.length; i++) {
    const biome = PART1_ENVIRONMENT_LIBRARY[i];
    const bp = generateSectorBlueprint(biome, 10000 + i * 7919);
    const reachable = computeReachableRooms(bp);
    assert.equal(
      reachable.size,
      bp.rooms.size,
      `Blueprint for ${biome} has unreachable rooms (${reachable.size}/${bp.rooms.size})`,
    );
    assert.ok(
      bp.loopCount >= 1,
      `Blueprint for ${biome} must have >= 1 flanking stealth loop (found ${bp.loopCount})`,
    );
    assert.ok(
      bp.rooms.size >= 10,
      `Blueprint for ${biome} should have >= 10 rooms (found ${bp.rooms.size})`,
    );
  }
  console.log(
    `[PASS] All ${PART1_ENVIRONMENT_LIBRARY.length} environment blueprints passed 100% BFS reachability and circulation loop checks.`,
  );

  // 3. Validate 40 consecutive procedurally generated missions (no softlocks, no cycles, real variety)
  const recentBiomes: BiomeType[] = [];
  const recentTemplates: string[] = [];
  const seenBiomes = new Set<BiomeType>();
  const seenTemplates = new Set<string>();
  const seenFamilies = new Set<string>();

  for (let run = 0; run < 40; run++) {
    const seed = 42001 + run * 13397;
    const { mission, blueprint } = generateValidatedProceduralMission({
      seed,
      sectorNumber: run + 1,
      recentBiomes,
      recentTemplateIds: recentTemplates,
    });
    const report = validateMissionGraph(mission, blueprint);
    const failedChecks = report.checks.filter((c) => !c.passed).map((c) => `${c.name}: ${c.detail}`);
    assert.ok(
      report.valid,
      `Mission seed ${seed} (${mission.templateId}/${mission.biome}) failed validation: ${failedChecks.join('; ')}`,
    );
    assert.equal(
      report.reachableCellCount,
      report.totalCellCount,
      `Mission seed ${seed} has unreachable rooms (${report.reachableCellCount}/${report.totalCellCount})`,
    );
    assert.ok(report.hasExtractionPath, `Mission seed ${seed} is missing a valid extraction path`);

    if (recentBiomes.length > 0) {
      assert.notEqual(
        mission.biome,
        recentBiomes[recentBiomes.length - 1],
        `Consecutive mission ${run} repeated biome ${mission.biome}`,
      );
    }
    if (recentTemplates.length > 0) {
      assert.notEqual(
        mission.templateId,
        recentTemplates[recentTemplates.length - 1],
        `Consecutive mission ${run} repeated template ${mission.templateId}`,
      );
    }

    seenBiomes.add(mission.biome);
    seenTemplates.add(mission.templateId);
    for (const node of mission.nodes) {
      seenFamilies.add(node.family);
    }
    recentBiomes.push(mission.biome);
    recentTemplates.push(mission.templateId);
  }
  assert.ok(
    seenTemplates.size >= 6,
    `Expected all 6 mission templates exercised, got ${seenTemplates.size}`,
  );
  assert.ok(
    seenBiomes.size >= 12,
    `Expected broad biome rotation across 40 runs, got ${seenBiomes.size}`,
  );
  console.log(
    `[PASS] 40 consecutive procedural missions passed 100% DAG/BFS/anti-softlock checks (${seenBiomes.size} distinct worlds, ${seenTemplates.size} templates, ${seenFamilies.size} active objective families).`,
  );

  // 4. Validate Coupled Environment Simulation + Mission Node Progression
  const { mission: floodedMission } = generateValidatedProceduralMission({
    seed: 55113,
    biome: 'water_treatment',
    templateId: 'flooded_sector',
  });
  floodedMission.initialSystems.powerOnline = false;
  floodedMission.initialSystems.waterFlooded = true;
  floodedMission.initialSystems.ventilationOnline = false;
  floodedMission.initialSystems.securityActive = true;

  const env = new EnvironmentSimulation();
  env.configureForMission(floodedMission);
  assert.equal(env.powerOnline, false);
  assert.ok(env.waterLevelM > 0.7);
  assert.ok(env.airQualityPct < 70);

  const pRes = env.togglePower(undefined, true);
  assert.equal(env.powerOnline, true);
  assert.ok(pRes.noiseRadiusM > 0);

  const wRes = env.activateDrainagePumps();
  assert.equal(env.pumpsRunning, true);
  assert.ok(wRes.noiseRadiusM >= 30);
  for (let s = 0; s < 15; s++) env.update(1.0, false, false, false, 0);
  assert.ok(env.waterLevelM < 0.2, `Expected water to drain below 0.2m, got ${env.waterLevelM}`);

  env.restoreVentilation();
  for (let s = 0; s < 12; s++) env.update(1.0, false, false, false, 0);
  assert.ok(
    env.airQualityPct >= 95,
    `Expected ventilation to restore air quality >= 95%, got ${env.airQualityPct}`,
  );

  env.toggleSecurityNetwork(undefined, true);
  assert.equal(env.securityActive, false);
  env.addBarricade('door_a');
  assert.equal(env.getSnapshot().barricadesActive, 1);

  // Verify refreshMissionActiveStates unlocks dependent extraction cleanly
  const { mission } = generateValidatedProceduralMission({ seed: 99991, biome: 'hospital' });
  for (const node of mission.nodes) {
    if (node.interactionKind !== 'extraction_gate') node.completed = true;
  }
  refreshMissionActiveStates(mission);
  const extraction = mission.nodes.find((n) => n.interactionKind === 'extraction_gate');
  assert.ok(extraction, 'Mission must include an extraction node');
  assert.equal(
    extraction.active,
    true,
    'Extraction node must unlock once prerequisites are satisfied',
  );

  // 5. Verify 3-way branching Endless Expedition options
  const progress = createInitialExpeditionProgress();
  progress.sectorNumber = 2;
  progress.recentBiomes = ['hospital'];
  const branches = generateExpeditionBranchOptions(progress, 77777);
  assert.equal(branches.length, 3);
  assert.equal(
    new Set(branches.map((b) => b.biome)).size,
    3,
    'All 3 branch options must offer distinct biomes',
  );
  assert.ok(
    branches.every((b) => b.biome !== 'hospital'),
    'Branch options must not immediately repeat current biome',
  );

  console.log(
    '[PASS] Environment Simulation coupling, DAG unlocking, and 3-way Expedition branching verified.',
  );
  console.log('=== ALL PART 1 AUTOMATED CHECKS PASSED 100% ===');
}

runPart1ValidationSuite();
