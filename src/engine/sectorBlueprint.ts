import { SeededRandom } from './prng';
import { ArchitecturalStyleId, BiomeType } from './types';

export type SectorRoomRole =
  | 'vestibule'
  | 'corridor'
  | 'atrium'
  | 'wing_chamber'
  | 'stairwell'
  | 'elevator_shaft'
  | 'maintenance_tunnel'
  | 'pump_room'
  | 'power_station'
  | 'security_room'
  | 'observation_lab'
  | 'hidden_room'
  | 'extraction_hall'
  | 'flooded_passage'
  | 'collapsed_wing'
  | 'mezzanine_balcony';

export type DoorEdgeKind =
  | 'open_arch'
  | 'doorway'
  | 'security_door'
  | 'flooded_bulkhead'
  | 'vent_crawl'
  | 'hidden_seam';

export interface ArchitecturalStyleProfile {
  id: ArchitecturalStyleId;
  label: string;
  ceilingScale: number;
  doorWidth: number;
  doorHeight: number;
  pilasterWidth: number;
  weatheringIntensity: number;
  lightTintHex: number;
  signagePrefix: string;
  hasArches: boolean;
  hasExposedDucts: boolean;
  hasCableTrays: boolean;
  hasPipes: boolean;
  hasCoherentTrim: boolean;
}

export const ARCHITECTURAL_STYLES: Record<ArchitecturalStyleId, ArchitecturalStyleProfile> = {
  brutalist: {
    id: 'brutalist',
    label: 'Brutalist Concrete',
    ceilingScale: 1.15,
    doorWidth: 2.5,
    doorHeight: 2.55,
    pilasterWidth: 0.48,
    weatheringIntensity: 0.78,
    lightTintHex: 0xd9d4c4,
    signagePrefix: 'BLK',
    hasArches: false,
    hasExposedDucts: true,
    hasCableTrays: true,
    hasPipes: true,
    hasCoherentTrim: false,
  },
  institutional: {
    id: 'institutional',
    label: 'Institutional Clinical',
    ceilingScale: 0.98,
    doorWidth: 2.4,
    doorHeight: 2.45,
    pilasterWidth: 0.3,
    weatheringIntensity: 0.52,
    lightTintHex: 0xd8f5ec,
    signagePrefix: 'WRD',
    hasArches: false,
    hasExposedDucts: true,
    hasCableTrays: false,
    hasPipes: true,
    hasCoherentTrim: true,
  },
  industrial: {
    id: 'industrial',
    label: 'Heavy Industrial',
    ceilingScale: 1.28,
    doorWidth: 2.9,
    doorHeight: 2.75,
    pilasterWidth: 0.42,
    weatheringIntensity: 0.88,
    lightTintHex: 0xffba70,
    signagePrefix: 'IND',
    hasArches: false,
    hasExposedDucts: true,
    hasCableTrays: true,
    hasPipes: true,
    hasCoherentTrim: false,
  },
  modernist: {
    id: 'modernist',
    label: 'Glass Modernist',
    ceilingScale: 1.12,
    doorWidth: 2.8,
    doorHeight: 2.65,
    pilasterWidth: 0.26,
    weatheringIntensity: 0.36,
    lightTintHex: 0xcfe8ff,
    signagePrefix: 'MOD',
    hasArches: false,
    hasExposedDucts: false,
    hasCableTrays: true,
    hasPipes: false,
    hasCoherentTrim: true,
  },
  soviet: {
    id: 'soviet',
    label: 'Soviet Bunker-Era',
    ceilingScale: 0.94,
    doorWidth: 2.2,
    doorHeight: 2.35,
    pilasterWidth: 0.44,
    weatheringIntensity: 0.92,
    lightTintHex: 0xe3c28d,
    signagePrefix: 'OBK',
    hasArches: true,
    hasExposedDucts: true,
    hasCableTrays: true,
    hasPipes: true,
    hasCoherentTrim: false,
  },
  art_deco: {
    id: 'art_deco',
    label: 'Decaying Art Deco',
    ceilingScale: 1.18,
    doorWidth: 2.6,
    doorHeight: 2.7,
    pilasterWidth: 0.38,
    weatheringIntensity: 0.58,
    lightTintHex: 0xf2cf8a,
    signagePrefix: 'GRD',
    hasArches: true,
    hasExposedDucts: false,
    hasCableTrays: false,
    hasPipes: false,
    hasCoherentTrim: true,
  },
  retro_commercial: {
    id: 'retro_commercial',
    label: '1990s Commercial',
    ceilingScale: 1.06,
    doorWidth: 3.1,
    doorHeight: 2.7,
    pilasterWidth: 0.32,
    weatheringIntensity: 0.48,
    lightTintHex: 0xffe4a8,
    signagePrefix: 'CON',
    hasArches: true,
    hasExposedDucts: true,
    hasCableTrays: false,
    hasPipes: false,
    hasCoherentTrim: true,
  },
  decaying_residential: {
    id: 'decaying_residential',
    label: 'Decaying Residential',
    ceilingScale: 0.9,
    doorWidth: 2.1,
    doorHeight: 2.25,
    pilasterWidth: 0.24,
    weatheringIntensity: 0.74,
    lightTintHex: 0xf0c992,
    signagePrefix: 'APT',
    hasArches: false,
    hasExposedDucts: false,
    hasCableTrays: false,
    hasPipes: true,
    hasCoherentTrim: true,
  },
  subterranean: {
    id: 'subterranean',
    label: 'Subterranean Utility',
    ceilingScale: 1.08,
    doorWidth: 2.4,
    doorHeight: 2.45,
    pilasterWidth: 0.52,
    weatheringIntensity: 0.95,
    lightTintHex: 0x8be0e8,
    signagePrefix: 'SUB',
    hasArches: true,
    hasExposedDucts: true,
    hasCableTrays: true,
    hasPipes: true,
    hasCoherentTrim: false,
  },
  surreal_impossible: {
    id: 'surreal_impossible',
    label: 'Impossible Non-Euclidean',
    ceilingScale: 1.32,
    doorWidth: 2.7,
    doorHeight: 2.9,
    pilasterWidth: 0.4,
    weatheringIntensity: 0.42,
    lightTintHex: 0xc991ff,
    signagePrefix: 'MNF',
    hasArches: true,
    hasExposedDucts: false,
    hasCableTrays: false,
    hasPipes: false,
    hasCoherentTrim: true,
  },
};

export interface SectorRoomSpec {
  dx: number;
  dz: number;
  key: string;
  role: SectorRoomRole;
  label: string;
  hasSecondFloor: boolean;
  hasStairs: boolean;
  hasElevator: boolean;
  hasBalcony: boolean;
  hasAtriumVoid: boolean;
  isFlooded: boolean;
  isMonitored: boolean;
  isHidden: boolean;
  hasHideSpot: boolean;
  hasSearchableCabinet: boolean;
  nonEuclideanTrait:
    | 'none'
    | 'internally_larger'
    | 'elongated_corridor'
    | 'recursive_loop'
    | 'gravity_anomaly'
    | 'mirrored_hall';
  ceilingHeightScale: number;
}

export interface SectorEdgeSpec {
  key: string;
  a: string;
  b: string;
  kind: DoorEdgeKind;
}

export interface SectorBlueprint {
  seed: number;
  biome: BiomeType;
  style: ArchitecturalStyleId;
  layoutArchetype:
    | 'hospital_wings'
    | 'metro_spine'
    | 'atrium_hub'
    | 'industrial_loop'
    | 'bunker_ring'
    | 'office_grid'
    | 'multi_deck_garage'
    | 'treatment_basins'
    | 'warehouse_bays'
    | 'midway_circuit'
    | 'research_radial'
    | 'fracture_manifold';
  rooms: Map<string, SectorRoomSpec>;
  edges: Map<string, SectorEdgeSpec>;
  entryKey: string;
  extractionKey: string;
  powerKey: string;
  pumpKey: string;
  ventKey: string;
  securityKey: string;
  hiddenKey: string;
  stairKey: string;
  elevatorKey: string;
  minDx: number;
  maxDx: number;
  minDz: number;
  maxDz: number;
  loopCount: number;
}

export function roomKey(dx: number, dz: number): string {
  return `${dx},${dz}`;
}

export function edgeKey(ax: number, az: number, bx: number, bz: number): string {
  if (ax < bx || (ax === bx && az < bz)) {
    return `${ax},${az}|${bx},${bz}`;
  }
  return `${bx},${bz}|${ax},${az}`;
}

export const BIOME_DEFAULT_STYLES: Record<BiomeType, ArchitecturalStyleId[]> = {
  backrooms: ['retro_commercial', 'institutional', 'brutalist'],
  poolrooms: ['subterranean', 'modernist', 'surreal_impossible'],
  school: ['institutional', 'soviet', 'retro_commercial'],
  arcade: ['retro_commercial', 'art_deco', 'surreal_impossible'],
  library: ['art_deco', 'institutional', 'subterranean'],
  playrooms: ['retro_commercial', 'surreal_impossible'],
  supermarket: ['retro_commercial', 'industrial'],
  mall: ['retro_commercial', 'modernist', 'art_deco'],
  emerald: ['subterranean', 'brutalist', 'soviet'],
  house: ['decaying_residential', 'art_deco'],
  neural: ['surreal_impossible', 'brutalist'],
  hospital: ['institutional', 'brutalist', 'soviet'],
  metro: ['subterranean', 'soviet', 'brutalist'],
  airport: ['modernist', 'retro_commercial', 'brutalist'],
  industrial: ['industrial', 'soviet', 'brutalist'],
  hotel: ['art_deco', 'decaying_residential', 'modernist'],
  bunker: ['soviet', 'brutalist', 'subterranean'],
  office: ['modernist', 'institutional', 'brutalist'],
  cavern: ['subterranean', 'industrial'],
  apartments: ['decaying_residential', 'soviet', 'brutalist'],
  fracture: ['surreal_impossible', 'brutalist'],
  research: ['modernist', 'institutional', 'brutalist'],
  parking: ['brutalist', 'industrial', 'subterranean'],
  water_treatment: ['industrial', 'subterranean', 'soviet'],
  warehouse: ['industrial', 'brutalist', 'retro_commercial'],
  theme_park: ['retro_commercial', 'art_deco', 'surreal_impossible'],
};

function pickArchetypeForBiome(biome: BiomeType): SectorBlueprint['layoutArchetype'] {
  switch (biome) {
    case 'hospital':
    case 'school':
      return 'hospital_wings';
    case 'metro':
    case 'cavern':
      return 'metro_spine';
    case 'mall':
    case 'hotel':
    case 'airport':
    case 'library':
      return 'atrium_hub';
    case 'industrial':
      return 'industrial_loop';
    case 'bunker':
    case 'emerald':
      return 'bunker_ring';
    case 'office':
    case 'backrooms':
    case 'apartments':
    case 'house':
      return 'office_grid';
    case 'parking':
      return 'multi_deck_garage';
    case 'water_treatment':
    case 'poolrooms':
      return 'treatment_basins';
    case 'warehouse':
    case 'supermarket':
      return 'warehouse_bays';
    case 'theme_park':
    case 'arcade':
    case 'playrooms':
      return 'midway_circuit';
    case 'research':
      return 'research_radial';
    case 'fracture':
    case 'neural':
      return 'fracture_manifold';
  }
}

const BIOME_ROOM_NAMES: Record<BiomeType, Record<SectorRoomRole, string[]>> = (() => {
  const base: Record<SectorRoomRole, string[]> = {
    vestibule: ['Entry Airlock', 'Main Vestibule', 'Arrival Lobby'],
    corridor: ['Connecting Corridor', 'Main Concourse', 'Service Passage'],
    atrium: ['Central Atrium', 'Two-Story Concourse', 'Grand Rotunda'],
    wing_chamber: ['East Sector Chamber', 'West Operations Room', 'Records Wing'],
    stairwell: ['Concrete Stairwell', 'Emergency Stair Tower', 'Mezzanine Stairs'],
    elevator_shaft: ['Freight Elevator Bay', 'Service Lift Lobby', 'Vertical Shaft'],
    maintenance_tunnel: ['Maintenance Tunnel', 'Utility Conduit', 'Sub-Floor Catwalk'],
    pump_room: ['Drainage Pump Station', 'Hydraulic Intake Room', 'Valve Gallery'],
    power_station: ['Auxiliary Generator Room', 'Substation Breaker Bay', 'Transformer Vault'],
    security_room: ['Security Monitoring Room', 'Access Control Booth', 'Surveillance Office'],
    observation_lab: ['Observation Gallery', 'Specimen Chamber', 'Diagnostic Bay'],
    hidden_room: ['Unlisted Maintenance Room', 'Sealed Archive Alcove', 'Undocumented Chamber'],
    extraction_hall: ['Evacuation Bulkhead', 'Emergency Extraction Gate', 'Exit Airlock'],
    flooded_passage: ['Flooded Sub-Passage', 'Submerged Service Way', 'Overflow Trench'],
    collapsed_wing: ['Collapsed Structural Wing', 'Damaged Passage', 'Rubble Annex'],
    mezzanine_balcony: ['Upper Mezzanine', 'Catwalk Overlook', 'Second-Floor Gallery'],
  };

  const map = {} as Record<BiomeType, Record<SectorRoomRole, string[]>>;
  const biomes = Object.keys(BIOME_DEFAULT_STYLES) as BiomeType[];
  for (const b of biomes) {
    map[b] = { ...base };
  }
  map.hospital = {
    ...base,
    vestibule: ['Emergency Triage Desk'],
    atrium: ['Central Nursing Station'],
    wing_chamber: ['ICU Ward 4', 'Operating Theatre B', 'Patient Recovery Wing'],
    observation_lab: ['Underground Morgue', 'Radiology Viewing Room'],
    hidden_room: ['Sealed Quarantine Isolation'],
    extraction_hall: ['Ambulance Bay Bulkhead'],
  };
  map.metro = {
    ...base,
    vestibule: ['Ticketing Hall'],
    corridor: ['Platform B Concourse', 'Track Transfer Tunnel'],
    atrium: ['Subway Platform C'],
    wing_chamber: ['Stalled Train Carriage', 'Signal Relay Room'],
    security_room: ['Transit Control Room'],
    extraction_hall: ['Emergency Surface Escalator'],
  };
  map.airport = {
    ...base,
    vestibule: ['Security Checkpoint'],
    atrium: ['Departure Terminal Concourse'],
    wing_chamber: ['Immigration Hall', 'Baggage Carousel Bay', 'Aircraft Hangar B'],
    security_room: ['Flight Control Monitoring'],
    extraction_hall: ['Tarmac Evacuation Gate'],
  };
  map.hotel = {
    ...base,
    vestibule: ['Grand Reception Desk'],
    atrium: ['Ballroom Mezzanine'],
    wing_chamber: ['Guest Suite 314', 'Service Kitchens', 'Undocumented Room 400'],
    elevator_shaft: ['Brass Service Elevator'],
    extraction_hall: ['Courtyard Fire Exit'],
  };
  map.research = {
    ...base,
    vestibule: ['Decontamination Airlock'],
    atrium: ['Central Specimen Atrium'],
    observation_lab: ['Two-Way Observation Chamber', 'Cleanroom Lab 04'],
    wing_chamber: ['Cryo Storage Wing', 'Data Core Vault'],
    hidden_room: ['Black-Site Prototype Cell'],
    extraction_hall: ['Surface Lift Bulkhead'],
  };
  map.parking = {
    ...base,
    vestibule: ['Ticket Barrier Booth'],
    atrium: ['Sublevel Ramp Deck'],
    wing_chamber: ['Deck B3 Pillar Bay', 'Abandoned Fleet Stall', 'Toll Collector Room'],
    stairwell: ['Spiral Concrete Ramp'],
    extraction_hall: ['Street-Level Exit Ramp'],
  };
  map.water_treatment = {
    ...base,
    vestibule: ['Intake Control Catwalk'],
    atrium: ['Primary Clarification Basin'],
    pump_room: ['Turbine Pump Gallery'],
    flooded_passage: ['Overflow Filtration Trench'],
    wing_chamber: ['Chlorine Dosing Room', 'Sediment Weir Deck'],
    extraction_hall: ['Outfall Maintenance Exit'],
  };
  map.warehouse = {
    ...base,
    vestibule: ['Loading Dock Office'],
    atrium: ['High-Bay Crane Hall'],
    wing_chamber: ['Pallet Aisle 4', 'Cold Freight Locker', 'Customs Bonded Cage'],
    mezzanine_balcony: ['Overhead Gantry Catwalk'],
    extraction_hall: ['Roll-Up Cargo Bay Exit'],
  };
  map.theme_park = {
    ...base,
    vestibule: ['Turnstile Ticket Plaza'],
    atrium: ['Abandoned Carousel Pavilion'],
    wing_chamber: ['Hall of Mirrors Annex', 'Dark-Ride Loading Bay', 'Prize Arcade Midway'],
    power_station: ['Ride Transformer Shack'],
    extraction_hall: ['Park Perimeter Service Gate'],
  };
  return map;
})();

/**
 * Architectural Pipeline:
 * 1. Site & Building Footprint Generator (archetype-specific shapes, NEVER plain boxes)
 * 2. Floor-Plan & Room Role Allocator
 * 3. Corridor Routing & Multi-Loop Connectivity Solver (guarantees stealth flanking loops)
 * 4. Multi-Floor Stairwell / Elevator / Mezzanine & Hidden Room Placement
 * 5. BFS Reachability Verification
 */
export function generateSectorBlueprint(
  biome: BiomeType,
  seed: number,
  forcedStyle?: ArchitecturalStyleId,
): SectorBlueprint {
  const rng = new SeededRandom(seed ^ 0x51f15e);
  const stylePool = BIOME_DEFAULT_STYLES[biome] ?? ['brutalist'];
  const style = forcedStyle ?? rng.pick(stylePool);
  const layoutArchetype = pickArchetypeForBiome(biome);

  // Define distinct building footprint coordinate templates per archetype (14–21 interconnected cells!)
  const footprintCoords: Array<[number, number]> = [];
  const addCoord = (dx: number, dz: number) => {
    if (!footprintCoords.some(([x, z]) => x === dx && z === dz)) {
      footprintCoords.push([dx, dz]);
    }
  };

  if (layoutArchetype === 'hospital_wings') {
    // Central medical spine (dx=0, dz=0..-5) with asymmetric clinical wings + rear morgue/stairwell loop
    for (let dz = 0; dz >= -5; dz--) addCoord(0, dz);
    for (const dx of [-2, -1, 1, 2]) {
      addCoord(dx, -1);
      addCoord(dx, -3);
    }
    addCoord(-2, -2);
    addCoord(2, -2);
    addCoord(-1, -4);
    addCoord(1, -4);
    addCoord(-2, -4);
    addCoord(2, -4);
  } else if (layoutArchetype === 'metro_spine') {
    // Long subterranean concourse + parallel flooded service tunnel + cross passages
    for (let dz = 0; dz >= -6; dz--) {
      addCoord(0, dz);
      addCoord(-1, dz);
    }
    for (let dz = -1; dz >= -5; dz--) addCoord(1, dz);
    addCoord(2, -2);
    addCoord(2, -3);
    addCoord(-2, -3);
    addCoord(-2, -4);
  } else if (layoutArchetype === 'atrium_hub') {
    // Large multi-story central atrium (dx=-1..1, dz=-2..-3) surrounded by balconies & wings
    addCoord(0, 0);
    addCoord(0, -1);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= -2; dz++) addCoord(dx, dz);
    }
    for (let dx = -2; dx <= 2; dx++) addCoord(dx, -3);
    for (let dx = -1; dx <= 1; dx++) {
      addCoord(dx, -1);
      addCoord(dx, -4);
    }
    addCoord(-2, -4);
    addCoord(2, -4);
    addCoord(0, -5);
  } else if (layoutArchetype === 'bunker_ring' || layoutArchetype === 'industrial_loop') {
    // Outer ring corridor + central restricted command/machinery core
    for (let dx = -2; dx <= 2; dx++) {
      addCoord(dx, -1);
      addCoord(dx, -5);
    }
    for (let dz = -1; dz >= -5; dz--) {
      addCoord(-2, dz);
      addCoord(2, dz);
    }
    addCoord(0, 0);
    addCoord(0, -2);
    addCoord(0, -3);
    addCoord(0, -4);
    addCoord(-1, -3);
    addCoord(1, -3);
  } else if (layoutArchetype === 'treatment_basins' || layoutArchetype === 'warehouse_bays') {
    // Twin parallel industrial/hydrology bays separated by catwalk spine + pump/loading annex
    addCoord(0, 0);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -1; dz >= -4; dz--) {
        if (Math.abs(dx) === 1 && (dz === -2 || dz === -3) && rng.next() < 0.25) continue;
        addCoord(dx, dz);
      }
    }
    addCoord(0, -5);
    addCoord(-1, -5);
    addCoord(1, -5);
  } else if (layoutArchetype === 'research_radial') {
    // Cleanroom central hub + 4 spoke laboratories + hidden containment vault
    addCoord(0, 0);
    for (let dz = -1; dz >= -5; dz--) addCoord(0, dz);
    for (let dx = -3; dx <= 3; dx++) addCoord(dx, -2);
    for (let dx = -2; dx <= 2; dx++) addCoord(dx, -4);
    addCoord(-2, -3);
    addCoord(2, -3);
    addCoord(-1, -1);
    addCoord(1, -1);
  } else if (layoutArchetype === 'multi_deck_garage') {
    // Wide concrete parking decks with perimeter ramp lanes
    addCoord(0, 0);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -1; dz >= -4; dz--) addCoord(dx, dz);
    }
    addCoord(0, -5);
  } else if (layoutArchetype === 'midway_circuit') {
    // Theme park midway loop with central carousel pavilion + side dark-ride halls
    addCoord(0, 0);
    addCoord(0, -1);
    for (let dx = -2; dx <= 2; dx++) {
      addCoord(dx, -2);
      addCoord(dx, -4);
    }
    addCoord(-2, -3);
    addCoord(0, -3);
    addCoord(2, -3);
    addCoord(-1, -1);
    addCoord(1, -1);
    addCoord(0, -5);
    addCoord(-1, -5);
  } else {
    // office_grid / fracture_manifold — asymmetrical multi-wing architectural plan
    addCoord(0, 0);
    for (let dz = -1; dz >= -5; dz--) addCoord(0, dz);
    for (let dx = -2; dx <= 2; dx++) {
      addCoord(dx, -1);
      addCoord(dx, -2);
      addCoord(dx, -4);
    }
    addCoord(-2, -3);
    addCoord(2, -3);
    addCoord(-1, -5);
    addCoord(1, -5);
  }

  // Ensure entry (0,0) and north exit anchor exist
  addCoord(0, 0);
  let minDx = 0;
  let maxDx = 0;
  let minDz = 0;
  let maxDz = 0;
  for (const [dx, dz] of footprintCoords) {
    if (dx < minDx) minDx = dx;
    if (dx > maxDx) maxDx = dx;
    if (dz < minDz) minDz = dz;
    if (dz > maxDz) maxDz = dz;
  }

  // Choose farthest north-ish room as extraction_hall
  let extractionCoord: [number, number] = [0, minDz];
  let bestExtDist = -1;
  for (const [dx, dz] of footprintCoords) {
    const dist = Math.abs(dx) * 0.4 + Math.abs(dz);
    if (dist > bestExtDist && !(dx === 0 && dz === 0)) {
      bestExtDist = dist;
      extractionCoord = [dx, dz];
    }
  }
  const entryKey = roomKey(0, 0);
  const extractionKey = roomKey(extractionCoord[0], extractionCoord[1]);

  // Build adjacency candidate list among footprint coordinates
  const coordSet = new Set(footprintCoords.map(([x, z]) => roomKey(x, z)));
  const neighborsOf = (dx: number, dz: number): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    for (const [ox, oz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      if (coordSet.has(roomKey(dx + ox, dz + oz))) {
        out.push([dx + ox, dz + oz]);
      }
    }
    return out;
  };

  // Spanning tree (Randomized Prim/DFS from 0,0) -> guarantees 100% connected rooms!
  const edges = new Map<string, SectorEdgeSpec>();
  const visited = new Set<string>([entryKey]);
  const frontier: Array<{ fx: number; fz: number; tx: number; tz: number }> = [];
  for (const [nx, nz] of neighborsOf(0, 0)) {
    frontier.push({ fx: 0, fz: 0, tx: nx, tz: nz });
  }

  while (frontier.length > 0) {
    const idx = Math.floor(rng.next() * frontier.length);
    const pick = frontier.splice(idx, 1)[0];
    const tk = roomKey(pick.tx, pick.tz);
    if (visited.has(tk)) continue;
    visited.add(tk);
    const ek = edgeKey(pick.fx, pick.fz, pick.tx, pick.tz);
    edges.set(ek, {
      key: ek,
      a: roomKey(pick.fx, pick.fz),
      b: tk,
      kind: 'doorway',
    });
    for (const [nx, nz] of neighborsOf(pick.tx, pick.tz)) {
      if (!visited.has(roomKey(nx, nz))) {
        frontier.push({ fx: pick.tx, fz: pick.tz, tx: nx, tz: nz });
      }
    }
  }

  // Add architectural circulation loops (35%–55% extra edges) so players can flank the Predator & use alternate routes!
  let loopCount = 0;
  for (const [dx, dz] of footprintCoords) {
    for (const [nx, nz] of neighborsOf(dx, dz)) {
      const ek = edgeKey(dx, dz, nx, nz);
      if (edges.has(ek)) continue;
      // Always connect central spine / atrium open arches for believable wide architecture
      const isCentralSpine = dx === 0 && nx === 0;
      const isAtriumPair =
        layoutArchetype === 'atrium_hub' &&
        Math.abs(dx) <= 1 &&
        Math.abs(nx) <= 1 &&
        dz <= -2 &&
        dz >= -3 &&
        nz <= -2 &&
        nz >= -3;
      if (isCentralSpine || isAtriumPair || rng.next() < 0.42) {
        edges.set(ek, {
          key: ek,
          a: roomKey(dx, dz),
          b: roomKey(nx, nz),
          kind: isAtriumPair ? 'open_arch' : 'doorway',
        });
        loopCount++;
      }
    }
  }

  // Assign distinct specialized architectural room roles (Power, Pump, Security, Stairwell, Elevator, Atrium, Hidden Room, etc.)
  const availableKeys = footprintCoords
    .map(([x, z]) => roomKey(x, z))
    .filter((k) => k !== entryKey && k !== extractionKey);

  // Sort deterministically with shuffle so every seed reshapes the building interior
  for (let i = availableKeys.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [availableKeys[i], availableKeys[j]] = [availableKeys[j], availableKeys[i]];
  }

  const takeSpecial = (fallback: string): string => availableKeys.shift() ?? fallback;

  const powerKey = takeSpecial(extractionKey);
  const pumpKey = takeSpecial(powerKey);
  const securityKey = takeSpecial(powerKey);
  const stairKey = takeSpecial(securityKey);
  const elevatorKey = takeSpecial(stairKey);
  const ventKey = takeSpecial(powerKey);
  const hiddenKey = takeSpecial(ventKey);
  const labKey = takeSpecial(securityKey);
  const atriumKey =
    coordSet.has(roomKey(0, -2)) && roomKey(0, -2) !== extractionKey
      ? roomKey(0, -2)
      : takeSpecial(entryKey);

  const rooms = new Map<string, SectorRoomSpec>();
  const nameTable = BIOME_ROOM_NAMES[biome] ?? BIOME_ROOM_NAMES.backrooms;

  for (const [dx, dz] of footprintCoords) {
    const key = roomKey(dx, dz);
    let role: SectorRoomRole = 'wing_chamber';
    if (key === entryKey) role = 'vestibule';
    else if (key === extractionKey) role = 'extraction_hall';
    else if (key === powerKey) role = 'power_station';
    else if (key === pumpKey) role = 'pump_room';
    else if (key === securityKey) role = 'security_room';
    else if (key === stairKey) role = 'stairwell';
    else if (key === elevatorKey) role = 'elevator_shaft';
    else if (key === hiddenKey) role = 'hidden_room';
    else if (key === labKey) role = 'observation_lab';
    else if (key === atriumKey) role = 'atrium';
    else if (dx === 0) role = 'corridor';
    else if (key === ventKey || (Math.abs(dx) === 2 && dz === -2)) role = 'maintenance_tunnel';
    else if (
      (biome === 'water_treatment' || biome === 'metro' || biome === 'poolrooms' || biome === 'cavern') &&
      dz === -3 &&
      dx < 0
    ) {
      role = 'flooded_passage';
    } else if (Math.abs(dx) === 2 && dz === -4 && rng.next() < 0.5) {
      role = 'mezzanine_balcony';
    } else if (rng.next() < 0.14) {
      role = 'collapsed_wing';
    }

    const labelList = nameTable[role] ?? ['Sector Chamber'];
    const baseLabel = labelList[Math.abs(dx * 7 + dz * 13 + seed) % labelList.length];
    const roomNum = `${ARCHITECTURAL_STYLES[style].signagePrefix}-${Math.abs(dz) + 1}${Math.abs(dx)}`;

    const hasAtriumVoid = role === 'atrium' || role === 'mezzanine_balcony';
    const hasStairs = role === 'stairwell';
    const hasElevator = role === 'elevator_shaft';
    const hasSecondFloor = hasStairs || role === 'mezzanine_balcony' || role === 'atrium';
    const isFlooded =
      role === 'flooded_passage' ||
      ((biome === 'water_treatment' || biome === 'poolrooms' || biome === 'metro') &&
        role === 'maintenance_tunnel');
    const isMonitored =
      role === 'corridor' || role === 'security_room' || (role === 'atrium' && rng.next() < 0.5);

    let nonEuclideanTrait: SectorRoomSpec['nonEuclideanTrait'] = 'none';
    if (biome === 'fracture' || biome === 'neural') {
      nonEuclideanTrait = rng.pick([
        'internally_larger',
        'gravity_anomaly',
        'mirrored_hall',
        'recursive_loop',
      ]);
    } else if (role === 'hidden_room') {
      nonEuclideanTrait = 'internally_larger';
    } else if (role === 'corridor' && dz === -3 && rng.next() < 0.55) {
      nonEuclideanTrait = 'elongated_corridor';
    } else if (role === 'stairwell' && rng.next() < 0.35) {
      nonEuclideanTrait = 'recursive_loop';
    }

    rooms.set(key, {
      dx,
      dz,
      key,
      role,
      label: role === 'vestibule' || role === 'extraction_hall' ? baseLabel : `${baseLabel} · ${roomNum}`,
      hasSecondFloor,
      hasStairs,
      hasElevator,
      hasBalcony: role === 'atrium' || role === 'mezzanine_balcony',
      hasAtriumVoid,
      isFlooded,
      isMonitored,
      isHidden: role === 'hidden_room',
      hasHideSpot:
        role === 'wing_chamber' ||
        role === 'security_room' ||
        role === 'observation_lab' ||
        role === 'corridor' ||
        role === 'maintenance_tunnel',
      hasSearchableCabinet:
        role === 'wing_chamber' ||
        role === 'security_room' ||
        role === 'observation_lab' ||
        role === 'hidden_room' ||
        role === 'power_station',
      nonEuclideanTrait,
      ceilingHeightScale:
        role === 'atrium' || role === 'stairwell'
          ? 1.65
          : role === 'maintenance_tunnel'
            ? 0.78
            : role === 'hidden_room'
              ? 1.38
              : 1.0,
    });
  }

  // Upgrade edge kinds based on connected rooms
  for (const edge of edges.values()) {
    const ra = rooms.get(edge.a);
    const rb = rooms.get(edge.b);
    if (!ra || !rb) continue;
    if (ra.role === 'hidden_room' || rb.role === 'hidden_room') {
      edge.kind = 'hidden_seam';
    } else if (ra.role === 'security_room' || rb.role === 'security_room') {
      edge.kind = 'security_door';
    } else if (ra.isFlooded || rb.isFlooded) {
      edge.kind = 'flooded_bulkhead';
    } else if (ra.role === 'maintenance_tunnel' || rb.role === 'maintenance_tunnel') {
      edge.kind = 'vent_crawl';
    } else if (ra.role === 'atrium' || rb.role === 'atrium') {
      edge.kind = 'open_arch';
    }
  }

  return {
    seed,
    biome,
    style,
    layoutArchetype,
    rooms,
    edges,
    entryKey,
    extractionKey,
    powerKey,
    pumpKey,
    ventKey,
    securityKey,
    hiddenKey,
    stairKey,
    elevatorKey,
    minDx,
    maxDx,
    minDz,
    maxDz,
    loopCount,
  };
}

/**
 * BFS Connectivity & Geometry Reachability Validator on a generated SectorBlueprint.
 */
export function computeReachableRooms(blueprint: SectorBlueprint): Set<string> {
  const adj = new Map<string, string[]>();
  for (const key of blueprint.rooms.keys()) adj.set(key, []);
  for (const edge of blueprint.edges.values()) {
    adj.get(edge.a)?.push(edge.b);
    adj.get(edge.b)?.push(edge.a);
  }

  const visited = new Set<string>();
  const queue: string[] = [blueprint.entryKey];
  visited.add(blueprint.entryKey);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return visited;
}
