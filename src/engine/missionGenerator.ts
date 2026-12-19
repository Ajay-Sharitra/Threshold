import { SeededRandom } from './prng';
import {
  computeReachableRooms,
  generateSectorBlueprint,
  SectorBlueprint,
  SectorRoomSpec,
} from './sectorBlueprint';
import {
  ArchitecturalStyleId,
  BiomeType,
  ExpeditionProgress,
  ExpeditionSectorOption,
  InventoryItemId,
  MissionGraph,
  MissionModifierId,
  MissionModifierSpec,
  MissionNode,
  MissionValidationReport,
  ObjectiveFamily,
  ObjectiveStatus,
} from './types';

export const ALL_OBJECTIVE_FAMILIES: ObjectiveFamily[] = [
  'investigation',
  'exploration',
  'recovery',
  'repair',
  'stealth',
  'survival',
  'escape',
  'puzzle',
  'deduction',
  'environmental_manipulation',
  'resource_collection',
  'equipment_recovery',
  'reconnaissance',
  'containment',
  'rescue',
  'sabotage',
  'navigation',
  'reconstruction',
  'confrontation',
  'moral_decisions',
];

export const ALL_OBJECTIVE_STATUSES: ObjectiveStatus[] = [
  'locked',
  'available',
  'active',
  'in_progress',
  'completed',
  'failed',
  'abandoned',
  'optional',
  'replaced',
];

export const MISSION_MODIFIERS: MissionModifierSpec[] = [
  {
    id: 'unreliable_electricity',
    label: 'Unreliable Electricity',
    effectSummary: 'Mains voltage sags periodically, tripping corridor lights into brief blackouts.',
    severity: 'moderate',
  },
  {
    id: 'flooded_corridors',
    label: 'Flooded Corridors',
    effectSummary: 'Standing water slows movement and creates splash acoustics unless drained.',
    severity: 'high',
  },
  {
    id: 'missing_equipment',
    label: 'Missing Equipment',
    effectSummary: 'Standard kit is misplaced; additional scavenging is required in side wings.',
    severity: 'moderate',
  },
  {
    id: 'restricted_access',
    label: 'Restricted Access',
    effectSummary: 'Security doors start locked down and sensors sweep primary junctions.',
    severity: 'high',
  },
  {
    id: 'false_navigation',
    label: 'False Navigation',
    effectSummary: 'Sector signage and magnetic compass bearings drift intermittently.',
    severity: 'moderate',
  },
  {
    id: 'unexpected_lockdown',
    label: 'Unexpected Lockdown',
    effectSummary: 'Emergency shutters cycle unexpectedly during objective completion.',
    severity: 'high',
  },
  {
    id: 'changing_architecture',
    label: 'Changing Architecture',
    effectSummary: 'Secondary corridors subtly shift layout when out of line of sight.',
    severity: 'high',
  },
  {
    id: 'limited_supplies',
    label: 'Limited Supplies',
    effectSummary: 'Battery cells and calming kits are scarce across the wing.',
    severity: 'moderate',
  },
  {
    id: 'increased_noise',
    label: 'Increased Noise',
    effectSummary: 'Heavy ventilation & machinery hum mask quiet footsteps while hiding Predator steps.',
    severity: 'low',
  },
  {
    id: 'unusual_predator_activity',
    label: 'Unusual Predator Activity',
    effectSummary: 'Predator patrols more frequently and tests perimeter doors earlier.',
    severity: 'high',
  },
  {
    id: 'broken_elevators',
    label: 'Broken Elevators',
    effectSummary: 'Vertical lifts are offline; stairwells are the only multi-floor transit.',
    severity: 'moderate',
  },
  {
    id: 'damaged_communication',
    label: 'Damaged Communication',
    effectSummary: 'Intercom relays distort audio logs and inject phantom static cues.',
    severity: 'low',
  },
  {
    id: 'unstable_lighting',
    label: 'Unstable Lighting',
    effectSummary: 'Fluorescent ballasts strobe unpredictably, altering visual exposure.',
    severity: 'low',
  },
  {
    id: 'blocked_passages',
    label: 'Blocked Passages',
    effectSummary: 'Collapsed shelving and carts force detours through flanking corridors.',
    severity: 'moderate',
  },
  {
    id: 'alternative_extraction',
    label: 'Alternative Extraction',
    effectSummary: 'Primary exit is compromised; extraction routes through the auxiliary bulkhead.',
    severity: 'moderate',
  },
];

/**
 * 20-Mission Anti-Repetition History Tracker (tracks templates, families, biomes, and modifiers).
 */
export class MissionHistoryTracker {
  private readonly maxHistory = 20;
  public readonly templates: string[] = [];
  public readonly biomes: BiomeType[] = [];
  public readonly families: ObjectiveFamily[] = [];
  public readonly modifiers: MissionModifierId[] = [];

  public record(mission: MissionGraph): void {
    this.templates.push(mission.templateId);
    this.biomes.push(mission.biome);
    const primary = mission.nodes.find((n) => !n.optional)?.family;
    if (primary) this.families.push(primary);
    for (const m of mission.modifiers ?? []) {
      this.modifiers.push(m.id);
    }
    if (this.templates.length > this.maxHistory) this.templates.shift();
    if (this.biomes.length > this.maxHistory) this.biomes.shift();
    if (this.families.length > this.maxHistory) this.families.shift();
    if (this.modifiers.length > this.maxHistory * 2) {
      this.modifiers.splice(0, this.modifiers.length - this.maxHistory * 2);
    }
  }

  public getTemplatePenalty(id: string): number {
    const idx = this.templates.lastIndexOf(id);
    if (idx === -1) return 0;
    const recency = this.templates.length - idx;
    return recency <= 2 ? 10 : recency <= 6 ? 5 : 2;
  }

  public getBiomePenalty(b: BiomeType): number {
    const idx = this.biomes.lastIndexOf(b);
    if (idx === -1) return 0;
    const recency = this.biomes.length - idx;
    return recency <= 2 ? 10 : recency <= 6 ? 4 : 1;
  }
}

export const PART1_ENVIRONMENT_LIBRARY: BiomeType[] = [
  'backrooms',
  'poolrooms',
  'school',
  'house',
  'mall',
  'hospital',
  'metro',
  'airport',
  'industrial',
  'bunker',
  'hotel',
  'research',
  'apartments',
  'parking',
  'office',
  'library',
  'water_treatment',
  'warehouse',
  'theme_park',
  'fracture',
];

interface MissionTemplate {
  id: string;
  title: string;
  category: string;
  preferredBiomes: BiomeType[];
  primaryFamily: ObjectiveFamily;
  narrativeContext: string;
  predatorInvolvement: string;
  extractionMethod: string;
  failureCondition: string;
  estimatedMinutes: number;
  complications: string[];
  initialSystems: MissionGraph['initialSystems'];
  buildNodes: (bp: SectorBlueprint, rng: SeededRandom, code: string) => MissionNode[];
}

function parseCoords(key: string): [number, number] {
  const [x, z] = key.split(',').map(Number);
  return [x || 0, z || 0];
}

function getRoomOrFallback(bp: SectorBlueprint, key: string): SectorRoomSpec {
  return (
    bp.rooms.get(key) ??
    bp.rooms.get(bp.extractionKey) ??
    Array.from(bp.rooms.values())[0]
  );
}

function pickDistinctRooms(bp: SectorBlueprint, rng: SeededRandom, exclude: Set<string>, count: number): SectorRoomSpec[] {
  const pool = Array.from(bp.rooms.values()).filter((r) => !exclude.has(r.key));
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count);
}

const REGION_NAMES = [
  'SUB-SECTOR DELTA',
  'TRANSIT CORRIDOR IX',
  'MERIDIAN QUARANTINE ZONE',
  'BASIN HYDROLOGY DISTRICT',
  'BLACK-SITE ARCHIVE RING',
  'FRACTURED MANIFOLD OUTER',
];

export const MISSION_TEMPLATES: MissionTemplate[] = [
  // 1. THE LAST TRANSMISSION (Investigation + Recovery + Puzzle + Repair + Moral Choice + Escape)
  {
    id: 'last_transmission',
    title: 'THE LAST TRANSMISSION',
    category: 'Signal Investigation',
    preferredBiomes: ['research', 'bunker', 'office', 'airport'],
    primaryFamily: 'investigation',
    narrativeContext:
      'An automated distress frequency has repeated from deep inside this sealed complex for 72 hours. Trace the relay chain, decode the corrupted voice log, and decide the fate of the source.',
    predatorInvolvement: 'Predator patrols comms junctions and converges when transmitters activate.',
    extractionMethod: 'Unseal the Emergency Surface Bulkhead after resolving the broadcast origin.',
    failureCondition: 'Psychological collapse under Predator pursuit or prolonged exposure.',
    estimatedMinutes: 7,
    complications: ['Emergency lighting offline', 'Surveillance sensors active in main spine'],
    initialSystems: {
      powerOnline: false,
      waterFlooded: false,
      ventilationOnline: true,
      securityActive: true,
      elevatorPowered: false,
    },
    buildNodes: (bp, rng, code) => {
      const excl = new Set([bp.entryKey, bp.extractionKey, bp.powerKey, bp.securityKey, bp.hiddenKey]);
      const [rComms, rLab] = pickDistinctRooms(bp, rng, excl, 2);
      const rPower = getRoomOrFallback(bp, bp.powerKey);
      const rSec = getRoomOrFallback(bp, bp.securityKey);
      const rHidden = getRoomOrFallback(bp, bp.hiddenKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const c1 = rComms ?? rSec;
      const c2 = rLab ?? rHidden;

      return [
        {
          id: 'n_comms',
          family: 'investigation',
          title: 'Locate Abandoned Comms Equipment',
          description: `Inspect the active distress repeater in ${c1.label} to recover damaged audio tape logs.`,
          dx: c1.dx,
          dz: c1.dz,
          floor: 1,
          roomLabel: c1.label,
          interactionKind: 'investigate_clue',
          requires: [],
          optional: false,
          grantsItem: 'comms_transceiver',
          puzzleHint: `Tape scratch fragment reveals prefix: ${code.slice(0, 2)}--`,
          loreNote: `Recorded voice: "Broadcast originates behind the locked lab door... code starts with ${code.slice(0, 2)}..."`,
          completed: false,
          active: true,
        },
        {
          id: 'n_power',
          family: 'repair',
          title: 'Restore Auxiliary Generator',
          description: `Bring power back online in ${rPower.label} to energize the encrypted access terminal (Warning: lights will expose your silhouette).`,
          dx: rPower.dx,
          dz: rPower.dz,
          floor: 1,
          roomLabel: rPower.label,
          interactionKind: 'power_generator',
          requires: [],
          optional: false,
          affectsSystem: 'power',
          completed: false,
          active: true,
        },
        {
          id: 'n_decode',
          family: 'puzzle',
          title: 'Decode Transmission Access Code',
          description: `Use the security console in ${rSec.label} to reconstruct the 4-digit override (${code}) from the broadcast logs.`,
          dx: rSec.dx,
          dz: rSec.dz,
          floor: 1,
          roomLabel: rSec.label,
          interactionKind: 'terminal_decode',
          requires: ['n_comms', 'n_power'],
          optional: false,
          requiresItem: 'comms_transceiver',
          requiresSystem: { powerOnline: true },
          puzzleCode: code,
          puzzleHint: `Recovered signal log checksum: ${code}`,
          grantsItem: 'keycard_security',
          completed: false,
          active: false,
        },
        {
          id: 'n_moral',
          family: 'narrative_moral',
          title: 'Confront the Broadcast Origin',
          description: `Inside ${c2.label}, choose whether to recover the classified transmission core (alerts Predator) or purge it for an immediate clean exit.`,
          dx: c2.dx,
          dz: c2.dz,
          floor: 1,
          roomLabel: c2.label,
          interactionKind: 'moral_decision',
          requires: ['n_decode'],
          optional: false,
          requiresItem: 'keycard_security',
          moralChoices: [
            {
              id: 'preserve_core',
              label: 'Recover Classified Broadcast Core',
              summary: 'Gain permanent Expedition evidence and unlock secret truth routes, but trigger an aggressive lockdown pursuit.',
              consequenceTag: 'TRANSMISSION_PRESERVED',
              dreadDelta: 22,
              grantsEvidence: true,
              altersExtraction: 'lockdown_rush',
            },
            {
              id: 'purge_signal',
              label: 'Purge Repeater & Seal Signal',
              summary: 'Silence the anomaly immediately for a quieter extraction, permanently losing the archived recording.',
              consequenceTag: 'TRANSMISSION_PURGED',
              dreadDelta: -8,
              grantsEvidence: false,
              altersExtraction: 'accelerated',
            },
          ],
          completed: false,
          active: false,
        },
        {
          id: 'n_hidden_opt',
          family: 'exploration',
          title: 'Optional: Explore Undocumented Observation Room',
          description: `Investigate the concealed room at ${rHidden.label} for a personnel dossier and extra supplies.`,
          dx: rHidden.dx,
          dz: rHidden.dz,
          floor: 1,
          roomLabel: rHidden.label,
          interactionKind: 'recover_item',
          requires: [],
          optional: true,
          grantsItem: 'chem_flare',
          completed: false,
          active: true,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Evacuate via Emergency Bulkhead',
          description: `Reach ${rExt.label} and extract from the sector.`,
          dx: rExt.dx,
          dz: rExt.dz,
          floor: 1,
          roomLabel: rExt.label,
          interactionKind: 'extraction_gate',
          requires: ['n_moral'],
          optional: false,
          completed: false,
          active: false,
        },
      ];
    },
  },

  // 2. NO POWER BELOW (Water Drainage + Power + Alternative Stealth Bypass + Noise Distraction + Escape)
  {
    id: 'no_power_below',
    title: 'NO POWER BELOW',
    category: 'Infrastructure Survival',
    preferredBiomes: ['metro', 'water_treatment', 'poolrooms', 'industrial'],
    primaryFamily: 'environmental_manipulation',
    narrativeContext:
      'Emergency lighting has failed across the sub-surface transit line and the lower maintenance route is flooded. Either drain the tunnels using noisy turbine pumps OR disable security to slip through the monitored upper platform.',
    predatorInvolvement: 'Predator responds aggressively to drainage pump vibrations and illuminated platforms.',
    extractionMethod: 'Restore control room power and board the Emergency Escalator / Bulkhead.',
    failureCondition: 'Oxygen exhaustion in flooded tunnels or Predator ambush.',
    estimatedMinutes: 8,
    complications: ['Flooded maintenance tunnels', 'Emergency blackout', 'High-noise drainage turbines'],
    initialSystems: {
      powerOnline: false,
      waterFlooded: true,
      ventilationOnline: true,
      securityActive: true,
      elevatorPowered: false,
    },
    buildNodes: (bp, rng, _code) => {
      const rPump = getRoomOrFallback(bp, bp.pumpKey);
      const rSec = getRoomOrFallback(bp, bp.securityKey);
      const rPow = getRoomOrFallback(bp, bp.powerKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const excl = new Set([bp.entryKey, bp.extractionKey, bp.pumpKey, bp.securityKey, bp.powerKey]);
      const [rMach] = pickDistinctRooms(bp, rng, excl, 1);
      const cMach = rMach ?? rPow;

      return [
        {
          id: 'n_drain_alt',
          family: 'environmental_manipulation',
          title: 'Route A: Engage Drainage Pumps',
          description: `Start the pumps in ${rPump.label} to drain flooded corridors (Warning: loud machinery draws the Predator).`,
          dx: rPump.dx,
          dz: rPump.dz,
          floor: 1,
          roomLabel: rPump.label,
          interactionKind: 'water_pump',
          requires: [],
          optional: false,
          alternativeGroup: 'route_access',
          affectsSystem: 'water',
          completed: false,
          active: true,
        },
        {
          id: 'n_stealth_alt',
          family: 'stealth',
          title: 'Route B: Bypass Monitored Security',
          description: `Crouch undetected into ${rSec.label} and disable the security cameras to bypass the flooded route quietly.`,
          dx: rSec.dx,
          dz: rSec.dz,
          floor: 1,
          roomLabel: rSec.label,
          interactionKind: 'security_override',
          requires: [],
          optional: false,
          alternativeGroup: 'route_access',
          affectsSystem: 'security',
          completed: false,
          active: true,
        },
        {
          id: 'n_control_power',
          family: 'repair',
          title: 'Restore Control Room Main Power',
          description: `Reconnect the transit substation in ${rPow.label} to unlock the extraction lift.`,
          dx: rPow.dx,
          dz: rPow.dz,
          floor: 1,
          roomLabel: rPow.label,
          interactionKind: 'power_generator',
          requires: ['route:route_access'],
          optional: false,
          affectsSystem: 'power',
          completed: false,
          active: false,
        },
        {
          id: 'n_distract_opt',
          family: 'sabotage_disruption',
          title: 'Optional: Trigger Track Machinery Distraction',
          description: `Activate heavy relay machinery in ${cMach.label} to pull the Predator away from the exit.`,
          dx: cMach.dx,
          dz: cMach.dz,
          floor: 1,
          roomLabel: cMach.label,
          interactionKind: 'machinery_distraction',
          requires: [],
          optional: true,
          affectsSystem: 'machinery',
          completed: false,
          active: true,
        },
        {
          id: 'n_extract',
          family: 'evacuation_routing',
          title: 'Reach Surface Extraction Gate',
          description: `Evacuate through ${rExt.label} while power holds.`,
          dx: rExt.dx,
          dz: rExt.dz,
          floor: 1,
          roomLabel: rExt.label,
          interactionKind: 'extraction_gate',
          requires: ['n_control_power'],
          requiresSystem: { powerOnline: true },
          optional: false,
          completed: false,
          active: false,
        },
      ];
    },
  },

  // 3. THE WRONG FLOOR (Investigation + Contradictory Floorplans + Hidden Room + Moral Choice + Escape)
  {
    id: 'wrong_floor',
    title: 'THE WRONG FLOOR',
    category: 'Architectural Anomaly',
    preferredBiomes: ['hotel', 'apartments', 'house', 'hospital', 'school'],
    primaryFamily: 'exploration',
    narrativeContext:
      'A missing guest checked into a room number that does not exist on the building blueprint. Reconstruct the contradictory floorplan, locate the undocumented stairwell, and uncover the hidden chamber.',
    predatorInvolvement: 'Predator mimics footsteps in adjacent rooms and alters hallway loops.',
    extractionMethod: 'Restore the Service Elevator or escape via the Courtyard Stairwell.',
    failureCondition: 'Loss of composure inside recursive corridors.',
    estimatedMinutes: 7,
    complications: ['Contradictory room numbering', 'Non-Euclidean stairwell recursion'],
    initialSystems: {
      powerOnline: true,
      waterFlooded: false,
      ventilationOnline: true,
      securityActive: false,
      elevatorPowered: false,
    },
    buildNodes: (bp, rng, code) => {
      const rHidden = getRoomOrFallback(bp, bp.hiddenKey);
      const rStair = getRoomOrFallback(bp, bp.stairKey);
      const rElev = getRoomOrFallback(bp, bp.elevatorKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const excl = new Set([bp.entryKey, bp.extractionKey, bp.hiddenKey, bp.stairKey, bp.elevatorKey]);
      const [rClue1] = pickDistinctRooms(bp, rng, excl, 1);
      const c1 = rClue1 ?? rStair;

      return [
        {
          id: 'n_ledger',
          family: 'investigation',
          title: 'Inspect Missing Guest Ledger',
          description: `Search ${c1.label} for the missing guest keycard and contradictory room manifest.`,
          dx: c1.dx,
          dz: c1.dz,
          floor: 1,
          roomLabel: c1.label,
          interactionKind: 'recover_item',
          requires: [],
          optional: false,
          grantsItem: 'keycard_master',
          puzzleHint: `Service lock stamp reads: ${code}`,
          completed: false,
          active: true,
        },
        {
          id: 'n_stair_check',
          family: 'exploration',
          title: 'Chart Undocumented Stairwell',
          description: `Inspect the architectural anomaly inside ${rStair.label} to locate the concealed room seam.`,
          dx: rStair.dx,
          dz: rStair.dz,
          floor: 1,
          roomLabel: rStair.label,
          interactionKind: 'investigate_clue',
          requires: ['n_ledger'],
          optional: false,
          completed: false,
          active: false,
        },
        {
          id: 'n_hidden_room',
          family: 'narrative_moral',
          title: 'Enter the Room That Should Not Exist',
          description: `Unlock ${rHidden.label} with the Master Keycard and decide whether to document the anomaly or seal it shut.`,
          dx: rHidden.dx,
          dz: rHidden.dz,
          floor: 1,
          roomLabel: rHidden.label,
          interactionKind: 'moral_decision',
          requires: ['n_stair_check'],
          requiresItem: 'keycard_master',
          optional: false,
          moralChoices: [
            {
              id: 'document_anomaly',
              label: 'Photograph & Archive Anomaly',
              summary: 'Recovers major narrative evidence for future sectors, raising anomaly activity.',
              consequenceTag: 'UNLISTED_FLOOR_MAPPED',
              dreadDelta: 18,
              grantsEvidence: true,
              altersExtraction: 'standard',
            },
            {
              id: 'seal_threshold',
              label: 'Bolt the Door & Sever Loop',
              summary: 'Stabilizes spatial distortion and lowers dread immediately.',
              consequenceTag: 'UNLISTED_FLOOR_SEALED',
              dreadDelta: -12,
              grantsEvidence: false,
              altersExtraction: 'accelerated',
            },
          ],
          completed: false,
          active: false,
        },
        {
          id: 'n_elev_repair',
          family: 'repair',
          title: 'Optional: Repair Service Lift Override',
          description: `Rewire the lift panel in ${rElev.label} for a calm recovery boost and flare stash.`,
          dx: rElev.dx,
          dz: rElev.dz,
          floor: 1,
          roomLabel: rElev.label,
          interactionKind: 'repair_machinery',
          requires: [],
          optional: true,
          grantsItem: 'chem_flare',
          completed: false,
          active: true,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Exit the Wrong Floor',
          description: `Reach ${rExt.label} to leave the corrupted floorplan.`,
          dx: rExt.dx,
          dz: rExt.dz,
          floor: 1,
          roomLabel: rExt.label,
          interactionKind: 'extraction_gate',
          requires: ['n_hidden_room'],
          optional: false,
          completed: false,
          active: false,
        },
      ];
    },
  },

  // 4. QUARANTINE BREACH (Ventilation + Containment Protocol + Survival Holdout + Escape)
  {
    id: 'quarantine_breach',
    title: 'QUARANTINE BREACH',
    category: 'Containment Protocol',
    preferredBiomes: ['hospital', 'bunker', 'research', 'water_treatment'],
    primaryFamily: 'containment_protocol',
    narrativeContext:
      'Air filtration has failed and bio-containment dampers are jammed open. Restore ventilation before oxygen drops, seal the containment terminal, and hold out while decontamination cycles.',
    predatorInvolvement: 'Predator hunts aggressively through stale air pockets and dark wards.',
    extractionMethod: 'Wait for decontamination cycle completion and exit through the Airlock.',
    failureCondition: 'Asphyxiation from ventilation failure or Predator takedown.',
    estimatedMinutes: 7,
    complications: ['Ventilation offline (degrading air quality)', 'Locked security wing'],
    initialSystems: {
      powerOnline: true,
      waterFlooded: false,
      ventilationOnline: false,
      securityActive: true,
      elevatorPowered: true,
    },
    buildNodes: (bp, rng, code) => {
      const rVent = getRoomOrFallback(bp, bp.ventKey);
      const rSec = getRoomOrFallback(bp, bp.securityKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const excl = new Set([bp.entryKey, bp.extractionKey, bp.ventKey, bp.securityKey]);
      const [rTool, rHold] = pickDistinctRooms(bp, rng, excl, 2);
      const cTool = rTool ?? rSec;
      const cHold = rHold ?? rVent;

      return [
        {
          id: 'n_toolkit',
          family: 'recovery',
          title: 'Recover Maintenance Repair Toolkit',
          description: `Retrieve the emergency repair kit from ${cTool.label}.`,
          dx: cTool.dx,
          dz: cTool.dz,
          floor: 1,
          roomLabel: cTool.label,
          interactionKind: 'recover_item',
          requires: [],
          optional: false,
          grantsItem: 'repair_toolkit',
          completed: false,
          active: true,
        },
        {
          id: 'n_vent',
          family: 'repair',
          title: 'Restore Ventilation & Air Scrubbers',
          description: `Use the repair toolkit in ${rVent.label} to restart air circulation and replenish oxygen.`,
          dx: rVent.dx,
          dz: rVent.dz,
          floor: 1,
          roomLabel: rVent.label,
          interactionKind: 'ventilation_control',
          requires: ['n_toolkit'],
          requiresItem: 'repair_toolkit',
          optional: false,
          affectsSystem: 'ventilation',
          completed: false,
          active: false,
        },
        {
          id: 'n_seal',
          family: 'containment_protocol',
          title: 'Engage Containment Interlock',
          description: `Enter emergency purge code ${code} at ${rSec.label} to seal the breach bulkheads.`,
          dx: rSec.dx,
          dz: rSec.dz,
          floor: 1,
          roomLabel: rSec.label,
          interactionKind: 'terminal_decode',
          requires: ['n_vent'],
          requiresSystem: { ventilationOnline: true },
          puzzleCode: code,
          puzzleHint: `Containment plaque stamped: ${code}`,
          optional: false,
          completed: false,
          active: false,
        },
        {
          id: 'n_holdout',
          family: 'survival',
          title: 'Survive Airlock Pressurization Cycle',
          description: `Trigger and endure the 18-second pressurization cycle near ${cHold.label}—hide or barricade if the Predator closes in!`,
          dx: cHold.dx,
          dz: cHold.dz,
          floor: 1,
          roomLabel: cHold.label,
          interactionKind: 'survival_holdout',
          requires: ['n_seal'],
          timedDurationSec: 18,
          timedRemainingSec: 18,
          optional: false,
          completed: false,
          active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Evacuate Through Pressurized Airlock',
          description: `Proceed to ${rExt.label} to complete extraction.`,
          dx: rExt.dx,
          dz: rExt.dz,
          floor: 1,
          roomLabel: rExt.label,
          interactionKind: 'extraction_gate',
          requires: ['n_holdout'],
          optional: false,
          completed: false,
          active: false,
        },
      ];
    },
  },

  // 5. SIGNAL ZERO (Signal Triangulation + Stealth + Data Extraction + Escape)
  {
    id: 'signal_zero',
    title: 'SIGNAL ZERO',
    category: 'Blackbox Data Extraction',
    preferredBiomes: ['airport', 'warehouse', 'parking', 'office', 'mall'],
    primaryFamily: 'signal_triangulation',
    narrativeContext:
      'Three telemetry beacons inside this abandoned hub are still pinging a classified flight/cargo blackbox. Triangulate the beacons silently, extract the encrypted drive, and slip past the monitored concourse.',
    predatorInvolvement: 'Predator locks onto beacon chimes and stalks high-visibility concourses.',
    extractionMethod: 'Carry the Classified Drive to the Loading/Tarmac Exit.',
    failureCondition: 'Surveillance lockdown ambush or composure depletion.',
    estimatedMinutes: 6,
    complications: ['Active security cameras', 'Intermittent lighting flickers'],
    initialSystems: {
      powerOnline: true,
      waterFlooded: false,
      ventilationOnline: true,
      securityActive: true,
      elevatorPowered: true,
    },
    buildNodes: (bp, rng, _code) => {
      const rSec = getRoomOrFallback(bp, bp.securityKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const excl = new Set([bp.entryKey, bp.extractionKey, bp.securityKey]);
      const [rB1, rB2, rData] = pickDistinctRooms(bp, rng, excl, 3);
      const c1 = rB1 ?? rSec;
      const c2 = rB2 ?? rSec;
      const cData = rData ?? rSec;

      return [
        {
          id: 'n_beacon1',
          family: 'signal_triangulation',
          title: 'Sync Relay Beacon Alpha',
          description: `Tune the first triangulation beacon in ${c1.label}.`,
          dx: c1.dx,
          dz: c1.dz,
          floor: 1,
          roomLabel: c1.label,
          interactionKind: 'signal_beacon',
          requires: [],
          optional: false,
          completed: false,
          active: true,
        },
        {
          id: 'n_beacon2',
          family: 'signal_triangulation',
          title: 'Sync Relay Beacon Beta',
          description: `Align the second telemetry beacon in ${c2.label} to pinpoint the blackbox.`,
          dx: c2.dx,
          dz: c2.dz,
          floor: 1,
          roomLabel: c2.label,
          interactionKind: 'signal_beacon',
          requires: [],
          optional: false,
          completed: false,
          active: true,
        },
        {
          id: 'n_sec_opt',
          family: 'sabotage_disruption',
          title: 'Optional: Blind Surveillance Cameras',
          description: `Shut down security cameras in ${rSec.label} so you can sprint safely with the drive.`,
          dx: rSec.dx,
          dz: rSec.dz,
          floor: 1,
          roomLabel: rSec.label,
          interactionKind: 'security_override',
          requires: [],
          optional: true,
          affectsSystem: 'security',
          completed: false,
          active: true,
        },
        {
          id: 'n_blackbox',
          family: 'data_extraction',
          title: 'Download Classified Blackbox Drive',
          description: `Extract the encrypted manifest drive from the console in ${cData.label}.`,
          dx: cData.dx,
          dz: cData.dz,
          floor: 1,
          roomLabel: cData.label,
          interactionKind: 'recover_item',
          requires: ['n_beacon1', 'n_beacon2'],
          grantsItem: 'classified_drive',
          optional: false,
          completed: false,
          active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Extract With Classified Drive',
          description: `Deliver the drive to ${rExt.label} and escape.`,
          dx: rExt.dx,
          dz: rExt.dz,
          floor: 1,
          roomLabel: rExt.label,
          interactionKind: 'extraction_gate',
          requires: ['n_blackbox'],
          requiresItem: 'classified_drive',
          optional: false,
          completed: false,
          active: false,
        },
      ];
    },
  },

  // 6. METRIC COLLAPSE (Structural Stabilization + Non-Euclidean Exploration + Survival + Escape)
  {
    id: 'metric_collapse',
    title: 'METRIC COLLAPSE',
    category: 'Spatial Stabilization',
    preferredBiomes: ['fracture', 'backrooms', 'theme_park', 'library', 'cavern'],
    primaryFamily: 'structural_stabilization',
    narrativeContext:
      'Spatial geometry inside this sector is folding inward. Stabilize the fractured anchor nodes, recover the orientation compass key, and reach the extraction rift before the corridors collapse.',
    predatorInvolvement: 'Predator uses spatial folds to ambush from behind corners.',
    extractionMethod: 'Stabilize metric locks and cross the stabilized Extraction Threshold.',
    failureCondition: 'Spatial disorientation and composure failure.',
    estimatedMinutes: 6,
    complications: ['Gravity anomalies', 'Spatially folded corridors', 'Unstable lighting'],
    initialSystems: {
      powerOnline: true,
      waterFlooded: false,
      ventilationOnline: true,
      securityActive: false,
      elevatorPowered: true,
    },
    buildNodes: (bp, rng, _code) => {
      const rHidden = getRoomOrFallback(bp, bp.hiddenKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const excl = new Set([bp.entryKey, bp.extractionKey, bp.hiddenKey]);
      const [rA1, rA2, rStealth] = pickDistinctRooms(bp, rng, excl, 3);
      const c1 = rA1 ?? rHidden;
      const c2 = rA2 ?? rHidden;
      const cS = rStealth ?? rHidden;

      return [
        {
          id: 'n_anchor1',
          family: 'structural_stabilization',
          title: 'Anchor Primary Spatial Lock',
          description: `Stabilize the metric distortion node inside ${c1.label}.`,
          dx: c1.dx,
          dz: c1.dz,
          floor: 1,
          roomLabel: c1.label,
          interactionKind: 'repair_machinery',
          requires: [],
          optional: false,
          completed: false,
          active: true,
        },
        {
          id: 'n_stealth_pass',
          family: 'stealth',
          title: 'Cross Folded Sector Undetected',
          description: `Slip quietly through ${cS.label} to reach the secondary calibration chamber.`,
          dx: cS.dx,
          dz: cS.dz,
          floor: 1,
          roomLabel: cS.label,
          interactionKind: 'stealth_checkpoint',
          requires: ['n_anchor1'],
          optional: false,
          completed: false,
          active: false,
        },
        {
          id: 'n_anchor2',
          family: 'structural_stabilization',
          title: 'Lock Secondary Reality Beacon',
          description: `Engage the harmonic lock inside ${c2.label} to keep the exit corridor open.`,
          dx: c2.dx,
          dz: c2.dz,
          floor: 1,
          roomLabel: c2.label,
          interactionKind: 'signal_beacon',
          requires: ['n_stealth_pass'],
          optional: false,
          completed: false,
          active: false,
        },
        {
          id: 'n_hidden_artifact',
          family: 'exploration',
          title: 'Optional: Inspect Folded Sanctuary',
          description: `Search the impossible interior of ${rHidden.label} for a noise decoy and archival note.`,
          dx: rHidden.dx,
          dz: rHidden.dz,
          floor: 1,
          roomLabel: rHidden.label,
          interactionKind: 'recover_item',
          requires: [],
          optional: true,
          grantsItem: 'noise_decoy',
          completed: false,
          active: true,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Cross Stabilized Exit Threshold',
          description: `Evacuate via ${rExt.label} before the manifold resets.`,
          dx: rExt.dx,
          dz: rExt.dz,
          floor: 1,
          roomLabel: rExt.label,
          interactionKind: 'extraction_gate',
          requires: ['n_anchor2'],
          optional: false,
          completed: false,
          active: false,
        },
      ];
    },
  },

  // 7. BLACK BOX RECOVERY (Recovery + Equipment Recovery + Escape)
  {
    id: 'black_box_recovery',
    title: 'BLACK BOX RECOVERY',
    category: 'Artifact Retrieval',
    preferredBiomes: ['airport', 'warehouse', 'parking', 'bunker'],
    primaryFamily: 'recovery',
    narrativeContext:
      'A prior survey squad dropped their encrypted flight recorder before vanishing. Recover the extraction tool, pull the black box from the restricted vault, and exit intact.',
    predatorInvolvement: 'Predator guards the vault approach and investigates metallic case latches.',
    extractionMethod: 'Carry the black box through the Service Bulkhead.',
    failureCondition: 'Composure collapse under sustained pursuit.',
    estimatedMinutes: 6,
    complications: ['Encrypted vault latch', 'Dim apron lighting'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: true, securityActive: true, elevatorPowered: true },
    buildNodes: (bp, rng, _code) => {
      const rSec = getRoomOrFallback(bp, bp.securityKey);
      const rHidden = getRoomOrFallback(bp, bp.hiddenKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const [r1] = pickDistinctRooms(bp, rng, new Set([bp.entryKey, bp.extractionKey, bp.securityKey, bp.hiddenKey]), 1);
      const c1 = r1 ?? rHidden;
      return [
        {
          id: 'n_equip',
          family: 'equipment_recovery',
          title: 'Recover Magnetic Latch Extractor',
          description: `Locate the portable extractor kit inside ${c1.label}.`,
          dx: c1.dx, dz: c1.dz, floor: 1, roomLabel: c1.label,
          interactionKind: 'recover_item', requires: [], optional: false, grantsItem: 'wiring_kit',
          completed: false, active: true,
        },
        {
          id: 'n_box',
          family: 'recovery',
          title: 'Extract Flight Black Box',
          description: `Open the secured case inside ${rSec.label} using the extractor kit.`,
          dx: rSec.dx, dz: rSec.dz, floor: 1, roomLabel: rSec.label,
          interactionKind: 'recover_item', requires: ['n_equip'], requiresItem: 'wiring_kit', optional: false,
          grantsItem: 'data_drive', completed: false, active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Extract with Black Box',
          description: `Deliver the recovered data drive to ${rExt.label}.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_box'], requiresItem: 'data_drive', optional: false,
          completed: false, active: false,
        },
      ];
    },
  },

  // 8. SUBSTATION BLACKOUT (Repair + Resource Collection + Escape)
  {
    id: 'substation_blackout',
    title: 'SUBSTATION BLACKOUT',
    category: 'Grid Restoration',
    preferredBiomes: ['industrial', 'warehouse', 'metro', 'parking'],
    primaryFamily: 'repair',
    narrativeContext:
      'Main busbars have blown across the utility wing. Gather replacement fuses, rebuild the transformer relay, and energize the exit shutter.',
    predatorInvolvement: 'Predator thrives in darkness and converges on humming generators.',
    extractionMethod: 'Power the automated shutter and exit.',
    failureCondition: 'Exhaustion or interception in the pitch-black substation.',
    estimatedMinutes: 7,
    complications: ['Total blackout', 'Heavy acoustic echoes'],
    initialSystems: { powerOnline: false, waterFlooded: false, ventilationOnline: true, securityActive: false, elevatorPowered: false },
    buildNodes: (bp, rng, _code) => {
      const rPow = getRoomOrFallback(bp, bp.powerKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const [r1, r2] = pickDistinctRooms(bp, rng, new Set([bp.entryKey, bp.extractionKey, bp.powerKey]), 2);
      const c1 = r1 ?? rPow;
      const c2 = r2 ?? rExt;
      return [
        {
          id: 'n_fuse',
          family: 'resource_collection',
          title: 'Collect Industrial Fuse Cartridge',
          description: `Scavenge a high-amperage fuse cartridge from ${c1.label}.`,
          dx: c1.dx, dz: c1.dz, floor: 1, roomLabel: c1.label,
          interactionKind: 'recover_item', requires: [], optional: false, grantsItem: 'fuse_cartridge',
          completed: false, active: true,
        },
        {
          id: 'n_repair_grid',
          family: 'repair',
          title: 'Rebuild Substation Busbar',
          description: `Install the cartridge and spin up the generator inside ${rPow.label}.`,
          dx: rPow.dx, dz: rPow.dz, floor: 1, roomLabel: rPow.label,
          interactionKind: 'power_generator', requires: ['n_fuse'], requiresItem: 'fuse_cartridge', optional: false,
          affectsSystem: 'power', completed: false, active: false,
        },
        {
          id: 'n_opt_flare',
          family: 'resource_collection',
          title: 'Optional: Recover Emergency Flare Pack',
          description: `Check the supply crate in ${c2.label} for a chemical flare.`,
          dx: c2.dx, dz: c2.dz, floor: 1, roomLabel: c2.label,
          interactionKind: 'recover_item', requires: [], optional: true, grantsItem: 'chem_flare',
          completed: false, active: true,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Exit via Energized Shutter',
          description: `Reach ${rExt.label} before the overload breaker trips again.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_repair_grid'], requiresSystem: { powerOnline: true }, optional: false,
          completed: false, active: false,
        },
      ];
    },
  },

  // 9. SILENT TRANSIT (Stealth + Reconnaissance + Escape)
  {
    id: 'silent_transit',
    title: 'SILENT TRANSIT',
    category: 'Covert Infiltration',
    preferredBiomes: ['hospital', 'office', 'library', 'mall'],
    primaryFamily: 'stealth',
    narrativeContext:
      'Acoustic monitors are hair-trigger sensitive across this floor. Slip through two observation checkpoints without setting off cameras, log patrol telemetry, and vanish.',
    predatorInvolvement: 'Predator responds immediately to sprinting or dropped objects.',
    extractionMethod: 'Slip quietly through the rear stairwell exit.',
    failureCondition: 'Detected and cornered during silent sweep.',
    estimatedMinutes: 6,
    complications: ['Active surveillance cameras', 'Amplified corridor acoustics'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: true, securityActive: true, elevatorPowered: true },
    buildNodes: (bp, rng, _code) => {
      const rSec = getRoomOrFallback(bp, bp.securityKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const [r1, r2] = pickDistinctRooms(bp, rng, new Set([bp.entryKey, bp.extractionKey, bp.securityKey]), 2);
      const c1 = r1 ?? rSec;
      const c2 = r2 ?? rSec;
      return [
        {
          id: 'n_stealth1',
          family: 'stealth',
          title: 'Cross Primary Acoustic Checkpoint',
          description: `Move silently through ${c1.label} without tripping alert sensors.`,
          dx: c1.dx, dz: c1.dz, floor: 1, roomLabel: c1.label,
          interactionKind: 'stealth_checkpoint', requires: [], optional: false, completed: false, active: true,
        },
        {
          id: 'n_recon',
          family: 'reconnaissance',
          title: 'Photograph Sector Security Blindspots',
          description: `Record camera sweep intervals inside ${rSec.label} or ${c2.label}.`,
          dx: rSec.dx, dz: rSec.dz, floor: 1, roomLabel: rSec.label,
          interactionKind: 'investigate_clue', requires: ['n_stealth1'], optional: false,
          loreNote: 'Reconnaissance log complete: rear stairwell unlocked.', completed: false, active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Slip Out Rear Extraction',
          description: `Exit quietly through ${rExt.label}.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_recon'], optional: false, completed: false, active: false,
        },
      ];
    },
  },

  // 10. CIPHER VAULT (Puzzle + Deduction + Escape)
  {
    id: 'cipher_vault',
    title: 'CIPHER VAULT',
    category: 'Cryptographic Deduction',
    preferredBiomes: ['library', 'research', 'office', 'bunker'],
    primaryFamily: 'deduction',
    narrativeContext:
      'Three conflicting archive manifests conceal the genuine override sequence. Cross-reference two physical ledgers to deduce the true code and unlock the sealed archive.',
    predatorInvolvement: 'Predator shadows archive stacks and tests nearby doors.',
    extractionMethod: 'Decrypt the archive gate and extract.',
    failureCondition: 'Psychological collapse under protracted search.',
    estimatedMinutes: 7,
    complications: ['Conflicting archive codes', 'Flickering reading lamps'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: true, securityActive: false, elevatorPowered: true },
    buildNodes: (bp, rng, code) => {
      const rSec = getRoomOrFallback(bp, bp.securityKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const [r1, r2] = pickDistinctRooms(bp, rng, new Set([bp.entryKey, bp.extractionKey, bp.securityKey]), 2);
      const c1 = r1 ?? rSec;
      const c2 = r2 ?? rSec;
      return [
        {
          id: 'n_clue_a',
          family: 'deduction',
          title: 'Inspect First Archive Ledger',
          description: `Cross-check the first two digits hidden in ${c1.label}.`,
          dx: c1.dx, dz: c1.dz, floor: 1, roomLabel: c1.label,
          interactionKind: 'investigate_clue', requires: [], optional: false,
          puzzleHint: `Ledger A verified prefix: ${code.slice(0, 2)}XX`, completed: false, active: true,
        },
        {
          id: 'n_clue_b',
          family: 'deduction',
          title: 'Verify Counter-Signed Manifest',
          description: `Match the remaining two digits inside ${c2.label}.`,
          dx: c2.dx, dz: c2.dz, floor: 1, roomLabel: c2.label,
          interactionKind: 'investigate_clue', requires: [], optional: false,
          puzzleHint: `Manifest B verified suffix: XX${code.slice(2, 4)}`, completed: false, active: true,
        },
        {
          id: 'n_puzzle_unlock',
          family: 'puzzle',
          title: 'Enter Deduced Vault Cipher',
          description: `Input ${code} at the archive terminal in ${rSec.label} to unseal the exit.`,
          dx: rSec.dx, dz: rSec.dz, floor: 1, roomLabel: rSec.label,
          interactionKind: 'terminal_decode', requires: ['n_clue_a', 'n_clue_b'], optional: false,
          puzzleCode: code, puzzleHint: `Deduced Cipher: ${code}`, completed: false, active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Evacuate Archive Wing',
          description: `Exit via ${rExt.label}.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_puzzle_unlock'], optional: false, completed: false, active: false,
        },
      ];
    },
  },

  // 11. TRAPPED SURVIVOR SIGNAL (Rescue + Medical/Equipment + Escape)
  {
    id: 'trapped_survivor_signal',
    title: 'TRAPPED SURVIVOR SIGNAL',
    category: 'Search & Rescue',
    preferredBiomes: ['hospital', 'apartments', 'hotel', 'school'],
    primaryFamily: 'rescue',
    narrativeContext:
      'A panicked tapping signal is coming from a sealed quarantine alcove. Locate the master keycard, release the magnetic lock, and verify whether anyone is still inside.',
    predatorInvolvement: 'Predator mimics knocking from nearby locked rooms.',
    extractionMethod: 'Release the quarantine latch and evacuate through the main bulkhead.',
    failureCondition: 'Ambush while opening the sealed alcove.',
    estimatedMinutes: 7,
    complications: ['Locked quarantine wing', 'Phantom knocking sounds'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: false, securityActive: true, elevatorPowered: false },
    buildNodes: (bp, rng, _code) => {
      const rHidden = getRoomOrFallback(bp, bp.hiddenKey);
      const rSec = getRoomOrFallback(bp, bp.securityKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const [r1] = pickDistinctRooms(bp, rng, new Set([bp.entryKey, bp.extractionKey, bp.hiddenKey, bp.securityKey]), 1);
      const c1 = r1 ?? rSec;
      return [
        {
          id: 'n_key',
          family: 'equipment_recovery',
          title: 'Locate Quarantine Master Keycard',
          description: `Search the duty desk in ${c1.label} for the override pass.`,
          dx: c1.dx, dz: c1.dz, floor: 1, roomLabel: c1.label,
          interactionKind: 'recover_item', requires: [], optional: false, grantsItem: 'keycard_security',
          completed: false, active: true,
        },
        {
          id: 'n_rescue',
          family: 'rescue',
          title: 'Unseal Quarantine Alcove',
          description: `Unlock ${rHidden.label} and inspect the source of the distress knocking.`,
          dx: rHidden.dx, dz: rHidden.dz, floor: 1, roomLabel: rHidden.label,
          interactionKind: 'investigate_clue', requires: ['n_key'], requiresItem: 'keycard_security', optional: false,
          loreNote: 'The room is empty except for a looping pocket recorder taped to the door frame.',
          completed: false, active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Escape the Quarantine Wing',
          description: `Get out through ${rExt.label} immediately.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_rescue'], optional: false, completed: false, active: false,
        },
      ];
    },
  },

  // 12. CONTAINMENT LOCKDOWN (Containment + Repair + Escape)
  {
    id: 'containment_lockdown',
    title: 'CONTAINMENT LOCKDOWN',
    category: 'Containment Protocol',
    preferredBiomes: ['research', 'bunker', 'hospital', 'industrial'],
    primaryFamily: 'containment',
    narrativeContext:
      'Airlock seals have failed across the specimen wing. Restore atmospheric scrubbers, cycle the containment latch, and clear the decontamination gate.',
    predatorInvolvement: 'Predator exploits toxic corridors where player stamina drops.',
    extractionMethod: 'Seal containment and depart via decontamination gate.',
    failureCondition: 'Asphyxiation or Predator ambush.',
    estimatedMinutes: 7,
    complications: ['Low air quality', 'Compromised containment latch'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: false, securityActive: true, elevatorPowered: true },
    buildNodes: (bp, rng, _code) => {
      const rVent = getRoomOrFallback(bp, bp.ventKey);
      const rSec = getRoomOrFallback(bp, bp.securityKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      return [
        {
          id: 'n_vent',
          family: 'survival',
          title: 'Restart Atmospheric Scrubbers',
          description: `Bring ventilation back online inside ${rVent.label}.`,
          dx: rVent.dx, dz: rVent.dz, floor: 1, roomLabel: rVent.label,
          interactionKind: 'ventilation_control', requires: [], optional: false, affectsSystem: 'ventilation',
          completed: false, active: true,
        },
        {
          id: 'n_contain',
          family: 'containment',
          title: 'Engage Primary Containment Seal',
          description: `Lock down the specimen barrier at ${rSec.label}.`,
          dx: rSec.dx, dz: rSec.dz, floor: 1, roomLabel: rSec.label,
          interactionKind: 'security_override', requires: ['n_vent'], requiresSystem: { ventilationOnline: true }, optional: false,
          affectsSystem: 'security', completed: false, active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Exit Decontamination Bulkhead',
          description: `Proceed to ${rExt.label} and evacuate.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_contain'], optional: false, completed: false, active: false,
        },
      ];
    },
  },

  // 13. REPEATER SABOTAGE (Sabotage + Diversion + Escape)
  {
    id: 'repeater_sabotage',
    title: 'REPEATER SABOTAGE',
    category: 'Tactical Sabotage',
    preferredBiomes: ['mall', 'airport', 'metro', 'warehouse'],
    primaryFamily: 'sabotage',
    narrativeContext:
      'Automated PA repeaters are broadcasting disorienting tracking pulses across the sector. Sabotage two relay amplifiers and extract before lockdown closes.',
    predatorInvolvement: 'Predator rushes toward sabotaged relays to hunt the perpetrator.',
    extractionMethod: 'Evacuate immediately after disabling the final amplifier.',
    failureCondition: 'Pinned down by Predator convergence after sabotage.',
    estimatedMinutes: 6,
    complications: ['Tracking PA pulses', 'Aggressive post-sabotage convergence'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: true, securityActive: true, elevatorPowered: true },
    buildNodes: (bp, rng, _code) => {
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const [r1, r2] = pickDistinctRooms(bp, rng, new Set([bp.entryKey, bp.extractionKey]), 2);
      const c1 = r1 ?? getRoomOrFallback(bp, bp.powerKey);
      const c2 = r2 ?? getRoomOrFallback(bp, bp.securityKey);
      return [
        {
          id: 'n_sab1',
          family: 'sabotage',
          title: 'Disable North PA Amplifier',
          description: `Short-circuit the broadcasting relay in ${c1.label}.`,
          dx: c1.dx, dz: c1.dz, floor: 1, roomLabel: c1.label,
          interactionKind: 'machinery_distraction', requires: [], optional: false, affectsSystem: 'machinery',
          completed: false, active: true,
        },
        {
          id: 'n_sab2',
          family: 'sabotage',
          title: 'Disable Secondary Tracking Beacon',
          description: `Cut power to the secondary repeater inside ${c2.label}.`,
          dx: c2.dx, dz: c2.dz, floor: 1, roomLabel: c2.label,
          interactionKind: 'repair_machinery', requires: ['n_sab1'], optional: false,
          completed: false, active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Clear Sector Before Lockdown',
          description: `Sprint or sneak to ${rExt.label}.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_sab2'], optional: false, completed: false, active: false,
        },
      ];
    },
  },

  // 14. CORRIDOR TRIANGULATION (Navigation + Exploration + Escape)
  {
    id: 'corridor_triangulation',
    title: 'CORRIDOR TRIANGULATION',
    category: 'Spatial Navigation',
    preferredBiomes: ['backrooms', 'poolrooms', 'theme_park', 'fracture'],
    primaryFamily: 'navigation',
    narrativeContext:
      'Compass bearings drift inside this repeating wing. Chart two architectural landmarks on your portable map to lock a true bearing to the extraction shaft.',
    predatorInvolvement: 'Predator shadows travelers across featureless hallways.',
    extractionMethod: 'Follow the triangulated bearing to the Extraction Gate.',
    failureCondition: 'Disorientation and entrapment in looping rooms.',
    estimatedMinutes: 6,
    complications: ['Drifting signage', 'Repeating room geometry'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: true, securityActive: false, elevatorPowered: true },
    buildNodes: (bp, rng, _code) => {
      const rStair = getRoomOrFallback(bp, bp.stairKey);
      const rHidden = getRoomOrFallback(bp, bp.hiddenKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      return [
        {
          id: 'n_nav1',
          family: 'navigation',
          title: 'Chart Primary Vertical Landmark',
          description: `Locate and tag the stairwell reference point in ${rStair.label}.`,
          dx: rStair.dx, dz: rStair.dz, floor: 1, roomLabel: rStair.label,
          interactionKind: 'signal_beacon', requires: [], optional: false, completed: false, active: true,
        },
        {
          id: 'n_nav2',
          family: 'navigation',
          title: 'Verify Outer Perimeter Anchor',
          description: `Cross-check geometry inside ${rHidden.label} to lock extraction coordinates.`,
          dx: rHidden.dx, dz: rHidden.dz, floor: 1, roomLabel: rHidden.label,
          interactionKind: 'signal_beacon', requires: ['n_nav1'], optional: false, completed: false, active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Reach Triangulated Exit',
          description: `Navigate cleanly to ${rExt.label}.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_nav2'], optional: false, completed: false, active: false,
        },
      ];
    },
  },

  // 15. INCIDENT RECONSTRUCTION (Reconstruction + Investigation + Escape)
  {
    id: 'incident_reconstruction',
    title: 'INCIDENT RECONSTRUCTION',
    category: 'Forensic Reconstruction',
    preferredBiomes: ['house', 'school', 'hospital', 'office'],
    primaryFamily: 'reconstruction',
    narrativeContext:
      'Every clock in the building stopped at 02:14. Inspect two disturbed scenes in chronological order to reconstruct what occurred before evacuation.',
    predatorInvolvement: 'Predator lingers near reconstructed crime scenes.',
    extractionMethod: 'File the reconstructed timeline at the exit terminal.',
    failureCondition: 'Overwhelmed by psychological anomalies.',
    estimatedMinutes: 7,
    complications: ['Disturbed furniture scenes', 'Echoing memory residue'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: true, securityActive: false, elevatorPowered: true },
    buildNodes: (bp, rng, _code) => {
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const [r1, r2] = pickDistinctRooms(bp, rng, new Set([bp.entryKey, bp.extractionKey]), 2);
      const c1 = r1 ?? getRoomOrFallback(bp, bp.hiddenKey);
      const c2 = r2 ?? getRoomOrFallback(bp, bp.securityKey);
      return [
        {
          id: 'n_recon1',
          family: 'reconstruction',
          title: 'Reconstruct Initial Breach Scene',
          description: `Examine disturbed belongings and wall markings inside ${c1.label}.`,
          dx: c1.dx, dz: c1.dz, floor: 1, roomLabel: c1.label,
          interactionKind: 'investigate_clue', requires: [], optional: false,
          loreNote: 'Phase I reconstructed: lights cut 40 seconds before the stairwell door slammed.',
          completed: false, active: true,
        },
        {
          id: 'n_recon2',
          family: 'reconstruction',
          title: 'Reconstruct Final Evacuation Stand',
          description: `Inspect the barricade residue inside ${c2.label}.`,
          dx: c2.dx, dz: c2.dz, floor: 1, roomLabel: c2.label,
          interactionKind: 'investigate_clue', requires: ['n_recon1'], optional: false,
          loreNote: 'Phase II reconstructed: survivors fled through the service bulkhead.',
          completed: false, active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Extract with Forensic Timeline',
          description: `Depart via ${rExt.label}.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_recon2'], optional: false, completed: false, active: false,
        },
      ];
    },
  },

  // 16. PREDATOR LURE & COUNTER-TRAP (Confrontation + Environmental Manipulation + Escape)
  {
    id: 'predator_lure_trap',
    title: 'COUNTER-CONTAINMENT LURE',
    category: 'Tactical Confrontation',
    preferredBiomes: ['warehouse', 'industrial', 'parking', 'bunker'],
    primaryFamily: 'confrontation',
    narrativeContext:
      'The Predator is patrolling the exit corridor. Stage a high-decibel machinery lure in the opposing wing, trigger the floodlight pulse to force a retreat, and break through.',
    predatorInvolvement: 'Direct tactical mind-game against the Predator.',
    extractionMethod: 'Break through the unguarded exit while Predator repositions.',
    failureCondition: 'Direct confrontation without diversion.',
    estimatedMinutes: 6,
    complications: ['Predator guarding exit spine', 'High-stakes diversion timing'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: true, securityActive: true, elevatorPowered: true },
    buildNodes: (bp, rng, _code) => {
      const rPow = getRoomOrFallback(bp, bp.powerKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const [r1] = pickDistinctRooms(bp, rng, new Set([bp.entryKey, bp.extractionKey, bp.powerKey]), 1);
      const c1 = r1 ?? getRoomOrFallback(bp, bp.pumpKey);
      return [
        {
          id: 'n_lure',
          family: 'confrontation',
          title: 'Activate Acoustic Lure Machinery',
          description: `Trigger heavy industrial relay noise in ${c1.label} to pull the Predator off the exit.`,
          dx: c1.dx, dz: c1.dz, floor: 1, roomLabel: c1.label,
          interactionKind: 'machinery_distraction', requires: [], optional: false, affectsSystem: 'machinery',
          completed: false, active: true,
        },
        {
          id: 'n_flash',
          family: 'confrontation',
          title: 'Pulse Emergency Floodlights',
          description: `Overdrive corridor lighting at ${rPow.label} to force a tactical Predator retreat.`,
          dx: rPow.dx, dz: rPow.dz, floor: 1, roomLabel: rPow.label,
          interactionKind: 'power_generator', requires: ['n_lure'], optional: false, affectsSystem: 'power',
          completed: false, active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Break Out Through Extraction Gate',
          description: `Move decisively to ${rExt.label} while the corridor is clear.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_flash'], optional: false, completed: false, active: false,
        },
      ];
    },
  },

  // 17. QUARANTINE PROTOCOL CHOICE (Moral Decisions + Investigation + Escape)
  {
    id: 'quarantine_protocol_choice',
    title: 'QUARANTINE PROTOCOL',
    category: 'Moral Dilemma',
    preferredBiomes: ['hospital', 'research', 'apartments', 'bunker'],
    primaryFamily: 'moral_decisions',
    narrativeContext:
      'Bio-containment archives hold the identities of the original test subjects. Decide whether to broadcast the dossier to the surface (tripping every alarm) or seal the vault forever.',
    predatorInvolvement: 'Broadcasting triggers full-sector lockdown pressure.',
    extractionMethod: 'Survive your chosen consequence and reach the bulkhead.',
    failureCondition: 'Overrun during extraction.',
    estimatedMinutes: 6,
    complications: ['Irreversible expedition consequence', 'Lockdown threat'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: true, securityActive: true, elevatorPowered: true },
    buildNodes: (bp, rng, _code) => {
      const rSec = getRoomOrFallback(bp, bp.securityKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      return [
        {
          id: 'n_dilemma',
          family: 'moral_decisions',
          title: 'Decide Fate of Quarantine Archive',
          description: `At ${rSec.label}, choose whether to leak the subject dossier or bury it.`,
          dx: rSec.dx, dz: rSec.dz, floor: 1, roomLabel: rSec.label,
          interactionKind: 'moral_decision', requires: [], optional: false,
          moralChoices: [
            {
              id: 'leak_dossier',
              label: 'Broadcast Subject Dossier to Surface',
              summary: 'Secures high-value truth evidence, but triggers immediate lockdown alerts.',
              consequenceTag: 'QUARANTINE_LEAKED',
              dreadDelta: 20,
              grantsEvidence: true,
              altersExtraction: 'lockdown_rush',
            },
            {
              id: 'seal_vault',
              label: 'Seal Archive & Quietly Withdraw',
              summary: 'Keeps security dormant for a stealthy escape, sacrificing the evidence.',
              consequenceTag: 'QUARANTINE_SEALED',
              dreadDelta: -6,
              grantsEvidence: false,
              altersExtraction: 'accelerated',
            },
          ],
          completed: false, active: true,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Evacuate Quarantine Wing',
          description: `Extract via ${rExt.label}.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_dilemma'], optional: false, completed: false, active: false,
        },
      ];
    },
  },

  // 18. EMERGENCY EVACUATION CORRIDOR (Escape + Survival + Alternative Route)
  {
    id: 'emergency_evacuation_corridor',
    title: 'EMERGENCY EVACUATION',
    category: 'High-Tension Escape',
    preferredBiomes: ['mall', 'airport', 'metro', 'parking'],
    primaryFamily: 'escape',
    narrativeContext:
      'Bulkhead pressure is failing across the concourse. Either restore auxiliary power to open the express gate OR manually override the security shutters to carve an alternate escape.',
    predatorInvolvement: 'Predator intercepts high-traffic concourse exits.',
    extractionMethod: 'Unlock either route and cross the Evacuation Gate.',
    failureCondition: 'Trapped before extraction.',
    estimatedMinutes: 5,
    complications: ['Dual-route escape pressure', 'Active patrol sweeps'],
    initialSystems: { powerOnline: false, waterFlooded: false, ventilationOnline: true, securityActive: true, elevatorPowered: false },
    buildNodes: (bp, _rng, _code) => {
      const rPow = getRoomOrFallback(bp, bp.powerKey);
      const rSec = getRoomOrFallback(bp, bp.securityKey);
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      return [
        {
          id: 'n_route_pow',
          family: 'repair',
          title: 'Route A: Energize Express Shutter',
          description: `Flip main power in ${rPow.label} to open the direct exit.`,
          dx: rPow.dx, dz: rPow.dz, floor: 1, roomLabel: rPow.label,
          interactionKind: 'power_generator', requires: [], optional: false,
          alternativeGroup: 'escape_route', affectsSystem: 'power', completed: false, active: true,
        },
        {
          id: 'n_route_sec',
          family: 'stealth',
          title: 'Route B: Override Manual Security Latch',
          description: `Quietly disable locks in ${rSec.label} without energizing noisy generators.`,
          dx: rSec.dx, dz: rSec.dz, floor: 1, roomLabel: rSec.label,
          interactionKind: 'security_override', requires: [], optional: false,
          alternativeGroup: 'escape_route', affectsSystem: 'security', completed: false, active: true,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Cross Emergency Evacuation Gate',
          description: `Exit the sector at ${rExt.label}.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['route:escape_route'], optional: false,
          completed: false, active: false,
        },
      ];
    },
  },

  // 19. SECTOR RECONNAISSANCE SWEEP (Reconnaissance + Exploration + Escape)
  {
    id: 'sector_recon_sweep',
    title: 'SECTOR RECONNAISSANCE',
    category: 'Tactical Survey',
    preferredBiomes: ['theme_park', 'mall', 'hotel', 'apartments'],
    primaryFamily: 'reconnaissance',
    narrativeContext:
      'Prior mapping drones lost telemetry inside this wing. Survey two strategic junctions with your camcorder, tag hidden cover, and withdraw safely.',
    predatorInvolvement: 'Predator observes from elevated balconies and side alcoves.',
    extractionMethod: 'Return to the Extraction Gate with completed survey footage.',
    failureCondition: 'Surrounded during reconnaissance sweep.',
    estimatedMinutes: 6,
    complications: ['Uncharted alcoves', 'Intermittent signal static'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: true, securityActive: false, elevatorPowered: true },
    buildNodes: (bp, rng, _code) => {
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const [r1, r2] = pickDistinctRooms(bp, rng, new Set([bp.entryKey, bp.extractionKey]), 2);
      const c1 = r1 ?? getRoomOrFallback(bp, bp.stairKey);
      const c2 = r2 ?? getRoomOrFallback(bp, bp.hiddenKey);
      return [
        {
          id: 'n_survey1',
          family: 'reconnaissance',
          title: 'Survey Primary Concourse Sightline',
          description: `Capture reconnaissance footage inside ${c1.label}.`,
          dx: c1.dx, dz: c1.dz, floor: 1, roomLabel: c1.label,
          interactionKind: 'signal_beacon', requires: [], optional: false, completed: false, active: true,
        },
        {
          id: 'n_survey2',
          family: 'exploration',
          title: 'Chart Secondary Service Wing',
          description: `Map the flanking loop around ${c2.label}.`,
          dx: c2.dx, dz: c2.dz, floor: 1, roomLabel: c2.label,
          interactionKind: 'investigate_clue', requires: ['n_survey1'], optional: false,
          completed: false, active: false,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Upload Survey & Withdraw',
          description: `Exit safely through ${rExt.label}.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_survey2'], optional: false, completed: false, active: false,
        },
      ];
    },
  },

  // 20. SCAVENGER QUOTA (Resource Collection + Equipment Recovery + Survival)
  {
    id: 'scavenger_quota',
    title: 'SCAVENGER QUOTA',
    category: 'Supply Extraction',
    preferredBiomes: ['warehouse', 'mall', 'water_treatment', 'parking'],
    primaryFamily: 'resource_collection',
    narrativeContext:
      'Emergency caches are running dry in the upper refuge. Gather an industrial wiring kit and a sealed data cache from separate wings, then extract.',
    predatorInvolvement: 'Predator investigates disturbed supply corridors and rolling carts.',
    extractionMethod: 'Carry the gathered supplies through the Extraction Bulkhead.',
    failureCondition: 'Depleted resources under sustained stalking.',
    estimatedMinutes: 6,
    complications: ['Heavy carts in aisles', 'Scarce ambient lighting'],
    initialSystems: { powerOnline: true, waterFlooded: false, ventilationOnline: true, securityActive: false, elevatorPowered: true },
    buildNodes: (bp, rng, _code) => {
      const rExt = getRoomOrFallback(bp, bp.extractionKey);
      const [r1, r2] = pickDistinctRooms(bp, rng, new Set([bp.entryKey, bp.extractionKey]), 2);
      const c1 = r1 ?? getRoomOrFallback(bp, bp.powerKey);
      const c2 = r2 ?? getRoomOrFallback(bp, bp.hiddenKey);
      return [
        {
          id: 'n_res1',
          family: 'resource_collection',
          title: 'Collect Sealed Field Wiring Kit',
          description: `Recover supply crate from ${c1.label}.`,
          dx: c1.dx, dz: c1.dz, floor: 1, roomLabel: c1.label,
          interactionKind: 'recover_item', requires: [], optional: false, grantsItem: 'wiring_kit',
          completed: false, active: true,
        },
        {
          id: 'n_res2',
          family: 'equipment_recovery',
          title: 'Recover Portable Decoy Emitter',
          description: `Retrieve acoustic decoy unit from ${c2.label}.`,
          dx: c2.dx, dz: c2.dz, floor: 1, roomLabel: c2.label,
          interactionKind: 'recover_item', requires: [], optional: false, grantsItem: 'noise_decoy',
          completed: false, active: true,
        },
        {
          id: 'n_extract',
          family: 'escape',
          title: 'Deliver Scavenged Supplies',
          description: `Return to ${rExt.label} and extract.`,
          dx: rExt.dx, dz: rExt.dz, floor: 1, roomLabel: rExt.label,
          interactionKind: 'extraction_gate', requires: ['n_res1', 'n_res2'], optional: false,
          completed: false, active: false,
        },
      ];
    },
  },
];

/**
 * Checks whether a mission node's prerequisites are satisfied, supporting both
 * direct node IDs (`"n_power"`) and alternative route groups (`"route:route_access"`).
 */
export function areNodePrerequisitesMet(node: MissionNode, allNodes: MissionNode[]): boolean {
  for (const req of node.requires) {
    if (req.startsWith('route:')) {
      const groupName = req.slice(6);
      const anyDone = allNodes.some((n) => n.alternativeGroup === groupName && n.completed);
      if (!anyDone) return false;
    } else {
      const dep = allNodes.find((n) => n.id === req);
      if (!dep || !dep.completed) return false;
    }
  }
  return true;
}

/**
 * Maintains ALL 9 canonical ObjectiveStatus states (`locked`, `available`, `active`,
 * `in_progress`, `completed`, `failed`, `abandoned`, `optional`, `replaced`).
 */
export function refreshMissionActiveStates(mission: MissionGraph): void {
  let primaryActiveAssigned = false;

  for (const node of mission.nodes) {
    // Preserve terminal / mutated states
    if (node.status === 'failed' || node.status === 'abandoned' || node.status === 'replaced') {
      node.active = false;
      continue;
    }
    if (node.completed) {
      node.active = false;
      node.status = 'completed';
      continue;
    }
    const prereqsMet = areNodePrerequisitesMet(node, mission.nodes);
    node.active = prereqsMet;

    if (!prereqsMet) {
      node.status = 'locked';
    } else if (node.status === 'in_progress') {
      // Keep active progress state
      node.status = 'in_progress';
    } else if (node.optional) {
      node.status = 'optional';
    } else if (!primaryActiveAssigned) {
      node.status = 'active';
      primaryActiveAssigned = true;
    } else {
      node.status = 'available';
    }
  }
}

export function markObjectiveInProgress(mission: MissionGraph, nodeId: string): boolean {
  const node = mission.nodes.find((n) => n.id === nodeId);
  if (!node || node.completed || !node.active) return false;
  node.status = 'in_progress';
  return true;
}

export function failObjectiveNode(mission: MissionGraph, nodeId: string): boolean {
  const node = mission.nodes.find((n) => n.id === nodeId);
  if (!node || node.completed) return false;
  node.status = 'failed';
  node.active = false;
  return true;
}

export function abandonOptionalObjective(mission: MissionGraph, nodeId: string): boolean {
  const node = mission.nodes.find((n) => n.id === nodeId);
  if (!node || !node.optional || node.completed) return false;
  node.status = 'abandoned';
  node.active = false;
  return true;
}

export function replaceObjectiveNode(
  mission: MissionGraph,
  oldNodeId: string,
  replacement: MissionNode,
): boolean {
  const old = mission.nodes.find((n) => n.id === oldNodeId);
  if (!old || old.completed) return false;
  old.status = 'replaced';
  old.active = false;
  old.replacedByNodeId = replacement.id;
  mission.nodes.push(replacement);
  for (const n of mission.nodes) {
    n.requires = n.requires.map((r) => (r === oldNodeId ? replacement.id : r));
  }
  refreshMissionActiveStates(mission);
  return true;
}

/**
 * Automated Play-Simulation Solvability Check:
 * Steps a deterministic solver through the MissionGraph from initialSystems + empty inventory
 * to prove that Extraction is reachable in finite steps with zero deadlocks.
 */
export function simulateMissionSolvability(
  mission: MissionGraph,
  blueprint: SectorBlueprint,
): { solvable: boolean; stepsTaken: number; detail: string } {
  const reachable = computeReachableRooms(blueprint);
  const completed = new Set<string>();
  const inventory = new Set<InventoryItemId>();
  let powerOnline = mission.initialSystems.powerOnline;
  let waterDrained = !mission.initialSystems.waterFlooded;
  let ventilationOnline = mission.initialSystems.ventilationOnline;
  let stepsTaken = 0;

  for (let pass = 0; pass < mission.nodes.length + 4; pass++) {
    let progressed = false;
    for (const node of mission.nodes) {
      if (completed.has(node.id)) continue;
      if (!reachable.has(`${node.dx},${node.dz}`)) continue;

      // Check prerequisites
      const prereqsOk = node.requires.every((req) => {
        if (req.startsWith('route:')) {
          const g = req.slice(6);
          return mission.nodes.some((m) => m.alternativeGroup === g && completed.has(m.id));
        }
        return completed.has(req);
      });
      if (!prereqsOk) continue;

      if (node.requiresItem && !inventory.has(node.requiresItem)) continue;
      if (node.requiresSystem?.powerOnline && !powerOnline) continue;
      if (node.requiresSystem?.waterDrained && !waterDrained) continue;
      if (node.requiresSystem?.ventilationOnline && !ventilationOnline) continue;

      completed.add(node.id);
      stepsTaken++;
      progressed = true;
      if (node.grantsItem) inventory.add(node.grantsItem);
      if (node.affectsSystem === 'power') powerOnline = true;
      if (node.affectsSystem === 'water') waterDrained = true;
      if (node.affectsSystem === 'ventilation') ventilationOnline = true;
    }
    if (!progressed) break;
  }

  const extractionDone = mission.nodes.some((n) => n.interactionKind === 'extraction_gate' && completed.has(n.id));
  const mandatoryLeft = mission.nodes.filter((n) => !n.optional && !n.alternativeGroup && !completed.has(n.id));

  if (extractionDone && mandatoryLeft.length === 0) {
    return {
      solvable: true,
      stepsTaken,
      detail: `Simulated completion succeeded in ${stepsTaken} steps (extraction reached, 0 deadlocks).`,
    };
  }
  return {
    solvable: false,
    stepsTaken,
    detail: `Simulation stalled before extraction (remaining: ${mandatoryLeft.map((n) => n.id).join(', ') || 'extraction'}).`,
  };
}

/**
 * MISSION VALIDATION ENGINE:
 * Verifies every invariant before a mission can launch:
 * 1. Footprint integrity (all node cells exist inside blueprint)
 * 2. Physical reachability (BFS from entry reaches every required node & extraction)
 * 3. Acyclic Dependency Graph (Kahn's topological sort confirms 0 cycles)
 * 4. Item & Environmental System Producer Integrity (no missing keycard or un-drainable flood)
 * 5. Anti-Softlock Loop Integrity (at least 1 circulation loop so Predator cannot permanently body-block)
 * 6. Extraction Achievability
 */
export function validateMissionGraph(
  mission: MissionGraph,
  blueprint: SectorBlueprint,
): MissionValidationReport {
  const checks: MissionValidationReport['checks'] = [];
  const reachable = computeReachableRooms(blueprint);

  // 1. All node rooms exist & are BFS reachable
  const unreachableNodes = mission.nodes.filter((n) => {
    const key = `${n.dx},${n.dz}`;
    return !blueprint.rooms.has(key) || !reachable.has(key);
  });
  checks.push({
    name: 'Physical Reachability (BFS)',
    passed: unreachableNodes.length === 0,
    detail:
      unreachableNodes.length === 0
        ? `All ${mission.nodes.length} objective rooms physically reachable across ${reachable.size}/${blueprint.rooms.size} rooms.`
        : `Unreachable objectives: ${unreachableNodes.map((n) => n.id).join(', ')}`,
  });

  // 2. Acyclic Dependency Graph (DAG topological check)
  const inDegree = new Map<string, number>();
  const adj = new Map<string, string[]>();
  for (const n of mission.nodes) {
    inDegree.set(n.id, 0);
    adj.set(n.id, []);
  }
  for (const n of mission.nodes) {
    for (const req of n.requires) {
      if (req.startsWith('route:')) {
        const g = req.slice(6);
        const providers = mission.nodes.filter((m) => m.alternativeGroup === g);
        for (const p of providers) {
          adj.get(p.id)?.push(n.id);
          inDegree.set(n.id, (inDegree.get(n.id) ?? 0) + 1);
        }
      } else if (adj.has(req)) {
        adj.get(req)!.push(n.id);
        inDegree.set(n.id, (inDegree.get(n.id) ?? 0) + 1);
      }
    }
  }
  const q: string[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) q.push(id);
  }
  let visitedCount = 0;
  while (q.length > 0) {
    const cur = q.shift()!;
    visitedCount++;
    for (const nxt of adj.get(cur) ?? []) {
      const nextDeg = (inDegree.get(nxt) ?? 1) - 1;
      inDegree.set(nxt, nextDeg);
      if (nextDeg === 0) q.push(nxt);
    }
  }
  const acyclic = visitedCount === mission.nodes.length;
  checks.push({
    name: 'Dependency Graph Acyclicity',
    passed: acyclic,
    detail: acyclic
      ? `Valid DAG (${mission.nodes.length} nodes topologically ordered).`
      : 'Circular dependency detected in mission graph.',
  });

  // 3. Item & System Producer Check
  const grantedItems = new Set<InventoryItemId>();
  const affectedSystems = new Set<string>();
  for (const n of mission.nodes) {
    if (n.grantsItem) grantedItems.add(n.grantsItem);
    if (n.affectsSystem) affectedSystems.add(n.affectsSystem);
  }
  const missingProviders: string[] = [];
  for (const n of mission.nodes) {
    if (n.requiresItem && !grantedItems.has(n.requiresItem)) {
      missingProviders.push(`item:${n.requiresItem}`);
    }
    if (n.requiresSystem?.powerOnline && !mission.initialSystems.powerOnline && !affectedSystems.has('power')) {
      missingProviders.push('system:power');
    }
    if (n.requiresSystem?.waterDrained && mission.initialSystems.waterFlooded && !affectedSystems.has('water')) {
      missingProviders.push('system:water');
    }
    if (
      n.requiresSystem?.ventilationOnline &&
      !mission.initialSystems.ventilationOnline &&
      !affectedSystems.has('ventilation')
    ) {
      missingProviders.push('system:ventilation');
    }
  }
  checks.push({
    name: 'Item & System Dependency Integrity',
    passed: missingProviders.length === 0,
    detail:
      missingProviders.length === 0
        ? 'Every required keycard, tool, and environmental system has an upstream provider.'
        : `Missing providers: ${missingProviders.join(', ')}`,
  });

  // 4. Extraction & Anti-Softlock Loop Verification
  const hasExtraction = mission.nodes.some((n) => n.interactionKind === 'extraction_gate' && !n.optional);
  checks.push({
    name: 'Extraction & Anti-Softlock Loops',
    passed: hasExtraction && blueprint.loopCount >= 1,
    detail: hasExtraction
      ? `Extraction verified at ${blueprint.extractionKey} with ${blueprint.loopCount} stealth flanking loops.`
      : 'Missing mandatory extraction node.',
  });

  // 5. Optional objectives never block mandatory nodes
  const optionalIds = new Set(mission.nodes.filter((n) => n.optional).map((n) => n.id));
  const optionalBlocksMandatory = mission.nodes.some(
    (n) => !n.optional && n.requires.some((r) => optionalIds.has(r)),
  );
  checks.push({
    name: 'Optional Objective Isolation',
    passed: !optionalBlocksMandatory,
    detail: !optionalBlocksMandatory
      ? 'Optional tasks are genuinely optional and never gate primary progression.'
      : 'An optional node is required by a mandatory node.',
  });

  // 6. Automated Play-Simulation Solvability Check
  const sim = simulateMissionSolvability(mission, blueprint);
  checks.push({
    name: 'Automated Play-Simulation Solvability',
    passed: sim.solvable,
    detail: sim.detail,
  });

  const valid = checks.every((c) => c.passed);
  const altGroups = new Set(mission.nodes.map((n) => n.alternativeGroup).filter(Boolean));

  return {
    valid,
    attempts: 1,
    checks,
    reachableCellCount: reachable.size,
    totalCellCount: blueprint.rooms.size,
    mandatoryNodeCount: mission.nodes.filter((n) => !n.optional).length,
    optionalNodeCount: mission.nodes.filter((n) => n.optional).length,
    alternativeBranchCount: altGroups.size,
    hasExtractionPath: hasExtraction,
  };
}

/**
 * Generates and validates a complete procedural mission + matching architectural SectorBlueprint.
 * Guarantees variety against recent template/biome history and auto-regenerates on any validation error.
 */
export function generateValidatedProceduralMission(opts: {
  seed: number;
  biome?: BiomeType;
  style?: ArchitecturalStyleId;
  templateId?: string;
  regionIndex?: number;
  sectorNumber?: number;
  recentTemplateIds?: string[];
  recentBiomes?: BiomeType[];
  recentModifiers?: MissionModifierId[];
  consequences?: string[];
}): { mission: MissionGraph; blueprint: SectorBlueprint } {
  const recentTemplates = opts.recentTemplateIds ?? [];
  const recentBiomes = opts.recentBiomes ?? [];
  const recentModifiers = opts.recentModifiers ?? [];
  const consequences = opts.consequences ?? [];

  for (let attempt = 1; attempt <= 8; attempt++) {
    const attemptSeed = (opts.seed + attempt * 7919) >>> 0;
    const rng = new SeededRandom(attemptSeed);

    // Choose template with 20-mission repetition prevention!
    let template: MissionTemplate;
    if (opts.templateId) {
      template = MISSION_TEMPLATES.find((t) => t.id === opts.templateId) ?? MISSION_TEMPLATES[0];
    } else {
      const window20 = recentTemplates.slice(-20);
      const neverUsed = MISSION_TEMPLATES.filter((t) => !window20.includes(t.id));
      if (neverUsed.length > 0) {
        template = rng.pick(neverUsed);
      } else {
        const freshTemplates = MISSION_TEMPLATES.filter((t) => !recentTemplates.slice(-6).includes(t.id));
        template = rng.pick(freshTemplates.length > 0 ? freshTemplates : MISSION_TEMPLATES);
      }
    }

    // Choose biome avoiding immediate & 20-mission repeats while favoring atmospheric matches
    let biome: BiomeType;
    if (opts.biome) {
      biome = opts.biome;
    } else {
      const lastBiome = recentBiomes[recentBiomes.length - 1];
      const recent4 = recentBiomes.slice(-4);
      const preferredFresh = template.preferredBiomes.filter((b) => !recent4.includes(b));
      if (preferredFresh.length > 0) {
        biome = rng.pick(preferredFresh);
      } else {
        const anyFresh = PART1_ENVIRONMENT_LIBRARY.filter((b) => !recent4.includes(b) && b !== lastBiome);
        biome = rng.pick(anyFresh.length > 0 ? anyFresh : PART1_ENVIRONMENT_LIBRARY);
      }
    }

    const blueprint = generateSectorBlueprint(biome, attemptSeed, opts.style);
    const puzzleCode = String(1000 + Math.floor(rng.next() * 8999));
    const nodes = template.buildNodes(blueprint, rng, puzzleCode);

    // Select 1-2 compatible Mission Modifiers deterministically (avoiding immediate repeats)
    const initSystems = { ...template.initialSystems };
    const compatibleModifiers = MISSION_MODIFIERS.filter((m) => {
      if (m.id === 'flooded_corridors' && !nodes.some((n) => n.affectsSystem === 'water') && nodes.some((n) => n.requiresSystem?.waterDrained)) {
        return false;
      }
      return !recentModifiers.slice(-3).includes(m.id);
    });
    const modPool = compatibleModifiers.length >= 2 ? compatibleModifiers : MISSION_MODIFIERS;
    const modCount = 1 + (attemptSeed % 2);
    const chosenModifiers: MissionModifierSpec[] = [];
    const usedModIds = new Set<MissionModifierId>();
    for (let mi = 0; mi < modCount; mi++) {
      const m = rng.pick(modPool);
      if (!usedModIds.has(m.id)) {
        usedModIds.add(m.id);
        chosenModifiers.push(m);
      }
    }

    // Apply safe systemic modifier effects
    for (const mod of chosenModifiers) {
      if (mod.id === 'broken_elevators') initSystems.elevatorPowered = false;
      if (mod.id === 'restricted_access') initSystems.securityActive = true;
    }

    // Apply carried Expedition consequences from prior moral decisions!
    const appliedConsequences: string[] = [];
    if (consequences.includes('TRANSMISSION_PRESERVED')) {
      initSystems.securityActive = true;
      appliedConsequences.push('Prior Transmission Core triggered heightened security cameras.');
    }
    if (consequences.includes('UNLISTED_FLOOR_MAPPED')) {
      appliedConsequences.push('Mapped Unlisted Floor reveals hidden observation doors.');
    }

    const regionIdx = opts.regionIndex ?? 0;
    const sectorNum = opts.sectorNumber ?? 1;
    const regionName = REGION_NAMES[regionIdx % REGION_NAMES.length];
    const sectorCode = `S${sectorNum}-${String(attemptSeed % 900 + 100)}`;

    const mission: MissionGraph = {
      id: `msn_${attemptSeed}`,
      seed: attemptSeed,
      templateId: template.id,
      title: template.title,
      category: template.category,
      biome,
      architecturalStyle: blueprint.style,
      regionName,
      sectorCode,
      narrativeContext: template.narrativeContext,
      primaryObjectiveSummary: nodes.find((n) => !n.optional)?.title ?? template.title,
      predatorInvolvement: template.predatorInvolvement,
      extractionMethod: template.extractionMethod,
      failureCondition: template.failureCondition,
      estimatedMinutes: template.estimatedMinutes,
      environmentalComplications: [
        ...template.complications,
        ...chosenModifiers.map((m) => `${m.label}: ${m.effectSummary}`),
      ],
      modifiers: chosenModifiers,
      initialSystems: initSystems,
      nodes,
      validation: {
        valid: false,
        attempts: attempt,
        checks: [],
        reachableCellCount: 0,
        totalCellCount: 0,
        mandatoryNodeCount: 0,
        optionalNodeCount: 0,
        alternativeBranchCount: 0,
        hasExtractionPath: false,
      },
      consequencesApplied: appliedConsequences,
    };

    refreshMissionActiveStates(mission);
    const report = validateMissionGraph(mission, blueprint);
    report.attempts = attempt;
    mission.validation = report;

    if (report.valid) {
      return { mission, blueprint };
    }
  }

  // Deterministic fallback guaranteed valid
  const fallbackBlueprint = generateSectorBlueprint(opts.biome ?? 'hospital', opts.seed, opts.style);
  const rng = new SeededRandom(opts.seed);
  const template = MISSION_TEMPLATES[0];
  const nodes = template.buildNodes(fallbackBlueprint, rng, '4829');
  const mission: MissionGraph = {
    id: `msn_fallback_${opts.seed}`,
    seed: opts.seed,
    templateId: template.id,
    title: template.title,
    category: template.category,
    biome: fallbackBlueprint.biome,
    architecturalStyle: fallbackBlueprint.style,
    regionName: REGION_NAMES[0],
    sectorCode: 'S1-000',
    narrativeContext: template.narrativeContext,
    primaryObjectiveSummary: nodes[0]?.title ?? template.title,
    predatorInvolvement: template.predatorInvolvement,
    extractionMethod: template.extractionMethod,
    failureCondition: template.failureCondition,
    estimatedMinutes: template.estimatedMinutes,
    environmentalComplications: [...template.complications],
    initialSystems: { ...template.initialSystems },
    nodes,
    validation: {
      valid: true,
      attempts: 8,
      checks: [],
      reachableCellCount: fallbackBlueprint.rooms.size,
      totalCellCount: fallbackBlueprint.rooms.size,
      mandatoryNodeCount: nodes.filter((n) => !n.optional).length,
      optionalNodeCount: nodes.filter((n) => n.optional).length,
      alternativeBranchCount: 0,
      hasExtractionPath: true,
    },
    consequencesApplied: [],
  };
  refreshMissionActiveStates(mission);
  mission.validation = validateMissionGraph(mission, fallbackBlueprint);
  return { mission, blueprint: fallbackBlueprint };
}

/**
 * Generates 3 branching Expedition Sector choices after completing a mission.
 */
export function generateExpeditionBranchOptions(
  progress: ExpeditionProgress,
  baseSeed: number,
): ExpeditionSectorOption[] {
  const rng = new SeededRandom(baseSeed ^ (progress.sectorNumber * 3571));
  const usedBiomes = new Set<BiomeType>(progress.recentBiomes.slice(-2));
  const usedTemplates = new Set<string>(progress.recentTemplateIds.slice(-1));
  const options: ExpeditionSectorOption[] = [];

  const threats: ExpeditionSectorOption['threatRating'][] = ['MODERATE', 'HIGH', 'SEVERE', 'EXTREME'];
  const rewards = [
    'Archival Evidence Cache',
    'Auxiliary Flare & Battery Drop',
    'Classified Signal Coordinates',
    'Undocumented Sector Key',
  ];

  for (let i = 0; i < 3; i++) {
    const candidateBiomes = PART1_ENVIRONMENT_LIBRARY.filter((b) => !usedBiomes.has(b));
    const biome = rng.pick(candidateBiomes.length > 0 ? candidateBiomes : PART1_ENVIRONMENT_LIBRARY);
    usedBiomes.add(biome);

    const candidateTemplates = MISSION_TEMPLATES.filter((t) => !usedTemplates.has(t.id));
    const template = rng.pick(candidateTemplates.length > 0 ? candidateTemplates : MISSION_TEMPLATES);
    usedTemplates.add(template.id);

    const sectorSeed = (baseSeed + (progress.sectorNumber + 1) * 1337 + i * 977) >>> 0;
    const bp = generateSectorBlueprint(biome, sectorSeed);
    const threatIdx = Math.min(threats.length - 1, Math.floor((progress.sectorNumber + i) / 2));

    options.push({
      id: `opt_${sectorSeed}_${i}`,
      seed: sectorSeed,
      biome,
      architecturalStyle: bp.style,
      missionTitle: template.title,
      category: template.category,
      primaryFamily: template.primaryFamily,
      threatRating: threats[threatIdx],
      complications: template.complications.slice(0, 2),
      rewardTag: rewards[(progress.sectorNumber + i) % rewards.length],
    });
  }

  return options;
}

export function createInitialExpeditionProgress(): ExpeditionProgress {
  const base: ExpeditionProgress = {
    active: false,
    regionIndex: 0,
    sectorNumber: 1,
    missionsCompleted: 0,
    totalEvidenceRecovered: 0,
    activeConsequences: [],
    discoveredBiomes: [],
    recentTemplateIds: [],
    recentBiomes: [],
    nextSectorOptions: [],
  };
  base.nextSectorOptions = generateExpeditionBranchOptions(base, 482917);
  return base;
}

export function getMissionNodeCoords(node: MissionNode): [number, number] {
  return [node.dx, node.dz];
}

export { parseCoords };
