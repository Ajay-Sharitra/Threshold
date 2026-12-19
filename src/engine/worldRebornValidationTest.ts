import * as THREE from 'three';
import {
  buildCeilingFanAssembly,
  buildSwingingSignAssembly,
  buildWaterDripAssembly,
  EnvironmentalAnimator,
} from './environmentalAnimator';
import { getFloorSurfaceForBiome, UnifiedPhysicsWorld } from './physicsWorld';
import { SeededRandom } from './prng';
import { buildSemanticFurnitureGroup, SemanticRoomPlanner } from './semanticPlacement';
import {
  buildArticulatedShoppingCart,
  PlayerPushArmsRig,
  ShoppingCartController,
} from './shoppingCartSystem';
import { BiomeType, WallCollider } from './types';

function assert(cond: boolean, message: string): void {
  if (!cond) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

const TEST_BIOMES: BiomeType[] = [
  'supermarket',
  'hospital',
  'metro',
  'airport',
  'industrial',
  'hotel',
  'bunker',
  'office',
  'cavern',
  'apartments',
  'fracture',
  'research',
  'parking',
  'water_treatment',
  'warehouse',
  'theme_park',
  'backrooms',
  'school',
  'mall',
  'house',
];

function test120RoomSemanticPlacement(): void {
  let totalRooms = 0;
  let totalScore = 0;
  let totalPropsPlaced = 0;
  let wallClipViolations = 0;
  let overlapViolations = 0;
  let centerViolations = 0;
  let floatingFloorViolations = 0;

  for (let i = 0; i < 120; i++) {
    const biome = TEST_BIOMES[i % TEST_BIOMES.length];
    const rng = new SeededRandom(9001 + i * 7919);
    const openN = i % 2 === 0;
    const openS = i % 3 !== 0;
    const openE = i % 4 === 0 || (!openN && !openS);
    const openW = i % 5 === 0;
    const wallThick = 0.28;
    const cellSize = 8;

    const planner = new SemanticRoomPlanner({
      cellKey: `test_${i}`,
      cx: i % 12,
      cz: Math.floor(i / 12),
      worldX: (i % 12) * cellSize,
      worldZ: Math.floor(i / 12) * cellSize,
      biome,
      roomType: `test_room_${i % 4}`,
      width: cellSize,
      depth: cellSize,
      floorElevation: 0,
      ceilingHeight: 4.0,
      wallThickness: wallThick,
      openN,
      openS,
      openE,
      openW,
      hasStairs: false,
      centerSetpieceAllowed: false,
    });

    // Place a furniture group, a cart or crate, a wall sconce, a keypad, and a loose prop
    planner.tryPlaceProp(
      {
        id: 'furn',
        label: 'Furniture Group',
        category: 'decorative_grouping',
        preferredZones: ['furniture_zone', 'wall_zone', 'maintenance_zone'],
        width: 1.7,
        height: 1.3,
        depth: 0.95,
        clearancePad: 0.2,
        blocksNavigation: true,
      },
      rng,
    );
    planner.tryPlaceProp(
      {
        id: 'cart',
        label: 'Shopping Cart',
        category: 'interactive_equipment',
        preferredZones: ['cart_collection', 'corner_zone', 'wall_zone'],
        width: 0.72,
        height: 1.02,
        depth: 1.12,
        clearancePad: 0.28,
        blocksNavigation: false,
      },
      rng,
    );
    planner.tryPlaceProp(
      {
        id: 'sconce',
        label: 'Wall Light Sconce',
        category: 'wall_mounted',
        preferredZones: ['wall_zone'],
        width: 0.28,
        height: 0.52,
        depth: 0.18,
        floorOffset: 1.62,
        clearancePad: 0.08,
        blocksNavigation: false,
      },
      rng,
    );
    planner.tryPlaceProp(
      {
        id: 'loose',
        label: 'Supply Carton',
        category: 'floor_mounted',
        preferredZones: ['corner_zone', 'storage_zone', 'wall_zone'],
        width: 0.38,
        height: 0.3,
        depth: 0.38,
        clearancePad: 0.16,
        blocksNavigation: false,
      },
      rng,
    );

    const quality = planner.evaluateQuality();
    totalRooms++;
    totalScore += quality.overall;
    totalPropsPlaced += planner.placed.length;

    const innerLimit = cellSize * 0.5 - wallThick + 0.03;
    for (let a = 0; a < planner.placed.length; a++) {
      const p = planner.placed[a];
      if (
        p.bounds.minX < -innerLimit ||
        p.bounds.maxX > innerLimit ||
        p.bounds.minZ < -innerLimit ||
        p.bounds.maxZ > innerLimit
      ) {
        wallClipViolations++;
      }
      if (p.category !== 'wall_mounted' && p.category !== 'ceiling_mounted') {
        if (Math.abs(p.localY) > 0.001) floatingFloorViolations++;
        if (Math.abs(p.localX) < 0.7 && Math.abs(p.localZ) < 0.7) centerViolations++;
      }
      for (let b = a + 1; b < planner.placed.length; b++) {
        const q = planner.placed[b];
        if (p.category === 'wall_mounted' || q.category === 'wall_mounted') continue;
        const overlap =
          p.bounds.minX < q.bounds.maxX - 0.02 &&
          p.bounds.maxX > q.bounds.minX + 0.02 &&
          p.bounds.minZ < q.bounds.maxZ - 0.02 &&
          p.bounds.maxZ > q.bounds.minZ + 0.02;
        if (overlap) overlapViolations++;
      }
    }

    // Verify debug overlay builds cleanly on sampled rooms
    if (i % 15 === 0) {
      const dbg = planner.buildDebugOverlayGroup();
      assert(dbg.children.length > 0, `Debug overlay empty on room ${i}`);
    }
  }

  // Verify all 6 grouped furniture builders produce valid multi-part grounded geometry
  const dummyMat = new THREE.MeshStandardMaterial();
  const groupKinds = [
    'office_workstation',
    'hospital_bedside',
    'hotel_reception',
    'maintenance_bench',
    'dining_set',
    'supermarket_checkout',
  ] as const;
  for (const kind of groupKinds) {
    const built = buildSemanticFurnitureGroup(kind, {
      wood: dummyMat,
      metal: dummyMat,
      accent: dummyMat,
      fabric: dummyMat,
      dark: dummyMat,
      glass: dummyMat,
    });
    assert(built.group.children.length >= 5, `Furniture group ${kind} should be multi-part composite`);
  }
  dummyMat.dispose();

  const meanQuality = totalScore / totalRooms;
  assert(wallClipViolations === 0, `Wall clipping violations detected: ${wallClipViolations}`);
  assert(overlapViolations === 0, `Prop overlap violations detected: ${overlapViolations}`);
  assert(centerViolations === 0, `Center exclusion violations detected: ${centerViolations}`);
  assert(floatingFloorViolations === 0, `Floating floor prop violations: ${floatingFloorViolations}`);
  assert(meanQuality >= 85, `Expected mean spatial quality >= 85, got ${meanQuality.toFixed(1)}`);

  console.log(
    `[PASS] Suite A (120-Room Semantic Placement Audit): ${totalPropsPlaced} props validated across 20 biomes | Mean Quality ${meanQuality.toFixed(1)}/100 | 0 clipping, 0 overlaps, 0 center-room clutter`,
  );
}

function simulateCartAtFps(fps: number): { finalZ: number; wheelRad: number; casterYaw: number } {
  const physics = new UnifiedPhysicsWorld();
  const rig = buildArticulatedShoppingCart();
  const body = physics.addDynamicBody({
    id: 'cart_fps',
    label: 'Test Cart',
    category: 'articulated_object',
    preset: 'metal_cart',
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    mesh: rig.root,
  });
  const cart = new ShoppingCartController('cart_fps', rig, body);
  const surface = getFloorSurfaceForBiome('supermarket', false);
  const dt = 1 / fps;
  const totalSec = 2.0;
  const steps = Math.round(totalSec * fps);

  cart.attachPlayer();
  for (let i = 0; i < steps; i++) {
    const elapsed = i * dt;
    // Push forward for 1.2s with gentle right turn, then release and coast for 0.8s
    if (elapsed < 1.2) {
      cart.applyPlayerPushInput(physics, 1.0, 0.35, false, dt);
    } else if (cart.playerAttached) {
      cart.detachPlayer();
    }
    physics.step(dt, [], () => 0, surface);
    cart.update(dt, elapsed, 0.9, surface);
  }

  const out = {
    finalZ: body.position.z,
    wheelRad: cart.wheelAngleRad,
    casterYaw: cart.frontCasterYawRad,
  };
  rig.dispose();
  return out;
}

function testShoppingCartAcceptanceSuite(): void {
  const physics = new UnifiedPhysicsWorld();
  const rig = buildArticulatedShoppingCart();

  // 1. Verify all articulated hierarchy components & bottom-center ground pivot y = 0
  assert(rig.root.position.y === 0, 'Cart root must have ground pivot y = 0');
  assert(rig.basketGroup.children.length >= 16, 'Cart basket must include multi-part wire grid');
  assert(rig.frontLeftWheel.children.length >= 2, 'Front-left wheel must include tire + hub/spoke');
  assert(rig.frontRightWheel.children.length >= 2, 'Front-right wheel must include tire + hub/spoke');
  assert(rig.rearLeftWheel.children.length >= 2, 'Rear-left wheel must include tire + hub/spoke');
  assert(rig.rearRightWheel.children.length >= 2, 'Rear-right wheel must include tire + hub/spoke');

  const body = physics.addDynamicBody({
    id: 'cart_main',
    label: 'Shopping Cart',
    category: 'articulated_object',
    preset: 'metal_cart',
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    mesh: rig.root,
  });
  const cart = new ShoppingCartController('cart_main', rig, body);
  const surface = getFloorSurfaceForBiome('supermarket', false);
  const arms = new PlayerPushArmsRig();
  const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 80);
  cam.position.set(0, 1.66, -0.86);
  cam.add(arms.root);
  cam.updateMatrixWorld(true);

  const observedStates = new Set<string>();
  observedStates.add(cart.state); // idle

  // Approaching state
  cart.update(1 / 60, 0.1, 1.8, surface);
  observedStates.add(cart.state); // approaching

  // Attach & push forward + turn + fast push
  cart.attachPlayer();
  observedStates.add(cart.state); // handle_grab

  let t = 0;
  const dt = 1 / 60;
  for (let i = 0; i < 120; i++) {
    t += dt;
    const sprint = i >= 55;
    const turn = i >= 30 && i < 55 ? 0.8 : 0;
    cart.applyPlayerPushInput(physics, 1.0, turn, sprint, dt);
    physics.step(dt, [], () => 0, surface);
    cart.update(dt, t, 0.86, surface);
    arms.update(dt, cam, rig, true, Math.hypot(body.velocity.x, body.velocity.z), turn, cart.collisionPulse, t);
    observedStates.add(cart.state);
  }

  assert(cart.wheelAngleRad > 8.0, `Wheels must visibly roll forward (got ${cart.wheelAngleRad.toFixed(2)} rad)`);
  assert(arms.getBlend01() > 0.9, `First-person pushing arms must blend onto handle (got ${arms.getBlend01().toFixed(2)})`);

  // Reverse state & caster swivel flip (realistic Newtonian braking from sprint into reverse)
  for (let i = 0; i < 150; i++) {
    t += dt;
    cart.applyPlayerPushInput(physics, -1.0, 0.25, false, dt);
    physics.step(dt, [], () => 0, surface);
    cart.update(dt, t, 0.86, surface);
    observedStates.add(cart.state);
  }
  assert(Math.abs(cart.frontCasterYawRad) > 0.25, `Front casters must swivel dynamically (got ${cart.frontCasterYawRad.toFixed(2)})`);
  assert(observedStates.has('reverse'), 'Reverse cart state must be reached');

  // Cargo loading & mass increase
  const baseMass = body.massKg + body.extraCargoMassKg;
  for (let k = 0; k < 4; k++) {
    const dummy = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2));
    assert(cart.loadCargoItem({ id: `cargo_${k}`, label: `Cargo ${k}`, massKg: 3.5, mesh: dummy }), 'Cargo load failed');
  }
  const loadedMass = body.massKg + body.extraCargoMassKg;
  assert(loadedMass > baseMass + 12, `Cargo must increase cart mass (${baseMass} -> ${loadedMass})`);

  // Wall collision test (zero tunneling + collision state!)
  const wallX = body.position.x;
  const wallZ = body.position.z + 1.4;
  const wall: WallCollider = {
    minX: wallX - 4,
    maxX: wallX + 4,
    minZ: wallZ,
    maxZ: wallZ + 0.5,
  };
  body.yaw = 0;
  body.velocity.set(0, 0, 3.2);
  let hitCollisionState = false;
  for (let i = 0; i < 60; i++) {
    t += dt;
    physics.step(dt, [wall], () => 0, surface);
    cart.update(dt, t, 0.86, surface);
    if (cart.state === 'collision') hitCollisionState = true;
    assert(body.position.z < wall.minZ + 0.05, `Cart tunneled through wall! z=${body.position.z}`);
  }
  assert(hitCollisionState, 'Wall impact must trigger collision state & rebound');

  // Detach & glide naturally to rest -> sleeping
  cart.detachPlayer();
  observedStates.add(cart.state); // release
  for (let i = 0; i < 240; i++) {
    t += dt;
    physics.step(dt, [wall], () => 0, surface);
    cart.update(dt, t, 5.0, surface);
    arms.update(dt, cam, null, false, 0, 0, 0, t);
    observedStates.add(cart.state);
  }
  assert(body.sleeping, 'Released cart must decelerate smoothly and enter sleeping state');
  assert(arms.getBlend01() < 0.05, 'First-person pushing arms must lower cleanly after release');
  assert(observedStates.has('abandoned'), 'Abandoned cart state must be reached when left behind');

  // Framerate independence test across 30, 60, and 120 FPS!
  const r30 = simulateCartAtFps(30);
  const r60 = simulateCartAtFps(60);
  const r120 = simulateCartAtFps(120);
  const diff30vs60 = Math.abs(r30.finalZ - r60.finalZ);
  const diff120vs60 = Math.abs(r120.finalZ - r60.finalZ);
  assert(
    diff30vs60 < 0.12 && diff120vs60 < 0.12,
    `60 Hz fixed-timestep stability failed: 30fps=${r30.finalZ.toFixed(3)}, 60fps=${r60.finalZ.toFixed(3)}, 120fps=${r120.finalZ.toFixed(3)}`,
  );

  arms.dispose();
  rig.dispose();

  console.log(
    `[PASS] Suite B (Shopping Cart Acceptance & 30/60/120 FPS Determinism): ${observedStates.size} states verified | 30/60/120 FPS drift < ${Math.max(diff30vs60, diff120vs60).toFixed(4)}m | Cargo mass ${baseMass}kg -> ${loadedMass}kg | Zero tunneling`,
  );
}

function testEnvironmentalAnimator(): void {
  const anim = new EnvironmentalAnimator();
  const room = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial();
  const fan = buildCeilingFanAssembly(mat, mat);
  const sign = buildSwingingSignAssembly(mat, mat);
  const drip = buildWaterDripAssembly(0, 4.0);
  room.add(fan.root, sign.root, drip.root);

  anim.register({
    cellKey: '0,0',
    kind: 'ceiling_fan',
    obj: fan.rotor,
    baseX: 0,
    baseY: 3.6,
    baseZ: 0,
    speed: 2.5,
    amplitude: 0,
    phase: 0,
    floorY: 0,
    ceilingY: 4.0,
    requiresPower: true,
  });
  anim.register({
    cellKey: '0,0',
    kind: 'swinging_sign',
    obj: sign.swingPivot,
    baseX: 0,
    baseY: 4.0,
    baseZ: 0,
    speed: 1.4,
    amplitude: 0.1,
    phase: 0.3,
    floorY: 0,
    ceilingY: 4.0,
    requiresPower: false,
  });
  anim.register({
    cellKey: '0,0',
    kind: 'water_drip',
    obj: drip.droplet,
    secondaryObj: drip.ripple,
    baseX: 0,
    baseY: 4.0,
    baseZ: 0,
    speed: 0.55,
    amplitude: 1,
    phase: 0.1,
    floorY: 0,
    ceilingY: 4.0,
    requiresPower: false,
  });

  const playerPos = new THREE.Vector3(0, 1.66, 0);
  anim.update(0.5, 0.5, playerPos, true, true);
  const rotPowered = fan.rotor.rotation.y;
  assert(rotPowered > 1.0, 'Ceiling fan must spin when powered');
  assert(Math.abs(sign.swingPivot.rotation.x) > 0.01, 'Swinging sign must oscillate');
  assert(drip.droplet.position.y < 3.85, 'Water droplet must fall toward floor');

  anim.update(0.5, 1.0, playerPos, false, false);
  const deltaBlackout = fan.rotor.rotation.y - rotPowered;
  assert(deltaBlackout < rotPowered * 0.2, 'Ceiling fan must spin down during power outage');

  anim.removeForCell('0,0');
  assert(anim.getActiveCount() === 0, 'Cell animation cleanup must remove all cell handles');
  mat.dispose();

  console.log('[PASS] Suite C (Environmental Animation Engine): Power-reactive fans, swinging signs, water drip ripples, and clean cell disposal verified');
}

test120RoomSemanticPlacement();
testShoppingCartAcceptanceSuite();
testEnvironmentalAnimator();
console.log('ALL WORLD REBORN (PART 1 OF 3) VALIDATION SUITES PASSED 100%.');
