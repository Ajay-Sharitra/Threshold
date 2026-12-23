import * as THREE from 'three';
import { BiomeType, SynthesizedLevelBlueprint } from './types';
import { MaterialLibrary } from './textures';
import { SeededRandom } from './prng';
import type { ChapterObjectiveMechanic } from './gameCampaign';

export interface PropGeometryCache {
  box: THREE.BoxGeometry;
  plane: THREE.PlaneGeometry;
  cyl8: THREE.CylinderGeometry;
  cyl12: THREE.CylinderGeometry;
  cone: THREE.ConeGeometry;
  sphere: THREE.SphereGeometry;
  torus: THREE.TorusGeometry;
  dispose: () => void;
}

export function createPropGeometryCache(): PropGeometryCache {
  const box = new THREE.BoxGeometry(1, 1, 1);
  const plane = new THREE.PlaneGeometry(1, 1);
  const cyl8 = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const cyl12 = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  const cone = new THREE.ConeGeometry(0.5, 1, 8);
  const sphere = new THREE.SphereGeometry(0.5, 12, 10);
  const torus = new THREE.TorusGeometry(0.5, 0.06, 6, 16);
  return {
    box,
    plane,
    cyl8,
    cyl12,
    cone,
    sphere,
    torus,
    dispose: () => {
      box.dispose();
      plane.dispose();
      cyl8.dispose();
      cyl12.dispose();
      cone.dispose();
      sphere.dispose();
      torus.dispose();
    },
  };
}

function addContactShadow(
  group: THREE.Group,
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  sx: number,
  sz: number,
  y = 0.012,
): void {
  const shadow = new THREE.Mesh(geo.plane, mats.aoContactShadow);
  shadow.rotation.x = -Math.PI * 0.5;
  shadow.scale.set(sx, sz, 1);
  shadow.position.y = y;
  group.add(shadow);
}

/**
 * 3D Recessed Fluorescent Troffer with aluminum frame and parabolic cross-baffles.
 */
export function buildFluorescentTroffer(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  diffuserMat: THREE.MeshStandardMaterial,
  width: number,
  length: number,
  suspensionDrop = 0,
): THREE.Group {
  const group = new THREE.Group();
  const frameT = 0.06;
  const frameH = 0.05;

  // If hanging in a tall Mall skylight bay, connect cleanly to ceiling with twin steel suspension rods!
  if (suspensionDrop > 0.05) {
    for (const sz of [-length * 0.36, length * 0.36]) {
      const rod = new THREE.Mesh(geo.cyl8, mats.darkSteel);
      rod.scale.set(0.028, suspensionDrop, 0.028);
      rod.position.set(0, suspensionDrop * 0.5, sz);
      group.add(rod);
    }
  }

  for (const sz of [-length * 0.5, length * 0.5]) {
    const bar = new THREE.Mesh(geo.box, mats.brushedAluminum);
    bar.scale.set(width + frameT, frameH, frameT);
    bar.position.set(0, -frameH * 0.5, sz);
    group.add(bar);
  }
  for (const sx of [-width * 0.5, width * 0.5]) {
    const bar = new THREE.Mesh(geo.box, mats.brushedAluminum);
    bar.scale.set(frameT, frameH, length);
    bar.position.set(sx, -frameH * 0.5, 0);
    group.add(bar);
  }

  const diffuser = new THREE.Mesh(geo.plane, diffuserMat);
  diffuser.rotation.x = Math.PI * 0.5;
  diffuser.scale.set(width - 0.04, length - 0.04, 1);
  diffuser.position.y = -0.022;
  group.add(diffuser);

  for (let i = 1; i <= 3; i++) {
    const fin = new THREE.Mesh(geo.box, mats.brushedAluminum);
    fin.scale.set(width - 0.06, 0.03, 0.018);
    fin.position.set(0, -0.036, (i / 4 - 0.5) * length);
    group.add(fin);
  }
  return group;
}

/**
 * Fully CLOSED 3D Architectural Threshold Portal Door with real hinged swing animation!
 * Starts completely flush and shut (doorPivot.rotation.y = 0). When opened via [SPACE],
 * the solid 6-panel door smoothly swings open revealing a dim vestibule of the destination world
 * (Poolrooms tiles, Night School, Domestic House, Mall, Parking, or Backrooms) right behind it!
 */
export function buildThresholdPortalDoor(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  targetBiome: BiomeType,
  corrupted: boolean,
  residentialStyle = false,
): THREE.Group {
  const group = new THREE.Group();

  const frameMat = residentialStyle ? mats.houseTrimWhite : mats.darkSteel;

  // Molded architectural door jambs, header lintel, and grounded threshold sill plate
  for (const sx of [-0.62, 0.62]) {
    const jamb = new THREE.Mesh(geo.box, frameMat);
    jamb.scale.set(0.11, 2.34, 0.22);
    jamb.position.set(sx, 1.17, 0.1);
    jamb.castShadow = true;
    jamb.receiveShadow = true;
    group.add(jamb);
  }
  const topBar = new THREE.Mesh(geo.box, frameMat);
  topBar.scale.set(1.36, 0.12, 0.23);
  topBar.position.set(0, 2.34, 0.1);
  group.add(topBar);

  const sill = new THREE.Mesh(geo.box, mats.darkSteel);
  sill.scale.set(1.24, 0.028, 0.24);
  sill.position.set(0, 0.014, 0.1);
  group.add(sill);

  // Destination world preview backdrop sitting flush behind the closed door (revealed when opened!)
  const destMatMap: Record<BiomeType, THREE.Material> = {
    poolrooms: mats.poolBrickCream,
    backrooms: mats.hallwayWall,
    mall: mats.mallWallPlaster,
    school: mats.schoolOrangeStripeWall,
    arcade: mats.arcadeTwoToneWall,
    library: mats.libraryBookshelf,
    playrooms: mats.playroomSkyMural,
    supermarket: mats.supermarketWall,
    emerald: mats.glassBlockRainbow,
    house: mats.houseWallpaper,
    neural: mats.emeraldDarkWall,
    hospital: mats.poolTileWhite,
    metro: mats.parkingConcreteWall,
    airport: mats.mallWallPlaster,
    industrial: mats.parkingConcreteWall,
    hotel: mats.houseWallpaper,
    bunker: mats.parkingConcreteWall,
    office: mats.hallwayWall,
    cavern: mats.darkInterior,
    apartments: mats.houseBedroomWall,
    fracture: mats.emeraldDarkWall,
    research: mats.poolTileWhite,
    parking: mats.parkingConcreteWall,
    water_treatment: mats.poolBrickCream,
    warehouse: mats.parkingConcreteWall,
    theme_park: mats.arcadeTwoToneWall,
  };
  const destTintMap: Record<BiomeType, number> = {
    poolrooms: 0x5ab8b8,
    backrooms: 0xb89c54,
    mall: 0x72a4d8,
    school: 0xd48a54,
    arcade: 0x489c6a,
    library: 0xdcc47c,
    playrooms: 0x6ac4e8,
    supermarket: 0xdcc068,
    emerald: 0x22ff7a,
    house: 0x946a45,
    neural: 0x9c74ff,
    hospital: 0x8be2d0,
    metro: 0xe6a12e,
    airport: 0x63b4ff,
    industrial: 0xff8a24,
    hotel: 0xd9a84e,
    bunker: 0xd94e34,
    office: 0x99d9c2,
    cavern: 0x5dc9d9,
    apartments: 0xdcb46b,
    fracture: 0xc27aff,
    research: 0x6ef0ff,
    parking: 0xe8b861,
    water_treatment: 0x5ce0d8,
    warehouse: 0xf29f4b,
    theme_park: 0xff6ea8,
  };

  // Recessed interior reveal plane (actual texture of the other dimension + dim atmospheric light strip)
  const backdrop = new THREE.Mesh(geo.plane, destMatMap[targetBiome]);
  backdrop.scale.set(1.14, 2.24, 1);
  backdrop.position.set(0, 1.15, 0.03);
  group.add(backdrop);

  const mistMat = mats.createFluorescentMaterial(destTintMap[targetBiome], 0.42);
  mistMat.transparent = true;
  mistMat.opacity = 0.48;
  const mistVeil = new THREE.Mesh(geo.plane, mistMat);
  mistVeil.scale.set(1.12, 2.22, 1);
  mistVeil.position.set(0, 1.15, 0.055);
  group.add(mistVeil);
  group.userData.disposableMat = mistMat;
  group.userData.backdropMesh = backdrop;
  group.userData.mistMat = mistMat;

  // Hinged door pivot at left jamb (x = -0.56, z = 0.14) — starts 100% CLOSED (rotation.y = 0)!
  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.56, 0, 0.14);

  const leaf = new THREE.Mesh(geo.box, mats.doorWoodPanel);
  leaf.scale.set(1.12, 2.24, 0.065);
  leaf.position.set(0.56, 1.14, 0);
  leaf.castShadow = true;
  leaf.receiveShadow = true;
  doorPivot.add(leaf);

  // Brass lever handle + escutcheon lock plate on the right side of the closed door
  const plate = new THREE.Mesh(geo.box, mats.brassHardware);
  plate.scale.set(0.055, 0.2, 0.02);
  plate.position.set(0.98, 1.04, 0.04);
  doorPivot.add(plate);

  const handle = new THREE.Mesh(geo.box, mats.brassHardware);
  handle.scale.set(0.14, 0.028, 0.06);
  handle.position.set(0.93, 1.02, 0.075);
  doorPivot.add(handle);

  // 3 metal hinge barrels along left pivot edge
  for (const hy of [0.35, 1.15, 1.95]) {
    const hinge = new THREE.Mesh(geo.cyl8, mats.brassHardware);
    hinge.scale.set(0.024, 0.1, 0.024);
    hinge.position.set(0.005, hy, 0.036);
    doorPivot.add(hinge);
  }

  group.add(doorPivot);
  group.userData.doorPivot = doorPivot;

  // Subtle brass nameplate or corrupted warning sign above non-residential doors
  if (corrupted) {
    const sign = new THREE.Mesh(geo.box, mats.corruptedSigns[0]);
    sign.scale.set(0.84, 0.28, 0.08);
    sign.position.set(0, 2.6, 0.12);
    group.add(sign);
  } else if (!residentialStyle) {
    const sign = new THREE.Mesh(geo.box, mats.exitSignGreen);
    sign.scale.set(0.74, 0.24, 0.08);
    sign.position.set(0, 2.58, 0.12);
    group.add(sign);
  }

  return group;
}

/**
 * Faceless Pale Porcelain Mannequin whose head tracks the player when out of direct gaze!
 */
export function buildCreepyMannequin(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  rng?: SeededRandom,
): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 0.85, 0.85);

  const stand = new THREE.Mesh(geo.cyl12, mats.darkSteel);
  stand.scale.set(0.46, 0.04, 0.46);
  stand.position.y = 0.02;
  group.add(stand);

  for (const lx of [-0.11, 0.11]) {
    const leg = new THREE.Mesh(geo.cyl8, mats.mannequinPorcelain);
    leg.scale.set(0.11, 0.88, 0.11);
    leg.position.set(lx, 0.46, 0);
    leg.castShadow = true;
    group.add(leg);
  }

  const torso = new THREE.Mesh(geo.cyl8, mats.mannequinPorcelain);
  torso.scale.set(0.36, 0.62, 0.22);
  torso.position.y = 1.2;
  torso.castShadow = true;
  group.add(torso);

  const armTiltL = rng ? rng.range(0.05, 0.35) : 0.12;
  const armTiltR = rng ? rng.range(-0.35, -0.05) : -0.14;
  for (const [ax, rz] of [[-0.24, armTiltL], [0.24, armTiltR]] as const) {
    const arm = new THREE.Mesh(geo.cyl8, mats.mannequinPorcelain);
    arm.scale.set(0.08, 0.66, 0.08);
    arm.position.set(ax, 1.15, 0.03);
    arm.rotation.z = rz;
    group.add(arm);
  }

  // Head pivot allows real-time creepy tracking toward the viewer
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.66, 0);
  const head = new THREE.Mesh(geo.sphere, mats.mannequinPorcelain);
  head.scale.set(0.21, 0.27, 0.22);
  head.rotation.z = rng ? rng.range(-0.22, 0.22) : 0.12;
  headPivot.add(head);
  group.add(headPivot);

  group.userData.headPivot = headPivot;
  return group;
}

/**
 * Walkable Sloped 3D Escalator connecting Mall Floor 1 (y=0) to Floor 2 Mezzanine (y=4.5m).
 * Oriented ascending along -Z in local coordinates (from z=+2.8 at y=0 to z=-2.8 at y=4.5).
 */
export function buildWalkableEscalator(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  const run = 5.4;
  const rise = 4.5;
  const stepCount = 16;

  const slopeAngle = -Math.atan2(rise, run);
  const slopeLen = Math.hypot(run, rise);

  const chassis = new THREE.Mesh(geo.box, mats.darkSteel);
  chassis.scale.set(1.7, 0.45, slopeLen);
  chassis.position.set(0, rise * 0.5 - 0.2, 0);
  chassis.rotation.x = slopeAngle;
  chassis.castShadow = true;
  group.add(chassis);

  // Solid grounded vertical structural columns under upper end & mid-span so escalator never floats!
  for (const [sz, sh] of [[-2.5, rise - 0.22], [-0.8, rise * 0.62]] as const) {
    for (const sx of [-0.72, 0.72]) {
      const col = new THREE.Mesh(geo.box, mats.mallFascia);
      col.scale.set(0.24, sh, 0.24);
      col.position.set(sx, sh * 0.5, sz);
      col.castShadow = true;
      col.receiveShadow = true;
      group.add(col);
    }
  }

  for (let i = 0; i < stepCount; i++) {
    const frac = i / (stepCount - 1);
    const step = new THREE.Mesh(geo.box, mats.escalatorStep);
    step.scale.set(1.38, 0.18, 0.38);
    step.position.set(0, 0.12 + frac * (rise - 0.16), run * 0.5 - frac * run);
    step.receiveShadow = true;
    group.add(step);
  }

  for (const sx of [-0.8, 0.8]) {
    const glass = new THREE.Mesh(geo.box, mats.storefrontGlass);
    glass.scale.set(0.05, 0.92, slopeLen + 0.2);
    glass.position.set(sx, rise * 0.5 + 0.52, 0);
    glass.rotation.x = slopeAngle;
    group.add(glass);

    const rail = new THREE.Mesh(geo.box, mats.darkSteel);
    rail.scale.set(0.11, 0.08, slopeLen + 0.3);
    rail.position.set(sx, rise * 0.5 + 0.98, 0);
    rail.rotation.x = slopeAngle;
    group.add(rail);
  }

  return group;
}

/**
 * Poolrooms Stainless Steel Pool Ladder + Dark Sunken Drain Grate.
 */
export function buildPoolLadder(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  for (const sx of [-0.28, 0.28]) {
    const rail = new THREE.Mesh(geo.cyl8, mats.brushedAluminum);
    rail.scale.set(0.045, 2.2, 0.045);
    rail.position.set(sx, 1.1, 0.18);
    group.add(rail);

    const arch = new THREE.Mesh(geo.cyl8, mats.brushedAluminum);
    arch.scale.set(0.045, 0.36, 0.045);
    arch.rotation.x = Math.PI * 0.5;
    arch.position.set(sx, 2.18, 0.04);
    group.add(arch);
  }
  for (let y = 0.4; y <= 1.75; y += 0.34) {
    const rung = new THREE.Mesh(geo.box, mats.brushedAluminum);
    rung.scale.set(0.56, 0.04, 0.08);
    rung.position.set(0, y, 0.18);
    group.add(rung);
  }
  return group;
}

/**
 * Abandoned School Steel Locker Bank (one locker cracked ajar with dark void / eyes when corrupted).
 */
export function buildSchoolLockers(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  corrupted: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const count = 4;
  for (let i = 0; i < count; i++) {
    const lx = (i - 1.5) * 0.54;
    const body = new THREE.Mesh(geo.box, mats.lockerMetal);
    body.scale.set(0.5, 1.98, 0.44);
    body.position.set(lx, 0.99, 0.24);
    body.castShadow = true;
    group.add(body);

    // Dark interior recess on locker #2 which sits creepily ajar
    if (i === 2) {
      const recess = new THREE.Mesh(geo.plane, mats.darkInterior);
      recess.scale.set(0.42, 1.84, 1);
      recess.position.set(lx, 0.99, 0.468);
      group.add(recess);

      const ajarDoor = new THREE.Mesh(geo.box, mats.lockerMetal);
      ajarDoor.scale.set(0.46, 1.9, 0.04);
      ajarDoor.position.set(lx - 0.14, 0.99, 0.62);
      ajarDoor.rotation.y = -0.68;
      group.add(ajarDoor);

      if (corrupted) {
        // Faint pinprick eyes staring out from inside the dark cracked locker!
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffe8c2 });
        for (const ex of [-0.04, 0.04]) {
          const eye = new THREE.Mesh(geo.sphere, eyeMat);
          eye.scale.set(0.024, 0.018, 0.018);
          eye.position.set(lx + ex, 1.48, 0.48);
          group.add(eye);
        }
        group.userData.disposableMat = eyeMat;
      }
    } else {
      const handle = new THREE.Mesh(geo.box, mats.brushedAluminum);
      handle.scale.set(0.04, 0.16, 0.04);
      handle.position.set(lx + 0.16, 1.05, 0.48);
      group.add(handle);
    }
  }
  return group;
}

/**
 * Abandoned School Classroom Desk + Chair (or Impossible Stacked Chairs when corrupted!).
 */
export function buildSchoolDeskCluster(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  stackedHorror: boolean,
): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 1.4, 1.2);

  const deskTop = new THREE.Mesh(geo.box, mats.warmWood);
  deskTop.scale.set(0.92, 0.05, 0.62);
  deskTop.position.set(0, 0.74, 0);
  deskTop.castShadow = true;
  group.add(deskTop);

  for (const lx of [-0.4, 0.4]) {
    for (const lz of [-0.24, 0.24]) {
      const leg = new THREE.Mesh(geo.cyl8, mats.darkSteel);
      leg.scale.set(0.035, 0.74, 0.035);
      leg.position.set(lx, 0.37, lz);
      group.add(leg);
    }
  }

  // Add 1 normal chair, or an unnaturally balanced 3-chair horror tower on revisits!
  const chairCount = stackedHorror ? 3 : 1;
  for (let c = 0; c < chairCount; c++) {
    const chair = new THREE.Group();
    chair.position.set(c === 0 ? 0 : 0.05 * c, c === 0 ? 0 : 0.76 + (c - 1) * 0.56, c === 0 ? 0.52 : 0);
    chair.rotation.y = c * 0.42;
    if (c > 0) chair.rotation.z = (c % 2 === 0 ? 1 : -1) * 0.14;

    const seat = new THREE.Mesh(geo.box, mats.warmWood);
    seat.scale.set(0.46, 0.04, 0.46);
    seat.position.y = 0.44;
    chair.add(seat);

    const back = new THREE.Mesh(geo.box, mats.warmWood);
    back.scale.set(0.46, 0.44, 0.04);
    back.position.set(0, 0.68, 0.21);
    chair.add(back);

    for (const lx of [-0.19, 0.19]) {
      for (const lz of [-0.19, 0.19]) {
        const leg = new THREE.Mesh(geo.cyl8, mats.darkSteel);
        leg.scale.set(0.03, 0.44, 0.03);
        leg.position.set(lx, 0.22, lz);
        chair.add(leg);
      }
    }
    group.add(chair);
  }

  return group;
}

/**
 * Endless House Buzzing 1990s CRT Television on wooden console casting cold static light.
 */
export function buildCrtTelevision(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 1.15, 0.85);

  const stand = new THREE.Mesh(geo.box, mats.warmWood);
  stand.scale.set(0.96, 0.56, 0.58);
  stand.position.y = 0.28;
  stand.castShadow = true;
  group.add(stand);

  const casing = new THREE.Mesh(geo.box, mats.darkSteel);
  casing.scale.set(0.76, 0.64, 0.56);
  casing.position.set(0, 0.88, 0);
  casing.castShadow = true;
  group.add(casing);

  const screen = new THREE.Mesh(geo.plane, mats.crtStaticScreen);
  screen.scale.set(0.58, 0.44, 1);
  screen.position.set(-0.04, 0.88, 0.288);
  group.add(screen);

  // Rabbit-ear antennas
  for (const s of [-1, 1]) {
    const ant = new THREE.Mesh(geo.cyl8, mats.brushedAluminum);
    ant.scale.set(0.014, 0.55, 0.014);
    ant.position.set(s * 0.14, 1.42, -0.05);
    ant.rotation.z = s * -0.45;
    group.add(ant);
  }
  return group;
}

/**
 * Vintage Standing Floor Lamp for Endless House interiors.
 */
export function buildFloorLamp(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 0.55, 0.55);

  const base = new THREE.Mesh(geo.cyl12, mats.darkSteel);
  base.scale.set(0.36, 0.05, 0.36);
  base.position.y = 0.025;
  group.add(base);

  const pole = new THREE.Mesh(geo.cyl8, mats.brushedAluminum);
  pole.scale.set(0.035, 1.55, 0.035);
  pole.position.y = 0.8;
  group.add(pole);

  const shadeMat = mats.createFluorescentMaterial(0xffd294, 0.9);
  const shade = new THREE.Mesh(geo.cone, shadeMat);
  shade.scale.set(0.48, 0.36, 0.48);
  shade.position.y = 1.66;
  group.add(shade);
  group.userData.disposableMat = shadeMat;

  return group;
}

/**
 * Parking Garage Concrete Wheel Stop Bumper + Bollard.
 */
export function buildParkingBumper(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 2.2, 0.55);

  const stop = new THREE.Mesh(geo.box, mats.parkingPillar);
  stop.scale.set(1.95, 0.18, 0.26);
  stop.position.y = 0.09;
  stop.castShadow = true;
  group.add(stop);

  const stripe = new THREE.Mesh(geo.box, mats.hazardStripe);
  stripe.scale.set(1.97, 0.05, 0.27);
  stripe.position.y = 0.16;
  group.add(stripe);

  return group;
}

export function buildMallFountain(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 3.8, 3.8);

  const outer = new THREE.Mesh(geo.cyl8, mats.mallColumn);
  outer.scale.set(3.2, 0.52, 3.2);
  outer.position.y = 0.26;
  outer.castShadow = true;
  outer.receiveShadow = true;
  group.add(outer);

  const coping = new THREE.Mesh(geo.cyl8, mats.mallAccentTeal);
  coping.scale.set(3.38, 0.1, 3.38);
  coping.position.y = 0.55;
  group.add(coping);

  const water = new THREE.Mesh(geo.cyl8, mats.fountainWater);
  water.scale.set(2.86, 0.04, 2.86);
  water.position.y = 0.48;
  group.add(water);

  const stem = new THREE.Mesh(geo.cyl12, mats.mallColumn);
  stem.scale.set(0.65, 1.15, 0.65);
  stem.position.y = 0.92;
  group.add(stem);

  const bowl = new THREE.Mesh(geo.cyl12, mats.mallAccentRose);
  bowl.scale.set(1.35, 0.2, 1.35);
  bowl.position.y = 1.48;
  group.add(bowl);

  return group;
}

export function buildMallPlanter(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  rng: SeededRandom,
): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 2.6, 2.6);

  const base = new THREE.Mesh(geo.cyl8, mats.mallColumn);
  base.scale.set(2.0, 0.62, 2.0);
  base.position.y = 0.31;
  base.castShadow = true;
  group.add(base);

  const rim = new THREE.Mesh(geo.cyl8, rng.chance(0.5) ? mats.mallAccentTeal : mats.mallAccentRose);
  rim.scale.set(2.14, 0.11, 2.14);
  rim.position.y = 0.66;
  group.add(rim);

  const soil = new THREE.Mesh(geo.cyl8, mats.soil);
  soil.scale.set(1.74, 0.06, 1.74);
  soil.position.y = 0.68;
  group.add(soil);

  for (let t = 0; t < 2; t++) {
    const trunkGroup = new THREE.Group();
    const angle = t * Math.PI + rng.range(-0.4, 0.4);
    const h = rng.range(1.8, 2.6);
    trunkGroup.position.set(Math.cos(angle) * 0.2, 0.68, Math.sin(angle) * 0.2);
    trunkGroup.rotation.z = rng.range(-0.15, 0.15);

    const trunk = new THREE.Mesh(geo.cyl8, mats.warmWood);
    trunk.scale.set(0.14, h, 0.14);
    trunk.position.y = h * 0.5;
    trunkGroup.add(trunk);

    for (let f = 0; f < 6; f++) {
      const fp = new THREE.Group();
      fp.position.y = h;
      fp.rotation.y = (f / 6) * Math.PI * 2;
      fp.rotation.z = rng.range(0.55, 0.9);
      const leaf = new THREE.Mesh(geo.box, mats.palmLeaf);
      leaf.scale.set(1.0, 0.025, 0.26);
      leaf.position.set(0.5, 0, 0);
      fp.add(leaf);
      trunkGroup.add(fp);
    }
    group.add(trunkGroup);
  }
  return group;
}

export function buildMallBench(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 2.5, 1.0);
  for (const lx of [-0.92, 0.92]) {
    const leg = new THREE.Mesh(geo.box, mats.darkSteel);
    leg.scale.set(0.08, 0.44, 0.56);
    leg.position.set(lx, 0.22, 0);
    group.add(leg);
  }
  for (let i = 0; i < 3; i++) {
    const slat = new THREE.Mesh(geo.box, mats.warmWood);
    slat.scale.set(2.24, 0.05, 0.14);
    slat.position.set(0, 0.44, -0.17 + i * 0.17);
    group.add(slat);
  }
  for (let i = 0; i < 2; i++) {
    const back = new THREE.Mesh(geo.box, mats.warmWood);
    back.scale.set(2.24, 0.13, 0.05);
    back.position.set(0, 0.65 + i * 0.18, -0.27);
    back.rotation.x = -0.14;
    group.add(back);
  }
  return group;
}

export function buildDirectoryKiosk(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  corrupted: boolean,
): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 1.5, 0.85);
  const plinth = new THREE.Mesh(geo.box, mats.darkSteel);
  plinth.scale.set(1.18, 0.18, 0.46);
  plinth.position.y = 0.09;
  group.add(plinth);
  const frame = new THREE.Mesh(geo.box, mats.brushedAluminum);
  frame.scale.set(1.06, 2.06, 0.24);
  frame.position.y = 1.21;
  group.add(frame);
  for (const side of [-1, 1]) {
    const screen = new THREE.Mesh(
      geo.plane,
      corrupted ? mats.directoryCorrupted : mats.directoryMap,
    );
    screen.scale.set(0.92, 1.38, 1);
    screen.position.set(0, 1.35, side * 0.132);
    if (side < 0) screen.rotation.y = Math.PI;
    group.add(screen);
  }
  return group;
}

export function buildShutteredStorefront(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  rng: SeededRandom,
  corrupted: boolean,
): THREE.Group {
  const group = new THREE.Group();

  const backing = new THREE.Mesh(geo.plane, mats.darkInterior);
  backing.scale.set(6.9, 3.35, 1);
  backing.position.set(0, 1.68, 0.03);
  group.add(backing);

  const shutterDrop = rng.chance(0.35) ? 2.45 : 3.22;
  const shutter = new THREE.Mesh(geo.box, mats.storefrontShutter);
  shutter.scale.set(4.35, shutterDrop, 0.06);
  shutter.position.set(0, 3.3 - shutterDrop * 0.5, 0.11);
  group.add(shutter);

  for (const sx of [-2.82, 2.82]) {
    const glass = new THREE.Mesh(geo.plane, mats.storefrontGlass);
    glass.scale.set(1.22, 2.95, 1);
    glass.position.set(sx, 1.62, 0.18);
    group.add(glass);

    const mullion = new THREE.Mesh(geo.box, mats.brushedAluminum);
    mullion.scale.set(0.08, 3.3, 0.18);
    mullion.position.set(sx > 0 ? 2.2 : -2.2, 1.65, 0.14);
    group.add(mullion);
  }

  const bulkhead = new THREE.Mesh(geo.box, mats.darkSteel);
  bulkhead.scale.set(7.05, 0.92, 0.28);
  bulkhead.position.set(0, 3.96, 0.17);
  group.add(bulkhead);

  const signMat = corrupted ? rng.pick(mats.corruptedSigns) : rng.pick(mats.neonSigns);
  const signFace = new THREE.Mesh(geo.plane, signMat);
  signFace.scale.set(3.5, 0.8, 1);
  signFace.position.set(0, 3.96, 0.325);
  group.add(signFace);

  return group;
}

export function buildVendingMachine(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 1.45, 1.1);
  const body = new THREE.Mesh(geo.box, mats.darkSteel);
  body.scale.set(1.06, 1.94, 0.76);
  body.position.y = 0.97;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);
  const front = new THREE.Mesh(geo.plane, mats.vendingFront);
  front.scale.set(0.94, 1.38, 1);
  front.position.set(0, 1.18, 0.39);
  group.add(front);
  return group;
}

export function buildCautionCone(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 0.65, 0.65);
  const base = new THREE.Mesh(geo.box, mats.darkSteel);
  base.scale.set(0.38, 0.04, 0.38);
  base.position.y = 0.02;
  group.add(base);
  const body = new THREE.Mesh(geo.cone, mats.cautionYellow);
  body.scale.set(0.32, 0.68, 0.32);
  body.position.y = 0.36;
  group.add(body);
  return group;
}

export function buildFireExitDoor(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  corrupted: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const frame = new THREE.Mesh(geo.box, mats.darkSteel);
  frame.scale.set(1.28, 2.34, 0.14);
  frame.position.set(0, 1.17, 0.07);
  group.add(frame);

  const leaf = new THREE.Mesh(geo.box, mats.mallColumn);
  leaf.scale.set(1.1, 2.22, 0.08);
  leaf.position.set(0, 1.13, 0.13);
  group.add(leaf);

  const pushBar = new THREE.Mesh(geo.box, mats.brushedAluminum);
  pushBar.scale.set(0.88, 0.09, 0.09);
  pushBar.position.set(0, 1.05, 0.21);
  group.add(pushBar);

  const sign = new THREE.Mesh(
    geo.box,
    corrupted ? mats.corruptedSigns[0] : mats.exitSignRed,
  );
  sign.scale.set(0.76, 0.3, 0.1);
  sign.position.set(0, 2.68, 0.09);
  group.add(sign);
  return group;
}

/**
 * Reference-Accurate Gas-Mask Restraint Monster ("The Specimen / Pursuer"):
 * Sculpted directly from the user's reference photo:
 * - Bulky, decayed dark-brown/charcoal padded containment suit & straitjacketed limbs
 * - Wide oxidized/rusted steel chest restraint band + metallic waist belt & chrome buckle + thigh band
 * - Twin vertical shoulder harness straps with gleaming silver ratchet clasps
 * - Lumpy bulbous weathered organic-leather hood tapering into a gas-mask snout
 * - Dual prominent circular dark smoky goggle lenses with gleaming silver metal rims
 * - Fluted chrome snout valve feeding a thick ribbed black corrugated breathing hose (TubeGeometry)
 */
export function buildPursuerEntity(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  const disposableGeos: THREE.BufferGeometry[] = [];

  // Ground contact shadow
  addContactShadow(group, mats, geo, 1.15, 1.15);

  // 1. Articulated Heavy Containment Boots & Padded Suit Legs (pivoted at hip y = 1.04)
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.19, 1.04, 0);
  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.19, 1.04, 0);

  for (const legPivot of [leftLegPivot, rightLegPivot]) {
    const boot = new THREE.Mesh(geo.box, mats.darkSteel);
    boot.scale.set(0.2, 0.14, 0.34);
    boot.position.set(0, -0.97, 0.04);
    boot.castShadow = true;
    boot.receiveShadow = true;
    legPivot.add(boot);

    const leg = new THREE.Mesh(geo.cyl12, mats.monsterSuit);
    leg.scale.set(0.21, 0.96, 0.22);
    leg.position.set(0, -0.46, 0);
    leg.castShadow = true;
    leg.receiveShadow = true;
    legPivot.add(leg);

    group.add(legPivot);
  }

  // Lower oxidized steel hip/pelvis restraint band
  const hipBand = new THREE.Mesh(geo.cyl12, mats.monsterRustedSteel);
  hipBand.scale.set(0.68, 0.14, 0.42);
  hipBand.position.set(0, 1.04, 0.01);
  hipBand.castShadow = true;
  group.add(hipBand);

  // 2. Bulky Hunched Padded Torso (decayed brown-black bio-suit)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.08, 0);
  torsoPivot.rotation.x = 0.14; // Menacing forward hunch!

  const chest = new THREE.Mesh(geo.cyl12, mats.monsterSuit);
  chest.scale.set(0.66, 0.86, 0.42);
  chest.position.set(0, 0.43, 0);
  chest.castShadow = true;
  chest.receiveShadow = true;
  torsoPivot.add(chest);

  // Articulated broad padded shoulders & thick straightjacketed arms pivoted at shoulder y = 0.74
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.38, 0.74, -0.02);
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.38, 0.74, -0.02);

  for (const [side, armPivot] of [
    [-1, leftArmPivot],
    [1, rightArmPivot],
  ] as const) {
    const shoulder = new THREE.Mesh(geo.sphere, mats.monsterSuit);
    shoulder.scale.set(0.32, 0.32, 0.34);
    shoulder.position.set(0, 0, 0);
    shoulder.castShadow = true;
    armPivot.add(shoulder);

    const upperArm = new THREE.Mesh(geo.cyl12, mats.monsterSuit);
    upperArm.scale.set(0.21, 0.56, 0.21);
    upperArm.position.set(side * 0.04, -0.3, 0.04);
    upperArm.rotation.z = side * 0.08;
    upperArm.castShadow = true;
    armPivot.add(upperArm);

    const forearm = new THREE.Mesh(geo.cyl12, mats.monsterSuit);
    forearm.scale.set(0.18, 0.52, 0.19);
    forearm.position.set(side * 0.03, -0.72, 0.14);
    forearm.rotation.x = -0.32;
    forearm.castShadow = true;
    armPivot.add(forearm);

    // Metallic arm cuff restraint band
    const armRing = new THREE.Mesh(geo.cyl12, mats.monsterChromeBuckle);
    armRing.scale.set(0.21, 0.06, 0.21);
    armRing.position.set(side * 0.04, -0.56, 0.08);
    armPivot.add(armRing);

    torsoPivot.add(armPivot);
  }

  // 3. Iconic Wide Oxidized Rusted Steel Chest Restraint Band wrapping across chest & arms!
  const chestBand = new THREE.Mesh(geo.box, mats.monsterRustedSteel);
  chestBand.scale.set(0.96, 0.21, 0.46);
  chestBand.position.set(0, 0.46, 0.02);
  chestBand.castShadow = true;
  chestBand.receiveShadow = true;
  torsoPivot.add(chestBand);

  // Rivets on the wide steel chest band
  for (const rx of [-0.38, -0.24, 0.24, 0.38]) {
    const rivet = new THREE.Mesh(geo.sphere, mats.monsterChromeBuckle);
    rivet.scale.set(0.026, 0.026, 0.026);
    rivet.position.set(rx, 0.46, 0.255);
    torsoPivot.add(rivet);
  }

  // Metallic waist restraint belt + shiny chrome center buckle plate
  const waistBelt = new THREE.Mesh(geo.box, mats.monsterRustedSteel);
  waistBelt.scale.set(0.72, 0.1, 0.44);
  waistBelt.position.set(0, 0.14, 0.02);
  torsoPivot.add(waistBelt);

  const waistBuckle = new THREE.Mesh(geo.box, mats.monsterChromeBuckle);
  waistBuckle.scale.set(0.18, 0.12, 0.05);
  waistBuckle.position.set(0, 0.14, 0.245);
  torsoPivot.add(waistBuckle);

  // Twin vertical shoulder harness straps + gleaming stacked chrome ratchet buckles on upper chest
  for (const sx of [-0.24, 0.24]) {
    const strap = new THREE.Mesh(geo.box, mats.darkSteel);
    strap.scale.set(0.085, 0.42, 0.05);
    strap.position.set(sx, 0.68, 0.21);
    strap.rotation.z = sx < 0 ? 0.08 : -0.08;
    torsoPivot.add(strap);

    for (const by of [0.74, 0.65, 0.58]) {
      const clasp = new THREE.Mesh(geo.box, mats.monsterChromeBuckle);
      clasp.scale.set(0.105, 0.042, 0.065);
      clasp.position.set(sx, by, 0.228);
      torsoPivot.add(clasp);
    }
  }

  // 4. Iconic Bulbous Lumpy Organic Leather Gas-Mask Head (tilted ominously!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.92, 0.08);
  headPivot.rotation.set(0.22, 0, -0.1);

  // Primary lumpy organic cranium hood
  const cranium = new THREE.Mesh(geo.sphere, mats.monsterHood);
  cranium.scale.set(0.36, 0.44, 0.38);
  cranium.position.set(0, 0.18, -0.02);
  cranium.castShadow = true;
  cranium.receiveShadow = true;
  headPivot.add(cranium);

  // Organic cranial blisters / folds matching the eerie lumpy silhouette in the photo
  const lumps: Array<[number, number, number, number]> = [
    [-0.1, 0.34, -0.04, 0.15],
    [0.11, 0.31, -0.06, 0.14],
    [0.02, 0.39, -0.02, 0.16],
    [-0.14, 0.2, -0.06, 0.13],
    [0.13, 0.18, -0.05, 0.13],
  ];
  for (const [lx, ly, lz, ls] of lumps) {
    const lump = new THREE.Mesh(geo.sphere, mats.monsterHood);
    lump.scale.set(ls, ls * 1.1, ls);
    lump.position.set(lx, ly, lz);
    headPivot.add(lump);
  }

  // Tapered gas-mask face snout descending toward silver valve
  const snout = new THREE.Mesh(geo.cone, mats.monsterHood);
  snout.scale.set(0.24, 0.3, 0.24);
  snout.position.set(0, 0.0, 0.14);
  snout.rotation.x = Math.PI * 0.84;
  snout.castShadow = true;
  headPivot.add(snout);

  // Dual prominent circular silver-rimmed dark smoky goggle lenses!
  const rimGeo = new THREE.TorusGeometry(0.068, 0.014, 10, 22);
  disposableGeos.push(rimGeo);

  for (const side of [-1, 1]) {
    const goggle = new THREE.Group();
    goggle.position.set(side * 0.088, 0.13, 0.175);
    goggle.rotation.y = side * 0.28;
    goggle.rotation.x = 0.08;

    const rim = new THREE.Mesh(rimGeo, mats.monsterChromeBuckle);
    goggle.add(rim);

    const cup = new THREE.Mesh(geo.cyl12, mats.darkSteel);
    cup.rotation.x = Math.PI * 0.5;
    cup.scale.set(0.132, 0.06, 0.132);
    cup.position.z = -0.028;
    goggle.add(cup);

    const lens = new THREE.Mesh(geo.sphere, mats.monsterGoggleLens);
    lens.scale.set(0.125, 0.125, 0.045);
    lens.position.z = 0.004;
    goggle.add(lens);

    // A dim ember-like iris buried behind the smoked lens. It catches the
    // flashlight in close encounters without turning the creature into a neon prop.
    const eyeEmberMat = new THREE.MeshBasicMaterial({
      color: 0x641014,
      transparent: true,
      opacity: 0.82,
      toneMapped: false,
    });
    const eyePinMat = new THREE.MeshBasicMaterial({
      color: 0xd17a66,
      toneMapped: false,
    });
    const ember = new THREE.Mesh(geo.sphere, eyeEmberMat);
    ember.scale.set(0.026, 0.026, 0.012);
    ember.position.set(side * -0.012, -0.006, 0.039);
    goggle.add(ember);
    const pin = new THREE.Mesh(geo.sphere, eyePinMat);
    pin.scale.set(0.008, 0.008, 0.004);
    pin.position.set(side * -0.02, 0.025, 0.047);
    goggle.add(pin);
    const eyeGlows = group.userData.eyeGlows as THREE.Mesh[] | undefined;
    group.userData.eyeGlows = [...(eyeGlows ?? []), ember];
    const disposableMats = group.userData.disposableMats as THREE.Material[] | undefined;
    group.userData.disposableMats = [...(disposableMats ?? []), eyeEmberMat, eyePinMat];

    headPivot.add(goggle);
  }

  // Fluted metallic silver respirator nozzle & connector ring at bottom of snout
  const valveRing = new THREE.Mesh(geo.cyl12, mats.monsterChromeBuckle);
  valveRing.scale.set(0.095, 0.075, 0.095);
  valveRing.position.set(0, -0.1, 0.205);
  valveRing.rotation.x = 0.28;
  headPivot.add(valveRing);

  const nozzleTip = new THREE.Mesh(geo.cyl12, mats.monsterChromeBuckle);
  nozzleTip.scale.set(0.056, 0.09, 0.056);
  nozzleTip.position.set(0, -0.165, 0.22);
  nozzleTip.rotation.x = 0.14;
  headPivot.add(nozzleTip);

  // Three recessed respirator vents make the face read as a fabricated mask,
  // rather than a smooth generic cone.
  for (let i = -1; i <= 1; i++) {
    const vent = new THREE.Mesh(geo.cyl8, mats.darkSteel);
    vent.scale.set(0.012, 0.042, 0.012);
    vent.position.set(i * 0.027, -0.155, 0.266);
    vent.rotation.z = Math.PI * 0.5;
    headPivot.add(vent);
  }

  torsoPivot.add(headPivot);

  // 5. Iconic Ribbed Black Corrugated Breathing Hose looping from snout across steel chest band to hip!
  const hoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.72, 0.29),
    new THREE.Vector3(0.01, 0.5, 0.34),
    new THREE.Vector3(0.08, 0.28, 0.36),
    new THREE.Vector3(0.24, 0.06, 0.34),
    new THREE.Vector3(0.36, -0.14, 0.22),
  ]);
  const hoseGeo = new THREE.TubeGeometry(hoseCurve, 28, 0.026, 10, false);
  disposableGeos.push(hoseGeo);
  const hoseMesh = new THREE.Mesh(hoseGeo, mats.monsterHose);
  hoseMesh.castShadow = true;
  torsoPivot.add(hoseMesh);

  group.add(torsoPivot);

  group.userData.headPivot = headPivot;
  group.userData.torsoPivot = torsoPivot;
  group.userData.leftLegPivot = leftLegPivot;
  group.userData.rightLegPivot = rightLegPivot;
  group.userData.leftArmPivot = leftArmPivot;
  group.userData.rightArmPivot = rightArmPivot;
  group.userData.disposableGeos = disposableGeos;

  return group;
}

/**
 * Real Ceiling-Mounted Industrial Crimson Emergency Strobe Beacon (for immersive Lockdown alarms).
 */
export function buildEmergencyBeacon(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  const base = new THREE.Mesh(geo.cyl12, mats.darkSteel);
  base.scale.set(0.32, 0.14, 0.32);
  base.position.y = -0.07;
  group.add(base);

  const dome = new THREE.Mesh(geo.cyl12, mats.crimsonBeacon);
  dome.scale.set(0.22, 0.24, 0.22);
  dome.position.y = -0.24;
  group.add(dome);
  return group;
}

/**
 * Authentic Residential Dining Room: Heavy oak dining table, 4 high-back wooden chairs
 * (one pulled out crookedly, or eerily stacked on revisits), brass candelabra, and a vintage
 * brass chandelier hanging cleanly from the ceiling (y = 3.1m).
 */
export function buildHouseDiningRoom(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  corrupted: boolean,
): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 2.8, 2.2);

  // Woven dining room area rug
  const rug = new THREE.Mesh(geo.plane, mats.houseRug);
  rug.rotation.x = -Math.PI * 0.5;
  rug.scale.set(3.2, 2.4, 1);
  rug.position.y = 0.01;
  rug.receiveShadow = true;
  group.add(rug);

  // Heavy oak dining table (grounded legs y = 0..0.78)
  const top = new THREE.Mesh(geo.box, mats.warmWood);
  top.scale.set(2.1, 0.08, 1.15);
  top.position.y = 0.78;
  top.castShadow = true;
  top.receiveShadow = true;
  group.add(top);

  for (const lx of [-0.9, 0.9]) {
    for (const lz of [-0.45, 0.45]) {
      const leg = new THREE.Mesh(geo.box, mats.warmWood);
      leg.scale.set(0.08, 0.76, 0.08);
      leg.position.set(lx, 0.38, lz);
      leg.castShadow = true;
      group.add(leg);
    }
  }

  // Brass candelabra centerpiece on table
  const base = new THREE.Mesh(geo.cyl8, mats.brassHardware);
  base.scale.set(0.16, 0.04, 0.16);
  base.position.set(0, 0.84, 0);
  group.add(base);
  const stem = new THREE.Mesh(geo.cyl8, mats.brassHardware);
  stem.scale.set(0.035, 0.28, 0.035);
  stem.position.set(0, 0.98, 0);
  group.add(stem);

  // 4 High-back wooden dining chairs
  const chairSpots: Array<[number, number, number]> = [
    [-0.55, 0.76, Math.PI],
    [0.55, 0.92, Math.PI + 0.38], // Pulled out crookedly as if someone just stood up!
    [-0.55, -0.76, 0],
    [0.55, -0.76, 0],
  ];

  chairSpots.forEach(([cx, cz, ry], idx) => {
    const chair = new THREE.Group();
    if (corrupted && idx === 1) {
      // Uncanny revisit mutation: dining chair upside-down perched on the dining table!
      chair.position.set(0.25, 1.24, 0);
      chair.rotation.set(Math.PI, 0.4, 0.08);
    } else {
      chair.position.set(cx, 0, cz);
      chair.rotation.y = ry;
    }

    const seat = new THREE.Mesh(geo.box, mats.warmWood);
    seat.scale.set(0.46, 0.05, 0.46);
    seat.position.y = 0.46;
    seat.castShadow = true;
    chair.add(seat);

    const back = new THREE.Mesh(geo.box, mats.warmWood);
    back.scale.set(0.46, 0.56, 0.05);
    back.position.set(0, 0.76, -0.21);
    back.castShadow = true;
    chair.add(back);

    for (const lx of [-0.19, 0.19]) {
      for (const lz of [-0.19, 0.19]) {
        const leg = new THREE.Mesh(geo.box, mats.warmWood);
        leg.scale.set(0.045, 0.46, 0.045);
        leg.position.set(lx, 0.23, lz);
        chair.add(leg);
      }
    }
    group.add(chair);
  });

  // Vintage Hanging Brass Chandelier attached cleanly to realistic 2.8m House ceiling
  const chain = new THREE.Mesh(geo.cyl8, mats.brassHardware);
  chain.scale.set(0.03, 0.58, 0.03);
  chain.position.set(0, 2.8 - 0.29, 0);
  group.add(chain);

  const ring = new THREE.Mesh(geo.cyl12, mats.brassHardware);
  ring.scale.set(0.66, 0.06, 0.66);
  ring.position.set(0, 2.18, 0);
  group.add(ring);

  const bulbMat = mats.createFluorescentMaterial(0xffbf70, 1.45);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const bulb = new THREE.Mesh(geo.sphere, bulbMat);
    bulb.scale.set(0.085, 0.125, 0.085);
    bulb.position.set(Math.cos(a) * 0.29, 2.26, Math.sin(a) * 0.29);
    group.add(bulb);
  }
  group.userData.disposableMat = bulbMat;

  return group;
}

/**
 * Authentic Residential Living Room Set: Vintage 3-seat upholstered sofa, wooden coffee table,
 * woven parlor rug, and glowing static CRT television on a credenza.
 */
export function buildHouseLivingRoom(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 2.8, 2.4);

  const rug = new THREE.Mesh(geo.plane, mats.houseRug);
  rug.rotation.x = -Math.PI * 0.5;
  rug.scale.set(3.2, 2.5, 1);
  rug.position.y = 0.01;
  rug.receiveShadow = true;
  group.add(rug);

  // Vintage 3-seat sofa (grounded at y = 0)
  const sofaBase = new THREE.Mesh(geo.box, mats.houseFabricSofa);
  sofaBase.scale.set(2.15, 0.42, 0.86);
  sofaBase.position.set(0, 0.24, -0.78);
  sofaBase.castShadow = true;
  sofaBase.receiveShadow = true;
  group.add(sofaBase);

  const sofaBack = new THREE.Mesh(geo.box, mats.houseFabricSofa);
  sofaBack.scale.set(2.15, 0.58, 0.22);
  sofaBack.position.set(0, 0.72, -1.1);
  sofaBack.castShadow = true;
  group.add(sofaBack);

  for (const ax of [-0.98, 0.98]) {
    const arm = new THREE.Mesh(geo.box, mats.houseFabricSofa);
    arm.scale.set(0.22, 0.58, 0.86);
    arm.position.set(ax, 0.36, -0.78);
    arm.castShadow = true;
    group.add(arm);
  }

  // Low oak coffee table in front of sofa
  const coffeeTop = new THREE.Mesh(geo.box, mats.warmWood);
  coffeeTop.scale.set(1.26, 0.06, 0.64);
  coffeeTop.position.set(0, 0.42, 0.22);
  coffeeTop.castShadow = true;
  coffeeTop.receiveShadow = true;
  group.add(coffeeTop);
  for (const lx of [-0.54, 0.54]) {
    for (const lz of [-0.24, 0.24]) {
      const leg = new THREE.Mesh(geo.box, mats.warmWood);
      leg.scale.set(0.05, 0.4, 0.05);
      leg.position.set(lx, 0.2, 0.22 + lz);
      group.add(leg);
    }
  }

  return group;
}

/**
 * Proper Full-Height Residential Wooden Staircase (rise = 2.8m across 4.4m run -> real 2nd story!)
 * Enclosed solid drywall base, 14 dark oak treads, white risers, newel post, balusters, oak rail,
 * AND a full upper landing balustrade deck at y = 2.8m beneath a 5.7m cathedral two-story foyer!
 */
export function buildHouseStaircase(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  const stepCount = 14;
  const run = 4.2;
  const rise = 2.8;
  const width = 1.56;
  const stepD = run / stepCount;
  const stepH = rise / stepCount;

  // Solid grounded steps & enclosed risers (every step reaches y = 0 so nothing ever floats!)
  for (let i = 0; i < stepCount; i++) {
    const curTop = (i + 1) * stepH;
    const zPos = run * 0.5 - (i + 0.5) * stepD;

    const riserBlock = new THREE.Mesh(geo.box, mats.houseTrimWhite);
    riserBlock.scale.set(width, curTop - 0.04, stepD);
    riserBlock.position.set(0, (curTop - 0.04) * 0.5, zPos);
    riserBlock.castShadow = true;
    riserBlock.receiveShadow = true;
    group.add(riserBlock);

    const tread = new THREE.Mesh(geo.box, mats.warmWood);
    tread.scale.set(width + 0.05, 0.045, stepD + 0.04);
    tread.position.set(0, curTop - 0.022, zPos + 0.015);
    tread.castShadow = true;
    tread.receiveShadow = true;
    group.add(tread);

    // Vertical wooden balusters along right side
    const baluster = new THREE.Mesh(geo.box, mats.houseTrimWhite);
    baluster.scale.set(0.036, 0.9, 0.036);
    baluster.position.set(width * 0.5 - 0.06, curTop + 0.45, zPos);
    baluster.castShadow = true;
    group.add(baluster);
  }

  // Bottom dark oak newel post & inclined handrail
  const newel = new THREE.Mesh(geo.box, mats.warmWood);
  newel.scale.set(0.12, 1.08, 0.12);
  newel.position.set(width * 0.5 - 0.06, 0.54, run * 0.5 + 0.04);
  newel.castShadow = true;
  group.add(newel);

  const railLen = Math.hypot(run, rise) + 0.25;
  const rail = new THREE.Mesh(geo.box, mats.warmWood);
  rail.scale.set(0.085, 0.065, railLen);
  rail.position.set(width * 0.5 - 0.06, rise * 0.5 + 0.98, 0);
  rail.rotation.x = -Math.atan2(rise, run);
  group.add(rail);

  // Full raised 2nd-story landing deck (z = -2.1 .. -3.85, y = 0..2.8m)
  const landingBase = new THREE.Mesh(geo.box, mats.houseWallpaper);
  landingBase.scale.set(width + 0.8, rise - 0.05, 1.85);
  landingBase.position.set(0.2, (rise - 0.05) * 0.5, -run * 0.5 - 0.92);
  landingBase.castShadow = true;
  landingBase.receiveShadow = true;
  group.add(landingBase);

  const landingFloor = new THREE.Mesh(geo.plane, mats.houseWoodFloor);
  landingFloor.rotation.x = -Math.PI * 0.5;
  landingFloor.scale.set(width + 0.8, 1.85, 1);
  landingFloor.position.set(0.2, rise + 0.005, -run * 0.5 - 0.92);
  landingFloor.receiveShadow = true;
  group.add(landingFloor);

  // Upper landing guardrail overlooking the two-story foyer!
  const upperRail = new THREE.Mesh(geo.box, mats.warmWood);
  upperRail.scale.set(0.08, 0.07, 1.85);
  upperRail.position.set(width * 0.5 + 0.54, rise + 0.96, -run * 0.5 - 0.92);
  group.add(upperRail);
  for (let bz = 0; bz < 5; bz++) {
    const post = new THREE.Mesh(geo.box, mats.houseTrimWhite);
    post.scale.set(0.036, 0.92, 0.036);
    post.position.set(width * 0.5 + 0.54, rise + 0.46, -run * 0.5 - 0.16 - bz * 0.38);
    group.add(post);
  }

  // Grand foyer chandelier hanging from the 5.7m two-story ceiling!
  const chain = new THREE.Mesh(geo.cyl8, mats.brassHardware);
  chain.scale.set(0.03, 1.4, 0.03);
  chain.position.set(1.6, 5.7 - 0.7, 0.2);
  group.add(chain);
  const ring = new THREE.Mesh(geo.cyl12, mats.brassHardware);
  ring.scale.set(0.76, 0.07, 0.76);
  ring.position.set(1.6, 4.28, 0.2);
  group.add(ring);
  const bulbMat = mats.createFluorescentMaterial(0xffc074, 1.5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const bulb = new THREE.Mesh(geo.sphere, bulbMat);
    bulb.scale.set(0.09, 0.13, 0.09);
    bulb.position.set(1.6 + Math.cos(a) * 0.34, 4.37, 0.2 + Math.sin(a) * 0.34);
    group.add(bulb);
  }
  group.userData.disposableMat = bulbMat;

  return group;
}

/**
 * Authentic Residential Bedroom: Queen oak bed frame, quilted burgundy blanket, twin pillows,
 * wooden nightstand with warm glowing bedside lamp, woven bedroom rug, and tall wardrobe dresser!
 */
export function buildHouseBedroom(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  corrupted: boolean,
): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 2.8, 2.8);

  const rug = new THREE.Mesh(geo.plane, mats.houseRug);
  rug.rotation.x = -Math.PI * 0.5;
  rug.scale.set(3.2, 2.8, 1);
  rug.position.set(0, 0.01, 0.25);
  rug.receiveShadow = true;
  group.add(rug);

  // Wooden bed frame + headboard + footboard
  const frame = new THREE.Mesh(geo.box, mats.warmWood);
  frame.scale.set(1.76, 0.28, 2.18);
  frame.position.set(0, 0.24, -0.45);
  frame.castShadow = true;
  frame.receiveShadow = true;
  group.add(frame);

  const headboard = new THREE.Mesh(geo.box, mats.warmWood);
  headboard.scale.set(1.82, 1.18, 0.1);
  headboard.position.set(0, 0.62, -1.52);
  headboard.castShadow = true;
  group.add(headboard);

  const footboard = new THREE.Mesh(geo.box, mats.warmWood);
  footboard.scale.set(1.82, 0.62, 0.09);
  footboard.position.set(0, 0.34, 0.64);
  footboard.castShadow = true;
  group.add(footboard);

  // Mattress & quilted blanket
  const mattress = new THREE.Mesh(geo.box, mats.houseBedSheet);
  mattress.scale.set(1.66, 0.26, 2.04);
  mattress.position.set(0, 0.49, -0.44);
  mattress.castShadow = true;
  mattress.receiveShadow = true;
  group.add(mattress);

  // Twin pillows
  for (const px of [-0.4, 0.4]) {
    const pillow = new THREE.Mesh(geo.box, mats.housePillow);
    pillow.scale.set(0.62, 0.14, 0.38);
    pillow.position.set(px, 0.66, -1.2);
    pillow.rotation.y = corrupted ? px * 0.4 : 0.04;
    pillow.castShadow = true;
    group.add(pillow);
  }

  // Nightstand + warm glowing incandescent bedside lamp
  const stand = new THREE.Mesh(geo.box, mats.warmWood);
  stand.scale.set(0.56, 0.58, 0.5);
  stand.position.set(-1.32, 0.29, -1.25);
  stand.castShadow = true;
  stand.receiveShadow = true;
  group.add(stand);

  const lampStem = new THREE.Mesh(geo.cyl8, mats.brassHardware);
  lampStem.scale.set(0.06, 0.28, 0.06);
  lampStem.position.set(-1.32, 0.72, -1.25);
  group.add(lampStem);

  const lampMat = mats.createFluorescentMaterial(0xffb86c, 1.4);
  const lampShade = new THREE.Mesh(geo.cone, lampMat);
  lampShade.scale.set(0.32, 0.26, 0.32);
  lampShade.position.set(-1.32, 0.94, -1.25);
  group.add(lampShade);
  group.userData.disposableMat = lampMat;

  // Wooden Bedroom Wardrobe / Dresser on right flank
  const dresser = new THREE.Mesh(geo.box, mats.houseCabinetWood);
  dresser.scale.set(0.58, 1.15, 1.38);
  dresser.position.set(1.85, 0.575, -0.4);
  dresser.castShadow = true;
  dresser.receiveShadow = true;
  group.add(dresser);

  for (const dy of [0.28, 0.58, 0.88]) {
    const pull = new THREE.Mesh(geo.box, mats.brassHardware);
    pull.scale.set(0.04, 0.03, 0.24);
    pull.position.set(1.55, dy, -0.4);
    group.add(pull);
  }

  return group;
}

/**
 * Authentic Residential Kitchen: Base cabinets, dark countertop, recessed stainless sink & faucet,
 * vintage refrigerator, wall cabinets, and hanging warm tungsten pendant lamp!
 */
export function buildHouseKitchen(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();

  // Rear counter run (grounded flush against rear wall side)
  const baseCab = new THREE.Mesh(geo.box, mats.houseCabinetWood);
  baseCab.scale.set(3.2, 0.86, 0.68);
  baseCab.position.set(-0.4, 0.43, -2.1);
  baseCab.castShadow = true;
  baseCab.receiveShadow = true;
  group.add(baseCab);

  const counterTop = new THREE.Mesh(geo.box, mats.houseCountertop);
  counterTop.scale.set(3.26, 0.06, 0.74);
  counterTop.position.set(-0.4, 0.89, -2.1);
  counterTop.castShadow = true;
  counterTop.receiveShadow = true;
  group.add(counterTop);

  // Stainless steel sink basin & gooseneck faucet
  const sink = new THREE.Mesh(geo.box, mats.brushedAluminum);
  sink.scale.set(0.76, 0.03, 0.48);
  sink.position.set(-0.35, 0.925, -2.1);
  group.add(sink);
  const faucet = new THREE.Mesh(geo.cyl8, mats.brushedAluminum);
  faucet.scale.set(0.03, 0.28, 0.03);
  faucet.position.set(-0.35, 1.05, -2.35);
  group.add(faucet);

  // Upper wooden wall cabinets
  const upperCab = new THREE.Mesh(geo.box, mats.houseCabinetWood);
  upperCab.scale.set(2.8, 0.72, 0.4);
  upperCab.position.set(-0.4, 2.08, -2.24);
  upperCab.castShadow = true;
  group.add(upperCab);

  // Vintage white/cream tall refrigerator next to cabinets
  const fridge = new THREE.Mesh(geo.box, mats.houseApplianceWhite);
  fridge.scale.set(0.86, 1.88, 0.78);
  fridge.position.set(1.75, 0.94, -2.05);
  fridge.castShadow = true;
  fridge.receiveShadow = true;
  group.add(fridge);
  for (const hy of [1.28, 1.62]) {
    const handle = new THREE.Mesh(geo.box, mats.brushedAluminum);
    handle.scale.set(0.04, 0.26, 0.06);
    handle.position.set(1.42, hy, -1.64);
    group.add(handle);
  }

  // Small wooden breakfast island in center
  const island = new THREE.Mesh(geo.box, mats.houseCabinetWood);
  island.scale.set(1.6, 0.86, 0.82);
  island.position.set(0, 0.43, 0.3);
  island.castShadow = true;
  island.receiveShadow = true;
  group.add(island);
  const islandTop = new THREE.Mesh(geo.box, mats.houseCountertop);
  islandTop.scale.set(1.68, 0.06, 0.88);
  islandTop.position.set(0, 0.89, 0.3);
  group.add(islandTop);

  // Hanging warm kitchen pendant lamp from 2.8m ceiling
  const cord = new THREE.Mesh(geo.cyl8, mats.darkSteel);
  cord.scale.set(0.02, 0.72, 0.02);
  cord.position.set(0, 2.8 - 0.36, 0.3);
  group.add(cord);
  const shadeMat = mats.createFluorescentMaterial(0xffbe72, 1.45);
  const dome = new THREE.Mesh(geo.cone, shadeMat);
  dome.scale.set(0.42, 0.24, 0.42);
  dome.position.set(0, 2.05, 0.3);
  group.add(dome);
  group.userData.disposableMat = shadeMat;

  return group;
}

/**
 * Authentic School Classroom Set: 2x2 aligned student desks & chairs facing forward,
 * teacher's wooden desk at the front, green chalkboard, and frozen 3:17 wall clock!
 */
export function buildSchoolClassroomSet(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  corrupted: boolean,
): THREE.Group {
  const group = new THREE.Group();

  // Teacher's heavy wooden desk at the front (-Z)
  const tDesk = new THREE.Mesh(geo.box, mats.warmWood);
  tDesk.scale.set(1.56, 0.76, 0.78);
  tDesk.position.set(-0.9, 0.38, -2.05);
  tDesk.castShadow = true;
  tDesk.receiveShadow = true;
  group.add(tDesk);

  // 2x2 neat student desk rows facing front (-Z)
  for (const sx of [-1.2, 1.15]) {
    for (const sz of [-0.15, 1.45]) {
      const desk = buildSchoolDeskCluster(mats, geo, corrupted && sx > 0 && sz > 0);
      desk.position.set(sx, 0, sz);
      group.add(desk);
    }
  }

  return group;
}

/**
 * Institutional School Corridor Wall Clock + Cork Bulletin Board + Classroom Wired-Glass Door!
 */
export function buildSchoolWallFixtures(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  includeBulletin: boolean,
): THREE.Group {
  const group = new THREE.Group();

  const clockRim = new THREE.Mesh(geo.cyl12, mats.darkSteel);
  clockRim.rotation.x = Math.PI * 0.5;
  clockRim.scale.set(0.42, 0.08, 0.42);
  clockRim.position.set(0, 2.88, 0.05);
  group.add(clockRim);

  const clockFace = new THREE.Mesh(geo.plane, mats.schoolClockFace);
  clockFace.scale.set(0.36, 0.36, 1);
  clockFace.position.set(0, 2.88, 0.095);
  group.add(clockFace);

  if (includeBulletin) {
    const board = new THREE.Mesh(geo.box, mats.schoolBulletin);
    board.scale.set(1.65, 1.05, 0.06);
    board.position.set(0, 1.65, 0.04);
    board.castShadow = true;
    group.add(board);
  }

  return group;
}

/**
 * Monumental 11.5m-tall Poolrooms Cathedral Tiled Archway & Grand Colonnade!
 * Gives the Poolrooms jaw-dropping verticality that reflects live in the water below.
 */
export function buildPoolCathedralArch(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  poolHeight: number,
  axis: 'x' | 'z',
): THREE.Group {
  const group = new THREE.Group();
  const pillarW = 1.05;
  const span = 5.4;
  const springY = poolHeight - 3.2;

  // Massive soaring tiled piers rising 8.3m up to the arch springing line
  for (const side of [-1, 1]) {
    const pier = new THREE.Mesh(geo.box, mats.poolTileWhite);
    pier.scale.set(pillarW, springY, pillarW);
    pier.position.set(side * (span * 0.5), springY * 0.5, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);

    // Aqua tiled accent capital collar at the arch spring line
    const collar = new THREE.Mesh(geo.box, mats.poolTileAqua);
    collar.scale.set(pillarW + 0.16, 0.32, pillarW + 0.16);
    collar.position.set(side * (span * 0.5), springY, 0);
    group.add(collar);
  }

  // Segmented curved Roman arch voussoirs spanning gracefully across the top vault!
  const archSegments = 9;
  const archR = span * 0.5;
  for (let i = 0; i < archSegments; i++) {
    const a = ((i + 0.5) / archSegments) * Math.PI;
    const vx = Math.cos(a) * archR;
    const vy = springY + Math.sin(a) * 2.55;
    const seg = new THREE.Mesh(geo.box, mats.poolTileWhite);
    seg.scale.set(0.92, 0.72, pillarW - 0.04);
    seg.position.set(vx, vy, 0);
    seg.rotation.z = a - Math.PI * 0.5;
    seg.castShadow = true;
    seg.receiveShadow = true;
    group.add(seg);
  }

  // Upper spandrel tie-beam sealing cleanly into the 11.5m cathedral ceiling
  const spandrel = new THREE.Mesh(geo.box, mats.poolTileWhite);
  spandrel.scale.set(span + pillarW, 0.85, pillarW - 0.06);
  spandrel.position.set(0, poolHeight - 0.44, 0);
  group.add(spandrel);

  if (axis === 'z') {
    group.rotation.y = Math.PI * 0.5;
  }

  return group;
}

/**
 * Recessed 3D Residential Window with REAL Outside Midnight View!
 * Features white molded casing, interior sill, 6-pane wooden muntin grid, parted fabric drapes,
 * AND a 3D recessed exterior yard diorama showing a starry night sky, pale full moon, silhouetted
 * pine trees, distant neighbor house roofline & streetlight — plus a dark watcher outside on revisits!
 */
export function buildHouseNightWindow(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  corrupted: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const winW = 1.72;
  const winH = 1.56;
  const winY = 1.62;

  // 1. Exterior Midnight Diorama Backdrop sitting recessed into the wall frame
  const sky = new THREE.Mesh(geo.plane, mats.houseNightSky);
  sky.scale.set(winW - 0.14, winH - 0.14, 1);
  sky.position.set(0, winY, 0.035);
  group.add(sky);

  // Distant silhouette pine trees & neighbor roofline outside the glass
  for (const [tx, th, tw] of [[-0.52, 0.72, 0.34], [-0.22, 0.55, 0.28], [0.46, 0.82, 0.38]] as const) {
    const tree = new THREE.Mesh(geo.cone, mats.shadowEntity);
    tree.scale.set(tw, th, 0.04);
    tree.position.set(tx, winY - winH * 0.5 + th * 0.5 + 0.06, 0.06);
    group.add(tree);
  }

  // Distant neighbor house silhouette + eerie dim glowing yellow attic window
  const neighbor = new THREE.Mesh(geo.box, mats.shadowEntity);
  neighbor.scale.set(0.46, 0.36, 0.04);
  neighbor.position.set(0.08, winY - winH * 0.5 + 0.22, 0.058);
  group.add(neighbor);

  const tinyWinMat = mats.createFluorescentMaterial(0xffb454, 1.3);
  const tinyWin = new THREE.Mesh(geo.plane, tinyWinMat);
  tinyWin.scale.set(0.07, 0.09, 1);
  tinyWin.position.set(0.08, winY - winH * 0.5 + 0.26, 0.082);
  group.add(tinyWin);
  group.userData.disposableMat = tinyWinMat;

  // On revisit / corrupted rooms: a dark motionless silhouette stands right outside the glass staring in!
  if (corrupted) {
    const watcherBody = new THREE.Mesh(geo.box, mats.shadowEntity);
    watcherBody.scale.set(0.32, 0.62, 0.03);
    watcherBody.position.set(-0.18, winY - 0.32, 0.085);
    group.add(watcherBody);
    const watcherHead = new THREE.Mesh(geo.sphere, mats.shadowEntity);
    watcherHead.scale.set(0.22, 0.27, 0.04);
    watcherHead.position.set(-0.18, winY + 0.14, 0.085);
    group.add(watcherHead);
  }

  // 2. White Painted Interior Window Casing, Sill & 6-Pane Muntin Bars
  const frameD = 0.16;
  for (const sx of [-winW * 0.5, winW * 0.5]) {
    const jamb = new THREE.Mesh(geo.box, mats.houseTrimWhite);
    jamb.scale.set(0.1, winH + 0.14, frameD);
    jamb.position.set(sx, winY, frameD * 0.5);
    group.add(jamb);
  }
  const topTrim = new THREE.Mesh(geo.box, mats.houseTrimWhite);
  topTrim.scale.set(winW + 0.16, 0.11, frameD + 0.02);
  topTrim.position.set(0, winY + winH * 0.5 + 0.03, frameD * 0.5);
  group.add(topTrim);

  // Projecting wooden window sill
  const sill = new THREE.Mesh(geo.box, mats.houseTrimWhite);
  sill.scale.set(winW + 0.24, 0.08, frameD + 0.1);
  sill.position.set(0, winY - winH * 0.5 - 0.02, frameD * 0.5 + 0.04);
  group.add(sill);

  // Wooden muntin grid bars dividing glass into 6 realistic residential panes
  const vBar = new THREE.Mesh(geo.box, mats.houseTrimWhite);
  vBar.scale.set(0.035, winH - 0.08, 0.035);
  vBar.position.set(0, winY, 0.11);
  group.add(vBar);

  for (const hy of [-0.26, 0.26]) {
    const hBar = new THREE.Mesh(geo.box, mats.houseTrimWhite);
    hBar.scale.set(winW - 0.08, 0.035, 0.035);
    hBar.position.set(0, winY + hy, 0.11);
    group.add(hBar);
  }

  // 3. Brass Curtain Rod + Parted Fabric Drapes framing the nighttime window
  const rod = new THREE.Mesh(geo.cyl8, mats.brassHardware);
  rod.rotation.z = Math.PI * 0.5;
  rod.scale.set(0.028, winW + 0.65, 0.028);
  rod.position.set(0, winY + winH * 0.5 + 0.14, 0.2);
  group.add(rod);

  for (const side of [-1, 1]) {
    const drape = new THREE.Mesh(geo.box, mats.houseCurtain);
    drape.scale.set(0.32, winH + 0.45, 0.08);
    drape.position.set(side * (winW * 0.5 + 0.04), winY - 0.08, 0.19);
    group.add(drape);
  }

  return group;
}

/**
 * Vintage Brass & Frosted-Glass Residential Wall Sconce Lamp.
 */
export function buildHouseWallSconce(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  shadeMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const group = new THREE.Group();
  const plate = new THREE.Mesh(geo.box, mats.brassHardware);
  plate.scale.set(0.11, 0.24, 0.03);
  plate.position.set(0, 0, 0.02);
  group.add(plate);

  const arm = new THREE.Mesh(geo.box, mats.brassHardware);
  arm.scale.set(0.03, 0.03, 0.14);
  arm.position.set(0, -0.02, 0.09);
  group.add(arm);

  const shade = new THREE.Mesh(geo.cone, shadeMat);
  shade.scale.set(0.18, 0.2, 0.18);
  shade.position.set(0, 0.09, 0.14);
  group.add(shade);
  return group;
}

/**
 * Framed Vintage Landscape Oil Painting for Residential House hallways & rooms.
 */
export function buildHouseFramedPainting(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  crooked: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const frame = new THREE.Mesh(geo.box, mats.warmWood);
  frame.scale.set(0.96, 0.72, 0.05);
  frame.position.set(0, 0, 0.03);
  group.add(frame);

  const canvas = new THREE.Mesh(geo.plane, mats.housePainting);
  canvas.scale.set(0.84, 0.6, 1);
  canvas.position.set(0, 0, 0.058);
  group.add(canvas);

  if (crooked) {
    group.rotation.z = 0.09;
  }
  return group;
}

// ============================================================================
// 21-IMAGE REFERENCE PACK 3D ARCHITECTURAL SETPIECES
// ============================================================================

/**
 * Library "THE END" Iconic Reception Hub (image_7f83dd00.png):
 * Curved oak reception counter, vintage beige CRT computer monitor, suspended yellow "THE END" fascia,
 * and flanking olive-green square columns with wood slat wrap.
 */
export function buildLibraryEndDesk(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 4.4, 2.2);

  // Curved oak reception counter assembled from 5 angled counter segments
  for (let i = -2; i <= 2; i++) {
    const a = i * 0.24;
    const seg = new THREE.Mesh(geo.box, mats.playroomWoodBark);
    seg.scale.set(0.76, 1.02, 0.62);
    seg.position.set(Math.sin(a) * 2.4, 0.51, Math.cos(a) * 1.15 - 0.9);
    seg.rotation.y = a;
    seg.castShadow = true;
    seg.receiveShadow = true;
    group.add(seg);

    const top = new THREE.Mesh(geo.box, mats.warmWood);
    top.scale.set(0.8, 0.06, 0.72);
    top.position.set(Math.sin(a) * 2.4, 1.04, Math.cos(a) * 1.15 - 0.9);
    top.rotation.y = a;
    group.add(top);
  }

  // Vintage 1990s beige CRT computer on left end of reception counter
  const mon = new THREE.Mesh(geo.box, mats.houseTrimWhite);
  mon.scale.set(0.42, 0.38, 0.36);
  mon.position.set(-1.35, 1.24, 0.05);
  mon.rotation.y = -0.25;
  mon.castShadow = true;
  group.add(mon);

  const scr = new THREE.Mesh(geo.plane, mats.crtStaticScreen);
  scr.scale.set(0.32, 0.24, 1);
  scr.position.set(-1.3, 1.25, 0.24);
  scr.rotation.y = -0.25;
  group.add(scr);

  // Suspended yellow fascia reading "THE END" overhead
  const fascia = new THREE.Mesh(geo.box, mats.libraryEndHeader);
  fascia.scale.set(4.6, 0.72, 0.14);
  fascia.position.set(0, 3.65, -0.35);
  group.add(fascia);

  // Flanking olive-green library pillars with oak wood slat lower casing
  for (const px of [-2.8, 2.8]) {
    const pillar = new THREE.Mesh(geo.box, mats.libraryGreenPillar);
    pillar.scale.set(0.46, 4.4, 0.46);
    pillar.position.set(px, 2.2, -0.35);
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    group.add(pillar);

    const slat = new THREE.Mesh(geo.box, mats.playroomWoodBark);
    slat.scale.set(0.52, 2.0, 0.52);
    slat.position.set(px, 1.0, -0.35);
    group.add(slat);
  }

  return group;
}

/**
 * Endless Library Bookshelf Row + Wooden Study Table with Retro Burnt-Orange Chairs (image_425c9fbb.png).
 */
export function buildLibraryBookshelfRow(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  withStudyTable: boolean,
): THREE.Group {
  const group = new THREE.Group();

  // Double-sided packed colorful oak bookcase (2.1m tall)
  for (const offsetZ of [-1.85, 1.85]) {
    const caseBody = new THREE.Mesh(geo.box, mats.playroomWoodBark);
    caseBody.scale.set(3.8, 2.1, 0.52);
    caseBody.position.set(0, 1.05, offsetZ);
    caseBody.castShadow = true;
    caseBody.receiveShadow = true;
    group.add(caseBody);

    for (const face of [-1, 1]) {
      const books = new THREE.Mesh(geo.plane, mats.libraryBookshelf);
      books.scale.set(3.64, 1.96, 1);
      books.position.set(0, 1.06, offsetZ + face * 0.27);
      if (face < 0) books.rotation.y = Math.PI;
      group.add(books);
    }
  }

  if (withStudyTable) {
    // Center study table + 2 burnt-orange molded chairs
    const tableTop = new THREE.Mesh(geo.box, mats.playroomWoodBark);
    tableTop.scale.set(1.9, 0.07, 1.05);
    tableTop.position.set(0, 0.76, 0);
    tableTop.castShadow = true;
    tableTop.receiveShadow = true;
    group.add(tableTop);

    for (const lx of [-0.82, 0.82]) {
      for (const lz of [-0.42, 0.42]) {
        const leg = new THREE.Mesh(geo.cyl8, mats.darkSteel);
        leg.scale.set(0.05, 0.74, 0.05);
        leg.position.set(lx, 0.37, lz);
        group.add(leg);
      }
    }

    for (const [cx, cz, ry] of [[-0.5, 0.74, Math.PI], [0.5, -0.74, 0]] as const) {
      const seat = new THREE.Mesh(geo.box, mats.libraryOrangeChair);
      seat.scale.set(0.48, 0.06, 0.46);
      seat.position.set(cx, 0.45, cz);
      group.add(seat);
      const back = new THREE.Mesh(geo.box, mats.libraryOrangeChair);
      back.scale.set(0.48, 0.44, 0.06);
      back.position.set(cx, 0.68, cz + (ry === 0 ? -0.2 : 0.2));
      group.add(back);
    }
  }

  return group;
}

/**
 * Uncanny Indoor Kids Playplace Setpieces (image_86ebd71e.png):
 * Giant faux indoor wooden tree touching ceiling, wooden playhouse with purple roof & slide,
 * glossy blue winding indoor river with forked log bridge & colorful stepping stones, and beanbags!
 */
export function buildPlayroomSetpiece(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  variant: 'tree_house' | 'river_bridge' | 'picnic',
  ceilingH: number,
): THREE.Group {
  const group = new THREE.Group();

  if (variant === 'tree_house') {
    // Giant faux wooden indoor tree trunk stretching all the way to the acoustic ceiling!
    const trunk = new THREE.Mesh(geo.cyl12, mats.playroomWoodBark);
    trunk.scale.set(1.15, ceilingH, 1.15);
    trunk.position.set(1.4, ceilingH * 0.5, -0.6);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    group.add(trunk);

    // Flared wooden roots at base
    const base = new THREE.Mesh(geo.cone, mats.playroomWoodBark);
    base.scale.set(1.7, 1.2, 1.7);
    base.position.set(1.4, 0.6, -0.6);
    group.add(base);

    // Sculpted upper wooden tree limbs spreading near the ceiling tiles
    for (const [ang, len] of [[-0.4, 2.2], [2.4, 2.0], [1.1, 1.8]] as const) {
      const limb = new THREE.Mesh(geo.cyl8, mats.playroomWoodBark);
      limb.scale.set(0.32, len, 0.32);
      limb.position.set(
        1.4 + Math.cos(ang) * len * 0.42,
        ceilingH - 0.85,
        -0.6 + Math.sin(ang) * len * 0.42,
      );
      limb.rotation.z = Math.cos(ang) * 1.15;
      limb.rotation.x = Math.sin(ang) * 1.15;
      group.add(limb);
    }

    // Two-story wooden playhouse with purple pitched roof & plastic purple slide!
    const house = new THREE.Mesh(geo.box, mats.playroomWoodBark);
    house.scale.set(2.2, 2.4, 1.9);
    house.position.set(-1.35, 1.2, -0.9);
    house.castShadow = true;
    house.receiveShadow = true;
    group.add(house);

    const doorway = new THREE.Mesh(geo.plane, mats.darkInterior);
    doorway.scale.set(0.75, 1.35, 1);
    doorway.position.set(-1.35, 0.68, 0.06);
    group.add(doorway);

    const roof = new THREE.Mesh(geo.cone, mats.playroomPurpleSlide);
    roof.scale.set(2.9, 1.1, 2.6);
    roof.rotation.y = Math.PI * 0.25;
    roof.position.set(-1.35, 2.95, -0.9);
    roof.castShadow = true;
    group.add(roof);

    // Purple playground slide sloping down to the turf
    const slide = new THREE.Mesh(geo.box, mats.playroomPurpleSlide);
    slide.scale.set(0.68, 0.14, 2.3);
    slide.position.set(-2.75, 0.85, -0.15);
    slide.rotation.set(0.56, 0.35, 0);
    slide.castShadow = true;
    group.add(slide);
  } else if (variant === 'river_bridge') {
    // Winding glossy painted cobalt-blue indoor river
    for (let i = 0; i < 4; i++) {
      const seg = new THREE.Mesh(geo.cyl12, mats.playroomBlueRiver);
      seg.scale.set(3.2, 0.025, 2.4);
      seg.position.set(-2.4 + i * 1.65, 0.014, Math.sin(i * 1.2) * 0.75);
      seg.receiveShadow = true;
      group.add(seg);
    }

    // Wooden log bridge across the blue river
    const log = new THREE.Mesh(geo.cyl8, mats.warmWood);
    log.rotation.z = Math.PI * 0.5;
    log.scale.set(0.34, 3.8, 0.34);
    log.position.set(-0.2, 0.24, 0.35);
    log.rotation.y = 0.28;
    log.castShadow = true;
    group.add(log);

    // Colorful bright stepping stones (yellow, lime, coral) on the blue river
    const stoneColors = [0xe8c432, 0x38c254, 0xd94b3e, 0xe8c432];
    stoneColors.forEach((hex, idx) => {
      const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.38 });
      const st = new THREE.Mesh(geo.cyl12, m);
      st.scale.set(0.56, 0.18, 0.56);
      st.position.set(-1.3 + idx * 0.95, 0.1, -0.65 + (idx % 2) * 0.32);
      st.castShadow = true;
      group.add(st);
      if (!group.userData.disposableMats) group.userData.disposableMats = [];
      (group.userData.disposableMats as THREE.Material[]).push(m);
    });
  } else {
    // Indoor wooden picnic table + bright green cube beanbags
    const top = new THREE.Mesh(geo.box, mats.playroomWoodBark);
    top.scale.set(1.5, 0.06, 0.86);
    top.position.set(1.2, 0.58, 0.4);
    top.castShadow = true;
    group.add(top);

    for (const bz of [-0.18, 0.98]) {
      const bench = new THREE.Mesh(geo.box, mats.playroomWoodBark);
      bench.scale.set(1.5, 0.05, 0.26);
      bench.position.set(1.2, 0.32, bz);
      group.add(bench);
    }

    for (const [bx, bz] of [[-1.4, -0.4], [-0.8, 0.55], [-1.9, 0.45]] as const) {
      const bag = new THREE.Mesh(geo.box, mats.playroomTurf);
      bag.scale.set(0.58, 0.44, 0.58);
      bag.position.set(bx, 0.22, bz);
      bag.rotation.y = bx * 0.6;
      bag.castShadow = true;
      group.add(bag);
    }
  }

  return group;
}

/**
 * Abandoned Giant Supermarket Linear Tube Array + Iconic Dangling Ceiling Power Cord (image_1895934d.png).
 */
export function buildSupermarketProps(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  ceilingH: number,
  withDanglingCord: boolean,
  withCounter: boolean,
): THREE.Group {
  const group = new THREE.Group();

  if (withDanglingCord) {
    // Lone thin black power cable hanging all the way from the ceiling to a blue junction box on the tile floor!
    const cord = new THREE.Mesh(geo.cyl8, mats.darkSteel);
    cord.scale.set(0.018, ceilingH - 0.1, 0.018);
    cord.position.set(0.65, (ceilingH - 0.1) * 0.5, -0.4);
    group.add(cord);

    const box = new THREE.Mesh(geo.box, mats.supermarketBlueCarpet);
    box.scale.set(0.22, 0.11, 0.16);
    box.position.set(0.65, 0.055, -0.4);
    group.add(box);
  }

  if (withCounter) {
    // Distant empty abandoned supermarket service counter
    const counter = new THREE.Mesh(geo.box, mats.supermarketWall);
    counter.scale.set(4.8, 1.12, 0.85);
    counter.position.set(0, 0.56, -2.6);
    counter.castShadow = true;
    counter.receiveShadow = true;
    group.add(counter);
  }

  return group;
}

/**
 * Retro School Recessed Mustard-Orange Lockers + Hanging Blue Corridor Science Sign (image_02d49c6a.png, image_bf72b976.png).
 */
export function buildRetroSchoolOrangeLockers(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  corrupted: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const count = 6;
  for (let i = 0; i < count; i++) {
    const lx = (i - 2.5) * 0.54;
    const body = new THREE.Mesh(geo.box, mats.schoolLockerOrange);
    body.scale.set(0.5, 2.04, 0.44);
    body.position.set(lx, 1.02, 0.24);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const handle = new THREE.Mesh(geo.box, mats.brushedAluminum);
    handle.scale.set(0.04, 0.15, 0.04);
    handle.position.set(lx + 0.16, 1.06, 0.48);
    group.add(handle);

    if (corrupted && i === 3) {
      const recess = new THREE.Mesh(geo.plane, mats.darkInterior);
      recess.scale.set(0.42, 1.88, 1);
      recess.position.set(lx, 1.02, 0.468);
      group.add(recess);
    }
  }
  return group;
}

/**
 * Abandoned Classroom Yellow Folding Tables + Easel Chalkboard + Striped Curtains + Hanging Pom-Poms (image_f58436ed.png).
 */
export function buildReferenceClassroomSet(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  corrupted: boolean,
): THREE.Group {
  const group = new THREE.Group();

  // Two bright yellow folding classroom tables
  for (const [tx, tz, ry] of [[-1.55, 0.35, 0.04], [1.45, -0.45, -0.06]] as const) {
    const top = new THREE.Mesh(geo.box, mats.schoolYellowTable);
    top.scale.set(1.75, 0.055, 0.78);
    top.position.set(tx, 0.74, tz);
    top.rotation.y = ry;
    top.castShadow = true;
    top.receiveShadow = true;
    group.add(top);

    for (const lx of [-0.7, 0.7]) {
      const leg = new THREE.Mesh(geo.box, mats.darkSteel);
      leg.scale.set(0.05, 0.72, 0.62);
      leg.position.set(tx + lx, 0.36, tz);
      group.add(leg);
    }
  }

  // Free-standing wooden easel chalkboard
  const easel = new THREE.Mesh(geo.box, corrupted ? mats.chalkboardCorrupted : mats.chalkboardNormal);
  easel.scale.set(1.15, 0.92, 0.06);
  easel.position.set(-1.95, 1.38, -2.0);
  easel.rotation.y = 0.55;
  group.add(easel);

  for (const sx of [-0.46, 0.46]) {
    const leg = new THREE.Mesh(geo.box, mats.warmWood);
    leg.scale.set(0.06, 1.75, 0.06);
    leg.position.set(-1.95 + sx * 0.85, 0.88, -2.0 - sx * 0.52);
    group.add(leg);
  }

  // Colorful ceiling hanging tissue-paper pom-poms (orange & lime green from image_f58436ed.png)
  const pomColors = [0xd95626, 0x5ea832, 0xd95626, 0x5ea832];
  pomColors.forEach((hex, idx) => {
    const m = new THREE.MeshStandardMaterial({ color: hex, roughness: 0.92 });
    const pom = new THREE.Mesh(geo.sphere, m);
    pom.scale.set(0.28, 0.28, 0.28);
    pom.position.set(0.2, 2.95 - (idx % 2) * 0.22, -1.6 + idx * 1.1);
    group.add(pom);
    if (!group.userData.disposableMats) group.userData.disposableMats = [];
    (group.userData.disposableMats as THREE.Material[]).push(m);
  });

  return group;
}

/**
 * Arcade Star-Patterned Doorway Panel & Terracotta Cinema Columns (image_8fad1d3f.png, image_a8f8a591.png).
 */
export function buildArcadeStarAlcove(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  const door = new THREE.Mesh(geo.plane, mats.arcadeStarDoorway);
  door.scale.set(1.45, 2.38, 1);
  door.position.set(0, 1.2, 0.05);
  group.add(door);

  const sign = new THREE.Mesh(geo.box, mats.exitSignRed);
  sign.scale.set(0.72, 0.22, 0.08);
  sign.position.set(0, 2.58, 0.1);
  group.add(sign);
  return group;
}

/**
 * Glowing Emerald-Green Baseboard Emergency Floor Light Fixture (image_b1aa9216.png).
 */
export function buildEmeraldBaseboardFixture(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  const housing = new THREE.Mesh(geo.box, mats.darkSteel);
  housing.scale.set(0.46, 0.26, 0.08);
  housing.position.set(0, 0.22, 0.04);
  group.add(housing);

  const glow = new THREE.Mesh(geo.plane, mats.emeraldBaseboardLight);
  glow.scale.set(0.36, 0.16, 1);
  glow.position.set(0, 0.22, 0.086);
  group.add(glow);
  return group;
}

/**
 * Cold Ruined Daylight Mall Snow Drift under broken skylight (image_17987cd0.png).
 */
export function buildSnowyMallDrift(mats: MaterialLibrary, geo: PropGeometryCache): THREE.Group {
  const group = new THREE.Group();
  for (const [sx, sz, rx, ry, rz] of [
    [0, 0, 3.8, 0.32, 3.2],
    [1.2, -0.6, 2.4, 0.44, 2.1],
    [-1.1, 0.7, 2.1, 0.26, 1.9],
  ] as const) {
    const mound = new THREE.Mesh(geo.sphere, mats.mallSnowDrift);
    mound.scale.set(rx, ry, rz);
    mound.position.set(sx, ry * 0.2, sz);
    mound.receiveShadow = true;
    group.add(mound);
  }
  return group;
}

/**
 * Playrooms Interactive Colorful Talking Bunny (`enem_AI.md` comfort-zone anchor):
 * At erosion=0 it is a cheerful pastel-pink & sky-blue plush bunny sitting by the playhouse.
 * As the Predator erodes the Playrooms along the smooth Sigmoid curve (0 -> 1), its colors wash
 * subtly toward bruised gray-beige, one ear droops, its head tilts coldly, and its stitched eyes
 * turn into hollow dark voids — still unmistakably the playroom bunny, yet deeply unnerving.
 */
export function buildPlayroomPlushBunny(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  erosion01: number,
): THREE.Group {
  const group = new THREE.Group();
  const e = THREE.MathUtils.clamp(erosion01, 0, 1);
  addContactShadow(group, mats, geo, 0.95, 0.95);

  // Smooth sigmoid-driven color drift: bright joyful pastel -> bruised faded domestic gray-rose
  const bodyColor = new THREE.Color(0xf49ec0).lerp(new THREE.Color(0x7c6a68), e * 0.78);
  const innerEarColor = new THREE.Color(0xffd2e6).lerp(new THREE.Color(0x523638), e * 0.85);
  const bowColor = new THREE.Color(0x4bc0f0).lerp(new THREE.Color(0x4a2a2a), e * 0.88);
  const eyeColor = new THREE.Color(0x28344a).lerp(new THREE.Color(0x050304), e);

  const furMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.88 + e * 0.08,
    metalness: 0.02,
  });
  const innerMat = new THREE.MeshStandardMaterial({
    color: innerEarColor,
    roughness: 0.85,
  });
  const bowMat = new THREE.MeshStandardMaterial({
    color: bowColor,
    roughness: 0.55,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    roughness: 0.14,
    metalness: 0.25,
  });
  const disposableMats: THREE.Material[] = [furMat, innerMat, bowMat, eyeMat];

  // Seated chubby plush torso
  const torso = new THREE.Mesh(geo.sphere, furMat);
  torso.scale.set(0.46, 0.54, 0.42);
  torso.position.set(0, 0.34, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  group.add(torso);

  // Soft pastel tummy patch + small plastic voice-box speaker grille
  const belly = new THREE.Mesh(geo.sphere, innerMat);
  belly.scale.set(0.3, 0.36, 0.16);
  belly.position.set(0, 0.33, 0.16);
  group.add(belly);

  const speaker = new THREE.Mesh(geo.cyl8, mats.darkSteel);
  speaker.rotation.x = Math.PI * 0.5;
  speaker.scale.set(0.08, 0.02, 0.08);
  speaker.position.set(0, 0.32, 0.245);
  group.add(speaker);

  // Seated legs & arms
  for (const side of [-1, 1]) {
    const foot = new THREE.Mesh(geo.sphere, furMat);
    foot.scale.set(0.18, 0.14, 0.28);
    foot.position.set(side * 0.18, 0.1, 0.22);
    foot.castShadow = true;
    group.add(foot);

    const arm = new THREE.Mesh(geo.sphere, furMat);
    arm.scale.set(0.14, 0.26, 0.14);
    arm.position.set(side * 0.25, 0.42, 0.08);
    arm.rotation.z = side * (0.35 - e * 0.25);
    arm.castShadow = true;
    group.add(arm);
  }

  // Cheerful bow tie (shifts to bruised crimson/brown with erosion)
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(geo.cone, bowMat);
    wing.scale.set(0.09, 0.14, 0.06);
    wing.position.set(side * 0.075, 0.58, 0.19);
    wing.rotation.z = side * Math.PI * 0.5;
    group.add(wing);
  }

  // Head pivot (tilts gradually into an eerie staring angle as sigmoid erosion rises)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.72, 0.02);
  headPivot.rotation.set(e * 0.14, 0, e * 0.26);

  const head = new THREE.Mesh(geo.sphere, furMat);
  head.scale.set(0.4, 0.38, 0.38);
  head.castShadow = true;
  head.receiveShadow = true;
  headPivot.add(head);

  // Twin long plush ears — right ear droops noticeably as the Predator corrupts the playplace
  for (const side of [-1, 1]) {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.11, 0.18, -0.02);
    earPivot.rotation.z = side === 1 ? -0.14 - e * 0.72 : 0.12 + e * 0.08;
    earPivot.rotation.x = side === 1 ? e * 0.35 : -0.05;

    const earOuter = new THREE.Mesh(geo.sphere, furMat);
    earOuter.scale.set(0.11, 0.44, 0.08);
    earOuter.position.y = 0.22;
    earOuter.castShadow = true;
    earPivot.add(earOuter);

    const earInner = new THREE.Mesh(geo.sphere, innerMat);
    earInner.scale.set(0.065, 0.34, 0.04);
    earInner.position.set(0, 0.21, 0.032);
    earPivot.add(earInner);
    headPivot.add(earPivot);
  }

  // Button eyes (expand slightly and darken into glassy voids as erosion deepens)
  const eyeScale = 0.044 + e * 0.016;
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(geo.sphere, eyeMat);
    eye.scale.set(eyeScale, eyeScale, eyeScale * 0.65);
    eye.position.set(side * 0.095, 0.03, 0.175);
    headPivot.add(eye);
  }

  // Nose & stitched smile bar
  const nose = new THREE.Mesh(geo.sphere, innerMat);
  nose.scale.set(0.055, 0.038, 0.04);
  nose.position.set(0, -0.02, 0.195);
  headPivot.add(nose);

  const smile = new THREE.Mesh(geo.box, eyeMat);
  smile.scale.set(0.09 + e * 0.07, 0.014, 0.014);
  smile.position.set(0, -0.075, 0.188);
  headPivot.add(smile);

  group.add(headPivot);
  group.userData.headPivot = headPivot;
  group.userData.disposableMats = disposableMats;
  return group;
}

/**
 * Interactive Comfort Anchor Props for other biomes (Arcade Cabinet, House Mantel Radio, Pool Intercom)
 * so every level the player turns into a comfort zone has a familiar voice that gradually turns hostile!
 */
export function buildComfortVoiceProp(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  kind: 'arcade_cab' | 'radio' | 'intercom',
  erosion01: number,
): THREE.Group {
  const group = new THREE.Group();
  const e = THREE.MathUtils.clamp(erosion01, 0, 1);

  if (kind === 'arcade_cab') {
    addContactShadow(group, mats, geo, 0.95, 0.95);
    const body = new THREE.Mesh(geo.box, mats.arcadeTerracotta);
    body.scale.set(0.76, 1.72, 0.72);
    body.position.set(0, 0.86, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const screenCol = new THREE.Color(0x52d4ff).lerp(new THREE.Color(0xd42228), e * 0.85);
    const screenMat = mats.createFluorescentMaterial(screenCol.getHex(), 1.5 - e * 0.4);
    const screen = new THREE.Mesh(geo.plane, screenMat);
    screen.scale.set(0.58, 0.44, 1);
    screen.position.set(0, 1.24, 0.37);
    screen.rotation.x = -0.18;
    group.add(screen);

    const deck = new THREE.Mesh(geo.box, mats.darkSteel);
    deck.scale.set(0.78, 0.12, 0.36);
    deck.position.set(0, 0.92, 0.44);
    group.add(deck);

    const marquee = new THREE.Mesh(geo.plane, screenMat);
    marquee.scale.set(0.66, 0.18, 1);
    marquee.position.set(0, 1.62, 0.37);
    group.add(marquee);

    group.userData.disposableMat = screenMat;
  } else if (kind === 'radio') {
    const casing = new THREE.Mesh(geo.box, mats.warmWood);
    casing.scale.set(0.46, 0.28, 0.24);
    casing.position.set(0, 0.56, 0);
    casing.castShadow = true;
    group.add(casing);

    const dialCol = new THREE.Color(0xffc978).lerp(new THREE.Color(0xff3824), e * 0.85);
    const dialMat = mats.createFluorescentMaterial(dialCol.getHex(), 1.2);
    const dial = new THREE.Mesh(geo.plane, dialMat);
    dial.scale.set(0.28, 0.08, 1);
    dial.position.set(0, 0.61, 0.125);
    group.add(dial);

    const stand = new THREE.Mesh(geo.box, mats.warmWood);
    stand.scale.set(0.56, 0.42, 0.34);
    stand.position.set(0, 0.21, 0);
    group.add(stand);

    group.userData.disposableMat = dialMat;
  } else {
    // Wall/pedestal metallic intercom box (Poolrooms / School / Supermarket)
    const pole = new THREE.Mesh(geo.cyl8, mats.brushedAluminum);
    pole.scale.set(0.06, 1.28, 0.06);
    pole.position.set(0, 0.64, 0);
    group.add(pole);

    const box = new THREE.Mesh(geo.box, mats.darkSteel);
    box.scale.set(0.28, 0.36, 0.14);
    box.position.set(0, 1.32, 0);
    box.castShadow = true;
    group.add(box);

    const ledCol = new THREE.Color(0x4cf098).lerp(new THREE.Color(0xff2a20), e);
    const ledMat = mats.createFluorescentMaterial(ledCol.getHex(), 1.8);
    const led = new THREE.Mesh(geo.sphere, ledMat);
    led.scale.set(0.036, 0.036, 0.036);
    led.position.set(0.07, 1.42, 0.08);
    group.add(led);
    group.userData.disposableMat = ledMat;
  }

  return group;
}

/**
 * Predator Trauma-Bleed Intrusive Setpiece (`enem_AI.md` Hard Rules #4 & #5):
 * Subtly projects elements from the player's AVOIDED level into their COMFORT ZONE as erosion rises!
 * Example: When Playrooms is the comfort zone & House is avoided, an out-of-place dark household
 * dining chair, crooked painting, and cracked door frame intrude onto the bright green playplace turf.
 */
export function buildTraumaBleedProp(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  bleedBiome: BiomeType,
  erosion01: number,
): THREE.Group {
  const group = new THREE.Group();
  const e = THREE.MathUtils.clamp(erosion01, 0, 1);

  if (bleedBiome === 'house') {
    // Out-of-place dark oak domestic chair angled harshly toward the player + crooked fallen frame
    const chair = new THREE.Group();
    const seat = new THREE.Mesh(geo.box, mats.warmWood);
    seat.scale.set(0.48, 0.055, 0.48);
    seat.position.y = 0.46;
    seat.castShadow = true;
    chair.add(seat);

    const back = new THREE.Mesh(geo.box, mats.warmWood);
    back.scale.set(0.48, 0.6, 0.055);
    back.position.set(0, 0.78, -0.22);
    back.castShadow = true;
    chair.add(back);

    for (const lx of [-0.2, 0.2]) {
      for (const lz of [-0.2, 0.2]) {
        const leg = new THREE.Mesh(geo.box, mats.warmWood);
        leg.scale.set(0.05, 0.46, 0.05);
        leg.position.set(lx, 0.23, lz);
        chair.add(leg);
      }
    }
    if (e > 0.62) {
      // At deeper erosion, chair lies knocked on its side as if shoved in anger!
      chair.rotation.set(0, 0.45, Math.PI * 0.48);
      chair.position.set(0, 0.24, 0);
    }
    group.add(chair);

    // Fallen cracked family painting face-up on the floor beside the chair
    const frame = new THREE.Mesh(geo.box, mats.warmWood);
    frame.scale.set(0.72, 0.04, 0.56);
    frame.position.set(0.78, 0.025, 0.42);
    frame.rotation.y = 0.65;
    group.add(frame);

    const art = new THREE.Mesh(geo.plane, mats.housePainting);
    art.rotation.x = -Math.PI * 0.5;
    art.rotation.z = -0.65;
    art.scale.set(0.62, 0.46, 1);
    art.position.set(0.78, 0.05, 0.42);
    group.add(art);
  } else if (bleedBiome === 'school') {
    // Out-of-place corrupted reprimand easel chalkboard standing alone
    const easel = new THREE.Mesh(geo.box, mats.chalkboardCorrupted);
    easel.scale.set(1.2, 0.92, 0.06);
    easel.position.set(0, 1.35, 0);
    easel.castShadow = true;
    group.add(easel);
    for (const sx of [-0.46, 0.46]) {
      const leg = new THREE.Mesh(geo.box, mats.warmWood);
      leg.scale.set(0.06, 1.75, 0.06);
      leg.position.set(sx, 0.88, 0);
      group.add(leg);
    }
  } else if (bleedBiome === 'emerald') {
    // Stark dark corridor beacon standing anomalously on the floor casting sickly green glow
    const post = new THREE.Mesh(geo.box, mats.darkSteel);
    post.scale.set(0.42, 0.72, 0.22);
    post.position.set(0, 0.36, 0);
    post.castShadow = true;
    group.add(post);

    const glow = new THREE.Mesh(geo.plane, mats.emeraldBaseboardLight);
    glow.scale.set(0.32, 0.22, 1);
    glow.position.set(0, 0.44, 0.116);
    group.add(glow);
  } else {
    // Crooked NO EXIT sign + static CRT monitor staring silently
    const tv = buildCrtTelevision(mats, geo);
    group.add(tv);
  }

  return group;
}

/**
 * Surreal, Disorienting Architectural Props for Neural AI-Synthesized Levels:
 * Every theme violates spatial intuition (unattached floating doorways, upside-down ceiling chairs,
 * cyclopean monoliths with glowing slits, watching mannequins, misaligned desks, uncanny effigies).
 */
export function buildNeuralSurrealProp(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  spec: SynthesizedLevelBlueprint,
  accentMat: THREE.MeshStandardMaterial,
  rng: SeededRandom,
  ceilingHeight: number,
): THREE.Group {
  const group = new THREE.Group();
  const spawnedMannequins: THREE.Group[] = [];

  if (spec.propTheme === 'floating_doors') {
    // Free-standing unattached doorway suspended slightly off the floor with no wall around it!
    const hoverY = rng.range(0.18, 0.55);
    const frameGroup = new THREE.Group();
    frameGroup.position.y = hoverY;
    frameGroup.rotation.z = rng.range(-0.07, 0.07);

    for (const sx of [-0.6, 0.6]) {
      const jamb = new THREE.Mesh(geo.box, mats.darkSteel);
      jamb.scale.set(0.11, 2.3, 0.16);
      jamb.position.set(sx, 1.15, 0);
      jamb.castShadow = true;
      frameGroup.add(jamb);
    }
    const lintel = new THREE.Mesh(geo.box, mats.darkSteel);
    lintel.scale.set(1.32, 0.12, 0.18);
    lintel.position.set(0, 2.3, 0);
    frameGroup.add(lintel);

    // Thin glowing neural hairline outlining the impossible void doorway
    const strip = new THREE.Mesh(geo.box, accentMat);
    strip.scale.set(1.1, 0.035, 0.04);
    strip.position.set(0, 2.21, 0);
    frameGroup.add(strip);

    const ajarLeaf = new THREE.Mesh(geo.box, mats.doorWoodPanel);
    ajarLeaf.scale.set(1.08, 2.2, 0.06);
    ajarLeaf.position.set(-0.04, 1.12, 0.28);
    ajarLeaf.rotation.y = rng.range(0.35, 1.1);
    ajarLeaf.castShadow = true;
    frameGroup.add(ajarLeaf);

    group.add(frameGroup);
    addContactShadow(group, mats, geo, 1.4, 0.7);
  } else if (spec.propTheme === 'inverted_chairs') {
    // Uncanny wooden chairs bolted UPSIDE DOWN to the ceiling directly overhead!
    for (let i = 0; i < 2; i++) {
      const chair = new THREE.Group();
      const seat = new THREE.Mesh(geo.box, mats.warmWood);
      seat.scale.set(0.48, 0.055, 0.48);
      seat.position.y = 0.46;
      chair.add(seat);

      const back = new THREE.Mesh(geo.box, mats.warmWood);
      back.scale.set(0.48, 0.62, 0.055);
      back.position.set(0, 0.78, -0.22);
      chair.add(back);

      for (const lx of [-0.2, 0.2]) {
        for (const lz of [-0.2, 0.2]) {
          const leg = new THREE.Mesh(geo.box, mats.warmWood);
          leg.scale.set(0.05, 0.46, 0.05);
          leg.position.set(lx, 0.23, lz);
          chair.add(leg);
        }
      }

      // Flip completely upside down and anchor to the ceiling!
      chair.rotation.x = Math.PI;
      chair.rotation.y = rng.range(0, Math.PI * 2);
      chair.position.set(
        (i === 0 ? -0.9 : 0.9) + rng.range(-0.35, 0.35),
        Math.min(ceilingHeight - 0.02, 5.2),
        rng.range(-1.1, 1.1),
      );
      group.add(chair);
    }
    // Single tilted chair on the floor staring at the player
    const floorChair = new THREE.Mesh(geo.box, mats.warmWood);
    floorChair.scale.set(0.5, 0.5, 0.5);
    floorChair.position.set(0, 0.25, 0);
    floorChair.rotation.set(0.18, rng.range(0, Math.PI), 0.14);
    floorChair.castShadow = true;
    group.add(floorChair);
  } else if (spec.propTheme === 'monolith_pillars') {
    // Tall dark cyclopean monolith slab with a razor-thin vertical emissive seam
    const h = Math.min(ceilingHeight - 0.15, rng.range(2.8, 7.6));
    const slab = new THREE.Mesh(geo.box, mats.darkSteel);
    slab.scale.set(0.95, h, 0.36);
    slab.position.set(0, h * 0.5, 0);
    slab.castShadow = true;
    slab.receiveShadow = true;
    group.add(slab);

    const slit = new THREE.Mesh(geo.box, accentMat);
    slit.scale.set(0.05, h * 0.86, 0.38);
    slit.position.set(0, h * 0.5, 0);
    group.add(slit);
    addContactShadow(group, mats, geo, 1.35, 0.85);
  } else if (spec.propTheme === 'watching_mannequins') {
    for (const [mx, mz] of [[-0.65, -0.35], [0.65, 0.45]] as const) {
      const m = buildCreepyMannequin(mats, geo, rng);
      m.position.set(mx, 0, mz);
      m.rotation.y = rng.range(0, Math.PI * 2);
      group.add(m);
      spawnedMannequins.push(m);
    }
  } else if (spec.propTheme === 'plush_effigies') {
    // Unsettling oversized plush bunny seated on a stark brutalist plinth under harsh contrast
    const plinth = new THREE.Mesh(geo.box, mats.darkSteel);
    plinth.scale.set(1.1, 0.85, 1.1);
    plinth.position.set(0, 0.425, 0);
    plinth.castShadow = true;
    group.add(plinth);

    const bunny = buildPlayroomPlushBunny(mats, geo, Math.min(1, spec.disorientationFactor));
    bunny.position.set(0, 0.85, 0);
    bunny.scale.setScalar(1.35);
    group.add(bunny);

    const ring = new THREE.Mesh(geo.box, accentMat);
    ring.scale.set(1.16, 0.04, 1.16);
    ring.position.set(0, 0.84, 0);
    group.add(ring);
  } else {
    // endless_desks: crooked office desk + static CRT television angled weirdly
    const desk = new THREE.Mesh(geo.box, mats.warmWood);
    desk.scale.set(1.45, 0.08, 0.78);
    desk.position.set(0, 0.74, 0);
    desk.castShadow = true;
    group.add(desk);

    for (const lx of [-0.64, 0.64]) {
      for (const lz of [-0.32, 0.32]) {
        const leg = new THREE.Mesh(geo.box, mats.darkSteel);
        leg.scale.set(0.055, 0.74, 0.055);
        leg.position.set(lx, 0.37, lz);
        group.add(leg);
      }
    }

    const tv = buildCrtTelevision(mats, geo);
    tv.position.set(0, 0.78, 0);
    tv.scale.setScalar(0.68);
    tv.rotation.y = rng.range(-0.6, 0.6);
    group.add(tv);
    addContactShadow(group, mats, geo, 1.65, 0.95);
  }

  group.userData.mannequins = spawnedMannequins;
  return group;
}

export type DoorwayStyle = 'house' | 'school' | 'office' | 'industrial' | 'arcade' | 'library' | 'neural';

/**
 * REAL Carved Walk-Through Interior Doorway Wall (eliminates flat blatant box walls!):
 * Builds solid left & right wall piers, upper header/transom wall, molded 3D door jambs,
 * baseboards, optional wired-glass transom (School), and a physically ajar 3D door leaf
 * swung cleanly out of the walking centerline!
 */
export function buildWalkthroughDoorwayWall(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  wallMat: THREE.Material,
  wallSpan: number,
  height: number,
  wallThickness: number,
  openingWidth: number,
  doorHeight: number,
  style: DoorwayStyle,
  rng: SeededRandom,
  accentMat?: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  const safeOpenW = Math.min(wallSpan - 1.2, Math.max(1.55, openingWidth));
  const safeDoorH = Math.min(height - 0.28, Math.max(2.15, doorHeight));
  const pierW = (wallSpan - safeOpenW) * 0.5;
  const pierCenterX = safeOpenW * 0.5 + pierW * 0.5;

  const trimMat =
    style === 'house'
      ? mats.houseTrimWhite
      : style === 'library'
        ? mats.warmWood
        : style === 'arcade'
          ? mats.arcadeTerracotta
          : style === 'neural' && accentMat
            ? mats.darkSteel
            : mats.darkSteel;

  const baseboardMat =
    style === 'house' ? mats.houseTrimWhite : style === 'library' ? mats.warmWood : mats.baseboard;

  // 1. Left & Right Solid Wall Piers framing the real doorway opening
  for (const side of [-1, 1]) {
    const pier = new THREE.Mesh(geo.box, wallMat);
    pier.scale.set(pierW, height - 0.01, wallThickness);
    pier.position.set(side * pierCenterX, (height - 0.01) * 0.5, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);

    // Molded floor baseboard on both faces of each pier
    const bb = new THREE.Mesh(geo.box, baseboardMat);
    bb.scale.set(pierW + 0.01, 0.14, wallThickness + 0.045);
    bb.position.set(side * pierCenterX, 0.07, 0);
    group.add(bb);

    // Crown molding or upper frieze trim for House & Library
    if (style === 'house' || style === 'library') {
      const crown = new THREE.Mesh(geo.box, trimMat);
      crown.scale.set(pierW + 0.01, 0.11, wallThickness + 0.055);
      crown.position.set(side * pierCenterX, height - 0.06, 0);
      group.add(crown);
    }

    // Solid 3D door jamb casing flanking the opening
    const jamb = new THREE.Mesh(geo.box, trimMat);
    jamb.scale.set(0.11, safeDoorH + 0.06, wallThickness + 0.08);
    jamb.position.set(side * (safeOpenW * 0.5 - 0.03), safeDoorH * 0.5, 0);
    jamb.castShadow = true;
    group.add(jamb);
  }

  // 2. Upper Header / Transom Wall spanning seamlessly from door lintel to ceiling
  const headerH = height - safeDoorH;
  if (headerH > 0.04) {
    const header = new THREE.Mesh(geo.box, wallMat);
    header.scale.set(safeOpenW + 0.06, headerH, wallThickness);
    header.position.set(0, safeDoorH + headerH * 0.5, 0);
    header.castShadow = true;
    header.receiveShadow = true;
    group.add(header);
  }

  // Molded lintel header trim across top of doorway
  const lintel = new THREE.Mesh(geo.box, trimMat);
  lintel.scale.set(safeOpenW + 0.24, 0.12, wallThickness + 0.09);
  lintel.position.set(0, safeDoorH + 0.04, 0);
  group.add(lintel);

  // School transom window glass above classroom doorway
  if (style === 'school' && headerH > 0.55) {
    const transom = new THREE.Mesh(geo.box, mats.storefrontGlass);
    transom.scale.set(safeOpenW - 0.14, Math.min(0.42, headerH - 0.18), wallThickness + 0.03);
    transom.position.set(0, safeDoorH + 0.3, 0);
    group.add(transom);
  }

  // Neural or Arcade glowing doorway header accent bar
  if ((style === 'neural' || style === 'arcade') && accentMat) {
    const glowBar = new THREE.Mesh(geo.box, accentMat);
    glowBar.scale.set(safeOpenW + 0.08, 0.045, wallThickness + 0.11);
    glowBar.position.set(0, safeDoorH + 0.12, 0);
    group.add(glowBar);
  }

  // Ground threshold sill strip
  const sill = new THREE.Mesh(geo.box, style === 'house' ? mats.warmWood : mats.darkSteel);
  sill.scale.set(safeOpenW, 0.024, wallThickness + 0.06);
  sill.position.set(0, 0.012, 0);
  group.add(sill);

  // 3. Physically swung-open 3D door leaf (hinged cleanly against one jamb so player walks straight through!)
  if (style !== 'arcade' && rng.chance(0.76)) {
    const swingSide = rng.chance(0.5) ? -1 : 1;
    const doorW = Math.min(1.06, safeOpenW * 0.56);
    const doorPivot = new THREE.Group();
    doorPivot.position.set(swingSide * (safeOpenW * 0.5 - 0.06), 0, wallThickness * 0.45);
    // Open wide (95..125 degrees) so it adds realistic architectural silhouettes without blocking movement!
    doorPivot.rotation.y = swingSide * (Math.PI * 0.56 + rng.range(0.05, 0.24));

    const leafMat =
      style === 'industrial' ? mats.darkSteel : style === 'school' ? mats.warmWood : mats.doorWoodPanel;
    const leaf = new THREE.Mesh(geo.box, leafMat);
    leaf.scale.set(doorW, safeDoorH - 0.05, 0.055);
    leaf.position.set(-swingSide * (doorW * 0.5), (safeDoorH - 0.05) * 0.5, 0);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    doorPivot.add(leaf);

    const knob = new THREE.Mesh(geo.box, mats.brassHardware);
    knob.scale.set(0.11, 0.032, 0.09);
    knob.position.set(-swingSide * (doorW - 0.13), 1.02, 0);
    doorPivot.add(knob);
    group.add(doorPivot);
  }

  return group;
}

/**
 * REAL Carved Wide Architectural Archway Wall (Poolrooms Roman arches, Mall atrium arches,
 * Playrooms rounded portals, Neural monolithic arches).
 */
export function buildArchitecturalArchwayWall(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  wallMat: THREE.Material,
  accentMat: THREE.Material,
  wallSpan: number,
  height: number,
  wallThickness: number,
  openingWidth: number,
  springHeight: number,
): THREE.Group {
  const group = new THREE.Group();
  const safeOpenW = Math.min(wallSpan - 1.2, Math.max(2.5, openingWidth));
  const pierW = (wallSpan - safeOpenW) * 0.5;
  const pierX = safeOpenW * 0.5 + pierW * 0.5;
  const safeSpring = Math.min(height - 1.15, Math.max(2.1, springHeight));
  const archRise = Math.min(1.35, (height - safeSpring) * 0.62);

  // Left & right thick structural piers
  for (const side of [-1, 1]) {
    const pier = new THREE.Mesh(geo.box, wallMat);
    pier.scale.set(pierW, height - 0.01, wallThickness + 0.14);
    pier.position.set(side * pierX, (height - 0.01) * 0.5, 0);
    pier.castShadow = true;
    pier.receiveShadow = true;
    group.add(pier);

    // Architectural capital collar at arch springing point
    const cap = new THREE.Mesh(geo.box, accentMat);
    cap.scale.set(pierW + 0.14, 0.18, wallThickness + 0.24);
    cap.position.set(side * pierX, safeSpring, 0);
    group.add(cap);
  }

  // Segmented curved arch voussoirs spanning the opening
  const segments = 7;
  const radiusX = safeOpenW * 0.5;
  for (let i = 0; i < segments; i++) {
    const a = ((i + 0.5) / segments) * Math.PI;
    const vx = Math.cos(a) * radiusX;
    const vy = safeSpring + Math.sin(a) * archRise;
    const seg = new THREE.Mesh(geo.box, wallMat);
    seg.scale.set((safeOpenW / segments) * 1.28, 0.42, wallThickness + 0.1);
    seg.position.set(vx, vy, 0);
    seg.rotation.z = Math.atan2(Math.cos(a) * archRise, -Math.sin(a) * radiusX);
    seg.castShadow = true;
    seg.receiveShadow = true;
    group.add(seg);
  }

  // Upper spandrel wall sealing the arch cleanly into the ceiling
  const topY = safeSpring + archRise * 0.85;
  const spandrelH = height - topY;
  if (spandrelH > 0.05) {
    const spandrel = new THREE.Mesh(geo.box, wallMat);
    spandrel.scale.set(safeOpenW + 0.2, spandrelH, wallThickness);
    spandrel.position.set(0, topY + spandrelH * 0.5, 0);
    spandrel.receiveShadow = true;
    group.add(spandrel);
  }

  return group;
}

/**
 * Biome-Specific 3D Overhead Ceiling Architecture (trusses, ducts, coffered beams,
 * barrel ribs, dropped soffits) so NO two levels share flat plain square ceilings!
 */
export function buildCeilingArchitecture(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  biome: BiomeType,
  height: number,
  cellSize: number,
  accentMat?: THREE.Material,
): THREE.Group | null {
  const group = new THREE.Group();

  if (biome === 'supermarket') {
    // Exposed dark steel industrial roof trusses + overhead silver galvanized HVAC duct!
    for (const tz of [-2.4, 2.4]) {
      const chord = new THREE.Mesh(geo.box, mats.darkSteel);
      chord.scale.set(cellSize - 0.1, 0.22, 0.14);
      chord.position.set(0, height - 0.26, tz);
      group.add(chord);
    }
    const duct = new THREE.Mesh(geo.box, mats.brushedAluminum);
    duct.scale.set(0.62, 0.34, cellSize - 0.06);
    duct.position.set(-2.3, height - 0.46, 0);
    group.add(duct);
    return group;
  }

  if (biome === 'library') {
    // Deep warm timber coffered ceiling beams crossing in an architectural grid
    for (const bx of [-3.6, 0, 3.6]) {
      const beam = new THREE.Mesh(geo.box, mats.warmWood);
      beam.scale.set(0.26, 0.34, cellSize - 0.05);
      beam.position.set(bx, height - 0.17, 0);
      group.add(beam);
    }
    const cross = new THREE.Mesh(geo.box, mats.warmWood);
    cross.scale.set(cellSize - 0.05, 0.3, 0.26);
    cross.position.set(0, height - 0.15, 0);
    group.add(cross);
    return group;
  }

  if (biome === 'poolrooms' && height > 6) {
    // Soaring tiled transverse cathedral ribs spanning the 11.5m pool vault
    for (const rz of [-3.5, 3.5]) {
      const rib = new THREE.Mesh(geo.box, mats.poolTileWhite);
      rib.scale.set(cellSize - 0.1, 0.72, 0.48);
      rib.position.set(0, height - 0.36, rz);
      group.add(rib);
    }
    return group;
  }

  if (biome === 'backrooms') {
    // Dropped office bulkhead beam breaking the monotony of the acoustic grid
    const soffit = new THREE.Mesh(geo.box, mats.hallwayWall);
    soffit.scale.set(cellSize - 0.08, 0.42, 0.56);
    soffit.position.set(0, height - 0.21, -2.6);
    group.add(soffit);
    return group;
  }

  if (biome === 'school') {
    // Institutional corridor ceiling bulkhead & metallic conduit pipes
    const bulk = new THREE.Mesh(geo.box, mats.schoolWall);
    bulk.scale.set(0.45, 0.28, cellSize - 0.08);
    bulk.position.set(0, height - 0.14, 0);
    group.add(bulk);
    const pipe = new THREE.Mesh(geo.cyl8, mats.brushedAluminum);
    pipe.rotation.x = Math.PI * 0.5;
    pipe.scale.set(0.07, cellSize - 0.1, 0.07);
    pipe.position.set(1.3, height - 0.18, 0);
    group.add(pipe);
    return group;
  }

  if (biome === 'emerald') {
    // Heavy brutalist dark ceiling ribs every 2.6m for claustrophobic tunnel rhythm
    for (const rz of [-2.6, 0, 2.6]) {
      const rib = new THREE.Mesh(geo.box, mats.darkSteel);
      rib.scale.set(cellSize - 0.2, 0.32, 0.28);
      rib.position.set(0, height - 0.16, rz);
      group.add(rib);
    }
    return group;
  }

  if (biome === 'playrooms') {
    // Warm timber indoor playhouse ceiling rafters
    for (const rz of [-2.4, 2.4]) {
      const rafter = new THREE.Mesh(geo.box, mats.playroomWoodBark);
      rafter.scale.set(cellSize - 0.1, 0.28, 0.24);
      rafter.position.set(0, height - 0.22, rz);
      group.add(rafter);
    }
    return group;
  }

  if (biome === 'arcade') {
    // Recessed stepped theater soffit border
    const step = new THREE.Mesh(geo.box, mats.arcadeTerracotta);
    step.scale.set(cellSize - 0.1, 0.26, 0.42);
    step.position.set(0, height - 0.13, 0);
    group.add(step);
    return group;
  }

  if (biome === 'neural' && accentMat) {
    // Tilted uncanny brutalist overhead slab with glowing neural seam
    const beam = new THREE.Mesh(geo.box, mats.darkSteel);
    beam.scale.set(cellSize - 0.2, 0.38, 0.55);
    beam.position.set(0, height - 0.24, 0);
    beam.rotation.y = 0.22;
    group.add(beam);

    const slit = new THREE.Mesh(geo.box, accentMat);
    slit.scale.set(cellSize - 0.4, 0.04, 0.06);
    slit.position.set(0, height - 0.44, 0);
    slit.rotation.y = 0.22;
    group.add(slit);
    return group;
  }

  return null;
}

/**
 * Abandoned Supermarket Tall Double-Sided Metal Shelving Gondola Aisle:
 * Creates genuine narrow grocery store aisles with bare empty metal shelves, price strips,
 * and scattered forgotten boxes so Supermarket never feels like an empty box!
 */
export function buildSupermarketShelvingAisle(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
): THREE.Group {
  const group = new THREE.Group();
  const len = 5.2;
  const h = 2.35;

  // Center metal pegboard spine
  const spine = new THREE.Mesh(geo.box, mats.houseTrimWhite);
  spine.scale.set(0.1, h, len);
  spine.position.set(0, h * 0.5, 0);
  spine.castShadow = true;
  spine.receiveShadow = true;
  group.add(spine);

  // 4 tiers of bare off-white steel shelves jutting out both sides
  for (const sy of [0.16, 0.78, 1.38, 1.98]) {
    const shelf = new THREE.Mesh(geo.box, mats.brushedAluminum);
    shelf.scale.set(1.06, 0.055, len - 0.06);
    shelf.position.set(0, sy, 0);
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    group.add(shelf);
  }

  // Steel endcap posts + red/yellow faded aisle sign topper
  for (const sz of [-len * 0.5, len * 0.5]) {
    const post = new THREE.Mesh(geo.box, mats.darkSteel);
    post.scale.set(1.08, h + 0.08, 0.09);
    post.position.set(0, (h + 0.08) * 0.5, sz);
    group.add(post);
  }

  const topper = new THREE.Mesh(geo.box, mats.cautionYellow);
  topper.scale.set(0.42, 0.22, 0.06);
  topper.position.set(0, h + 0.25, len * 0.5);
  group.add(topper);

  addContactShadow(group, mats, geo, 1.35, len + 0.35);
  return group;
}

/**
 * Realistic Level 0 Backrooms Architectural Wall Details:
 * Grounded electrical outlet faceplate, stamped metal return-air vent grille, and subtle light switch box.
 * Mounts cleanly flush against any closed wall or corridor furring face (local +Z faces into room).
 */
export function buildBackroomsWallDetail(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  rng: SeededRandom,
): THREE.Group {
  const group = new THREE.Group();

  // Duplex electrical wall outlet near baseboard (authentic 0.36m off floor)
  const ox = rng.range(-1.4, 1.4);
  const plate = new THREE.Mesh(geo.box, mats.houseTrimWhite);
  plate.scale.set(0.085, 0.13, 0.014);
  plate.position.set(ox, 0.36, 0.008);
  group.add(plate);

  for (const sy of [0.335, 0.385]) {
    const slot = new THREE.Mesh(geo.box, mats.darkSteel);
    slot.scale.set(0.044, 0.028, 0.016);
    slot.position.set(ox, sy, 0.01);
    group.add(slot);
  }

  // Metal HVAC return-air vent grille near floor or upper soffit
  if (rng.chance(0.7)) {
    const vx = ox > 0 ? -rng.range(0.65, 1.45) : rng.range(0.65, 1.45);
    const highVent = rng.chance(0.45);
    const vy = highVent ? 2.45 : 0.42;
    const frame = new THREE.Mesh(geo.box, mats.brushedAluminum);
    frame.scale.set(0.46, 0.24, 0.022);
    frame.position.set(vx, vy, 0.012);
    group.add(frame);

    const cavity = new THREE.Mesh(geo.box, mats.darkInterior);
    cavity.scale.set(0.4, 0.18, 0.018);
    cavity.position.set(vx, vy, 0.017);
    group.add(cavity);

    for (let i = 0; i < 4; i++) {
      const louver = new THREE.Mesh(geo.box, mats.brushedAluminum);
      louver.scale.set(0.39, 0.014, 0.016);
      louver.position.set(vx, vy - 0.06 + i * 0.04, 0.024);
      louver.rotation.x = 0.25;
      group.add(louver);
    }
  }

  // Aged commercial light switch plate (1.18m height)
  if (rng.chance(0.55)) {
    const sx = rng.range(-1.1, 1.1);
    const swPlate = new THREE.Mesh(geo.box, mats.houseTrimWhite);
    swPlate.scale.set(0.08, 0.125, 0.015);
    swPlate.position.set(sx, 1.18, 0.008);
    group.add(swPlate);

    const toggle = new THREE.Mesh(geo.box, mats.darkSteel);
    toggle.scale.set(0.018, 0.036, 0.026);
    toggle.position.set(sx, 1.18, 0.018);
    toggle.rotation.x = -0.3;
    group.add(toggle);
  }

  return group;
}

export type ImpossibleGeometryVariant =
  | 'ceiling_stairs'
  | 'nested_hallway'
  | 'inverted_doorway'
  | 'skewed_pillars';

/**
 * Phase 1+ Non-Euclidean Impossible Geometry Setpieces:
 * Realistic commercial drywall/carpet/wood construction obeying impossible architectural rules —
 * stairs terminating dead into the solid drop ceiling, recursively shrinking hallway portals,
 * an upside-down office door bolted cleanly to the ceiling, or gravity-warped leaning columns.
 */
export function buildImpossibleGeometrySetpiece(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  variant: ImpossibleGeometryVariant,
  height: number,
  rng: SeededRandom,
): THREE.Group {
  const group = new THREE.Group();

  if (variant === 'ceiling_stairs') {
    // 10 carpeted steps climbing straight up into the solid acoustic ceiling with a dead drywall stopper!
    const steps = 10;
    const width = 1.48;
    const totalDepth = 2.6;
    const totalRise = Math.min(height - 0.18, 2.85);
    const stepD = totalDepth / steps;
    const stepH = totalRise / steps;

    for (let i = 0; i < steps; i++) {
      const h = (i + 1) * stepH;
      const tread = new THREE.Mesh(geo.box, mats.hallwayCarpet);
      tread.scale.set(width, h, stepD + 0.02);
      tread.position.set(0, h * 0.5, totalDepth * 0.5 - stepD * (i + 0.5));
      tread.castShadow = true;
      tread.receiveShadow = true;
      group.add(tread);

      const nosing = new THREE.Mesh(geo.box, mats.baseboard);
      nosing.scale.set(width + 0.02, 0.025, 0.035);
      nosing.position.set(0, h, totalDepth * 0.5 - stepD * i);
      group.add(nosing);
    }

    // Drywall side stringer & solid dead-end bulkhead directly blocking the top step at ceiling level
    const sideWall = new THREE.Mesh(geo.box, mats.hallwayWall);
    sideWall.scale.set(0.14, height - 0.02, totalDepth + 0.12);
    sideWall.position.set(-width * 0.5 - 0.07, (height - 0.02) * 0.5, 0);
    sideWall.castShadow = true;
    sideWall.receiveShadow = true;
    group.add(sideWall);

    // Steel handrail running straight into the solid ceiling tile!
    const railLen = Math.hypot(totalDepth, totalRise);
    const railAngle = Math.atan2(totalRise, totalDepth);
    const rail = new THREE.Mesh(geo.cyl8, mats.brushedAluminum);
    rail.scale.set(0.052, railLen, 0.052);
    rail.position.set(width * 0.5 - 0.04, totalRise * 0.5 + 0.65, 0);
    rail.rotation.x = Math.PI * 0.5 - railAngle;
    group.add(rail);

    addContactShadow(group, mats, geo, width + 0.35, totalDepth + 0.35);
    return group;
  }

  if (variant === 'nested_hallway') {
    // Recursively shrinking office doorway frames telescoping into an impossible pitch-black recess
    // Designed to mount flush against a closed wall (+Z faces out into the room)
    const frameCount = 5;
    let w = 2.05;
    let h = Math.min(2.38, height - 0.25);

    const abyss = new THREE.Mesh(geo.plane, mats.darkInterior);
    abyss.scale.set(w - 0.08, h - 0.05, 1);
    abyss.position.set(0, h * 0.5, 0.02);
    group.add(abyss);

    for (let i = 0; i < frameCount; i++) {
      const zOff = 0.06 + (frameCount - 1 - i) * 0.12;
      const thick = 0.085 - i * 0.008;
      const mat = i % 2 === 0 ? mats.warmWood : mats.hallwayWall;

      const left = new THREE.Mesh(geo.box, mat);
      left.scale.set(thick, h, 0.11);
      left.position.set(-w * 0.5, h * 0.5, zOff);
      left.castShadow = true;
      group.add(left);

      const right = new THREE.Mesh(geo.box, mat);
      right.scale.set(thick, h, 0.11);
      right.position.set(w * 0.5, h * 0.5, zOff);
      right.castShadow = true;
      group.add(right);

      const top = new THREE.Mesh(geo.box, mat);
      top.scale.set(w + thick, thick, 0.11);
      top.position.set(0, h, zOff);
      top.castShadow = true;
      group.add(top);

      // Tiny miniature baseboard strips inside each receding frame
      const miniBb = new THREE.Mesh(geo.box, mats.baseboard);
      miniBb.scale.set(w - thick, 0.055 * (1 - i * 0.12), 0.03);
      miniBb.position.set(0, 0.03, zOff - 0.02);
      group.add(miniBb);

      w *= 0.78;
      h *= 0.8;
    }

    return group;
  }

  if (variant === 'inverted_doorway') {
    // A full realistic office wooden door + trim frame bolted cleanly UPSIDE-DOWN flat on the ceiling!
    const doorW = 1.05;
    const doorH = 2.15;

    const frame = new THREE.Mesh(geo.box, mats.baseboard);
    frame.scale.set(doorW + 0.18, 0.09, doorH + 0.18);
    frame.position.set(0, height - 0.05, 0);
    group.add(frame);

    const leaf = new THREE.Mesh(geo.box, mats.doorWoodPanel);
    leaf.scale.set(doorW, 0.06, doorH);
    leaf.position.set(0, height - 0.08, 0);
    leaf.castShadow = true;
    group.add(leaf);

    // Brass doorknob hanging downward from the ceiling door!
    const knob = new THREE.Mesh(geo.sphere, mats.brassHardware);
    knob.scale.set(0.05, 0.05, 0.05);
    knob.position.set(doorW * 0.34, height - 0.14, 0.12);
    group.add(knob);

    // Subtle hanging rubber baseboard strip running along the ceiling edge beside it
    const ceilBb = new THREE.Mesh(geo.box, mats.baseboard);
    ceilBb.scale.set(2.8, 0.08, 0.04);
    ceilBb.position.set(0, height - 0.04, doorH * 0.5 + 0.25);
    group.add(ceilBb);

    return group;
  }

  // 'skewed_pillars': Pair of non-Euclidean leaning wallpaper columns & tilted drop-ceiling beam
  const leanSign = rng.chance(0.5) ? 1 : -1;
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(geo.box, mats.hallwayWall);
    pillar.scale.set(0.46, height + 0.25, 0.46);
    pillar.position.set(side * 1.15, height * 0.5, side * 0.45);
    pillar.rotation.z = leanSign * side * 0.14;
    pillar.rotation.x = side * 0.07;
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    group.add(pillar);

    const trim = new THREE.Mesh(geo.box, mats.baseboard);
    trim.scale.set(0.5, 0.14, 0.5);
    trim.position.set(side * 1.15 - leanSign * side * 0.2, 0.07, side * 0.45);
    group.add(trim);
  }

  const skewedBeam = new THREE.Mesh(geo.box, mats.hallwayWall);
  skewedBeam.scale.set(3.2, 0.44, 0.52);
  skewedBeam.position.set(0, height - 0.35, 0);
  skewedBeam.rotation.z = leanSign * 0.11;
  skewedBeam.rotation.y = 0.24;
  skewedBeam.castShadow = true;
  group.add(skewedBeam);

  return group;
}

/**
 * 1996 Facility Exit Clearance Terminal (grounded steel cart + beige CRT monitor + keyboard):
 * Sits unsuspectingly against the opening Backrooms corridor wall inviting the player to sign in
 * to unlock "Emergency Exit #01" — silently feeding their real name to the Predator AI!
 */
export function buildBackroomsIntakeTerminal(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
): THREE.Group {
  const group = new THREE.Group();
  addContactShadow(group, mats, geo, 1.05, 0.72);

  // Rolling industrial steel AV cart (grounded at y=0, 0.92m high)
  const topShelf = new THREE.Mesh(geo.box, mats.darkSteel);
  topShelf.scale.set(0.86, 0.05, 0.54);
  topShelf.position.set(0, 0.9, 0.3);
  topShelf.castShadow = true;
  topShelf.receiveShadow = true;
  group.add(topShelf);

  const midShelf = new THREE.Mesh(geo.box, mats.darkSteel);
  midShelf.scale.set(0.82, 0.04, 0.5);
  midShelf.position.set(0, 0.48, 0.3);
  group.add(midShelf);

  for (const lx of [-0.38, 0.38]) {
    for (const lz of [0.06, 0.54]) {
      const leg = new THREE.Mesh(geo.box, mats.brushedAluminum);
      leg.scale.set(0.045, 0.9, 0.045);
      leg.position.set(lx, 0.45, lz);
      group.add(leg);
    }
  }

  // 1996 beige CRT monitor casing + glowing green phosphor clearance display
  const monitor = new THREE.Mesh(geo.box, mats.houseTrimWhite);
  monitor.scale.set(0.56, 0.44, 0.4);
  monitor.position.set(0, 1.15, 0.26);
  monitor.castShadow = true;
  group.add(monitor);

  const screen = new THREE.Mesh(geo.plane, mats.intakeTerminalScreen);
  screen.scale.set(0.46, 0.31, 1);
  screen.position.set(0, 1.16, 0.465);
  group.add(screen);

  // Mechanical beige keyboard resting cleanly in front of CRT
  const keyboard = new THREE.Mesh(geo.box, mats.houseTrimWhite);
  keyboard.scale.set(0.46, 0.035, 0.16);
  keyboard.position.set(0, 0.945, 0.48);
  keyboard.rotation.x = 0.12;
  group.add(keyboard);

  // Subtle green facility overhead nameplate mounted above the terminal
  const headerPlate = new THREE.Mesh(geo.box, mats.exitSignGreen);
  headerPlate.scale.set(0.72, 0.2, 0.04);
  headerPlate.position.set(0, 1.72, 0.03);
  group.add(headerPlate);

  return group;
}

/**
 * Smeared Crimson 3D Wall Graffiti Manifestation:
 * Placed flush against the corridor wall ahead of the player during the dramatic name reveal!
 */
export function buildNameWallGraffiti(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geo.plane, mats.nameGraffitiMat);
  mesh.scale.set(2.35, 1.12, 1);
  mesh.visible = false;
  return mesh;
}

/**
 * Authentic School Corridor <-> Classroom Partition Wall:
 * Features a real classroom doorway (with ajar wood door + transom) on one side AND a wide
 * corridor-facing wired-glass observation window with oak sill & steel mullions on the other side,
 * so walking down a school hallway genuinely lets you see into furnished classrooms instead of flat boxes!
 */
export function buildSchoolClassroomPartitionWall(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  wallSpan: number,
  height: number,
  wallThickness: number,
  doorOpenW = 1.9,
  doorHeight = 2.34,
): THREE.Group {
  const group = new THREE.Group();
  const safeOpenW = Math.min(2.2, Math.max(1.65, doorOpenW));
  const safeDoorH = Math.min(height - 0.35, doorHeight);
  const halfSpan = wallSpan * 0.5;

  // Doorway positioned cleanly on the left-center (-1.65m), wide classroom window on the right (+1.45m)
  const doorCenterX = -1.65;
  const doorLeft = doorCenterX - safeOpenW * 0.5;
  const doorRight = doorCenterX + safeOpenW * 0.5;

  // 1. Far-left solid pier (-halfSpan .. doorLeft)
  const leftW = Math.max(0.4, doorLeft - -halfSpan);
  const leftPier = new THREE.Mesh(geo.box, mats.schoolOrangeStripeWall);
  leftPier.scale.set(leftW, height - 0.01, wallThickness);
  leftPier.position.set(-halfSpan + leftW * 0.5, (height - 0.01) * 0.5, 0);
  leftPier.castShadow = true;
  leftPier.receiveShadow = true;
  group.add(leftPier);

  // 2. Right section (doorRight .. +halfSpan) split into solid lower wainscoting wall + wide wired-glass classroom window + upper header!
  const rightSpan = Math.max(1.2, halfSpan - doorRight);
  const rightCenter = doorRight + rightSpan * 0.5;
  const sillY = 1.12;
  const winTopY = Math.min(height - 0.45, 2.38);
  const winH = Math.max(0.6, winTopY - sillY);

  // Lower solid knee-wall below corridor observation window
  const kneeWall = new THREE.Mesh(geo.box, mats.schoolOrangeStripeWall);
  kneeWall.scale.set(rightSpan, sillY, wallThickness);
  kneeWall.position.set(rightCenter, sillY * 0.5, 0);
  kneeWall.castShadow = true;
  kneeWall.receiveShadow = true;
  group.add(kneeWall);

  // Upper wall header spanning across both doorway & observation window up to ceiling
  const upperH = Math.max(0.22, height - winTopY);
  const fullHeader = new THREE.Mesh(geo.box, mats.schoolWall);
  fullHeader.scale.set(wallSpan - leftW + 0.04, upperH, wallThickness);
  fullHeader.position.set(-halfSpan + leftW + (wallSpan - leftW) * 0.5, winTopY + upperH * 0.5, 0);
  fullHeader.castShadow = true;
  fullHeader.receiveShadow = true;
  group.add(fullHeader);

  // Side masonry jambs framing the observation window
  const winInset = 0.28;
  for (const wx of [doorRight + winInset * 0.5, halfSpan - winInset * 0.5]) {
    const col = new THREE.Mesh(geo.box, mats.schoolWall);
    col.scale.set(winInset, winH, wallThickness);
    col.position.set(wx, sillY + winH * 0.5, 0);
    col.castShadow = true;
    col.receiveShadow = true;
    group.add(col);
  }

  // Oak window sill & steel window mullions looking into the classroom!
  const clearWinW = Math.max(0.6, rightSpan - winInset * 2);
  const sill = new THREE.Mesh(geo.box, mats.warmWood);
  sill.scale.set(clearWinW + 0.16, 0.07, wallThickness + 0.1);
  sill.position.set(rightCenter, sillY + 0.02, 0);
  group.add(sill);

  const glass = new THREE.Mesh(geo.box, mats.storefrontGlass);
  glass.scale.set(clearWinW, winH - 0.08, 0.04);
  glass.position.set(rightCenter, sillY + winH * 0.5, 0);
  group.add(glass);

  // Vertical & horizontal steel window mullions
  for (let m = -1; m <= 1; m++) {
    const mullion = new THREE.Mesh(geo.box, mats.darkSteel);
    mullion.scale.set(0.045, winH, wallThickness * 0.55);
    mullion.position.set(rightCenter + m * (clearWinW * 0.32), sillY + winH * 0.5, 0);
    group.add(mullion);
  }
  const midBar = new THREE.Mesh(geo.box, mats.darkSteel);
  midBar.scale.set(clearWinW, 0.045, wallThickness * 0.55);
  midBar.position.set(rightCenter, sillY + winH * 0.55, 0);
  group.add(midBar);

  // 3. Door jambs, lintel, transom glass & ajar oak classroom door!
  for (const jx of [doorLeft + 0.04, doorRight - 0.04]) {
    const jamb = new THREE.Mesh(geo.box, mats.darkSteel);
    jamb.scale.set(0.09, safeDoorH + 0.04, wallThickness + 0.08);
    jamb.position.set(jx, safeDoorH * 0.5, 0);
    group.add(jamb);
  }
  const lintel = new THREE.Mesh(geo.box, mats.darkSteel);
  lintel.scale.set(safeOpenW + 0.16, 0.1, wallThickness + 0.08);
  lintel.position.set(doorCenterX, safeDoorH + 0.04, 0);
  group.add(lintel);

  // Ajar institutional wood classroom door with narrow wired-glass vision slit swung out of the walking lane
  const leafW = Math.min(1.02, safeOpenW * 0.55);
  const doorPivot = new THREE.Group();
  doorPivot.position.set(doorLeft + 0.06, 0, -wallThickness * 0.48);
  doorPivot.rotation.y = 1.38; // swung open cleanly into the classroom!

  const leaf = new THREE.Mesh(geo.box, mats.doorWoodPanel);
  leaf.scale.set(leafW, safeDoorH - 0.06, 0.055);
  leaf.position.set(leafW * 0.5, (safeDoorH - 0.06) * 0.5, 0);
  leaf.castShadow = true;
  leaf.receiveShadow = true;
  doorPivot.add(leaf);

  const visionGlass = new THREE.Mesh(geo.box, mats.storefrontGlass);
  visionGlass.scale.set(0.18, 0.62, 0.068);
  visionGlass.position.set(leafW * 0.72, 1.48, 0);
  doorPivot.add(visionGlass);

  const handle = new THREE.Mesh(geo.box, mats.brushedAluminum);
  handle.scale.set(0.14, 0.035, 0.11);
  handle.position.set(leafW - 0.14, 1.02, 0);
  doorPivot.add(handle);
  group.add(doorPivot);

  // Baseboards along floor line
  const bbL = new THREE.Mesh(geo.box, mats.baseboard);
  bbL.scale.set(leftW + 0.02, 0.14, wallThickness + 0.04);
  bbL.position.set(-halfSpan + leftW * 0.5, 0.07, 0);
  group.add(bbL);

  const bbR = new THREE.Mesh(geo.box, mats.baseboard);
  bbR.scale.set(rightSpan + 0.02, 0.14, wallThickness + 0.04);
  bbR.position.set(rightCenter, 0.07, 0);
  group.add(bbR);

  // Subtle floor crevice AO contact strip along the wall base (0 GPU pass overhead!)
  const aoStrip = new THREE.Mesh(geo.plane, mats.aoContactShadow);
  aoStrip.rotation.x = -Math.PI * 0.5;
  aoStrip.scale.set(wallSpan, 0.78, 1);
  aoStrip.position.set(0, 0.006, 0);
  group.add(aoStrip);

  return group;
}

/**
 * Rich, Authentic Furnished School Classroom Interior:
 * - Front teaching wall with wide green chalkboard, chalk ledge, wall clock & teacher's oak podium/desk
 * - 3x2 neatly ordered student desks & chairs facing the front board (one askew on corruption)
 * - Side wooden classroom bookcase & rolling AV projector cart
 */
export function buildAuthenticSchoolClassroom(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  corrupted: boolean,
): THREE.Group {
  const group = new THREE.Group();

  // 1. Wide Front Chalkboard mounted at z = -3.45 (front teaching wall)
  const boardFrame = new THREE.Mesh(geo.box, mats.warmWood);
  boardFrame.scale.set(3.8, 1.38, 0.08);
  boardFrame.position.set(0, 1.72, -3.42);
  boardFrame.castShadow = true;
  group.add(boardFrame);

  const board = new THREE.Mesh(
    geo.plane,
    corrupted ? mats.chalkboardCorrupted : mats.chalkboardNormal,
  );
  board.scale.set(3.62, 1.22, 1);
  board.position.set(0, 1.72, -3.37);
  group.add(board);

  const chalkRail = new THREE.Mesh(geo.box, mats.brushedAluminum);
  chalkRail.scale.set(3.7, 0.06, 0.14);
  chalkRail.position.set(0, 1.04, -3.34);
  group.add(chalkRail);

  // Analog classroom wall clock centered above chalkboard
  const clockRim = new THREE.Mesh(geo.cyl12, mats.darkSteel);
  clockRim.rotation.x = Math.PI * 0.5;
  clockRim.scale.set(0.38, 0.07, 0.38);
  clockRim.position.set(0, 2.74, -3.42);
  group.add(clockRim);
  const clockFace = new THREE.Mesh(geo.plane, mats.schoolClockFace);
  clockFace.scale.set(0.33, 0.33, 1);
  clockFace.position.set(0, 2.74, -3.37);
  group.add(clockFace);

  // 2. Teacher's Oak Desk + Lectern Podium at front left (-1.2, -2.25)
  const tDesk = new THREE.Mesh(geo.box, mats.warmWood);
  tDesk.scale.set(1.55, 0.76, 0.78);
  tDesk.position.set(-1.15, 0.38, -2.25);
  tDesk.castShadow = true;
  tDesk.receiveShadow = true;
  group.add(tDesk);

  const tTop = new THREE.Mesh(geo.box, mats.schoolYellowTable);
  tTop.scale.set(1.62, 0.05, 0.84);
  tTop.position.set(-1.15, 0.78, -2.25);
  group.add(tTop);

  // Teacher's chair behind desk
  const tChair = new THREE.Mesh(geo.box, mats.darkSteel);
  tChair.scale.set(0.46, 0.86, 0.46);
  tChair.position.set(-1.15, 0.43, -2.85);
  group.add(tChair);

  // 3. 3 Columns x 2 Rows of Properly Ordered Student Desks Facing Front (-Z)
  const colXs = [-1.7, 0.0, 1.7];
  const rowZs = [-0.45, 1.15];
  colXs.forEach((dx, ci) => {
    rowZs.forEach((dz, ri) => {
      const deskGroup = new THREE.Group();
      deskGroup.position.set(dx, 0, dz);
      if (corrupted && ci === 1 && ri === 1) {
        deskGroup.rotation.y = 0.42;
      }

      const desktop = new THREE.Mesh(geo.box, mats.schoolYellowTable);
      desktop.scale.set(0.76, 0.045, 0.54);
      desktop.position.set(0, 0.72, 0);
      desktop.castShadow = true;
      desktop.receiveShadow = true;
      deskGroup.add(desktop);

      const bookBox = new THREE.Mesh(geo.box, mats.darkSteel);
      bookBox.scale.set(0.66, 0.12, 0.44);
      bookBox.position.set(0, 0.63, 0);
      deskGroup.add(bookBox);

      for (const lx of [-0.33, 0.33]) {
        for (const lz of [-0.22, 0.22]) {
          const leg = new THREE.Mesh(geo.cyl8, mats.brushedAluminum);
          leg.scale.set(0.032, 0.7, 0.032);
          leg.position.set(lx, 0.35, lz);
          deskGroup.add(leg);
        }
      }

      // Student chair tucked cleanly behind desk (+Z)
      const seat = new THREE.Mesh(geo.box, mats.warmWood);
      seat.scale.set(0.42, 0.04, 0.4);
      seat.position.set(0, 0.44, 0.42);
      seat.castShadow = true;
      deskGroup.add(seat);

      const back = new THREE.Mesh(geo.box, mats.warmWood);
      back.scale.set(0.42, 0.34, 0.04);
      back.position.set(0, 0.68, 0.61);
      deskGroup.add(back);

      for (const lx of [-0.18, 0.18]) {
        const cLeg = new THREE.Mesh(geo.cyl8, mats.brushedAluminum);
        cLeg.scale.set(0.028, 0.44, 0.028);
        cLeg.position.set(lx, 0.22, 0.42);
        deskGroup.add(cLeg);
      }

      group.add(deskGroup);
    });
  });

  // 4. Side Wooden Classroom Bookcase / Storage Cabinet (+2.85, -1.5)
  const shelf = new THREE.Mesh(geo.box, mats.warmWood);
  shelf.scale.set(0.44, 1.55, 1.65);
  shelf.position.set(2.95, 0.775, -1.6);
  shelf.castShadow = true;
  shelf.receiveShadow = true;
  group.add(shelf);

  addContactShadow(group, mats, geo, 4.8, 3.6);
  return group;
}

/**
 * Wall-mounted School Corridor Drinking Fountain + Red Fire Alarm Pull Station + Notice Board
 */
export function buildSchoolCorridorFixtures(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
): THREE.Group {
  const group = new THREE.Group();

  // Stainless steel water fountain mounted flush against wall
  const body = new THREE.Mesh(geo.box, mats.brushedAluminum);
  body.scale.set(0.52, 0.64, 0.38);
  body.position.set(-0.9, 0.86, 0.2);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const basin = new THREE.Mesh(geo.box, mats.darkSteel);
  basin.scale.set(0.42, 0.06, 0.28);
  basin.position.set(-0.9, 1.19, 0.22);
  group.add(basin);

  // Red institutional fire alarm pull station
  const alarm = new THREE.Mesh(geo.box, mats.crimsonBeacon);
  alarm.scale.set(0.14, 0.18, 0.07);
  alarm.position.set(0.95, 1.38, 0.04);
  group.add(alarm);

  // Cork hallway bulletin board
  const corkFrame = new THREE.Mesh(geo.box, mats.warmWood);
  corkFrame.scale.set(1.45, 0.95, 0.06);
  corkFrame.position.set(0.15, 1.65, 0.03);
  group.add(corkFrame);

  const cork = new THREE.Mesh(geo.box, mats.schoolBulletin);
  cork.scale.set(1.34, 0.84, 0.07);
  cork.position.set(0.15, 1.65, 0.04);
  group.add(cork);

  return group;
}

/**
 * Realistic Domestic Living Room Fireplace Mantel + Hearth + Warm Chimney Breast
 */
export function buildHouseFireplace(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
): THREE.Group {
  const group = new THREE.Group();

  // Chimney breast rising flush to 2.8m domestic ceiling
  const chimney = new THREE.Mesh(geo.box, mats.houseWallpaper);
  chimney.scale.set(2.05, 2.78, 0.56);
  chimney.position.set(0, 1.39, 0.28);
  chimney.castShadow = true;
  chimney.receiveShadow = true;
  group.add(chimney);

  // White wood mantelpiece surround + shelf
  const surround = new THREE.Mesh(geo.box, mats.houseTrimWhite);
  surround.scale.set(1.88, 1.24, 0.64);
  surround.position.set(0, 0.62, 0.32);
  surround.castShadow = true;
  group.add(surround);

  const mantelShelf = new THREE.Mesh(geo.box, mats.warmWood);
  mantelShelf.scale.set(2.12, 0.09, 0.74);
  mantelShelf.position.set(0, 1.27, 0.36);
  mantelShelf.castShadow = true;
  group.add(mantelShelf);

  // Recessed dark firebox + warm dim ember glow
  const firebox = new THREE.Mesh(geo.box, mats.darkInterior);
  firebox.scale.set(1.06, 0.82, 0.44);
  firebox.position.set(0, 0.44, 0.48);
  group.add(firebox);

  const emberMat = mats.createFluorescentMaterial(0xff5a22, 1.35);
  const embers = new THREE.Mesh(geo.box, emberMat);
  embers.scale.set(0.72, 0.12, 0.24);
  embers.position.set(0, 0.14, 0.52);
  group.add(embers);
  group.userData.disposableMat = emberMat;

  // Framed landscape painting hanging above the mantel
  const painting = buildHouseFramedPainting(mats, geo, false);
  painting.position.set(0, 1.98, 0.58);
  group.add(painting);

  return group;
}

/**
 * Domestic Hallway Console Table + Runner Rug + Wainscoting Detail
 */
export function buildHouseHallwayRunner(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
): THREE.Group {
  const group = new THREE.Group();

  const runner = new THREE.Mesh(geo.plane, mats.houseRug);
  runner.rotation.x = -Math.PI * 0.5;
  runner.scale.set(1.42, 6.8, 1);
  runner.position.set(0, 0.012, 0);
  runner.receiveShadow = true;
  group.add(runner);

  return group;
}

export type MultiFloorStairStyle = 'industrial' | 'school' | 'pool' | 'wood' | 'neural';

/**
 * Reusable Walkable Architectural Multi-Floor Staircase + Upper Balcony Deck + Handrails
 * (plus optional Non-Euclidean Inverted Escher Ceiling Staircase overhead!).
 * Built to match RampZone:
 *   x in [-width/2, +width/2], z in [-run/2, +run/2] ascending along '-z' from y=0 -> rise,
 *   landing deck from z = -run/2 .. -3.85 at y = rise.
 */
export function buildWalkableMultiFloorStaircase(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  rise: number,
  style: MultiFloorStairStyle,
  nonEuclideanMirror = false,
  ceilingHeight = 6.8,
): THREE.Group {
  const group = new THREE.Group();
  const stepCount = 14;
  const run = 4.2;
  const width = 1.75;
  const stepD = run / stepCount;
  const stepH = rise / stepCount;

  const treadMat =
    style === 'pool'
      ? mats.poolTileWhite
      : style === 'school'
        ? mats.schoolTerrazzoRose
        : style === 'wood'
          ? mats.warmWood
          : style === 'neural'
            ? mats.darkSteel
            : mats.hallwayCarpet;

  const riserMat =
    style === 'pool'
      ? mats.poolTileAqua
      : style === 'school'
        ? mats.schoolWall
        : style === 'wood'
          ? mats.houseTrimWhite
          : mats.darkSteel;

  const railMat =
    style === 'wood'
      ? mats.warmWood
      : style === 'pool'
        ? mats.brushedAluminum
        : mats.brushedAluminum;

  for (let i = 0; i < stepCount; i++) {
    const curTop = (i + 1) * stepH;
    const zPos = run * 0.5 - (i + 0.5) * stepD;

    // Grounded riser block (reaches y=0 so stairs never look floating or thin)
    const riser = new THREE.Mesh(geo.box, riserMat);
    riser.scale.set(width, curTop - 0.04, stepD);
    riser.position.set(0, (curTop - 0.04) * 0.5, zPos);
    riser.castShadow = true;
    riser.receiveShadow = true;
    group.add(riser);

    const tread = new THREE.Mesh(geo.box, treadMat);
    tread.scale.set(width + 0.05, 0.048, stepD + 0.035);
    tread.position.set(0, curTop - 0.022, zPos + 0.012);
    tread.castShadow = true;
    tread.receiveShadow = true;
    group.add(tread);

    // Every other step gets upright balustrade posts on both open sides
    if (i % 2 === 0) {
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(geo.cyl8, railMat);
        post.scale.set(0.036, 0.96, 0.036);
        post.position.set(side * (width * 0.5 - 0.05), curTop + 0.48, zPos);
        group.add(post);
      }
    }
  }

  // Twin sloped handrails
  const railLen = Math.hypot(run, rise) + 0.25;
  const railAngle = Math.atan2(rise, run);
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(geo.box, railMat);
    rail.scale.set(0.065, 0.055, railLen);
    rail.position.set(side * (width * 0.5 - 0.05), rise * 0.5 + 0.96, 0);
    rail.rotation.x = -railAngle;
    group.add(rail);
  }

  // Solid Upper Landing Deck spanning cleanly to the north cell boundary (z = -2.1 .. -4.0)
  const deckD = 1.92;
  const deckW = 4.6;
  const deckSlab = new THREE.Mesh(geo.box, riserMat);
  deckSlab.scale.set(deckW, 0.26, deckD);
  deckSlab.position.set(0, rise - 0.13, -run * 0.5 - deckD * 0.5);
  deckSlab.castShadow = true;
  deckSlab.receiveShadow = true;
  group.add(deckSlab);

  const deckSurface = new THREE.Mesh(geo.plane, treadMat);
  deckSurface.rotation.x = -Math.PI * 0.5;
  deckSurface.scale.set(deckW, deckD, 1);
  deckSurface.position.set(0, rise + 0.008, -run * 0.5 - deckD * 0.5);
  deckSurface.receiveShadow = true;
  group.add(deckSurface);

  // Structural columns supporting the upper landing deck
  for (const cx of [-deckW * 0.44, deckW * 0.44]) {
    const col = new THREE.Mesh(geo.box, riserMat);
    col.scale.set(0.24, rise - 0.15, 0.24);
    col.position.set(cx, (rise - 0.15) * 0.5, -run * 0.5 - 0.16);
    col.castShadow = true;
    col.receiveShadow = true;
    group.add(col);
  }

  // Upper Balcony Guardrails overlooking Floor 1 (with gap aligned with stair arrival!)
  for (const side of [-1, 1]) {
    const segW = (deckW - width) * 0.5;
    const segX = side * (width * 0.5 + segW * 0.5);
    const guardTop = new THREE.Mesh(geo.box, railMat);
    guardTop.scale.set(segW, 0.06, 0.06);
    guardTop.position.set(segX, rise + 0.98, -run * 0.5 - 0.06);
    group.add(guardTop);

    const guardMid = new THREE.Mesh(geo.box, railMat);
    guardMid.scale.set(segW, 0.04, 0.04);
    guardMid.position.set(segX, rise + 0.52, -run * 0.5 - 0.06);
    group.add(guardMid);
  }

  // Non-Euclidean Escher Anomaly: Mirrored upside-down staircase bolted directly to the ceiling overhead!
  if (nonEuclideanMirror && ceilingHeight > rise + 2.5) {
    const mirrorGroup = new THREE.Group();
    const mSteps = 8;
    for (let i = 0; i < mSteps; i++) {
      const mTread = new THREE.Mesh(geo.box, treadMat);
      mTread.scale.set(width * 0.9, 0.16, 0.36);
      mTread.position.set(0, -0.14 - i * 0.22, -1.4 + i * 0.36);
      mirrorGroup.add(mTread);
    }
    mirrorGroup.position.set(0, ceilingHeight - 0.04, 0.35);
    group.add(mirrorGroup);
  }

  return group;
}

/**
 * Chapter-specific campaign objective hardware. Each chapter has a recognisable
 * prop silhouette instead of reusing one identical breaker pedestal:
 * breaker, pressure wheel, PA control, cassette, shutter panel or neural anchor.
 */
export function buildObjectiveRelayProp(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  activated: boolean,
  mechanic: ChapterObjectiveMechanic = 'circuit_breaker',
): THREE.Group {
  const group = new THREE.Group();

  const variantColors: Record<ChapterObjectiveMechanic, number> = {
    circuit_breaker: 0xf59e0b,
    pressure_valve: 0x38bdf8,
    pa_override: 0xf472b6,
    memory_tape: 0xe5e7eb,
    shutter_panel: 0xfb923c,
    neural_anchor: 0xa78bfa,
    water_purification: 0x22d3ee,
    mirror_alignment: 0x60a5fa,
  };
  const liveColor = activated ? 0x10b981 : variantColors[mechanic];
  const ledMat = new THREE.MeshStandardMaterial({
    color: liveColor,
    emissive: liveColor,
    emissiveIntensity: activated ? 3.2 : 2.8,
    roughness: 0.28,
    metalness: 0.12,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: variantColors[mechanic],
    emissive: variantColors[mechanic],
    emissiveIntensity: activated ? 0.25 : 0.55,
    roughness: 0.42,
    metalness: 0.18,
  });
  const darkInsetMat = new THREE.MeshStandardMaterial({
    color: 0x101820,
    roughness: 0.72,
    metalness: 0.32,
  });

  const isWallPanel =
    mechanic === 'circuit_breaker' ||
    mechanic === 'pa_override' ||
    mechanic === 'shutter_panel';

  if (isWallPanel) {
    // Electrical / PA / shutter control boxes mount against the wall.
    const cabinet = new THREE.Mesh(geo.box, mats.darkSteel);
    cabinet.scale.set(0.76, 1.48, 0.44);
    cabinet.position.set(0, 0.74, 0);
    cabinet.castShadow = true;
    cabinet.receiveShadow = true;
    group.add(cabinet);

    const face = new THREE.Mesh(geo.box, mats.brushedAluminum);
    face.scale.set(0.64, 0.62, 0.06);
    face.position.set(0, 1.06, 0.22);
    group.add(face);

    const statusBar = new THREE.Mesh(geo.box, ledMat);
    statusBar.scale.set(0.56, 0.09, 0.05);
    statusBar.position.set(0, 1.38, 0.23);
    group.add(statusBar);
  } else if (mechanic === 'pressure_valve') {
    // The valve is a pipe-mounted handwheel, not a wall switch.
    for (const x of [-0.42, 0.42]) {
      const support = new THREE.Mesh(geo.box, mats.darkSteel);
      support.scale.set(0.12, 0.58, 0.18);
      support.position.set(x, 0.30, -0.06);
      group.add(support);

      const flange = new THREE.Mesh(geo.cyl12, mats.brushedAluminum);
      flange.scale.set(0.22, 0.08, 0.22);
      flange.rotation.z = Math.PI * 0.5;
      flange.position.set(x, 0.62, -0.06);
      group.add(flange);
    }

    const pipe = new THREE.Mesh(geo.cyl12, mats.darkSteel);
    pipe.scale.set(0.15, 0.98, 0.15);
    pipe.rotation.z = Math.PI * 0.5;
    pipe.position.set(0, 0.62, -0.06);
    group.add(pipe);

    const indicator = new THREE.Mesh(geo.box, ledMat);
    indicator.scale.set(0.22, 0.10, 0.04);
    indicator.position.set(0, 0.86, 0.18);
    group.add(indicator);
  } else if (mechanic === 'water_purification') {
    // Floor-mounted filtration skid: a vertical cartridge, pipe manifold and pressure gauge.
    const base = new THREE.Mesh(geo.box, mats.darkSteel);
    base.scale.set(0.92, 0.34, 0.72);
    base.position.set(0, 0.17, 0);
    base.castShadow = true;
    group.add(base);

    const filterHousing = new THREE.Mesh(geo.cyl12, mats.brushedAluminum);
    filterHousing.scale.set(0.25, 0.86, 0.25);
    filterHousing.position.set(-0.16, 0.78, -0.02);
    group.add(filterHousing);

    const filterWindow = new THREE.Mesh(geo.cyl8, accentMat);
    filterWindow.scale.set(0.17, 0.54, 0.17);
    filterWindow.position.set(-0.16, 0.78, -0.02);
    group.add(filterWindow);

    const topCap = new THREE.Mesh(geo.cyl12, mats.darkSteel);
    topCap.scale.set(0.30, 0.10, 0.30);
    topCap.position.set(-0.16, 1.24, -0.02);
    group.add(topCap);

    const pipe = new THREE.Mesh(geo.cyl12, mats.darkSteel);
    pipe.scale.set(0.10, 0.76, 0.10);
    pipe.rotation.z = Math.PI * 0.5;
    pipe.position.set(0.27, 0.46, 0.02);
    group.add(pipe);

    const gauge = new THREE.Mesh(geo.cyl12, darkInsetMat);
    gauge.scale.set(0.20, 0.07, 0.20);
    gauge.rotation.x = Math.PI * 0.5;
    gauge.position.set(0.34, 0.92, 0.20);
    group.add(gauge);

    const gaugeNeedle = new THREE.Mesh(geo.box, ledMat);
    gaugeNeedle.scale.set(0.035, 0.17, 0.025);
    gaugeNeedle.position.set(0.34, 0.93, 0.25);
    group.add(gaugeNeedle);
  } else if (mechanic === 'mirror_alignment') {
    // A floor-standing optical rig with two separate reflector plates and a central emitter.
    const tripodBase = new THREE.Mesh(geo.box, mats.darkSteel);
    tripodBase.scale.set(1.08, 0.16, 0.58);
    tripodBase.position.set(0, 0.08, 0);
    tripodBase.castShadow = true;
    group.add(tripodBase);

    for (const x of [-0.36, 0.36]) {
      const support = new THREE.Mesh(geo.box, mats.brushedAluminum);
      support.scale.set(0.09, 0.70, 0.09);
      support.position.set(x, 0.44, 0);
      group.add(support);
    }

    const emitter = new THREE.Mesh(geo.cyl8, ledMat);
    emitter.scale.set(0.16, 0.22, 0.16);
    emitter.position.set(0, 0.36, 0.16);
    group.add(emitter);

    const beam = new THREE.Mesh(geo.box, accentMat);
    beam.scale.set(0.76, 0.035, 0.045);
    beam.position.set(0, 0.82, 0);
    group.add(beam);
  } else if (mechanic === 'memory_tape') {
    // A waist-high retrieval table makes this a cassette pickup, not another panel.
    const top = new THREE.Mesh(geo.box, mats.warmWood);
    top.scale.set(0.92, 0.10, 0.64);
    top.position.set(0, 0.66, 0);
    top.castShadow = true;
    group.add(top);

    for (const x of [-0.36, 0.36]) {
      for (const z of [-0.22, 0.22]) {
        const leg = new THREE.Mesh(geo.box, mats.darkSteel);
        leg.scale.set(0.09, 0.62, 0.09);
        leg.position.set(x, 0.31, z);
        group.add(leg);
      }
    }

    const cassetteTray = new THREE.Mesh(geo.box, mats.darkSteel);
    cassetteTray.scale.set(0.62, 0.035, 0.40);
    cassetteTray.position.set(0, 0.73, 0);
    group.add(cassetteTray);

    const retrievalLamp = new THREE.Mesh(geo.sphere, ledMat);
    retrievalLamp.scale.set(0.065, 0.065, 0.065);
    retrievalLamp.position.set(0.34, 0.79, 0.18);
    group.add(retrievalLamp);
  } else {
    // The neural anchor rises from a heavy floor-mounted containment plinth.
    const plinth = new THREE.Mesh(geo.box, mats.darkSteel);
    plinth.scale.set(0.82, 0.48, 0.72);
    plinth.position.set(0, 0.24, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    const seal = new THREE.Mesh(geo.torus, mats.brushedAluminum);
    seal.scale.set(0.46, 0.46, 0.52);
    seal.position.set(0, 0.52, 0);
    seal.rotation.x = Math.PI * 0.5;
    group.add(seal);

    const status = new THREE.Mesh(geo.sphere, ledMat);
    status.scale.set(0.07, 0.07, 0.07);
    status.position.set(0, 0.58, 0.32);
    group.add(status);
  }

  // The pivot is retained for the completion animation used by the world manager.
  const mechanismPivot = new THREE.Group();
  group.add(mechanismPivot);

  if (mechanic === 'circuit_breaker') {
    mechanismPivot.position.set(0, 0.98, 0.25);
    mechanismPivot.rotation.x = activated ? -0.55 : 0.65;

    const leverArm = new THREE.Mesh(geo.box, mats.darkSteel);
    leverArm.scale.set(0.05, 0.26, 0.05);
    leverArm.position.set(0, 0.13, 0);
    mechanismPivot.add(leverArm);

    const leverHandle = new THREE.Mesh(geo.box, mats.crimsonBeacon);
    leverHandle.scale.set(0.28, 0.06, 0.07);
    leverHandle.position.set(0, 0.26, 0);
    mechanismPivot.add(leverHandle);
  } else if (mechanic === 'pressure_valve') {
    mechanismPivot.position.set(0, 1.04, 0.22);
    const hub = new THREE.Mesh(geo.cyl8, mats.darkSteel);
    hub.scale.set(0.11, 0.10, 0.11);
    hub.rotation.x = Math.PI * 0.5;
    mechanismPivot.add(hub);

    const wheel = new THREE.Mesh(geo.torus, accentMat);
    wheel.scale.set(0.52, 0.52, 1);
    mechanismPivot.add(wheel);

    for (const a of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
      const spoke = new THREE.Mesh(geo.box, mats.brushedAluminum);
      spoke.scale.set(0.055, 0.32, 0.045);
      spoke.rotation.z = a;
      mechanismPivot.add(spoke);
    }

    const grip = new THREE.Mesh(geo.sphere, ledMat);
    grip.scale.set(0.12, 0.12, 0.10);
    mechanismPivot.add(grip);
    mechanismPivot.rotation.z = activated ? Math.PI * 1.5 : 0;
  } else if (mechanic === 'pa_override') {
    mechanismPivot.position.set(0, 1.0, 0.28);

    const speaker = new THREE.Mesh(geo.cyl12, darkInsetMat);
    speaker.scale.set(0.25, 0.08, 0.25);
    speaker.rotation.x = Math.PI * 0.5;
    speaker.position.set(0, 0.02, 0);
    mechanismPivot.add(speaker);

    const speakerCone = new THREE.Mesh(geo.cyl8, accentMat);
    speakerCone.scale.set(0.15, 0.025, 0.15);
    speakerCone.rotation.x = Math.PI * 0.5;
    speakerCone.position.set(0, 0.02, 0.045);
    mechanismPivot.add(speakerCone);

    for (let i = 0; i < 3; i++) {
      const button = new THREE.Mesh(geo.cyl8, i === 1 ? ledMat : accentMat);
      button.scale.set(0.075, 0.035, 0.075);
      button.rotation.x = Math.PI * 0.5;
      button.position.set((i - 1) * 0.2, -0.22, 0.055);
      mechanismPivot.add(button);
    }
  } else if (mechanic === 'water_purification') {
    mechanismPivot.position.set(0.34, 0.95, 0.27);
    const bypassWheel = new THREE.Mesh(geo.torus, accentMat);
    bypassWheel.scale.set(0.27, 0.27, 0.7);
    mechanismPivot.add(bypassWheel);
    for (const angle of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
      const spoke = new THREE.Mesh(geo.box, mats.brushedAluminum);
      spoke.scale.set(0.035, 0.24, 0.04);
      spoke.rotation.z = angle;
      mechanismPivot.add(spoke);
    }
    const filterLock = new THREE.Mesh(geo.box, ledMat);
    filterLock.scale.set(0.12, 0.08, 0.06);
    filterLock.position.set(-0.40, -0.17, 0);
    mechanismPivot.add(filterLock);
  } else if (mechanic === 'mirror_alignment') {
    mechanismPivot.position.set(0, 1.12, 0.10);
    for (const [index, x] of [-0.34, 0.34].entries()) {
      const mirrorMount = new THREE.Group();
      mirrorMount.position.x = x;
      mechanismPivot.add(mirrorMount);

      const mirror = new THREE.Mesh(geo.box, mats.skylightGlass);
      mirror.scale.set(0.30, 0.42, 0.045);
      mirror.castShadow = true;
      mirrorMount.add(mirror);

      const rim = new THREE.Mesh(geo.box, accentMat);
      rim.scale.set(0.36, 0.48, 0.035);
      rim.position.z = -0.035;
      mirrorMount.add(rim);

      const pivotRod = new THREE.Mesh(geo.cyl8, mats.darkSteel);
      pivotRod.scale.set(0.045, 0.54, 0.045);
      pivotRod.position.y = -0.48;
      mirrorMount.add(pivotRod);
      mirrorMount.rotation.y = index === 0 ? -0.48 : 0.48;
    }
    const beamCore = new THREE.Mesh(geo.box, ledMat);
    beamCore.scale.set(0.10, 0.10, 0.42);
    beamCore.position.set(0, 0.0, 0.22);
    mechanismPivot.add(beamCore);
  } else if (mechanic === 'memory_tape') {
    mechanismPivot.position.set(0, 0.82, 0.12);

    const cassette = new THREE.Mesh(geo.box, darkInsetMat);
    cassette.scale.set(0.54, 0.32, 0.08);
    mechanismPivot.add(cassette);

    const window = new THREE.Mesh(geo.box, mats.brushedAluminum);
    window.scale.set(0.28, 0.11, 0.018);
    window.position.set(0, 0.02, 0.05);
    mechanismPivot.add(window);

    for (const x of [-0.16, 0.16]) {
      const reel = new THREE.Mesh(geo.cyl8, ledMat);
      reel.scale.set(0.085, 0.035, 0.085);
      reel.rotation.x = Math.PI * 0.5;
      reel.position.set(x, 0.02, 0.07);
      mechanismPivot.add(reel);
    }

    const label = new THREE.Mesh(geo.box, accentMat);
    label.scale.set(0.25, 0.045, 0.02);
    label.position.set(0, -0.105, 0.055);
    mechanismPivot.add(label);
    if (activated) {
      mechanismPivot.rotation.y = Math.PI * 0.5;
      mechanismPivot.position.y += 0.08;
    }
  } else if (mechanic === 'shutter_panel') {
    mechanismPivot.position.set(0, 1.03, 0.28);

    const display = new THREE.Mesh(geo.box, darkInsetMat);
    display.scale.set(0.48, 0.3, 0.045);
    mechanismPivot.add(display);

    for (let i = 0; i < 3; i++) {
      const slat = new THREE.Mesh(geo.box, mats.brushedAluminum);
      slat.scale.set(0.39, 0.055, 0.035);
      slat.position.set(0, 0.09 - i * 0.09, 0.035);
      mechanismPivot.add(slat);
    }

    for (const x of [-0.25, 0.25]) {
      const status = new THREE.Mesh(geo.sphere, ledMat);
      status.scale.set(0.035, 0.035, 0.035);
      status.position.set(x, -0.22, 0.04);
      mechanismPivot.add(status);
    }
    mechanismPivot.rotation.x = activated ? -0.18 : 0;
  } else {
    // Neural anchor: a low-poly crystal structure with a pulsing containment core.
    mechanismPivot.position.set(0, 1.03, 0.25);

    const core = new THREE.Mesh(geo.sphere, ledMat);
    core.scale.set(0.13, 0.18, 0.13);
    mechanismPivot.add(core);

    for (let i = 0; i < 3; i++) {
      const shard = new THREE.Mesh(geo.cone, accentMat);
      shard.scale.set(0.16, 0.42 + i * 0.08, 0.16);
      shard.position.set((i - 1) * 0.18, 0.06, 0);
      shard.rotation.z = (i - 1) * 0.38;
      mechanismPivot.add(shard);
    }

    const containmentRing = new THREE.Mesh(geo.torus, mats.brushedAluminum);
    containmentRing.scale.set(0.42, 0.42, 0.5);
    containmentRing.rotation.x = Math.PI * 0.5;
    containmentRing.position.y = -0.05;
    mechanismPivot.add(containmentRing);
    mechanismPivot.rotation.x = activated ? -0.55 : 0;
  }

  addContactShadow(group, mats, geo, 1.2, 0.95);
  mechanismPivot.userData.basePosition = mechanismPivot.position.clone();
  mechanismPivot.userData.baseScale = mechanismPivot.scale.clone();
  group.userData.disposableMats = [ledMat, accentMat, darkInsetMat];
  group.userData.ledMat = ledMat;
  group.userData.leverPivot = mechanismPivot;
  group.userData.objectiveMechanic = mechanic;
  return group;
}

/**
 * Grounded Tactical Supply Pickup (Flashlight Battery Cell or Medical Calming Kit)
 * sitting cleanly on a low utility crate with a soft emissive indicator strip.
 */
export function buildSupplyPickupProp(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  kind: 'battery' | 'calm',
): THREE.Group {
  const group = new THREE.Group();

  const crate = new THREE.Mesh(geo.box, mats.darkSteel);
  crate.scale.set(0.68, 0.56, 0.54);
  crate.position.set(0, 0.28, 0);
  crate.castShadow = true;
  crate.receiveShadow = true;
  group.add(crate);

  const pickupItem = new THREE.Group();
  pickupItem.position.set(0, 0.56, 0);

  const glowColor = kind === 'battery' ? 0x38bdf8 : 0x34d399;
  const glowMat = new THREE.MeshStandardMaterial({
    color: glowColor,
    emissive: glowColor,
    emissiveIntensity: 3.4,
    roughness: 0.22,
    metalness: 0.15,
  });

  if (kind === 'battery') {
    const pack = new THREE.Mesh(geo.box, mats.brushedAluminum);
    pack.scale.set(0.26, 0.18, 0.16);
    pack.position.set(0, 0.09, 0);
    pack.castShadow = true;
    pickupItem.add(pack);

    const cellStrip = new THREE.Mesh(geo.box, glowMat);
    cellStrip.scale.set(0.2, 0.045, 0.17);
    cellStrip.position.set(0, 0.13, 0);
    pickupItem.add(cellStrip);
  } else {
    const medCase = new THREE.Mesh(geo.box, mats.houseApplianceWhite);
    medCase.scale.set(0.32, 0.14, 0.24);
    medCase.position.set(0, 0.07, 0);
    medCase.castShadow = true;
    pickupItem.add(medCase);

    const crossA = new THREE.Mesh(geo.box, glowMat);
    crossA.scale.set(0.14, 0.02, 0.045);
    crossA.position.set(0, 0.145, 0);
    pickupItem.add(crossA);

    const crossB = new THREE.Mesh(geo.box, glowMat);
    crossB.scale.set(0.045, 0.02, 0.14);
    crossB.position.set(0, 0.145, 0);
    pickupItem.add(crossB);
  }

  group.add(pickupItem);
  addContactShadow(group, mats, geo, 1.0, 0.85);
  group.userData.disposableMat = glowMat;
  group.userData.pickupItem = pickupItem;
  return group;
}

/**
 * Heavy Reinforced Master Chapter Exit Gate:
 * - Mounted cleanly on the North Wall of each Chapter's North Exit Hall.
 * - Features a heavy steel bulkhead frame, hinged door leaf (`userData.doorPivot`),
 *   and an overhead LED Status Bulkhead (`LOCKED` crimson -> `UNSEALED` emerald green!).
 */
export function buildMasterExitGate(
  mats: MaterialLibrary,
  geo: PropGeometryCache,
  unlocked: boolean,
): THREE.Group {
  const group = new THREE.Group();

  const frameTop = new THREE.Mesh(geo.box, mats.darkSteel);
  frameTop.scale.set(2.1, 0.24, 0.34);
  frameTop.position.set(0, 2.48, 0.14);
  frameTop.castShadow = true;
  group.add(frameTop);

  for (const side of [-1, 1]) {
    const jamb = new THREE.Mesh(geo.box, mats.darkSteel);
    jamb.scale.set(0.22, 2.52, 0.34);
    jamb.position.set(side * 0.96, 1.26, 0.14);
    jamb.castShadow = true;
    group.add(jamb);
  }

  const statusMat = new THREE.MeshStandardMaterial({
    color: unlocked ? 0x10b981 : 0xef4444,
    emissive: unlocked ? 0x10b981 : 0xef4444,
    emissiveIntensity: unlocked ? 4.4 : 3.4,
    roughness: 0.2,
    metalness: 0.1,
  });

  const signHousing = new THREE.Mesh(geo.box, mats.darkSteel);
  signHousing.scale.set(1.26, 0.24, 0.18);
  signHousing.position.set(0, 2.74, 0.22);
  group.add(signHousing);

  const statusBar = new THREE.Mesh(geo.box, statusMat);
  statusBar.scale.set(1.12, 0.12, 0.04);
  statusBar.position.set(0, 2.74, 0.31);
  group.add(statusBar);

  const recess = new THREE.Mesh(geo.plane, mats.darkInterior);
  recess.scale.set(1.72, 2.38, 1);
  recess.position.set(0, 1.19, 0.02);
  group.add(recess);

  const doorPivot = new THREE.Group();
  doorPivot.position.set(-0.84, 0, 0.14);

  const leaf = new THREE.Mesh(geo.box, mats.brushedAluminum);
  leaf.scale.set(1.68, 2.36, 0.1);
  leaf.position.set(0.84, 1.18, 0);
  leaf.castShadow = true;
  leaf.receiveShadow = true;
  doorPivot.add(leaf);

  const pushBar = new THREE.Mesh(geo.box, mats.darkSteel);
  pushBar.scale.set(1.28, 0.1, 0.1);
  pushBar.position.set(0.84, 1.05, 0.09);
  doorPivot.add(pushBar);

  const lockIndicator = new THREE.Mesh(geo.box, statusMat);
  lockIndicator.scale.set(0.16, 0.16, 0.06);
  lockIndicator.position.set(1.48, 1.32, 0.06);
  doorPivot.add(lockIndicator);

  group.add(doorPivot);
  group.userData.doorPivot = doorPivot;
  group.userData.statusMat = statusMat;
  group.userData.disposableMat = statusMat;
  return group;
}


