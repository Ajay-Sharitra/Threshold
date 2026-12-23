import assert from 'node:assert/strict';
import initJolt from 'jolt-physics';

const Jolt = await initJolt();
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
const bodyInterface = physics.GetPhysicsSystem().GetBodyInterface();

function createBox(halfExtents, position, motionType) {
  const half = new Jolt.Vec3(...halfExtents);
  const shapeSettings = new Jolt.BoxShapeSettings(half, 0.035, null);
  Jolt.destroy(half);
  const result = shapeSettings.Create();
  const shape = result.Get();
  shape.AddRef();
  result.Clear();
  Jolt.destroy(shapeSettings);

  const bodyPosition = new Jolt.RVec3(...position);
  const bodyRotation = new Jolt.Quat(0, 0, 0, 1);
  const bodySettings = new Jolt.BodyCreationSettings(
    shape,
    bodyPosition,
    bodyRotation,
    motionType,
    0,
  );
  shape.Release();
  Jolt.destroy(bodyPosition);
  Jolt.destroy(bodyRotation);

  bodySettings.mFriction = 0.72;
  bodySettings.mRestitution = 0.08;
  const body = bodyInterface.CreateBody(bodySettings);
  Jolt.destroy(bodySettings);
  bodyInterface.AddBody(
    body.GetID(),
    motionType === Jolt.EMotionType_Dynamic
      ? Jolt.EActivation_Activate
      : Jolt.EActivation_DontActivate,
  );
  return body;
}

let floor;
let box;
try {
  floor = createBox([4, 0.25, 4], [0, -0.25, 0], Jolt.EMotionType_Static);
  box = createBox([0.25, 0.25, 0.25], [0, 2.25, 0], Jolt.EMotionType_Dynamic);

  for (let frame = 0; frame < 120; frame++) {
    physics.Step(1 / 60, 1);
  }

  const settledY = box.GetPosition().GetY();
  assert.ok(Number.isFinite(settledY), 'Jolt must return a finite body transform');
  assert.ok(settledY < 1.25, `Dynamic body did not fall under gravity (y=${settledY})`);
  assert.ok(settledY > 0.05, `Dynamic body passed through the static floor (y=${settledY})`);
  console.log(`[THRESHOLD JOLT VALIDATION] PASS · dynamic body settled at y=${settledY.toFixed(3)}`);
} finally {
  for (const body of [box, floor]) {
    if (body) {
      bodyInterface.RemoveBody(body.GetID());
      bodyInterface.DestroyBody(body.GetID());
    }
  }
  Jolt.destroy(physics);
}
