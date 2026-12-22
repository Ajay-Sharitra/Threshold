import { BiomeType } from './types';

export type ChapterObjectiveMechanic =
  | 'circuit_breaker'
  | 'pressure_valve'
  | 'pa_override'
  | 'memory_tape'
  | 'shutter_panel'
  | 'neural_anchor'
  | 'water_purification'
  | 'mirror_alignment';

export interface ChapterObjectivePresentation {
  noun: string;
  verb: string;
  description: string;
}

/** Short world-space labels: campaign slots are different physical tasks, not identical switches. */
export const CHAPTER_OBJECTIVE_PRESENTATION: Record<ChapterObjectiveMechanic, ChapterObjectivePresentation> = {
  circuit_breaker: {
    noun: 'Emergency Fuse Rack',
    verb: 'Restore',
    description: 'Seat the replacement fuse, then pull the mechanical breaker handle.',
  },
  pressure_valve: {
    noun: 'Pressure Bypass Wheel',
    verb: 'Balance',
    description: 'Unlock the bypass, rotate the wheel clockwise, and seat the pressure lock.',
  },
  pa_override: {
    noun: 'Public Address Tuner',
    verb: 'Tune',
    description: 'Power the tuner, adjust the carrier frequency, and confirm the broadcast.',
  },
  memory_tape: {
    noun: 'Microcassette Recovery',
    verb: 'Recover',
    description: 'Release the cassette latch and physically retrieve the memory tape.',
  },
  shutter_panel: {
    noun: 'Service Shutter Crank',
    verb: 'Raise',
    description: 'Unlock the rail, crank the shutter upward, and latch the service access.',
  },
  neural_anchor: {
    noun: 'Neural Containment Core',
    verb: 'Sever',
    description: 'Expose the containment core and sever its tether twice.',
  },
  water_purification: {
    noun: 'Aqueduct Filtration Pump',
    verb: 'Purify',
    description: 'Replace the clogged filter, prime the pump, open the flush bypass and verify clean flow.',
  },
  mirror_alignment: {
    noun: 'Optical Mirror Array',
    verb: 'Align',
    description: 'Power the emitter, aim the two reflector plates and lock a stable beam path.',
  },
};

export type CampaignObjectiveInput = 'interact' | 'confirm' | 'left' | 'right' | 'forward';

export interface CampaignObjectiveStep {
  label: string;
  input: CampaignObjectiveInput;
  repetitions?: number;
}

export const CHAPTER_OBJECTIVE_STEPS: Record<ChapterObjectiveMechanic, readonly CampaignObjectiveStep[]> = {
  circuit_breaker: [
    { label: 'Seat the replacement fuse [E]', input: 'interact' },
    { label: 'Pull the breaker handle [SPACE]', input: 'confirm' },
  ],
  pressure_valve: [
    { label: 'Unlock the bypass wheel [E]', input: 'interact' },
    { label: 'Turn the wheel clockwise [D]', input: 'right', repetitions: 3 },
    { label: 'Seat the pressure lock [E]', input: 'interact' },
  ],
  pa_override: [
    { label: 'Power the PA tuner [E]', input: 'interact' },
    { label: 'Tune the carrier frequency left [A]', input: 'left' },
    { label: 'Tune the carrier frequency right [D]', input: 'right' },
    { label: 'Confirm the broadcast [SPACE]', input: 'confirm' },
  ],
  memory_tape: [
    { label: 'Release the cassette latch [E]', input: 'interact' },
    { label: 'Retrieve the memory tape [SPACE]', input: 'confirm' },
  ],
  shutter_panel: [
    { label: 'Unlock the service rail [E]', input: 'interact' },
    { label: 'Crank the shutter upward [W]', input: 'forward', repetitions: 3 },
    { label: 'Lock the service access [SPACE]', input: 'confirm' },
  ],
  neural_anchor: [
    { label: 'Expose the containment core [E]', input: 'interact' },
    { label: 'Sever the neural tether [SPACE]', input: 'confirm', repetitions: 2 },
  ],
  water_purification: [
    { label: 'Replace the clogged filter [E]', input: 'interact' },
    { label: 'Prime the pump [W]', input: 'forward', repetitions: 3 },
    { label: 'Open the flush bypass [D]', input: 'right' },
    { label: 'Verify clean water flow [SPACE]', input: 'confirm' },
  ],
  mirror_alignment: [
    { label: 'Power the optical emitter [E]', input: 'interact' },
    { label: 'Aim the west reflector [A]', input: 'left' },
    { label: 'Aim the east reflector [D]', input: 'right' },
    { label: 'Lock the beam path [SPACE]', input: 'confirm' },
  ],
};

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
      'Recover the spare fuse, balance the bypass wheel, and retrieve the maintenance cassette to unseal the Fire Exit.',
    objectiveNoun: 'Critical Task',
    objectivePlural: 'Critical Tasks',
    actionVerb: 'Complete',
    exitDoorName: 'Sector 0 Fire Exit',
    minDx: -2,
    maxDx: 2,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch0_obj0', dx: -2, dz: -1, wingLabel: 'West Maintenance Wing', mechanic: 'circuit_breaker' },
      { id: 'ch0_obj1', dx: 2, dz: -2, wingLabel: 'East Pressure Bypass', mechanic: 'pressure_valve' },
      { id: 'ch0_obj2', dx: -1, dz: -3, wingLabel: 'North Archive Alcove', mechanic: 'memory_tape' },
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
      'Balance the flooded bypass wheel, raise the jammed service shutter, and restore the clogged filtration pump to open the Aqueduct Bulkhead.',
    objectiveNoun: 'Aqueduct Task',
    objectivePlural: 'Aqueduct Tasks',
    actionVerb: 'Complete',
    exitDoorName: 'Aqueduct Bulkhead Gate',
    minDx: -2,
    maxDx: 2,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch1_obj0', dx: -2, dz: -1, wingLabel: 'West Basin Pier', mechanic: 'pressure_valve' },
      { id: 'ch1_obj1', dx: 2, dz: -2, wingLabel: 'East Cathedral Pool', mechanic: 'shutter_panel' },
      { id: 'ch1_obj2', dx: 1, dz: -3, wingLabel: 'North Overflow Gallery', mechanic: 'water_purification' },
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
      "Tune the classroom PA carrier, recover the teacher's microcassette, and restore the west wing backup fuse to unlock the North Exit.",
    objectiveNoun: 'School Task',
    objectivePlural: 'School Tasks',
    actionVerb: 'Complete',
    exitDoorName: 'North Corridor Fire Door',
    minDx: -1,
    maxDx: 1,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch2_obj0', dx: -1, dz: -1, wingLabel: 'Classroom 101 (West)', mechanic: 'pa_override' },
      { id: 'ch2_obj1', dx: 1, dz: -2, wingLabel: 'Classroom 104 (East)', mechanic: 'memory_tape' },
      { id: 'ch2_obj2', dx: -1, dz: -3, wingLabel: 'Science Room 105 (West)', mechanic: 'circuit_breaker' },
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
      'Recover the living-room tape, balance the kitchen gas bypass, and tune the bedroom intercom to unseal the Front Threshold.',
    objectiveNoun: 'House Task',
    objectivePlural: 'House Tasks',
    actionVerb: 'Complete',
    exitDoorName: 'Front Threshold Door',
    minDx: -1,
    maxDx: 1,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch3_obj0', dx: -1, dz: -1, wingLabel: 'Living Room', mechanic: 'memory_tape' },
      { id: 'ch3_obj1', dx: 1, dz: -2, wingLabel: 'Kitchen', mechanic: 'pressure_valve' },
      { id: 'ch3_obj2', dx: -1, dz: -3, wingLabel: 'Master Bedroom', mechanic: 'pa_override' },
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
      'Raise the west fire shutter, align the east atrium optical mirror array, and tune the mall announcement system to power the Service Exit.',
    objectiveNoun: 'Mall Task',
    objectivePlural: 'Mall Tasks',
    actionVerb: 'Complete',
    exitDoorName: 'Concourse Service Exit',
    minDx: -2,
    maxDx: 2,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch4_obj0', dx: -2, dz: -1, wingLabel: 'West Retail Concourse', mechanic: 'shutter_panel' },
      { id: 'ch4_obj1', dx: 2, dz: -2, wingLabel: 'East Fountain Atrium', mechanic: 'mirror_alignment' },
      { id: 'ch4_obj2', dx: -1, dz: -3, wingLabel: 'North Anchor Hall', mechanic: 'pa_override' },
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
      "Sever the central neural core tether, raise the containment shutter, and tune the corrupted PA command channel to break the AI's hold and escape.",
    objectiveNoun: 'Containment Task',
    objectivePlural: 'Containment Tasks',
    actionVerb: 'Complete',
    exitDoorName: 'Final Escape Gate',
    minDx: -2,
    maxDx: 2,
    minDz: -4,
    maxDz: 0,
    exitDx: 0,
    exitDz: -4,
    objectives: [
      { id: 'ch5_obj0', dx: -2, dz: -1, wingLabel: 'West Synapse Hall', mechanic: 'neural_anchor' },
      { id: 'ch5_obj1', dx: 2, dz: -2, wingLabel: 'East Folded Chamber', mechanic: 'shutter_panel' },
      { id: 'ch5_obj2', dx: -1, dz: -3, wingLabel: 'Core Anchor Junction', mechanic: 'pa_override' },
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
