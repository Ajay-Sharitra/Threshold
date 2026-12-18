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
  | 'neural';

export type BiomePreference = 'seamless' | BiomeType;
export type VhsPreset = 'cinematic' | '1996' | 'degraded';
export type MonsterMode = 'stalking' | 'distant' | 'off';
export type AiEvolutionPhase = 0 | 1 | 2 | 3;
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
export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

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
    | 'intake_terminal';
  prompt: string;
  inspectText: string;
  targetBiome?: BiomeType;
  triggered?: boolean;
  mesh?: THREE.Object3D;
  doorPivot?: THREE.Group;
  portalLookPos?: THREE.Vector3;
  doorKey?: string;
  objectiveId?: string;
  supplyId?: string;
  /** Optional biome association for comfort props whose dialogue dynamically shifts 4:1 into trauma */
  propBiome?: BiomeType;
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
  | { type: 'mirror_stalker' }
  | { type: 'crimson_lockdown' }
  | { type: 'reality_fracture' }
  | { type: 'director_pulse' }
  | { type: 'project_memory_artifact' }
  | { type: 'set_god_mode'; enabled: boolean };
