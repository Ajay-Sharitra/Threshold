import * as THREE from 'three';

export type BiomeType =
  | 'backrooms'
  | 'poolrooms'
  | 'school'
  | 'arcade'
  | 'library'
  | 'playrooms'
  | 'supermarket'
  | 'mall'
  | 'emerald'
  | 'house'
  | 'neural'
  // THRESHOLD: ULTIMATE EVOLUTION — 10 New Architectural Environments
  | 'hospital'
  | 'metro'
  | 'airport'
  | 'industrial'
  | 'hotel'
  | 'bunker'
  | 'office'
  | 'cavern'
  | 'apartments'
  | 'fracture'
  // THRESHOLD APOCALYPSE — PART 1 Complete 20+ Architectural Environment Library
  | 'research'
  | 'parking'
  | 'water_treatment'
  | 'warehouse'
  | 'theme_park';

export type ArchitecturalStyleId =
  | 'brutalist'
  | 'institutional'
  | 'industrial'
  | 'modernist'
  | 'soviet'
  | 'art_deco'
  | 'retro_commercial'
  | 'decaying_residential'
  | 'subterranean'
  | 'surreal_impossible';

export type ObjectiveFamily =
  | 'investigation'
  | 'exploration'
  | 'recovery'
  | 'repair'
  | 'stealth'
  | 'survival'
  | 'escape'
  | 'puzzle'
  | 'deduction'
  | 'environmental_manipulation'
  | 'resource_collection'
  | 'equipment_recovery'
  | 'reconnaissance'
  | 'containment'
  | 'rescue'
  | 'sabotage'
  | 'navigation'
  | 'reconstruction'
  | 'confrontation'
  | 'moral_decisions'
  // Legacy Part 1 family aliases preserved for full backwards compatibility
  | 'narrative_moral'
  | 'signal_triangulation'
  | 'containment_protocol'
  | 'data_extraction'
  | 'sabotage_disruption'
  | 'structural_stabilization'
  | 'evacuation_routing';

export type ObjectiveStatus =
  | 'locked'
  | 'available'
  | 'active'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'abandoned'
  | 'optional'
  | 'replaced';

export type MissionModifierId =
  | 'unreliable_electricity'
  | 'flooded_corridors'
  | 'missing_equipment'
  | 'restricted_access'
  | 'false_navigation'
  | 'unexpected_lockdown'
  | 'changing_architecture'
  | 'limited_supplies'
  | 'increased_noise'
  | 'unusual_predator_activity'
  | 'broken_elevators'
  | 'damaged_communication'
  | 'unstable_lighting'
  | 'blocked_passages'
  | 'alternative_extraction';

export interface MissionModifierSpec {
  id: MissionModifierId;
  label: string;
  effectSummary: string;
  severity: 'low' | 'moderate' | 'high' | 'extreme';
}

export type InventoryItemId =
  | 'keycard_security'
  | 'keycard_master'
  | 'repair_toolkit'
  | 'wiring_kit'
  | 'fuse_cartridge'
  | 'comms_transceiver'
  | 'classified_drive'
  | 'data_drive'
  | 'access_note'
  | 'noise_decoy'
  | 'chem_flare'
  | 'med_oxygen_kit'
  | 'flash_lure'
  | 'bypass_charge';

export interface InventorySlotItem {
  id: InventoryItemId;
  itemId?: InventoryItemId | 'flashlight_unit' | 'microcassette_deck';
  name: string;
  category: 'tactical' | 'equipment' | 'consumable' | 'key' | 'key_item' | 'tool' | 'crafted';
  quantity: number;
  conditionPct: number; // 0..100
  description: string;
  equipped?: boolean;
  usable: boolean;
  droppable: boolean;
  combinableWith?: InventoryItemId[];
}

export interface InventoryState {
  keyItems: InventoryItemId[];
  noiseDecoys: number;
  chemFlares: number;
  medKits: number;
  decodedCodes: string[];
  flashLures?: number;
  bypassCharges?: number;
  equippedTool?:
    | 'flashlight'
    | 'noise_decoy'
    | 'chem_flare'
    | 'med_oxygen_kit'
    | 'decoy'
    | 'flare'
    | 'medkit'
    | 'flash_lure'
    | 'bypass_charge';
  items?: InventorySlotItem[];
}

export interface MoralChoiceOption {
  id: string;
  label: string;
  summary: string;
  consequenceTag: string;
  dreadDelta: number;
  grantsEvidence: boolean;
  altersExtraction: 'standard' | 'accelerated' | 'lockdown_rush';
}

export interface MissionNode {
  id: string;
  family: ObjectiveFamily;
  title: string;
  description: string;
  dx: number;
  dz: number;
  floor: number;
  roomLabel: string;
  interactionKind:
    | 'terminal_decode'
    | 'recover_item'
    | 'repair_machinery'
    | 'power_generator'
    | 'water_pump'
    | 'ventilation_control'
    | 'security_override'
    | 'investigate_clue'
    | 'stealth_checkpoint'
    | 'survival_holdout'
    | 'moral_decision'
    | 'signal_beacon'
    | 'machinery_distraction'
    | 'extraction_gate';
  requires: string[];
  optional: boolean;
  alternativeGroup?: string;
  requiresItem?: InventoryItemId;
  grantsItem?: InventoryItemId;
  requiresSystem?: {
    powerOnline?: boolean;
    waterDrained?: boolean;
    ventilationOnline?: boolean;
    securityDisabled?: boolean;
  };
  affectsSystem?: 'power' | 'water' | 'ventilation' | 'security' | 'machinery';
  puzzleCode?: string;
  puzzleHint?: string;
  timedDurationSec?: number;
  timedRemainingSec?: number;
  moralChoices?: [MoralChoiceOption, MoralChoiceOption];
  selectedMoralChoiceId?: string;
  completed: boolean;
  active: boolean;
  failed?: boolean;
  /** Part 2 of 3: Explicit 9-state modular objective lifecycle */
  status?: ObjectiveStatus;
  /** Alternative completion hint (e.g., stealth bypass, deduction, physical manipulation) */
  alternativeMethodHint?: string;
  /** Replaced-by node ID when a mission complication dynamically swaps an objective */
  replacedByNodeId?: string;
  loreNote?: string;
}

export interface MissionValidationReport {
  valid: boolean;
  attempts: number;
  checks: Array<{
    name: string;
    passed: boolean;
    detail: string;
  }>;
  reachableCellCount: number;
  totalCellCount: number;
  mandatoryNodeCount: number;
  optionalNodeCount: number;
  alternativeBranchCount: number;
  hasExtractionPath: boolean;
}

export interface MissionGraph {
  id: string;
  seed: number;
  templateId: string;
  title: string;
  category: string;
  biome: BiomeType;
  architecturalStyle: ArchitecturalStyleId;
  regionName: string;
  sectorCode: string;
  narrativeContext: string;
  primaryObjectiveSummary: string;
  predatorInvolvement: string;
  extractionMethod: string;
  failureCondition: string;
  estimatedMinutes: number;
  environmentalComplications: string[];
  initialSystems: {
    powerOnline: boolean;
    waterFlooded: boolean;
    ventilationOnline: boolean;
    securityActive: boolean;
    elevatorPowered: boolean;
  };
  nodes: MissionNode[];
  validation: MissionValidationReport;
  consequencesApplied: string[];
  /** Part 2 of 3: Procedural mission modifiers, required gear & possible outcomes */
  modifiers?: MissionModifierSpec[];
  requiredEquipment?: InventoryItemId[];
  possibleOutcomes?: string[];
  sideMissionAvailable?: boolean;
}

export interface EnvironmentSystemSnapshot {
  powerOnline: boolean;
  emergencyLighting: boolean;
  waterFlooded: boolean;
  waterLevelM: number; // 0.0 = drained, 0.95 = deep flooded
  pumpsRunning: boolean;
  ventilationOnline: boolean;
  airQualityPct: number; // 0..100
  securityActive: boolean;
  camerasAlerted: boolean;
  elevatorPowered: boolean;
  machineryDistractionSec: number;
  barricadesActive: number;
}

export interface ExpeditionSectorOption {
  id: string;
  seed: number;
  biome: BiomeType;
  architecturalStyle: ArchitecturalStyleId;
  missionTitle: string;
  category: string;
  primaryFamily: ObjectiveFamily;
  threatRating: 'MODERATE' | 'HIGH' | 'SEVERE' | 'EXTREME';
  complications: string[];
  rewardTag: string;
}

export interface ExpeditionProgress {
  active: boolean;
  regionIndex: number;
  sectorNumber: number;
  missionsCompleted: number;
  totalEvidenceRecovered: number;
  activeConsequences: string[];
  discoveredBiomes: BiomeType[];
  recentTemplateIds: string[];
  recentBiomes: BiomeType[];
  nextSectorOptions: ExpeditionSectorOption[];
}

export type BiomePreference = 'seamless' | BiomeType;
export type VhsPreset = 'cinematic' | '1996' | 'degraded';
export type MonsterMode = 'stalking' | 'distant' | 'off';
export type AiEvolutionPhase = 0 | 1 | 2 | 3;
export type AiDifficulty = 'forgiving' | 'adaptive' | 'relentless' | 'nightmare';

export type GameModeId =
  | 'campaign'
  | 'god_endless'
  | 'sandbox'
  | 'nightmare_survival'
  | 'expedition'
  | 'investigation'
  | 'containment'
  | 'infinite_descent'
  | 'nightmare_contracts'
  | 'observer'
  | 'daily_nightmare'
  | 'custom_nightmare';

export type MenuBackdropId =
  | 'security_room'
  | 'empty_mall'
  | 'research_corridor'
  | 'hotel_reception'
  | 'institutional_hallway';

export interface LoadingStageItem {
  id: string;
  label: string;
  status: 'pending' | 'active' | 'done';
  detail?: string;
}

export interface LoadingStageSnapshot {
  active: boolean;
  title: string;
  subtitle?: string;
  biomeLabel?: string;
  seed?: number;
  progressPct: number;
  stages: LoadingStageItem[];
}

export type PredatorFsmState =
  | 'DORMANT'
  | 'OBSERVING'
  | 'INVESTIGATING'
  | 'PATROLLING'
  | 'SHADOWING'
  | 'STALKING'
  | 'MISDIRECTING'
  | 'SEARCHING'
  | 'GUARDING'
  | 'HUNTING'
  | 'AMBUSHING'
  | 'RETREATING'
  | 'REPOSITIONING'
  | 'ADAPTING'
  | 'RECOVERING';

export type AiPersonalityId =
  | 'watcher'
  | 'hunter'
  | 'manipulator'
  | 'trapper'
  | 'mimic'
  | 'architect'
  | 'opportunist'
  | 'patient'
  | 'territorial'
  | 'stalker'
  | 'adaptive'
  | 'predator_prime';

export type PredatorAnimationState =
  | 'dormant'
  | 'idle'
  | 'observing'
  | 'turning'
  | 'listening'
  | 'walking'
  | 'running'
  | 'stalking'
  | 'searching'
  | 'inspecting'
  | 'opening_door'
  | 'investigating'
  | 'hunting'
  | 'attacking'
  | 'retreating'
  | 'recovering'
  | 'interacting';

export type UncertaintyClassification =
  | 'CONFIRMED_SIGHTING'
  | 'SUSPECTED_PRESENCE'
  | 'OLD_LOCATION'
  | 'UNVERIFIED_SOUND'
  | 'FALSE_DISTRACTION'
  | 'ENVIRONMENTAL_NOISE';

export type PlayerArchetype =
  | 'ANALYZING'
  | 'AGGRESSIVE'
  | 'CAUTIOUS'
  | 'EXPLORER'
  | 'SPEEDRUNNER'
  | 'HIDER'
  | 'FLASHLIGHT_RELIANT'
  | 'AVOIDANT';

export type AcousticSurface = 'carpet' | 'tile' | 'metal' | 'concrete' | 'stone' | 'water';

export interface AcousticEvent {
  id: number;
  kind:
    | 'footstep_walk'
    | 'footstep_crouch'
    | 'footstep_sprint'
    | 'water_splash'
    | 'door_open'
    | 'door_close'
    | 'locker_door'
    | 'locker_open'
    | 'locker_close'
    | 'glass_shatter'
    | 'crate_scrape'
    | 'switch_clunk'
    | 'flashlight_click'
    | 'keypad_beep'
    | 'pump_turbine'
    | 'pump_hum'
    | 'generator_start'
    | 'power_surge'
    | 'vent_fan'
    | 'machinery_clatter'
    | 'decoy_chime'
    | 'flare_ignite'
    | 'barricade_brace'
    | 'alarm'
    | 'cart_roll'
    | 'cart_impact'
    | 'prop_throw';
  position: { x: number; y: number; z: number };
  cellX: number;
  cellZ: number;
  floor: number;
  loudness: number; // 0..1 raw source loudness
  perceivedLoudness: number; // 0..1 after wall occlusion, doors, background masking
  occludingWalls: number;
  radiusM: number;
  timeSec: number;
  investigated: boolean;
  suspiciousDecoy?: boolean;
  /** Floor material used to derive the footstep's acoustic signature. */
  surface?: AcousticSurface;
}

export interface EnvironmentalDisturbance {
  id: number;
  kind:
    | 'door_opened'
    | 'door_closed'
    | 'door_barricaded'
    | 'power_changed'
    | 'pump_activated'
    | 'vent_restored'
    | 'security_tripped'
    | 'machinery_triggered'
    | 'light_broken'
    | 'locker_used'
    | 'corridor_revisited'
    | 'object_disturbed'
    | 'cart_moved';
  cellX: number;
  cellZ: number;
  floor: number;
  timeSec: number;
  label: string;
  inspected: boolean;
}

export interface PredatorPerceptionSnapshot {
  visionRangeM: number;
  visionFovDeg: number;
  hearingRangeM: number;
  ambientMasking01: number;
  hasConfirmedSighting: boolean;
  visualExposureScore: number; // 0..1 computed from lighting, crouch, hiding, motion, distance, LOS
  beliefState: 'NONE' | 'UNCERTAIN_SOUND' | 'UNCERTAIN_CLUE' | 'SUSPECTED_ROUTE' | 'CONFIRMED_VISUAL';
  beliefConfidencePct: number; // 0..100
  lastConfirmedPos: { x: number; z: number; cellX: number; cellZ: number; floor: number; ageSec: number } | null;
  strategicTarget: { x: number; z: number; cellX: number; cellZ: number; floor: number; label: string } | null;
  recentDisturbances: EnvironmentalDisturbance[];
  /** Part 2 of 3: Explicit 6-category uncertainty classification + light/occlusion telemetry */
  uncertaintyClass?: UncertaintyClassification;
  lightExposure01?: number;
  falseDistractionsIdentified?: number;
  environmentalNoisesFiltered?: number;
}

export interface PlayerBehaviorModelSnapshot {
  walkingFreq: number;
  sprintFreq: number;
  crouchFreq: number;
  hideFreq: number;
  flashlightReliance: number;
  riskTolerance: number;
  investigationRate: number;
  anomalyReaction: 'FREEZE' | 'FLEE' | 'INVESTIGATE' | 'EVADE';
  cartDisturbancesObserved: number;
  falsePredictions: number;
  successfulInvestigations: number;
  failedHunts: number;
  preferredRoutes: string[];
  tacticQValues: Array<{ tactic: string; qValue: number; tries: number; wins: number }>;
}

export interface GoapPlanSnapshot {
  goalName: string;
  totalCost: number;
  estimatedRisk01: number;
  activeBtNode: string;
  steps: Array<{
    action: string;
    cost: number;
    status: 'pending' | 'active' | 'done';
  }>;
}

export interface NavMeshTelemetrySnapshot {
  nodeCount: number;
  edgeCount: number;
  offMeshLinks: number;
  dynamicObstacles: number;
  blockedEdges: number;
  visitedRoomCount: number;
  changedPathCount: number;
  alternatePath: Array<{ cx: number; cz: number; x: number; z: number; floor: number }>;
  roomLinks: Array<{ fromCx: number; fromCz: number; toCx: number; toCz: number; kind: 'door' | 'stair' | 'elevator' | 'blocked' }>;
}

export interface EncounterRecord {
  id: number;
  timeSec: number;
  biome: BiomeType;
  personality: AiPersonalityId;
  fsmState: PredatorFsmState;
  summary: string;
  outcome: 'observed' | 'evaded' | 'ambushed' | 'distracted' | 'escaped';
}

export interface RecorderTapeEntry {
  id: string;
  timeSec: number;
  title: string;
  source: 'mission' | 'predator' | 'environment' | 'evidence';
  transcript: string;
  decodedHint?: string;
}

export interface PortableMapRoom {
  cx: number;
  cz: number;
  biome: BiomeType;
  floor: number;
  openN: boolean;
  openS: boolean;
  openE: boolean;
  openW: boolean;
  hasHidingSpot: boolean;
  hasObjective: boolean;
  objectiveLabel?: string;
  pinned?: boolean;
}

export interface PredatorEvolutionProfile {
  adaptationLevel: number; // 0..100 overall measured adaptation
  lockerSearchBias: number; // 0..1 learned from player hiding in lockers
  routeInterceptBias: number; // 0..1 learned from frequent sprinting
  powerMonitorBias: number; // 0..1 learned from electrical infrastructure use
  corridorGuardBias: number; // 0..1 learned from repeated escape routes
  decoySkepticism: number; // 0..1 learned from repeated sound decoys
  topEscapeCorridor: string | null;
  lockerHidesObserved: number;
  decoysObserved: number;
  powerTogglesObserved: number;
  activeAdaptations: string[];
}

export interface PredatorDecisionRecord {
  id: number;
  timeSec: number;
  fromState: PredatorFsmState;
  toState: PredatorFsmState;
  goal: string;
  utilityScore: number;
  confidencePct: number;
  reason: string;
}

export interface HorrorEventRecord {
  id: number;
  timeSec: number;
  category: 'visual' | 'audio' | 'architectural' | 'entity';
  kind: string;
  summary: string;
  tensionPct: number;
  cellX: number;
  cellZ: number;
}

export interface LoreDocument {
  id: string;
  biome: BiomeType;
  kind: 'document' | 'audio_log';
  title: string;
  code: string;
  author: string;
  timestamp: string;
  body: string;
}

export interface OpticsConfig {
  filmGrain: number; // 0..1
  chromaticAberration: number; // 0..1
  vignette: number; // 0..1
  bloom: number; // 0..1
  lensDistortion: number; // 0..1
}

export interface WorldMutationRecord {
  id: number;
  timeSec: number;
  cellX: number;
  cellZ: number;
  biome: BiomeType;
  kind:
    | 'corridor_elongate'
    | 'topology_shift'
    | 'gravity_inversion'
    | 'portal_remap'
    | 'rotational_fold'
    | 'breaker_trip'
    | 'sector_link';
  summary: string;
}

export interface CustomNightmareConfig {
  biome: BiomeType;
  aiPersonality: AiPersonalityId;
  aiDifficulty: AiDifficulty;
  anomalyFrequency: 'low' | 'normal' | 'high' | 'extreme';
  resourceScarcity: 'abundant' | 'balanced' | 'scarce';
  worldComplexity: 'standard' | 'labyrinth' | 'fractured';
  seed: number;
}

export type GameScreenState =
  | 'intake'
  | 'title'
  | 'playing'
  | 'paused'
  | 'chapter_clear'
  | 'yielded'
  | 'escaped';

export interface SubjectEnvironmentRecon {
  ip: string;
  city: string;
  region: string;
  country: string;
  isp: string;
  asn: string;
  latitude: number | null;
  longitude: number | null;
  geoSource: string;
  serverHost: string;
  serverNode: string;
  serverRegion: string;
  serverRuntime: string;
  serverService: string;
  aiEngineOnline: boolean;
  pingMs: number;
  gpuRenderer: string;
  cpuCores: number;
  memoryGb: number | null;
  osLabel: string;
  browserLabel: string;
  screenLabel: string;
  timezone: string;
  language: string;
  networkType: string;
  batteryPct: number | null;
  batteryCharging: boolean | null;
}

export interface AiDossierResponse {
  codename: string;
  psychEval: string;
  openingWhisper: string;
  huntingDoctrine: string;
  wallGraffitiLines: string[];
  threatRatingPct: number;
}

export interface SubjectIntakeProfile {
  name: string;
  phobia: string;
  playingAlone: string;
  godMode: boolean;
  dossier: AiDossierResponse | null;
}

export type AiDirectorActionType =
  | 'blackout_ambush'
  | 'gravity_tilt'
  | 'mirror_stalker'
  | 'crimson_lockdown'
  | 'reality_fracture'
  | 'non_euclid_fold'
  | 'synthesize_nightmare_level'
  | 'wall_bleed_taunt'
  | 'phantom_chase'
  | 'spatial_crush';

export interface AiDirectorDecision {
  action: AiDirectorActionType;
  whisper: string;
  hudHijack: string;
  wallGraffiti: string;
  distortionIntensity: number;
  thoughtTitle: string;
  thoughtDetail: string;
}

export type MemoryArtifactCategory =
  | 'image'
  | 'audio'
  | 'text'
  | 'video'
  | 'document'
  | 'archive'
  | 'other';

export interface MemoryArtifact {
  id: string;
  name: string;
  relativePath: string;
  category: MemoryArtifactCategory;
  sizeLabel: string;
  modifiedLabel: string;
  imageUrl?: string;
  audioUrl?: string;
  textExcerpt?: string;
  keywords: string[];
  discoveredOnRun: number;
  projectedCount: number;
}

export interface MemoryVaultSnapshot {
  granted: boolean;
  folderLabel: string | null;
  totalIndexed: number;
  unearthedCount: number;
  imageCount: number;
  audioCount: number;
  textCount: number;
  recentArtifacts: Array<{
    name: string;
    category: MemoryArtifactCategory;
    sizeLabel: string;
    modifiedLabel: string;
  }>;
}

export type NeuralMoveClass = 0 | 1 | 2 | 3 | 4;

export type SynthesizedTopology =
  | 'hyper_maze'
  | 'impossible_atrium'
  | 'mirror_corridor'
  | 'megalith_hall'
  | 'tilted_domestic'
  | 'flooded_archive';

export interface SynthesizedLevelBlueprint {
  id: string;
  seed: number;
  generationIndex: number;
  name: string;
  shortName: string;
  topology: SynthesizedTopology;
  ceilingHeight: number;
  openness: number;
  wallPattern:
    | 'vertical_stripe'
    | 'tile_grid'
    | 'stained_concrete'
    | 'checker_optical'
    | 'wood_slats'
    | 'brutalist_rib';
  floorPattern:
    | 'checker_optical'
    | 'wet_slate'
    | 'deep_carpet'
    | 'terrazzo_void'
    | 'mirror_tile';
  wallHsl: [number, number, number];
  floorHsl: [number, number, number];
  accentHsl: [number, number, number];
  lightColorHex: number;
  fogColorHex: number;
  fogDensity: number;
  flickerChaos: number;
  disorientationFactor: number;
  hasWater: boolean;
  propTheme:
    | 'floating_doors'
    | 'inverted_chairs'
    | 'monolith_pillars'
    | 'watching_mannequins'
    | 'endless_desks'
    | 'plush_effigies';
  counterTargetBiome: BiomeType;
  preferredTurnCounter: 'left' | 'right';
}

export interface NeuralPredictionSnapshot {
  trainingSteps: number;
  onlineAccuracyPct: number;
  runningLoss: number;
  predictedMoveLabel: string;
  confidencePct: number;
  synthesizedLevelsCount: number;
  dominantTurnHabit: 'LEFT' | 'RIGHT' | 'BALANCED';
}

export type AnomalyType =
  | 'stalker_sighting'
  | 'crimson_alarm'
  | 'spatial_crush'
  | 'mannequin_ambush'
  | 'memory_corruption';

export interface ActiveAnomaly {
  type: AnomalyType;
  label: string;
  startedAt: number;
  duration: number;
  intensity: number;
  worldPos: THREE.Vector3;
}

export type ResolutionPreset = 'native' | '1280x720' | '1600x900' | '1920x1080' | '2560x1440';
export type DisplayMode = 'windowed' | 'borderless' | 'fullscreen';
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'cinematic' | 'ultra' | 'custom';

export interface AudioBusVolumes {
  master: number; // 0..1
  ambience: number;
  music: number;
  environment: number;
  player: number;
  predator: number;
  ui: number;
  voice: number;
}

export interface KeybindMap {
  moveForward: string;
  moveBack: string;
  moveLeft: string;
  moveRight: string;
  sprint: string;
  crouch: string;
  interact: string;
  flashlight: string;
  inventory: string;
  map: string;
  recorder: string;
  decoy: string;
  flare: string;
  medkit: string;
  mission: string;
  aiConsole: string;
}

export interface AccessibilitySettings {
  subtitlesEnabled: boolean;
  subtitleSize: 'standard' | 'large' | 'extra_large';
  textScale: number; // 0.9 .. 1.25
  highContrast: boolean;
  colorblindIndicators: boolean;
  cameraShake: boolean;
  interactionSensitivity: number; // 0.6 .. 1.5
  uiScale: number; // 0.9 .. 1.2
}

export interface EngineSettings {
  biomePreference: BiomePreference;
  vhsPreset: VhsPreset;
  monsterMode: MonsterMode;
  flashlightOn: boolean;
  audioEnabled: boolean;
  audioVolume: number;
  autoWalk: boolean;
  godMode: boolean;
  resolutionPreset: ResolutionPreset;
  renderScalePct: number;
  displayMode: DisplayMode;
  graphicsQuality: GraphicsQuality;
  shadowsEnabled: boolean;
  adaptiveDrs: boolean;
  showFpsCounter: boolean;
  fov: number;
  mouseSensitivity: number;
  invertY: boolean;
  headBob: boolean;
  optics: OpticsConfig;
  aiDifficulty: AiDifficulty;
  allowTelemetry: boolean;
  allowPersistentMemory: boolean;
  // PART 3 OF 3: 8-Bus Audio, Full Key Remapping, Accessibility & Cinematic Menu Backdrop
  audioBuses?: AudioBusVolumes;
  keybinds?: KeybindMap;
  accessibility?: AccessibilitySettings;
  menuBackdrop?: MenuBackdropId | 'auto';
}

export type PhobiaProfile =
  | 'domestic_trauma'
  | 'thalassophobia'
  | 'monophobia'
  | 'scopophobia'
  | 'nyctophobia'
  | 'intrusion_paranoia'
  | 'kenophobia'
  | 'agoraphobia'
  | 'claustrophobia';

export interface PlayerActionWeights {
  sprintBias: number;
  flashlightReliance: number;
  turnBackParanoia: number;
  stillnessFreeze: number;
  propCuriosity: number;
  chaseBoldness: number;
  loopTendency: number;
  compositePw: number;
}

export interface PredatorMemorySnapshot {
  playthroughCount: number;
  comfortBiome: BiomeType | null;
  avoidedBiome: BiomeType | null;
  learnedPhobia: PhobiaProfile;
  currentBiomeErosion01: number;
  currentLevelWeightRaw: number;
  currentLevelWeightEffective: number;
  compositePw: number;
  nextInfiltrationInSec: number;
}

export interface InteractableItem {
  id: string;
  position: THREE.Vector3;
  kind:
    | 'portal'
    | 'chapter_exit'
    | 'objective_relay'
    | 'supply_battery'
    | 'supply_calm'
    | 'tv'
    | 'locker'
    | 'chalkboard'
    | 'breaker'
    | 'mannequin'
    | 'sign'
    | 'window'
    | 'comfort_prop'
    | 'intake_terminal'
    | 'pushable_crate'
    | 'breakable_light'
    | 'lore_document'
    | 'audio_log'
    | 'keypad_door'
    | 'vent_switch'
    | 'descent_elevator'
    | 'mission_node'
    | 'hide_cabinet'
    | 'search_cabinet'
    | 'barricade_door'
    | 'power_panel'
    | 'pump_station'
    | 'security_terminal'
    | 'machinery_console'
    | 'elevator_lift'
    | 'shopping_cart'
    | 'pickup_prop';
  prompt: string;
  inspectText: string;
  targetBiome?: BiomeType;
  triggered?: boolean;
  mesh?: THREE.Object3D;
  doorPivot?: THREE.Group;
  portalLookPos?: THREE.Vector3;
  doorKey?: string;
  objectiveId?: string;
  /** Number of completed steps in a multi-stage campaign objective interaction. */
  objectiveStep?: number;
  /** Progress within a physical interaction step that requires repeated controls. */
  objectiveActionProgress?: number;
  missionNodeId?: string;
  supplyId?: string;
  /** Optional biome association for comfort props whose dialogue dynamically shifts 4:1 into trauma */
  propBiome?: BiomeType;
  /** Optional lore document or audio log payload */
  loreDoc?: LoreDocument;
  /** Optional linked LightAnchor for breakable light fixtures */
  lightAnchorRef?: LightAnchor;
  /** Optional keypad code for locked doors */
  keypadCode?: string;
  /** Optional loot item inside searchable cabinet */
  lootItem?: InventoryItemId;
  /** Optional articulated shopping cart controller ID */
  cartId?: string;
  /** Optional unified physics rigid-body ID */
  physicsBodyId?: string;
  /** Optional physical preset for dynamic interactable props */
  propPreset?: 'plastic_bottle' | 'loose_box' | 'chair' | 'crate';
}

export interface RampZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Direction along which height ascends from 0 to topY ('+x' | '-x' | '+z' | '-z') */
  ascendAxis: '+x' | '-x' | '+z' | '-z';
  topY: number;
}

export interface UpperFloorZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
}

export interface HudSnapshot {
  biomeLabel: string;
  biomeType: BiomeType;
  chapterIndex: number;
  chapterNumberLabel: string;
  chapterTitle: string;
  chapterSubtitle: string;
  zoneName: string;
  campaignMode: boolean;
  objectiveLabel: string;
  objectivesCompleted: number;
  objectivesRequired: number;
  exitUnlocked: boolean;
  nearestTargetDistM: number | null;
  nearestTargetAngleRad: number;
  nearestTargetLabel: string | null;
  staminaPct: number;
  batteryPct: number;
  composurePct: number;
  floorLevel: number;
  cellX: number;
  cellZ: number;
  roomSerial: number;
  visitCount: number;
  layoutShifts: number;
  dreadLevel: number; // 0..100
  adaptedBiomeLabel: string | null;
  predatorErosionPct: number;
  neuralAccuracyPct: number;
  neuralPredictedMove: string;
  neuralSteps: number;
  aiPhase: AiEvolutionPhase;
  aiPhaseLabel: string;
  aiIntelligencePct: number;
  godMode: boolean;
  chaosLevelPct: number;
  directorStatus: string;
  activeDoctrine: string;
  synthesizedLevelsCount: number;
  vaultUnearthedCount: number;
  vaultTotalIndexed: number;
  activeProjectedFile: string | null;
  fps: number;
  renderScalePct: number;
  playerName: string | null;
  playerCity: string;
  playerIp: string;
  nameRevealed: boolean;
  hudHijackText: string | null;
  activeAnomalyLabel: string | null;
  interactionPrompt: string | null;
  inspectMessage: string | null;
  inspectIsTrauma: boolean;
  tapeSeconds: number;
  pointerLocked: boolean;
  webglFailed: boolean;
  // Ultimate Evolution HUD extensions
  gameMode: GameModeId;
  modeTitle: string;
  descentFloor: number;
  oxygenPct: number;
  showOxygenHud: boolean;
  temperatureC: number;
  showTemperatureHud: boolean;
  evidenceCollected: number;
  evidenceTotal: number;
  predatorFsmState: PredatorFsmState;
  aiPersonalityLabel: string;
  worldSeed: number;
  gravityInverted: boolean;
  activeLoreDoc: LoreDocument | null;
  // THRESHOLD APOCALYPSE PART 1 — Procedural Mission, Environmental Simulation, Stealth & Inventory
  activeMission: MissionGraph | null;
  envSystems: EnvironmentSystemSnapshot;
  inventory: InventoryState;
  isCrouching: boolean;
  isHiding: boolean;
  noiseLevelPct: number; // 0..100 acoustic signature
  visibilityPct: number; // 0..100 predator visibility exposure
  architecturalStyle: ArchitecturalStyleId;
  activePuzzleNode: MissionNode | null;
  activeMoralNode: MissionNode | null;
  expedition: ExpeditionProgress;
  // THRESHOLD APOCALYPSE PART 1 OF 3 — WORLD REBORN (Physics, Articulated Shopping Cart, Semantic Debug)
  activeCartTelemetry?: {
    id: string;
    state: string;
    speedMps: number;
    cargoCount: number;
    totalMassKg: number;
    floorMaterial: string;
    playerAttached: boolean;
  } | null;
  heldPropLabel?: string | null;
  placementDebugEnabled?: boolean;
  roomQualityScore?: number | null;
  cartTestArenaActive?: boolean;
  // THRESHOLD APOCALYPSE PART 2 OF 3 — Field Tools (Portable Map, Handheld Recorder, Encounter Log)
  exploredRooms?: PortableMapRoom[];
  recorderEntries?: RecorderTapeEntry[];
  encounterRecords?: EncounterRecord[];
  activeModifiers?: MissionModifierSpec[];
  predatorGoalLabel?: string;
  predatorUncertaintyLabel?: UncertaintyClassification;
  // THRESHOLD APOCALYPSE PART 3 OF 3 — Contextual HUD Feedback & Live Loading State
  predatorAlertLevel01?: number; // 0..1 proximity / detection tension for subtle HUD feedback
  hudFeedbackPulse?: {
    id?: number;
    kind: 'damage' | 'stamina' | 'flashlight' | 'objective' | 'discovery' | 'hazard' | 'detection';
    label: string;
    detail?: string;
    intensity01?: number;
    atSec?: number;
  } | null;
}

export interface WallCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Optional vertical range so 2nd-floor colliders don't block 1st floor and vice versa */
  minY?: number;
  maxY?: number;
}

export interface LightAnchor {
  position: THREE.Vector3;
  baseColor: THREE.Color;
  baseIntensity: number;
  distance: number;
  flickerSeed: number;
  flickerRate: number;
  isBroken: boolean;
  biome: BiomeType;
  emissiveMat?: THREE.MeshStandardMaterial;
}

export interface AiThoughtEvent {
  id: number;
  timeSec: number;
  kind:
    | 'autonomous'
    | 'prediction'
    | 'mutation'
    | 'resisted'
    | 'override_ok'
    | 'challenge'
    | 'stalker';
  title: string;
  detail: string;
  cellX?: number;
  cellZ?: number;
}

export interface VisualizerCellSnapshot {
  cx: number;
  cz: number;
  biome: BiomeType;
  openN: boolean;
  openS: boolean;
  openE: boolean;
  openW: boolean;
  corrupted: boolean;
  visits: number;
  mutatedAgoSec?: number;
  mutationReason?: string;
}

export interface AiMindTelemetry {
  timestampSec: number;
  aiPhase: AiEvolutionPhase;
  aiPhaseLabel: string;
  aiIntelligencePct: number;
  autonomyLevel: number; // 0..100
  resistanceRatePct: number;
  overridesAttempted: number;
  overridesResisted: number;
  activeStrategy: string;
  lastVoiceLine: string | null;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  playerCellX: number;
  playerCellZ: number;
  playerTrail: Array<{ x: number; z: number }>;
  predictedWaypoints: Array<{ x: number; z: number }>;
  predictedCellX: number;
  predictedCellZ: number;
  enemyState: 'hidden' | 'observing' | 'fleeing';
  enemyVisible: boolean;
  enemyHasLos: boolean;
  blackoutActive: boolean;
  enemyX: number;
  enemyZ: number;
  enemyDistM: number;
  enemyGazeSec: number;
  enemyTargetX: number;
  enemyTargetZ: number;
  enemyTrail: Array<{ x: number; z: number }>;
  nnInputs: number[];
  nnHidden: number[];
  nnMlp: number[];
  nnProbs: number[];
  nnPredictedLabel: string;
  nnAccuracyPct: number;
  nnLoss: number;
  nnSteps: number;
  nnDominantHabit: 'LEFT' | 'RIGHT' | 'BALANCED';
  pw: PlayerActionWeights;
  comfortBiome: BiomeType | null;
  avoidedBiome: BiomeType | null;
  dreadPct: number;
  playerName: string | null;
  playerCity: string;
  nameRevealed: boolean;
  godMode: boolean;
  chaosLevelPct: number;
  directorStatus: string;
  fps: number;
  renderScalePct: number;
  localLlmMode: string;
  recon: SubjectEnvironmentRecon;
  memoryVault: MemoryVaultSnapshot;
  cells: VisualizerCellSnapshot[];
  thoughtLog: AiThoughtEvent[];
  // Ultimate Evolution Multi-Layer AI & Director Telemetry
  fsmState: PredatorFsmState;
  animationState: PredatorAnimationState;
  currentGoal: string;
  personalityId: AiPersonalityId;
  personalityLabel: string;
  playerArchetype: PlayerArchetype;
  bayesianConfidencePct: number;
  bayesianAccuracyPct: number;
  navPath: Array<{ cx: number; cz: number; x: number; z: number; floor?: number }>;
  soundEvents: AcousticEvent[];
  mutationHistory: WorldMutationRecord[];
  directorPaused: boolean;
  directorTensionPct: number;
  directorStage: string;
  aiDifficulty: AiDifficulty;
  worldSeed: number;
  persistentMemoryEnabled: boolean;
  memoryRecordCount: number;
  diagnosticMode: boolean;
  perceptionHearingRangeM: number;
  perceptionVisionRangeM: number;
  lastHeardLabel: string | null;
  // PART 2 — Deep Runtime Perception, Evolution, Decisions, Influence & Horror Director
  enemyFloor: number;
  enemyYaw: number;
  enemySpeedMps: number;
  influenceEnergyPct: number;
  perception: PredatorPerceptionSnapshot;
  evolution: PredatorEvolutionProfile;
  decisionHistory: PredatorDecisionRecord[];
  horrorEventHistory: HorrorEventRecord[];
  directorSilenceSec: number;
  guardedCell: { cx: number; cz: number } | null;
  // PART 2 OF 3 — GOAP, Behavior Tree, Multi-Floor NavMesh, Player Behavior Model & Active Mission
  goapPlan?: GoapPlanSnapshot;
  navMesh?: NavMeshTelemetrySnapshot;
  behaviorModel?: PlayerBehaviorModelSnapshot;
  activeAnomaliesList?: Array<{ type: string; label: string; intensity: number }>;
  offlineModeActive?: boolean;
}

export type AiPovCameraMode = 'entity_eyes' | 'ambush_cam' | 'overwatch';

export interface ViewportRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type AiOverrideCommand =
  | { type: 'relocate_enemy'; cellX: number; cellZ: number }
  | { type: 'banish_enemy' }
  | { type: 'rewrite_cell'; cellX: number; cellZ: number }
  | { type: 'silence_voice' }
  | { type: 'force_challenge' }
  | { type: 'synthesize_level' }
  | { type: 'advance_phase' }
  | { type: 'set_autonomy'; value: number }
  | { type: 'set_player_name'; name: string }
  | { type: 'trigger_name_reveal' }
  | { type: 'blackout_circuit' }
  | { type: 'seal_predicted' }
  | { type: 'non_euclid_fold' }
  | { type: 'force_ambush'; behind?: boolean }
  | { type: 'gravity_tilt' }
  | { type: 'gravity_invert' }
  | { type: 'mirror_stalker' }
  | { type: 'crimson_lockdown' }
  | { type: 'reality_fracture' }
  | { type: 'director_pulse' }
  | { type: 'project_memory_artifact' }
  | { type: 'set_god_mode'; enabled: boolean }
  | { type: 'pause_director'; paused: boolean }
  | { type: 'set_difficulty'; difficulty: AiDifficulty }
  | { type: 'set_personality'; personality: AiPersonalityId }
  | { type: 'reset_ai_memory' }
  | { type: 'toggle_persistent_memory'; enabled: boolean }
  | { type: 'toggle_diagnostics'; enabled: boolean }
  | { type: 'trigger_test_event'; category: 'visual' | 'audio' | 'architectural' | 'entity' };
