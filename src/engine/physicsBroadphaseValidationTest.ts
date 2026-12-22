import assert from 'node:assert/strict';
import { UnifiedPhysicsWorld, getFloorSurfaceForBiome } from './physicsWorld';
import type { WallCollider } from './types';

const physics = new UnifiedPhysicsWorld();
const body = physics.addDynamicBody({
  id: 'broadphase-test-body',
  label: 'Broadphase Test Crate',
  category: 'dynamic_prop',
  preset: 'loose_box',
  x: 0.45,
  y: 0.15,
  z: 0,
});
body.sleeping = false;
body.sleepTimerSec = 0;
body.velocity.x = 1.0;

const colliders: WallCollider[] = [
  { minX: 0.6, maxX: 1.0, minZ: -0.5, maxZ: 0.5 },
];
for (let i = 0; i < 500; i++) {
  const x = 100 + i * 8;
  colliders.push({
    minX: x,
    maxX: x + 1,
    minZ: 100,
    maxZ: 101,
  });
}

physics.step(1 / 60, colliders, () => 0, getFloorSurfaceForBiome('backrooms'));
const stats = physics.getStats();

assert.ok(body.position.x < 0.45, 'Nearby static wall must still push the moving body out');
assert.ok(
  stats.staticColliderChecksLastFrame < 8,
  `Expected local broadphase to test fewer than 8 colliders, got ${stats.staticColliderChecksLastFrame}`,
);
assert.ok(
  stats.staticColliderChecksLastFrame < colliders.length / 20,
  'Broadphase should avoid scanning the full streamed-world collider list',
);

const newColliders: WallCollider[] = [
  { minX: 0.6, maxX: 1.0, minZ: -0.5, maxZ: 0.5 },
];
physics.step(1 / 60, newColliders, () => 0, getFloorSurfaceForBiome('backrooms'));
assert.ok(
  physics.getStats().staticColliderChecksLastFrame <= 1,
  'Replacing the collider list must rebuild the static spatial index',
);

console.log(`[PASS] Physics broadphase: nearby wall collision preserved; tested ${stats.staticColliderChecksLastFrame} local candidates out of ${colliders.length} static colliders.`);
