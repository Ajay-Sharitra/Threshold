import * as THREE from 'three';
import { ArchitecturalMaterialRegistry } from './architectureMaterials';
import { pickLoreForBiome } from './gameModes';
import { SeededRandom } from './prng';
import { MaterialLibrary } from './textures';
import {
  BiomeType,
  InteractableItem,
  LightAnchor,
  RampZone,
  UpperFloorZone,
  WallCollider,
  WorldMutationRecord,
} from './types';

export interface CellBuildContext {
  cx: number;
  cz: number;
  worldX: number;
  worldZ: number;
  cellSize: number;
  ceilingH: number;
  openN: boolean;
  openS: boolean;
  openE: boolean;
  openW: boolean;
  rng: SeededRandom;
  group: THREE.Group;
  colliders: WallCollider[];
  interactables: InteractableItem[];
  lights: LightAnchor[];
  ramps: RampZone[];
  upperFloors: UpperFloorZone[];
  mats: MaterialLibrary;
  archMats: ArchitecturalMaterialRegistry;
  rotatingParts: Array<{ obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }>;
  gravityZones: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }>;
  submergedZones: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; cold: boolean }>;
  descentMode: boolean;
}

export const NEW_BIOME_LABELS: Record<
  'hospital' | 'metro' | 'airport' | 'industrial' | 'hotel' | 'bunker' | 'office' | 'cavern' | 'apartments' | 'fracture',
  { full: string; short: string; ceiling: number }
> = {
  hospital: { full: 'LEVEL H-04 — ABANDONED HOSPITAL', short: 'HOSPITAL', ceiling: 3.7 },
  metro: { full: 'LEVEL M-09 — UNDERGROUND METRO', short: 'METRO', ceiling: 4.5 },
  airport: { full: 'LEVEL A-17 — ABANDONED AIRPORT', short: 'AIRPORT', ceiling: 5.4 },
  industrial: { full: 'LEVEL I-77 — INDUSTRIAL COMPLEX', short: 'INDUSTRIAL', ceiling: 5.2 },
  hotel: { full: 'LEVEL G-31 — ABANDONED HOTEL', short: 'HOTEL', ceiling: 4.0 },
  bunker: { full: 'LEVEL B-14 — UNDERGROUND BUNKER', short: 'BUNKER', ceiling: 3.4 },
  office: { full: 'LEVEL O-19 — ENDLESS OFFICE', short: 'OFFICE', ceiling: 3.3 },
  cavern: { full: 'LEVEL C-11 — SUBTERRANEAN CAVERN', short: 'CAVERN', ceiling: 6.2 },
  apartments: { full: 'LEVEL R-06 — RESIDENTIAL COMPLEX', short: 'APARTMENTS', ceiling: 3.5 },
  fracture: { full: 'LEVEL X-00 — REALITY FRACTURE', short: 'FRACTURE', ceiling: 5.6 },
};

export function isNewArchitecturalBiome(biome: BiomeType): biome is keyof typeof NEW_BIOME_LABELS {
  return biome in NEW_BIOME_LABELS;
}

function addBox(
  group: THREE.Group,
  colliders: WallCollider[] | null,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  mat: THREE.Material,
  worldX: number,
  worldZ: number,
  minY?: number,
  maxY?: number,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  group.add(m);
  if (colliders) {
    colliders.push({
      minX: worldX + x - w * 0.5,
      maxX: worldX + x + w * 0.5,
      minZ: worldZ + z - d * 0.5,
      maxZ: worldZ + z + d * 0.5,
      minY,
      maxY,
    });
  }
  return m;
}

/**
 * Adds believable architectural infrastructure to ANY cell:
 * overhead HVAC ducts, utility pipes, cable trays, fire sprinklers, recessed door headers, and floor drains.
 */
export function addArchitecturalCeilingInfrastructure(ctx: CellBuildContext, biome: BiomeType): void {
  const { group, ceilingH, cellSize, rng, archMats } = ctx;
  const half = cellSize * 0.5;
  const yPipe = ceilingH - 0.24;

  // Exposed HVAC duct run on industrial, hospital, metro, bunker, office, airport
  if (
    biome === 'hospital' ||
    biome === 'metro' ||
    biome === 'airport' ||
    biome === 'industrial' ||
    biome === 'bunker' ||
    biome === 'office' ||
    biome === 'backrooms'
  ) {
    const alongX = rng.next() > 0.5;
    const ductLen = cellSize - 0.6;
    const duct = new THREE.Mesh(
      new THREE.BoxGeometry(alongX ? ductLen : 0.42, 0.24, alongX ? 0.42 : ductLen),
      archMats.ductGalvanized,
    );
    duct.position.set(alongX ? 0 : half - 1.25, ceilingH - 0.16, alongX ? -half + 1.25 : 0);
    group.add(duct);

    // Parallel dual conduit pipes
    for (const offset of [-0.14, 0.14]) {
      const pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.035, 0.035, ductLen, 6),
        archMats.pipeMetal,
      );
      if (alongX) {
        pipe.rotation.z = Math.PI * 0.5;
        pipe.position.set(0, yPipe, half - 0.95 + offset);
      } else {
        pipe.rotation.x = Math.PI * 0.5;
        pipe.position.set(-half + 0.95 + offset, yPipe, 0);
      }
      group.add(pipe);
    }
  }

  // Floor drainage grate on damp / technical biomes
  if (
    biome === 'hospital' ||
    biome === 'metro' ||
    biome === 'industrial' ||
    biome === 'bunker' ||
    biome === 'poolrooms' ||
    biome === 'cavern'
  ) {
    if (rng.next() < 0.65) {
      const grate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.02, 0.52), archMats.drainGrate);
      grate.position.set(rng.range(-1.8, 1.8), 0.015, rng.range(-1.8, 1.8));
      group.add(grate);
    }
  }

  // Corner structural pilasters so walls never meet like raw paper boxes
  const pilasterW = biome === 'cavern' ? 0.65 : 0.34;
  const pilasterMat =
    archMats.getPack(biome)?.trim ?? archMats.pipeMetal;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const p = new THREE.Mesh(
        new THREE.BoxGeometry(pilasterW, ceilingH, pilasterW),
        pilasterMat,
      );
      p.position.set(sx * (half - pilasterW * 0.55), ceilingH * 0.5, sz * (half - pilasterW * 0.55));
      group.add(p);
    }
  }
}

/**
 * Builds walls with proper recessed architectural door openings & lintels instead of empty voids.
 */
function buildRecessedPerimeterWalls(
  ctx: CellBuildContext,
  wallMat: THREE.Material,
  trimMat: THREE.Material,
  doorWidth = 2.6,
  doorHeight = 2.55,
): void {
  const { group, colliders, cellSize, ceilingH, openN, openS, openE, openW, worldX, worldZ } = ctx;
  const half = cellSize * 0.5;
  const thick = 0.28;
  const sideLen = Math.max(0.5, (cellSize - doorWidth) * 0.5);
  const transomH = Math.max(0.35, ceilingH - doorHeight);

  const buildSide = (
    axis: 'N' | 'S' | 'E' | 'W',
    isOpen: boolean,
  ) => {
    const isNS = axis === 'N' || axis === 'S';
    const sign = axis === 'S' || axis === 'E' ? 1 : -1;

    if (!isOpen) {
      if (isNS) {
        addBox(group, colliders, 0, ceilingH * 0.5, sign * (half - thick * 0.5), cellSize, ceilingH, thick, wallMat, worldX, worldZ);
        addBox(group, null, 0, 0.12, sign * (half - thick - 0.03), cellSize - 0.2, 0.24, 0.06, trimMat, worldX, worldZ);
      } else {
        addBox(group, colliders, sign * (half - thick * 0.5), ceilingH * 0.5, 0, thick, ceilingH, cellSize, wallMat, worldX, worldZ);
        addBox(group, null, sign * (half - thick - 0.03), 0.12, 0, 0.06, 0.24, cellSize - 0.2, trimMat, worldX, worldZ);
      }
      return;
    }

    // Recessed architectural doorway opening: left jamb wall, right jamb wall, lintel header, and framed doorway surround
    const offset = doorWidth * 0.5 + sideLen * 0.5;
    if (isNS) {
      const zPos = sign * (half - thick * 0.5);
      addBox(group, colliders, -offset, ceilingH * 0.5, zPos, sideLen, ceilingH, thick, wallMat, worldX, worldZ);
      addBox(group, colliders, offset, ceilingH * 0.5, zPos, sideLen, ceilingH, thick, wallMat, worldX, worldZ);
      addBox(group, null, 0, doorHeight + transomH * 0.5, zPos, doorWidth + 0.12, transomH, thick, wallMat, worldX, worldZ);
      // Door jamb casing
      addBox(group, null, -doorWidth * 0.5, doorHeight * 0.5, zPos, 0.12, doorHeight, thick + 0.08, trimMat, worldX, worldZ);
      addBox(group, null, doorWidth * 0.5, doorHeight * 0.5, zPos, 0.12, doorHeight, thick + 0.08, trimMat, worldX, worldZ);
      addBox(group, null, 0, doorHeight + 0.05, zPos, doorWidth + 0.24, 0.12, thick + 0.08, trimMat, worldX, worldZ);
    } else {
      const xPos = sign * (half - thick * 0.5);
      addBox(group, colliders, xPos, ceilingH * 0.5, -offset, thick, ceilingH, sideLen, wallMat, worldX, worldZ);
      addBox(group, colliders, xPos, ceilingH * 0.5, offset, thick, ceilingH, sideLen, wallMat, worldX, worldZ);
      addBox(group, null, xPos, doorHeight + transomH * 0.5, 0, thick, transomH, doorWidth + 0.12, wallMat, worldX, worldZ);
      // Door jamb casing
      addBox(group, null, xPos, doorHeight * 0.5, -doorWidth * 0.5, thick + 0.08, doorHeight, 0.12, trimMat, worldX, worldZ);
      addBox(group, null, xPos, doorHeight * 0.5, doorWidth * 0.5, thick + 0.08, doorHeight, 0.12, trimMat, worldX, worldZ);
      addBox(group, null, xPos, doorHeight + 0.05, 0, thick + 0.08, 0.12, doorWidth + 0.24, trimMat, worldX, worldZ);
    }
  };

  buildSide('N', openN);
  buildSide('S', openS);
  buildSide('E', openE);
  buildSide('W', openW);
}

/**
 * Adds interactive physical gameplay elements into architectural rooms:
 * - Pushable crates/carts
 * - Breakable overhead/wall light fixtures
 * - Discoverable Lore Documents & Audio Logs
 * - Security keypad / vent switch
 * - Descent Service Elevator (in Infinite Descent mode)
 */
function populatePhysicalInteractables(
  ctx: CellBuildContext,
  biome: BiomeType,
  cellLight: LightAnchor,
): void {
  const { cx, cz, worldX, worldZ, rng, group, interactables, archMats, descentMode } = ctx;
  const cellKey = `${cx}_${cz}`;

  // 1. Pushable crate or medical/luggage cart (~32% of rooms, off-center so paths stay navigable)
  if (rng.next() < 0.34) {
    const px = rng.range(-2.3, 2.3);
    const pz = rng.range(-2.3, 2.3);
    const crate = new THREE.Group();
    const isCart = biome === 'hospital' || biome === 'airport' || biome === 'hotel';
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(isCart ? 1.05 : 0.92, isCart ? 0.84 : 0.92, isCart ? 0.68 : 0.92),
      isCart ? archMats.ductGalvanized : archMats.crateIndustrial,
    );
    body.position.y = isCart ? 0.48 : 0.46;
    crate.add(body);
    if (isCart) {
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.66, 6), archMats.pipeMetal);
      handle.rotation.x = Math.PI * 0.5;
      handle.position.set(0.54, 0.94, 0);
      crate.add(handle);
    }
    crate.position.set(px, 0, pz);
    group.add(crate);

    interactables.push({
      id: `push_${cellKey}`,
      position: new THREE.Vector3(worldX + px, 0.65, worldZ + pz),
      kind: 'pushable_crate',
      prompt: isCart ? '[E] Push wheeled utility cart' : '[E] Shove heavy storage crate',
      inspectText: isCart
        ? 'The steel casters screech loudly across the floor. Something in the next wing stops moving.'
        : 'You heave the heavy crate forward. The wooden scrape reverberates down the corridor.',
      mesh: crate,
    });
  }

  // 2. Breakable light fixture switch / low bulb (~26% of rooms)
  if (rng.next() < 0.28) {
    const lx = rng.range(-2.8, 2.8);
    const lz = -3.4;
    const sconce = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.48, 0.16),
      cellLight.emissiveMat ?? archMats.keypadPanel,
    );
    sconce.position.set(lx, 1.85, lz);
    group.add(sconce);

    interactables.push({
      id: `brklight_${cellKey}`,
      position: new THREE.Vector3(worldX + lx, 1.75, worldZ + lz + 0.35),
      kind: 'breakable_light',
      prompt: '[E] Shatter wall light fixture (creates dark cover — LOUD)',
      inspectText: 'Glass bursts across the floor. Darkness swallows the room—and the Predator hears the shatter.',
      mesh: sconce,
      lightAnchorRef: cellLight,
    });
  }

  // 3. Discoverable Lore Document or Audio Tape (~24% of rooms)
  if (rng.next() < 0.26) {
    const doc = pickLoreForBiome(biome, cx * 73 + cz * 131);
    const dx = rng.range(-2.1, 2.1);
    const dz = rng.range(-2.1, 2.1);
    const isAudio = doc.kind === 'audio_log';
    const prop = new THREE.Mesh(
      new THREE.BoxGeometry(isAudio ? 0.26 : 0.34, 0.04, isAudio ? 0.18 : 0.44),
      isAudio ? archMats.audioTape : archMats.paperLore,
    );
    prop.position.set(dx, 0.04, dz);
    prop.rotation.y = rng.range(0, Math.PI * 2);
    group.add(prop);

    interactables.push({
      id: `lore_${cellKey}_${doc.id}`,
      position: new THREE.Vector3(worldX + dx, 0.45, worldZ + dz),
      kind: isAudio ? 'audio_log' : 'lore_document',
      prompt: isAudio ? `[E] Play audio tape: ${doc.title}` : `[E] Read record: ${doc.title}`,
      inspectText: `${doc.title} (${doc.code}) — ${doc.body}`,
      mesh: prop,
      loreDoc: doc,
    });
  }

  // 4. Ventilation / Security Keypad Panel (~18% of rooms)
  if (rng.next() < 0.2) {
    const kx = 3.55;
    const kz = rng.range(-1.6, 1.6);
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.3), archMats.keypadPanel);
    panel.position.set(kx, 1.45, kz);
    group.add(panel);
    const code = `${1000 + Math.abs((cx * 37 + cz * 91) % 8999)}`;

    interactables.push({
      id: `keypad_${cellKey}`,
      position: new THREE.Vector3(worldX + kx - 0.3, 1.45, worldZ + kz),
      kind: biome === 'bunker' || biome === 'airport' ? 'keypad_door' : 'vent_switch',
      prompt:
        biome === 'bunker' || biome === 'airport'
          ? `[E] Override security keypad (Code ${code})`
          : '[E] Toggle ventilation damper switch',
      inspectText:
        biome === 'bunker' || biome === 'airport'
          ? `Security interlock ${code} overridden. Air pressure shifts across adjacent bulkheads.`
          : 'Ventilation damper clunks shut. Stale air clears, but the metallic clang echoes through the ducts.',
      mesh: panel,
      keypadCode: code,
    });
  }

  // 5. Infinite Descent Elevator (every 3rd room in Infinite Descent mode)
  if (descentMode && Math.abs(cx + cz) % 3 === 2) {
    const elev = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.7, 0.35), archMats.pipeMetal);
    frame.position.set(0, 1.35, 0);
    elev.add(frame);
    const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.16, 0.12), archMats.keypadPanel);
    beacon.position.set(0, 2.48, 0.18);
    elev.add(beacon);
    elev.position.set(0, 0, -ctx.cellSize * 0.5 + 0.55);
    group.add(elev);

    interactables.push({
      id: `descent_elev_${cellKey}`,
      position: new THREE.Vector3(worldX, 1.35, worldZ - ctx.cellSize * 0.5 + 1.15),
      kind: 'descent_elevator',
      prompt: '[E] Board Service Elevator — Descend to Next Floor',
      inspectText: 'Elevator cables groan as the cage drops deeper beneath the complex...',
      mesh: elev,
    });
  }
}

/**
 * Builds one complete architectural cell for any of the 10 new ULTIMATE EVOLUTION environments.
 */
export function buildNewArchitecturalCell(
  biome: keyof typeof NEW_BIOME_LABELS,
  ctx: CellBuildContext,
): void {
  const pack = ctx.archMats.getPack(biome);
  if (!pack) return;

  const { group, colliders, cellSize, ceilingH, worldX, worldZ, rng, lights, ramps, upperFloors } = ctx;
  const half = cellSize * 0.5;

  // Floor & Ceiling slabs
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(cellSize, cellSize), pack.floor);
  floor.rotation.x = -Math.PI * 0.5;
  floor.receiveShadow = true;
  group.add(floor);

  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(cellSize, cellSize), pack.ceiling);
  ceil.rotation.x = Math.PI * 0.5;
  ceil.position.y = ceilingH;
  group.add(ceil);

  // Recessed perimeter walls with proper doorway openings
  const doorW = biome === 'airport' || biome === 'metro' || biome === 'industrial' ? 3.4 : 2.6;
  const doorH = biome === 'bunker' ? 2.35 : 2.65;
  buildRecessedPerimeterWalls(ctx, pack.wall, pack.trim, doorW, doorH);
  addArchitecturalCeilingInfrastructure(ctx, biome);

  // Overhead light fixture + calibrated LightAnchor
  const lightColors: Record<keyof typeof NEW_BIOME_LABELS, number> = {
    hospital: 0xd8f5ec,
    metro: 0xffd08c,
    airport: 0xcce2ff,
    industrial: 0xffa652,
    hotel: 0xffd394,
    bunker: 0xe2d4b0,
    office: 0xe6f2e8,
    cavern: 0x7fd8e8,
    apartments: 0xf5d6a4,
    fracture: 0xc68aff,
  };
  const emissiveMat = ctx.mats.createFluorescentMaterial(lightColors[biome], 1.25);
  const lamp = new THREE.Mesh(
    new THREE.BoxGeometry(biome === 'hotel' ? 0.7 : 1.8, 0.08, biome === 'hotel' ? 0.7 : 0.34),
    emissiveMat,
  );
  lamp.position.set(0, ceilingH - 0.06, 0);
  group.add(lamp);

  const cellLight: LightAnchor = {
    position: new THREE.Vector3(worldX, ceilingH - 0.35, worldZ),
    baseColor: new THREE.Color(lightColors[biome]),
    baseIntensity: biome === 'cavern' || biome === 'bunker' ? 1.55 : 2.0,
    distance: 15,
    flickerSeed: rng.next() * 100,
    flickerRate: biome === 'hospital' || biome === 'industrial' ? 2.4 : 1.1,
    isBroken: rng.next() < 0.18,
    biome,
    emissiveMat,
  };
  lights.push(cellLight);

  // Biome-Specific Architectural Vocabulary & Multi-Level Structures
  const roomType = Math.abs(ctx.cx * 17 + ctx.cz * 31) % 4;

  switch (biome) {
    case 'hospital': {
      // Operating theatre, Patient ward, ICU, Underground morgue
      if (roomType === 0) {
        // Operating Theatre: central steel surgical table + overhead articulated surgical lamp
        addBox(group, colliders, 0, 0.48, 0, 2.1, 0.96, 0.95, pack.metal, worldX, worldZ);
        const rig = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.14, 12), pack.accent);
        rig.position.set(0, ceilingH - 1.05, 0);
        group.add(rig);
        addBox(group, null, 0, ceilingH - 0.52, 0, 0.12, 1.0, 0.12, pack.metal, worldX, worldZ);
      } else if (roomType === 1) {
        // Patient Ward: twin hospital beds with curtain dividers
        for (const sx of [-2.4, 2.4]) {
          addBox(group, colliders, sx, 0.42, -1.6, 1.15, 0.84, 2.15, pack.wallSecondary, worldX, worldZ);
          addBox(group, null, sx, 1.85, -0.35, 0.04, 1.9, 2.1, pack.glass, worldX, worldZ);
        }
      } else if (roomType === 2) {
        // Underground Morgue: stainless steel cold-storage wall bank
        addBox(group, colliders, -half + 0.85, 1.3, 0, 1.1, 2.5, 4.4, pack.metal, worldX, worldZ);
        for (let r = 0; r < 3; r++) {
          for (let c = -1; c <= 1; c++) {
            addBox(group, null, -half + 1.43, 0.55 + r * 0.72, c * 1.25, 0.06, 0.54, 1.02, pack.trim, worldX, worldZ);
          }
        }
      } else {
        // Emergency ICU Corridor: glass nurse station + medical crash cabinet
        addBox(group, colliders, 2.1, 0.58, 1.9, 2.2, 1.16, 0.9, pack.wallSecondary, worldX, worldZ);
        addBox(group, null, 2.1, 1.65, 1.5, 2.2, 1.0, 0.08, pack.glass, worldX, worldZ);
      }
      break;
    }

    case 'metro': {
      // Platforms, Abandoned train carriages, Service tunnels, Ticketing halls
      if (roomType === 0 || roomType === 1) {
        // Subway Platform + Abandoned Train Carriage with open boarding gap
        addBox(group, colliders, -2.55, 1.55, 0, 2.15, 2.9, 6.2, pack.metal, worldX, worldZ);
        addBox(group, null, -1.45, 1.75, 0, 0.08, 1.1, 5.2, pack.glass, worldX, worldZ);
        // Yellow tactile edge strip + steel track rail
        addBox(group, null, -1.1, 0.04, 0, 0.16, 0.06, cellSize - 0.6, pack.accent, worldX, worldZ);
        // Platform structural columns
        for (const czOff of [-2.4, 2.4]) {
          addBox(group, colliders, 2.2, ceilingH * 0.5, czOff, 0.45, ceilingH, 0.45, pack.trim, worldX, worldZ);
        }
      } else if (roomType === 2) {
        // Ticketing Hall: stainless steel turnstile bank + illuminated route map board
        for (let i = -2; i <= 2; i += 2) {
          addBox(group, colliders, i * 0.9, 0.52, 0.8, 0.32, 1.04, 1.2, pack.metal, worldX, worldZ);
        }
        addBox(group, null, 0, 2.1, -half + 0.4, 3.6, 1.1, 0.12, pack.accent, worldX, worldZ);
      } else {
        // Service Tunnel: arched rib braces + side cable rack
        for (const zOff of [-2.6, 0, 2.6]) {
          addBox(group, null, 0, ceilingH - 0.28, zOff, cellSize - 0.5, 0.36, 0.26, pack.trim, worldX, worldZ);
        }
        addBox(group, colliders, 2.8, 1.1, 0, 0.65, 2.1, 4.8, pack.metal, worldX, worldZ);
      }
      break;
    }

    case 'airport': {
      // Departure terminal, Baggage carousel, Security checkpoint, Aircraft hangar
      // Exposed steel roof trusses
      for (const zOff of [-2.6, 2.6]) {
        addBox(group, null, 0, ceilingH - 0.45, zOff, cellSize - 0.5, 0.24, 0.24, pack.metal, worldX, worldZ);
      }
      if (roomType === 0) {
        // Departure terminal seating rows + Flight info board
        for (const zOff of [-1.8, 1.8]) {
          addBox(group, colliders, -1.6, 0.42, zOff, 2.8, 0.84, 0.68, pack.trim, worldX, worldZ);
        }
        addBox(group, null, 0, 3.3, -half + 0.35, 3.8, 1.0, 0.14, pack.accent, worldX, worldZ);
      } else if (roomType === 1) {
        // Baggage claim conveyor island
        addBox(group, colliders, 0, 0.42, 0, 3.4, 0.84, 2.2, pack.metal, worldX, worldZ);
        addBox(group, null, 0, 0.86, 0, 3.0, 0.08, 1.8, pack.trim, worldX, worldZ);
      } else if (roomType === 2) {
        // Security checkpoint walkthrough metal detectors
        for (const sx of [-1.8, 1.8]) {
          addBox(group, colliders, sx - 0.55, 1.15, 0, 0.18, 2.3, 0.65, pack.metal, worldX, worldZ);
          addBox(group, colliders, sx + 0.55, 1.15, 0, 0.18, 2.3, 0.65, pack.metal, worldX, worldZ);
          addBox(group, null, sx, 2.32, 0, 1.28, 0.18, 0.65, pack.accent, worldX, worldZ);
        }
      } else {
        // Cold Aircraft Hangar Bay (triggers cold temperature hazard!)
        ctx.submergedZones.push({
          minX: worldX - half + 0.5,
          maxX: worldX + half - 0.5,
          minZ: worldZ - half + 0.5,
          maxZ: worldZ + half - 0.5,
          cold: true,
        });
        addBox(group, colliders, -2.5, 1.6, -2.1, 1.6, 3.2, 2.4, pack.metal, worldX, worldZ);
      }
      break;
    }

    case 'industrial': {
      // Machinery hall, Catwalk mezzanine + accessible ramp, Boiler room, Conveyor
      if (roomType === 0) {
        // Elevated Steel Catwalk Mezzanine + Walkable Ramp!
        const catY = 2.0;
        addBox(group, null, 0, catY - 0.08, -2.4, cellSize - 1.2, 0.16, 2.2, pack.metal, worldX, worldZ);
        // Guardrail
        addBox(group, null, 0, catY + 0.52, -1.35, cellSize - 1.2, 0.08, 0.08, pack.accent, worldX, worldZ);
        upperFloors.push({
          minX: worldX - half + 0.6,
          maxX: worldX + half - 0.6,
          minZ: worldZ - 3.5,
          maxZ: worldZ - 1.3,
          y: catY,
        });
        // Accessible ramp connecting floor to catwalk
        const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.14, 1.35), pack.metal);
        rampMesh.position.set(1.2, catY * 0.5, -0.2);
        rampMesh.rotation.z = Math.atan2(catY, 3.6);
        group.add(rampMesh);
        ramps.push({
          minX: worldX - 0.6,
          maxX: worldX + 3.0,
          minZ: worldZ - 0.9,
          maxZ: worldZ + 0.5,
          ascendAxis: '+x',
          topY: catY,
        });
      } else if (roomType === 1) {
        // Massive Boiler Cylinders + Vertical Pipe Risers
        for (const sx of [-2.2, 2.2]) {
          const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 3.2, 12), pack.metal);
          boiler.position.set(sx, 1.6, -1.6);
          group.add(boiler);
          colliders.push({
            minX: worldX + sx - 1.0,
            maxX: worldX + sx + 1.0,
            minZ: worldZ - 2.6,
            maxZ: worldZ - 0.6,
          });
        }
      } else {
        // Conveyor & Control Console
        addBox(group, colliders, 0, 0.55, 1.8, 4.8, 1.1, 1.1, pack.trim, worldX, worldZ);
        addBox(group, colliders, -2.4, 0.65, -2.2, 1.8, 1.3, 0.9, pack.metal, worldX, worldZ);
        addBox(group, null, -2.4, 1.36, -2.1, 1.4, 0.14, 0.45, pack.accent, worldX, worldZ);
      }
      break;
    }

    case 'hotel': {
      // Reception, Ballroom Mezzanine, Guest Room, Service Utility
      if (roomType === 0) {
        // Grand Reception Desk + Warm Brass Chandelier Ring
        addBox(group, colliders, 0, 0.58, -2.1, 3.8, 1.16, 1.05, pack.trim, worldX, worldZ);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.08, 8, 18), pack.accent);
        ring.rotation.x = Math.PI * 0.5;
        ring.position.set(0, ceilingH - 0.85, 0);
        group.add(ring);
      } else if (roomType === 1) {
        // Guest Room: King Bed + Nightstands + Mirror Wardrobe
        addBox(group, colliders, -1.8, 0.36, -1.8, 2.2, 0.72, 2.3, pack.wallSecondary, worldX, worldZ);
        addBox(group, colliders, 2.6, 1.15, -2.1, 1.0, 2.3, 1.8, pack.trim, worldX, worldZ);
      } else {
        // Ornate Ballroom Columns + Raised Stage Platform
        for (const sx of [-2.4, 2.4]) {
          for (const sz of [-2.4, 2.4]) {
            const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, ceilingH, 10), pack.metal);
            col.position.set(sx, ceilingH * 0.5, sz);
            group.add(col);
          }
        }
      }
      break;
    }

    case 'bunker': {
      // Command Center, Comms Room, Barracks, Blast Bulkheads
      // Heavy concrete ceiling ribs
      for (const zOff of [-2.5, 0, 2.5]) {
        addBox(group, null, 0, ceilingH - 0.22, zOff, cellSize - 0.4, 0.34, 0.35, pack.trim, worldX, worldZ);
      }
      if (roomType === 0) {
        // Military Tactical Command Table + Red Status Wall
        addBox(group, colliders, 0, 0.48, 0, 2.8, 0.96, 1.8, pack.metal, worldX, worldZ);
        addBox(group, null, 0, 0.98, 0, 2.4, 0.06, 1.4, pack.accent, worldX, worldZ);
      } else if (roomType === 1) {
        // Communications Server & Radio Racks
        for (const sx of [-2.6, 2.6]) {
          addBox(group, colliders, sx, 1.15, -1.6, 0.9, 2.3, 2.8, pack.metal, worldX, worldZ);
          addBox(group, null, sx + (sx < 0 ? 0.48 : -0.48), 1.65, -1.6, 0.05, 0.22, 2.2, pack.accent, worldX, worldZ);
        }
      } else {
        // Bunker Barracks Steel Bunks
        for (const sx of [-2.4, 2.4]) {
          addBox(group, colliders, sx, 0.38, 1.6, 1.05, 0.76, 2.1, pack.metal, worldX, worldZ);
          addBox(group, null, sx, 1.42, 1.6, 1.05, 0.14, 2.1, pack.metal, worldX, worldZ);
        }
      }
      break;
    }

    case 'office': {
      // Endless Cubicles, Glass Conference Room, Server Room
      if (roomType === 0 || roomType === 1) {
        // Repetitive Cubicle Partitions + Desks + Glowing CRT Monitors
        for (const sx of [-2.1, 2.1]) {
          addBox(group, colliders, sx, 0.72, -1.6, 2.1, 1.44, 0.12, pack.wallSecondary, worldX, worldZ);
          addBox(group, colliders, sx, 0.38, -2.15, 1.9, 0.76, 0.88, pack.trim, worldX, worldZ);
          addBox(group, null, sx, 0.96, -2.15, 0.48, 0.38, 0.36, pack.accent, worldX, worldZ);
        }
      } else if (roomType === 2) {
        // Glass Conference Room
        addBox(group, colliders, 0, 0.4, 0, 3.2, 0.8, 1.4, pack.trim, worldX, worldZ);
        addBox(group, null, 0, 1.5, -2.8, 4.4, 2.6, 0.08, pack.glass, worldX, worldZ);
      } else {
        // Server Room Aisles
        for (const sx of [-2.3, 2.3]) {
          addBox(group, colliders, sx, 1.2, 0, 0.95, 2.4, 4.4, pack.metal, worldX, worldZ);
          addBox(group, null, sx + (sx < 0 ? 0.5 : -0.5), 1.5, 0, 0.04, 1.8, 3.8, pack.accent, worldX, worldZ);
        }
      }
      break;
    }

    case 'cavern': {
      // Natural Rock Pillars, Stalactites, Underground Cold Lake (Oxygen + Hypothermia Zone!)
      for (let i = 0; i < 6; i++) {
        const rx = rng.range(-3.1, 3.1);
        const rz = rng.range(-3.1, 3.1);
        const sh = rng.range(0.9, 2.3);
        const stalactite = new THREE.Mesh(new THREE.ConeGeometry(rng.range(0.22, 0.55), sh, 6), pack.wall);
        stalactite.rotation.x = Math.PI;
        stalactite.position.set(rx, ceilingH - sh * 0.48, rz);
        group.add(stalactite);
      }
      if (roomType === 0 || roomType === 2) {
        // Flooded Underground Lake Basin — triggers oxygen & hypothermia if player wades deep!
        if (pack.water) {
          const water = new THREE.Mesh(new THREE.PlaneGeometry(cellSize - 0.6, cellSize - 0.6), pack.water);
          water.rotation.x = -Math.PI * 0.5;
          water.position.y = 0.34;
          group.add(water);
        }
        ctx.submergedZones.push({
          minX: worldX - half + 0.8,
          maxX: worldX + half - 0.8,
          minZ: worldZ - half + 0.8,
          maxZ: worldZ + half - 0.8,
          cold: true,
        });
        // Raised stone stepping walkway so observant players can cross safely
        addBox(group, null, 0, 0.24, 0, 1.65, 0.48, cellSize - 0.6, pack.trim, worldX, worldZ);
      } else {
        // Massive rocky cavern outcrop
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.35, 0), pack.wall);
        rock.position.set(-2.3, 1.1, -2.0);
        group.add(rock);
        colliders.push({
          minX: worldX - 3.4,
          maxX: worldX - 1.2,
          minZ: worldZ - 3.1,
          maxZ: worldZ - 0.9,
        });
      }
      break;
    }

    case 'apartments': {
      // Shared Corridor, Apartment Interior, Stairwell Landing, Parking Deck
      if (roomType === 0) {
        // Apartment Living Space: kitchen counter + dining table + window alcove
        addBox(group, colliders, -2.5, 0.48, -2.1, 2.2, 0.96, 0.85, pack.wallSecondary, worldX, worldZ);
        addBox(group, colliders, 1.8, 0.4, 1.5, 1.6, 0.8, 1.1, pack.trim, worldX, worldZ);
      } else if (roomType === 1) {
        // Accessible Stairwell Landing up to Mezzanine Balcony
        const stairY = 1.85;
        addBox(group, null, -2.2, stairY - 0.08, 0, 2.4, 0.16, cellSize - 1.2, pack.trim, worldX, worldZ);
        upperFloors.push({
          minX: worldX - 3.4,
          maxX: worldX - 1.0,
          minZ: worldZ - half + 0.6,
          maxZ: worldZ + half - 0.6,
          y: stairY,
        });
        const stairRamp = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 3.6), pack.metal);
        stairRamp.position.set(0.2, stairY * 0.5, 0);
        stairRamp.rotation.x = -Math.atan2(stairY, 3.4);
        group.add(stairRamp);
        ramps.push({
          minX: worldX - 0.55,
          maxX: worldX + 0.95,
          minZ: worldZ - 1.7,
          maxZ: worldZ + 1.7,
          ascendAxis: '+z',
          topY: stairY,
        });
      } else {
        // Residential Corridor with numbered apartment doors & concrete pillars
        addBox(group, colliders, 2.5, 1.1, -2.3, 0.55, 2.2, 0.55, pack.trim, worldX, worldZ);
        addBox(group, null, -half + 0.34, 1.2, 0, 0.12, 2.4, 1.15, pack.trim, worldX, worldZ);
      }
      break;
    }

    case 'fracture': {
      // Reality Fracture Dimension — Non-Euclidean Geometry 2.0 showcase!
      // Rotating Impossible Architectural Rings + Inverted Pillars + Gravity Inversion Zone!
      const archRing = new THREE.Group();
      const ringA = new THREE.Mesh(new THREE.TorusGeometry(2.35, 0.14, 8, 24), pack.accent);
      const ringB = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.18, 0.18), pack.metal);
      archRing.add(ringA, ringB);
      archRing.position.set(0, ceilingH * 0.52, 0);
      group.add(archRing);
      ctx.rotatingParts.push({
        obj: archRing,
        axis: roomType % 2 === 0 ? 'y' : 'z',
        speed: roomType % 2 === 0 ? 0.35 : 0.24,
      });

      // Ceiling-hanging inverted doorways & floating monoliths
      for (const sx of [-2.6, 2.6]) {
        const mono = new THREE.Mesh(new THREE.BoxGeometry(0.62, 2.4, 0.62), pack.wallSecondary);
        mono.position.set(sx, ceilingH - 1.2, -1.8);
        group.add(mono);
      }

      // Gravity Inversion Zone on alternating fracture chambers!
      if (roomType === 1 || roomType === 3) {
        ctx.gravityZones.push({
          minX: worldX - 2.6,
          maxX: worldX + 2.6,
          minZ: worldZ - 2.6,
          maxZ: worldZ + 2.6,
        });
        const pad = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.65, 20), pack.accent);
        pad.rotation.x = -Math.PI * 0.5;
        pad.position.y = 0.04;
        group.add(pad);
      }
      break;
    }
  }

  populatePhysicalInteractables(ctx, biome, cellLight);
}

/**
 * Non-Euclidean Geometry 2.0 Runtime Controller:
 * Drives rotating architectural sections, smooth gravity-inversion roll transitions,
 * subtle corridor spatial elongation / breathing, and maintains an inspectable mutation history.
 */
export class NonEuclideanController {
  public gravityInverted = false;
  public currentGravityRollRad = 0;
  public manualGravityTimerSec = 0;
  public corridorStretchZ = 1.0;
  public mutationHistory: WorldMutationRecord[] = [];
  private nextMutationId = 1;

  public recordMutation(
    timeSec: number,
    cellX: number,
    cellZ: number,
    biome: BiomeType,
    kind: WorldMutationRecord['kind'],
    summary: string,
  ): void {
    this.mutationHistory.unshift({
      id: this.nextMutationId++,
      timeSec,
      cellX,
      cellZ,
      biome,
      kind,
      summary,
    });
    if (this.mutationHistory.length > 28) {
      this.mutationHistory.length = 28;
    }
  }

  public triggerManualGravityInversion(
    durationSec: number,
    timeSec: number,
    cellX: number,
    cellZ: number,
    biome: BiomeType,
  ): void {
    this.manualGravityTimerSec = Math.max(this.manualGravityTimerSec, durationSec);
    this.recordMutation(
      timeSec,
      cellX,
      cellZ,
      biome,
      'gravity_inversion',
      `Gravity vector inverted across sector (${cellX}, ${cellZ}) for ${durationSec.toFixed(0)}s`,
    );
  }

  public update(
    dt: number,
    elapsed: number,
    inGravityZone: boolean,
    rotatingParts: Array<{ obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }>,
    dread01: number,
  ): void {
    if (this.manualGravityTimerSec > 0) {
      this.manualGravityTimerSec = Math.max(0, this.manualGravityTimerSec - dt);
    }

    this.gravityInverted = inGravityZone || this.manualGravityTimerSec > 0;
    const targetRoll = this.gravityInverted ? Math.PI : 0;
    this.currentGravityRollRad += (targetRoll - this.currentGravityRollRad) * Math.min(1, dt * 3.4);

    // Subtle spatial breathing of corridor perspective at elevated dread
    const targetStretch = 1.0 + Math.sin(elapsed * 0.42) * 0.035 * dread01;
    this.corridorStretchZ += (targetStretch - this.corridorStretchZ) * Math.min(1, dt * 2.0);

    // Animate rotating architectural sections smoothly
    for (let i = 0; i < rotatingParts.length; i++) {
      const part = rotatingParts[i];
      if (!part.obj.parent) continue;
      if (part.axis === 'x') part.obj.rotation.x += part.speed * dt;
      else if (part.axis === 'y') part.obj.rotation.y += part.speed * dt;
      else part.obj.rotation.z += part.speed * dt;
    }
  }

  public reset(): void {
    this.gravityInverted = false;
    this.currentGravityRollRad = 0;
    this.manualGravityTimerSec = 0;
    this.corridorStretchZ = 1.0;
    this.mutationHistory = [];
  }
}
