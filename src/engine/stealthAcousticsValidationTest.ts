import assert from 'node:assert/strict';
import {
  BIOME_FOOTSTEP_SURFACE,
  getFootstepAcousticProfile,
  getStealthNoiseTargetPct,
} from './stealthAcoustics';
import type { BiomeType } from './types';
import { PredatorIntelligenceCore } from './predatorIntelligence';

const biomes = Object.keys(BIOME_FOOTSTEP_SURFACE) as BiomeType[];
assert.equal(biomes.length, 26, 'Every supported biome must resolve a footstep surface');

for (const biome of biomes) {
  const crouch = getFootstepAcousticProfile(biome, false, 'crouch', 1.2);
  const walk = getFootstepAcousticProfile(biome, false, 'walk', 3.0);
  const sprint = getFootstepAcousticProfile(biome, false, 'sprint', 5.5);

  assert.ok(crouch.loudness < walk.loudness, `${biome}: crouch must be quieter than walking`);
  assert.ok(walk.loudness < sprint.loudness, `${biome}: walking must be quieter than sprinting`);
  assert.ok(crouch.radiusM < walk.radiusM, `${biome}: crouch sound radius must be smaller than walking`);
  assert.ok(walk.radiusM < sprint.radiusM, `${biome}: walking sound radius must be smaller than sprinting`);
  assert.ok(crouch.noisePct < walk.noisePct, `${biome}: crouch noise meter must be below walking`);
  assert.ok(walk.noisePct < sprint.noisePct, `${biome}: walking noise meter must be below sprinting`);
  assert.ok(sprint.loudness <= 0.98 && sprint.loudness >= 0, `${biome}: loudness must stay normalized`);
}

const carpetWalk = getFootstepAcousticProfile('backrooms', false, 'walk', 3.0);
const metalWalk = getFootstepAcousticProfile('industrial', false, 'walk', 3.0);
const waterWalk = getFootstepAcousticProfile('poolrooms', true, 'walk', 3.0);

assert.equal(carpetWalk.surface, 'carpet');
assert.equal(metalWalk.surface, 'metal');
assert.equal(waterWalk.surface, 'water');
assert.equal(getFootstepAcousticProfile('cavern', false, 'walk', 3).surface, 'stone');
assert.equal(getFootstepAcousticProfile('water_treatment', false, 'walk', 3).surface, 'metal');
assert.equal(getFootstepAcousticProfile('poolrooms', false, 'walk', 3).surface, 'tile');
assert.equal(getFootstepAcousticProfile('poolrooms', true, 'walk', 3).surface, 'water');
assert.ok(carpetWalk.loudness < metalWalk.loudness, 'Carpet must absorb more footstep sound than exposed metal');
assert.ok(carpetWalk.radiusM < metalWalk.radiusM, 'Metal must carry footstep sound farther than carpet');
assert.equal(waterWalk.eventKind, 'water_splash', 'Submerged movement must emit water splash events');
assert.ok(waterWalk.loudness > carpetWalk.loudness, 'Water movement must be noisier than carpet movement');

const predator = new PredatorIntelligenceCore();
predator.emitAcousticEvent(
  'footstep_walk',
  0,
  0,
  0,
  8,
  metalWalk.loudness,
  metalWalk.radiusM,
  10,
  8,
  0,
  { surface: metalWalk.surface },
);
assert.equal(predator.soundEvents[0]?.surface, 'metal', 'Predator must retain the footstep surface metadata');

const slowWalk = getFootstepAcousticProfile('industrial', false, 'walk', 0.7);
const fastWalk = getFootstepAcousticProfile('industrial', false, 'walk', 3.45);
assert.ok(slowWalk.loudness < fastWalk.loudness, 'Footstep loudness must scale with pace');
assert.equal(getStealthNoiseTargetPct('backrooms', false, 'hidden', 0), 2);
assert.equal(getStealthNoiseTargetPct('backrooms', false, 'idle', 0), 5);
assert.ok(
  getStealthNoiseTargetPct('industrial', false, 'walk', 3.45) >
    getStealthNoiseTargetPct('backrooms', false, 'walk', 3.45),
  'Stealth meter must use the same material response as Predator hearing',
);

console.log(`[PASS] Biome-aware stealth acoustics: ${biomes.length} biomes, three movement states, surface overrides, pace scaling and shared noise meter.`);
