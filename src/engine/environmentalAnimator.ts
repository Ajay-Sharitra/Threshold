import * as THREE from 'three';

export type EnvAnimKind =
  | 'ceiling_fan'
  | 'vent_fan'
  | 'swinging_sign'
  | 'hanging_cable'
  | 'water_drip'
  | 'pipe_vibration'
  | 'curtain_sway'
  | 'conveyor_belt'
  | 'security_camera'
  | 'machinery_wheel';

export interface AnimatedEnvHandle {
  id: string;
  cellKey: string;
  kind: EnvAnimKind;
  obj: THREE.Object3D;
  secondaryObj?: THREE.Object3D;
  baseX: number;
  baseY: number;
  baseZ: number;
  speed: number;
  amplitude: number;
  phase: number;
  floorY: number;
  ceilingY: number;
  requiresPower: boolean;
}

/**
 * THRESHOLD APOCALYPSE — PART 1 OF 3
 * Context-Sensitive Environmental Animation Engine
 *
 * Eliminates static, lifeless rooms with power-reactive, distance-culled ambient motion:
 * - Ceiling fans & ventilation exhaust turbines (spin down smoothly during power blackouts!)
 * - Swinging hanging signs & ceiling power cables (natural damped pendulum harmonics)
 * - Ceiling water drips with expanding floor ripple rings
 * - Vibrating industrial steam pipes & rotating machinery wheels
 * - Gently swaying curtains & sweeping security camera mounts
 */
export class EnvironmentalAnimator {
  private readonly handles: AnimatedEnvHandle[] = [];
  private nextId = 1;

  public register(entry: Omit<AnimatedEnvHandle, 'id'>): string {
    const id = `env_anim_${this.nextId++}`;
    this.handles.push({ ...entry, id });
    return id;
  }

  public removeForCell(cellKey: string): void {
    for (let i = this.handles.length - 1; i >= 0; i--) {
      if (this.handles[i].cellKey === cellKey) {
        this.handles.splice(i, 1);
      }
    }
  }

  public clearAll(): void {
    this.handles.length = 0;
  }

  public getActiveCount(): number {
    return this.handles.length;
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    powerOnline: boolean,
    ventilationOnline: boolean,
  ): void {
    const maxDistSq = 28 * 28; // Frustum/distance culling for 60 FPS budget

    for (let i = 0; i < this.handles.length; i++) {
      const h = this.handles[i];
      const obj = h.obj;
      if (!obj.parent) continue;

      // Cheap world-approx distance cull
      const wp = obj.parent.position;
      const dx = wp.x + h.baseX - playerPos.x;
      const dz = wp.z + h.baseZ - playerPos.z;
      if (dx * dx + dz * dz > maxDistSq) continue;

      switch (h.kind) {
        case 'ceiling_fan': {
          const mul = h.requiresPower && !powerOnline ? 0.08 : 1.0;
          obj.rotation.y += dt * h.speed * mul;
          break;
        }
        case 'vent_fan': {
          const mul = !powerOnline || !ventilationOnline ? 0.1 : 1.0;
          obj.rotation.z += dt * h.speed * mul;
          break;
        }
        case 'machinery_wheel': {
          const mul = h.requiresPower && !powerOnline ? 0.0 : 1.0;
          obj.rotation.x += dt * h.speed * mul;
          break;
        }
        case 'swinging_sign': {
          obj.rotation.x = Math.sin(elapsed * h.speed + h.phase) * h.amplitude;
          obj.rotation.z = Math.cos(elapsed * h.speed * 0.65 + h.phase) * (h.amplitude * 0.35);
          break;
        }
        case 'hanging_cable': {
          obj.rotation.z = Math.sin(elapsed * h.speed + h.phase) * h.amplitude;
          obj.rotation.x = Math.cos(elapsed * h.speed * 0.78 + h.phase) * (h.amplitude * 0.65);
          break;
        }
        case 'curtain_sway': {
          obj.rotation.x = Math.sin(elapsed * h.speed + h.phase) * h.amplitude;
          obj.scale.z = 1 + Math.sin(elapsed * h.speed * 1.4 + h.phase) * 0.08;
          break;
        }
        case 'pipe_vibration': {
          if (powerOnline) {
            obj.position.x = h.baseX + Math.sin(elapsed * 38 + h.phase) * h.amplitude;
            obj.position.y = h.baseY + Math.cos(elapsed * 44 + h.phase) * h.amplitude;
          }
          break;
        }
        case 'security_camera': {
          const mul = powerOnline ? 1.0 : 0.0;
          if (mul > 0) {
            obj.rotation.y = Math.sin(elapsed * h.speed + h.phase) * h.amplitude;
          }
          break;
        }
        case 'water_drip': {
          const cycle = ((elapsed * h.speed + h.phase) % 1 + 1) % 1;
          const dropY = THREE.MathUtils.lerp(h.ceilingY - 0.15, h.floorY + 0.02, cycle * cycle);
          obj.position.y = dropY;
          obj.visible = cycle < 0.88;
          if (h.secondaryObj) {
            // Expanding floor water ripple right after droplet strikes floor
            const rippleT = cycle > 0.85 ? (cycle - 0.85) / 0.15 : Math.min(1, cycle / 0.35);
            const activeRipple = cycle > 0.85 || cycle < 0.35;
            h.secondaryObj.visible = activeRipple;
            const s = 0.25 + rippleT * 1.35;
            h.secondaryObj.scale.set(s, s, 1);
            const mat = (h.secondaryObj as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
            if (mat && 'opacity' in mat) {
              mat.opacity = Math.max(0, (1 - rippleT) * 0.48);
            }
          }
          break;
        }
        case 'conveyor_belt': {
          if (powerOnline) {
            const mesh = obj as THREE.Mesh;
            const mat = mesh.material as THREE.MeshStandardMaterial;
            if (mat?.map) {
              mat.map.offset.y = (elapsed * h.speed) % 1;
            }
          }
          break;
        }
      }
    }
  }
}

/**
 * Procedural builders for context-sensitive animated environmental assemblies (all grounded/ceiling-mounted cleanly).
 */
export function buildCeilingFanAssembly(
  metalMat: THREE.Material,
  bladeMat: THREE.Material,
  dropLen = 0.36,
): { root: THREE.Group; rotor: THREE.Group } {
  const root = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, dropLen, 8), metalMat);
  stem.position.y = -dropLen * 0.5;
  root.add(stem);

  const rotor = new THREE.Group();
  rotor.position.y = -dropLen;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.09, 10), metalMat);
  rotor.add(hub);

  const bladeGeo = new THREE.BoxGeometry(0.76, 0.016, 0.14);
  for (let i = 0; i < 4; i++) {
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    const angle = (i * Math.PI) / 2;
    blade.position.set(Math.cos(angle) * 0.44, 0, Math.sin(angle) * 0.44);
    blade.rotation.y = -angle;
    blade.rotation.x = 0.16;
    rotor.add(blade);
  }
  root.add(rotor);
  return { root, rotor };
}

export function buildSwingingSignAssembly(
  metalMat: THREE.Material,
  signMat: THREE.Material,
  width = 1.45,
  height = 0.34,
): { root: THREE.Group; swingPivot: THREE.Group } {
  const root = new THREE.Group();
  const swingPivot = new THREE.Group();
  for (const sx of [-width * 0.38, width * 0.38]) {
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.42, 6), metalMat);
    chain.position.set(sx, -0.21, 0);
    swingPivot.add(chain);
  }
  const board = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.045), signMat);
  board.position.set(0, -0.42 - height * 0.5, 0);
  swingPivot.add(board);
  root.add(swingPivot);
  return { root, swingPivot };
}

export function buildWaterDripAssembly(
  floorY: number,
  ceilingY: number,
): { root: THREE.Group; droplet: THREE.Mesh; ripple: THREE.Mesh } {
  const root = new THREE.Group();
  const dropMat = new THREE.MeshStandardMaterial({
    color: 0xaad8e6,
    roughness: 0.08,
    metalness: 0.1,
    transparent: true,
    opacity: 0.85,
  });
  const droplet = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 6), dropMat);
  droplet.scale.set(0.75, 1.55, 0.75);
  droplet.position.y = ceilingY - 0.15;
  root.add(droplet);

  const rippleMat = new THREE.MeshBasicMaterial({
    color: 0xaad8e6,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ripple = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.125, 16), rippleMat);
  ripple.rotation.x = -Math.PI * 0.5;
  ripple.position.y = floorY + 0.018;
  root.add(ripple);

  return { root, droplet, ripple };
}
