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

export interface EngineSettings {
  biomePreference: BiomePreference;
  vhsPreset: VhsPreset;
  monsterMode: MonsterMode;
  flashlightOn: boolean;
  audioEnabled: boolean;
  audioVolume: number;
  autoWalk: boolean;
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
  playerName: string | null;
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
  cells: VisualizerCellSnapshot[];
  thoughtLog: AiThoughtEvent[];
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
  | { type: 'trigger_name_reveal' };
