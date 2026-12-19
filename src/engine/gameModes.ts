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
  'research',
  'parking',
  'water_treatment',
  'warehouse',
  'theme_park',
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
  'research',
  'parking',
  'water_treatment',
  'warehouse',
  'theme_park',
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
    title: 'The Hunt — Nightmare Survival',
    shortTitle: 'THE HUNT',
    tagline: 'Scarce battery, aggressive acoustic tracking, and an evolving apex Predator.',
    description:
      'Power relays fail across the Abandoned Hospital and Industrial Complex. Every footstep, shattered fixture, and door latch feeds the Predator hunting model.',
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
    title: 'Endless Expedition',
    shortTitle: 'EXPEDITION',
    tagline: 'Long-form procedural exploration across 26 architectural worlds & 20 objective families.',
    description:
      'Enter procedurally generated architectural complexes with validated multi-stage missions, interconnected power/water/ventilation/security systems, stealth hiding, puzzles, and branching sector extraction.',
    defaultBiome: 'research',
    objectivesPerSector: 5,
    hazardScale: 1.0,
    resourceScale: 1.0,
    lethalEntity: true,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: false,
  },
  investigation: {
    id: 'investigation',
    title: 'Investigation',
    shortTitle: 'INVESTIGATION',
    tagline: 'Mystery-driven forensic exploration, archival recovery, and clue deduction.',
    description:
      'Trace anomalous sector incidents across abandoned offices, hospitals, and hotels. Recover microcassettes, decode security terminals, and piece together facility logs under quiet surveillance.',
    defaultBiome: 'office',
    objectivesPerSector: 5,
    hazardScale: 0.85,
    resourceScale: 1.15,
    lethalEntity: true,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: false,
  },
  containment: {
    id: 'containment',
    title: 'The Facility — Containment',
    shortTitle: 'THE FACILITY',
    tagline: 'Manage and survive an interconnected underground bunker complex.',
    description:
      'A hostile intelligence is breaching sector bulkheads. Balance power routing, drainage turbines, ventilation air quality, and blast interlocks before containment fails.',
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
  nightmare_contracts: {
    id: 'nightmare_contracts',
    title: 'Nightmare Contracts',
    shortTitle: 'CONTRACTS',
    tagline: 'Short, high-risk procedural extraction contracts with severe modifiers.',
    description:
      'Tight, unforgiving runs featuring stacked environmental modifiers, scarce supplies, and immediate Predator pressure. Complete the contract objective and reach extraction alive.',
    defaultBiome: 'industrial',
    objectivesPerSector: 3,
    hazardScale: 1.65,
    resourceScale: 0.62,
    lethalEntity: true,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: false,
  },
  observer: {
    id: 'observer',
    title: 'Predator Observation',
    shortTitle: 'OBSERVATION',
    tagline: 'Non-lethal architectural study & live AI telemetry observation.',
    description:
      'Explore all 26 environments freely while studying Predator perception, NavMesh flanking, GOAP planning, and World Director mutations in complete safety.',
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
    title: 'Architect Sandbox',
    shortTitle: 'SANDBOX',
    tagline: 'Explore and manipulate all 26 procedural architectural environments.',
    description:
      'Enter any environment immediately with full exploration freedom, 60 Hz physics props, articulated shopping carts, and live layout controls.',
    defaultBiome: 'backrooms',
    objectivesPerSector: 0,
    hazardScale: 0.75,
    resourceScale: 1.35,
    lethalEntity: false,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: false,
  },
  daily_nightmare: {
    id: 'daily_nightmare',
    title: 'Daily Nightmare',
    shortTitle: 'DAILY SEED',
    tagline: 'A deterministic global daily challenge seed rotated every UTC midnight.',
    description:
      'Every player faces the exact same procedural complex, mission graph, modifiers, and Predator personality for 24 hours. Complete extraction to log today’s run.',
    defaultBiome: 'hospital',
    objectivesPerSector: 4,
    hazardScale: 1.4,
    resourceScale: 0.72,
    lethalEntity: true,
    observerSafe: false,
    tracksEvidence: true,
    escalatingFloors: false,
  },
  custom_nightmare: {
    id: 'custom_nightmare',
    title: 'Custom Expedition',
    shortTitle: 'CUSTOM',
    tagline: 'Configure world, mission, Predator personality, difficulty & deterministic seed.',
    description:
      'Author your own survival-horror scenario with deterministic world seeds and direct control over Predator personality, anomaly cadence, and scarcity.',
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
  aiPersonality: 'hunter',
  aiDifficulty: 'adaptive',
  anomalyFrequency: 'normal',
  resourceScarcity: 'balanced',
  worldComplexity: 'labyrinth',
  seed: 482917,
};

export interface PersonalityBehaviorWeights {
  observeBias: number; // preference for distant observation
  pursuitBias: number; // preference for active hunting on confirmed LOS
  ambushBias: number; // preference for intercepting predicted corridors
  guardBias: number; // preference for holding chokepoints / mission hubs
  manipulateBias: number; // preference for lights/doors/machinery sabotage
  mimicBias: number; // preference for acoustic deception / echoes
  topologyBias: number; // preference for architectural folding / route shifts
  opportunismBias: number; // bonus when player is low battery/stamina/flooded
  retreatCaution: number; // willingness to disengage when stared down
  revealThreshold: number; // 0..1 how reluctant the entity is to show itself openly
  baseSpeedMul: number; // movement speed multiplier
  // Part 2 of 3: Perception, Investigation, Memory & Risk Tolerance differentiation
  visionPriority: number; // 0.5..1.6 weight on visual vs acoustic clues
  hearingPriority: number; // 0.5..1.6 weight on sound investigation
  investigationPreference: number; // 0.5..1.6 thoroughness & persistence when inspecting clues
  memoryPriority: number; // 0.5..1.6 reliance on persistent memory / learned habits
  riskTolerance: number; // 0.2..1.5 willingness to press through bright lights / hazards
}

export const AI_PERSONALITY_META: Record<
  AiPersonalityId,
  {
    label: string;
    tagline: string;
    preferredTactic: string;
    weights: PersonalityBehaviorWeights;
  }
> = {
  watcher: {
    label: 'The Watcher',
    tagline: 'Observes silently from distant sightlines, avoids direct confrontation, and memorizes habits.',
    preferredTactic: 'Long-range visual observation, pattern logging & sudden vanishing',
    weights: {
      observeBias: 1.65,
      pursuitBias: 0.38,
      ambushBias: 0.68,
      guardBias: 0.62,
      manipulateBias: 0.72,
      mimicBias: 0.5,
      topologyBias: 0.58,
      opportunismBias: 0.66,
      retreatCaution: 1.6,
      revealThreshold: 0.86,
      baseSpeedMul: 0.9,
      visionPriority: 1.55,
      hearingPriority: 0.78,
      investigationPreference: 0.85,
      memoryPriority: 1.45,
      riskTolerance: 0.32,
    },
  },
  hunter: {
    label: 'The Hunter',
    tagline: 'Pursues aggressively upon confirmed visual contact with relentless multi-floor interception.',
    preferredTactic: 'High-speed direct pursuit, sprint interception & aggressive flanking',
    weights: {
      observeBias: 0.44,
      pursuitBias: 1.78,
      ambushBias: 1.12,
      guardBias: 0.62,
      manipulateBias: 0.48,
      mimicBias: 0.35,
      topologyBias: 0.45,
      opportunismBias: 1.18,
      retreatCaution: 0.35,
      revealThreshold: 0.24,
      baseSpeedMul: 1.26,
      visionPriority: 1.42,
      hearingPriority: 1.25,
      investigationPreference: 1.2,
      memoryPriority: 0.92,
      riskTolerance: 1.48,
    },
  },
  manipulator: {
    label: 'The Manipulator',
    tagline: 'Triggers localized blackouts, cycles machinery, shuts doors, and herds subject movement.',
    preferredTactic: 'Electrical sabotage, door control & environmental herding',
    weights: {
      observeBias: 0.82,
      pursuitBias: 0.72,
      ambushBias: 1.04,
      guardBias: 0.8,
      manipulateBias: 1.82,
      mimicBias: 1.08,
      topologyBias: 1.18,
      opportunismBias: 1.15,
      retreatCaution: 1.08,
      revealThreshold: 0.66,
      baseSpeedMul: 1.0,
      visionPriority: 0.95,
      hearingPriority: 1.22,
      investigationPreference: 1.05,
      memoryPriority: 1.25,
      riskTolerance: 0.74,
    },
  },
  trapper: {
    label: 'The Trapper',
    tagline: 'Controls strategic intersections, remembers escape routes, and stages chokepoint ambushes.',
    preferredTactic: 'Strategic chokepoint denial, route interception & locker sweeps',
    weights: {
      observeBias: 0.72,
      pursuitBias: 0.9,
      ambushBias: 1.68,
      guardBias: 1.62,
      manipulateBias: 1.14,
      mimicBias: 0.58,
      topologyBias: 1.12,
      opportunismBias: 1.06,
      retreatCaution: 0.78,
      revealThreshold: 0.52,
      baseSpeedMul: 1.04,
      visionPriority: 1.02,
      hearingPriority: 1.18,
      investigationPreference: 1.18,
      memoryPriority: 1.52,
      riskTolerance: 0.88,
    },
  },
  mimic: {
    label: 'The Mimic',
    tagline: 'Manipulates environmental audio, mirrors footstep cadence, and stages false lures.',
    preferredTactic: 'Acoustic mimicry, phantom knocks & directional misdirection',
    weights: {
      observeBias: 0.92,
      pursuitBias: 0.8,
      ambushBias: 1.24,
      guardBias: 0.7,
      manipulateBias: 1.15,
      mimicBias: 1.88,
      topologyBias: 0.74,
      opportunismBias: 0.95,
      retreatCaution: 1.16,
      revealThreshold: 0.7,
      baseSpeedMul: 1.06,
      visionPriority: 0.82,
      hearingPriority: 1.58,
      investigationPreference: 1.32,
      memoryPriority: 1.12,
      riskTolerance: 0.68,
    },
  },
  architect: {
    label: 'The Architect',
    tagline: 'Modifies selected corridor connections, closes access doors, and constructs spatial loops.',
    preferredTactic: 'Mission-safe topology shifts, corridor folding & route isolation',
    weights: {
      observeBias: 0.94,
      pursuitBias: 0.74,
      ambushBias: 1.18,
      guardBias: 1.05,
      manipulateBias: 1.42,
      mimicBias: 0.68,
      topologyBias: 1.9,
      opportunismBias: 0.9,
      retreatCaution: 1.02,
      revealThreshold: 0.64,
      baseSpeedMul: 0.98,
      visionPriority: 1.05,
      hearingPriority: 1.0,
      investigationPreference: 0.98,
      memoryPriority: 1.38,
      riskTolerance: 0.76,
    },
  },
  opportunist: {
    label: 'The Opportunist',
    tagline: 'Exploits mistakes, low battery, stamina exhaustion, flooded slowdowns, and dark corridors.',
    preferredTactic: 'Vulnerability-timed ambushes & mistake exploitation',
    weights: {
      observeBias: 1.08,
      pursuitBias: 1.16,
      ambushBias: 1.3,
      guardBias: 0.84,
      manipulateBias: 1.28,
      mimicBias: 0.82,
      topologyBias: 0.86,
      opportunismBias: 1.92,
      retreatCaution: 0.94,
      revealThreshold: 0.56,
      baseSpeedMul: 1.14,
      visionPriority: 1.18,
      hearingPriority: 1.28,
      investigationPreference: 1.15,
      memoryPriority: 1.2,
      riskTolerance: 1.08,
    },
  },
  patient: {
    label: 'The Patient',
    tagline: 'Embraces extended silence, avoids hasty chases, and waits for high-confidence ambushes.',
    preferredTactic: 'Prolonged quiet windows, deliberate stalking & decisive strikes',
    weights: {
      observeBias: 1.52,
      pursuitBias: 0.58,
      ambushBias: 1.58,
      guardBias: 1.28,
      manipulateBias: 0.84,
      mimicBias: 0.9,
      topologyBias: 0.82,
      opportunismBias: 1.26,
      retreatCaution: 1.44,
      revealThreshold: 0.9,
      baseSpeedMul: 0.93,
      visionPriority: 1.22,
      hearingPriority: 1.35,
      investigationPreference: 1.42,
      memoryPriority: 1.48,
      riskTolerance: 0.42,
    },
  },
  territorial: {
    label: 'The Territorial',
    tagline: 'Claims and defends critical facility wings, patrolling boundaries and driving intruders out.',
    preferredTactic: 'Core-sector defense, aggressive boundary sweeps & power-room denial',
    weights: {
      observeBias: 0.78,
      pursuitBias: 1.24,
      ambushBias: 1.1,
      guardBias: 1.88,
      manipulateBias: 0.92,
      mimicBias: 0.46,
      topologyBias: 0.88,
      opportunismBias: 0.95,
      retreatCaution: 0.54,
      revealThreshold: 0.4,
      baseSpeedMul: 1.1,
      visionPriority: 1.28,
      hearingPriority: 1.32,
      investigationPreference: 1.48,
      memoryPriority: 1.15,
      riskTolerance: 1.22,
    },
  },
  stalker: {
    label: 'The Stalker',
    tagline: 'Maintains persistent distant pursuit from flanking lanes, shadowing every turn silently.',
    preferredTactic: 'Relentless distant shadowing, silent trail tracking & rear-flank pressure',
    weights: {
      observeBias: 1.34,
      pursuitBias: 0.88,
      ambushBias: 1.44,
      guardBias: 0.64,
      manipulateBias: 0.76,
      mimicBias: 0.96,
      topologyBias: 0.72,
      opportunismBias: 1.12,
      retreatCaution: 1.28,
      revealThreshold: 0.76,
      baseSpeedMul: 1.08,
      visionPriority: 1.4,
      hearingPriority: 1.45,
      investigationPreference: 1.5,
      memoryPriority: 1.34,
      riskTolerance: 0.62,
    },
  },
  adaptive: {
    label: 'The Adaptive',
    tagline: 'Continuously shifts tactical priorities via online Q-learning as the subject changes tactics.',
    preferredTactic: 'Dynamic reinforcement shifting, counter-habit rotation & rapid recalibration',
    weights: {
      observeBias: 1.12,
      pursuitBias: 1.14,
      ambushBias: 1.26,
      guardBias: 1.12,
      manipulateBias: 1.22,
      mimicBias: 1.14,
      topologyBias: 1.16,
      opportunismBias: 1.28,
      retreatCaution: 0.86,
      revealThreshold: 0.58,
      baseSpeedMul: 1.08,
      visionPriority: 1.24,
      hearingPriority: 1.28,
      investigationPreference: 1.3,
      memoryPriority: 1.6,
      riskTolerance: 0.96,
    },
  },
  predator_prime: {
    label: 'Predator Prime',
    tagline: 'Apex autonomous intelligence combining multi-step GOAP planning, deception, and surgical pursuit.',
    preferredTactic: 'Coordinated GOAP sabotage + Bayesian flank intercept + calculated pressure',
    weights: {
      observeBias: 1.22,
      pursuitBias: 1.48,
      ambushBias: 1.56,
      guardBias: 1.34,
      manipulateBias: 1.48,
      mimicBias: 1.32,
      topologyBias: 1.42,
      opportunismBias: 1.58,
      retreatCaution: 0.72,
      revealThreshold: 0.48,
      baseSpeedMul: 1.18,
      visionPriority: 1.48,
      hearingPriority: 1.5,
      investigationPreference: 1.55,
      memoryPriority: 1.6,
      riskTolerance: 1.26,
    },
  },
};

export function normalizePersonalityId(raw: string | undefined): AiPersonalityId {
  switch (raw) {
    case 'silent_observer':
    case 'watcher':
      return 'watcher';
    case 'hunter':
      return 'hunter';
    case 'manipulator':
      return 'manipulator';
    case 'trapper':
      return 'trapper';
    case 'territorial':
      return 'territorial';
    case 'mimic':
      return 'mimic';
    case 'architect':
      return 'architect';
    case 'opportunist':
      return 'opportunist';
    case 'patient_hunter':
    case 'patient':
      return 'patient';
    case 'stalker':
      return 'stalker';
    case 'adaptive':
      return 'adaptive';
    case 'predator_prime':
    case 'prime':
      return 'predator_prime';
    default:
      return 'watcher';
  }
}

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
  'research',
  'parking',
  'water_treatment',
  'warehouse',
  'theme_park',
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
    case 'research':
      return {
        verb: 'DECRYPT',
        noun: 'Cleanroom Containment Core',
        fullText: `Decode laboratory access logs and stabilize observation containment${floorTag}`,
      };
    case 'parking':
      return {
        verb: 'OVERRIDE',
        noun: 'Sublevel Barrier Gate',
        fullText: `Navigate shadowed concrete pillar decks and override exit ramp barriers${floorTag}`,
      };
    case 'water_treatment':
      return {
        verb: 'DRAIN',
        noun: 'Hydrology Pump Manifold',
        fullText: `Operate drainage turbines to clear flooded passages without alerting the Predator${floorTag}`,
      };
    case 'warehouse':
      return {
        verb: 'RECOVER',
        noun: 'Manifest Blackbox',
        fullText: `Search high-bay cargo aisles and overhead gantries for classified freight logs${floorTag}`,
      };
    case 'theme_park':
      return {
        verb: 'TRACE',
        noun: 'Midway Transformer Box',
        fullText: `Investigate the abandoned carousel pavilion and unlock the perimeter service gate${floorTag}`,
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
  {
    id: 'lore_res_01',
    biome: 'research',
    kind: 'document',
    title: 'CLEANROOM OBSERVATION PROTOCOL',
    code: 'RES-12-A',
    author: 'Dr. E. Lindholm',
    timestamp: '1998-04-14 02:11',
    body: 'Never restore main lab power before checking the observation gallery sightlines. Bright cleanroom tubes reveal every silhouette across two-way glass.',
  },
  {
    id: 'lore_park_01',
    biome: 'parking',
    kind: 'audio_log',
    title: 'DECK B3 SECURITY CASSETTE',
    code: 'AUD-PRK-03',
    author: 'Guard L. Mercer',
    timestamp: '1997-09-02 23:44',
    body: '[ECHOING CONCRETE] Crouch behind the concrete pillars when the patrol passes. Running on bare concrete carries forty meters across the ramp decks.',
  },
  {
    id: 'lore_wtp_01',
    biome: 'water_treatment',
    kind: 'document',
    title: 'TURBINE PUMP NOISE WARNING',
    code: 'WTP-08-D',
    author: 'Hydraulics Lead',
    timestamp: '1995-11-28 04:30',
    body: 'Engaging drainage pumps clears the flooded north tunnel in seconds, but the cavitation rumble draws every threat in the plant. Have a hiding locker picked out first.',
  },
  {
    id: 'lore_wh_01',
    biome: 'warehouse',
    kind: 'document',
    title: 'CARGO BAY 19 MANIFEST',
    code: 'CRG-19-X',
    author: 'Night Foreman',
    timestamp: '1997-07-19 01:55',
    body: 'Steel supply cabinets along Aisles 2 and 4 are tall enough to climb inside if the gantry alarm trips. Drop a chemical flare only when you need hands-free light.',
  },
  {
    id: 'lore_tp_01',
    biome: 'theme_park',
    kind: 'audio_log',
    title: 'STARLIGHT PAVILION CLOSING TAPE',
    code: 'AUD-TP-05',
    author: 'Ride Operator',
    timestamp: '1994-10-31 22:02',
    body: '[DISTORTED CALLIOPE] The carousel motor was disconnected in October. Nobody has keys to the transformer shack, yet the canopy turns every time someone enters the midway.',
  },
];

export function pickLoreForBiome(biome: BiomeType, seed: number): LoreDocument {
  const exact = LORE_DOCUMENTS.filter((d) => d.biome === biome);
  if (exact.length > 0) {
    return exact[Math.abs(seed) % exact.length];
  }
  return LORE_DOCUMENTS[Math.abs(seed) % LORE_DOCUMENTS.length];
}
