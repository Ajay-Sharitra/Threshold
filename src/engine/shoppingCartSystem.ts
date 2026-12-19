import * as THREE from 'three';
import {
  FloorSurfaceProperties,
  RigidBodyState,
  UnifiedPhysicsWorld,
} from './physicsWorld';

export type ShoppingCartState =
  | 'idle'
  | 'approaching'
  | 'interacting'
  | 'handle_grab'
  | 'start_push'
  | 'slow_push'
  | 'normal_push'
  | 'fast_push'
  | 'turning'
  | 'reverse'
  | 'collision'
  | 'wheel_wobble'
  | 'stopping'
  | 'release'
  | 'abandoned';

export interface CartCargoItem {
  id: string;
  label: string;
  massKg: number;
  mesh: THREE.Object3D;
}

export interface ArticulatedCartRig {
  root: THREE.Group;
  chassisGroup: THREE.Group;
  basketGroup: THREE.Group;
  childSeatPivot: THREE.Group;
  handleBar: THREE.Object3D;
  leftGripAnchor: THREE.Object3D;
  rightGripAnchor: THREE.Object3D;
  cargoMount: THREE.Group;
  // 4 independent wheel assemblies (front 2 have swivel caster pivots + rolling wheels, rear 2 have fixed rolling wheels)
  frontLeftSwivel: THREE.Group;
  frontLeftWheel: THREE.Group;
  frontRightSwivel: THREE.Group;
  frontRightWheel: THREE.Group;
  rearLeftWheel: THREE.Group;
  rearRightWheel: THREE.Group;
  dispose: () => void;
}

export interface ShoppingCartTelemetry {
  id: string;
  state: ShoppingCartState;
  speedMps: number;
  wheelAngleRad: number;
  frontCasterYawRad: number;
  wobbleIntensity: number;
  cargoCount: number;
  totalMassKg: number;
  playerAttached: boolean;
  grabBlend01: number;
  floorMaterial: string;
}

const WHEEL_RADIUS = 0.068; // 13.6cm diameter caster wheels
const HANDLE_HEIGHT = 0.99;
const HANDLE_LOCAL_Z = -0.54; // Player stands at -Z behind handle, pushes toward +Z (cart nose is +Z)
const PLAYER_FOLLOW_DIST = 0.86; // Distance behind cart center when pushing

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();

/**
 * Builds a complete 12-component articulated 3D Shopping Cart (`THREE.Group`) with bottom-center pivot (y = 0).
 * Components:
 *  1. Main basket perimeter & floor tray
 *  2. Basket wire grid ribs (vertical & horizontal chrome wirework)
 *  3. Tubular steel basket frame & corner bumpers
 *  4. Ergonomic push handle bar + red grip sleeve + left/right hand grip anchors
 *  5. Front-Left swivel caster assembly (mount plate + rotating fork + axle + rubber-tread wheel)
 *  6. Front-Right swivel caster assembly (mount plate + rotating fork + axle + rubber-tread wheel)
 *  7. Rear-Left fixed wheel assembly (bracket + axle + rubber-tread wheel)
 *  8. Rear-Right fixed wheel assembly (bracket + axle + rubber-tread wheel)
 *  9. Lower tubular chassis & bottom cargo rack
 * 10. Hinged folding child seat + red safety flap
 * 11. Diagonal angled tubular support struts
 * 12. Grounded radial contact shadow + interior cargo mount group
 */
export function buildArticulatedShoppingCart(
  contactShadowMat?: THREE.Material,
): ArticulatedCartRig {
  const root = new THREE.Group();
  root.name = 'articulated_shopping_cart';

  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  // Distinct PBR materials with >= 0.25 roughness/metalness contrast between adjacent parts
  const chromeSteel = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd0d6dc,
      metalness: 0.88,
      roughness: 0.22,
    }),
  );
  const darkFrameSteel = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b424b,
      metalness: 0.72,
      roughness: 0.44,
    }),
  );
  const redPlasticGrip = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb92c2c,
      metalness: 0.04,
      roughness: 0.56,
    }),
  );
  const wheelRubber = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2126,
      metalness: 0.05,
      roughness: 0.86,
    }),
  );
  const wheelHub = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2c8cf,
      metalness: 0.65,
      roughness: 0.32,
    }),
  );
  const wheelSpokeStripe = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd93838,
      metalness: 0.15,
      roughness: 0.45,
    }),
  );

  // Shared primitives
  const boxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const cylGeo = trackGeo(new THREE.CylinderGeometry(0.5, 0.5, 1, 12));

  // Contact shadow grounded at y = 0.012 so cart never appears floating
  if (contactShadowMat) {
    const shadow = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(0.86, 1.32)), contactShadowMat);
    shadow.rotation.x = -Math.PI * 0.5;
    shadow.position.y = 0.012;
    root.add(shadow);
  }

  // Chassis group (allows subtle vertical vibration & rattle independent of ground contact)
  const chassisGroup = new THREE.Group();
  root.add(chassisGroup);

  // 1. Lower Support Chassis & Bottom Cargo Tray (y = 0.175m)
  const addTube = (
    parent: THREE.Object3D,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    radius: number,
    mat: THREE.Material,
  ) => {
    const p1 = new THREE.Vector3(x1, y1, z1);
    const p2 = new THREE.Vector3(x2, y2, z2);
    const dir = p2.clone().sub(p1);
    const len = dir.length();
    const mesh = new THREE.Mesh(cylGeo, mat);
    mesh.scale.set(radius * 2, len, radius * 2);
    mesh.position.copy(p1).add(p2).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Lower U-frame tubular rails
  addTube(chassisGroup, -0.27, 0.18, -0.44, -0.23, 0.18, 0.46, 0.018, chromeSteel);
  addTube(chassisGroup, 0.27, 0.18, -0.44, 0.23, 0.18, 0.46, 0.018, chromeSteel);
  addTube(chassisGroup, -0.23, 0.18, 0.46, 0.23, 0.18, 0.46, 0.018, chromeSteel);
  addTube(chassisGroup, -0.27, 0.18, -0.44, 0.27, 0.18, -0.44, 0.018, chromeSteel);
  // Lower cargo rack crossbars
  for (let z = -0.34; z <= 0.36; z += 0.14) {
    addTube(chassisGroup, -0.24, 0.19, z, 0.24, 0.19, z, 0.008, chromeSteel);
  }

  // Diagonal Rear & Mid Support Struts connecting lower frame up to basket & handle
  addTube(chassisGroup, -0.27, 0.18, -0.42, -0.29, HANDLE_HEIGHT, HANDLE_LOCAL_Z, 0.018, chromeSteel);
  addTube(chassisGroup, 0.27, 0.18, -0.42, 0.29, HANDLE_HEIGHT, HANDLE_LOCAL_Z, 0.018, chromeSteel);
  addTube(chassisGroup, -0.24, 0.18, 0.12, -0.28, 0.56, -0.36, 0.015, chromeSteel);
  addTube(chassisGroup, 0.24, 0.18, 0.12, 0.28, 0.56, -0.36, 0.015, chromeSteel);

  // 2. Main Wire Basket Group (tapered supermarket basket: wider at rear handle, slightly tapered at nose +Z)
  const basketGroup = new THREE.Group();
  chassisGroup.add(basketGroup);

  const bBottomY = 0.52;
  const bTopY = 0.94;
  const bRearZ = -0.42;
  const bFrontZ = 0.48;
  const wRear = 0.29;
  const wFront = 0.24;

  // Heavy top & bottom basket perimeter rims
  addTube(basketGroup, -wRear, bTopY, bRearZ, -wFront, bTopY + 0.03, bFrontZ, 0.014, chromeSteel);
  addTube(basketGroup, wRear, bTopY, bRearZ, wFront, bTopY + 0.03, bFrontZ, 0.014, chromeSteel);
  addTube(basketGroup, -wFront, bTopY + 0.03, bFrontZ, wFront, bTopY + 0.03, bFrontZ, 0.014, chromeSteel);
  addTube(basketGroup, -wRear, bTopY, bRearZ, wRear, bTopY, bRearZ, 0.012, chromeSteel);

  addTube(basketGroup, -wRear + 0.03, bBottomY, bRearZ + 0.03, -wFront + 0.02, bBottomY + 0.04, bFrontZ - 0.02, 0.012, chromeSteel);
  addTube(basketGroup, wRear - 0.03, bBottomY, bRearZ + 0.03, wFront - 0.02, bBottomY + 0.04, bFrontZ - 0.02, 0.012, chromeSteel);
  addTube(basketGroup, -wFront + 0.02, bBottomY + 0.04, bFrontZ - 0.02, wFront - 0.02, bBottomY + 0.04, bFrontZ - 0.02, 0.012, chromeSteel);
  addTube(basketGroup, -wRear + 0.03, bBottomY, bRearZ + 0.03, wRear - 0.03, bBottomY, bRearZ + 0.03, 0.012, chromeSteel);

  // Basket wire grid ribs (sides, front nose, and bottom tray)
  for (let i = 0; i <= 7; i++) {
    const t = i / 7;
    const z = THREE.MathUtils.lerp(bRearZ + 0.03, bFrontZ - 0.02, t);
    const wTop = THREE.MathUtils.lerp(wRear, wFront, t);
    const wBot = wTop - 0.03;
    const yBot = THREE.MathUtils.lerp(bBottomY, bBottomY + 0.04, t);
    const yTop = THREE.MathUtils.lerp(bTopY, bTopY + 0.03, t);
    // Side vertical wires
    addTube(basketGroup, -wBot, yBot, z, -wTop, yTop, z, 0.005, chromeSteel);
    addTube(basketGroup, wBot, yBot, z, wTop, yTop, z, 0.005, chromeSteel);
    // Bottom cross wires
    addTube(basketGroup, -wBot, yBot, z, wBot, yBot, z, 0.005, chromeSteel);
  }
  // Horizontal side wires + front nose grid
  for (let r = 1; r <= 3; r++) {
    const rf = r / 4;
    const yR = THREE.MathUtils.lerp(bBottomY, bTopY, rf);
    const yF = THREE.MathUtils.lerp(bBottomY + 0.04, bTopY + 0.03, rf);
    const wr = THREE.MathUtils.lerp(wRear - 0.03, wRear, rf);
    const wf = THREE.MathUtils.lerp(wFront - 0.02, wFront, rf);
    addTube(basketGroup, -wr, yR, bRearZ + 0.02, -wf, yF, bFrontZ - 0.01, 0.0045, chromeSteel);
    addTube(basketGroup, wr, yR, bRearZ + 0.02, wf, yF, bFrontZ - 0.01, 0.0045, chromeSteel);
    addTube(basketGroup, -wf, yF, bFrontZ - 0.01, wf, yF, bFrontZ - 0.01, 0.0045, chromeSteel);
  }
  // Front vertical wires + floor longitudinal wires
  for (let ix = -2; ix <= 2; ix++) {
    const fx = ix * 0.085;
    addTube(basketGroup, fx, bBottomY + 0.04, bFrontZ - 0.01, fx * 1.08, bTopY + 0.03, bFrontZ, 0.0045, chromeSteel);
    addTube(basketGroup, fx * 1.15, bBottomY, bRearZ + 0.04, fx, bBottomY + 0.04, bFrontZ - 0.02, 0.0045, chromeSteel);
  }

  // Red plastic corner bumpers on the nose of the basket
  for (const sx of [-1, 1]) {
    const bumper = new THREE.Mesh(boxGeo, redPlasticGrip);
    bumper.scale.set(0.055, 0.075, 0.065);
    bumper.position.set(sx * wFront, bTopY + 0.02, bFrontZ);
    basketGroup.add(bumper);
  }

  // 3. Hinged Folding Child Seat (rear interior of basket)
  const childSeatPivot = new THREE.Group();
  childSeatPivot.position.set(0, 0.72, bRearZ + 0.16);
  const seatFlap = new THREE.Mesh(boxGeo, redPlasticGrip);
  seatFlap.scale.set(0.46, 0.025, 0.22);
  seatFlap.position.set(0, 0, -0.05);
  childSeatPivot.add(seatFlap);
  const seatBack = new THREE.Mesh(boxGeo, chromeSteel);
  seatBack.scale.set(0.46, 0.2, 0.016);
  seatBack.position.set(0, 0.1, 0.05);
  seatBack.rotation.x = -0.22;
  childSeatPivot.add(seatBack);
  basketGroup.add(childSeatPivot);

  // 4. Push Handle Bar + Red Ergonomic Grip Sleeve + Left/Right Hand Anchors
  const handleGroup = new THREE.Group();
  handleGroup.position.set(0, HANDLE_HEIGHT, HANDLE_LOCAL_Z);
  const handleBar = new THREE.Mesh(cylGeo, redPlasticGrip);
  handleBar.rotation.z = Math.PI * 0.5;
  handleBar.scale.set(0.038, 0.58, 0.038);
  handleBar.castShadow = true;
  handleGroup.add(handleBar);

  for (const sx of [-0.29, 0.29]) {
    const cap = new THREE.Mesh(boxGeo, darkFrameSteel);
    cap.scale.set(0.045, 0.048, 0.055);
    cap.position.set(sx, 0, 0.01);
    handleGroup.add(cap);
  }

  // Exact hand-grip alignment sockets on handle bar for PlayerPushArmsRig!
  const leftGripAnchor = new THREE.Object3D();
  leftGripAnchor.position.set(-0.2, 0.01, -0.01);
  handleGroup.add(leftGripAnchor);

  const rightGripAnchor = new THREE.Object3D();
  rightGripAnchor.position.set(0.2, 0.01, -0.01);
  handleGroup.add(rightGripAnchor);
  chassisGroup.add(handleGroup);

  // Cargo Mount inside basket (items placed here physically move & rattle with the cart!)
  const cargoMount = new THREE.Group();
  cargoMount.position.set(0, bBottomY + 0.03, 0.08);
  basketGroup.add(cargoMount);

  // Helper to construct a mechanical caster/wheel assembly with visible spokes/stripe so rotation is unmistakably legible!
  const buildWheelAssembly = (isSwivel: boolean): { swivel: THREE.Group; wheel: THREE.Group } => {
    const swivel = new THREE.Group();

    // Top mounting plate bolted to lower chassis
    const plate = new THREE.Mesh(boxGeo, darkFrameSteel);
    plate.scale.set(0.068, 0.016, 0.068);
    plate.position.y = 0.168;
    swivel.add(plate);

    // Caster swivel fork trailing behind pivot (-Z offset = 0.034m for real caster trail!)
    const trailZ = isSwivel ? -0.034 : 0;
    const stem = new THREE.Mesh(cylGeo, darkFrameSteel);
    stem.scale.set(0.024, 0.05, 0.024);
    stem.position.set(0, 0.14, 0);
    swivel.add(stem);

    for (const fx of [-0.026, 0.026]) {
      addTube(swivel, fx, 0.135, 0, fx, WHEEL_RADIUS, trailZ, 0.008, darkFrameSteel);
    }

    // Steel axle pin
    const axle = new THREE.Mesh(cylGeo, chromeSteel);
    axle.rotation.z = Math.PI * 0.5;
    axle.scale.set(0.012, 0.068, 0.012);
    axle.position.set(0, WHEEL_RADIUS, trailZ);
    swivel.add(axle);

    // Rotating wheel group centered precisely at axle (y = WHEEL_RADIUS)
    const wheel = new THREE.Group();
    wheel.position.set(0, WHEEL_RADIUS, trailZ);

    const tire = new THREE.Mesh(cylGeo, wheelRubber);
    tire.rotation.z = Math.PI * 0.5;
    tire.scale.set(WHEEL_RADIUS * 2, 0.032, WHEEL_RADIUS * 2);
    tire.castShadow = true;
    wheel.add(tire);

    const hub = new THREE.Mesh(cylGeo, wheelHub);
    hub.rotation.z = Math.PI * 0.5;
    hub.scale.set(WHEEL_RADIUS * 1.28, 0.035, WHEEL_RADIUS * 1.28);
    wheel.add(hub);

    // High-contrast spoke crossbars so wheel spin is clearly visible at any speed!
    const spokeA = new THREE.Mesh(boxGeo, wheelSpokeStripe);
    spokeA.scale.set(0.038, WHEEL_RADIUS * 1.22, 0.014);
    wheel.add(spokeA);
    const spokeB = new THREE.Mesh(boxGeo, darkFrameSteel);
    spokeB.scale.set(0.038, 0.014, WHEEL_RADIUS * 1.22);
    wheel.add(spokeB);

    swivel.add(wheel);
    return { swivel, wheel };
  };

  // 5 & 6. Front Swivel Casters (at nose +Z = +0.42)
  const fl = buildWheelAssembly(true);
  fl.swivel.position.set(-0.22, 0, 0.42);
  root.add(fl.swivel);

  const fr = buildWheelAssembly(true);
  fr.swivel.position.set(0.22, 0, 0.42);
  root.add(fr.swivel);

  // 7 & 8. Rear Fixed Wheel Assemblies (at rear -Z = -0.42)
  const rl = buildWheelAssembly(false);
  rl.swivel.position.set(-0.26, 0, -0.42);
  root.add(rl.swivel);

  const rr = buildWheelAssembly(false);
  rr.swivel.position.set(0.26, 0, -0.42);
  root.add(rr.swivel);

  return {
    root,
    chassisGroup,
    basketGroup,
    childSeatPivot,
    handleBar,
    leftGripAnchor,
    rightGripAnchor,
    cargoMount,
    frontLeftSwivel: fl.swivel,
    frontLeftWheel: fl.wheel,
    frontRightSwivel: fr.swivel,
    frontRightWheel: fr.wheel,
    rearLeftWheel: rl.wheel,
    rearRightWheel: rr.wheel,
    dispose: () => {
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
    },
  };
}

/**
 * First-Person Articulated Player Pushing Arms Rig:
 * Mounts onto the player's camera rig and smoothly reaches both forearms & hands onto
 * the shopping cart handle grip sockets when pushing — zero floating or detached limbs!
 */
export class PlayerPushArmsRig {
  public readonly root = new THREE.Group();
  private readonly leftArm: THREE.Group;
  private readonly leftForearm: THREE.Group;
  private readonly leftHand: THREE.Group;
  private readonly rightArm: THREE.Group;
  private readonly rightForearm: THREE.Group;
  private readonly rightHand: THREE.Group;
  private readonly disposables: Array<THREE.BufferGeometry | THREE.Material> = [];
  private blend01 = 0;

  constructor() {
    this.root.name = 'fp_player_push_arms_rig';
    this.root.visible = false;

    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0x2b333d,
      roughness: 0.85,
      metalness: 0.04,
    });
    const cuffMat = new THREE.MeshStandardMaterial({
      color: 0x1a2028,
      roughness: 0.78,
      metalness: 0.08,
    });
    const gloveMat = new THREE.MeshStandardMaterial({
      color: 0x22201f,
      roughness: 0.62,
      metalness: 0.06,
    });
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xc9a286,
      roughness: 0.72,
      metalness: 0.02,
    });
    this.disposables.push(sleeveMat, cuffMat, gloveMat, skinMat);

    const buildSide = (side: -1 | 1) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(side * 0.28, -0.34, -0.06);

      const upperGeo = new THREE.CylinderGeometry(0.056, 0.048, 0.32, 10);
      upperGeo.rotateX(Math.PI * 0.5);
      upperGeo.translate(0, 0, -0.16);
      this.disposables.push(upperGeo);
      const upperMesh = new THREE.Mesh(upperGeo, sleeveMat);
      shoulder.add(upperMesh);

      const forearm = new THREE.Group();
      forearm.position.set(0, 0, -0.31);
      const foreGeo = new THREE.CylinderGeometry(0.046, 0.036, 0.3, 10);
      foreGeo.rotateX(Math.PI * 0.5);
      foreGeo.translate(0, 0, -0.15);
      this.disposables.push(foreGeo);
      const foreMesh = new THREE.Mesh(foreGeo, sleeveMat);
      forearm.add(foreMesh);

      const cuffGeo = new THREE.CylinderGeometry(0.041, 0.038, 0.045, 10);
      cuffGeo.rotateX(Math.PI * 0.5);
      this.disposables.push(cuffGeo);
      const cuff = new THREE.Mesh(cuffGeo, cuffMat);
      cuff.position.set(0, 0, -0.28);
      forearm.add(cuff);

      const hand = new THREE.Group();
      hand.position.set(0, 0, -0.32);
      const palmGeo = new THREE.BoxGeometry(0.082, 0.042, 0.095);
      const thumbGeo = new THREE.BoxGeometry(0.026, 0.034, 0.055);
      const fingerGeo = new THREE.BoxGeometry(0.076, 0.036, 0.045);
      this.disposables.push(palmGeo, thumbGeo, fingerGeo);

      const palm = new THREE.Mesh(palmGeo, gloveMat);
      hand.add(palm);

      const wrist = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.036, 0.032), skinMat);
      wrist.position.set(0, 0, 0.05);
      this.disposables.push(wrist.geometry);
      hand.add(wrist);

      // Curled fingers wrapping cleanly around the red cart push handle
      const fingers = new THREE.Mesh(fingerGeo, gloveMat);
      fingers.position.set(0, -0.022, -0.045);
      fingers.rotation.x = 0.65;
      hand.add(fingers);

      const thumb = new THREE.Mesh(thumbGeo, gloveMat);
      thumb.position.set(-side * 0.045, 0.01, -0.02);
      thumb.rotation.y = side * 0.35;
      hand.add(thumb);

      forearm.add(hand);
      shoulder.add(forearm);
      this.root.add(shoulder);
      return { shoulder, forearm, hand };
    };

    const l = buildSide(-1);
    const r = buildSide(1);
    this.leftArm = l.shoulder;
    this.leftForearm = l.forearm;
    this.leftHand = l.hand;
    this.rightArm = r.shoulder;
    this.rightForearm = r.forearm;
    this.rightHand = r.hand;
  }

  public getBlend01(): number {
    return this.blend01;
  }

  /**
   * Aligns both first-person hands smoothly onto the cart's world-space left/right handle sockets
   * (with walking cadence bob, turning lean, and impact recoil).
   */
  public update(
    dt: number,
    camera: THREE.Camera,
    targetCart: ArticulatedCartRig | null,
    active: boolean,
    speedMps: number,
    steerInput: number,
    impactPulse: number,
    elapsed: number,
  ): void {
    const targetBlend = active && targetCart ? 1 : 0;
    this.blend01 = THREE.MathUtils.damp(this.blend01, targetBlend, 11.0, dt);

    if (this.blend01 < 0.015) {
      this.root.visible = false;
      return;
    }
    this.root.visible = true;

    const aimArmToWorldSocket = (
      shoulder: THREE.Group,
      forearm: THREE.Group,
      hand: THREE.Group,
      socket: THREE.Object3D | null,
      side: -1 | 1,
    ) => {
      // Base resting pose (lowered below camera view)
      const restX = side * 0.26;
      const restY = -0.58;
      const restZ = -0.22;

      let targetLocalX = side * 0.21;
      let targetLocalY = -0.34;
      let targetLocalZ = -0.52;

      if (socket) {
        socket.getWorldPosition(_vA);
        camera.worldToLocal(_vA);
        // Clamp socket target into ergonomic reach envelope so arms never stretch or clip through lens
        targetLocalX = THREE.MathUtils.clamp(_vA.x, side < 0 ? -0.36 : 0.08, side < 0 ? -0.08 : 0.36);
        targetLocalY = THREE.MathUtils.clamp(_vA.y, -0.52, -0.14);
        targetLocalZ = THREE.MathUtils.clamp(_vA.z, -0.78, -0.34);
      }

      // Stride push cadence & impact vibration
      const strideBob = Math.sin(elapsed * (5.5 + speedMps * 2.2) + (side < 0 ? 0 : Math.PI)) * 0.012 * Math.min(1, speedMps);
      const steerShift = steerInput * side * 0.025;
      const recoilZ = impactPulse * 0.055;

      const gx = THREE.MathUtils.lerp(restX, targetLocalX, this.blend01);
      const gy = THREE.MathUtils.lerp(restY, targetLocalY + strideBob, this.blend01);
      const gz = THREE.MathUtils.lerp(restZ, targetLocalZ + steerShift + recoilZ, this.blend01);

      // Analytical 2-link arm reach: place shoulder root and orient upperArm + forearm toward hand target
      shoulder.position.set(side * 0.29, -0.39 + strideBob * 0.4, -0.05);
      _vB.set(gx, gy, gz).sub(shoulder.position);
      const dist = Math.max(0.22, Math.min(0.62, _vB.length()));
      const dir = _vC.copy(_vB).normalize();

      // Aim shoulder toward hand target with slight outward elbow flare
      const yaw = Math.atan2(-dir.x, -dir.z);
      const pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -0.95, 0.95));
      const elbowBend = Math.max(0.08, (0.62 - dist) * 1.45);

      shoulder.rotation.set(pitch - elbowBend * 0.45, yaw + side * 0.14, side * -0.18);
      forearm.rotation.set(elbowBend * 0.88, -side * 0.12, 0);
      hand.rotation.set(-pitch * 0.35 - 0.12, 0, steerInput * 0.12);
    };

    aimArmToWorldSocket(
      this.leftArm,
      this.leftForearm,
      this.leftHand,
      targetCart?.leftGripAnchor ?? null,
      -1,
    );
    aimArmToWorldSocket(
      this.rightArm,
      this.rightForearm,
      this.rightHand,
      targetCart?.rightGripAnchor ?? null,
      1,
    );
  }

  public dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}

/**
 * Full Shopping Cart Mechanical & Physics Controller:
 * Connects an `ArticulatedCartRig` with a `RigidBodyState` inside `UnifiedPhysicsWorld`,
 * manages all 15 cart states, caster swiveling, wheel rolling, cargo overloading,
 * rattle vibration, and player handle synchronization.
 */
export class ShoppingCartController {
  public readonly id: string;
  public readonly rig: ArticulatedCartRig;
  public readonly body: RigidBodyState;
  public state: ShoppingCartState = 'idle';
  public readonly cargo: CartCargoItem[] = [];

  public playerAttached = false;
  public wheelAngleRad = 0;
  public frontCasterYawRad = 0;
  public wobblePhase = 0;
  public wobbleIntensity = 0;
  public collisionPulse = 0;
  public grabTimerSec = 0;
  public releaseTimerSec = 0;
  public hasBeenUsed = false;

  private lastSpeedMps = 0;
  private lastRattleSoundSec = 0;

  constructor(
    id: string,
    rig: ArticulatedCartRig,
    body: RigidBodyState,
  ) {
    this.id = id;
    this.rig = rig;
    this.body = body;
    this.body.onCollision = (impactSpeed) => {
      if (impactSpeed > 0.35) {
        this.collisionPulse = Math.min(1, this.collisionPulse + impactSpeed * 0.45);
        this.state = 'collision';
      }
    };
  }

  public attachPlayer(): void {
    this.playerAttached = true;
    this.hasBeenUsed = true;
    this.grabTimerSec = 0.28;
    this.releaseTimerSec = 0;
    this.state = 'handle_grab';
  }

  public detachPlayer(): void {
    this.playerAttached = false;
    this.releaseTimerSec = 0.32;
    this.state = 'release';
  }

  public loadCargoItem(item: CartCargoItem): boolean {
    if (this.cargo.length >= 6) return false;
    const idx = this.cargo.length;
    const col = idx % 2 === 0 ? -0.11 : 0.11;
    const row = Math.floor(idx / 2) * 0.22 - 0.16;
    item.mesh.position.set(col, 0.12, row);
    item.mesh.rotation.set(0, idx * 0.5, 0);
    this.rig.cargoMount.add(item.mesh);
    this.cargo.push(item);
    this.body.extraCargoMassKg += item.massKg;
    return true;
  }

  public unloadLastCargo(): CartCargoItem | null {
    const item = this.cargo.pop();
    if (!item) return null;
    this.rig.cargoMount.remove(item.mesh);
    this.body.extraCargoMassKg = Math.max(0, this.body.extraCargoMassKg - item.massKg);
    return item;
  }

  /**
   * Computes where the player should stand cleanly behind the cart's push handle.
   */
  public getPlayerStandPosition(out: THREE.Vector3): THREE.Vector3 {
    const fwdX = Math.sin(this.body.yaw);
    const fwdZ = Math.cos(this.body.yaw);
    out.set(
      this.body.position.x - fwdX * PLAYER_FOLLOW_DIST,
      this.body.position.y,
      this.body.position.z - fwdZ * PLAYER_FOLLOW_DIST,
    );
    return out;
  }

  /**
   * Applies controlled pushing & steering forces from player input into `UnifiedPhysicsWorld`.
   */
  public applyPlayerPushInput(
    physics: UnifiedPhysicsWorld,
    forwardInput: number, // -1 (reverse) .. +1 (forward)
    turnInput: number, // -1 (left) .. +1 (right)
    sprinting: boolean,
    dt: number,
  ): void {
    if (!this.playerAttached) return;
    const fwdX = Math.sin(this.body.yaw);
    const fwdZ = Math.cos(this.body.yaw);

    // Overloaded cart feels noticeably heavier and harder to steer cleanly!
    const overloadFactor = 1 + this.cargo.length * 0.14;
    const pushForceN = (sprinting ? 112 : 76) * forwardInput;
    if (Math.abs(forwardInput) > 0.02) {
      physics.applyForce(this.body, fwdX * pushForceN, 0, fwdZ * pushForceN, dt);
    }

    // Steering torque — slightly pulls toward worn front-right caster when overloaded at high speed!
    const speed = Math.hypot(this.body.velocity.x, this.body.velocity.z);
    const wornCasterDrift = this.cargo.length >= 3 && speed > 1.8 ? 0.95 : 0;
    const steerTorque = (-turnInput * 12.8) / overloadFactor + wornCasterDrift;
    if (Math.abs(steerTorque) > 0.01) {
      physics.applyTorqueY(this.body, steerTorque, dt);
    }
  }

  /**
   * Updates all 15 animation states, wheel rolling kinematics, front swivel casters,
   * wobble dynamics, floor vibration, and returns rolling/collision audio triggers.
   */
  public update(
    dt: number,
    elapsed: number,
    playerDistM: number,
    floorSurface: FloorSurfaceProperties,
  ): {
    rollingVolume01: number;
    rollingPitch: number;
    shouldEmitNoise: boolean;
    noiseLoudness: number;
  } {
    const fwdX = Math.sin(this.body.yaw);
    const fwdZ = Math.cos(this.body.yaw);
    const rightX = Math.cos(this.body.yaw);
    const rightZ = -Math.sin(this.body.yaw);

    const vFwd = this.body.velocity.x * fwdX + this.body.velocity.z * fwdZ;
    const vLat = this.body.velocity.x * rightX + this.body.velocity.z * rightZ;
    const speed = Math.hypot(this.body.velocity.x, this.body.velocity.z);
    const angSpeed = Math.abs(this.body.angularVelY);

    // 1. Authentic rolling wheel rotation driven by true linear displacement (ds = vFwd * dt)
    const dTheta = (vFwd * dt) / WHEEL_RADIUS;
    this.wheelAngleRad += dTheta;
    this.rig.frontLeftWheel.rotation.x = this.wheelAngleRad;
    this.rig.frontRightWheel.rotation.x = this.wheelAngleRad;
    this.rig.rearLeftWheel.rotation.x = this.wheelAngleRad;
    this.rig.rearRightWheel.rotation.x = this.wheelAngleRad;

    // 2. Authentic front swivel caster alignment with velocity + yaw rate + realistic wobble!
    let targetCasterYaw = this.frontCasterYawRad;
    if (speed > 0.08 || angSpeed > 0.06) {
      // Front wheels are at local +0.42m ahead of center, so yaw rate creates lateral velocity at front casters
      const frontLat = vLat + this.body.angularVelY * 0.42;
      targetCasterYaw = Math.atan2(frontLat, Math.max(-4, Math.min(4, vFwd)));
      // When reversing (vFwd < -0.1), swivel casters visibly whip around toward PI!
      if (vFwd < -0.12) {
        targetCasterYaw = Math.atan2(frontLat, vFwd);
      }
    }
    const casterDamp = speed > 0.25 ? 11.5 : 4.5;
    // Shortest-angle interpolation for caster swivel
    let diff = targetCasterYaw - this.frontCasterYawRad;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.frontCasterYawRad += diff * (1 - Math.exp(-casterDamp * dt));

    // Worn front-right caster develops authentic speed-dependent shimmy wobble!
    const speedWobbleTrigger = speed > 1.35 ? Math.min(1, (speed - 1.2) * 0.45 + this.cargo.length * 0.1) : 0;
    this.wobbleIntensity = THREE.MathUtils.damp(this.wobbleIntensity, speedWobbleTrigger, 5.0, dt);
    this.wobblePhase += dt * (14 + speed * 8);
    const wobbleAngle = Math.sin(this.wobblePhase) * 0.28 * this.wobbleIntensity;

    this.rig.frontLeftSwivel.rotation.y = this.frontCasterYawRad;
    this.rig.frontRightSwivel.rotation.y = this.frontCasterYawRad + wobbleAngle;

    // 3. Basket rattle vibration over uneven floor seams / steel grates + collision shake
    this.collisionPulse = Math.max(0, this.collisionPulse - dt * 2.8);
    const vibAmp =
      (speed * 0.0028 * floorSurface.vibrationAmp + this.collisionPulse * 0.018) *
      (1 + this.cargo.length * 0.08);
    this.rig.chassisGroup.position.y = Math.sin(elapsed * 46) * vibAmp;
    this.rig.chassisGroup.rotation.z =
      Math.cos(elapsed * 33) * vibAmp * 1.4 - this.body.angularVelY * 0.032;
    this.rig.chassisGroup.rotation.x =
      (vFwd - this.lastSpeedMps) * 0.025 + this.collisionPulse * Math.sin(elapsed * 60) * 0.05;

    // Child seat rattles gently with speed
    this.rig.childSeatPivot.rotation.x = Math.sin(elapsed * 22) * Math.min(0.12, speed * 0.025);

    // 4. Resolve exact 15-state Shopping Cart FSM
    if (this.grabTimerSec > 0) this.grabTimerSec = Math.max(0, this.grabTimerSec - dt);
    if (this.releaseTimerSec > 0) this.releaseTimerSec = Math.max(0, this.releaseTimerSec - dt);

    if (this.collisionPulse > 0.35) {
      this.state = 'collision';
    } else if (this.grabTimerSec > 0 && this.playerAttached) {
      this.state = 'handle_grab';
    } else if (this.releaseTimerSec > 0 && !this.playerAttached) {
      this.state = 'release';
    } else if (this.playerAttached) {
      if (vFwd < -0.18) {
        this.state = 'reverse';
      } else if (angSpeed > 0.55 && speed > 0.2) {
        this.state = 'turning';
      } else if (this.wobbleIntensity > 0.55 && speed > 2.2) {
        this.state = 'wheel_wobble';
      } else if (speed > 2.4) {
        this.state = 'fast_push';
      } else if (speed > 1.1) {
        this.state = 'normal_push';
      } else if (speed > 0.25) {
        this.state = this.lastSpeedMps < 0.25 ? 'start_push' : 'slow_push';
      } else if (this.lastSpeedMps > 0.3) {
        this.state = 'stopping';
      } else {
        this.state = 'interacting';
      }
    } else {
      if (speed > 0.16) {
        this.state = 'stopping';
      } else if (playerDistM < 2.6) {
        this.state = 'approaching';
      } else if (this.hasBeenUsed) {
        this.state = 'abandoned';
      } else {
        this.state = 'idle';
      }
    }

    this.lastSpeedMps = speed;

    // 5. Rolling audio & Predator acoustic alerting telemetry
    const rollingVolume01 = Math.min(1, (speed / 3.0) * floorSurface.noiseMul * (1 + this.cargo.length * 0.08));
    const rollingPitch = 0.78 + Math.min(0.65, speed * 0.18) + this.wobbleIntensity * 0.15;
    let shouldEmitNoise = false;
    if (speed > 0.55 && elapsed - this.lastRattleSoundSec > 0.75) {
      this.lastRattleSoundSec = elapsed;
      shouldEmitNoise = true;
    }

    return {
      rollingVolume01,
      rollingPitch,
      shouldEmitNoise,
      noiseLoudness: Math.min(0.95, 0.34 + rollingVolume01 * 0.52),
    };
  }

  public getTelemetry(floorMaterial: string, grabBlend01: number): ShoppingCartTelemetry {
    const speed = Math.hypot(this.body.velocity.x, this.body.velocity.z);
    return {
      id: this.id,
      state: this.state,
      speedMps: Number(speed.toFixed(2)),
      wheelAngleRad: Number(this.wheelAngleRad.toFixed(2)),
      frontCasterYawRad: Number(this.frontCasterYawRad.toFixed(2)),
      wobbleIntensity: Number(this.wobbleIntensity.toFixed(2)),
      cargoCount: this.cargo.length,
      totalMassKg: Number((this.body.massKg + this.body.extraCargoMassKg).toFixed(1)),
      playerAttached: this.playerAttached,
      grabBlend01: Number(grabBlend01.toFixed(2)),
      floorMaterial,
    };
  }
}
