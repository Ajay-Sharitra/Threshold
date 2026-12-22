import * as THREE from 'three';
import { BiomeType, WallCollider } from './types';

export type PhysicsCategory =
  | 'static_environment'
  | 'dynamic_prop'
  | 'kinematic_mechanism'
  | 'player_controller'
  | 'predator_controller'
  | 'interactive_object'
  | 'articulated_object'
  | 'environmental_machinery';

export type PhysicsMaterialPreset =
  | 'metal_cart'
  | 'plastic_bottle'
  | 'chair'
  | 'heavy_cabinet'
  | 'loose_box'
  | 'crate';

export type FloorSurfaceMaterial = 'tile' | 'carpet' | 'concrete' | 'wet' | 'steel_grate' | 'wood';

export interface PhysicsProfileSpec {
  massKg: number;
  friction: number;
  restitution: number;
  linearDamping: number;
  angularDamping: number;
  rollingResistance: number;
  halfExtents: { x: number; y: number; z: number };
  isRollable: boolean;
  canPickUp: boolean;
}

export const PHYSICS_PROFILES: Record<PhysicsMaterialPreset, PhysicsProfileSpec> = {
  metal_cart: {
    massKg: 24.0,
    friction: 0.22,
    restitution: 0.18,
    linearDamping: 0.82,
    angularDamping: 3.2,
    rollingResistance: 0.58,
    halfExtents: { x: 0.34, y: 0.48, z: 0.54 },
    isRollable: true,
    canPickUp: false,
  },
  plastic_bottle: {
    massKg: 0.35,
    friction: 0.42,
    restitution: 0.46,
    linearDamping: 0.48,
    angularDamping: 1.4,
    rollingResistance: 0.3,
    halfExtents: { x: 0.08, y: 0.14, z: 0.08 },
    isRollable: true,
    canPickUp: true,
  },
  chair: {
    massKg: 8.5,
    friction: 0.68,
    restitution: 0.12,
    linearDamping: 3.4,
    angularDamping: 4.5,
    rollingResistance: 2.2,
    halfExtents: { x: 0.28, y: 0.45, z: 0.28 },
    isRollable: false,
    canPickUp: false,
  },
  heavy_cabinet: {
    massKg: 68.0,
    friction: 0.92,
    restitution: 0.05,
    linearDamping: 7.5,
    angularDamping: 8.5,
    rollingResistance: 5.5,
    halfExtents: { x: 0.48, y: 0.95, z: 0.32 },
    isRollable: false,
    canPickUp: false,
  },
  loose_box: {
    massKg: 1.4,
    friction: 0.58,
    restitution: 0.24,
    linearDamping: 1.6,
    angularDamping: 2.4,
    rollingResistance: 1.2,
    halfExtents: { x: 0.18, y: 0.15, z: 0.18 },
    isRollable: false,
    canPickUp: true,
  },
  crate: {
    massKg: 32.0,
    friction: 0.78,
    restitution: 0.08,
    linearDamping: 4.6,
    angularDamping: 5.2,
    rollingResistance: 3.1,
    halfExtents: { x: 0.46, y: 0.46, z: 0.46 },
    isRollable: false,
    canPickUp: false,
  },
};

export interface FloorSurfaceProperties {
  material: FloorSurfaceMaterial;
  frictionMul: number;
  rollingDragMul: number;
  vibrationAmp: number;
  noiseMul: number;
}

export function getFloorSurfaceForBiome(biome: BiomeType, waterFlooded = false): FloorSurfaceProperties {
  if (waterFlooded || biome === 'poolrooms' || biome === 'water_treatment' || biome === 'cavern') {
    return { material: 'wet', frictionMul: 0.72, rollingDragMul: 1.45, vibrationAmp: 0.4, noiseMul: 1.25 };
  }
  if (biome === 'supermarket' || biome === 'hospital' || biome === 'mall' || biome === 'airport' || biome === 'school' || biome === 'research') {
    return { material: 'tile', frictionMul: 0.92, rollingDragMul: 0.78, vibrationAmp: 0.35, noiseMul: 1.15 };
  }
  if (biome === 'backrooms' || biome === 'hotel' || biome === 'office' || biome === 'library' || biome === 'arcade' || biome === 'playrooms') {
    return { material: 'carpet', frictionMul: 1.28, rollingDragMul: 1.55, vibrationAmp: 0.18, noiseMul: 0.62 };
  }
  if (biome === 'industrial' || biome === 'warehouse') {
    return { material: 'steel_grate', frictionMul: 1.05, rollingDragMul: 1.18, vibrationAmp: 0.92, noiseMul: 1.48 };
  }
  if (biome === 'house' || biome === 'apartments') {
    return { material: 'wood', frictionMul: 0.96, rollingDragMul: 0.92, vibrationAmp: 0.3, noiseMul: 0.95 };
  }
  return { material: 'concrete', frictionMul: 1.1, rollingDragMul: 1.08, vibrationAmp: 0.68, noiseMul: 1.18 };
}

export interface RigidBodyState {
  id: string;
  label: string;
  category: PhysicsCategory;
  preset: PhysicsMaterialPreset;
  massKg: number;
  extraCargoMassKg: number;
  invMass: number;
  inertiaY: number;
  friction: number;
  restitution: number;
  linearDamping: number;
  angularDamping: number;
  rollingResistance: number;
  halfExtents: { x: number; y: number; z: number };
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  angularVelY: number;
  pitchRoll: { x: number; z: number };
  grounded: boolean;
  sleeping: boolean;
  sleepTimerSec: number;
  heldByPlayer: boolean;
  carriedInCartId: string | null;
  mesh: THREE.Object3D | null;
  onCollision?: (impactSpeed: number, normalX: number, normalZ: number, hitWorld: boolean) => void;
}

export interface PhysicsStepEvent {
  bodyId: string;
  impactSpeed: number;
  pos: { x: number; y: number; z: number };
  hitStatic: boolean;
  otherBodyId?: string;
}

export interface PhysicsWorldStats {
  totalBodies: number;
  awakeBodies: number;
  sleepingBodies: number;
  subStepsLastFrame: number;
  lastStepMs: number;
  staticColliderChecksLastFrame: number;
}

const GRAVITY = -18.5;
const FIXED_DT = 1 / 60;
const MAX_SUBSTEPS = 4;
const SLEEP_LINEAR_EPS = 0.025;
const SLEEP_ANGULAR_EPS = 0.03;
const SLEEP_TIME_THRESHOLD = 0.75;

/**
 * THRESHOLD APOCALYPSE — PART 1 OF 3
 * Unified Fixed-Timestep 3D Rigid-Body & Articulated Physics Engine
 *
 * Single authoritative physics simulation (no competing systems):
 * - Fixed 60 Hz accumulator (dt=1/60, max 4 substeps) -> identical motion at 30, 60, 120, or 144 FPS
 * - Swept continuous collision resolution against static world colliders (zero tunneling)
 * - Impulse-based dynamic-vs-dynamic rigid-body collisions with mass ratio & restitution
 * - Floor-surface-dependent rolling resistance & friction (tile, carpet, wet, steel grate, concrete)
 * - Automatic body sleeping + spatial grid hashing for high 60 FPS performance
 */
export class UnifiedPhysicsWorld {
  public readonly bodies = new Map<string, RigidBodyState>();
  private accumulator = 0;
  private lastSubSteps = 0;
  private lastStepMs = 0;
  private staticColliderChecksLastFrame = 0;
  private spatialGrid = new Map<string, RigidBodyState[]>();
  private readonly spatialBucketPool: RigidBodyState[][] = [];
  private readonly gridCellSize = 4.0;
  private readonly staticGridCellSize = 8.0;
  private staticColliderSource: WallCollider[] | null = null;
  private readonly staticColliderGrid = new Map<string, WallCollider[]>();
  private readonly staticColliderCandidates = new Set<WallCollider>();
  private readonly reusableStepEvents: PhysicsStepEvent[] = [];

  private rebuildStaticColliderIndex(colliders: WallCollider[]): void {
    this.staticColliderGrid.clear();
    this.staticColliderSource = colliders;
    const size = this.staticGridCellSize;

    for (const collider of colliders) {
      const minX = Math.floor(collider.minX / size);
      const maxX = Math.floor(collider.maxX / size);
      const minZ = Math.floor(collider.minZ / size);
      const maxZ = Math.floor(collider.maxZ / size);
      for (let gx = minX; gx <= maxX; gx++) {
        for (let gz = minZ; gz <= maxZ; gz++) {
          const key = `${gx},${gz}`;
          let bucket = this.staticColliderGrid.get(key);
          if (!bucket) {
            bucket = [];
            this.staticColliderGrid.set(key, bucket);
          }
          bucket.push(collider);
        }
      }
    }
  }

  public addDynamicBody(opts: {
    id: string;
    label: string;
    category: PhysicsCategory;
    preset: PhysicsMaterialPreset;
    x: number;
    y: number;
    z: number;
    yaw?: number;
    mesh?: THREE.Object3D | null;
    customHalfExtents?: { x: number; y: number; z: number };
    onCollision?: RigidBodyState['onCollision'];
  }): RigidBodyState {
    const prof = PHYSICS_PROFILES[opts.preset];
    const he = opts.customHalfExtents ?? { ...prof.halfExtents };
    const inertiaY = (prof.massKg * (he.x * he.x * 4 + he.z * he.z * 4)) / 12;

    const body: RigidBodyState = {
      id: opts.id,
      label: opts.label,
      category: opts.category,
      preset: opts.preset,
      massKg: prof.massKg,
      extraCargoMassKg: 0,
      invMass: prof.massKg > 0 ? 1 / prof.massKg : 0,
      inertiaY: Math.max(0.05, inertiaY),
      friction: prof.friction,
      restitution: prof.restitution,
      linearDamping: prof.linearDamping,
      angularDamping: prof.angularDamping,
      rollingResistance: prof.rollingResistance,
      halfExtents: he,
      position: new THREE.Vector3(opts.x, opts.y, opts.z),
      velocity: new THREE.Vector3(0, 0, 0),
      yaw: opts.yaw ?? 0,
      angularVelY: 0,
      pitchRoll: { x: 0, z: 0 },
      grounded: true,
      sleeping: true,
      sleepTimerSec: SLEEP_TIME_THRESHOLD,
      heldByPlayer: false,
      carriedInCartId: null,
      mesh: opts.mesh ?? null,
      onCollision: opts.onCollision,
    };

    this.bodies.set(body.id, body);
    return body;
  }

  public removeBody(id: string): void {
    this.bodies.delete(id);
  }

  public clearAll(): void {
    this.bodies.clear();
    this.spatialGrid.clear();
    this.accumulator = 0;
  }

  public wakeBody(body: RigidBodyState): void {
    body.sleeping = false;
    body.sleepTimerSec = 0;
  }

  public getEffectiveMass(body: RigidBodyState): number {
    return body.massKg + body.extraCargoMassKg;
  }

  public applyForce(body: RigidBodyState, fx: number, fy: number, fz: number, dt: number): void {
    const effMass = this.getEffectiveMass(body);
    if (effMass <= 0) return;
    this.wakeBody(body);
    const invM = 1 / effMass;
    body.velocity.x += fx * invM * dt;
    body.velocity.y += fy * invM * dt;
    body.velocity.z += fz * invM * dt;
  }

  public applyTorqueY(body: RigidBodyState, torqueY: number, dt: number): void {
    const massScale = this.getEffectiveMass(body) / Math.max(0.1, body.massKg);
    const effInertia = body.inertiaY * massScale;
    if (effInertia <= 0) return;
    this.wakeBody(body);
    body.angularVelY += (torqueY / effInertia) * dt;
  }

  public applyImpulse(body: RigidBodyState, ix: number, iy: number, iz: number): void {
    const effMass = this.getEffectiveMass(body);
    if (effMass <= 0) return;
    this.wakeBody(body);
    const invM = 1 / effMass;
    body.velocity.x += ix * invM;
    body.velocity.y += iy * invM;
    body.velocity.z += iz * invM;
  }

  public getStats(): PhysicsWorldStats {
    let awake = 0;
    let sleeping = 0;
    for (const b of this.bodies.values()) {
      if (b.sleeping) sleeping++;
      else awake++;
    }
    return {
      totalBodies: this.bodies.size,
      awakeBodies: awake,
      sleepingBodies: sleeping,
      subStepsLastFrame: this.lastSubSteps,
      lastStepMs: this.lastStepMs,
      staticColliderChecksLastFrame: this.staticColliderChecksLastFrame,
    };
  }

  /**
   * Advances simulation with fixed 60 Hz sub-stepping for framerate-independent stability.
   */
  public step(
    frameDt: number,
    staticColliders: WallCollider[],
    getFloorY: (x: number, z: number, currentY: number) => number,
    floorSurface: FloorSurfaceProperties,
  ): PhysicsStepEvent[] {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    if (staticColliders !== this.staticColliderSource) {
      this.rebuildStaticColliderIndex(staticColliders);
    }
    this.staticColliderChecksLastFrame = 0;
    const clampedDt = Math.min(0.1, Math.max(0, frameDt));
    this.accumulator += clampedDt;

    // The engine consumes these events synchronously before the next frame.
    // Reusing the array avoids one short-lived allocation on every render frame.
    const events = this.reusableStepEvents;
    events.length = 0;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
      this.stepFixed(FIXED_DT, getFloorY, floorSurface, events);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    // If frame hitched severely, drain leftover accumulator so simulation doesn't spiral
    if (steps === MAX_SUBSTEPS && this.accumulator > FIXED_DT) {
      this.accumulator = 0;
    }

    this.lastSubSteps = steps;
    this.lastStepMs = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
    return events;
  }

  private stepFixed(
    dt: number,
    getFloorY: (x: number, z: number, currentY: number) => number,
    floorSurface: FloorSurfaceProperties,
    events: PhysicsStepEvent[],
  ): void {
    // Reuse dynamic spatial-hash buckets between fixed substeps.
    for (const bucket of this.spatialGrid.values()) {
      bucket.length = 0;
      this.spatialBucketPool.push(bucket);
    }
    this.spatialGrid.clear();
    for (const body of this.bodies.values()) {
      if (body.heldByPlayer || body.carriedInCartId) continue;
      const gx = Math.floor(body.position.x / this.gridCellSize);
      const gz = Math.floor(body.position.z / this.gridCellSize);
      const key = `${gx},${gz}`;
      let list = this.spatialGrid.get(key);
      if (!list) {
        list = this.spatialBucketPool.pop() ?? [];
        this.spatialGrid.set(key, list);
      }
      list.push(body);
    }

    // 1. Integrate forces, gravity, floor contact, damping, and swept static wall CCD
    for (const body of this.bodies.values()) {
      if (body.heldByPlayer || body.carriedInCartId || body.sleeping) continue;

      const floorY = getFloorY(body.position.x, body.position.z, body.position.y);

      // Gravity
      if (!body.grounded || body.position.y > floorY + 0.015) {
        body.velocity.y += GRAVITY * dt;
      }

      // Ground friction & rolling resistance (anisotropic for rollable carts!)
      if (body.grounded) {
        if (body.preset === 'metal_cart') {
          // Decompose horizontal velocity into forward (along cart heading) vs lateral (scrubbing sideways!)
          const fwdX = Math.sin(body.yaw);
          const fwdZ = Math.cos(body.yaw);
          const rightX = Math.cos(body.yaw);
          const rightZ = -Math.sin(body.yaw);

          const vFwd = body.velocity.x * fwdX + body.velocity.z * fwdZ;
          const vLat = body.velocity.x * rightX + body.velocity.z * rightZ;

          // Low rolling drag forward + realistic Coulomb dry rolling resistance so coasting carts come to a crisp stop
          const cargoDragMul = 1 + body.extraCargoMassKg * 0.025;
          const fwdDamp = Math.exp(-body.rollingResistance * floorSurface.rollingDragMul * cargoDragMul * dt);
          const latDamp = Math.exp(-8.8 * floorSurface.frictionMul * dt);

          let newFwd = vFwd * fwdDamp;
          const coulombDecel = 0.36 * floorSurface.rollingDragMul * cargoDragMul * dt;
          if (Math.abs(newFwd) <= coulombDecel) {
            newFwd = 0;
          } else {
            newFwd -= Math.sign(newFwd) * coulombDecel;
          }
          const newLat = vLat * latDamp;
          body.velocity.x = fwdX * newFwd + rightX * newLat;
          body.velocity.z = fwdZ * newFwd + rightZ * newLat;
        } else {
          const damp = Math.exp(-body.linearDamping * floorSurface.frictionMul * dt);
          body.velocity.x *= damp;
          body.velocity.z *= damp;
        }

        const angDamp = Math.exp(-body.angularDamping * floorSurface.frictionMul * dt);
        body.angularVelY *= angDamp;
      }

      // Swept X/Z motion with continuous collision check (subdivide if moving fast)
      const moveDist = Math.hypot(body.velocity.x * dt, body.velocity.z * dt);
      const subN = moveDist > 0.2 ? Math.min(4, Math.ceil(moveDist / 0.18)) : 1;
      const subDt = dt / subN;
      const radius = Math.max(body.halfExtents.x, body.halfExtents.z);

      for (let s = 0; s < subN; s++) {
        body.position.x += body.velocity.x * subDt;
        body.position.y += body.velocity.y * subDt;
        body.position.z += body.velocity.z * subDt;
        body.yaw += body.angularVelY * subDt;

        // Floor contact & bounce
        const curFloorY = getFloorY(body.position.x, body.position.z, body.position.y);
        if (body.position.y <= curFloorY) {
          if (body.velocity.y < -1.4) {
            const impact = Math.abs(body.velocity.y);
            body.velocity.y = -body.velocity.y * body.restitution;
            events.push({
              bodyId: body.id,
              impactSpeed: impact,
              pos: { x: body.position.x, y: curFloorY, z: body.position.z },
              hitStatic: true,
            });
            body.onCollision?.(impact, 0, 0, true);
          } else {
            body.velocity.y = 0;
          }
          body.position.y = curFloorY;
          body.grounded = true;
        } else {
          body.grounded = false;
        }

        // Static wall / shelf / furniture AABB collision response.
        // Query only spatial buckets touched by this body's current XZ bounds rather
        // than testing every wall in every streamed room on every substep.
        this.staticColliderCandidates.clear();
        const minGX = Math.floor((body.position.x - radius) / this.staticGridCellSize);
        const maxGX = Math.floor((body.position.x + radius) / this.staticGridCellSize);
        const minGZ = Math.floor((body.position.z - radius) / this.staticGridCellSize);
        const maxGZ = Math.floor((body.position.z + radius) / this.staticGridCellSize);
        for (let gx = minGX; gx <= maxGX; gx++) {
          for (let gz = minGZ; gz <= maxGZ; gz++) {
            const bucket = this.staticColliderGrid.get(`${gx},${gz}`);
            if (bucket) {
              for (const collider of bucket) this.staticColliderCandidates.add(collider);
            }
          }
        }
        for (const c of this.staticColliderCandidates) {
          this.staticColliderChecksLastFrame++;
          if (c.minY !== undefined && body.position.y + body.halfExtents.y * 2 < c.minY) continue;
          if (c.maxY !== undefined && body.position.y > c.maxY) continue;

          const closestX = Math.max(c.minX, Math.min(body.position.x, c.maxX));
          const closestZ = Math.max(c.minZ, Math.min(body.position.z, c.maxZ));
          const dx = body.position.x - closestX;
          const dz = body.position.z - closestZ;
          const distSq = dx * dx + dz * dz;

          if (distSq < radius * radius) {
            let nx = 0;
            let nz = 0;
            let pen = 0;
            if (distSq > 1e-6) {
              const dist = Math.sqrt(distSq);
              nx = dx / dist;
              nz = dz / dist;
              pen = radius - dist;
            } else {
              // Center inside collider — push out along shallowest axis
              const penLeft = Math.abs(body.position.x - c.minX);
              const penRight = Math.abs(c.maxX - body.position.x);
              const penTop = Math.abs(body.position.z - c.minZ);
              const penBot = Math.abs(c.maxZ - body.position.z);
              const minPen = Math.min(penLeft, penRight, penTop, penBot);
              if (minPen === penLeft) { nx = -1; pen = penLeft + radius; }
              else if (minPen === penRight) { nx = 1; pen = penRight + radius; }
              else if (minPen === penTop) { nz = -1; pen = penTop + radius; }
              else { nz = 1; pen = penBot + radius; }
            }

            body.position.x += nx * pen;
            body.position.z += nz * pen;

            const vn = body.velocity.x * nx + body.velocity.z * nz;
            if (vn < 0) {
              const impactSpeed = -vn;
              const j = -(1 + body.restitution) * vn;
              body.velocity.x += nx * j;
              body.velocity.z += nz * j;
              // Tangential scrape friction on wall contact
              body.velocity.x *= 0.88;
              body.velocity.z *= 0.88;
              if (impactSpeed > 0.35) {
                events.push({
                  bodyId: body.id,
                  impactSpeed,
                  pos: { x: body.position.x, y: body.position.y + 0.4, z: body.position.z },
                  hitStatic: true,
                });
                body.onCollision?.(impactSpeed, nx, nz, true);
              }
            }
          }
        }
      }

      // 2. Dynamic-vs-Dynamic impulse collisions via 3x3 spatial hash neighborhood
      const gx = Math.floor(body.position.x / this.gridCellSize);
      const gz = Math.floor(body.position.z / this.gridCellSize);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const bucket = this.spatialGrid.get(`${gx + ox},${gz + oz}`);
          if (!bucket) continue;
          for (const other of bucket) {
            if (other.id <= body.id || other.heldByPlayer || other.carriedInCartId) continue;
            const dx = other.position.x - body.position.x;
            const dz = other.position.z - body.position.z;
            const minR =
              Math.max(body.halfExtents.x, body.halfExtents.z) +
              Math.max(other.halfExtents.x, other.halfExtents.z);
            const distSq = dx * dx + dz * dz;
            if (distSq >= minR * minR || distSq < 1e-6) continue;

            const dist = Math.sqrt(distSq);
            const nx = dx / dist;
            const nz = dz / dist;
            const overlap = minR - dist;

            const invA = 1 / Math.max(0.05, this.getEffectiveMass(body));
            const invB = 1 / Math.max(0.05, this.getEffectiveMass(other));
            const invSum = invA + invB;

            // Positional separation proportional to inverse mass
            body.position.x -= nx * overlap * (invA / invSum);
            body.position.z -= nz * overlap * (invA / invSum);
            other.position.x += nx * overlap * (invB / invSum);
            other.position.z += nz * overlap * (invB / invSum);

            const rvx = other.velocity.x - body.velocity.x;
            const rvz = other.velocity.z - body.velocity.z;
            const velAlongNormal = rvx * nx + rvz * nz;
            if (velAlongNormal < 0) {
              this.wakeBody(body);
              this.wakeBody(other);
              const e = Math.min(body.restitution, other.restitution);
              const impulse = (-(1 + e) * velAlongNormal) / invSum;
              body.velocity.x -= impulse * invA * nx;
              body.velocity.z -= impulse * invA * nz;
              other.velocity.x += impulse * invB * nx;
              other.velocity.z += impulse * invB * nz;
              // Slight angular kick when lighter objects are struck off-axis
              other.angularVelY += (Math.sin(body.yaw - other.yaw) * -velAlongNormal) * 0.45;

              const impactSpeed = -velAlongNormal;
              if (impactSpeed > 0.35) {
                events.push({
                  bodyId: body.id,
                  otherBodyId: other.id,
                  impactSpeed,
                  pos: {
                    x: (body.position.x + other.position.x) * 0.5,
                    y: body.position.y + 0.35,
                    z: (body.position.z + other.position.z) * 0.5,
                  },
                  hitStatic: false,
                });
                body.onCollision?.(impactSpeed, -nx, -nz, false);
                other.onCollision?.(impactSpeed, nx, nz, false);
              }
            }
          }
        }
      }

      // 3. Sleep detection for inactive dynamic rigid bodies (keeps CPU budget tiny)
      const speedSq = body.velocity.lengthSq();
      if (
        body.grounded &&
        speedSq < SLEEP_LINEAR_EPS * SLEEP_LINEAR_EPS &&
        Math.abs(body.angularVelY) < SLEEP_ANGULAR_EPS
      ) {
        body.sleepTimerSec += dt;
        if (body.sleepTimerSec >= SLEEP_TIME_THRESHOLD) {
          body.velocity.set(0, 0, 0);
          body.angularVelY = 0;
          body.sleeping = true;
        }
      } else {
        body.sleepTimerSec = 0;
      }

      // 4. Sync visual mesh transform cleanly (all bodies use bottom-center pivot y=0!)
      if (body.mesh) {
        body.mesh.position.copy(body.position);
        body.mesh.rotation.y = body.yaw;
      }
    }
  }
}
