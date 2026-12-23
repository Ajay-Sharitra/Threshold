import * as THREE from 'three';

type JoltApi = any;
type JoltBody = any;

interface JoltDebrisEntry {
  body: JoltBody;
  visual: THREE.Group;
}

/**
 * A small, bounded Jolt Physics scene for loose environmental debris.
 *
 * THRESHOLD's existing solver continues to own player movement, carts and
 * interactable props. Jolt is used here for ambient rigid-body clutter so the
 * game never runs two competing solvers on the same object.
 */
export class JoltDebrisSimulation {
  private readonly root = new THREE.Group();
  private readonly boxGeometry = new THREE.BoxGeometry(1, 1, 1);
  private readonly cylinderGeometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  private readonly woodMaterial = new THREE.MeshStandardMaterial({
    color: 0x584334,
    roughness: 0.94,
    metalness: 0.02,
  });
  private readonly darkMaterial = new THREE.MeshStandardMaterial({
    color: 0x171b1d,
    roughness: 0.78,
    metalness: 0.42,
  });
  private readonly steelMaterial = new THREE.MeshStandardMaterial({
    color: 0x676d70,
    roughness: 0.56,
    metalness: 0.72,
  });
  private readonly warningMaterial = new THREE.MeshStandardMaterial({
    color: 0x7b3022,
    roughness: 0.82,
    metalness: 0.08,
  });
  private readonly lightMaterial = new THREE.MeshBasicMaterial({
    color: 0x8c9b8e,
    toneMapped: false,
  });

  private Jolt: JoltApi | null = null;
  private physics: JoltApi | null = null;
  private bodyInterface: JoltApi | null = null;
  private initialization: Promise<void> | null = null;
  private readonly bodies: JoltDebrisEntry[] = [];
  private readonly staticBodies: JoltBody[] = [];
  private accumulator = 0;
  private activeCellX = Number.NaN;
  private activeCellZ = Number.NaN;
  private activeFloorY = Number.NaN;
  private ready = false;
  private disabled = false;
  private disposed = false;

  public constructor(parent: THREE.Object3D) {
    this.root.name = 'THRESHOLD_JOLT_ENVIRONMENTAL_DEBRIS';
    parent.add(this.root);
  }

  public update(frameDt: number, playerPos: THREE.Vector3, floorY: number): void {
    if (this.disposed || this.disabled) return;

    if (!this.ready) {
      if (!this.initialization) {
        this.initialization = this.initialize();
      }
      return;
    }

    const cellX = Math.round(playerPos.x / 8);
    const cellZ = Math.round(playerPos.z / 8);
    if (
      cellX !== this.activeCellX ||
      cellZ !== this.activeCellZ ||
      !Number.isFinite(this.activeFloorY) ||
      Math.abs(floorY - this.activeFloorY) > 0.72
    ) {
      this.rebuildCell(cellX, cellZ, floorY);
    }

    this.accumulator += THREE.MathUtils.clamp(frameDt, 0, 0.05);
    let steps = 0;
    while (this.accumulator >= 1 / 60 && steps < 3) {
      this.physics?.Step(1 / 60, 1);
      this.accumulator -= 1 / 60;
      steps++;
    }
    if (steps === 3) this.accumulator = Math.min(this.accumulator, 1 / 60);

    for (const entry of this.bodies) {
      const p = entry.body.GetPosition();
      const q = entry.body.GetRotation();
      entry.visual.position.set(p.GetX(), p.GetY(), p.GetZ());
      entry.visual.quaternion.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
    }
  }

  private async initialize(): Promise<void> {
    try {
      const pkg = await import('jolt-physics');
      const initializeJolt = pkg.default as unknown as () => Promise<JoltApi>;
      const Jolt: JoltApi = await initializeJolt();
      if (this.disposed) return;

      // One collision layer is sufficient for this isolated, bounded debris scene.
      const objectFilter = new Jolt.ObjectLayerPairFilterTable(1);
      objectFilter.EnableCollision(0, 0);

      const broadPhaseLayer = new Jolt.BroadPhaseLayer(0);
      const broadPhaseInterface = new Jolt.BroadPhaseLayerInterfaceTable(1, 1);
      broadPhaseInterface.MapObjectToBroadPhaseLayer(0, broadPhaseLayer);
      Jolt.destroy(broadPhaseLayer);

      const broadPhaseFilter = new Jolt.ObjectVsBroadPhaseLayerFilterTable(
        broadPhaseInterface,
        1,
        objectFilter,
        1,
      );
      const settings = new Jolt.JoltSettings();
      settings.mObjectLayerPairFilter = objectFilter;
      settings.mBroadPhaseLayerInterface = broadPhaseInterface;
      settings.mObjectVsBroadPhaseLayerFilter = broadPhaseFilter;

      const physics = new Jolt.JoltInterface(settings);
      Jolt.destroy(settings);

      this.Jolt = Jolt;
      this.physics = physics;
      this.bodyInterface = physics.GetPhysicsSystem().GetBodyInterface();
      this.ready = true;
      console.info('[THRESHOLD JOLT] WASM rigid-body simulation online.');
    } catch (error) {
      this.disabled = true;
      console.warn('[THRESHOLD JOLT] Physics module unavailable; ambient debris is disabled.', error);
    }
  }

  private createBoxBody(
    halfExtents: [number, number, number],
    position: [number, number, number],
    motionType: number,
    restitution: number,
    friction: number,
  ): JoltBody {
    const Jolt = this.Jolt!;
    const half = new Jolt.Vec3(halfExtents[0], halfExtents[1], halfExtents[2]);
    const shapeSettings = new Jolt.BoxShapeSettings(half, 0.035, null);
    Jolt.destroy(half);

    const shapeResult = shapeSettings.Create();
    const shape = shapeResult.Get();
    shape.AddRef();
    shapeResult.Clear();
    Jolt.destroy(shapeSettings);

    const bodyPosition = new Jolt.RVec3(position[0], position[1], position[2]);
    const bodyRotation = new Jolt.Quat(0, 0, 0, 1);
    const creationSettings = new Jolt.BodyCreationSettings(
      shape,
      bodyPosition,
      bodyRotation,
      motionType,
      0,
    );
    shape.Release();
    Jolt.destroy(bodyPosition);
    Jolt.destroy(bodyRotation);
    creationSettings.mRestitution = restitution;
    creationSettings.mFriction = friction;

    const body = this.bodyInterface!.CreateBody(creationSettings);
    Jolt.destroy(creationSettings);
    const activation =
      motionType === Jolt.EMotionType_Dynamic
        ? Jolt.EActivation_Activate
        : Jolt.EActivation_DontActivate;
    this.bodyInterface!.AddBody(body.GetID(), activation);
    return body;
  }

  private addDynamicDebris(
    name: string,
    halfExtents: [number, number, number],
    position: [number, number, number],
    visual: THREE.Group,
    restitution = 0.12,
  ): void {
    const Jolt = this.Jolt!;
    const body = this.createBoxBody(
      halfExtents,
      position,
      Jolt.EMotionType_Dynamic,
      restitution,
      0.72,
    );
    visual.name = name;
    visual.position.set(position[0], position[1], position[2]);
    this.root.add(visual);
    this.bodies.push({ body, visual });
  }

  private makeCrate(): THREE.Group {
    const group = new THREE.Group();
    const body = new THREE.Mesh(this.boxGeometry, this.woodMaterial);
    body.scale.set(0.82, 0.56, 0.68);
    group.add(body);

    for (const x of [-0.25, 0.25]) {
      const strap = new THREE.Mesh(this.boxGeometry, this.darkMaterial);
      strap.scale.set(0.045, 0.575, 0.695);
      strap.position.x = x;
      group.add(strap);
    }
    const label = new THREE.Mesh(this.boxGeometry, this.warningMaterial);
    label.scale.set(0.2, 0.12, 0.012);
    label.position.set(0, 0.03, 0.345);
    group.add(label);
    return group;
  }

  private makeCanister(): THREE.Group {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(this.cylinderGeometry, this.steelMaterial);
    shell.scale.set(0.34, 0.7, 0.34);
    group.add(shell);
    for (const y of [-0.22, 0.22]) {
      const band = new THREE.Mesh(this.cylinderGeometry, this.darkMaterial);
      band.scale.set(0.355, 0.045, 0.355);
      band.position.y = y;
      group.add(band);
    }
    const valve = new THREE.Mesh(this.boxGeometry, this.warningMaterial);
    valve.scale.set(0.12, 0.1, 0.12);
    valve.position.y = 0.39;
    group.add(valve);
    return group;
  }

  private makeBrokenPanel(): THREE.Group {
    const group = new THREE.Group();
    const housing = new THREE.Mesh(this.boxGeometry, this.darkMaterial);
    housing.scale.set(0.92, 0.14, 0.62);
    group.add(housing);
    const diffuser = new THREE.Mesh(this.boxGeometry, this.lightMaterial);
    diffuser.scale.set(0.72, 0.018, 0.44);
    diffuser.position.y = 0.085;
    group.add(diffuser);
    const brokenEnd = new THREE.Mesh(this.boxGeometry, this.warningMaterial);
    brokenEnd.scale.set(0.12, 0.025, 0.44);
    brokenEnd.position.set(0.39, 0.09, 0);
    group.add(brokenEnd);
    return group;
  }

  private makePipeSection(): THREE.Group {
    const group = new THREE.Group();
    const pipe = new THREE.Mesh(this.cylinderGeometry, this.steelMaterial);
    pipe.rotation.x = Math.PI / 2;
    pipe.scale.set(0.13, 1.1, 0.13);
    group.add(pipe);
    const collar = new THREE.Mesh(this.cylinderGeometry, this.darkMaterial);
    collar.rotation.x = Math.PI / 2;
    collar.scale.set(0.17, 0.09, 0.17);
    collar.position.z = 0.28;
    group.add(collar);
    return group;
  }

  private makeEquipmentCase(): THREE.Group {
    const group = new THREE.Group();
    const shell = new THREE.Mesh(this.boxGeometry, this.darkMaterial);
    shell.scale.set(0.64, 0.54, 0.46);
    group.add(shell);
    const front = new THREE.Mesh(this.boxGeometry, this.steelMaterial);
    front.scale.set(0.38, 0.25, 0.025);
    front.position.set(0, 0.04, 0.24);
    group.add(front);
    const indicator = new THREE.Mesh(this.boxGeometry, this.warningMaterial);
    indicator.scale.set(0.1, 0.035, 0.016);
    indicator.position.set(-0.18, 0.05, 0.27);
    group.add(indicator);
    return group;
  }

  private rebuildCell(cellX: number, cellZ: number, floorY: number): void {
    this.clearBodies();
    this.activeCellX = cellX;
    this.activeCellZ = cellZ;
    this.activeFloorY = floorY;

    const centerX = cellX * 8;
    const centerZ = cellZ * 8;
    const Jolt = this.Jolt!;
    const floorBody = this.createBoxBody(
      [3.88, 0.14, 3.88],
      [centerX, floorY - 0.14, centerZ],
      Jolt.EMotionType_Static,
      0,
      0.9,
    );
    this.staticBodies.push(floorBody);

    // Objects are deliberately placed around the room perimeter, leaving the
    // central traversal lane clear. Their motion and impacts are solved by Jolt.
    this.addDynamicDebris(
      'jolt-debris-crate',
      [0.41, 0.28, 0.34],
      [centerX - 2.45, floorY + 1.12, centerZ - 2.2],
      this.makeCrate(),
      0.08,
    );
    this.addDynamicDebris(
      'jolt-debris-canister',
      [0.18, 0.36, 0.18],
      [centerX + 2.55, floorY + 1.05, centerZ - 2.1],
      this.makeCanister(),
      0.2,
    );
    this.addDynamicDebris(
      'jolt-debris-light-panel',
      [0.46, 0.07, 0.31],
      [centerX - 2.45, floorY + 1.35, centerZ + 2.35],
      this.makeBrokenPanel(),
      0.1,
    );
    this.addDynamicDebris(
      'jolt-debris-pipe',
      [0.55, 0.08, 0.08],
      [centerX + 2.45, floorY + 0.92, centerZ + 2.25],
      this.makePipeSection(),
      0.24,
    );
    this.addDynamicDebris(
      'jolt-debris-equipment-case',
      [0.32, 0.27, 0.23],
      [centerX + 0.5, floorY + 1.55, centerZ - 3.15],
      this.makeEquipmentCase(),
      0.08,
    );
  }

  private clearBodies(): void {
    if (!this.bodyInterface || !this.Jolt) return;
    for (const entry of this.bodies) {
      this.bodyInterface.RemoveBody(entry.body.GetID());
      this.bodyInterface.DestroyBody(entry.body.GetID());
      this.root.remove(entry.visual);
    }
    for (const body of this.staticBodies) {
      this.bodyInterface.RemoveBody(body.GetID());
      this.bodyInterface.DestroyBody(body.GetID());
    }
    this.bodies.length = 0;
    this.staticBodies.length = 0;
    this.accumulator = 0;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clearBodies();
    this.root.removeFromParent();
    this.boxGeometry.dispose();
    this.cylinderGeometry.dispose();
    this.woodMaterial.dispose();
    this.darkMaterial.dispose();
    this.steelMaterial.dispose();
    this.warningMaterial.dispose();
    this.lightMaterial.dispose();
    if (this.physics && this.Jolt) {
      this.Jolt.destroy(this.physics);
    }
    this.physics = null;
    this.bodyInterface = null;
    this.Jolt = null;
  }
}
