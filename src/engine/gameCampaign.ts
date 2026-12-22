import { BiomeType } from './types';

export type ChapterObjectiveMechanic =
  | 'circuit_breaker'
  | 'pressure_valve'
  | 'pa_override'
  | 'memory_tape'
  | 'shutter_panel'
  | 'neural_anchor';

export interface ChapterObjectiveSlot {
  id: string;
  dx: number;
  dz: number;
  wingLabel: string;
  mechanic: ChapterObjectiveMechanic;
}

export interface ChapterSupplySlot {
  id: string;
  dx: number;
  dz: number;
  kind: 'battery' | 'calm';
}

export interface ChapterDefinition {
  index: number;
  numberLabel: string;
  title: string;
  subtitle: string;
  biome: BiomeType;
  briefing: string;
  objectiveNoun: string;
  objectivePlural: string;
  actionVerb: string;
  exitDoorName: string;
  /** Organized architectural bounds relative to (originCellX, originCellZ) */
  minDx: number;
  maxDx: number;
  minDz: number;
  maxDz: number;
  exitDx: number;
  exitDz: number;
  objectives: ChapterObjectiveSlot[];
  supplies: ChapterSupplySlot[];
}

export const CAMPAIGN_CHAPTERS: ChapterDefinition[] = [
  {
    index: 0,
    numberLabel: 'Chapter 1',
    title: 'Level 0 · The Backrooms',
    subtitle: 'Fluorescent Maintenance Labyrinth',
    biome: 'backrooms',
    briefing:
      'Restore 3 emergency circuit breakers across the west, east, and north maintenance wings to unseal the Fire Exit.',
    objectiveNoun: 'Circuit Breaker',
    objectivePlural: 'Circuit Breakers',
    actionVerb: 'Restore',
    exitDoorName: 'Sector 0 Fire Exit',
    minDx: -2,
    maxDx: 2,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch0_obj0', dx: -2, dz: -1, wingLabel: 'West Maintenance Wing', mechanic: 'circuit_breaker' },
      { id: 'ch0_obj1', dx: 2, dz: -2, wingLabel: 'East Partition Wing', mechanic: 'circuit_breaker' },
      { id: 'ch0_obj2', dx: -1, dz: -3, wingLabel: 'North Utility Alcove', mechanic: 'circuit_breaker' },
    ],
    supplies: [
      { id: 'ch0_sup0', dx: 1, dz: -1, kind: 'battery' },
      { id: 'ch0_sup1', dx: 1, dz: -3, kind: 'calm' },
    ],
  },
  {
    index: 1,
    numberLabel: 'Chapter 2',
    title: 'Level 37 · The Poolrooms',
    subtitle: 'Submerged Cathedral Aqueducts',
    biome: 'poolrooms',
    briefing:
      'Open 3 pressure valves stationed in the flooded east and west basins to unlock the Aqueduct Bulkhead.',
    objectiveNoun: 'Pressure Valve',
    objectivePlural: 'Pressure Valves',
    actionVerb: 'Turn',
    exitDoorName: 'Aqueduct Bulkhead Gate',
    minDx: -2,
    maxDx: 2,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch1_obj0', dx: -2, dz: -1, wingLabel: 'West Basin Pier', mechanic: 'pressure_valve' },
      { id: 'ch1_obj1', dx: 2, dz: -2, wingLabel: 'East Cathedral Pool', mechanic: 'pressure_valve' },
      { id: 'ch1_obj2', dx: 1, dz: -3, wingLabel: 'North Overflow Gallery', mechanic: 'pressure_valve' },
    ],
    supplies: [
      { id: 'ch1_sup0', dx: -1, dz: -2, kind: 'battery' },
      { id: 'ch1_sup1', dx: 2, dz: -1, kind: 'calm' },
    ],
  },
  {
    index: 2,
    numberLabel: 'Chapter 3',
    title: 'Level 52 · Night School',
    subtitle: 'Abandoned Institutional Wing',
    biome: 'school',
    briefing:
      'Trigger 3 PA override switches inside the classrooms flanking the main locker hall to unlock the North Exit.',
    objectiveNoun: 'PA Override Switch',
    objectivePlural: 'PA Override Switches',
    actionVerb: 'Activate',
    exitDoorName: 'North Corridor Fire Door',
    minDx: -1,
    maxDx: 1,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch2_obj0', dx: -1, dz: -1, wingLabel: 'Classroom 101 (West)', mechanic: 'pa_override' },
      { id: 'ch2_obj1', dx: 1, dz: -2, wingLabel: 'Classroom 104 (East)', mechanic: 'pa_override' },
      { id: 'ch2_obj2', dx: -1, dz: -3, wingLabel: 'Science Room 105 (West)', mechanic: 'pa_override' },
    ],
    supplies: [
      { id: 'ch2_sup0', dx: 1, dz: -1, kind: 'battery' },
      { id: 'ch2_sup1', dx: 1, dz: -3, kind: 'calm' },
    ],
  },
  {
    index: 3,
    numberLabel: 'Chapter 4',
    title: 'Level 974 · The Endless House',
    subtitle: 'Recurring Domestic Floorplan',
    biome: 'house',
    briefing:
      'Recover 3 memory tapes from the living room, kitchen, and upstairs bedroom wings to unseal the Front Threshold.',
    objectiveNoun: 'Memory Tape',
    objectivePlural: 'Memory Tapes',
    actionVerb: 'Collect',
    exitDoorName: 'Front Threshold Door',
    minDx: -1,
    maxDx: 1,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch3_obj0', dx: -1, dz: -1, wingLabel: 'Living Room', mechanic: 'memory_tape' },
      { id: 'ch3_obj1', dx: 1, dz: -2, wingLabel: 'Kitchen', mechanic: 'memory_tape' },
      { id: 'ch3_obj2', dx: -1, dz: -3, wingLabel: 'Master Bedroom', mechanic: 'memory_tape' },
    ],
    supplies: [
      { id: 'ch3_sup0', dx: 1, dz: -1, kind: 'battery' },
      { id: 'ch3_sup1', dx: 1, dz: -3, kind: 'calm' },
    ],
  },
  {
    index: 4,
    numberLabel: 'Chapter 5',
    title: 'Level 33 · The Ruined Mall',
    subtitle: 'Two-Story Abandoned Concourse',
    biome: 'mall',
    briefing:
      'Reset 3 shutter override panels across the east and west retail concourses to power the Service Exit.',
    objectiveNoun: 'Shutter Override',
    objectivePlural: 'Shutter Overrides',
    actionVerb: 'Reset',
    exitDoorName: 'Concourse Service Exit',
    minDx: -2,
    maxDx: 2,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch4_obj0', dx: -2, dz: -1, wingLabel: 'West Retail Concourse', mechanic: 'shutter_panel' },
      { id: 'ch4_obj1', dx: 2, dz: -2, wingLabel: 'East Fountain Atrium', mechanic: 'shutter_panel' },
      { id: 'ch4_obj2', dx: -1, dz: -3, wingLabel: 'North Anchor Hall', mechanic: 'shutter_panel' },
    ],
    supplies: [
      { id: 'ch4_sup0', dx: 1, dz: -1, kind: 'battery' },
      { id: 'ch4_sup1', dx: 2, dz: -3, kind: 'calm' },
    ],
  },
  {
    index: 5,
    numberLabel: 'Chapter 6',
    title: 'Sector Ω · Predator Core',
    subtitle: 'Counter-Engineered Neural Labyrinth',
    biome: 'neural',
    briefing:
      'Sever 3 neural anchor relays inside the AI’s own synthesized maze to break its hold and escape.',
    objectiveNoun: 'Neural Anchor',
    objectivePlural: 'Neural Anchors',
    actionVerb: 'Sever',
    exitDoorName: 'Final Escape Gate',
    minDx: -2,
    maxDx: 2,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch5_obj0', dx: -2, dz: -1, wingLabel: 'West Synapse Hall', mechanic: 'neural_anchor' },
      { id: 'ch5_obj1', dx: 2, dz: -2, wingLabel: 'East Folded Chamber', mechanic: 'neural_anchor' },
      { id: 'ch5_obj2', dx: -1, dz: -3, wingLabel: 'Core Anchor Junction', mechanic: 'neural_anchor' },
    ],
    supplies: [
      { id: 'ch5_sup0', dx: 1, dz: -1, kind: 'battery' },
      { id: 'ch5_sup1', dx: 1, dz: -3, kind: 'calm' },
    ],
  },
];

export interface CampaignSaveData {
  highestUnlockedChapter: number;
  currentChapter: number;
  bestClearTimeSec: number | null;
  totalClears: number;
}

const SAVE_STORAGE_KEY = 'threshold_campaign_save_v1';

export function loadCampaignSave(): CampaignSaveData {
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) {
      return {
        highestUnlockedChapter: 0,
        currentChapter: 0,
        bestClearTimeSec: null,
        totalClears: 0,
      };
    }
    const parsed = JSON.parse(raw) as Partial<CampaignSaveData>;
    return {
      highestUnlockedChapter: Math.max(
        0,
        Math.min(CAMPAIGN_CHAPTERS.length - 1, Number(parsed.highestUnlockedChapter) || 0),
      ),
      currentChapter: Math.max(
        0,
        Math.min(CAMPAIGN_CHAPTERS.length - 1, Number(parsed.currentChapter) || 0),
      ),
      bestClearTimeSec:
        typeof parsed.bestClearTimeSec === 'number' && parsed.bestClearTimeSec > 0
          ? parsed.bestClearTimeSec
          : null,
      totalClears: Math.max(0, Number(parsed.totalClears) || 0),
    };
  } catch {
    return {
      highestUnlockedChapter: 0,
      currentChapter: 0,
      bestClearTimeSec: null,
      totalClears: 0,
    };
  }
}

export function saveCampaignProgress(data: CampaignSaveData): void {
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function getZoneLabelForOffset(
  biome: BiomeType,
  dx: number,
  dz: number,
  footY: number,
): string {
  if (footY > 1.6) return 'Floor 2 Gallery';
  if (dx === 0 && dz === 0) return 'Entry Vestibule';
  if (dx === 0 && dz <= -4) return 'North Exit Hall';
  if (biome === 'school') {
    if (dx === 0) return 'Main Locker Hallway';
    if (dx < 0) return dz === -1 ? 'Classroom 101' : dz === -2 ? 'Classroom 103' : 'Science Room 105';
    return dz === -1 ? 'Classroom 102' : dz === -2 ? 'Classroom 104' : 'Faculty Room 106';
  }
  if (biome === 'house') {
    if (dx === 0) return dz === -1 ? 'Foyer Stairs' : 'Central Hallway';
    if (dx < 0) return dz === -1 ? 'Living Room' : dz === -2 ? 'Dining Room' : 'Master Bedroom';
    return dz === -1 ? 'Guest Room' : dz === -2 ? 'Kitchen' : 'Study';
  }
  if (dx === 0) return 'Central Corridor';
  if (dx < 0) return dz <= -3 ? 'Northwest Wing' : 'West Wing';
  return dz <= -3 ? 'Northeast Wing' : 'East Wing';
}
