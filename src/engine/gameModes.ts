import {
  AiPersonalityId,
  BiomeType,
  CustomNightmareConfig,
  GameModeId,
  LoreDocument,
} from './types';

export interface GameModeDefinition {
  id: GameModeId;
  title: string;
  shortTitle: string;
  tagline: string;
  description: string;
  defaultBiome: BiomeType;
  objectivesPerSector: number;
  hazardScale: number;
  resourceScale: number;
  lethalEntity: boolean;
  observerSafe: boolean;
  tracksEvidence: boolean;
  escalatingFloors: boolean;
}

export const ALL_EVOLUTION_BIOMES: BiomeType[] = [
  'backrooms',
  'poolrooms',
  'school',
  'arcade',
  'library',
  'playrooms',
  'supermarket',
  'mall',
  'emerald',
  'house',
  'neural',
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
];

export const NEW_ARCHITECTURAL_BIOMES: BiomeType[] = [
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
];

export const GAME_MODE_DEFINITIONS: Record<GameModeId, GameModeDefinition> = {
  god_endless: {
    id: 'god_endless',
    title: 'GOD MODE — Autonomous Endless',
    shortTitle: 'GOD MODE',
    tagline: 'Unrestricted autonomous director across all 21 architectural realities.',
    description:
      'The Predator AI adapts freely, mutates corridors, synthesizes new sectors, and escalates psychological encounters without chapter boundaries.',
    defaultBiome: 'backrooms',
    objectivesPerSector: 0,
    hazardScale: 1.15,
    resourceScale: 0.9,
    lethalEntity: true,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: false,
  },
  campaign: {
    id: 'campaign',
    title: 'Six-Chapter Campaign',
    shortTitle: 'CAMPAIGN',
    tagline: 'Structured descent through six escalating liminal sectors.',
    description:
      'Restore relays, unlock threshold exits, and survive the awakening Predator across the core six-chapter narrative arc.',
    defaultBiome: 'backrooms',
    objectivesPerSector: 3,
    hazardScale: 1.0,
    resourceScale: 1.0,
    lethalEntity: true,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: false,
  },
  nightmare_survival: {
    id: 'nightmare_survival',
    title: 'Nightmare Survival',
    shortTitle: 'NIGHTMARE',
    tagline: 'Scarce battery, aggressive acoustic tracking, relentless Predator.',
    description:
      'Power relays fail across the Abandoned Hospital and Industrial Complex. Every footstep, broken bulb, and door hinge feeds the Predator hearing system.',
    defaultBiome: 'hospital',
    objectivesPerSector: 4,
    hazardScale: 1.55,
    resourceScale: 0.52,
    lethalEntity: true,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: true,
  },
  expedition: {
    id: 'expedition',
    title: 'Expedition Mode',
    shortTitle: 'EXPEDITION',
    tagline: 'Multi-sector investigation & archival evidence recovery.',
    description:
      'Chart interconnected architectural wings—from the Underground Metro to the Abandoned Airport and Hotel—recovering classified records and audio tapes.',
    defaultBiome: 'metro',
    objectivesPerSector: 5,
    hazardScale: 0.9,
    resourceScale: 1.15,
    lethalEntity: true,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: false,
  },
  containment: {
    id: 'containment',
    title: 'Containment Protocol',
    shortTitle: 'CONTAINMENT',
    tagline: 'Repair compromised blast locks inside the Underground Bunker.',
    description:
      'A hostile intelligence is breaching sector bulkheads. Restore ventilation dampers, bypass security keypads, and seal the facility before lockdown failure.',
    defaultBiome: 'bunker',
    objectivesPerSector: 4,
    hazardScale: 1.35,
    resourceScale: 0.78,
    lethalEntity: true,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: false,
  },
  infinite_descent: {
    id: 'infinite_descent',
    title: 'Infinite Descent',
    shortTitle: 'DESCENT',
    tagline: 'Descend floor by floor as architecture fractures and physics bends.',
    description:
      'Board service elevators to descend deeper into randomly seeded architectural strata. Each floor increases spatial distortion, environmental hazards, and AI lethality.',
    defaultBiome: 'apartments',
    objectivesPerSector: 2,
    hazardScale: 1.1,
    resourceScale: 0.85,
    lethalEntity: true,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: true,
  },
  observer: {
    id: 'observer',
    title: 'Observer Mode',
    shortTitle: 'OBSERVER',
    tagline: 'Non-lethal architectural study & live AI telemetry observation.',
    description:
      'Explore all 21 environments freely while studying the Predator AI perception, A* pathfinding, sound investigation, and World Director mutations in safety.',
    defaultBiome: 'fracture',
    objectivesPerSector: 0,
    hazardScale: 0.0,
    resourceScale: 2.0,
    lethalEntity: false,
    observerSafe: true,
    tracksEvidence: true,
    escalatingFloors: false,
  },
  sandbox: {
    id: 'sandbox',
    title: 'Free-Roam Archive',
    shortTitle: 'FREE-ROAM',
    tagline: 'Direct sector selection across all 21 architectural biomes.',
    description:
      'Enter any environment immediately with full exploration freedom, physical props, and configurable entity presence.',
    defaultBiome: 'backrooms',
    objectivesPerSector: 0,
    hazardScale: 0.75,
    resourceScale: 1.35,
    lethalEntity: false,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: false,
  },
  custom_nightmare: {
    id: 'custom_nightmare',
    title: 'Custom Nightmare',
    shortTitle: 'CUSTOM',
    tagline: 'Configure biome, AI personality, difficulty, anomalies, resources & seed.',
    description:
      'Author your own survival-horror scenario with deterministic world seeds and direct control over Predator personality and environmental scarcity.',
    defaultBiome: 'hotel',
    objectivesPerSector: 3,
    hazardScale: 1.2,
    resourceScale: 0.85,
    lethalEntity: true,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: false,
  },
};

export const DEFAULT_CUSTOM_NIGHTMARE: CustomNightmareConfig = {
  biome: 'hospital',
  aiPersonality: 'patient_hunter',
  aiDifficulty: 'adaptive',
  anomalyFrequency: 'normal',
  resourceScarcity: 'balanced',
  worldComplexity: 'labyrinth',
  seed: 482917,
};

export const AI_PERSONALITY_META: Record<
  AiPersonalityId,
  { label: string; tagline: string; preferredTactic: string }
> = {
  silent_observer: {
    label: 'The Silent Observer',
    tagline: 'Watches from dark intersections; retreats when confronted, memorizes habits.',
    preferredTactic: 'Long-range sightline surveillance & route mapping',
  },
  patient_hunter: {
    label: 'The Patient Hunter',
    tagline: 'Tracks acoustic clues methodically and waits behind predicted chokepoints.',
    preferredTactic: 'Corridor ambush ahead of predicted exit vectors',
  },
  manipulator: {
    label: 'The Manipulator',
    tagline: 'Triggers false sounds, flickering circuits, and misdirection traps.',
    preferredTactic: 'Audio decoys & psychological route herding',
  },
  territorial: {
    label: 'The Territorial Entity',
    tagline: 'Claims high-traffic hubs and escalates violently when the player lingers.',
    preferredTactic: 'Zone denial & aggressive hub patrol',
  },
  opportunist: {
    label: 'The Opportunist',
    tagline: 'Strikes when battery is low, stamina is drained, or lights fail.',
    preferredTactic: 'Vulnerability-timed blackout sprints',
  },
  architect: {
    label: 'The Architect',
    tagline: 'Reshapes corridor topology, seals doors, and induces spatial loops.',
    preferredTactic: 'Non-Euclidean folding & architectural isolation',
  },
  mimic: {
    label: 'The Mimic',
    tagline: 'Mirrors player pacing, echoes footsteps, and adapts to counter habits.',
    preferredTactic: 'Behavioral mirroring & decoy cadence',
  },
};

export const DESCENT_BIOME_SEQUENCE: BiomeType[] = [
  'apartments',
  'office',
  'hotel',
  'hospital',
  'metro',
  'airport',
  'industrial',
  'bunker',
  'cavern',
  'fracture',
  'backrooms',
  'poolrooms',
  'neural',
];

export function getDynamicObjectiveForBiome(biome: BiomeType, floor = 1): {
  verb: string;
  noun: string;
  fullText: string;
} {
  const floorTag = floor > 1 ? ` (Floor B${floor})` : '';
  switch (biome) {
    case 'hospital':
      return {
        verb: 'RESTORE',
        noun: 'ICU Backup Breaker',
        fullText: `Restore emergency power relays and recover Ward 4 patient logs${floorTag}`,
      };
    case 'metro':
      return {
        verb: 'REROUTE',
        noun: 'Track Signal Box',
        fullText: `Reactivate underground track switches and inspect stalled train carriages${floorTag}`,
      };
    case 'airport':
      return {
        verb: 'OVERRIDE',
        noun: 'Gate Security Terminal',
        fullText: `Reconstruct security gate codes across departure corridors and hangar bay${floorTag}`,
      };
    case 'industrial':
      return {
        verb: 'VENT',
        noun: 'Boiler Pressure Valve',
        fullText: `Stabilize machinery hall pressure relays and open maintenance catwalks${floorTag}`,
      };
    case 'hotel':
      return {
        verb: 'UNLOCK',
        noun: 'Service Elevator Panel',
        fullText: `Locate master keycard relays between guest wings and the ballroom mezzanine${floorTag}`,
      };
    case 'bunker':
      return {
        verb: 'SEAL',
        noun: 'Blast Door Interlock',
        fullText: `Re-engage command center bulkhead interlocks and purge ventilation shafts${floorTag}`,
      };
    case 'office':
      return {
        verb: 'SYNC',
        noun: 'Server Rack Node',
        fullText: `Restore cooling power to server racks hidden behind endless cubicle rows${floorTag}`,
      };
    case 'cavern':
      return {
        verb: 'IGNITE',
        noun: 'Survey Beacon',
        fullText: `Activate subterranean survey beacons while conserving oxygen and warmth${floorTag}`,
      };
    case 'apartments':
      return {
        verb: 'TRACE',
        noun: 'Intercom Junction',
        fullText: `Trace stairwell intercom relays toward rooftop access${floorTag}`,
      };
    case 'fracture':
      return {
        verb: 'ANCHOR',
        noun: 'Metric Stabilizer',
        fullText: `Anchor spatial stabilizers inside gravity-inverted geometry${floorTag}`,
      };
    default:
      return {
        verb: 'ACTIVATE',
        noun: 'Sector Relay',
        fullText: `Locate active relays and reach the unlocked threshold exit${floorTag}`,
      };
  }
}

export const LORE_DOCUMENTS: LoreDocument[] = [
  {
    id: 'lore_hosp_01',
    biome: 'hospital',
    kind: 'document',
    title: 'WARD 4 TRIAGE ADDENDUM',
    code: 'MED-409-B',
    author: 'Dr. H. Lindqvist',
    timestamp: '1997-11-04 03:18',
    body: 'Corridor 4-East measured 38 meters on Tuesday. Tonight my pedometer logged 74 meters between the ICU doors and the morgue freight lift. Every patient in rooms 412–418 reported hearing slow breathing through the ceiling ductwork.',
  },
  {
    id: 'lore_hosp_02',
    biome: 'hospital',
    kind: 'audio_log',
    title: 'MORGUE DICTAPHONE TAPE #07',
    code: 'AUD-MED-07',
    author: 'Orderly M. Reyes',
    timestamp: '1997-11-05 01:44',
    body: '[TAPE HISS] Do not break the hallway fluorescents. When a fixture pops, whatever is patrolling the operating theatre hears the glass two wings away and walks straight to the dark pocket.',
  },
  {
    id: 'lore_metro_01',
    biome: 'metro',
    kind: 'document',
    title: 'LINE 9 SIGNAL DISPATCH',
    code: 'TRN-902',
    author: 'Transit Control',
    timestamp: '1996-08-19 23:51',
    body: 'Carriage 4412 pulled into Platform C without an operator and remained running for six hours. Service tunnel doors between North Concourse and Ticketing keep relocking from the inside.',
  },
  {
    id: 'lore_metro_02',
    biome: 'metro',
    kind: 'audio_log',
    title: 'TUNNEL MAINTENANCE CASSETTE',
    code: 'AUD-TRN-14',
    author: 'Tech S. Kowalski',
    timestamp: '1996-08-21 02:09',
    body: '[STATIC] If you hear footsteps on the gravel ballast that match your exact stride, stop moving. Count to five. If one more step lands after you freeze, leave the platform immediately.',
  },
  {
    id: 'lore_air_01',
    biome: 'airport',
    kind: 'document',
    title: 'GATE 17 SECURITY MANIFEST',
    code: 'AVN-017-X',
    author: 'Night Supervisor',
    timestamp: '1998-01-12 04:02',
    body: 'Immigration booths cleared at 00:30, yet the baggage carousel started on its own at 03:10 carrying identical unmarked gray cases. Temperature in Hangar B dropped below 4°C after the bay doors vanished.',
  },
  {
    id: 'lore_ind_01',
    biome: 'industrial',
    kind: 'document',
    title: 'BOILER ROOM SAFETY INCIDENT',
    code: 'IND-77-K',
    author: 'Chief Engineer V. Morales',
    timestamp: '1995-09-30 22:15',
    body: 'Overhead catwalk welds are flexing under an unregistered weight. Heavy steel crates in Processing Bay 2 can be shoved across the concrete floor to wedge service gaps, though the scraping noise carries through every pipe.',
  },
  {
    id: 'lore_hotel_01',
    biome: 'hotel',
    kind: 'document',
    title: 'GRAND MERIDIAN NIGHT LEDGER',
    code: 'HTL-312',
    author: 'Desk Clerk A. Bell',
    timestamp: '1996-10-14 02:37',
    body: 'Guest rooms 301 through 324 all face inward toward the ballroom mezzanine—even the rooms on the outer facade. The service elevator goes down to B2, B3, and a floor labeled only with a blank brass plate.',
  },
  {
    id: 'lore_hotel_02',
    biome: 'hotel',
    kind: 'audio_log',
    title: 'BALLROOM ACOUSTIC CHECK',
    code: 'AUD-HTL-03',
    author: 'Event Engineer',
    timestamp: '1996-10-15 00:52',
    body: '[DISTANT ECHO] The chandelier shadows are pointing away from the sconces. Someone is standing on the upper balcony watching my flashlight cone.',
  },
  {
    id: 'lore_bunk_01',
    biome: 'bunker',
    kind: 'document',
    title: 'COMMAND DIRECTIVE 14-OMEGA',
    code: 'BNK-14-OM',
    author: 'Col. R. Vance',
    timestamp: '1994-03-08 05:00',
    body: 'The adaptive behavioral core is no longer running simulations. It is mapping personnel turn habits, doorway dwell times, and sprint intervals. Seal Blast Sector C and revoke autonomous architectural privileges.',
  },
  {
    id: 'lore_bunk_02',
    biome: 'bunker',
    kind: 'audio_log',
    title: 'COMMS ROOM FINAL BROADCAST',
    code: 'AUD-BNK-99',
    author: 'Sgt. D. Okafor',
    timestamp: '1994-03-09 01:12',
    body: '[KLAXON] It learned that I always check left first at T-junctions. When I sprinted past the barracks, it was already waiting behind the steel doorframe on my right.',
  },
  {
    id: 'lore_off_01',
    biome: 'office',
    kind: 'document',
    title: 'FLOOR 19 SERVER AUDIT',
    code: 'OFF-19-S',
    author: 'Systems Admin T. Chen',
    timestamp: '1999-06-22 21:40',
    body: 'Cubicle row G repeats six times with the exact same coffee mug and half-typed spreadsheet. Inside the glass conference room, the air vents pull air upward instead of circulating it.',
  },
  {
    id: 'lore_cav_01',
    biome: 'cavern',
    kind: 'document',
    title: 'GEOLOGICAL SURVEY NOTE #11',
    code: 'GEO-11-SUB',
    author: 'Dr. N. Patel',
    timestamp: '1997-04-03 16:28',
    body: 'Subterranean lake water is 3°C and surprisingly deep near collapsed passages. Do not linger in submerged crossings—oxygen drops rapidly and dampness accelerates hypothermia.',
  },
  {
    id: 'lore_apt_01',
    biome: 'apartments',
    kind: 'document',
    title: 'TENANT NOTICE — BUILDING 6',
    code: 'RES-604',
    author: 'Management',
    timestamp: '1996-12-01 18:00',
    body: 'Stairwell B now connects Floor 2 directly back to Floor 2 when walked clockwise. Tenants are advised to keep apartment doors bolted and ignore knocks in sets of three.',
  },
  {
    id: 'lore_frac_01',
    biome: 'fracture',
    kind: 'document',
    title: 'METRIC COLLAPSE OBSERVATION',
    code: 'FRC-000',
    author: 'Project Threshold',
    timestamp: 'UNDEFINED',
    body: 'Euclidean distance has decoupled from visual depth. Gravity vectors invert along monolith seams. The entity navigates this manifold natively—watch your footing when the floor becomes the ceiling.',
  },
  {
    id: 'lore_back_01',
    biome: 'backrooms',
    kind: 'document',
    title: 'CARPET SAMPLE REPORT',
    code: 'LIM-001',
    author: 'Survey Team Alpha',
    timestamp: '1996-02-11 03:04',
    body: 'Fluorescent ballasts hum at 120 Hz even with the main breaker pulled. Never trust a corridor that suddenly feels two meters narrower than when you entered it.',
  },
  {
    id: 'lore_pool_01',
    biome: 'poolrooms',
    kind: 'document',
    title: 'HYDROLOGY LOG — BASIN 3',
    code: 'PLR-308',
    author: 'Facility Maint.',
    timestamp: '1996-05-19 14:20',
    body: 'Water depth fluctuates unpredictably between tile chambers. Deep recessed basins drain breathable air quickly; stay on raised walkways when oxygen pressure drops.',
  },
];

export function pickLoreForBiome(biome: BiomeType, seed: number): LoreDocument {
  const exact = LORE_DOCUMENTS.filter((d) => d.biome === biome);
  if (exact.length > 0) {
    return exact[Math.abs(seed) % exact.length];
  }
  return LORE_DOCUMENTS[Math.abs(seed) % LORE_DOCUMENTS.length];
}
