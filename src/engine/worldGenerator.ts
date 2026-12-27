import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import {
  AiEvolutionPhase,
  BiomePreference,
  BiomeType,
  InteractableItem,
  LightAnchor,
  MissionGraph,
  MissionNode,
  RampZone,
  SynthesizedLevelBlueprint,
  UpperFloorZone,
  VisualizerCellSnapshot,
  WallCollider,
} from './types';
import { edgeKey, SectorBlueprint, SectorRoomSpec } from './sectorBlueprint';
import { createSessionEntropy, hashCellUnique, SeededRandom } from './prng';
import { MaterialLibrary, SynthesizedMaterialPack } from './textures';
import {
  ArchitecturalMaterialRegistry,
  createArchitecturalMaterials,
} from './architectureMaterials';
import {
  buildNewArchitecturalCell,
  isNewArchitecturalBiome,
  NEW_BIOME_LABELS,
} from './architectureModules';
import {
  buildSwingingSignAssembly,
  EnvironmentalAnimator,
} from './environmentalAnimator';
import {
  PhysicsMaterialPreset,
  RigidBodyState,
  UnifiedPhysicsWorld,
} from './physicsWorld';
import {
  buildSemanticFurnitureGroup,
  RoomSpatialQualityScore,
  SemanticRoomPlanner,
  STORYTELLING_PROP_CATALOG,
} from './semanticPlacement';
import {
  buildArticulatedShoppingCart,
  ShoppingCartController,
} from './shoppingCartSystem';
import {
  buildArcadeStarAlcove,
  buildArchitecturalArchwayWall,
  buildAuthenticSchoolClassroom,
  buildBackroomsIntakeTerminal,
  buildBackroomsWallDetail,
  buildCautionCone,
  buildCeilingArchitecture,
  buildComfortVoiceProp,
  buildCreepyMannequin,
  buildCrtTelevision,
  buildDirectoryKiosk,
  buildEmeraldBaseboardFixture,
  buildFireExitDoor,
  buildFloorLamp,
  buildFluorescentTroffer,
  buildHouseBedroom,
  buildHouseDiningRoom,
  buildHouseFireplace,
  buildHouseFramedPainting,
  buildHouseHallwayRunner,
  buildHouseKitchen,
  buildHouseLivingRoom,
  buildHouseNightWindow,
  buildHouseStaircase,
  buildHouseWallSconce,
  buildImpossibleGeometrySetpiece,
  buildLibraryBookshelfRow,
  buildLibraryEndDesk,
  buildMallBench,
  buildMallFountain,
  buildMallPlanter,
  buildMasterExitGate,
  buildNeuralSurrealProp,
  buildObjectiveRelayProp,
  buildPlayroomPlushBunny,
  buildPlayroomSetpiece,
  buildPoolCathedralArch,
  buildPoolLadder,
  buildRetroSchoolOrangeLockers,
  buildSchoolClassroomPartitionWall,
  buildSchoolCorridorFixtures,
  buildSchoolWallFixtures,
  buildShutteredStorefront,
  buildSnowyMallDrift,
  buildSupermarketProps,
  buildSupermarketShelvingAisle,
  buildSupplyPickupProp,
  buildThresholdPortalDoor,
  buildTraumaBleedProp,
  buildVendingMachine,
  buildWalkableEscalator,
  buildWalkableMultiFloorStaircase,
  buildWalkthroughDoorwayWall,
  createPropGeometryCache,
  DoorwayStyle,
  ImpossibleGeometryVariant,
  MultiFloorStairStyle,
  PropGeometryCache,
} from './props';
import {
  CAMPAIGN_CHAPTERS,
  CHAPTER_OBJECTIVE_PRESENTATION,
  CHAPTER_OBJECTIVE_STEPS,
  ChapterDefinition,
  getZoneLabelForOffset,
} from './gameCampaign';
import type { ChapterObjectiveMechanic } from './gameCampaign';

export const CELL_SIZE = 8;
export const HOUSE_HEIGHT = 2.8;
export const HOUSE_STAIR_HEIGHT = 5.7;
export const EMERALD_HEIGHT = 3.0;
export const BACKROOMS_HEIGHT = 3.2;
export const ARCADE_HEIGHT = 3.4;
export const SCHOOL_HEIGHT = 3.6;
export const PLAYROOMS_HEIGHT = 4.2;
export const LIBRARY_HEIGHT = 4.4;
export const SUPERMARKET_HEIGHT = 4.8;
export const MALL_HEIGHT = 9.4;
export const POOL_HEIGHT = 11.5;
export const POOL_CORRIDOR_HEIGHT = 3.3;
export const MALL_FLOOR2_Y = 4.5;
export const HOUSE_FLOOR2_Y = 2.8;
export const SCHOOL_FLOOR2_Y = 3.6;
export const BACKROOMS_FLOOR2_Y = 3.2;
export const GENERAL_FLOOR2_Y = 3.4;

const ACTIVE_RADIUS = 4; // 9x9 streaming grid (72m x 72m) for deep distant Stalker sightlines!

const WALL_THICKNESS = 0.26;
const WALL_CENTER_OFFSET = CELL_SIZE * 0.5 - WALL_THICKNESS * 0.5 - 0.03; // 3.84m
const WALL_INNER_FACE = WALL_CENTER_OFFSET - WALL_THICKNESS * 0.5; // 3.71m
const PILASTER_SIZE = 0.34;
const PILASTER_POS = CELL_SIZE * 0.5 - PILASTER_SIZE * 0.5 - 0.02; // 3.81m
const WALL_SPAN = CELL_SIZE - 0.06; // Full seamless wall span (no awkward gaps when pilasters are omitted!)

export const ALL_BIOMES: BiomeType[] = [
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

type HouseRoomType = 'hallway' | 'bedroom' | 'kitchen' | 'dining' | 'living' | 'stairs';
type SchoolRoomType = 'corridor' | 'classroom' | 'stairwell';

export interface TransitionTunnelZone {
  /** World-space bounds of the far-end trigger that seamlessly transitions into `targetBiome` */
  triggerMinX: number;
  triggerMaxX: number;
  triggerMinZ: number;
  triggerMaxZ: number;
  targetBiome: BiomeType;
  style: 'emerald' | 'glassblock';
}

export interface CellRecord {
  key: string;
  cx: number;
  cz: number;
  biome: BiomeType;
  isTransitionTunnel: boolean;
  tunnelStyle?: 'emerald' | 'glassblock';
  tunnelTargetBiome?: BiomeType;
  height: number;
  roomSerial: number;
  epoch: number;
  corrupted: boolean;
  group: THREE.Group;
  colliders: WallCollider[];
  lights: LightAnchor[];
  interactables: InteractableItem[];
  ramps: RampZone[];
  upperFloors: UpperFloorZone[];
  mannequins: THREE.Group[];
  disposableMaterials: THREE.Material[];
  shiftAnimProgress: number;
  debugGroup?: THREE.Group;
  qualityScore?: RoomSpatialQualityScore;
}

/**
 * Small, seeded story props make generated rooms look occupied rather than like
 * clean architectural blockouts. All meshes reuse the world geometry cache and
 * per-cell materials are released with the cell.
 */
function attachAmbientSetDressing(
  group: THREE.Group,
  geo: PropGeometryCache,
  rng: SeededRandom,
  ceilingHeight: number,
  disposableMaterials: THREE.Material[],
  corrupted: boolean,
): void {
  if (!rng.chance(corrupted ? 0.92 : 0.72)) return;

  const timber = new THREE.MeshStandardMaterial({
    color: corrupted ? 0x30231e : 0x594737,
    roughness: 0.96,
    metalness: 0.02,
  });
  const rubber = new THREE.MeshStandardMaterial({
    color: 0x17191b,
    roughness: 0.92,
    metalness: 0.08,
  });
  const paper = new THREE.MeshStandardMaterial({
    color: corrupted ? 0x9a8170 : 0xb6ad92,
    roughness: 0.98,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const wet = new THREE.MeshStandardMaterial({
    color: 0x263a3b,
    roughness: 0.22,
    metalness: 0.12,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const rust = new THREE.MeshStandardMaterial({
    color: corrupted ? 0x51231e : 0x48443d,
    roughness: 0.8,
    metalness: 0.22,
  });
  disposableMaterials.push(timber, rubber, paper, wet, rust);

  const sideX = rng.chance(0.5) ? -1 : 1;
  const sideZ = rng.chance(0.5) ? -1 : 1;
  const anchorX = sideX * rng.range(2.45, 3.25);
  const anchorZ = sideZ * rng.range(2.35, 3.2);

  // A crushed delivery crate with broken corner braces and a torn shipping label.
  const crate = new THREE.Group();
  const crateBody = new THREE.Mesh(geo.box, timber);
  crateBody.scale.set(0.76, 0.48, 0.62);
  crateBody.position.y = 0.25;
  crateBody.castShadow = true;
  crate.add(crateBody);
  for (const x of [-0.24, 0.24]) {
    const slat = new THREE.Mesh(geo.box, rust);
    slat.scale.set(0.055, 0.51, 0.64);
    slat.position.set(x, 0.25, 0);
    crate.add(slat);
  }
  const label = new THREE.Mesh(geo.plane, paper);
  label.scale.set(0.27, 0.16, 1);
  label.position.set(0.08, 0.27, 0.315);
  crate.add(label);
  crate.position.set(anchorX, 0, anchorZ);
  crate.rotation.y = rng.range(-0.34, 0.34);
  group.add(crate);

  // A discarded clipboard and paper slips, slightly offset rather than tiled.
  for (let i = 0; i < 3; i++) {
    const sheet = new THREE.Mesh(geo.plane, paper);
    sheet.rotation.x = -Math.PI * 0.5;
    sheet.rotation.z = rng.range(-0.65, 0.65);
    sheet.scale.set(rng.range(0.22, 0.36), rng.range(0.16, 0.27), 1);
    sheet.position.set(
      anchorX - sideX * rng.range(0.25, 0.85),
      0.022 + i * 0.001,
      anchorZ + sideZ * rng.range(0.2, 0.65),
    );
    group.add(sheet);
  }

  // Electrical cable loop and a detached metal conduit section.
  const cableCoil = new THREE.Mesh(geo.torus, rubber);
  cableCoil.rotation.x = Math.PI * 0.5;
  cableCoil.rotation.z = rng.range(-0.18, 0.18);
  cableCoil.scale.set(0.52, 0.52, 0.7);
  cableCoil.position.set(anchorX - sideX * 0.75, 0.075, anchorZ);
  group.add(cableCoil);

  const conduit = new THREE.Mesh(geo.cyl8, rust);
  conduit.rotation.x = Math.PI * 0.5;
  conduit.rotation.z = rng.range(-0.12, 0.12);
  conduit.scale.set(0.065, 1.15, 0.065);
  conduit.position.set(anchorX, 0.08, anchorZ - sideZ * 0.72);
  conduit.castShadow = true;
  group.add(conduit);

  // Shallow contaminated puddle with a broken reflection, not a large walk-blocking hazard.
  if (rng.chance(0.65)) {
    const puddle = new THREE.Mesh(geo.plane, wet);
    puddle.rotation.x = -Math.PI * 0.5;
    puddle.rotation.z = rng.range(-0.5, 0.5);
    puddle.scale.set(rng.range(0.45, 0.9), rng.range(0.24, 0.5), 1);
    puddle.position.set(-anchorX * 0.54, 0.014, -anchorZ * 0.48);
    group.add(puddle);
  }

  // One damaged ceiling panel hangs low enough to catch the flashlight beam.
  if (rng.chance(0.38)) {
    const panel = new THREE.Mesh(geo.box, rust);
    panel.scale.set(0.92, 0.075, 0.58);
    panel.position.set(-sideX * 2.15, Math.max(ceilingHeight - 0.22, 2.25), sideZ * 2.45);
    panel.rotation.set(rng.range(-0.22, 0.22), rng.range(-0.3, 0.3), rng.range(-0.18, 0.18));
    panel.castShadow = true;
    group.add(panel);
  }
}

function createVolumetricShaftMaterial(colorHex: number, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewDir = normalize(-mvPos.xyz);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewDir;
      void main() {
        float vFade = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        float edge = pow(abs(dot(vNormal, vViewDir)), 1.5);
        gl_FragColor = vec4(uColor, vFade * edge * uOpacity);
      }
    `,
  });
}

/**
 * Coherent Infinite Liminal World Engine (10 Reference-Faithful Levels):
 * - NEVER abruptly mixes two biomes side-by-side! You are always inside ONE architecturally coherent
 *   world (`activeLevelBiome`) with wide open halls or long perspective corridors (zero stiff grid feel!).
 * - Switching levels happens ONLY by:
 *   1. Opening a closed animated Threshold Portal Door (`[SPACE]`), OR
 *   2. Walking all the way through a dedicated 3-cell-long (24m) Dark Transition Corridor
 *      (Emerald Emergency Hallway or Rainbow Frosted Glass-Block Tunnel) that naturally leads to a new level!
 */
export class InfiniteLiminalWorld {
  public readonly root = new THREE.Group();
  private sessionSalt: number;
  private readonly mats: MaterialLibrary;
  private readonly archMats: ArchitecturalMaterialRegistry;
  private readonly geo: PropGeometryCache;
  private readonly isSoftwareGl: boolean;
  public descentMode = false;
  public readonly rotatingParts: Array<{ obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }> = [];
  public readonly gravityZones: Array<{ minX: number; maxX: number; minZ: number; maxZ: number }> = [];
  public readonly submergedZones: Array<{ minX: number; maxX: number; minZ: number; maxZ: number; cold: boolean }> = [];
  // THRESHOLD APOCALYPSE — PART 1 OF 3 (THE WORLD REBORN)
  public readonly physics = new UnifiedPhysicsWorld();
  public readonly envAnimator = new EnvironmentalAnimator();
  public readonly carts = new Map<string, ShoppingCartController>();
  public readonly cartRoot = new THREE.Group();
  public readonly dynamicPropsRoot = new THREE.Group();
  private readonly cartCellOwner = new Map<string, string>();
  private readonly dynamicPropCellOwner = new Map<string, string>();
  public readonly dynamicPropInteractables = new Map<string, InteractableItem>();
  public placementDebugVisible = false;
  public cartTestArenaActive = false;

  private readonly mallShaftMat: THREE.ShaderMaterial;
  private readonly mallShaftGeo: THREE.CylinderGeometry;
  private readonly poolShaftMat: THREE.ShaderMaterial;
  private readonly poolShaftGeo: THREE.CylinderGeometry;

  private readonly poolReflector: Reflector | null;

  private readonly cells = new Map<string, CellRecord>();
  private readonly pendingCellBuilds: Array<{ cx: number; cz: number; key: string }> = [];
  private readonly pendingCellKeys = new Set<string>();
  private readonly wantedCellKeys = new Set<string>();
  private poolReflectorDirty = false;
  private readonly streamedCellBuildBudget = 1;
  private staticWorldCachesDirty = true;
  private cachedStaticColliders: WallCollider[] = [];
  private cachedAllLights: LightAnchor[] = [];
  private readonly mannequinWorldPos = new THREE.Vector3();
  private mannequinLookAccumSec = 0;
  private readonly edgeOpen = new Map<string, boolean>();
  private readonly cellEpochs = new Map<string, number>();
  private readonly visitCounts = new Map<string, number>();

  // Active coherent level + dedicated 3-cell-long Dark Transition Corridor tracker!
  public activeLevelBiome: BiomeType = 'backrooms';
  private originCellX = 0;
  private originCellZ = 0;
  private transitionTunnelCells = new Map<
    string,
    { step: number; style: 'emerald' | 'glassblock'; targetBiome: BiomeType }
  >();
  private activeTunnelTrigger: TransitionTunnelZone | null = null;

  private readonly doorUseCounts = new Map<string, number>();
  private portalJumpSerial = 0;
  private lastWarpedFromBiome: BiomeType | null = null;
  private forcedReturnDoorCellKey: string | null = null;

  private roomCounter = 0;
  public layoutShiftCount = 0;
  public biomePreference: BiomePreference = 'seamless';
  public hostileBiome: BiomeType | null = null;
  public avoidedBiome: BiomeType | null = null;
  public traumaBleedBiome: BiomeType | null = null;
  public readonly biomeErosion: Partial<Record<BiomeType, number>> = {};
  public globalDread = 0;
  public crushIntensity = 0;

  // Progressive AI Awakening Phase (0 = Pure Humming Backrooms, 1 = Impossible Geometry, 2 = World Fusion, 3 = Omniscient Architect)
  public aiPhase: AiEvolutionPhase = 0;
  public aiIntelligence01 = 0;

  // On-the-Go Neural AI Synthesized Level State + Runtime PBR Materials
  public activeNeuralSpec: SynthesizedLevelBlueprint | null = null;
  private neuralMats: SynthesizedMaterialPack | null = null;
  public onRequestNeuralBlueprint?: () => SynthesizedLevelBlueprint;
  public preferNeuralTransitions = false;

  // Structured 6-Chapter Game Campaign State (organised floorplans, objective relays, locked exit gate!)
  public campaignMode = true;
  public activeChapterIndex = 0;
  public readonly completedObjectives = new Set<string>();
  public readonly collectedSupplies = new Set<string>();
  public exitUnlocked = false;
  private readonly objectiveMeshes = new Map<string, THREE.Group>();
  private readonly supplyMeshes = new Map<string, THREE.Group>();
  private exitGateMesh: THREE.Group | null = null;
  private exitGateInteractable: InteractableItem | null = null;

  // THRESHOLD APOCALYPSE PART 1: Procedural Architectural Blueprint & Mission Graph State
  public activeBlueprint: SectorBlueprint | null = null;
  public activeMission: MissionGraph | null = null;
  private readonly missionNodeMeshes = new Map<string, THREE.Group>();
  private readonly dynamicFloodPlanes: Array<{
    mesh: THREE.Mesh;
    cellKey: string;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }> = [];
  public currentWaterLevelM = 0;

  private lastCenterX = Number.NaN;
  private lastCenterZ = Number.NaN;
  private lastVisitedKey = '';
  private worldClockSec = 0;
  public readonly recentCellMutations = new Map<string, { timeSec: number; reason: string }>();

  public getCurrentChapter(): ChapterDefinition {
    return CAMPAIGN_CHAPTERS[
      Math.max(0, Math.min(CAMPAIGN_CHAPTERS.length - 1, this.activeChapterIndex))
    ];
  }

  public getZoneNameAt(worldX: number, worldZ: number, footY: number): string {
    const cx = Math.round(worldX / CELL_SIZE);
    const cz = Math.round(worldZ / CELL_SIZE);
    const dx = cx - this.originCellX;
    const dz = cz - this.originCellZ;
    const biome = this.getBiomeAt(cx, cz);
    return getZoneLabelForOffset(biome, dx, dz, footY);
  }

  /**
   * Loads a cleanly organized Campaign Chapter with guaranteed connected wing corridors,
   * 3 reachable Objective Relays, 2 tactical supply pickups, and a Master Locked Exit Gate!
   */
  public loadChapter(chapterIndex: number): { dest: THREE.Vector3; chapter: ChapterDefinition } {
    const safeIdx = Math.max(0, Math.min(CAMPAIGN_CHAPTERS.length - 1, chapterIndex));
    this.activeBlueprint = null;
    this.activeMission = null;
    this.missionNodeMeshes.clear();
    this.dynamicFloodPlanes.length = 0;
    this.currentWaterLevelM = 0;
    this.campaignMode = true;
    this.activeChapterIndex = safeIdx;
    this.biomePreference = 'seamless';
    const chapter = this.getCurrentChapter();
    this.activeLevelBiome = chapter.biome;
    this.completedObjectives.clear();
    this.collectedSupplies.clear();
    this.exitUnlocked = false;
    this.objectiveMeshes.clear();
    this.supplyMeshes.clear();
    this.exitGateMesh = null;
    this.exitGateInteractable = null;
    this.visitCounts.clear();
    this.recentCellMutations.clear();

    if (chapter.biome === 'neural') {
      this.ensureNeuralBlueprint();
    }

    for (const [key, cell] of this.cells.entries()) {
      this.disposeCell(cell);
      this.cells.delete(key);
      this.staticWorldCachesDirty = true;
    }
    this.edgeOpen.clear();

    this.originCellX = 0;
    this.originCellZ = 0;
    this.forcedReturnDoorCellKey = null;

    const dest = new THREE.Vector3(0, 1.66, 2.0);
    this.lastCenterX = Number.NaN;
    this.lastCenterZ = Number.NaN;
    this.updateAround(dest, true);
    return { dest, chapter };
  }

  public advanceObjectiveMechanism(
    objectiveId: string,
    mechanic: ChapterObjectiveMechanic,
    completedSteps: number,
    totalSteps: number,
  ): void {
    const mesh = this.objectiveMeshes.get(objectiveId);
    const pivot = mesh?.userData.leverPivot as THREE.Group | undefined;
    if (!pivot) return;

    const progress = THREE.MathUtils.clamp(
      completedSteps / Math.max(1, totalSteps),
      0,
      1,
    );
    const basePosition = pivot.userData.basePosition as THREE.Vector3 | undefined;
    const baseScale = pivot.userData.baseScale as THREE.Vector3 | undefined;
    if (basePosition) pivot.position.copy(basePosition);
    if (baseScale) pivot.scale.copy(baseScale);
    pivot.rotation.set(0, 0, 0);

    switch (mechanic) {
      case 'circuit_breaker':
        pivot.rotation.x = THREE.MathUtils.lerp(0.65, -0.55, progress);
        break;
      case 'pressure_valve':
        pivot.rotation.z = progress * Math.PI * 2;
        break;
      case 'pa_override':
        pivot.rotation.y = progress * 0.42;
        pivot.position.y += progress * 0.025;
        break;
      case 'memory_tape':
        pivot.rotation.y = progress * Math.PI * 0.5;
        pivot.position.y += progress * 0.08;
        break;
      case 'shutter_panel':
        pivot.rotation.x = progress * -0.18;
        pivot.position.y += progress * 0.16;
        break;
      case 'neural_anchor':
        pivot.rotation.y = progress * Math.PI * 0.35;
        pivot.scale.multiplyScalar(1 + progress * 0.14);
        break;
      case 'water_purification':
        pivot.rotation.z = progress * Math.PI * 2;
        pivot.position.y += progress * 0.045;
        break;
      case 'mirror_alignment':
        pivot.rotation.y = THREE.MathUtils.lerp(-0.42, 0.42, progress);
        pivot.rotation.x = Math.sin(progress * Math.PI) * 0.16;
        break;
    }
  }

  public activateObjective(objectiveId: string): {
    newlyActivated: boolean;
    completedCount: number;
    requiredCount: number;
    justUnlockedExit: boolean;
  } {
    const chapter = this.getCurrentChapter();
    if (this.completedObjectives.has(objectiveId)) {
      return {
        newlyActivated: false,
        completedCount: this.completedObjectives.size,
        requiredCount: chapter.objectives.length,
        justUnlockedExit: false,
      };
    }

    this.completedObjectives.add(objectiveId);

    // Flip 3D relay LED amber -> emerald and throw mechanical lever immediately!
    const relayMesh = this.objectiveMeshes.get(objectiveId);
    if (relayMesh) {
      const ledMat = relayMesh.userData.ledMat as THREE.MeshStandardMaterial | undefined;
      if (ledMat) {
        ledMat.color.setHex(0x10b981);
        ledMat.emissive.setHex(0x10b981);
        ledMat.emissiveIntensity = 3.4;
      }
      this.advanceObjectiveMechanism(
        objectiveId,
        relayMesh.userData.objectiveMechanic as ChapterObjectiveMechanic,
        1,
        1,
      );
    }

    // Mark interactable as completed so its prompt disappears cleanly
    for (const cell of this.cells.values()) {
      for (const item of cell.interactables) {
        if (item.objectiveId === objectiveId) {
          item.triggered = true;
        }
      }
    }

    const completedCount = this.completedObjectives.size;
    const requiredCount = chapter.objectives.length;
    let justUnlockedExit = false;

    if (completedCount >= requiredCount && !this.exitUnlocked) {
      this.exitUnlocked = true;
      justUnlockedExit = true;
      if (this.exitGateMesh) {
        const statusMat = this.exitGateMesh.userData.statusMat as THREE.MeshStandardMaterial | undefined;
        if (statusMat) {
          statusMat.color.setHex(0x10b981);
          statusMat.emissive.setHex(0x10b981);
          statusMat.emissiveIntensity = 4.6;
        }
      }
      if (this.exitGateInteractable) {
        this.exitGateInteractable.prompt = `[SPACE] Open ${chapter.exitDoorName} (UNSEALED)`;
      }
    }

    return { newlyActivated: true, completedCount, requiredCount, justUnlockedExit };
  }

  public collectSupply(supplyId: string): boolean {
    if (this.collectedSupplies.has(supplyId)) return false;
    this.collectedSupplies.add(supplyId);
    const mesh = this.supplyMeshes.get(supplyId);
    if (mesh) {
      const itemGroup = mesh.userData.pickupItem as THREE.Object3D | undefined;
      if (itemGroup) itemGroup.visible = false;
    }
    for (const cell of this.cells.values()) {
      for (const item of cell.interactables) {
        if (item.supplyId === supplyId) {
          item.triggered = true;
        }
      }
    }
    return true;
  }

  /**
   * Starts a Part 1 Procedural Expedition Sector backed by a validated SectorBlueprint
   * and an interconnected MissionGraph (16 objective families, 20+ architectural worlds).
   */
  public startProceduralMission(
    mission: MissionGraph,
    blueprint: SectorBlueprint,
    initialWaterLevelM = 0,
  ): { dest: THREE.Vector3 } {
    this.campaignMode = false;
    this.activeMission = mission;
    this.activeBlueprint = blueprint;
    this.biomePreference = 'seamless';
    this.activeLevelBiome = mission.biome;
    this.setWorldSeed(mission.seed);
    this.currentWaterLevelM = initialWaterLevelM;

    this.completedObjectives.clear();
    this.collectedSupplies.clear();
    this.exitUnlocked = false;
    this.objectiveMeshes.clear();
    this.supplyMeshes.clear();
    this.missionNodeMeshes.clear();
    this.dynamicFloodPlanes.length = 0;
    this.exitGateMesh = null;
    this.exitGateInteractable = null;
    this.visitCounts.clear();
    this.recentCellMutations.clear();

    if (mission.biome === 'neural') {
      this.ensureNeuralBlueprint();
    }

    for (const [key, cell] of this.cells.entries()) {
      this.disposeCell(cell);
      this.cells.delete(key);
      this.staticWorldCachesDirty = true;
    }
    this.edgeOpen.clear();

    this.originCellX = 0;
    this.originCellZ = 0;
    this.forcedReturnDoorCellKey = null;

    const dest = new THREE.Vector3(0, 1.66, 1.8);
    this.lastCenterX = Number.NaN;
    this.lastCenterZ = Number.NaN;
    this.updateAround(dest, true);
    return { dest };
  }

  public clearProceduralMission(): void {
    this.activeBlueprint = null;
    this.activeMission = null;
    this.missionNodeMeshes.clear();
    this.dynamicFloodPlanes.length = 0;
    this.currentWaterLevelM = 0;
  }

  public getRoomSpecAtWorld(worldX: number, worldZ: number): SectorRoomSpec | undefined {
    if (!this.activeBlueprint) return undefined;
    const dx = Math.round(worldX / CELL_SIZE) - this.originCellX;
    const dz = Math.round(worldZ / CELL_SIZE) - this.originCellZ;
    return this.activeBlueprint.rooms.get(`${dx},${dz}`);
  }

  public markMissionNodeCompleted(nodeId: string): void {
    const mesh = this.missionNodeMeshes.get(nodeId);
    if (mesh) {
      const beaconMat = mesh.userData.beaconMat as THREE.MeshStandardMaterial | undefined;
      if (beaconMat) {
        beaconMat.color.setHex(0x10b981);
        beaconMat.emissive.setHex(0x10b981);
        beaconMat.emissiveIntensity = 3.8;
      }
      const lever = mesh.userData.leverPivot as THREE.Group | undefined;
      if (lever) lever.rotation.x = -0.58;
    }
    for (const cell of this.cells.values()) {
      for (const item of cell.interactables) {
        if (item.missionNodeId === nodeId) {
          item.triggered = true;
        }
      }
    }
  }

  public updateDynamicWaterLevel(waterLevelM: number): void {
    this.currentWaterLevelM = Math.max(0, waterLevelM);
    for (let i = 0; i < this.dynamicFloodPlanes.length; i++) {
      const entry = this.dynamicFloodPlanes[i];
      entry.mesh.visible = this.currentWaterLevelM > 0.03;
      entry.mesh.position.y = Math.max(0.02, this.currentWaterLevelM);
    }
  }

  public getMissionCompassTarget(playerPos: THREE.Vector3): {
    worldX: number;
    worldZ: number;
    distM: number;
    label: string;
  } | null {
    if (!this.activeMission) return null;
    const candidates = this.activeMission.nodes.filter((n) => n.active && !n.completed);
    if (candidates.length === 0) return null;
    // Prefer primary active nodes before optional discoveries
    const primary = candidates.filter((n) => !n.optional);
    const pool = primary.length > 0 ? primary : candidates;
    let best: { worldX: number; worldZ: number; distM: number; label: string } | null = null;
    for (const node of pool) {
      const wx = (this.originCellX + node.dx) * CELL_SIZE;
      const wz = (this.originCellZ + node.dz) * CELL_SIZE;
      const distM = Math.hypot(wx - playerPos.x, wz - playerPos.z);
      if (!best || distM < best.distM) {
        best = { worldX: wx, worldZ: wz, distM, label: node.title };
      }
    }
    return best;
  }

  public getNearestActiveObjectiveTarget(playerPos: THREE.Vector3): {
    worldX: number;
    worldZ: number;
    distM: number;
    label: string;
  } | null {
    if (this.activeMission) {
      return this.getMissionCompassTarget(playerPos);
    }
    if (!this.campaignMode) return null;
    const chapter = this.getCurrentChapter();

    if (this.exitUnlocked) {
      const ex = (this.originCellX + chapter.exitDx) * CELL_SIZE;
      const ez = (this.originCellZ + chapter.exitDz) * CELL_SIZE - 3.6;
      return {
        worldX: ex,
        worldZ: ez,
        distM: Math.hypot(ex - playerPos.x, ez - playerPos.z),
        label: chapter.exitDoorName,
      };
    }

    let best: { worldX: number; worldZ: number; distM: number; label: string } | null = null;
    for (const obj of chapter.objectives) {
      if (this.completedObjectives.has(obj.id)) continue;
      const sideOffset = obj.dx < 0 ? -2.15 : obj.dx > 0 ? 2.15 : 0;
      const ox = (this.originCellX + obj.dx) * CELL_SIZE + sideOffset;
      const oz = (this.originCellZ + obj.dz) * CELL_SIZE - 1.95;
      const d = Math.hypot(ox - playerPos.x, oz - playerPos.z);
      if (!best || d < best.distM) {
        best = {
          worldX: ox,
          worldZ: oz,
          distM: d,
          label: `${CHAPTER_OBJECTIVE_PRESENTATION[obj.mechanic].noun} · ${obj.wingLabel}`,
        };
      }
    }
    return best;
  }

  public markCellMutated(cx: number, cz: number, reason: string): void {
    this.recentCellMutations.set(this.cellKey(cx, cz), {
      timeSec: this.worldClockSec,
      reason,
    });
  }

  /**
   * Synchronizes the world architecture with the Enemy AI's progressive evolution stage.
   * When the AI advances to Phase 1 (Impossible Geometry) or Phase 2/3 (Seamless Cross-World Integration),
   * outer cells around the player quietly refresh in place so surreal geometry and fused neighboring
   * worlds materialize organically just around the next corner — zero teleportation or loading screens!
   */
  public syncAiEvolution(
    phase: AiEvolutionPhase,
    intelligence01: number,
    playerPos: THREE.Vector3,
  ): void {
    const prevPhase = this.aiPhase;
    this.aiPhase = phase;
    this.aiIntelligence01 = THREE.MathUtils.clamp(intelligence01, 0, 1);

    if (phase === prevPhase) return;

    const pcx = Math.round(playerPos.x / CELL_SIZE);
    const pcz = Math.round(playerPos.z / CELL_SIZE);

    if (phase >= 2 && this.biomePreference === 'seamless' && this.transitionTunnelCells.size === 0) {
      this.setupTransitionTunnelForRegion(pcx, pcz, this.activeLevelBiome);
    }

    // Quietly rebuild outer streaming cells (never the cell the player currently stands in!)
    const reason =
      phase === 1
        ? 'AI Phase 1 · Impossible Geometry'
        : phase === 2
          ? 'AI Phase 2 · Seamless World Integration'
          : 'AI Phase 3 · Omniscient World Folding';

    let rebuiltAny = false;
    for (const [key, cell] of Array.from(this.cells.entries())) {
      const distCells = Math.hypot(cell.cx - pcx, cell.cz - pcz);
      if (distCells < 1.35 || cell.isTransitionTunnel) continue;

      this.cellEpochs.set(key, (this.cellEpochs.get(key) ?? 0) + 1);
      this.disposeCell(cell);
      const fresh = this.buildCell(cell.cx, cell.cz, false, false);
      this.cells.set(key, fresh);
      this.staticWorldCachesDirty = true;
      this.root.add(fresh.group);
      if (fresh.biome !== cell.biome || phase >= 2) {
        this.markCellMutated(cell.cx, cell.cz, reason);
      }
      rebuiltAny = true;
    }

    if (rebuiltAny) {
      this.rebuildPoolReflectorGeometry();
    }
  }

  constructor(mats: MaterialLibrary, isSoftwareGl: boolean) {
    this.mats = mats;
    this.archMats = createArchitecturalMaterials(isSoftwareGl ? 1 : 8);
    this.isSoftwareGl = isSoftwareGl;
    this.geo = createPropGeometryCache();
    this.mallShaftMat = createVolumetricShaftMaterial(0x9ecaff, 0.1);
    this.mallShaftGeo = new THREE.CylinderGeometry(2.4, 3.8, MALL_HEIGHT - 0.6, 16, 1, true);
    this.poolShaftMat = createVolumetricShaftMaterial(0x7be0e8, 0.085);
    this.poolShaftGeo = new THREE.CylinderGeometry(1.9, 3.6, POOL_HEIGHT - 0.6, 16, 1, true);
    this.sessionSalt = createSessionEntropy();

    if (!isSoftwareGl) {
      const initGeo = new THREE.PlaneGeometry(0.01, 0.01);
      this.poolReflector = new Reflector(initGeo, {
        clipBias: 0.004,
        textureWidth: 512,
        textureHeight: 512,
        color: 0x3b727e,
        multisample: 2,
      });
      this.poolReflector.rotation.x = -Math.PI * 0.5;
      this.poolReflector.position.y = 0.235;
      this.poolReflector.visible = false;
      this.poolReflector.frustumCulled = false;
      this.root.add(this.poolReflector);
    } else {
      this.poolReflector = null;
    }

    this.root.add(this.cartRoot);
    this.root.add(this.dynamicPropsRoot);
    this.setupTransitionTunnelForRegion(0, 0, this.activeLevelBiome);
  }

  private cellKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private eastEdgeKey(cx: number, cz: number): string {
    return `E:${cx},${cz}`;
  }

  private southEdgeKey(cx: number, cz: number): string {
    return `S:${cx},${cz}`;
  }

  public getWorldSeed(): number {
    return this.sessionSalt >>> 0;
  }

  public setWorldSeed(seed: number): void {
    this.sessionSalt = (Math.floor(Math.abs(seed)) || 1337) >>> 0;
  }

  public isInGravityInversionZone(wx: number, wz: number): boolean {
    for (let i = 0; i < this.gravityZones.length; i++) {
      const z = this.gravityZones[i];
      if (wx >= z.minX && wx <= z.maxX && wz >= z.minZ && wz <= z.maxZ) return true;
    }
    return false;
  }

  public getHazardAt(wx: number, wz: number): { submerged: boolean; cold: boolean } {
    if (this.currentWaterLevelM > 0.28) {
      for (let i = 0; i < this.dynamicFloodPlanes.length; i++) {
        const z = this.dynamicFloodPlanes[i];
        if (wx >= z.minX && wx <= z.maxX && wz >= z.minZ && wz <= z.maxZ) {
          return { submerged: true, cold: this.activeLevelBiome === 'water_treatment' || this.activeLevelBiome === 'cavern' };
        }
      }
    }
    for (let i = 0; i < this.submergedZones.length; i++) {
      const z = this.submergedZones[i];
      if (wx >= z.minX && wx <= z.maxX && wz >= z.minZ && wz <= z.maxZ) {
        return { submerged: true, cold: z.cold };
      }
    }
    if (this.activeLevelBiome === 'poolrooms') {
      // Deep central basin areas in cathedral poolrooms slowly stress oxygen if standing still
      const cx = Math.round(wx / CELL_SIZE);
      const cz = Math.round(wz / CELL_SIZE);
      if (this.isPoolCathedralCell(cx, cz)) {
        const lx = Math.abs(wx - cx * CELL_SIZE);
        const lz = Math.abs(wz - cz * CELL_SIZE);
        if (lx < 1.8 && lz < 1.8) return { submerged: true, cold: false };
      }
    }
    if (this.activeLevelBiome === 'cavern' || this.activeLevelBiome === 'airport') {
      return { submerged: false, cold: this.activeLevelBiome === 'cavern' };
    }
    return { submerged: false, cold: false };
  }

  public spawnShoppingCart(
    id: string,
    worldX: number,
    worldY: number,
    worldZ: number,
    yaw: number,
    cellKey = 'arena',
  ): ShoppingCartController {
    const existing = this.carts.get(id);
    if (existing) return existing;

    const rig = buildArticulatedShoppingCart(this.mats.aoContactShadow);
    rig.root.position.set(worldX, worldY, worldZ);
    rig.root.rotation.y = yaw;
    this.cartRoot.add(rig.root);

    const body = this.physics.addDynamicBody({
      id: `phys_${id}`,
      label: 'Shopping Cart',
      category: 'articulated_object',
      preset: 'metal_cart',
      x: worldX,
      y: worldY,
      z: worldZ,
      yaw,
      mesh: rig.root,
    });

    const controller = new ShoppingCartController(id, rig, body);
    this.carts.set(id, controller);
    this.cartCellOwner.set(id, cellKey);
    return controller;
  }

  public spawnDynamicProp(
    id: string,
    label: string,
    preset: 'plastic_bottle' | 'loose_box' | 'chair' | 'crate',
    worldX: number,
    worldY: number,
    worldZ: number,
    yaw: number,
    cellKey = 'arena',
  ): RigidBodyState {
    const existing = this.physics.bodies.get(id);
    if (existing) return existing;

    const meshGroup = new THREE.Group();
    meshGroup.name = `dyn_${id}`;

    if (preset === 'plastic_bottle') {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x9bd7e8,
        roughness: 0.18,
        metalness: 0.08,
        transparent: true,
        opacity: 0.85,
      });
      const capMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.48, metalness: 0.04 });
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.058, 0.22, 10), mat);
      cyl.position.y = 0.11;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.05, 0.045, 10), mat);
      neck.position.y = 0.24;
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.025, 8), capMat);
      cap.position.y = 0.27;
      meshGroup.add(cyl, neck, cap);
    } else if (preset === 'loose_box') {
      const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.3, 0.36), this.archMats.crateIndustrial);
      boxMesh.position.y = 0.15;
      const tape = new THREE.Mesh(
        new THREE.BoxGeometry(0.37, 0.025, 0.07),
        new THREE.MeshStandardMaterial({ color: 0xd9c29c, roughness: 0.65 }),
      );
      tape.position.y = 0.295;
      meshGroup.add(boxMesh, tape);
    } else if (preset === 'chair') {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.06, 0.46), this.mats.houseWoodFloor);
      seat.position.y = 0.46;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.46, 0.05), this.mats.houseWoodFloor);
      back.position.set(0, 0.72, -0.21);
      meshGroup.add(seat, back);
      for (const lx of [-0.2, 0.2]) {
        for (const lz of [-0.19, 0.19]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.45, 0.045), this.archMats.pipeMetal);
          leg.position.set(lx, 0.225, lz);
          meshGroup.add(leg);
        }
      }
    } else {
      const crateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.92, 0.92), this.archMats.crateIndustrial);
      crateMesh.position.y = 0.46;
      meshGroup.add(crateMesh);
    }

    meshGroup.position.set(worldX, worldY, worldZ);
    meshGroup.rotation.y = yaw;
    this.dynamicPropsRoot.add(meshGroup);

    const body = this.physics.addDynamicBody({
      id,
      label,
      category: preset === 'crate' || preset === 'chair' ? 'interactive_object' : 'dynamic_prop',
      preset: preset as PhysicsMaterialPreset,
      x: worldX,
      y: worldY,
      z: worldZ,
      yaw,
      mesh: meshGroup,
    });

    const canPickUp = preset === 'plastic_bottle' || preset === 'loose_box';
    const item: InteractableItem = {
      id: `dyn_int_${id}`,
      position: new THREE.Vector3(worldX, worldY + (canPickUp ? 0.25 : 0.65), worldZ),
      kind: canPickUp ? 'pickup_prop' : 'pushable_crate',
      prompt: canPickUp ? `[E] Pick up ${label}` : `[E] Shove ${label} (Physics)`,
      inspectText: canPickUp
        ? `Picked up ${label}. Press [E] near a shopping cart to load cargo, [E] to drop, or [G] to throw.`
        : `You shove the ${label.toLowerCase()} with physical weight.`,
      mesh: meshGroup,
      physicsBodyId: id,
      propPreset: preset,
    };

    this.dynamicPropInteractables.set(id, item);
    this.dynamicPropCellOwner.set(id, cellKey);
    return body;
  }

  public clearAllDynamicPhysics(): void {
    for (const cart of this.carts.values()) {
      this.cartRoot.remove(cart.rig.root);
      cart.rig.dispose();
    }
    this.carts.clear();
    this.cartCellOwner.clear();

    for (const item of this.dynamicPropInteractables.values()) {
      if (item.mesh) this.dynamicPropsRoot.remove(item.mesh);
    }
    this.dynamicPropInteractables.clear();
    this.dynamicPropCellOwner.clear();
    this.physics.clearAll();
    this.envAnimator.clearAll();
  }

  public setPlacementDebugVisible(visible: boolean): void {
    this.placementDebugVisible = visible;
    for (const cell of this.cells.values()) {
      if (cell.debugGroup) {
        cell.debugGroup.visible = visible;
      }
    }
  }

  public getRoomQualityAt(worldX: number, worldZ: number): number | null {
    const cell = this.getCellAtWorld(worldX, worldZ);
    return cell?.qualityScore?.overall ?? null;
  }

  private rebuildStaticWorldCaches(): void {
    const colliders: WallCollider[] = [];
    const lights: LightAnchor[] = [];
    for (const cell of this.cells.values()) {
      for (let i = 0; i < cell.colliders.length; i++) colliders.push(cell.colliders[i]);
      for (let i = 0; i < cell.lights.length; i++) lights.push(cell.lights[i]);
    }
    this.cachedStaticColliders = colliders;
    this.cachedAllLights = lights;
    this.staticWorldCachesDirty = false;
  }

  public getActiveStaticColliders(): WallCollider[] {
    // During incremental room streaming, keep the previous collision index stable.
    // Publish one rebuilt index after the current room queue drains, rather than
    // rebuilding the entire static broadphase once per generated room.
    if (this.staticWorldCachesDirty && this.pendingCellBuilds.length === 0) {
      this.rebuildStaticWorldCaches();
    }
    return this.cachedStaticColliders;
  }

  /**
   * Dedicated Shopping Cart Physics & Animation Test Arena:
   * Spawns a clean, brightly lit 3x3 Supermarket floor with 2 articulated shopping carts right ahead,
   * shelving aisles, checkout counter, dynamic chairs, and pickupable cartons & water bottles to load into carts!
   */
  public loadCartTestArena(): { dest: THREE.Vector3 } {
    this.clearAllDynamicPhysics();
    this.cartTestArenaActive = true;
    this.activeBlueprint = null;
    this.activeMission = null;
    this.campaignMode = false;
    this.biomePreference = 'supermarket';
    this.activeLevelBiome = 'supermarket';
    this.originCellX = 0;
    this.originCellZ = 0;

    for (const [key, cell] of this.cells.entries()) {
      this.disposeCell(cell);
      this.cells.delete(key);
      this.staticWorldCachesDirty = true;
    }
    this.edgeOpen.clear();

    // Open a clean 3x3 supermarket hall around (0, 0) for wide turning, reversing, and collision tests
    for (let cx = -1; cx <= 1; cx++) {
      for (let cz = -1; cz <= 1; cz++) {
        if (cx < 1) this.edgeOpen.set(edgeKey(cx, cz, cx + 1, cz), true);
        if (cz < 1) this.edgeOpen.set(edgeKey(cx, cz, cx, cz + 1), true);
      }
    }

    const dest = new THREE.Vector3(0, 0, 1.2);
    this.updateAround(dest, true);

    // Spawn 2 articulated shopping carts cleanly aligned right in front of the player
    this.spawnShoppingCart('arena_cart_primary', 0, 0, -2.4, Math.PI, 'arena');
    this.spawnShoppingCart('arena_cart_secondary', 2.2, 0, -2.6, Math.PI * 0.85, 'arena');

    // Spawn dynamic loose cargo boxes, plastic bottles, and chairs to test pickup, throwing, cart-loading & impacts
    this.spawnDynamicProp('arena_box_1', 'Supply Carton', 'loose_box', -1.45, 0, -2.0, 0.2, 'arena');
    this.spawnDynamicProp('arena_box_2', 'Canned Goods Box', 'loose_box', -1.85, 0, -2.45, -0.35, 'arena');
    this.spawnDynamicProp('arena_bottle_1', 'Water Bottle', 'plastic_bottle', -1.2, 0, -2.65, 0, 'arena');
    this.spawnDynamicProp('arena_bottle_2', 'Soda Bottle', 'plastic_bottle', -1.55, 0, -2.85, 0.5, 'arena');
    this.spawnDynamicProp('arena_chair_1', 'Breakroom Chair', 'chair', 2.4, 0, -5.2, 0.4, 'arena');
    this.spawnDynamicProp('arena_crate_1', 'Heavy Freight Crate', 'crate', -2.4, 0, -5.8, 0, 'arena');

    return { dest: new THREE.Vector3(0, 0, 1.2) };
  }

  public pushPhysicalObject(item: InteractableItem, dirX: number, dirZ: number): boolean {
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;

    // Unified Physics path: apply realistic weighted impulse instead of teleporting!
    if (item.physicsBodyId) {
      const body = this.physics.bodies.get(item.physicsBodyId);
      if (body) {
        const impulseMag = body.massKg * 2.45;
        this.physics.applyImpulse(body, nx * impulseMag, 0, nz * impulseMag);
        return true;
      }
    }

    if (!item.mesh) return false;
    const stepX = nx * 0.42;
    const stepZ = nz * 0.42;
    const nextWorldX = item.position.x + stepX;
    const nextWorldZ = item.position.z + stepZ;
    for (const cell of this.cells.values()) {
      for (const c of cell.colliders) {
        if (
          nextWorldX + 0.45 > c.minX &&
          nextWorldX - 0.45 < c.maxX &&
          nextWorldZ + 0.45 > c.minZ &&
          nextWorldZ - 0.45 < c.maxZ
        ) {
          return false;
        }
      }
    }
    item.mesh.position.x += stepX;
    item.mesh.position.z += stepZ;
    item.position.x = nextWorldX;
    item.position.z = nextWorldZ;
    return true;
  }

  public breakLightFixture(item: InteractableItem): boolean {
    if (item.triggered) return false;
    item.triggered = true;
    if (item.lightAnchorRef) {
      item.lightAnchorRef.isBroken = true;
      item.lightAnchorRef.baseIntensity = 0;
      if (item.lightAnchorRef.emissiveMat) {
        item.lightAnchorRef.emissiveMat.emissiveIntensity = 0;
      }
    }
    if (item.mesh) {
      item.mesh.visible = false;
    }
    return true;
  }

  public getBiomeDisplayName(biome: BiomeType): string {
    if (isNewArchitecturalBiome(biome)) {
      return NEW_BIOME_LABELS[biome].full;
    }
    switch (biome) {
      case 'poolrooms':
        return 'Level 37 · The Poolrooms';
      case 'school':
        return 'Level 52 · Retro School';
      case 'arcade':
        return 'Level 3999 · Neon Arcade';
      case 'library':
        return 'Level "THE END" · Library';
      case 'playrooms':
        return 'Level 94 · Indoor Playplace';
      case 'supermarket':
        return 'Level 40 · Abandoned Store';
      case 'mall':
        return 'Level 33 · Ruined Mall';
      case 'emerald':
        return 'Level ! · Emerald Corridor';
      case 'house':
        return 'Level 974 · Endless House';
      case 'neural':
        return this.activeNeuralSpec?.name ?? 'Sector Ω · Neural Synthesis';
      default:
        return 'Level 0 · The Backrooms';
    }
  }

  public getBiomeShortName(biome: BiomeType): string {
    if (isNewArchitecturalBiome(biome)) {
      return NEW_BIOME_LABELS[biome].short;
    }
    switch (biome) {
      case 'poolrooms':
        return 'Poolrooms';
      case 'school':
        return 'School';
      case 'arcade':
        return 'Arcade';
      case 'library':
        return 'The End Library';
      case 'playrooms':
        return 'Playrooms';
      case 'supermarket':
        return 'Supermarket';
      case 'mall':
        return 'Ruined Mall';
      case 'emerald':
        return 'Emerald Hall';
      case 'house':
        return 'House';
      case 'neural':
        return this.activeNeuralSpec?.shortName ?? 'AI Sector';
      default:
        return 'Backrooms';
    }
  }

  private ensureNeuralBlueprint(overrideSpec?: SynthesizedLevelBlueprint): SynthesizedLevelBlueprint {
    const nextSpec: SynthesizedLevelBlueprint =
      overrideSpec ??
      this.onRequestNeuralBlueprint?.() ?? {
        id: `nn_fallback_${Date.now()}`,
        seed: (Date.now() & 0xfffffff) ^ 0x4a2f19,
        generationIndex: 1,
        name: 'SECTOR Ω-42 · Folded Labyrinth',
        shortName: 'SECTOR Ω-42',
        topology: 'hyper_maze',
        ceilingHeight: 4.4,
        openness: 0.62,
        wallPattern: 'checker_optical',
        floorPattern: 'wet_slate',
        wallHsl: [0.64, 0.22, 0.3],
        floorHsl: [0.58, 0.18, 0.16],
        accentHsl: [0.14, 0.68, 0.52],
        lightColorHex: 0xc8daf6,
        fogColorHex: 0x0a0c14,
        fogDensity: 0.032,
        flickerChaos: 0.45,
        disorientationFactor: 0.72,
        hasWater: false,
        propTheme: 'floating_doors',
        counterTargetBiome: 'house',
        preferredTurnCounter: 'left',
      };

    this.neuralMats?.dispose();
    this.activeNeuralSpec = nextSpec;
    this.neuralMats = this.mats.synthesizeLevelMaterials(nextSpec);
    return nextSpec;
  }

  /**
   * Immediately synthesizes & activates a BRAND-NEW unique neural level on the go!
   * Disposes all prior geometry & previous runtime PBR textures with zero leaks.
   */
  public activateNeuralLevel(
    spec: SynthesizedLevelBlueprint,
    playerPos: THREE.Vector3,
  ): { dest: THREE.Vector3; spec: SynthesizedLevelBlueprint } {
    const applied = this.ensureNeuralBlueprint(spec);
    this.lastWarpedFromBiome = this.activeLevelBiome;
    this.activeLevelBiome = 'neural';
    this.portalJumpSerial++;

    for (const [key, cell] of this.cells.entries()) {
      this.disposeCell(cell);
      this.cells.delete(key);
      this.staticWorldCachesDirty = true;
    }
    this.edgeOpen.clear();

    const jumpX = Math.round(playerPos.x / CELL_SIZE) + 22 + (this.portalJumpSerial % 3) * 2;
    const jumpZ = Math.round(playerPos.z / CELL_SIZE) - 22 - (this.portalJumpSerial % 4) * 2;
    this.originCellX = jumpX;
    this.originCellZ = jumpZ;

    // Wide open sightlines ahead so the newly synthesized architecture & distant Predator shine
    this.edgeOpen.set(this.southEdgeKey(jumpX, jumpZ - 1), true);
    this.edgeOpen.set(this.southEdgeKey(jumpX, jumpZ - 2), true);
    this.edgeOpen.set(this.southEdgeKey(jumpX, jumpZ - 3), true);
    this.edgeOpen.set(this.eastEdgeKey(jumpX, jumpZ), true);
    this.edgeOpen.set(this.eastEdgeKey(jumpX - 1, jumpZ), true);

    this.edgeOpen.set(this.southEdgeKey(jumpX, jumpZ), false);
    this.forcedReturnDoorCellKey = this.cellKey(jumpX, jumpZ);

    this.setupTransitionTunnelForRegion(jumpX, jumpZ, 'neural');

    const dest = new THREE.Vector3(jumpX * CELL_SIZE, 1.66, jumpZ * CELL_SIZE + 1.2);
    this.lastCenterX = Number.NaN;
    this.lastCenterZ = Number.NaN;
    this.updateAround(dest, true);
    return { dest, spec: applied };
  }

  /**
   * Neural AI Spatial Sabotage: silently twists or seals the exact corridor cell that the
   * from-scratch Recurrent Neural Net predicted the player is about to turn into!
   * Never alters the cell the player currently occupies so collision stays 100% safe.
   */
  public sealOrTwistPredictedCell(
    predCx: number,
    predCz: number,
    playerPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
  ): boolean {
    const pcx = Math.round(playerPos.x / CELL_SIZE);
    const pcz = Math.round(playerPos.z / CELL_SIZE);
    if (predCx === pcx && predCz === pcz) return false;
    const key = this.cellKey(predCx, predCz);
    const targetCell = this.cells.get(key);
    if (!targetCell || targetCell.isTransitionTunnel) return false;

    const dx = predCx * CELL_SIZE - playerPos.x;
    const dz = predCz * CELL_SIZE - playerPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 6.5 || dist > 28) return false;

    // Only mutate edges connected to the predicted cell that do not enclose the player's own cell
    const affected = new Set<string>([key]);
    const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const dotForward = (dx * cameraForward.x + dz * cameraForward.z) / Math.max(0.01, dist);
    let toggled = false;

    for (const [ox, oz] of dirs) {
      const nx = predCx + ox;
      const nz = predCz + oz;
      if (nx === pcx && nz === pcz) continue;
      if (this.transitionTunnelCells.has(this.cellKey(nx, nz))) continue;
      // Never seal off the central spine or outer bounds in organized Campaign Chapters
      if (this.campaignMode && (predCx === this.originCellX || nx === this.originCellX)) continue;
      const isHoriz = ox !== 0;
      const eKey = isHoriz
        ? this.eastEdgeKey(Math.min(predCx, nx), predCz)
        : this.southEdgeKey(predCx, Math.min(predCz, nz));
      const curOpen = this.edgeOpen.get(eKey) ?? true;
      // Flip one edge to break the player's expected path!
      this.edgeOpen.set(eKey, !curOpen);
      const nKey = this.cellKey(nx, nz);
      if (this.cells.has(nKey)) affected.add(nKey);
      toggled = true;
      break;
    }

    if (!toggled) return false;

    for (const k of affected) {
      const oldCell = this.cells.get(k);
      if (!oldCell || oldCell.isTransitionTunnel) continue;
      this.cellEpochs.set(k, (this.cellEpochs.get(k) ?? 0) + 1);
      this.disposeCell(oldCell);
      const fresh = this.buildCell(oldCell.cx, oldCell.cz, dotForward > 0.25, true);
      this.cells.set(k, fresh);
      this.staticWorldCachesDirty = true;
      this.root.add(fresh.group);
      this.markCellMutated(oldCell.cx, oldCell.cz, 'RNN Predicted Path Sabotage');
    }

    this.layoutShiftCount++;
    this.rebuildPoolReflectorGeometry();
    return true;
  }

  /**
   * Actively rewrites a single cell (and optionally flips one safe cardinal wall edge)
   * with visible architectural rise animation & mutation tracking for the AI Mind Visualizer!
   * Never traps the player inside their current cell.
   */
  public forceRewriteCell(
    cx: number,
    cz: number,
    playerPos: THREE.Vector3,
    reason: string,
    toggleWall = true,
  ): boolean {
    const key = this.cellKey(cx, cz);
    const existing = this.cells.get(key);
    if (!existing || existing.isTransitionTunnel) return false;

    const pcx = Math.round(playerPos.x / CELL_SIZE);
    const pcz = Math.round(playerPos.z / CELL_SIZE);
    const affected = new Set<string>([key]);

    if (
      toggleWall &&
      (cx !== pcx || cz !== pcz) &&
      existing.biome !== 'supermarket' &&
      existing.biome !== 'library' &&
      existing.biome !== 'playrooms'
    ) {
      const dirs: Array<[number, number]> = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      const startIdx = Math.abs(cx * 7 + cz * 13 + this.layoutShiftCount) % dirs.length;
      for (let i = 0; i < dirs.length; i++) {
        const [ox, oz] = dirs[(startIdx + i) % dirs.length];
        const nx = cx + ox;
        const nz = cz + oz;
        if (nx === pcx && nz === pcz) continue;
        if (this.transitionTunnelCells.has(this.cellKey(nx, nz))) continue;
        const isHoriz = ox !== 0;
        const eKey = isHoriz
          ? this.eastEdgeKey(Math.min(cx, nx), cz)
          : this.southEdgeKey(cx, Math.min(cz, nz));
        const curOpen = this.edgeOpen.get(eKey) ?? true;
        this.edgeOpen.set(eKey, !curOpen);
        const nKey = this.cellKey(nx, nz);
        if (this.cells.has(nKey) && (nx !== pcx || nz !== pcz)) {
          affected.add(nKey);
        }
        break;
      }
    }

    for (const k of affected) {
      const oldCell = this.cells.get(k);
      if (!oldCell || oldCell.isTransitionTunnel) continue;
      this.cellEpochs.set(k, (this.cellEpochs.get(k) ?? 0) + 1);
      this.disposeCell(oldCell);
      const fresh = this.buildCell(oldCell.cx, oldCell.cz, true, true);
      this.cells.set(k, fresh);
      this.staticWorldCachesDirty = true;
      this.root.add(fresh.group);
      this.markCellMutated(oldCell.cx, oldCell.cz, reason);
    }

    this.layoutShiftCount++;
    this.rebuildPoolReflectorGeometry();
    return true;
  }

  public getVisualizerCells(centerCx: number, centerCz: number): VisualizerCellSnapshot[] {
    const out: VisualizerCellSnapshot[] = [];
    for (let dx = -ACTIVE_RADIUS; dx <= ACTIVE_RADIUS; dx++) {
      for (let dz = -ACTIVE_RADIUS; dz <= ACTIVE_RADIUS; dz++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const key = this.cellKey(cx, cz);
        const cell = this.cells.get(key);
        if (!cell) continue;

        const mut = this.recentCellMutations.get(key);
        const ageSec = mut ? Math.max(0, this.worldClockSec - mut.timeSec) : undefined;
        const activeMut = ageSec !== undefined && ageSec < 18.0;

        out.push({
          cx,
          cz,
          biome: cell.biome,
          openN: this.isEdgeOpen(cx, cz, cx, cz - 1),
          openS: this.isEdgeOpen(cx, cz, cx, cz + 1),
          openE: this.isEdgeOpen(cx, cz, cx + 1, cz),
          openW: this.isEdgeOpen(cx, cz, cx - 1, cz),
          corrupted: cell.corrupted,
          visits: this.visitCounts.get(key) ?? 0,
          mutatedAgoSec: activeMut ? ageSec : undefined,
          mutationReason: activeMut ? mut?.reason : undefined,
        });
      }
    }
    return out;
  }

  /**
   * Strict Door-Only Seamless Rule:
   * Players NEVER transition to a different level by walking down an open hallway or tunnel.
   * ONLY opening an actual closed Hinged Threshold Door takes the player to another area!
   */
  private setupTransitionTunnelForRegion(_originX: number, _originZ: number, _curBiome: BiomeType): void {
    this.transitionTunnelCells.clear();
    this.activeTunnelTrigger = null;
  }

  public checkTransitionTunnelArrival(
    _playerPos: THREE.Vector3,
  ): { dest: THREE.Vector3; actualBiome: BiomeType } | null {
    return null;
  }

  /**
   * Checks if the player climbed all the way to the top of a Non-Euclidean Escher Staircase
   * (repeating stairwell cells with ceiling mirrors) and seamlessly warps them into a shifted
   * wing/orientation while keeping them inside the exact same architectural world!
   */
  public checkNonEuclideanStairLoop(
    playerPos: THREE.Vector3,
    footY: number,
  ): { triggered: boolean; dest: THREE.Vector3; yawDelta: number; message: string } | null {
    if (footY < 2.55) return null;
    const cx = Math.round(playerPos.x / CELL_SIZE);
    const cz = Math.round(playerPos.z / CELL_SIZE);
    const cell = this.cells.get(this.cellKey(cx, cz));
    if (!cell) return null;

    // Trigger Escher non-Euclidean wrap ONLY on designated anomalous upper gallery endpoints
    const isEscherEndpoint =
      this.isUpperGalleryCell(cx, cz, cell.biome) &&
      Math.abs(cx + cz) % 2 === 1 &&
      playerPos.z < cz * CELL_SIZE - 2.6;

    if (!isEscherEndpoint) return null;

    // Warp seamlessly to Floor 1 of a shifted corridor one wing over (rotated 180° — Penrose stair paradox!)
    const targetCx = cx;
    const targetCz = cz + 2;
    this.corruptCellInPlace(targetCx, targetCz, 'Non-Euclidean Penrose Stair Loop');
    return {
      triggered: true,
      dest: new THREE.Vector3(targetCx * CELL_SIZE, 1.66, targetCz * CELL_SIZE + 1.4),
      yawDelta: Math.PI,
      message: 'NON-EUCLIDEAN STAIR LOOP · CLIMBING UP RETURNED YOU TO FLOOR 1 FACING BACKWARD',
    };
  }

  private getHouseRoomType(cx: number, cz: number): HouseRoomType {
    const relX = cx - this.originCellX;
    const relZ = cz - this.originCellZ;
    // Authentic domestic architectural plan: narrow central hallway spine every 3rd column
    // with a 2-story foyer stairwell along the spine and distinct rooms branching left & right!
    if (Math.abs(relX) % 3 === 0) {
      if (relZ !== 0 && ((relZ % 4) + 4) % 4 === 2) return 'stairs';
      return 'hallway';
    }
    const roomOrder: HouseRoomType[] = ['living', 'kitchen', 'bedroom', 'dining'];
    const idx = Math.abs(cx * 3 + cz * 5 + this.sessionSalt) % roomOrder.length;
    return roomOrder[idx];
  }

  private getSchoolRoomType(cx: number, cz: number): SchoolRoomType {
    const relX = cx - this.originCellX;
    const relZ = cz - this.originCellZ;
    // Authentic school architecture: wide central locker corridor spine (every 3rd column)
    // with periodic 2-story stairwells, flanked by genuine enclosed classrooms!
    if (Math.abs(relX) % 3 === 0) {
      if (relZ !== 0 && ((relZ % 4) + 4) % 4 === 2) return 'stairwell';
      return 'corridor';
    }
    return 'classroom';
  }

  private isStairwellCell(cx: number, cz: number, biome: BiomeType): boolean {
    if (cx === this.originCellX && cz === this.originCellZ) return false;
    if (biome === 'house') return this.getHouseRoomType(cx, cz) === 'stairs';
    if (biome === 'school') return this.getSchoolRoomType(cx, cz) === 'stairwell';
    if (biome === 'mall') return cx === this.originCellX && cz === this.originCellZ - 2;
    const relX = cx - this.originCellX;
    const relZ = cz - this.originCellZ;
    // Every other level gets crisp 2-story stairwell bays along the main axis every 4 cells!
    return Math.abs(relX) % 3 === 0 && ((relZ % 4) + 4) % 4 === 2;
  }

  private isUpperGalleryCell(cx: number, cz: number, biome: BiomeType): boolean {
    // The cell immediately NORTH of any stairwell cell carries the connected Floor 2 mezzanine/balcony!
    return this.isStairwellCell(cx, cz + 1, biome);
  }

  private getFloor2Height(biome: BiomeType): number {
    switch (biome) {
      case 'house':
        return HOUSE_FLOOR2_Y;
      case 'school':
        return SCHOOL_FLOOR2_Y;
      case 'mall':
        return MALL_FLOOR2_Y;
      case 'backrooms':
        return BACKROOMS_FLOOR2_Y;
      default:
        return GENERAL_FLOOR2_Y;
    }
  }

  private isPoolCathedralCell(cx: number, cz: number): boolean {
    // Alternating curved cream-brick tile corridors (3.3m) leading into soaring 11.5m cathedral pool halls!
    return Math.abs(cx - this.originCellX) >= 1 || cz <= this.originCellZ - 2;
  }

  private isArcadeLobbyCell(cx: number, cz: number): boolean {
    // Classic neon emerald/purple checkered arcade corridor opens into wide Star-Carpet Cinema Lobby!
    return Math.abs(cx - this.originCellX) >= 2 || cz <= this.originCellZ - 3;
  }

  public getCellHeightAt(cx: number, cz: number, biomeOverride?: BiomeType): number {
    const biome = biomeOverride ?? this.getBiomeAt(cx, cz);
    if (isNewArchitecturalBiome(biome)) {
      return NEW_BIOME_LABELS[biome].ceiling;
    }
    const isMultiStory = this.isStairwellCell(cx, cz, biome) || this.isUpperGalleryCell(cx, cz, biome);

    switch (biome) {
      case 'house':
        return isMultiStory ? HOUSE_STAIR_HEIGHT : HOUSE_HEIGHT;
      case 'emerald':
        return isMultiStory ? GENERAL_FLOOR2_Y * 2 : EMERALD_HEIGHT;
      case 'backrooms': {
        if (isMultiStory) return BACKROOMS_FLOOR2_Y * 2 + 0.2;
        if (this.aiPhase >= 1 && (cx !== this.originCellX || cz !== this.originCellZ)) {
          const h = Math.abs(hashCellUnique(this.sessionSalt + 313, cx, cz, 5)) % 10;
          if (h < 2) return 2.65; // Oppressive low-ceiling claustrophobic narrow hall
          if (h === 9) return 4.15; // Uncannily tall impossible commercial shaft
        }
        return BACKROOMS_HEIGHT;
      }
      case 'arcade':
        return isMultiStory ? GENERAL_FLOOR2_Y * 2 + 0.2 : this.isArcadeLobbyCell(cx, cz) ? 4.4 : ARCADE_HEIGHT;
      case 'school':
        return isMultiStory ? SCHOOL_FLOOR2_Y * 2 : SCHOOL_HEIGHT;
      case 'playrooms':
        return isMultiStory ? GENERAL_FLOOR2_Y * 2 + 0.4 : PLAYROOMS_HEIGHT;
      case 'library':
        return isMultiStory ? GENERAL_FLOOR2_Y * 2 + 0.4 : LIBRARY_HEIGHT;
      case 'supermarket':
        return isMultiStory ? GENERAL_FLOOR2_Y * 2 + 0.4 : SUPERMARKET_HEIGHT;
      case 'mall':
        return MALL_HEIGHT;
      case 'poolrooms':
        return this.isPoolCathedralCell(cx, cz) || isMultiStory ? POOL_HEIGHT : POOL_CORRIDOR_HEIGHT;
      case 'neural':
        return isMultiStory
          ? Math.max(GENERAL_FLOOR2_Y * 2 + 0.2, this.activeNeuralSpec?.ceilingHeight ?? 6.8)
          : (this.activeNeuralSpec?.ceilingHeight ?? 4.2);
    }
  }

  public getBiomeAt(_cx: number, _cz: number): BiomeType {
    if (this.biomePreference !== 'seamless') {
      return this.biomePreference;
    }
    // Strict Door-Only Seamless Rule:
    // While inside a region (e.g., Backrooms, School, House, Poolrooms), every connected room
    // and floor belongs coherently to `activeLevelBiome`. ONLY opening a closed Threshold Door
    // transitions the player into another area!
    return this.activeLevelBiome;
  }

  public resolveShiftedPortalDestination(
    doorKey: string | undefined,
    initialTarget: BiomeType,
    currentBiome: BiomeType,
  ): BiomeType {
    const key = doorKey ?? `${currentBiome}:anon`;
    const uses = this.doorUseCounts.get(key) ?? 0;
    this.doorUseCounts.set(key, uses + 1);

    if (uses === 0 && initialTarget !== currentBiome) {
      return initialTarget;
    }

    const candidates = ALL_BIOMES.filter(
      (b) => b !== currentBiome && b !== initialTarget && b !== this.lastWarpedFromBiome,
    );
    const pool = candidates.length > 0 ? candidates : ALL_BIOMES.filter((b) => b !== currentBiome);
    const idx = (uses + this.portalJumpSerial) % pool.length;
    return pool[idx];
  }

  /**
   * Transitions the player cleanly into a brand-new coherent region of `actualBiome`
   * (used by both closed hinged Threshold Doors AND 24m Dark Transition Corridors!).
   */
  public warpThroughPortal(
    targetBiome: BiomeType,
    playerPos: THREE.Vector3,
    doorKey?: string,
  ): { dest: THREE.Vector3; actualBiome: BiomeType } {
    const prevBiome = this.activeLevelBiome;
    const actualBiome = this.resolveShiftedPortalDestination(doorKey, targetBiome, prevBiome);
    this.lastWarpedFromBiome = prevBiome;
    this.activeLevelBiome = actualBiome;
    this.portalJumpSerial++;

    if (actualBiome === 'neural') {
      // Every entry into a neural sector synthesizes a brand-new, never-seen architecture & textures!
      this.ensureNeuralBlueprint();
    }

    // Clear previous world cleanly so the new level is 100% pure, spacious, and seamless!
    for (const [key, cell] of this.cells.entries()) {
      this.disposeCell(cell);
      this.cells.delete(key);
      this.staticWorldCachesDirty = true;
    }
    this.edgeOpen.clear();

    const jumpX = Math.round(playerPos.x / CELL_SIZE) + 18 + (this.portalJumpSerial % 3) * 2;
    const jumpZ = Math.round(playerPos.z / CELL_SIZE) - 18 - (this.portalJumpSerial % 4) * 2;
    this.originCellX = jumpX;
    this.originCellZ = jumpZ;

    // Guarantee generous open sightline ahead (for subtle distant Stalker & iconic architecture!)
    this.edgeOpen.set(this.southEdgeKey(jumpX, jumpZ - 1), true);
    this.edgeOpen.set(this.southEdgeKey(jumpX, jumpZ - 2), true);
    this.edgeOpen.set(this.southEdgeKey(jumpX, jumpZ - 3), true);
    this.edgeOpen.set(this.eastEdgeKey(jumpX, jumpZ), true);
    this.edgeOpen.set(this.eastEdgeKey(jumpX - 1, jumpZ), true);

    // Mount a closed shifting Return Door on the wall directly behind arrival
    this.edgeOpen.set(this.southEdgeKey(jumpX, jumpZ), false);
    this.forcedReturnDoorCellKey = this.cellKey(jumpX, jumpZ);

    this.setupTransitionTunnelForRegion(jumpX, jumpZ, actualBiome);

    const dest = new THREE.Vector3(jumpX * CELL_SIZE, 1.66, jumpZ * CELL_SIZE + 1.2);
    this.lastCenterX = Number.NaN;
    this.lastCenterZ = Number.NaN;
    this.updateAround(dest, true);
    return { dest, actualBiome };
  }

  public recordPlayerCell(playerPos: THREE.Vector3): {
    cell: CellRecord | undefined;
    visitCount: number;
    justRevisited: boolean;
  } {
    const cx = Math.round(playerPos.x / CELL_SIZE);
    const cz = Math.round(playerPos.z / CELL_SIZE);
    const key = this.cellKey(cx, cz);

    if (key !== this.lastVisitedKey) {
      this.lastVisitedKey = key;
      const nextCount = (this.visitCounts.get(key) ?? 0) + 1;
      this.visitCounts.set(key, nextCount);

      const cell = this.cells.get(key);
      if (nextCount >= 2 && cell && !cell.corrupted && !cell.isTransitionTunnel) {
        this.corruptCellInPlace(cx, cz);
        return { cell: this.cells.get(key), visitCount: nextCount, justRevisited: true };
      }
      return { cell, visitCount: nextCount, justRevisited: false };
    }

    return {
      cell: this.cells.get(key),
      visitCount: this.visitCounts.get(key) ?? 1,
      justRevisited: false,
    };
  }

  public corruptCellInPlace(cx: number, cz: number, reason = 'Loop Corruption'): void {
    const key = this.cellKey(cx, cz);
    const existing = this.cells.get(key);
    if (!existing || existing.isTransitionTunnel) return;
    const nextEpoch = (this.cellEpochs.get(key) ?? 0) + 1;
    this.cellEpochs.set(key, nextEpoch);
    this.disposeCell(existing);
    const fresh = this.buildCell(cx, cz, false, true);
    this.cells.set(key, fresh);
    this.staticWorldCachesDirty = true;
    this.root.add(fresh.group);
    this.markCellMutated(cx, cz, reason);
    this.rebuildPoolReflectorGeometry();
  }

  public corruptNearbyCells(playerPos: THREE.Vector3): number {
    const pcx = Math.round(playerPos.x / CELL_SIZE);
    const pcz = Math.round(playerPos.z / CELL_SIZE);
    let count = 0;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (dx === 0 && dz === 0) continue;
        const key = this.cellKey(pcx + dx, pcz + dz);
        if (this.cells.has(key)) {
          this.corruptCellInPlace(pcx + dx, pcz + dz);
          count++;
        }
      }
    }
    return count;
  }

  /**
   * Called by the Predator's 2-minute comfort-room infiltration cycle (and revisit erosion):
   * Updates the smooth Sigmoid erosion value for `targetBiome` and quietly mutates 2 nearby
   * non-occupied cells in place so the player's comfort zone gradually absorbs their avoided fear!
   */
  public applyPredatorInfiltration(
    targetBiome: BiomeType,
    erosion01: number,
    bleedBiome: BiomeType,
    avoidedBiome: BiomeType | null,
    playerPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
  ): void {
    this.biomeErosion[targetBiome] = erosion01;
    this.hostileBiome = targetBiome;
    this.traumaBleedBiome = bleedBiome;
    this.avoidedBiome = avoidedBiome;

    if (this.activeLevelBiome !== targetBiome) return;

    const pcx = Math.round(playerPos.x / CELL_SIZE);
    const pcz = Math.round(playerPos.z / CELL_SIZE);
    let mutated = 0;
    for (const cell of this.cells.values()) {
      if (cell.isTransitionTunnel || cell.biome !== targetBiome) continue;
      if (cell.cx === pcx && cell.cz === pcz) continue;
      const dx = cell.cx * CELL_SIZE - playerPos.x;
      const dz = cell.cz * CELL_SIZE - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 7 || dist > 26) continue;
      const dot = (dx * cameraForward.x + dz * cameraForward.z) / Math.max(0.01, dist);
      // Prefer mutating cells outside the player's direct forward view so changes feel uncanny!
      if (dot < 0.35) {
        this.corruptCellInPlace(cell.cx, cell.cz, 'Predator Comfort-Zone Erosion');
        mutated++;
        if (mutated >= 2) break;
      }
    }
  }

  private isEdgeOpen(
    cx1: number,
    cz1: number,
    cx2: number,
    cz2: number,
    forceRegen = false,
  ): boolean {
    const isHorizontal = cx2 !== cx1;
    const key = isHorizontal
      ? this.eastEdgeKey(Math.min(cx1, cx2), cz1)
      : this.southEdgeKey(cx1, Math.min(cz1, cz2));

    if (!forceRegen && this.edgeOpen.has(key)) {
      return this.edgeOpen.get(key)!;
    }

    // PART 1 PROCEDURAL SECTOR BLUEPRINT ROUTING:
    // Strictly honors the BFS-verified, multi-loop architectural floorplan graph so every
    // mission room, stairwell, pump room, security room, and extraction hall is 100% reachable.
    if (this.activeBlueprint) {
      const dx1 = cx1 - this.originCellX;
      const dz1 = cz1 - this.originCellZ;
      const dx2 = cx2 - this.originCellX;
      const dz2 = cz2 - this.originCellZ;
      const open = this.activeBlueprint.edges.has(edgeKey(dx1, dz1, dx2, dz2));
      this.edgeOpen.set(key, open);
      return open;
    }

    // ORGANISED CAMPAIGN FLOORPLAN RULE:
    // Each chapter is a crisp, navigable multi-wing architectural complex with solid outer
    // perimeter walls, a straight Central Spine (dx=0, dz=0..-4), and guaranteed cross-hallways
    // reaching every West/East wing objective and supply room!
    if (this.campaignMode) {
      const ch = this.getCurrentChapter();
      const dx1 = cx1 - this.originCellX;
      const dz1 = cz1 - this.originCellZ;
      const dx2 = cx2 - this.originCellX;
      const dz2 = cz2 - this.originCellZ;
      const in1 = dx1 >= ch.minDx && dx1 <= ch.maxDx && dz1 >= ch.minDz && dz1 <= ch.maxDz;
      const in2 = dx2 >= ch.minDx && dx2 <= ch.maxDx && dz2 >= ch.minDz && dz2 <= ch.maxDz;
      if (!in1 || !in2) {
        this.edgeOpen.set(key, false);
        return false;
      }

      // Main Central Spine (dx=0) is ALWAYS open straight from Spawn (0,0) to Master Exit Hall (0,-4)!
      if (dx1 === 0 && dx2 === 0 && !isHorizontal) {
        this.edgeOpen.set(key, true);
        return true;
      }

      // Clean cross-corridors branching East & West from the central spine at dz = -1, -2, -3
      if (isHorizontal && (dz1 === -1 || dz1 === -2 || dz1 === -3)) {
        this.edgeOpen.set(key, true);
        return true;
      }

      // School & House keep classrooms/rooms partitioned cleanly from one another along N-S
      // so every room opens authentically off the central locker hall / residential hallway!
      if (ch.biome === 'school' || ch.biome === 'house') {
        const openSide = !isHorizontal && Math.abs(dx1) >= 1 ? false : false;
        this.edgeOpen.set(key, openSide);
        return openSide;
      }

      // Backrooms, Poolrooms, Mall & Neural Core have organized N-S wing loops on outer wings
      // so you can flank the Predator instead of getting dead-ended!
      if (!isHorizontal && Math.abs(dx1) === 2 && dz1 >= -3 && dz2 >= -3) {
        this.edgeOpen.set(key, true);
        return true;
      }
      if (!isHorizontal && Math.abs(dx1) === 1 && (dz1 === -2 || dz2 === -2)) {
        this.edgeOpen.set(key, true);
        return true;
      }
    }

    // Keep arrival sightline wide open for 4 cells forward so every level reveals its grand architecture!
    if (
      cx1 === this.originCellX &&
      cx2 === this.originCellX &&
      Math.min(cz1, cz2) >= this.originCellZ - 4 &&
      Math.max(cz1, cz2) <= this.originCellZ
    ) {
      this.edgeOpen.set(key, true);
      return true;
    }

    const biome = this.getBiomeAt(cx1, cz1);
    const biome2 = this.getBiomeAt(cx2, cz2);
    const epoch =
      (this.cellEpochs.get(this.cellKey(cx1, cz1)) ?? 0) +
      (this.cellEpochs.get(this.cellKey(cx2, cz2)) ?? 0);
    const rng = new SeededRandom(
      hashCellUnique(
        this.sessionSalt + 701,
        Math.min(cx1, cx2) * 3 + (isHorizontal ? 1 : 2),
        Math.min(cz1, cz2) * 3,
        epoch,
      ),
    );

    // Cross-world architectural seam in Phase 2+: connect fused worlds cleanly via doorway openings (~48%)
    if (biome !== biome2) {
      const openSeam = rng.chance(0.48);
      this.edgeOpen.set(key, openSeam);
      return openSeam;
    }

    // 1. Vast Open-Plan Levels (Supermarket, Library, Playrooms, Mall) — 92%-96% open, zero stiff grid boxes!
    if (biome === 'supermarket' || biome === 'library' || biome === 'playrooms') {
      // Only perimeter edge walls far out; interiors are huge seamless open halls!
      const distFromOrigin = Math.max(
        Math.abs(cx1 - this.originCellX),
        Math.abs(cz1 - this.originCellZ),
      );
      const open = distFromOrigin < 3 ? true : rng.chance(0.9);
      this.edgeOpen.set(key, open);
      return open;
    }

    if (biome === 'mall') {
      const open = rng.chance(0.88);
      this.edgeOpen.set(key, open);
      return open;
    }

    // 2. Emerald Emergency & Glass-Block Corridor: long haunting straight corridors with occasional cross-halls!
    if (biome === 'emerald') {
      const open = !isHorizontal ? true : rng.chance(0.24);
      this.edgeOpen.set(key, open);
      return open;
    }

    // 3. School: long straight locker/stripe corridors (N-S spines) flanked by genuine ENCLOSED classrooms!
    if (biome === 'school') {
      const r1 = this.getSchoolRoomType(cx1, cz1);
      const r2 = this.getSchoolRoomType(cx2, cz2);
      const isSpine1 = r1 === 'corridor' || r1 === 'stairwell';
      const isSpine2 = r2 === 'corridor' || r2 === 'stairwell';
      // Keep main corridor spine open straight along N-S
      if (isSpine1 && isSpine2 && !isHorizontal) {
        this.edgeOpen.set(key, true);
        return true;
      }
      // Every classroom opens cleanly into the central locker corridor via a real glass-window doorway wall!
      if ((r1 === 'corridor' && r2 === 'classroom') || (r1 === 'classroom' && r2 === 'corridor')) {
        this.edgeOpen.set(key, true);
        return true;
      }
      // Keep adjacent classrooms properly partitioned from each other (no hollow stuck-together boxes!)
      // with rare rear connecting prep-room doors (~14%)
      const openJoin = r1 === 'classroom' && r2 === 'classroom' ? rng.chance(0.14) : false;
      this.edgeOpen.set(key, openJoin);
      return openJoin;
    }

    // 4. Arcade: long narrow emerald/purple hallway opening into huge Star-Carpet Cinema Lobby!
    if (biome === 'arcade') {
      const l1 = this.isArcadeLobbyCell(cx1, cz1);
      const l2 = this.isArcadeLobbyCell(cx2, cz2);
      if (l1 && l2) {
        this.edgeOpen.set(key, rng.chance(0.92));
        return this.edgeOpen.get(key)!;
      }
      const open = !isHorizontal ? true : rng.chance(0.32);
      this.edgeOpen.set(key, open);
      return open;
    }

    // 5. Poolrooms: curved cream-tile corridor opening into vast open cathedral pool halls!
    if (biome === 'poolrooms') {
      const open = this.isPoolCathedralCell(cx1, cz1) ? rng.chance(0.88) : !isHorizontal ? true : rng.chance(0.45);
      this.edgeOpen.set(key, open);
      return open;
    }

    // 6. Neural AI-Synthesized Topologies — dynamically shaped to counter & disorient the player!
    if (biome === 'neural') {
      const spec = this.activeNeuralSpec;
      const topo = spec?.topology ?? 'hyper_maze';
      let open = true;
      if (topo === 'impossible_atrium' || topo === 'megalith_hall') {
        open = rng.chance(spec?.openness ?? 0.86);
      } else if (topo === 'mirror_corridor') {
        open = !isHorizontal ? rng.chance(0.92) : rng.chance(0.28);
      } else if (topo === 'flooded_archive') {
        open = rng.chance(0.76);
      } else if (topo === 'tilted_domestic') {
        const onAxis = isHorizontal ? cz1 % 2 === 0 : cx1 % 2 === 0;
        open = rng.chance(onAxis ? 0.72 : 0.36);
      } else {
        // hyper_maze: subtly starves the player's habitual turn direction to induce disorientation!
        const counterBias =
          spec?.preferredTurnCounter === 'left'
            ? isHorizontal && cx1 < this.originCellX
              ? -0.18
              : 0.08
            : isHorizontal && cx1 > this.originCellX
              ? -0.18
              : 0.08;
        open = rng.chance(THREE.MathUtils.clamp((spec?.openness ?? 0.58) + counterBias, 0.25, 0.9));
      }
      this.edgeOpen.set(key, open);
      return open;
    }

    // 7. House: Authentic Residential Floorplan (straight central hallway spine + foyer stairs,
    // real bedrooms/kitchen/living/dining rooms branching left & right via framed interior doorways!)
    if (biome === 'house') {
      const h1 = this.getHouseRoomType(cx1, cz1);
      const h2 = this.getHouseRoomType(cx2, cz2);
      const isSpine1 = h1 === 'hallway' || h1 === 'stairs';
      const isSpine2 = h2 === 'hallway' || h2 === 'stairs';
      if (isSpine1 && isSpine2 && !isHorizontal) {
        this.edgeOpen.set(key, true);
        return true;
      }
      if ((h1 === 'hallway' && !isSpine2) || (h2 === 'hallway' && !isSpine1)) {
        this.edgeOpen.set(key, true);
        return true;
      }
      // Occasional open parlor/dining archway between adjacent living/dining/kitchen rooms
      const openDomestic =
        (h1 === 'living' && h2 === 'dining') ||
        (h1 === 'dining' && h2 === 'living') ||
        (h1 === 'dining' && h2 === 'kitchen') ||
        (h1 === 'kitchen' && h2 === 'dining')
          ? true
          : rng.chance(0.18);
      this.edgeOpen.set(key, openDomestic);
      return openDomestic;
    }

    // 8. Backrooms: authentic narrow winding maze corridors with open stairwell spines
    const stair1 = this.isStairwellCell(cx1, cz1, biome) || this.isUpperGalleryCell(cx1, cz1, biome);
    const stair2 = this.isStairwellCell(cx2, cz2, biome) || this.isUpperGalleryCell(cx2, cz2, biome);
    if (stair1 && stair2 && !isHorizontal) {
      this.edgeOpen.set(key, true);
      return true;
    }
    const onBackbone = isHorizontal ? cz1 % 2 === 0 : cx1 % 2 === 0;
    const open = rng.chance(onBackbone ? 0.72 : 0.38);
    this.edgeOpen.set(key, open);
    return open;
  }

  private rebuildPoolReflectorGeometry(): void {
    if (!this.poolReflector) return;

    const poolCells: CellRecord[] = [];
    for (const cell of this.cells.values()) {
      if (
        !cell.isTransitionTunnel &&
        ((cell.biome === 'poolrooms' && this.isPoolCathedralCell(cell.cx, cell.cz)) ||
          (cell.biome === 'neural' && this.activeNeuralSpec?.hasWater))
      ) {
        poolCells.push(cell);
      }
    }

    if (poolCells.length === 0) {
      this.poolReflector.visible = false;
      return;
    }

    const half = CELL_SIZE * 0.5;
    const positions = new Float32Array(poolCells.length * 6 * 3);
    const normals = new Float32Array(poolCells.length * 6 * 3);
    const uvs = new Float32Array(poolCells.length * 6 * 2);

    let pIdx = 0;
    let uIdx = 0;
    for (const cell of poolCells) {
      const wx = cell.cx * CELL_SIZE;
      const wz = cell.cz * CELL_SIZE;
      const x0 = wx - half;
      const x1 = wx + half;
      const y0 = -wz - half;
      const y1 = -wz + half;

      const verts: Array<[number, number, number, number]> = [
        [x0, y0, 0, 0],
        [x1, y0, 1, 0],
        [x1, y1, 1, 1],
        [x0, y0, 0, 0],
        [x1, y1, 1, 1],
        [x0, y1, 0, 1],
      ];

      for (const [vx, vy, u, v] of verts) {
        positions[pIdx] = vx;
        positions[pIdx + 1] = vy;
        positions[pIdx + 2] = 0;
        normals[pIdx] = 0;
        normals[pIdx + 1] = 0;
        normals[pIdx + 2] = 1;
        pIdx += 3;
        uvs[uIdx] = u;
        uvs[uIdx + 1] = v;
        uIdx += 2;
      }
    }

    const oldGeo = this.poolReflector.geometry;
    const nextGeo = new THREE.BufferGeometry();
    nextGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    nextGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    nextGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    nextGeo.computeBoundingSphere();
    this.poolReflector.geometry = nextGeo;
    oldGeo.dispose();
    this.poolReflector.visible = true;
  }

  private buildPendingStreamCells(playerPos: THREE.Vector3, budget: number): number {
    let built = 0;
    while (built < budget && this.pendingCellBuilds.length > 0) {
      const request = this.pendingCellBuilds.shift()!;
      this.pendingCellKeys.delete(request.key);
      if (!this.wantedCellKeys.has(request.key) || this.cells.has(request.key)) continue;

      const visits = this.visitCounts.get(request.key) ?? 0;
      const cell = this.buildCell(request.cx, request.cz, false, visits >= 2);
      this.cells.set(request.key, cell);
      this.staticWorldCachesDirty = true;
      this.root.add(cell.group);
      this.poolReflectorDirty = true;
      built++;
    }

    // Pool reflection geometry is expensive to rebuild because it spans every streamed water
    // cell. Rebuild once after the current streaming batch, not once for every generated room.
    if (this.poolReflectorDirty && this.pendingCellBuilds.length === 0) {
      this.rebuildPoolReflectorGeometry();
      this.poolReflectorDirty = false;
    }
    return built;
  }

  public updateAround(
    playerPos: THREE.Vector3,
    forceRebuild = false,
    allowStreamingBuild = true,
  ): void {
    const streamBuildBudget = allowStreamingBuild ? this.streamedCellBuildBudget : 0;
    const centerX = Math.round(playerPos.x / CELL_SIZE);
    const centerZ = Math.round(playerPos.z / CELL_SIZE);

    if (!forceRebuild && centerX === this.lastCenterX && centerZ === this.lastCenterZ) {
      this.buildPendingStreamCells(playerPos, streamBuildBudget);
      return;
    }

    this.lastCenterX = centerX;
    this.lastCenterZ = centerZ;
    this.wantedCellKeys.clear();

    for (let dx = -ACTIVE_RADIUS; dx <= ACTIVE_RADIUS; dx++) {
      for (let dz = -ACTIVE_RADIUS; dz <= ACTIVE_RADIUS; dz++) {
        const cx = centerX + dx;
        const cz = centerZ + dz;
        const key = this.cellKey(cx, cz);
        this.wantedCellKeys.add(key);
      }
    }

    let removedAny = false;
    for (const [key, cell] of this.cells.entries()) {
      if (!this.wantedCellKeys.has(key)) {
        this.disposeCell(cell);
        this.cells.delete(key);
        this.staticWorldCachesDirty = true;
        removedAny = true;
      }
    }
    if (removedAny) this.poolReflectorDirty = true;

    if (forceRebuild) {
      this.pendingCellBuilds.length = 0;
      this.pendingCellKeys.clear();
    }

    const missing: Array<{ cx: number; cz: number; key: string; distanceSq: number }> = [];
    for (let dx = -ACTIVE_RADIUS; dx <= ACTIVE_RADIUS; dx++) {
      for (let dz = -ACTIVE_RADIUS; dz <= ACTIVE_RADIUS; dz++) {
        const cx = centerX + dx;
        const cz = centerZ + dz;
        const key = this.cellKey(cx, cz);
        if (this.cells.has(key) || this.pendingCellKeys.has(key)) continue;
        missing.push({
          cx,
          cz,
          key,
          distanceSq: dx * dx + dz * dz,
        });
      }
    }

    // Build the centre and the cells immediately around the player first. This prevents
    // navigation, collisions and interaction prompts from running into unloaded near-field cells.
    missing.sort((a, b) => a.distanceSq - b.distanceSq);
    for (const request of missing) {
      this.pendingCellBuilds.push({ cx: request.cx, cz: request.cz, key: request.key });
      this.pendingCellKeys.add(request.key);
    }

    if (forceRebuild) {
      this.buildPendingStreamCells(playerPos, Number.MAX_SAFE_INTEGER);
    } else {
      this.buildPendingStreamCells(playerPos, streamBuildBudget);
    }
  }

  public animateWorld(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
  ): void {
    this.worldClockSec = elapsed;
    this.mannequinLookAccumSec += dt;
    const updateMannequinGaze = this.mannequinLookAccumSec >= 1 / 12;
    const mannequinGazeDt = updateMannequinGaze ? this.mannequinLookAccumSec : 0;
    if (updateMannequinGaze) this.mannequinLookAccumSec = 0;
    const toMannequin = this.mannequinWorldPos;

    if (this.mats.poolWaterRippleOverlay.normalMap) {
      this.mats.poolWaterRippleOverlay.normalMap.offset.x =
        (this.mats.poolWaterRippleOverlay.normalMap.offset.x + dt * 0.035) % 1;
      this.mats.poolWaterRippleOverlay.normalMap.offset.y =
        (this.mats.poolWaterRippleOverlay.normalMap.offset.y + dt * 0.022) % 1;
    }

    for (const cell of this.cells.values()) {
      if (cell.shiftAnimProgress < 1) {
        cell.shiftAnimProgress = Math.min(1, cell.shiftAnimProgress + dt * 0.95);
        const ease = 1 - Math.pow(1 - cell.shiftAnimProgress, 3);
        const shudder = (1 - ease) * Math.sin(cell.shiftAnimProgress * 48) * 0.04;
        cell.group.position.y = -(1 - ease) * 1.15 + shudder;
      } else if (cell.group.position.y !== 0) {
        cell.group.position.y = 0;
      }

      if (cell.biome === 'backrooms') {
        const crush = this.crushIntensity;
        const targetSy = crush > 0.05 ? Math.max(0.76, 1.0 - crush * 0.24) : 1.0;
        const targetSx = crush > 0.05 ? Math.max(0.84, 1.0 - crush * 0.16) : 1.0;
        cell.group.scale.y = THREE.MathUtils.damp(cell.group.scale.y, targetSy, 3.4, dt);
        cell.group.scale.x = THREE.MathUtils.damp(cell.group.scale.x, targetSx, 3.4, dt);
      }

      if (!updateMannequinGaze) continue;
      for (const m of cell.mannequins) {
        const headPivot = m.userData.headPivot as THREE.Group | undefined;
        if (!headPivot) continue;
        const worldPos = m.getWorldPosition(toMannequin);
        const dx = playerPos.x - worldPos.x;
        const dz = playerPos.z - worldPos.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > 400) continue;

        const dirX = -dx / Math.max(0.01, Math.sqrt(distSq));
        const dirZ = -dz / Math.max(0.01, Math.sqrt(distSq));
        const lookingAtMannequin = dirX * cameraForward.x + dirZ * cameraForward.z;

        if (lookingAtMannequin < 0.72) {
          const desiredWorldYaw = Math.atan2(dx, dz);
          const localYaw = desiredWorldYaw - m.rotation.y;
          headPivot.rotation.y = THREE.MathUtils.damp(headPivot.rotation.y, localYaw, 4.5, mannequinGazeDt);
        }
      }
    }
  }

  public setBiomePreference(pref: BiomePreference, playerPos: THREE.Vector3): void {
    if (this.biomePreference === pref && pref !== 'neural') return;
    this.biomePreference = pref;
    // Selecting a specific free-roam sector toggles out of bounded campaign mode into sandbox exploration
    this.campaignMode = pref === 'seamless';
    if (pref !== 'seamless') {
      this.activeLevelBiome = pref;
    }
    if (pref === 'neural') {
      this.ensureNeuralBlueprint();
    }
    this.edgeOpen.clear();

    for (const [key, cell] of this.cells.entries()) {
      this.disposeCell(cell);
      this.cells.delete(key);
      this.staticWorldCachesDirty = true;
    }

    this.originCellX = Math.round(playerPos.x / CELL_SIZE);
    this.originCellZ = Math.round(playerPos.z / CELL_SIZE);
    this.setupTransitionTunnelForRegion(this.originCellX, this.originCellZ, this.activeLevelBiome);

    this.lastCenterX = Number.NaN;
    this.lastCenterZ = Number.NaN;
    this.updateAround(playerPos, true);
  }

  public shiftLayout(
    playerPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
    visibleMode = false,
  ): { shiftedCount: number; shiftOrigin: THREE.Vector3 | null } {
    const pcx = Math.round(playerPos.x / CELL_SIZE);
    const pcz = Math.round(playerPos.z / CELL_SIZE);
    const candidates: CellRecord[] = [];
    const toCell = new THREE.Vector3();

    for (const cell of this.cells.values()) {
      if (cell.isTransitionTunnel) continue;
      const distCells = Math.hypot(cell.cx - pcx, cell.cz - pcz);
      if (distCells < 1.35 || distCells > 3.1) continue;

      toCell.set(cell.cx * CELL_SIZE - playerPos.x, 0, cell.cz * CELL_SIZE - playerPos.z).normalize();
      const forwardDot = toCell.x * cameraForward.x + toCell.z * cameraForward.z;

      if (visibleMode ? forwardDot > 0.3 || forwardDot < -0.2 : forwardDot < -0.18) {
        candidates.push(cell);
      }
    }

    if (candidates.length === 0) return { shiftedCount: 0, shiftOrigin: null };

    const rng = new SeededRandom(createSessionEntropy());
    // Rebuild one room per event. The old five-room synchronous rebuild caused
    // a burst of geometry/material allocations and visible main-thread stalls.
    const chosen = candidates.slice(0, Math.min(1, candidates.length));
    const affectedKeys = new Set<string>();
    let origin: THREE.Vector3 | null = null;

    for (const cell of chosen) {
      const nextEpoch = (this.cellEpochs.get(cell.key) ?? 0) + 1;
      this.cellEpochs.set(cell.key, nextEpoch);
      affectedKeys.add(cell.key);
      if (!origin) origin = new THREE.Vector3(cell.cx * CELL_SIZE, 1.8, cell.cz * CELL_SIZE);

      // Only toggle walls in sandbox room/corridor levels (in Campaign, corrupt rooms without soft-locking corridors!)
      if (
        !this.campaignMode &&
        cell.biome !== 'supermarket' &&
        cell.biome !== 'library' &&
        cell.biome !== 'playrooms'
      ) {
        const neighbors: Array<[number, number]> = [
          [cell.cx + 1, cell.cz],
          [cell.cx - 1, cell.cz],
          [cell.cx, cell.cz + 1],
          [cell.cx, cell.cz - 1],
        ];
        const [nx, nz] = rng.pick(neighbors);
        if (
          (Math.abs(nx - pcx) > 0 || Math.abs(nz - pcz) > 0) &&
          !this.transitionTunnelCells.has(this.cellKey(nx, nz))
        ) {
          const isHoriz = nx !== cell.cx;
          const eKey = isHoriz
            ? this.eastEdgeKey(Math.min(cell.cx, nx), cell.cz)
            : this.southEdgeKey(cell.cx, Math.min(cell.cz, nz));
          this.edgeOpen.set(eKey, !(this.edgeOpen.get(eKey) ?? true));
          const nKey = this.cellKey(nx, nz);
          if (this.cells.has(nKey) && (nx !== pcx || nz !== pcz)) affectedKeys.add(nKey);
        }
      }
    }

    let rebuilt = 0;
    for (const key of affectedKeys) {
      const oldCell = this.cells.get(key);
      if (!oldCell || oldCell.isTransitionTunnel) continue;
      const { cx, cz, corrupted } = oldCell;
      this.disposeCell(oldCell);
      const fresh = this.buildCell(cx, cz, visibleMode, corrupted || this.globalDread > 0.55);
      this.cells.set(key, fresh);
      this.staticWorldCachesDirty = true;
      this.root.add(fresh.group);
      this.markCellMutated(cx, cz, visibleMode ? 'Spatial Collapse Rewrite' : 'Non-Euclidean Shift');
      rebuilt++;
    }

    if (rebuilt > 0) {
      this.layoutShiftCount++;
      this.rebuildPoolReflectorGeometry();
    }
    return { shiftedCount: rebuilt, shiftOrigin: origin };
  }

  public getFloorHeightAt(x: number, z: number, currentFootY: number): number {
    const pcx = Math.round(x / CELL_SIZE);
    const pcz = Math.round(z / CELL_SIZE);
    let bestY = 0;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const cell = this.cells.get(this.cellKey(pcx + dx, pcz + dz));
        if (!cell) continue;

        for (const r of cell.ramps) {
          if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
            let t = 0;
            if (r.ascendAxis === '-z') t = (r.maxZ - z) / Math.max(0.01, r.maxZ - r.minZ);
            else if (r.ascendAxis === '+z') t = (z - r.minZ) / Math.max(0.01, r.maxZ - r.minZ);
            else if (r.ascendAxis === '+x') t = (x - r.minX) / Math.max(0.01, r.maxX - r.minX);
            else t = (r.maxX - x) / Math.max(0.01, r.maxX - r.minX);
            return THREE.MathUtils.clamp(t, 0, 1) * r.topY;
          }
        }

        for (const deck of cell.upperFloors) {
          if (
            currentFootY > deck.y * 0.45 &&
            x >= deck.minX &&
            x <= deck.maxX &&
            z >= deck.minZ &&
            z <= deck.maxZ
          ) {
            bestY = Math.max(bestY, deck.y);
          }
        }
      }
    }

    return bestY;
  }

  public findNearestInteractable(
    playerPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
    maxDist = 3.6,
  ): InteractableItem | null {
    const pcx = Math.round(playerPos.x / CELL_SIZE);
    const pcz = Math.round(playerPos.z / CELL_SIZE);

    let best: InteractableItem | null = null;
    let bestScore = Infinity;

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const cell = this.cells.get(this.cellKey(pcx + dx, pcz + dz));
        if (!cell) continue;
        for (const item of cell.interactables) {
          if (item.triggered) continue;
          const rx = item.position.x - playerPos.x;
          const ry = item.position.y - playerPos.y;
          const rz = item.position.z - playerPos.z;
          const dist = Math.hypot(rx, ry * 0.6, rz);
          if (dist > maxDist) continue;
          const dot = (rx * cameraForward.x + rz * cameraForward.z) / Math.max(0.01, Math.hypot(rx, rz));
          if (dot < 0.35 && dist > 1.35) continue;
          const score = dist - dot * 0.8;
          if (score < bestScore) {
            bestScore = score;
            best = item;
          }
        }
      }
    }
    // Also evaluate live articulated shopping carts (even after they roll across cell boundaries!)
    for (const cart of this.carts.values()) {
      const rx = cart.body.position.x - playerPos.x;
      const ry = cart.body.position.y + 0.72 - playerPos.y;
      const rz = cart.body.position.z - playerPos.z;
      const dist = Math.hypot(rx, ry * 0.6, rz);
      if (dist > Math.min(maxDist, 2.9)) continue;
      const dot = (rx * cameraForward.x + rz * cameraForward.z) / Math.max(0.01, Math.hypot(rx, rz));
      if (dot < 0.35 && dist > 1.55) continue;
      const score = dist - dot * 0.85;
      if (score < bestScore) {
        bestScore = score;
        best = {
          id: `cart_int_${cart.id}`,
          position: new THREE.Vector3(cart.body.position.x, cart.body.position.y + 0.85, cart.body.position.z),
          kind: 'shopping_cart',
          prompt: cart.playerAttached
            ? '[E] Release Shopping Cart'
            : `[E] Push Shopping Cart (${cart.cargo.length}/6 cargo · ${(cart.body.massKg + cart.body.extraCargoMassKg).toFixed(1)}kg)`,
          inspectText: 'You grip the cold red tubular steel handle bar. The swivel casters click against the floor.',
          mesh: cart.rig.root,
          cartId: cart.id,
        };
      }
    }

    // Also evaluate live dynamic pickupable/pushable physics props
    for (const [bodyId, item] of this.dynamicPropInteractables.entries()) {
      const body = this.physics.bodies.get(bodyId);
      if (!body || body.heldByPlayer || body.carriedInCartId) continue;
      item.position.set(body.position.x, body.position.y + 0.35, body.position.z);
      const rx = item.position.x - playerPos.x;
      const ry = item.position.y - playerPos.y;
      const rz = item.position.z - playerPos.z;
      const dist = Math.hypot(rx, ry * 0.6, rz);
      if (dist > Math.min(maxDist, 2.7)) continue;
      const dot = (rx * cameraForward.x + rz * cameraForward.z) / Math.max(0.01, Math.hypot(rx, rz));
      if (dot < 0.35 && dist > 1.35) continue;
      const score = dist - dot * 0.8;
      if (score < bestScore) {
        bestScore = score;
        best = item;
      }
    }

    return best;
  }

  public getCellAtWorld(x: number, z: number): CellRecord | undefined {
    const cx = Math.round(x / CELL_SIZE);
    const cz = Math.round(z / CELL_SIZE);
    return this.cells.get(this.cellKey(cx, cz));
  }

  public getAllLights(): LightAnchor[] {
    if (this.staticWorldCachesDirty && this.pendingCellBuilds.length === 0) {
      this.rebuildStaticWorldCaches();
    }
    return this.cachedAllLights;
  }

  public getOpenNeighbors(
    cx: number,
    cz: number,
  ): Array<{ cx: number; cz: number; dx: number; dz: number; floor: number }> {
    const dirs: Array<[number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const open: Array<{ cx: number; cz: number; dx: number; dz: number; floor: number }> = [];
    for (const [dx, dz] of dirs) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (this.isEdgeOpen(cx, cz, nx, nz)) {
        const nCell = this.cells.get(this.cellKey(nx, nz));
        const floor = nCell && (nCell.upperFloors.length > 0 || nCell.ramps.length > 0) ? 1 : 0;
        open.push({ cx: nx, cz: nz, dx, dz, floor });
      }
    }
    return open;
  }

  /**
   * Counts architectural wall crossings between two world XZ points using grid-cell boundary
   * stepping. Feeds real wall occlusion to both Predator hearing and Web Audio low-pass filtering.
   */
  public countWallsBetween(ax: number, az: number, bx: number, bz: number): number {
    const dx = bx - ax;
    const dz = bz - az;
    const dist = Math.hypot(dx, dz);
    if (dist < 1.2) return 0;

    let walls = 0;
    const steps = Math.max(2, Math.min(24, Math.ceil(dist / 2.2)));
    let prevCx = Math.round(ax / CELL_SIZE);
    let prevCz = Math.round(az / CELL_SIZE);

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const cx = Math.round((ax + dx * t) / CELL_SIZE);
      const cz = Math.round((az + dz * t) / CELL_SIZE);
      if (cx === prevCx && cz === prevCz) continue;

      const stepDx = cx - prevCx;
      const stepDz = cz - prevCz;
      if (Math.abs(stepDx) + Math.abs(stepDz) === 1) {
        if (!this.isEdgeOpen(prevCx, prevCz, cx, cz)) walls++;
      } else {
        // Diagonal boundary transition: check both orthogonal corner edges
        const edgeA = this.isEdgeOpen(prevCx, prevCz, cx, prevCz) && this.isEdgeOpen(cx, prevCz, cx, cz);
        const edgeB = this.isEdgeOpen(prevCx, prevCz, prevCx, cz) && this.isEdgeOpen(prevCx, cz, cx, cz);
        if (!edgeA && !edgeB) walls++;
      }
      prevCx = cx;
      prevCz = cz;
    }
    return walls;
  }

  /**
   * Checks whether a straight horizontal line of sight from point A to point B is unobstructed by walls!
   * Used by the subtle Distant Stalker AI so the monster ONLY spawns where the player can clearly see it
   * across a hall/corridor, and NEVER counts gaze through solid walls!
   */
  public hasLineOfSight(ax: number, az: number, bx: number, bz: number, footY: number): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.5) return true;
    const steps = Math.ceil(dist / 0.9);
    const probe = new THREE.Vector3();
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = ax + dx * t;
      const pz = az + dz * t;
      probe.set(px, footY, pz);
      this.resolveCollision(probe, footY, 0.22);
      if (Math.hypot(probe.x - px, probe.z - pz) > 0.05) {
        return false;
      }
    }
    return true;
  }

  public resolveCollision(pos: THREE.Vector3, footY: number, radius = 0.46): void {
    const pcx = Math.round(pos.x / CELL_SIZE);
    const pcz = Math.round(pos.z / CELL_SIZE);

    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const cell = this.cells.get(this.cellKey(pcx + dx, pcz + dz));
        if (!cell) continue;

        for (const box of cell.colliders) {
          if (box.minY !== undefined && footY + 1.5 < box.minY) continue;
          if (box.maxY !== undefined && footY > box.maxY) continue;

          const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
          const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
          const diffX = pos.x - closestX;
          const diffZ = pos.z - closestZ;
          const distSq = diffX * diffX + diffZ * diffZ;

          if (distSq < radius * radius) {
            if (distSq > 0.000001) {
              const dist = Math.sqrt(distSq);
              const overlap = radius - dist;
              pos.x += (diffX / dist) * overlap;
              pos.z += (diffZ / dist) * overlap;
            } else {
              const pushLeft = Math.abs(pos.x - box.minX);
              const pushRight = Math.abs(box.maxX - pos.x);
              const pushTop = Math.abs(pos.z - box.minZ);
              const pushBottom = Math.abs(box.maxZ - pos.z);
              const minPush = Math.min(pushLeft, pushRight, pushTop, pushBottom);
              if (minPush === pushLeft) pos.x = box.minX - radius;
              else if (minPush === pushRight) pos.x = box.maxX + radius;
              else if (minPush === pushTop) pos.z = box.minZ - radius;
              else pos.z = box.maxZ + radius;
            }
          }
        }
      }
    }
  }

  private buildCell(
    cx: number,
    cz: number,
    animateRise: boolean,
    forceCorrupted: boolean,
  ): CellRecord {
    const key = this.cellKey(cx, cz);
    const epoch = this.cellEpochs.get(key) ?? 0;
    const roomSerial = ++this.roomCounter;
    const rng = new SeededRandom(hashCellUnique(this.sessionSalt, cx, cz, roomSerial * 17 + epoch));

    const tunnelMeta = this.transitionTunnelCells.get(key);
    const isTransitionTunnel = Boolean(tunnelMeta);
    const biome = isTransitionTunnel ? 'emerald' : this.getBiomeAt(cx, cz);
    const isHostile = this.hostileBiome === biome;
    const corrupted = !isTransitionTunnel && (forceCorrupted || (isHostile && rng.chance(0.45)));

    const isBackrooms = biome === 'backrooms';
    const isPool = biome === 'poolrooms';
    const isSchool = biome === 'school';
    const isArcade = biome === 'arcade';
    const isLibrary = biome === 'library';
    const isPlayrooms = biome === 'playrooms';
    const isSupermarket = biome === 'supermarket';
    const isMall = biome === 'mall';
    const isEmerald = biome === 'emerald';
    const isHouse = biome === 'house';
    const isNeural = biome === 'neural';
    if (isNeural && (!this.activeNeuralSpec || !this.neuralMats)) {
      this.ensureNeuralBlueprint();
    }
    const nSpec = isNeural ? this.activeNeuralSpec : null;
    const nMats = isNeural ? this.neuralMats : null;

    const houseRoomType: HouseRoomType = isHouse ? this.getHouseRoomType(cx, cz) : 'hallway';
    const schoolRoomType: SchoolRoomType = isSchool ? this.getSchoolRoomType(cx, cz) : 'corridor';
    const isPoolCathedral = isPool && this.isPoolCathedralCell(cx, cz);
    const isArcadeLobby = isArcade && this.isArcadeLobbyCell(cx, cz);
    const isBackroomsRedWing = isBackrooms && Math.abs(cx + cz) % 5 === 3;
    const isGlassBlockCell =
      (isTransitionTunnel && tunnelMeta?.style === 'glassblock') ||
      (isEmerald && !isTransitionTunnel && Math.abs(cz) % 4 === 2);

    const height = this.getCellHeightAt(cx, cz, biome);

    const group = new THREE.Group();
    const wx = cx * CELL_SIZE;
    const wz = cz * CELL_SIZE;
    group.position.set(wx, animateRise ? -1.15 : 0, wz);

    const colliders: WallCollider[] = [];
    const lights: LightAnchor[] = [];
    const interactables: InteractableItem[] = [];
    const ramps: RampZone[] = [];
    const upperFloors: UpperFloorZone[] = [];
    const mannequins: THREE.Group[] = [];
    const disposableMaterials: THREE.Material[] = [];

    // Delegate the 10 new ULTIMATE EVOLUTION architectural biomes cleanly!
    if (!isTransitionTunnel && isNewArchitecturalBiome(biome)) {
      const openN = this.isEdgeOpen(cx, cz, cx, cz - 1);
      const openS = this.isEdgeOpen(cx, cz, cx, cz + 1);
      const openE = this.isEdgeOpen(cx, cz, cx + 1, cz);
      const openW = this.isEdgeOpen(cx, cz, cx - 1, cz);

      let evaluatedQuality: RoomSpatialQualityScore | undefined;
      let evaluatedDebugGroup: THREE.Group | undefined;

      buildNewArchitecturalCell(biome, {
        cx,
        cz,
        worldX: wx,
        worldZ: wz,
        cellSize: CELL_SIZE,
        ceilingH: height,
        openN,
        openS,
        openE,
        openW,
        rng,
        group,
        colliders,
        interactables,
        lights,
        ramps,
        upperFloors,
        mats: this.mats,
        archMats: this.archMats,
        rotatingParts: this.rotatingParts,
        gravityZones: this.gravityZones,
        submergedZones: this.submergedZones,
        descentMode: this.descentMode,
        envAnimator: this.envAnimator,
        placementDebugVisible: this.placementDebugVisible,
        spawnCart: (id, x, y, z, yaw, ownerKey) => {
          this.spawnShoppingCart(id, x, y, z, yaw, ownerKey);
        },
        spawnDynamicProp: (id, label, preset, x, y, z, yaw, ownerKey) => {
          this.spawnDynamicProp(id, label, preset, x, y, z, yaw, ownerKey);
        },
        onCellQualityEvaluated: (score, dbg) => {
          evaluatedQuality = score;
          evaluatedDebugGroup = dbg;
        },
      });

      // Add a seamless threshold door on dead-end walls occasionally so player can bridge between all 21 worlds!
      const closedDirs: Array<'N' | 'S' | 'E' | 'W'> = [];
      if (!openN) closedDirs.push('N');
      if (!openS) closedDirs.push('S');
      if (!openE) closedDirs.push('E');
      if (!openW) closedDirs.push('W');
      if (closedDirs.length > 0 && Math.abs(cx * 11 + cz * 19) % 5 === 0) {
        const dir = closedDirs[Math.abs(cx + cz) % closedDirs.length];
        const otherBiomes = ALL_BIOMES.filter((b) => b !== biome && b !== this.lastWarpedFromBiome);
        const destBiome = rng.pick(otherBiomes.length > 0 ? otherBiomes : ALL_BIOMES.filter((b) => b !== biome));
        const portal = buildThresholdPortalDoor(
          this.mats,
          this.geo,
          destBiome,
          biome === 'fracture' || biome === 'bunker',
        );
        const dist = CELL_SIZE * 0.5 - 0.34;
        let px = 0;
        let pz = 0;
        if (dir === 'N') {
          portal.position.set(0, 0, -dist);
          portal.rotation.y = 0;
          pz = -dist + 0.55;
        } else if (dir === 'S') {
          portal.position.set(0, 0, dist);
          portal.rotation.y = Math.PI;
          pz = dist - 0.55;
        } else if (dir === 'E') {
          portal.position.set(dist, 0, 0);
          portal.rotation.y = -Math.PI * 0.5;
          px = dist - 0.55;
        } else {
          portal.position.set(-dist, 0, 0);
          portal.rotation.y = Math.PI * 0.5;
          px = -dist + 0.55;
        }
        group.add(portal);
        interactables.push({
          id: `${key}:portal`,
          position: new THREE.Vector3(wx + px, 1.35, wz + pz),
          kind: 'portal',
          prompt: `[SPACE] Open Threshold Door → ${this.getBiomeShortName(destBiome)}`,
          inspectText: `Stepped through the bulkhead door into ${this.getBiomeDisplayName(destBiome)}.`,
          targetBiome: destBiome,
          doorPivot: portal.userData.doorPivot as THREE.Group | undefined,
          doorKey: `${biome}:${cx},${cz}:${dir}`,
        });
      }

      if (this.activeBlueprint) {
        this.attachBlueprintCellFeatures(
          cx,
          cz,
          wx,
          wz,
          height,
          openN,
          openS,
          openE,
          openW,
          rng,
          group,
          colliders,
          interactables,
          lights,
          ramps,
          upperFloors,
          disposableMaterials,
        );
      }

      return {
        key,
        cx,
        cz,
        biome,
        isTransitionTunnel: false,
        height,
        roomSerial,
        epoch,
        corrupted,
        group,
        colliders,
        lights,
        interactables,
        ramps,
        upperFloors,
        mannequins,
        disposableMaterials,
        shiftAnimProgress: animateRise ? 0 : 1,
        debugGroup: evaluatedDebugGroup,
        qualityScore: evaluatedQuality,
      };
    }

    const trackDisposable = (obj: THREE.Object3D) => {
      if (obj.userData.disposableMat) disposableMaterials.push(obj.userData.disposableMat);
      if (obj.userData.disposableMats) disposableMaterials.push(...(obj.userData.disposableMats as THREE.Material[]));
    };

    const addColliderLocal = (
      lx: number,
      lz: number,
      sx: number,
      sz: number,
      minY?: number,
      maxY?: number,
    ) => {
      colliders.push({
        minX: wx + lx - sx * 0.5,
        maxX: wx + lx + sx * 0.5,
        minZ: wz + lz - sz * 0.5,
        maxZ: wz + lz + sz * 0.5,
        minY,
        maxY,
      });
    };

    const addInteractableLocal = (
      lx: number,
      ly: number,
      lz: number,
      kind: InteractableItem['kind'],
      prompt: string,
      inspectText: string,
      targetBiome?: BiomeType,
      doorPivot?: THREE.Group,
      portalLookPos?: THREE.Vector3,
      doorKey?: string,
      propBiome?: BiomeType,
      objectiveId?: string,
      supplyId?: string,
    ): InteractableItem => {
      const item: InteractableItem = {
        id: `${key}:${interactables.length}`,
        position: new THREE.Vector3(wx + lx, ly, wz + lz),
        kind,
        prompt,
        inspectText,
        targetBiome,
        doorPivot,
        portalLookPos,
        doorKey,
        propBiome,
        objectiveId,
        supplyId,
      };
      interactables.push(item);
      return item;
    };

    // =========================================================================
    // 1. REFERENCE-FAITHFUL FLOOR PER LEVEL
    // =========================================================================
    const floorMat = isNeural && nMats
      ? nMats.floor
      : isMall
        ? this.mats.mallTerrazzo
        : isPool
          ? isPoolCathedral
            ? this.mats.poolTileAqua
            : this.mats.poolMosaicGreen
          : isSchool
            ? schoolRoomType === 'corridor'
              ? this.mats.schoolTerrazzoRose
              : this.mats.schoolLinoleum
            : isArcade
              ? isArcadeLobby
                ? this.mats.arcadeStarCarpet
                : this.mats.arcadeSwirlCarpet
              : isLibrary
                ? this.mats.libraryCarpet
                : isPlayrooms
                  ? this.mats.playroomTurf
                  : isSupermarket
                    ? Math.abs(cx - this.originCellX) >= 3
                      ? this.mats.supermarketBlueCarpet
                      : this.mats.supermarketTileFloor
                    : isEmerald
                      ? isGlassBlockCell
                        ? this.mats.backroomsGrayCarpet
                        : this.mats.emeraldGlossFloor
                      : isHouse
                        ? houseRoomType === 'kitchen'
                          ? this.mats.houseKitchenFloor
                          : this.mats.houseWoodFloor
                        : isBackroomsRedWing
                          ? this.mats.backroomsRedCarpet
                          : rng.chance(0.5)
                            ? this.mats.backroomsGrayCarpet
                            : this.mats.hallwayCarpet;

    const floor = new THREE.Mesh(this.geo.plane, floorMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.scale.set(CELL_SIZE, CELL_SIZE, 1);
    floor.receiveShadow = true;
    group.add(floor);

    if ((isPool && isPoolCathedral) || (isNeural && nSpec?.hasWater)) {
      const rippleMat =
        this.isSoftwareGl || isHostile || corrupted
          ? isHostile || corrupted
            ? this.mats.poolWaterDark
            : this.mats.poolWaterSurface
          : this.mats.poolWaterRippleOverlay;
      const waterOverlay = new THREE.Mesh(this.geo.plane, rippleMat);
      waterOverlay.rotation.x = -Math.PI * 0.5;
      waterOverlay.scale.set(CELL_SIZE, CELL_SIZE, 1);
      waterOverlay.position.y = 0.242;
      waterOverlay.receiveShadow = true;
      group.add(waterOverlay);
    } else if (isBackrooms && rng.chance(0.22)) {
      const puddle = new THREE.Mesh(this.geo.plane, this.mats.wetPuddle);
      puddle.rotation.x = -Math.PI * 0.5;
      const ps = rng.range(1.6, 2.8);
      puddle.scale.set(ps, ps, 1);
      puddle.position.set(rng.range(-1.4, 1.4), 0.008, rng.range(-1.4, 1.4));
      group.add(puddle);
    }

    // =========================================================================
    // 2. REFERENCE-FAITHFUL CEILINGS & SKYLIGHTS
    // =========================================================================
    let hasSkylight = false;
    if (isMall) {
      hasSkylight = (cx === this.originCellX && cz <= this.originCellZ - 1) || rng.chance(0.55);
      if (hasSkylight) {
        const skylight = new THREE.Mesh(this.geo.plane, this.mats.skylightGlass);
        skylight.rotation.x = Math.PI * 0.5;
        skylight.scale.set(CELL_SIZE - 1.5, CELL_SIZE - 1.5, 1);
        skylight.position.y = height + 0.32;
        group.add(skylight);

        const soffitW = 0.85;
        for (const sz of [-(CELL_SIZE - soffitW) * 0.5, (CELL_SIZE - soffitW) * 0.5]) {
          const beam = new THREE.Mesh(this.geo.box, this.mats.mallCeilingVault);
          beam.scale.set(CELL_SIZE - 0.04, 0.44, soffitW);
          beam.position.set(0, height - 0.12, sz);
          beam.castShadow = true;
          beam.receiveShadow = true;
          group.add(beam);
        }
        const shaft = new THREE.Mesh(this.mallShaftGeo, this.mallShaftMat);
        shaft.position.set(0, height * 0.5, 0);
        group.add(shaft);
      } else {
        const ceil = new THREE.Mesh(this.geo.plane, this.mats.mallCeilingVault);
        ceil.rotation.x = Math.PI * 0.5;
        ceil.scale.set(CELL_SIZE, CELL_SIZE, 1);
        ceil.position.y = height;
        ceil.receiveShadow = true;
        group.add(ceil);
      }
    } else if (isPool && isPoolCathedral) {
      hasSkylight = rng.chance(0.58);
      if (hasSkylight) {
        const sky = new THREE.Mesh(this.geo.plane, this.mats.skylightGlass);
        sky.rotation.x = Math.PI * 0.5;
        sky.scale.set(CELL_SIZE - 2.0, CELL_SIZE - 2.0, 1);
        sky.position.y = height + 0.35;
        group.add(sky);

        const shaft = new THREE.Mesh(this.poolShaftGeo, this.poolShaftMat);
        shaft.position.set(0, height * 0.5, 0);
        group.add(shaft);
      } else {
        const ceil = new THREE.Mesh(this.geo.plane, this.mats.poolTileWhite);
        ceil.rotation.x = Math.PI * 0.5;
        ceil.scale.set(CELL_SIZE, CELL_SIZE, 1);
        ceil.position.y = height;
        ceil.receiveShadow = true;
        group.add(ceil);
      }
    } else {
      const ceilMat = isNeural && nMats
        ? nMats.ceiling
        : isArcade && !isArcadeLobby
          ? this.mats.arcadeCheckerCeiling
          : isEmerald
            ? this.mats.emeraldDarkWall
            : isHouse
              ? this.mats.houseCeiling
              : this.mats.acousticCeiling;
      const ceil = new THREE.Mesh(this.geo.plane, ceilMat);
      ceil.rotation.x = Math.PI * 0.5;
      ceil.scale.set(CELL_SIZE, CELL_SIZE, 1);
      ceil.position.y = height;
      ceil.receiveShadow = true;
      group.add(ceil);
    }

    // Biome-specific 3D overhead ceiling architecture (trusses, HVAC ducts, coffered oak beams,
    // cathedral ribs, dropped office bulkheads, tunnel ribs, timber rafters, neural monolith slabs)
    if (!hasSkylight && !isTransitionTunnel) {
      const ceilArch = buildCeilingArchitecture(
        this.mats,
        this.geo,
        biome,
        height,
        CELL_SIZE,
        nMats?.accent,
      );
      if (ceilArch) group.add(ceilArch);
    }

    // =========================================================================
    // 3. ORGANIC STRUCTURAL COLUMNS (ELIMINATES REPETITIVE 8m GRID PILASTERS!)
    // =========================================================================
    const isVastOpenLevel =
      isSupermarket ||
      isLibrary ||
      isPlayrooms ||
      (isArcade && isArcadeLobby) ||
      (isNeural && (nSpec?.topology === 'impossible_atrium' || nSpec?.topology === 'megalith_hall'));
    if (isVastOpenLevel) {
      // Place ONE realistic slim structural bay pillar every 2nd cell (16m spacing)
      if ((cx + cz) % 2 === 0 && !(cx === this.originCellX && cz === this.originCellZ)) {
        const colMat = isNeural && nMats
          ? nMats.wall
          : isLibrary
            ? this.mats.libraryGreenPillar
            : isArcade
              ? this.mats.arcadeTerracotta
              : isPlayrooms
                ? this.mats.houseTrimWhite
                : this.mats.brushedAluminum;
        const colW = isSupermarket ? 0.24 : isNeural ? 0.65 : 0.44;
        const col = new THREE.Mesh(isSupermarket ? this.geo.cyl12 : this.geo.box, colMat);
        col.scale.set(colW, height, colW);
        col.position.set(3.35, height * 0.5, -3.35);
        col.castShadow = true;
        col.receiveShadow = true;
        group.add(col);
        addColliderLocal(3.35, -3.35, colW + 0.14, colW + 0.14);
      }
    } else if (isMall || (isPool && isPoolCathedral)) {
      // Only grand atrium / cathedral biomes use large structural bay columns
      const pilasterMat = isMall ? this.mats.mallColumn : this.mats.poolTileWhite;
      const corners = isMall
        ? [
            [-PILASTER_POS, -PILASTER_POS],
            [PILASTER_POS, -PILASTER_POS],
            [-PILASTER_POS, PILASTER_POS],
            [PILASTER_POS, PILASTER_POS],
          ]
        : [
            [-PILASTER_POS, -PILASTER_POS],
            [PILASTER_POS, PILASTER_POS],
          ];
      for (const [sx, sz] of corners) {
        const pilaster = new THREE.Mesh(this.geo.box, pilasterMat);
        pilaster.scale.set(PILASTER_SIZE * 1.15, height - 0.01, PILASTER_SIZE * 1.15);
        pilaster.position.set(sx, (height - 0.01) * 0.5, sz);
        pilaster.castShadow = true;
        pilaster.receiveShadow = true;
        group.add(pilaster);
      }
    }

    // =========================================================================
    // 4. CARDINAL WALLS, TRANSITION CORRIDOR WALLS & SHIFTING THRESHOLD DOORS
    // =========================================================================
    const houseWallStyle =
      houseRoomType === 'bedroom' ? this.mats.houseBedroomWall : this.mats.houseWallpaper;

    const wallMat = isNeural && nMats
      ? nMats.wall
      : isEmerald
        ? this.mats.emeraldDarkWall
        : isMall
          ? this.mats.mallWallPlaster
          : isPool
            ? isPoolCathedral
              ? this.mats.poolTileWhite
              : this.mats.poolBrickCream
            : isSchool
              ? schoolRoomType === 'corridor'
                ? this.mats.schoolOrangeStripeWall
                : this.mats.schoolWall
              : isArcade
                ? isArcadeLobby
                  ? this.mats.arcadeTerracotta
                  : this.mats.arcadeTwoToneWall
                : isLibrary
                  ? this.mats.hallwayWall
                  : isPlayrooms
                    ? this.mats.playroomSkyMural
                    : isSupermarket
                      ? this.mats.supermarketWall
                      : isHouse
                        ? houseWallStyle
                        : rng.chance(0.4) || corrupted
                          ? this.mats.hallwayWallStained
                          : this.mats.hallwayWall;

    const dirs = [
      { dx: 0, dz: -1, rotY: 0, isXSpan: true },
      { dx: 0, dz: 1, rotY: Math.PI, isXSpan: true },
      { dx: 1, dz: 0, rotY: -Math.PI * 0.5, isXSpan: false },
      { dx: -1, dz: 0, rotY: Math.PI * 0.5, isXSpan: false },
    ];

    const openN = this.isEdgeOpen(cx, cz, cx, cz - 1);
    const openS = this.isEdgeOpen(cx, cz, cx, cz + 1);
    const openE = this.isEdgeOpen(cx, cz, cx + 1, cz);
    const openW = this.isEdgeOpen(cx, cz, cx - 1, cz);
    const isNarrowBackroomsNS = isBackrooms && !isTransitionTunnel && !openE && !openW;
    const isNarrowBackroomsEW = isBackrooms && !isTransitionTunnel && !openN && !openS;
    const backroomsFurringDepth = 1.88; // Brings 8m cell down to an authentic 3.66m narrow corridor!

    let placedWindow = false;
    let placedPortal = false;
    const closedSides: typeof dirs = [];

    const isSecretHousePortalCell =
      isHouse &&
      Math.abs(hashCellUnique(this.sessionSalt + 505, Math.floor(cx / 2), Math.floor(cz / 2), 1)) % 4 ===
        Math.abs(cx + cz * 2) % 4;
    const isForcedReturnCell = this.forcedReturnDoorCellKey === key;

    for (const d of dirs) {
      const isOpen = this.isEdgeOpen(cx, cz, cx + d.dx, cz + d.dz);
      const wallPosX = d.isXSpan ? 0 : d.dx * WALL_CENTER_OFFSET;
      const wallPosZ = d.isXSpan ? d.dz * WALL_CENTER_OFFSET : 0;
      const innerFaceX = d.isXSpan ? 0 : d.dx * WALL_INNER_FACE;
      const innerFaceZ = d.isXSpan ? d.dz * WALL_INNER_FACE : 0;

      if (!isOpen) {
        closedSides.push(d);

        // Glass-Block Rainbow Tunnel Wall on north wall of glassblock tunnel cells!
        const useGlassBlock = isGlassBlockCell && d.dz === -1;
        const thisWallMat = useGlassBlock ? this.mats.glassBlockRainbow : wallMat;

        const wall = new THREE.Mesh(this.geo.box, thisWallMat);
        if (d.isXSpan) wall.scale.set(WALL_SPAN + 0.06, height - 0.01, WALL_THICKNESS);
        else wall.scale.set(WALL_THICKNESS, height - 0.01, WALL_SPAN + 0.06);
        wall.position.set(wallPosX, (height - 0.01) * 0.5, wallPosZ);
        wall.castShadow = !useGlassBlock;
        wall.receiveShadow = true;
        group.add(wall);

        // Crisp architectural baseboards & crown molding on closed walls (no flat naked boxes!)
        if (!useGlassBlock && !isPool) {
          const bbMat = isHouse
            ? this.mats.houseTrimWhite
            : isLibrary
              ? this.mats.warmWood
              : this.mats.baseboard;
          const bb = new THREE.Mesh(this.geo.box, bbMat);
          if (d.isXSpan) bb.scale.set(WALL_SPAN + 0.04, 0.14, 0.04);
          else bb.scale.set(0.04, 0.14, WALL_SPAN + 0.04);
          bb.position.set(innerFaceX - d.dx * 0.02, 0.07, innerFaceZ - d.dz * 0.02);
          group.add(bb);

          if (isHouse || isLibrary) {
            const crown = new THREE.Mesh(this.geo.box, isHouse ? this.mats.houseTrimWhite : this.mats.warmWood);
            if (d.isXSpan) crown.scale.set(WALL_SPAN + 0.04, 0.11, 0.055);
            else crown.scale.set(0.055, 0.11, WALL_SPAN + 0.04);
            crown.position.set(innerFaceX - d.dx * 0.025, height - 0.06, innerFaceZ - d.dz * 0.025);
            group.add(crown);
          }

          // Baked architectural floor-to-wall crevice AO strip (0 GPU pass overhead!)
          const wallAo = new THREE.Mesh(this.geo.plane, this.mats.aoContactShadow);
          wallAo.rotation.x = -Math.PI * 0.5;
          if (d.isXSpan) {
            wallAo.scale.set(WALL_SPAN, 0.72, 1);
            wallAo.position.set(0, 0.005, innerFaceZ - d.dz * 0.34);
          } else {
            wallAo.scale.set(0.72, WALL_SPAN, 1);
            wallAo.position.set(innerFaceX - d.dx * 0.34, 0.005, 0);
          }
          group.add(wallAo);
        }

        addColliderLocal(
          wallPosX,
          wallPosZ,
          d.isXSpan ? CELL_SIZE : WALL_THICKNESS + 0.16,
          d.isXSpan ? WALL_THICKNESS + 0.16 : CELL_SIZE,
        );

        // Emerald Corridor: mount glowing green floor-level baseboard beacon lights!
        if (isEmerald && !isGlassBlockCell && d.dx !== 0) {
          const beacon = buildEmeraldBaseboardFixture(this.mats, this.geo);
          beacon.position.set(innerFaceX, 0, innerFaceZ);
          beacon.rotation.y = d.rotY;
          group.add(beacon);
        }

        const isReturnSide = isForcedReturnCell && d.dz === 1 && !placedPortal;

        // CAMPAIGN MASTER CHAPTER EXIT GATE:
        // Mounted prominently on the North Wall (dz = -1) of the chapter's North Exit Hall!
        if (this.campaignMode && d.dz === -1) {
          const ch = this.getCurrentChapter();
          if (cx === this.originCellX + ch.exitDx && cz === this.originCellZ + ch.exitDz) {
            placedPortal = true;
            const gate = buildMasterExitGate(this.mats, this.geo, this.exitUnlocked);
            gate.position.set(innerFaceX, 0, innerFaceZ);
            gate.rotation.y = d.rotY;
            trackDisposable(gate);
            group.add(gate);
            this.exitGateMesh = gate;

            const doorPivot = gate.userData.doorPivot as THREE.Group | undefined;
            const lookTarget = new THREE.Vector3(wx + innerFaceX, 1.4, wz + innerFaceZ);
            const remaining = Math.max(0, ch.objectives.length - this.completedObjectives.size);
            const gateItem = addInteractableLocal(
              innerFaceX - d.dx * 0.72,
              1.38,
              innerFaceZ - d.dz * 0.72,
              'chapter_exit',
              this.exitUnlocked
                ? `[SPACE] Open ${ch.exitDoorName} (UNSEALED)`
                : `[SPACE] ${ch.exitDoorName} (LOCKED · ${remaining} Left)`,
              `Unsealed ${ch.exitDoorName}.`,
              undefined,
              doorPivot,
              lookTarget,
              `${key}:chapter_exit`,
            );
            this.exitGateInteractable = gateItem;

            // Dedicated overhead exit beacon light so players spot the Master Exit Gate down the central corridor!
            lights.push({
              position: new THREE.Vector3(wx, Math.min(height - 0.3, 2.75), wz + innerFaceZ + 0.8),
              baseColor: new THREE.Color(this.exitUnlocked ? 0x34d399 : 0xf87171),
              baseIntensity: 14,
              distance: 14,
              flickerSeed: 0,
              flickerRate: 0.4,
              isBroken: false,
              biome,
            });
            continue;
          }
        }

        // Strict Door-Only Seamless Rule (active in Sandbox / Free-Roam mode; disabled inside
        // structured Campaign Chapters so players progress cleanly through the Master Exit Gate!)
        const portalsUnlocked = !this.campaignMode;
        const forceOpeningPortal =
          portalsUnlocked &&
          cx === this.originCellX &&
          cz === this.originCellZ &&
          !placedPortal &&
          d.dx === -1;
        const allowBiomePortal =
          portalsUnlocked &&
          !placedPortal &&
          (isReturnSide ||
            forceOpeningPortal ||
            (isHouse ? isSecretHousePortalCell : rng.chance(this.aiPhase >= 2 ? 0.2 : 0.15)));

        // Nighttime Outside Window in House rooms & School Classrooms
        if (
          !isReturnSide &&
          !placedWindow &&
          ((isHouse && houseRoomType !== 'hallway' && houseRoomType !== 'stairs') ||
            (isSchool && schoolRoomType === 'classroom'))
        ) {
          placedWindow = true;
          const win = buildHouseNightWindow(this.mats, this.geo, corrupted);
          win.position.set(innerFaceX, 0, innerFaceZ);
          win.rotation.y = d.rotY;
          trackDisposable(win);
          group.add(win);

          addInteractableLocal(
            innerFaceX - d.dx * 0.55,
            1.5,
            innerFaceZ - d.dz * 0.55,
            'window',
            '[SPACE] Look Outside Window',
            corrupted
              ? 'A hunched gas-masked figure stands motionless beyond the glass in the dark yard.'
              : 'Cold midnight air outside. Something shifted just beyond the wet glass.',
          );
          continue;
        }

        // Closed Animated Non-Euclidean Shifting Threshold Door (Sandbox Mode)
        if (allowBiomePortal) {
          placedPortal = true;
          const otherBiomes = ALL_BIOMES.filter((b) => b !== biome && b !== this.lastWarpedFromBiome);
          const erosion01 = this.biomeErosion[biome] ?? 0;
          // Predator Rule #6: When comfort zone erosion deepens, subtly steer a door toward their AVOIDED biome!
          const forceAvoided =
            this.avoidedBiome &&
            this.avoidedBiome !== biome &&
            erosion01 > 0.32 &&
            rng.chance(0.45);
          const destBiome = forceAvoided
            ? this.avoidedBiome!
            : rng.pick(otherBiomes.length > 0 ? otherBiomes : ALL_BIOMES.filter((b) => b !== biome));

          const portal = buildThresholdPortalDoor(this.mats, this.geo, destBiome, corrupted || erosion01 > 0.5, isHouse);
          portal.position.set(innerFaceX, 0, innerFaceZ);
          portal.rotation.y = d.rotY;
          trackDisposable(portal);
          group.add(portal);

          const doorPivot = portal.userData.doorPivot as THREE.Group | undefined;
          const lookTarget = new THREE.Vector3(wx + innerFaceX, 1.4, wz + innerFaceZ);
          const doorKey = `${key}:${d.dx},${d.dz}`;

          addInteractableLocal(
            innerFaceX - d.dx * 0.65,
            1.35,
            innerFaceZ - d.dz * 0.65,
            'portal',
            isReturnSide
              ? `[SPACE] Open Shifting Door → ${this.getBiomeShortName(destBiome)}`
              : `[SPACE] Open Door → ${this.getBiomeShortName(destBiome)}`,
            `Opened the threshold door into ${this.getBiomeDisplayName(destBiome)}.`,
            destBiome,
            doorPivot,
            lookTarget,
            doorKey,
          );
          continue;
        }

        // Level-Specific Wall Architecture + True Corridor Narrowing Furring Walls!
        if (isSchool && (schoolRoomType === 'corridor' || schoolRoomType === 'stairwell')) {
          if (rng.chance(0.32) && schoolRoomType === 'corridor') {
            const corrFix = buildSchoolCorridorFixtures(this.mats, this.geo);
            corrFix.position.set(innerFaceX, 0, innerFaceZ);
            corrFix.rotation.y = d.rotY;
            group.add(corrFix);
          } else {
            const lockers = buildRetroSchoolOrangeLockers(this.mats, this.geo, corrupted);
            lockers.position.set(innerFaceX, 0, innerFaceZ);
            lockers.rotation.y = d.rotY;
            group.add(lockers);
            addColliderLocal(
              innerFaceX - d.dx * 0.25,
              innerFaceZ - d.dz * 0.25,
              d.isXSpan ? 3.3 : 0.5,
              d.isXSpan ? 0.5 : 3.3,
              0,
              2.6,
            );
          }
        } else if (isSchool && schoolRoomType === 'classroom') {
          const fixtures = buildSchoolWallFixtures(this.mats, this.geo, corrupted);
          fixtures.position.set(innerFaceX, 0, innerFaceZ);
          fixtures.rotation.y = d.rotY;
          group.add(fixtures);
        } else if (isHouse && houseRoomType === 'living' && d.dz === -1) {
          // Authentic brick & oak mantel fireplace mounted cleanly against the living room focal wall!
          const fireplace = buildHouseFireplace(this.mats, this.geo);
          fireplace.position.set(innerFaceX, 0, innerFaceZ);
          fireplace.rotation.y = d.rotY;
          trackDisposable(fireplace);
          group.add(fireplace);
          addColliderLocal(innerFaceX, innerFaceZ + 0.36, 2.1, 0.72, 0, 2.6);
        } else if (isArcade && !isArcadeLobby && rng.chance(0.55)) {
          const starDoor = buildArcadeStarAlcove(this.mats, this.geo);
          starDoor.position.set(innerFaceX, 0, innerFaceZ);
          starDoor.rotation.y = d.rotY;
          group.add(starDoor);
        } else if (isMall && rng.chance(0.75)) {
          const shop = buildShutteredStorefront(this.mats, this.geo, rng, corrupted);
          shop.position.set(innerFaceX, 0, innerFaceZ);
          shop.rotation.y = d.rotY;
          group.add(shop);
        } else if (isPool && isPoolCathedral && rng.chance(0.4)) {
          const ladder = buildPoolLadder(this.mats, this.geo);
          ladder.position.set(innerFaceX, 0, innerFaceZ);
          ladder.rotation.y = d.rotY;
          group.add(ladder);
        } else if (isHouse && houseRoomType === 'hallway' && d.dx !== 0 && !(cx === this.originCellX && cz === this.originCellZ)) {
          // True narrowed domestic residential hallway lining (brings 8m cell down to an authentic 4.2m home corridor!)
          const furringDepth = 1.65;
          const furX = innerFaceX - d.dx * (furringDepth * 0.5);
          const fur = new THREE.Mesh(this.geo.box, wallMat);
          fur.scale.set(furringDepth, height - 0.02, CELL_SIZE - 0.14);
          fur.position.set(furX, (height - 0.02) * 0.5, 0);
          fur.castShadow = true;
          fur.receiveShadow = true;
          group.add(fur);
          const furBb = new THREE.Mesh(this.geo.box, this.mats.houseTrimWhite);
          furBb.scale.set(0.05, 0.14, CELL_SIZE - 0.14);
          furBb.position.set(innerFaceX - d.dx * (furringDepth + 0.02), 0.07, 0);
          group.add(furBb);
          const painting = buildHouseFramedPainting(this.mats, this.geo, corrupted);
          painting.position.set(innerFaceX - d.dx * (furringDepth + 0.03), 1.56, 0);
          painting.rotation.y = d.rotY;
          group.add(painting);
          addColliderLocal(furX, 0, furringDepth + 0.08, CELL_SIZE - 0.12);
        } else if (isEmerald && !isGlassBlockCell && d.dx !== 0 && !(cx === this.originCellX && cz === this.originCellZ)) {
          // Claustrophobic dark bunker corridor narrowing piers along Emerald tunnel walls
          const ribDepth = 1.45;
          const ribX = innerFaceX - d.dx * (ribDepth * 0.5);
          const rib = new THREE.Mesh(this.geo.box, this.mats.emeraldDarkWall);
          rib.scale.set(ribDepth, height - 0.02, CELL_SIZE - 0.14);
          rib.position.set(ribX, (height - 0.02) * 0.5, 0);
          rib.receiveShadow = true;
          group.add(rib);
          addColliderLocal(ribX, 0, ribDepth + 0.08, CELL_SIZE - 0.12);
        } else if (isHouse && rng.chance(0.55)) {
          const painting = buildHouseFramedPainting(this.mats, this.geo, corrupted);
          painting.position.set(innerFaceX, 1.56, innerFaceZ);
          painting.rotation.y = d.rotY;
          group.add(painting);
        } else if (isBackrooms && isNarrowBackroomsNS && d.dx !== 0) {
          // Authentic narrow Level 0 Backrooms drywall corridor furring (3.66m tight corridor width!)
          const furX = innerFaceX - d.dx * (backroomsFurringDepth * 0.5);
          const fur = new THREE.Mesh(this.geo.box, wallMat);
          fur.scale.set(backroomsFurringDepth, height - 0.02, CELL_SIZE - 0.1);
          fur.position.set(furX, (height - 0.02) * 0.5, 0);
          fur.castShadow = true;
          fur.receiveShadow = true;
          group.add(fur);

          const furBb = new THREE.Mesh(this.geo.box, this.mats.baseboard);
          furBb.scale.set(0.045, 0.14, CELL_SIZE - 0.1);
          furBb.position.set(innerFaceX - d.dx * (backroomsFurringDepth + 0.02), 0.07, 0);
          group.add(furBb);

          // Realistic outlets, HVAC vents & light switches mounted cleanly on the narrowed hallway face
          const detail = buildBackroomsWallDetail(this.mats, this.geo, rng);
          detail.position.set(innerFaceX - d.dx * (backroomsFurringDepth + 0.01), 0, 0);
          detail.rotation.y = d.rotY;
          group.add(detail);

          // Unsuspecting 1996 Exit Clearance Terminal sitting cleanly against the opening hallway wall!
          if (cx === this.originCellX && cz === this.originCellZ && d.dx === 1) {
            const termFaceX = innerFaceX - d.dx * (backroomsFurringDepth + 0.02);
            const terminal = buildBackroomsIntakeTerminal(this.mats, this.geo);
            terminal.position.set(termFaceX, 0, -0.8);
            terminal.rotation.y = d.rotY;
            group.add(terminal);
            addColliderLocal(termFaceX - d.dx * 0.32, -0.8, 0.62, 0.92);
            addInteractableLocal(
              termFaceX - d.dx * 0.62,
              1.18,
              -0.8,
              'intake_terminal',
              '[SPACE] Sign Exit Clearance Terminal',
              'SECTOR 0 · EXIT CLEARANCE LOG',
            );
          }

          addColliderLocal(furX, 0, backroomsFurringDepth + 0.08, CELL_SIZE - 0.08);
        } else if (isBackrooms && isNarrowBackroomsEW && d.dz !== 0) {
          // Authentic narrow E-W Level 0 Backrooms drywall corridor furring (3.66m tight corridor width!)
          const furZ = innerFaceZ - d.dz * (backroomsFurringDepth * 0.5);
          const fur = new THREE.Mesh(this.geo.box, wallMat);
          fur.scale.set(CELL_SIZE - 0.1, height - 0.02, backroomsFurringDepth);
          fur.position.set(0, (height - 0.02) * 0.5, furZ);
          fur.castShadow = true;
          fur.receiveShadow = true;
          group.add(fur);

          const furBb = new THREE.Mesh(this.geo.box, this.mats.baseboard);
          furBb.scale.set(CELL_SIZE - 0.1, 0.14, 0.045);
          furBb.position.set(0, 0.07, innerFaceZ - d.dz * (backroomsFurringDepth + 0.02));
          group.add(furBb);

          const detail = buildBackroomsWallDetail(this.mats, this.geo, rng);
          detail.position.set(0, 0, innerFaceZ - d.dz * (backroomsFurringDepth + 0.01));
          detail.rotation.y = d.rotY;
          group.add(detail);

          addColliderLocal(0, furZ, CELL_SIZE - 0.08, backroomsFurringDepth + 0.08);
        } else if (isBackrooms) {
          // Realistic Backrooms junction/alcove wall: grounded wall outlets/vents + occasional drywall pilaster or fire door
          const detail = buildBackroomsWallDetail(this.mats, this.geo, rng);
          detail.position.set(innerFaceX, 0, innerFaceZ);
          detail.rotation.y = d.rotY;
          group.add(detail);

          if (cx === this.originCellX && cz === this.originCellZ && d.dx === 1) {
            const terminal = buildBackroomsIntakeTerminal(this.mats, this.geo);
            terminal.position.set(innerFaceX, 0, -0.8);
            terminal.rotation.y = d.rotY;
            group.add(terminal);
            addColliderLocal(innerFaceX - d.dx * 0.32, -0.8, 0.62, 0.92);
            addInteractableLocal(
              innerFaceX - d.dx * 0.62,
              1.18,
              -0.8,
              'intake_terminal',
              '[SPACE] Sign Exit Clearance Terminal',
              'SECTOR 0 · EXIT CLEARANCE LOG',
            );
          } else if (rng.chance(0.24)) {
            const door = buildFireExitDoor(this.mats, this.geo, corrupted);
            door.position.set(innerFaceX, 0, innerFaceZ);
            door.rotation.y = d.rotY;
            group.add(door);
          } else if (rng.chance(0.45) && !(cx === this.originCellX && cz === this.originCellZ)) {
            // Protruding commercial drywall column/chase breaking wide junctions into tight realistic alcoves
            const chaseDepth = 0.88;
            const chaseW = 1.95;
            const chaseX = d.isXSpan ? (rng.chance(0.5) ? -1.4 : 1.4) : innerFaceX - d.dx * (chaseDepth * 0.5);
            const chaseZ = d.isXSpan ? innerFaceZ - d.dz * (chaseDepth * 0.5) : (rng.chance(0.5) ? -1.4 : 1.4);
            const chase = new THREE.Mesh(this.geo.box, wallMat);
            if (d.isXSpan) chase.scale.set(chaseW, height - 0.02, chaseDepth);
            else chase.scale.set(chaseDepth, height - 0.02, chaseW);
            chase.position.set(chaseX, (height - 0.02) * 0.5, chaseZ);
            chase.castShadow = true;
            chase.receiveShadow = true;
            group.add(chase);
            addColliderLocal(
              chaseX,
              chaseZ,
              d.isXSpan ? chaseW + 0.06 : chaseDepth + 0.06,
              d.isXSpan ? chaseDepth + 0.06 : chaseW + 0.06,
            );
          }
        }
      } else {
        // =====================================================================
        // OPEN EDGES -> REAL CARVED WALK-THROUGH DOORWAYS, ARCHWAYS & PARTITIONS
        // Canonicalized strictly to North (dz=-1) and West (dx=-1) edges so NO
        // shared doorway or archway ever duplicates or z-fights!
        // =====================================================================
        const ncx = cx + d.dx;
        const ncz = cz + d.dz;
        const isCanonicalEdge = d.dz === -1 || d.dx === -1;
        const neighborIsTunnel = this.transitionTunnelCells.has(this.cellKey(ncx, ncz));

        if (!isCanonicalEdge || isTransitionTunnel || neighborIsTunnel) continue;

        const edgeX = d.isXSpan ? 0 : d.dx * (CELL_SIZE * 0.5);
        const edgeZ = d.isXSpan ? d.dz * (CELL_SIZE * 0.5) : 0;
        const neighborBiome = this.getBiomeAt(ncx, ncz);
        const neighborHeight = this.getCellHeightAt(ncx, ncz, neighborBiome);
        const edgeHeight = Math.min(height, neighborHeight);
        const maxEdgeHeight = Math.max(height, neighborHeight);
        const edgeRng = new SeededRandom(
          hashCellUnique(this.sessionSalt + 919, cx * 5 + (d.isXSpan ? 1 : 3), cz * 5, epoch),
        );

        const addSplitOpeningColliders = (openW: number, maxY?: number) => {
          const safeOpenW = Math.min(CELL_SIZE - 1.2, Math.max(1.65, openW));
          const pierW = (CELL_SIZE - safeOpenW) * 0.5;
          const pierOffset = safeOpenW * 0.5 + pierW * 0.5;
          if (d.isXSpan) {
            addColliderLocal(-pierOffset, edgeZ, pierW, WALL_THICKNESS + 0.14, 0, maxY);
            addColliderLocal(pierOffset, edgeZ, pierW, WALL_THICKNESS + 0.14, 0, maxY);
          } else {
            addColliderLocal(edgeX, -pierOffset, WALL_THICKNESS + 0.14, pierW, 0, maxY);
            addColliderLocal(edgeX, pierOffset, WALL_THICKNESS + 0.14, pierW, 0, maxY);
          }
        };

        const placeDoorway = (
          openW: number,
          doorH: number,
          style: DoorwayStyle,
          accent?: THREE.Material,
          maxY?: number,
        ) => {
          const dw = buildWalkthroughDoorwayWall(
            this.mats,
            this.geo,
            wallMat,
            CELL_SIZE,
            edgeHeight,
            WALL_THICKNESS,
            openW,
            doorH,
            style,
            edgeRng,
            accent,
          );
          dw.position.set(edgeX, 0, edgeZ);
          dw.rotation.y = d.rotY;
          group.add(dw);
          addSplitOpeningColliders(openW, maxY);
        };

        const placeArchway = (
          openW: number,
          springH: number,
          accent: THREE.Material,
          maxY?: number,
        ) => {
          const aw = buildArchitecturalArchwayWall(
            this.mats,
            this.geo,
            wallMat,
            accent,
            CELL_SIZE,
            edgeHeight,
            WALL_THICKNESS + 0.08,
            openW,
            springH,
          );
          aw.position.set(edgeX, 0, edgeZ);
          aw.rotation.y = d.rotY;
          group.add(aw);
          addSplitOpeningColliders(openW, maxY);
        };

        // Seal any vertical ceiling height step between adjacent cells (crucial for Phase 1+ varied heights & Phase 2+ fused worlds!)
        if (maxEdgeHeight - edgeHeight > 0.14) {
          const stepH = maxEdgeHeight - edgeHeight;
          const transomMat =
            neighborBiome === 'poolrooms' || biome === 'poolrooms'
              ? this.mats.poolTileWhite
              : neighborBiome === 'mall' || biome === 'mall'
                ? this.mats.mallWallPlaster
                : wallMat;
          const transom = new THREE.Mesh(this.geo.box, transomMat);
          if (d.isXSpan) transom.scale.set(CELL_SIZE + 0.04, stepH + 0.08, WALL_THICKNESS + 0.04);
          else transom.scale.set(WALL_THICKNESS + 0.04, stepH + 0.08, CELL_SIZE + 0.04);
          transom.position.set(edgeX, edgeHeight + stepH * 0.5, edgeZ);
          transom.receiveShadow = true;
          group.add(transom);
        }

        const isOriginSightline =
          cx === this.originCellX && cz === this.originCellZ && d.dz === -1;

        // SEAMLESS CROSS-WORLD ARCHITECTURAL BRIDGE (Phase 2+ AI World Integration!)
        // Whenever two different worlds touch on an open edge, ALWAYS frame the threshold with a real
        // architectural doorway or tiled archway so walking from Backrooms directly into Poolrooms/School/House feels seamless!
        if (neighborBiome !== biome) {
          if (neighborBiome === 'poolrooms' || biome === 'poolrooms') {
            placeArchway(2.8, Math.min(edgeHeight - 0.85, 2.35), this.mats.poolTileAqua);
          } else if (neighborBiome === 'school' || biome === 'school') {
            placeDoorway(2.05, Math.min(edgeHeight - 0.35, 2.36), 'school');
          } else if (neighborBiome === 'house' || biome === 'house') {
            placeDoorway(1.95, Math.min(edgeHeight - 0.35, 2.32), 'house');
          } else if (neighborBiome === 'arcade' || biome === 'arcade') {
            placeDoorway(2.4, Math.min(edgeHeight - 0.35, 2.45), 'arcade', this.mats.emeraldBaseboardLight);
          } else if (neighborBiome === 'library' || biome === 'library') {
            placeDoorway(2.35, Math.min(edgeHeight - 0.35, 2.55), 'library');
          } else if (neighborBiome === 'neural' || biome === 'neural') {
            placeDoorway(2.15, Math.min(edgeHeight - 0.35, 2.45), 'neural', this.neuralMats?.accent ?? this.mats.emeraldBaseboardLight);
          } else {
            placeDoorway(2.15, Math.min(edgeHeight - 0.35, 2.36), 'office');
          }
          continue;
        }

        if (isHouse) {
          const nRoom = this.getHouseRoomType(ncx, ncz);
          const roomChanged = nRoom !== houseRoomType;
          const isStairEdge =
            houseRoomType === 'stairs' ||
            nRoom === 'stairs' ||
            this.isUpperGalleryCell(cx, cz, biome) ||
            this.isUpperGalleryCell(ncx, ncz, biome);
          // Real residential framed doorways separating hallway, bedrooms, dining, kitchen, living room!
          if (!isStairEdge && (roomChanged || edgeRng.chance(0.55))) {
            placeDoorway(1.95, 2.32, 'house');
          } else if (!isStairEdge) {
            const header = new THREE.Mesh(this.geo.box, wallMat);
            if (d.isXSpan) header.scale.set(CELL_SIZE, 0.44, WALL_THICKNESS);
            else header.scale.set(WALL_THICKNESS, 0.44, CELL_SIZE);
            header.position.set(edgeX, edgeHeight - 0.22, edgeZ);
            group.add(header);
          }
        } else if (isSchool) {
          const nRoom = this.getSchoolRoomType(ncx, ncz);
          const isStairEdge =
            schoolRoomType === 'stairwell' ||
            nRoom === 'stairwell' ||
            this.isUpperGalleryCell(cx, cz, biome) ||
            this.isUpperGalleryCell(ncx, ncz, biome);
          if ((schoolRoomType === 'corridor' && nRoom === 'classroom') || (schoolRoomType === 'classroom' && nRoom === 'corridor')) {
            // Authentic School Corridor <-> Classroom partition with real ajar classroom door
            // AND wide wired-glass observation window looking into the furnished classroom!
            const part = buildSchoolClassroomPartitionWall(
              this.mats,
              this.geo,
              CELL_SIZE,
              edgeHeight,
              WALL_THICKNESS,
              1.9,
              2.34,
            );
            part.position.set(edgeX, 0, edgeZ);
            part.rotation.y = d.rotY;
            group.add(part);

            // Split colliders matching the off-center classroom doorway (local x in [-2.60, -0.70] open)
            // d.rotY = Math.PI * 0.5 (west edge, dx=-1) maps local +X -> world -Z; d.rotY = 0 (north edge, dz=-1) maps local +X -> world +X
            if (d.isXSpan) {
              addColliderLocal(-3.3, edgeZ, 1.4, WALL_THICKNESS + 0.14, 0, SCHOOL_FLOOR2_Y - 0.1);
              addColliderLocal(1.65, edgeZ, 4.7, WALL_THICKNESS + 0.14, 0, SCHOOL_FLOOR2_Y - 0.1);
            } else {
              addColliderLocal(edgeX, 3.3, WALL_THICKNESS + 0.14, 1.4, 0, SCHOOL_FLOOR2_Y - 0.1);
              addColliderLocal(edgeX, -1.65, WALL_THICKNESS + 0.14, 4.7, 0, SCHOOL_FLOOR2_Y - 0.1);
            }
          } else if (!isStairEdge && schoolRoomType === 'corridor' && nRoom === 'corridor' && d.dz === -1 && Math.abs(cz) % 2 === 1) {
            // Institutional wing frame portal along long school hallway
            placeDoorway(4.1, 2.75, 'school', undefined, SCHOOL_FLOOR2_Y - 0.15);
          } else if (!isStairEdge && schoolRoomType === 'classroom' && nRoom === 'classroom') {
            placeDoorway(1.85, 2.32, 'school');
          }
        } else if (isPool) {
          const nCathedral = this.isPoolCathedralCell(ncx, ncz);
          if (isPoolCathedral && nCathedral) {
            if ((Math.abs(cx + cz) % 2 === 0 || edgeRng.chance(0.38)) && !isOriginSightline) {
              placeArchway(3.9, Math.min(edgeHeight - 1.8, 4.4), this.mats.poolTileAqua);
            } else if (d.dz === -1 && (cx + cz) % 2 === 0) {
              const arch = buildPoolCathedralArch(this.mats, this.geo, edgeHeight, 'x');
              arch.position.set(0, 0, -CELL_SIZE * 0.5 + 0.45);
              group.add(arch);
            }
          } else {
            // Curved cream-tiled archway galleries between pool corridors & chambers!
            if (edgeRng.chance(0.62) || isPoolCathedral !== nCathedral) {
              placeArchway(3.0, Math.min(edgeHeight - 1.0, 2.15), this.mats.poolTileWhite);
            }
          }
        } else if (isBackrooms) {
          const roll = edgeRng.next();
          if (!isOriginSightline && roll < 0.44) {
            // Authentic Backrooms office doorway wall with door jambs & swung-open office door
            placeDoorway(2.05, 2.34, 'office');
          } else if (!isOriginSightline && roll < 0.78) {
            // Asymmetric protruding office partition wall (breaks the uniform 8m box look!)
            const partW = 2.85;
            const side = edgeRng.chance(0.5) ? -1 : 1;
            const offset = side * (CELL_SIZE * 0.5 - partW * 0.5);
            const part = new THREE.Mesh(this.geo.box, wallMat);
            if (d.isXSpan) {
              part.scale.set(partW, edgeHeight - 0.01, WALL_THICKNESS);
              part.position.set(offset, (edgeHeight - 0.01) * 0.5, edgeZ);
              addColliderLocal(offset, edgeZ, partW, WALL_THICKNESS + 0.14);
            } else {
              part.scale.set(WALL_THICKNESS, edgeHeight - 0.01, partW);
              part.position.set(edgeX, (edgeHeight - 0.01) * 0.5, offset);
              addColliderLocal(edgeX, offset, WALL_THICKNESS + 0.14, partW);
            }
            part.castShadow = true;
            part.receiveShadow = true;
            group.add(part);
          }
        } else if (isArcade) {
          const nLobby = this.isArcadeLobbyCell(ncx, ncz);
          if (isArcadeLobby !== nLobby || (!isArcadeLobby && d.dz === -1 && Math.abs(cz) % 2 === 1)) {
            placeDoorway(2.6, 2.55, 'arcade', this.mats.emeraldBaseboardLight);
          }
        } else if (isLibrary) {
          const nearEndHub =
            Math.abs(cx - this.originCellX) <= 1 &&
            cz >= this.originCellZ - 3 &&
            cz <= this.originCellZ;
          if (!nearEndHub && edgeRng.chance(0.32)) {
            placeDoorway(2.45, 2.7, 'library');
          }
        } else if (isSupermarket) {
          const farCross = Math.abs(cx - this.originCellX) >= 2 && d.dx === -1 && edgeRng.chance(0.35);
          if (farCross) {
            placeDoorway(2.7, 2.6, 'industrial');
          }
        } else if (isMall) {
          const isEscalatorLane =
            cx === this.originCellX && cz >= this.originCellZ - 3 && cz <= this.originCellZ;
          if (!isEscalatorLane && edgeRng.chance(0.34)) {
            placeArchway(4.4, 3.35, this.mats.mallAccentTeal, MALL_FLOOR2_Y - 0.15);
          }
        } else if (isEmerald) {
          if (d.dz === -1 && Math.abs(cz) % 2 === 1) {
            placeDoorway(2.15, 2.4, 'industrial', this.mats.emeraldBaseboardLight);
          }
        } else if (isPlayrooms) {
          const nearPlayHub =
            Math.abs(cx - this.originCellX) <= 1 &&
            cz >= this.originCellZ - 2 &&
            cz <= this.originCellZ;
          if (!nearPlayHub && edgeRng.chance(0.3)) {
            placeArchway(3.6, 2.45, this.mats.playroomPurpleSlide);
          }
        } else if (isNeural && nSpec && nMats) {
          const topo = nSpec.topology;
          if (topo === 'hyper_maze' || topo === 'tilted_domestic' || topo === 'mirror_corridor') {
            if (!isOriginSightline && edgeRng.chance(0.62)) {
              placeDoorway(2.05, Math.min(edgeHeight - 0.35, 2.48), 'neural', nMats.accent);
            }
          } else if (!isOriginSightline && edgeRng.chance(0.46)) {
            placeArchway(3.7, Math.min(edgeHeight - 1.4, 3.6), nMats.accent);
          }
        }
      }
    }

    // =========================================================================
    // 5. ICONIC REFERENCE-FAITHFUL INTERIOR SETPIECES + COMFORT/TRAUMA PROPS
    // =========================================================================
    const isOriginCell = cx === this.originCellX && cz === this.originCellZ;
    const erosion01 = this.biomeErosion[biome] ?? 0;

    if (isLibrary) {
      // Iconic "THE END" reception hub right ahead of origin!
      if (cx === this.originCellX && cz === this.originCellZ - 2) {
        const endDesk = buildLibraryEndDesk(this.mats, this.geo);
        group.add(endDesk);
        addColliderLocal(0, -0.35, 3.8, 1.3);
        addInteractableLocal(
          0,
          1.2,
          0.9,
          'comfort_prop',
          '[SPACE] Check "THE END" Terminal',
          'A beige CRT terminal sits beneath the yellow "THE END" sign.',
          undefined,
          undefined,
          undefined,
          undefined,
          'library',
        );
      } else if (!isOriginCell && Math.abs(cx - this.originCellX) % 2 === 1) {
        const shelves = buildLibraryBookshelfRow(this.mats, this.geo, Math.abs(cz) % 2 === 0);
        group.add(shelves);
        addColliderLocal(0, -1.85, 3.8, 0.55);
        addColliderLocal(0, 1.85, 3.8, 0.55);
      }
    } else if (isPlayrooms) {
      // Uncanny Indoor Kids Playplace: giant faux wood tree + playhouse + blue river + Colorful Talking Plush Bunny!
      if (cx === this.originCellX && cz === this.originCellZ - 2) {
        const treeHouse = buildPlayroomSetpiece(this.mats, this.geo, 'tree_house', height);
        group.add(treeHouse);
        addColliderLocal(1.4, -0.6, 1.3, 1.3);
        addColliderLocal(-1.35, -0.9, 2.2, 1.9);

        // Signature Playrooms Colorful Plush Bunny (`enem_AI.md`) seated right beside the playhouse!
        const bunny = buildPlayroomPlushBunny(this.mats, this.geo, erosion01);
        bunny.position.set(-0.15, 0, 1.25);
        bunny.rotation.y = 0.22;
        trackDisposable(bunny);
        group.add(bunny);
        // Once the Predator begins eroding the Playrooms, the bunny's head subtly tracks you when you look away!
        if (erosion01 > 0.28) {
          mannequins.push(bunny);
        }
        addInteractableLocal(
          -0.15,
          0.75,
          1.25,
          'comfort_prop',
          '[SPACE] Listen to Plush Bunny',
          'A bright pastel plush bunny with a small speaker stitched into its belly.',
          undefined,
          undefined,
          undefined,
          undefined,
          'playrooms',
        );
      } else if (cz === this.originCellZ - 1 && Math.abs(cx - this.originCellX) <= 2) {
        const river = buildPlayroomSetpiece(this.mats, this.geo, 'river_bridge', height);
        trackDisposable(river);
        group.add(river);
      } else if (!isOriginCell && (cx + cz) % 3 === 0) {
        const picnic = buildPlayroomSetpiece(this.mats, this.geo, 'picnic', height);
        group.add(picnic);
        if ((cx * 3 + cz) % 2 === 0) {
          const extraBunny = buildPlayroomPlushBunny(this.mats, this.geo, erosion01);
          extraBunny.position.set(-1.35, 0.44, -0.4);
          extraBunny.rotation.y = -0.35;
          trackDisposable(extraBunny);
          group.add(extraBunny);
          if (erosion01 > 0.25) mannequins.push(extraBunny);
          addInteractableLocal(
            -1.35,
            0.9,
            -0.4,
            'comfort_prop',
            '[SPACE] Listen to Plush Bunny',
            'Another plush bunny sitting perched on a green beanbag.',
            undefined,
            undefined,
            undefined,
            undefined,
            'playrooms',
          );
        }
      }
    } else if (isSupermarket) {
      // Semantic Supermarket Architecture: checkout counter zone, cart collection bays, shelving aisles, swinging aisle signs!
      const isCordCell = cx === this.originCellX && cz === this.originCellZ - 2;
      const isCounterCell = cx === this.originCellX && cz === this.originCellZ - 4;
      const smPlanner = new SemanticRoomPlanner({
        cellKey: key,
        cx,
        cz,
        worldX: wx,
        worldZ: wz,
        biome: 'supermarket',
        roomType: isCounterCell ? 'checkout_hall' : 'grocery_aisle',
        width: CELL_SIZE,
        depth: CELL_SIZE,
        floorElevation: 0,
        ceilingHeight: height,
        wallThickness: WALL_THICKNESS,
        openN,
        openS,
        openE,
        openW,
        hasStairs: false,
        centerSetpieceAllowed: false,
      });

      if (isCordCell || isCounterCell) {
        const smProps = buildSupermarketProps(this.mats, this.geo, height, isCordCell, isCounterCell);
        group.add(smProps);
        if (isCounterCell) {
          addColliderLocal(0, -2.6, 4.8, 0.9);
          smPlanner.registerExistingObstacle('sm_counter', 'Service Counter', 0, -2.6, 4.8, 1.1, 0.9, false);
          const intercom = buildComfortVoiceProp(this.mats, this.geo, 'intercom', erosion01);
          intercom.position.set(1.6, 0, -1.9);
          trackDisposable(intercom);
          group.add(intercom);
          addInteractableLocal(
            1.6,
            1.3,
            -1.9,
            'comfort_prop',
            '[SPACE] Listen to Store PA',
            'A dusty supermarket PA speaker.',
            undefined,
            undefined,
            undefined,
            undefined,
            'supermarket',
          );
        }
      } else if (!isOriginCell && !(cx === this.originCellX && cz === this.originCellZ - 1)) {
        // Real double-sided grocery shelving gondola aisles flanking a clean 3.4m walkable aisle!
        for (const sx of [-2.4, 2.4]) {
          const shelf = buildSupermarketShelvingAisle(this.mats, this.geo);
          shelf.position.set(sx, 0, 0);
          group.add(shelf);
          addColliderLocal(sx, 0, 1.15, 5.25);
          smPlanner.registerExistingObstacle(`shelf_${sx}`, 'Grocery Shelving', sx, 0, 1.15, 2.2, 5.25, false);
        }
      } else if (cx === this.originCellX && cz === this.originCellZ - 1 && !this.cartTestArenaActive) {
        // Checkout lane composition + articulated shopping cart ready in the cart return lane!
        const checkout = buildSemanticFurnitureGroup('supermarket_checkout', {
          wood: this.mats.houseWoodFloor,
          metal: this.archMats.ductGalvanized,
          accent: this.archMats.keypadPanel,
          fabric: this.mats.hallwayCarpet,
          dark: this.archMats.pipeMetal,
          glass: this.mats.skylightGlass,
        });
        checkout.group.position.set(-2.35, 0, -1.8);
        checkout.group.rotation.y = Math.PI * 0.5;
        group.add(checkout.group);
        addColliderLocal(-2.35, -1.8, 0.95, 2.25);
        smPlanner.registerExistingObstacle('sm_checkout', 'Checkout Lane', -2.35, -1.8, 0.95, 2.2, 2.25, false);
      }

      // Spawn articulated shopping carts strictly in validated corner/cart_collection zones (never center-of-room!)
      if (!this.cartTestArenaActive && ((cx === this.originCellX && cz === this.originCellZ - 1) || rng.chance(0.32))) {
        const cartPlace = smPlanner.tryPlaceProp(
          {
            id: `sm_cart_${key}`,
            label: 'Shopping Cart',
            category: 'interactive_equipment',
            preferredZones: ['cart_collection', 'corner_zone', 'wall_zone'],
            width: 0.72,
            height: 1.02,
            depth: 1.12,
            clearancePad: 0.28,
            blocksNavigation: false,
          },
          rng,
        );
        if (cartPlace.accepted && cartPlace.record) {
          this.spawnShoppingCart(
            `sm_cart_${key}`,
            wx + cartPlace.record.localX,
            0,
            wz + cartPlace.record.localZ,
            cartPlace.record.yaw,
            key,
          );
        }
      }

      // Swinging overhead supermarket aisle sign
      if (!isOriginCell && rng.chance(0.55)) {
        const sign = buildSwingingSignAssembly(this.archMats.pipeMetal, this.mats.schoolLabSign, 1.65, 0.38);
        sign.root.position.set(0, height, 0);
        group.add(sign.root);
        this.envAnimator.register({
          cellKey: key,
          kind: 'swinging_sign',
          obj: sign.swingPivot,
          baseX: 0,
          baseY: height,
          baseZ: 0,
          speed: rng.range(0.85, 1.45),
          amplitude: rng.range(0.04, 0.085),
          phase: rng.range(0, Math.PI * 2),
          floorY: 0,
          ceilingY: height,
          requiresPower: false,
        });
      }
    } else if (isSchool) {
      if (schoolRoomType === 'corridor' && Math.abs(cz) % 2 === 1) {
        // Hanging blue "↑ LABS 119-24" corridor sign overhead
        const labSign = new THREE.Mesh(this.geo.box, this.mats.schoolLabSign);
        labSign.scale.set(1.85, 0.42, 0.08);
        labSign.position.set(0, Math.min(height, SCHOOL_HEIGHT) - 0.58, 0);
        group.add(labSign);
        if (cx === this.originCellX && cz === this.originCellZ - 1) {
          const intercom = buildComfortVoiceProp(this.mats, this.geo, 'intercom', erosion01);
          intercom.position.set(2.4, 0, -0.5);
          intercom.rotation.y = -Math.PI * 0.5;
          trackDisposable(intercom);
          group.add(intercom);
          addInteractableLocal(
            2.4,
            1.3,
            -0.5,
            'comfort_prop',
            '[SPACE] Press Hallway Intercom',
            'A school corridor wall intercom.',
            undefined,
            undefined,
            undefined,
            undefined,
            'school',
          );
        }
      } else if (schoolRoomType === 'classroom') {
        const classroom = buildAuthenticSchoolClassroom(this.mats, this.geo, corrupted || erosion01 > 0.48);
        trackDisposable(classroom);
        group.add(classroom);
        // Accurate colliders for teacher's desk + bookcase (leaving aisles cleanly walkable!)
        addColliderLocal(-1.15, -2.25, 1.55, 0.8);
        addColliderLocal(2.95, -1.6, 0.5, 1.7);
      }
    } else if (isArcade && !isOriginCell && cx === this.originCellX && cz === this.originCellZ - 2) {
      const cab = buildComfortVoiceProp(this.mats, this.geo, 'arcade_cab', erosion01);
      cab.position.set(1.9, 0, -0.4);
      cab.rotation.y = -Math.PI * 0.42;
      trackDisposable(cab);
      group.add(cab);
      addColliderLocal(1.9, -0.4, 0.9, 0.9);
      addInteractableLocal(
        1.9,
        1.25,
        -0.4,
        'comfort_prop',
        '[SPACE] Inspect Arcade Cabinet',
        'A softly humming 1996 arcade cabinet.',
        undefined,
        undefined,
        undefined,
        undefined,
        'arcade',
      );
    } else if (isPool && cx === this.originCellX && cz === this.originCellZ - 1) {
      const intercom = buildComfortVoiceProp(this.mats, this.geo, 'intercom', erosion01);
      intercom.position.set(2.2, 0.24, -0.3);
      intercom.rotation.y = -Math.PI * 0.5;
      trackDisposable(intercom);
      group.add(intercom);
      addInteractableLocal(
        2.2,
        1.45,
        -0.3,
        'comfort_prop',
        '[SPACE] Listen to Pool Intercom',
        'A damp waterproof pool deck intercom.',
        undefined,
        undefined,
        undefined,
        undefined,
        'poolrooms',
      );
    } else if (isMall && !isOriginCell) {
      const featureRoll = rng.next();
      if (cx === this.originCellX && cz === this.originCellZ - 2) {
        const esc = buildWalkableEscalator(this.mats, this.geo);
        group.add(esc);
        ramps.push({
          minX: wx - 0.82,
          maxX: wx + 0.82,
          minZ: wz - 2.75,
          maxZ: wz + 2.75,
          ascendAxis: '-z',
          topY: MALL_FLOOR2_Y,
        });
        const snow = buildSnowyMallDrift(this.mats, this.geo);
        snow.position.set(2.1, 0, 1.2);
        group.add(snow);
      } else if (featureRoll < 0.25) {
        const snow = buildSnowyMallDrift(this.mats, this.geo);
        group.add(snow);
      } else if (featureRoll < 0.44) {
        const fountain = buildMallFountain(this.mats, this.geo);
        group.add(fountain);
        addColliderLocal(0, 0, 3.2, 3.2, 0, 2.2);
      } else if (featureRoll < 0.62) {
        const planter = buildMallPlanter(this.mats, this.geo, rng);
        group.add(planter);
        addColliderLocal(0, 0, 2.0, 2.0, 0, 2.2);
      } else if (featureRoll < 0.78) {
        const kiosk = buildDirectoryKiosk(this.mats, this.geo, corrupted || erosion01 > 0.5);
        kiosk.position.set(1.6, 0, 0.8);
        group.add(kiosk);
        addColliderLocal(1.6, 0.8, 1.2, 0.55, 0, 2.4);
      } else if (featureRoll < 0.9) {
        const bench = buildMallBench(this.mats, this.geo);
        bench.position.set(-1.5, 0, 0);
        group.add(bench);
        const mq = buildCreepyMannequin(this.mats, this.geo, rng);
        mq.position.set(2.1, 0, -1.6);
        group.add(mq);
        mannequins.push(mq);
      }
    } else if (isHouse && !isOriginCell) {
      if (houseRoomType === 'hallway') {
        const runner = buildHouseHallwayRunner(this.mats, this.geo);
        group.add(runner);
      } else if (houseRoomType === 'stairs') {
        const stairs = buildHouseStaircase(this.mats, this.geo);
        stairs.position.set(-0.9, 0, 0.25);
        trackDisposable(stairs);
        group.add(stairs);
        ramps.push({
          minX: wx - 1.72,
          maxX: wx - 0.08,
          minZ: wz - 1.88,
          maxZ: wz + 2.38,
          ascendAxis: '-z',
          topY: HOUSE_FLOOR2_Y,
        });
        upperFloors.push({
          minX: wx - 1.9,
          maxX: wx + 1.2,
          minZ: wz - 4.0,
          maxZ: wz - 1.82,
          y: HOUSE_FLOOR2_Y,
        });
      } else if (houseRoomType === 'bedroom') {
        const bed = buildHouseBedroom(this.mats, this.geo, corrupted || erosion01 > 0.45);
        trackDisposable(bed);
        group.add(bed);
        addColliderLocal(0, -0.45, 1.8, 2.2);
      } else if (houseRoomType === 'kitchen') {
        const kitchen = buildHouseKitchen(this.mats, this.geo);
        group.add(kitchen);
        addColliderLocal(0, -2.55, 3.6, 0.8);
      } else if (houseRoomType === 'dining') {
        const dining = buildHouseDiningRoom(this.mats, this.geo, corrupted || erosion01 > 0.45);
        trackDisposable(dining);
        group.add(dining);
        addColliderLocal(0, 0, 2.1, 1.2);
      } else if (houseRoomType === 'living') {
        const living = buildHouseLivingRoom(this.mats, this.geo);
        group.add(living);
        addColliderLocal(0, -0.78, 2.2, 0.9);
        const radio = buildComfortVoiceProp(this.mats, this.geo, 'radio', erosion01);
        radio.position.set(-1.65, 0, 0.2);
        radio.rotation.y = Math.PI * 0.4;
        trackDisposable(radio);
        group.add(radio);
        addInteractableLocal(
          -1.65,
          0.7,
          0.2,
          'comfort_prop',
          '[SPACE] Listen to Mantel Radio',
          'A warm walnut living-room radio.',
          undefined,
          undefined,
          undefined,
          undefined,
          'house',
        );
        const tv = buildCrtTelevision(this.mats, this.geo);
        tv.position.set(0, 0, 1.65);
        tv.rotation.y = Math.PI;
        group.add(tv);
        addColliderLocal(0, 1.65, 1.0, 0.65);
        const lamp = buildFloorLamp(this.mats, this.geo);
        lamp.position.set(1.55, 0, -0.95);
        trackDisposable(lamp);
        group.add(lamp);
      }
    } else if (isBackrooms && !isOriginCell && !isNarrowBackroomsNS && !isNarrowBackroomsEW && !this.isStairwellCell(cx, cz, biome) && rng.chance(0.18)) {
      const brPlanner = new SemanticRoomPlanner({
        cellKey: key,
        cx,
        cz,
        worldX: wx,
        worldZ: wz,
        biome: 'backrooms',
        roomType: 'open_hall',
        width: CELL_SIZE,
        depth: CELL_SIZE,
        floorElevation: 0,
        ceilingHeight: height,
        wallThickness: WALL_THICKNESS,
        openN,
        openS,
        openE,
        openW,
        hasStairs: false,
        centerSetpieceAllowed: false,
      });
      if (rng.chance(0.45)) {
        const res = brPlanner.tryPlaceProp(
          {
            id: `vend_${key}`,
            label: 'Vending Machine',
            category: 'floor_mounted',
            preferredZones: ['wall_zone', 'corner_zone'],
            width: 1.1,
            height: 2.0,
            depth: 0.85,
            clearancePad: 0.22,
            blocksNavigation: true,
          },
          rng,
        );
        if (res.accepted && res.record) {
          const vend = buildVendingMachine(this.mats, this.geo);
          vend.position.set(res.record.localX, 0, res.record.localZ);
          vend.rotation.y = res.record.yaw;
          group.add(vend);
          colliders.push(brPlanner.toWorldCollider(res.record));
        }
      } else {
        const res = brPlanner.tryPlaceProp(
          {
            id: `cone_${key}`,
            label: 'Caution Cone',
            category: 'corner_mounted',
            preferredZones: ['corner_zone', 'wall_zone'],
            width: 0.45,
            height: 0.72,
            depth: 0.45,
            clearancePad: 0.14,
            blocksNavigation: false,
          },
          rng,
        );
        if (res.accepted && res.record) {
          const cone = buildCautionCone(this.mats, this.geo);
          cone.position.set(res.record.localX, 0, res.record.localZ);
          group.add(cone);
        }
      }
    } else if (isNeural && nSpec && nMats && !isOriginCell) {
      if (rng.chance(0.56)) {
        const surreal = buildNeuralSurrealProp(this.mats, this.geo, nSpec, nMats.accent, rng, height);
        const sx = rng.range(-1.8, 1.8);
        const sz = rng.range(-1.8, 1.8);
        surreal.position.set(sx, nSpec.hasWater ? 0.24 : 0, sz);
        surreal.rotation.y = rng.range(0, Math.PI * 2);
        trackDisposable(surreal);
        group.add(surreal);
        const spawnedM = surreal.userData.mannequins as THREE.Group[] | undefined;
        if (spawnedM && spawnedM.length > 0) mannequins.push(...spawnedM);
        if (nSpec.propTheme === 'monolith_pillars' || nSpec.propTheme === 'endless_desks' || nSpec.propTheme === 'plush_effigies') {
          addColliderLocal(sx, sz, 1.25, 1.0);
        }
      }
      if (rng.chance(0.24)) {
        const relay = buildComfortVoiceProp(this.mats, this.geo, 'intercom', Math.max(erosion01, 0.35));
        relay.position.set(-2.3, 0, -2.3);
        relay.rotation.y = Math.PI * 0.25;
        trackDisposable(relay);
        group.add(relay);
        addInteractableLocal(
          -2.3,
          1.35,
          -2.3,
          'comfort_prop',
          '[SPACE] Listen to Wall Relay',
          'A humming neural relay bolted into the synthesized wall.',
          undefined,
          undefined,
          undefined,
          undefined,
          'neural',
        );
      }
    }

    // =========================================================================
    // 5A-PART3. SEMANTIC STORYTELLING PROP PASS (strictly wall/corner anchored, zero center clutter)
    // =========================================================================
    if (!isOriginCell && !this.isStairwellCell(cx, cz, biome) && !isPool && !isNeural && rng.chance(0.46)) {
      const candidates = STORYTELLING_PROP_CATALOG.filter((d) => d.biomes.includes(biome));
      if (candidates.length > 0) {
        const storyPlanner = new SemanticRoomPlanner({
          cellKey: `${key}_story`,
          cx,
          cz,
          worldX: wx,
          worldZ: wz,
          biome,
          roomType: 'storytelling',
          width: CELL_SIZE,
          depth: CELL_SIZE,
          floorElevation: 0,
          ceilingHeight: height,
          wallThickness: WALL_THICKNESS,
          openN,
          openS,
          openE,
          openW,
          hasStairs: false,
          centerSetpieceAllowed: false,
        });
        for (const c of colliders) {
          const lx = (c.minX + c.maxX) * 0.5 - wx;
          const lz = (c.minZ + c.maxZ) * 0.5 - wz;
          const cw = Math.max(0.2, c.maxX - c.minX);
          const cd = Math.max(0.2, c.maxZ - c.minZ);
          if (Math.abs(lx) < CELL_SIZE * 0.48 && Math.abs(lz) < CELL_SIZE * 0.48) {
            storyPlanner.registerExistingObstacle(`ex_${Math.round(lx * 10)}_${Math.round(lz * 10)}`, 'Existing', lx, lz, cw, 2.0, cd, true);
          }
        }
        const chosen = candidates[Math.floor(rng.next() * candidates.length)];
        const placement = storyPlanner.tryPlaceProp(
          {
            id: `story_${chosen.kind}_${key}`,
            label: chosen.label,
            category: chosen.category,
            preferredZones: chosen.preferredZones,
            width: chosen.width,
            height: chosen.height,
            depth: chosen.depth,
            clearancePad: 0.24,
            blocksNavigation: chosen.category !== 'wall_mounted',
          },
          rng,
        );
        if (placement.accepted && placement.record) {
          const built = buildSemanticFurnitureGroup(chosen.kind, {
            wood: this.mats.houseWoodFloor,
            metal: this.archMats.ductGalvanized,
            accent: this.archMats.keypadPanel,
            fabric: this.mats.hallwayCarpet,
            dark: this.archMats.pipeMetal,
            glass: this.mats.skylightGlass,
          });
          built.group.position.set(placement.record.localX, placement.record.localY, placement.record.localZ);
          built.group.rotation.y = placement.record.yaw;
          trackDisposable(built.group);
          group.add(built.group);
          if (placement.record.blocksNavigation) {
            colliders.push(storyPlanner.toWorldCollider(placement.record));
          }
        }
      }
    }

    // =========================================================================
    // 5B. UNIVERSAL MULTI-FLOOR WALKABLE STAIRCASES, FLOOR 2 MEZZANINES & NON-EUCLIDEAN LOOPS!
    // =========================================================================
    const isCellStairwell = this.isStairwellCell(cx, cz, biome);
    const isCellUpperGallery = this.isUpperGalleryCell(cx, cz, biome);
    const floor2Y = this.getFloor2Height(biome);

    if (isCellStairwell && !isMall && !isHouse) {
      const stairStyle: MultiFloorStairStyle = isPool
        ? 'pool'
        : isSchool
          ? 'school'
          : isLibrary || isPlayrooms
            ? 'wood'
            : isNeural
              ? 'neural'
              : 'industrial';
      const hasEscherMirror = this.aiPhase >= 1 || Math.abs(cx + cz) % 2 === 1;
      const staircase = buildWalkableMultiFloorStaircase(
        this.mats,
        this.geo,
        floor2Y,
        stairStyle,
        hasEscherMirror,
        height,
      );
      group.add(staircase);

      // Register smooth walkable RampZone + Upper Landing Deck for Floor 1 <-> Floor 2 traversal!
      ramps.push({
        minX: wx - 0.92,
        maxX: wx + 0.92,
        minZ: wz - 2.12,
        maxZ: wz + 2.12,
        ascendAxis: '-z',
        topY: floor2Y,
      });
      upperFloors.push({
        minX: wx - 2.32,
        maxX: wx + 2.32,
        minZ: wz - 4.02,
        maxZ: wz - 2.08,
        y: floor2Y,
      });
    }

    if (isCellUpperGallery && !isMall) {
      // Connected Floor 2 Walkable Balcony / Upper Corridor Deck spanning north from the stairwell!
      const deckW = isHouse ? 3.8 : 4.6;
      const deckD = CELL_SIZE - 0.1;
      const slabMat = isPool
        ? this.mats.poolTileAqua
        : isHouse
          ? this.mats.houseTrimWhite
          : isSchool
            ? this.mats.schoolWall
            : this.mats.darkSteel;
      const topFloorMat = isPool
        ? this.mats.poolTileWhite
        : isHouse
          ? this.mats.houseWoodFloor
          : isSchool
            ? this.mats.schoolTerrazzoRose
            : floorMat;
      const railMat = isHouse || isLibrary ? this.mats.warmWood : this.mats.brushedAluminum;

      const upperSlab = new THREE.Mesh(this.geo.box, slabMat);
      upperSlab.scale.set(deckW, 0.24, deckD);
      upperSlab.position.set(0, floor2Y - 0.12, 0);
      upperSlab.castShadow = true;
      upperSlab.receiveShadow = true;
      group.add(upperSlab);

      const upperSurface = new THREE.Mesh(this.geo.plane, topFloorMat);
      upperSurface.rotation.x = -Math.PI * 0.5;
      upperSurface.scale.set(deckW, deckD, 1);
      upperSurface.position.set(0, floor2Y + 0.008, 0);
      upperSurface.receiveShadow = true;
      group.add(upperSurface);

      // Floor 2 side guardrails + north end rail (keeps player safely on Floor 2!)
      for (const side of [-1, 1]) {
        const rx = side * (deckW * 0.5 - 0.08);
        const railTop = new THREE.Mesh(this.geo.box, railMat);
        railTop.scale.set(0.06, 0.06, deckD);
        railTop.position.set(rx, floor2Y + 0.98, 0);
        group.add(railTop);
        const railMid = new THREE.Mesh(this.geo.box, railMat);
        railMid.scale.set(0.04, 0.04, deckD);
        railMid.position.set(rx, floor2Y + 0.52, 0);
        group.add(railMid);
        // Floor-2-only side colliders so Floor 1 stays unobstructed below!
        addColliderLocal(rx + side * 0.12, 0, 0.24, deckD, floor2Y - 0.1, floor2Y + 2.4);
      }

      // Support columns beneath the Floor 2 gallery
      for (const sx of [-deckW * 0.44, deckW * 0.44]) {
        for (const sz of [-2.8, 2.8]) {
          const col = new THREE.Mesh(this.geo.box, slabMat);
          col.scale.set(0.24, floor2Y - 0.16, 0.24);
          col.position.set(sx, (floor2Y - 0.16) * 0.5, sz);
          col.castShadow = true;
          col.receiveShadow = true;
          group.add(col);
          addColliderLocal(sx, sz, 0.34, 0.34, 0, floor2Y - 0.2);
        }
      }

      // Mount a Floor-2 Shifting Threshold Door only in Sandbox mode (in Campaign, Floor 2 is a safe lookout & Penrose loop!)
      if (!this.campaignMode) {
        const otherBiomes = ALL_BIOMES.filter((b) => b !== biome && b !== this.lastWarpedFromBiome);
        const destBiome = rng.pick(otherBiomes.length > 0 ? otherBiomes : ALL_BIOMES.filter((b) => b !== biome));
        const f2Portal = buildThresholdPortalDoor(this.mats, this.geo, destBiome, corrupted, isHouse);
        f2Portal.position.set(0, floor2Y, -3.65);
        f2Portal.rotation.y = 0;
        trackDisposable(f2Portal);
        group.add(f2Portal);
        addColliderLocal(0, -3.72, deckW, 0.32, floor2Y - 0.1, floor2Y + 2.4);

        const f2Pivot = f2Portal.userData.doorPivot as THREE.Group | undefined;
        addInteractableLocal(
          0,
          floor2Y + 1.35,
          -2.95,
          'portal',
          `[SPACE] Open Floor 2 Door → ${this.getBiomeShortName(destBiome)}`,
          `Stepped through the upstairs threshold door into ${this.getBiomeDisplayName(destBiome)}.`,
          destBiome,
          f2Pivot,
          new THREE.Vector3(wx, floor2Y + 1.4, wz - 3.65),
          `${key}:f2`,
        );
      }

      // Register walkable UpperFloorZone covering the entire Floor 2 gallery
      upperFloors.push({
        minX: wx - deckW * 0.5,
        maxX: wx + deckW * 0.5,
        minZ: wz - 3.65,
        maxZ: wz + 4.02,
        y: floor2Y,
      });

      // Floor 2 light anchor so the upper floor is crisply illuminated too!
      lights.push({
        position: new THREE.Vector3(wx, Math.min(height - 0.35, floor2Y + 2.65), wz),
        baseColor: new THREE.Color(isHouse ? 0xffbe74 : isPool ? 0xd4f4ee : 0xffe4a4),
        baseIntensity: 18,
        distance: 16,
        flickerSeed: rng.range(0, 100),
        flickerRate: 2.0,
        isBroken: false,
        biome,
      });
    }

    // =========================================================================
    // 5C. CAMPAIGN OBJECTIVE RELAYS & SURVIVAL SUPPLY PICKUPS (ORGANISED WING LANDMARKS!)
    // =========================================================================
    if (this.campaignMode) {
      const ch = this.getCurrentChapter();
      const relDx = cx - this.originCellX;
      const relDz = cz - this.originCellZ;

      const objSlot = ch.objectives.find((o) => o.dx === relDx && o.dz === relDz);
      if (objSlot) {
        const done = this.completedObjectives.has(objSlot.id);
        const presentation = CHAPTER_OBJECTIVE_PRESENTATION[objSlot.mechanic];
        const relay = buildObjectiveRelayProp(this.mats, this.geo, done, objSlot.mechanic);
        // Keep objective equipment against a side/rear wall, away from the room's
        // circulation spine. The three floor chevrons remain visible from the doorway.
        const rx = relDx < 0 ? -2.15 : relDx > 0 ? 2.15 : 0;
        const rz = -1.95;
        const objectiveFloorY = isPool && isPoolCathedral ? 0.24 : 0;
        relay.position.set(rx, objectiveFloorY, rz);
        relay.rotation.y = relDx < 0 ? Math.PI * 0.25 : relDx > 0 ? -Math.PI * 0.25 : 0;
        trackDisposable(relay);
        group.add(relay);

        // A bright floor ring marks the interaction footprint without filling the
        // approach lane or competing with the relay's unique silhouette.
        const locatorMaterial = relay.userData.ledMat as THREE.Material | undefined;
        if (locatorMaterial) {
          const objectiveRing = new THREE.Mesh(this.geo.torus, locatorMaterial);
          objectiveRing.rotation.x = Math.PI * 0.5;
          objectiveRing.scale.set(0.78, 0.78, 0.16);
          objectiveRing.position.set(rx, objectiveFloorY + 0.045, rz);
          objectiveRing.renderOrder = 2;
          group.add(objectiveRing);

          for (let i = 0; i < 3; i++) {
            const chevron = new THREE.Mesh(this.geo.cone, locatorMaterial);
            chevron.scale.set(0.11, 0.22, 0.08);
            chevron.rotation.x = -Math.PI * 0.5;
            chevron.position.set(rx, objectiveFloorY + 0.045, rz + 0.9 + i * 0.34);
            chevron.renderOrder = 2;
            group.add(chevron);
          }
        }
        this.objectiveMeshes.set(objSlot.id, relay);
        const objectiveWidth =
          objSlot.mechanic === 'mirror_alignment' ? 1.28 :
            objSlot.mechanic === 'water_purification' ? 1.08 : 0.85;
        const objectiveDepth =
          objSlot.mechanic === 'water_purification' ? 0.86 :
            objSlot.mechanic === 'mirror_alignment' ? 0.72 : 0.55;
        addColliderLocal(rx, rz, objectiveWidth, objectiveDepth, 0, 1.8);

        const objectiveInteractHeight =
          objSlot.mechanic === 'mirror_alignment' ? 0.92 :
            objSlot.mechanic === 'water_purification' ? 1.05 : 1.25;
        const objItem = addInteractableLocal(
          rx,
          objectiveInteractHeight,
          rz + 0.55,
          'objective_relay',
          `${CHAPTER_OBJECTIVE_STEPS[objSlot.mechanic][0].label} · ${objSlot.wingLabel}`,
          `${presentation.description} Located in ${objSlot.wingLabel}.`,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          objSlot.id,
        );
        objItem.triggered = done;

        // Warm amber / emerald beacon glow so the objective landmark stands out clearly in dark rooms
        lights.push({
          position: new THREE.Vector3(wx + rx, 2.05, wz + rz),
          baseColor: new THREE.Color(done ? 0x34d399 : 0xfbbf24),
          baseIntensity: 18,
          distance: 14,
          flickerSeed: 0,
          flickerRate: 0.6,
          isBroken: false,
          biome,
        });
      }

      const supSlot = ch.supplies.find((s) => s.dx === relDx && s.dz === relDz);
      if (supSlot) {
        const taken = this.collectedSupplies.has(supSlot.id);
        const supMesh = buildSupplyPickupProp(this.mats, this.geo, supSlot.kind);
        const sx = relDx < 0 ? -1.2 : 1.2;
        const sz = 1.45;
        supMesh.position.set(sx, isPool && isPoolCathedral ? 0.24 : 0, sz);
        if (taken) {
          const inner = supMesh.userData.pickupItem as THREE.Object3D | undefined;
          if (inner) inner.visible = false;
        }
        trackDisposable(supMesh);
        group.add(supMesh);
        this.supplyMeshes.set(supSlot.id, supMesh);
        addColliderLocal(sx, sz, 0.72, 0.6, 0, 1.0);

        const supItem = addInteractableLocal(
          sx,
          0.95,
          sz,
          supSlot.kind === 'battery' ? 'supply_battery' : 'supply_calm',
          supSlot.kind === 'battery'
            ? '[SPACE] Take Flashlight Battery (+45%)'
            : '[SPACE] Use Calming Kit (+35% Composure)',
          supSlot.kind === 'battery'
            ? 'Replaced camcorder battery pack.'
            : 'Steadied breathing. Composure restored.',
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          undefined,
          supSlot.id,
        );
        supItem.triggered = taken;
      }
    }

    // PHASE 1+ NON-EUCLIDEAN IMPOSSIBLE GEOMETRY ANOMALIES:
    // As the AI wakes up (Phase 1 -> 3), realistic impossible architectural elements appear cleanly
    // inside the labyrinth: stairs ascending dead into the solid ceiling, recursively shrinking
    // hallway portals, upside-down ceiling doorways, and gravity-warped leaning columns!
    if (
      this.aiPhase >= 1 &&
      !isTransitionTunnel &&
      !isOriginCell &&
      (isBackrooms || this.aiPhase >= 2) &&
      rng.chance(this.aiPhase === 1 ? 0.30 : 0.42)
    ) {
      const isNarrowCorridor = isNarrowBackroomsNS || isNarrowBackroomsEW;
      const variants: ImpossibleGeometryVariant[] = isNarrowCorridor
        ? ['inverted_doorway', 'nested_hallway']
        : ['ceiling_stairs', 'nested_hallway', 'inverted_doorway', 'skewed_pillars'];
      const variant = rng.pick(variants);

      if (variant === 'nested_hallway' && closedSides.length > 0) {
        const side = rng.pick(closedSides);
        const fOff =
          (isNarrowBackroomsNS && side.dx !== 0) || (isNarrowBackroomsEW && side.dz !== 0)
            ? backroomsFurringDepth
            : 0;
        const nx = side.isXSpan ? 0 : side.dx * (WALL_INNER_FACE - fOff);
        const nz = side.isXSpan ? side.dz * (WALL_INNER_FACE - fOff) : 0;
        const nested = buildImpossibleGeometrySetpiece(this.mats, this.geo, 'nested_hallway', height, rng);
        nested.position.set(nx, 0, nz);
        nested.rotation.y = side.rotY;
        group.add(nested);
      } else if (variant === 'inverted_doorway') {
        const inv = buildImpossibleGeometrySetpiece(this.mats, this.geo, 'inverted_doorway', height, rng);
        inv.rotation.y = rng.chance(0.5) ? 0 : Math.PI * 0.5;
        group.add(inv);
      } else if (variant === 'ceiling_stairs' && !isNarrowCorridor) {
        const stairs = buildImpossibleGeometrySetpiece(this.mats, this.geo, 'ceiling_stairs', height, rng);
        const sx = rng.chance(0.5) ? -1.45 : 1.45;
        stairs.position.set(sx, 0, -0.5);
        group.add(stairs);
        addColliderLocal(sx, -0.5, 1.65, 2.7);
      } else if (variant === 'skewed_pillars' && !isNarrowCorridor) {
        const pillars = buildImpossibleGeometrySetpiece(this.mats, this.geo, 'skewed_pillars', height, rng);
        group.add(pillars);
        addColliderLocal(-1.15, -0.45, 0.72, 0.72);
        addColliderLocal(1.15, 0.45, 0.72, 0.72);
      }
    }

    // PREDATOR TRAUMA BLEED (`enem_AI.md` Hard Rules #4 & #5):
    // As a comfort zone's sigmoid erosion climbs above 0.22, intrusive objects from the player's
    // avoided fear / trauma biome subtly appear in their comfort zone (e.g., an out-of-place dark
    // oak household dining chair & fallen family portrait right on the bright green Playrooms turf)!
    if (
      !isTransitionTunnel &&
      !isOriginCell &&
      erosion01 > 0.22 &&
      rng.chance(Math.min(0.62, erosion01 * 0.72))
    ) {
      const bleedSource: BiomeType =
        this.traumaBleedBiome ?? (isPlayrooms ? 'house' : isLibrary ? 'school' : 'house');
      if (bleedSource !== biome) {
        const intrusive = buildTraumaBleedProp(this.mats, this.geo, bleedSource, erosion01);
        const bx = rng.range(-2.2, 2.2);
        const bz = rng.range(-2.2, 2.2);
        intrusive.position.set(bx, isPool && isPoolCathedral ? 0.24 : 0, bz);
        intrusive.rotation.y = rng.range(0, Math.PI * 2);
        trackDisposable(intrusive);
        group.add(intrusive);
      }
    }

    // =========================================================================
    // 6. REFERENCE-ACCURATE LIGHTING FIXTURES PER LEVEL
    // =========================================================================
    if (isEmerald) {
      if (isGlassBlockCell) {
        // Warm-green-to-coral ambient glow emanating from the frosted rainbow glass-block wall!
        const gCol = tunnelMeta?.step === 0 ? 0x62e86a : tunnelMeta?.step === 1 ? 0xe0b44e : 0xe87a52;
        lights.push({
          position: new THREE.Vector3(wx, 1.5, wz - 2.2),
          baseColor: new THREE.Color(gCol),
          baseIntensity: 18,
          distance: 16,
          flickerSeed: rng.range(0, 100),
          flickerRate: 1.5,
          isBroken: false,
          biome,
        });
      } else {
        // Vivid emerald-green floor-level baseboard point lights (image_b1aa9216.png)
        lights.push({
          position: new THREE.Vector3(wx, 0.35, wz),
          baseColor: new THREE.Color(0x18ff6e),
          baseIntensity: 16,
          distance: 15,
          flickerSeed: rng.range(0, 100),
          flickerRate: 2.0,
          isBroken: false,
          biome,
        });
      }
    } else if (isSupermarket) {
      // Endless parallel rows of warm-yellow linear fluorescent tube strips across the ceiling!
      const bulbHex = 0xffe494;
      const diffMat = this.mats.createFluorescentMaterial(bulbHex, 2.1);
      disposableMaterials.push(diffMat);
      for (const lz of [-2.0, 2.0]) {
        const strip = new THREE.Mesh(this.geo.box, diffMat);
        strip.scale.set(CELL_SIZE - 0.6, 0.06, 0.14);
        strip.position.set(0, height - 0.05, lz);
        group.add(strip);
      }
      lights.push({
        position: new THREE.Vector3(wx, height - 0.45, wz),
        baseColor: new THREE.Color(bulbHex),
        baseIntensity: 24,
        distance: 22,
        flickerSeed: rng.range(0, 100),
        flickerRate: 2.2,
        isBroken: false,
        biome,
        emissiveMat: diffMat,
      });
    } else if (isHouse) {
      const bulbHex = 0xffba6a;
      const sconceMat = this.mats.createFluorescentMaterial(bulbHex, 1.45);
      disposableMaterials.push(sconceMat);
      if (closedSides.length > 0) {
        const wallDir = closedSides[0];
        const sx = wallDir.isXSpan ? 0 : wallDir.dx * WALL_INNER_FACE;
        const sz = wallDir.isXSpan ? wallDir.dz * WALL_INNER_FACE : 0;
        const sconce = buildHouseWallSconce(this.mats, this.geo, sconceMat);
        sconce.position.set(sx, 1.98, sz);
        sconce.rotation.y = wallDir.rotY;
        group.add(sconce);
      }
      lights.push({
        position: new THREE.Vector3(wx, Math.min(height - 0.45, 2.35), wz),
        baseColor: new THREE.Color(bulbHex),
        baseIntensity: 18,
        distance: 15,
        flickerSeed: rng.range(0, 100),
        flickerRate: 1.5,
        isBroken: false,
        biome,
        emissiveMat: sconceMat,
      });
    } else if (isNeural && nSpec && nMats) {
      // Surreal architectural light strips / accent slits driven directly by the Neural Blueprint!
      const bulbHex = nSpec.lightColorHex;
      const diffMat = this.mats.createFluorescentMaterial(bulbHex, 1.9);
      disposableMaterials.push(diffMat);

      const stripLen = nSpec.topology === 'mirror_corridor' ? CELL_SIZE - 0.8 : 2.6;
      const strip = new THREE.Mesh(this.geo.box, diffMat);
      strip.scale.set(0.18, 0.06, stripLen);
      strip.position.set(0, height - 0.05, 0);
      group.add(strip);

      // Subtle glowing neural floor-edge trim strip on closed walls
      if (closedSides.length > 0 && rng.chance(0.65)) {
        const wd = closedSides[0];
        const trim = new THREE.Mesh(this.geo.box, nMats.accent);
        if (wd.isXSpan) {
          trim.scale.set(CELL_SIZE - 0.8, 0.045, 0.045);
          trim.position.set(0, 0.06, wd.dz * (WALL_INNER_FACE - 0.02));
        } else {
          trim.scale.set(0.045, 0.045, CELL_SIZE - 0.8);
          trim.position.set(wd.dx * (WALL_INNER_FACE - 0.02), 0.06, 0);
        }
        group.add(trim);
      }

      lights.push({
        position: new THREE.Vector3(wx, Math.min(height - 0.45, 6.5), wz),
        baseColor: new THREE.Color(bulbHex),
        baseIntensity: 20 + (1 - nSpec.flickerChaos) * 8,
        distance: 22,
        flickerSeed: rng.range(0, 100),
        flickerRate: rng.chance(nSpec.flickerChaos * 0.55) ? 12 + nSpec.flickerChaos * 10 : 2.0,
        isBroken: !isOriginCell && rng.chance(nSpec.flickerChaos * 0.16),
        biome,
        emissiveMat: diffMat,
      });
    } else if (!hasSkylight) {
      const bulbHex = isPool
        ? 0xdaf2ea
        : isSchool
          ? 0xf4cfb6
          : isArcade
            ? isArcadeLobby
              ? 0xffcf96
              : 0xd8ffe0
            : isPlayrooms
              ? 0xf6fbff
              : isLibrary
                ? 0xfff0cc
                : isMall
                  ? 0xc4def8
                  : 0xffe49e;

      const isBroken = !isOriginCell && !isLibrary && !isPlayrooms && rng.chance(0.08);
      const diffMat = isBroken
        ? this.mats.fluorescentTubeOff
        : this.mats.createFluorescentMaterial(bulbHex, 1.7);
      if (!isBroken) disposableMaterials.push(diffMat);

      if (isArcade) {
        // Recessed warm ceiling spot canisters in checkered ceiling / dark star lobby
        for (const [sx, sz] of [[-1.8, -1.8], [1.8, 1.8]] as const) {
          const can = new THREE.Mesh(this.geo.cyl8, diffMat);
          can.scale.set(0.28, 0.04, 0.28);
          can.position.set(sx, height - 0.02, sz);
          group.add(can);
        }
      } else {
        const troffer = buildFluorescentTroffer(
          this.mats,
          this.geo,
          diffMat,
          isLibrary || isPlayrooms ? 1.1 : 0.72,
          isSchool ? 2.6 : 1.7,
        );
        troffer.position.set(0, height - 0.02, 0);
        group.add(troffer);
      }

      lights.push({
        position: new THREE.Vector3(wx, height - 0.4, wz),
        baseColor: new THREE.Color(bulbHex),
        baseIntensity: isLibrary || isPlayrooms ? 28 : isArcade ? 14 : 19,
        distance: isLibrary || isPlayrooms ? 24 : 18,
        flickerSeed: rng.range(0, 100),
        flickerRate: rng.chance(0.14) ? 14.5 : 2.1,
        isBroken,
        biome,
        emissiveMat: isBroken ? undefined : diffMat,
      });
    } else {
      // Bright icy daylight skylight in Mall / soaring cathedral skylight in Poolrooms
      const skyColor = isMall ? 0xc2e2ff : 0x86e0ec;
      lights.push({
        position: new THREE.Vector3(wx, height - 1.2, wz),
        baseColor: new THREE.Color(skyColor),
        baseIntensity: isMall ? 34 : 26,
        distance: 28,
        flickerSeed: rng.range(0, 100),
        flickerRate: 0.9,
        isBroken: false,
        biome,
      });
    }

    if (this.activeBlueprint && !isTransitionTunnel) {
      const openN = this.isEdgeOpen(cx, cz, cx, cz - 1);
      const openS = this.isEdgeOpen(cx, cz, cx, cz + 1);
      const openE = this.isEdgeOpen(cx, cz, cx + 1, cz);
      const openW = this.isEdgeOpen(cx, cz, cx - 1, cz);
      this.attachBlueprintCellFeatures(
        cx,
        cz,
        wx,
        wz,
        height,
        openN,
        openS,
        openE,
        openW,
        rng,
        group,
        colliders,
        interactables,
        lights,
        ramps,
        upperFloors,
        disposableMaterials,
      );
    }

    if (!isTransitionTunnel) {
      attachAmbientSetDressing(group, this.geo, rng, height, disposableMaterials, corrupted);
    }

    // GPU-instanced carpet grit: small, non-colliding fibers and debris flecks
    // add per-room surface breakup without creating dozens of individual draw calls.
    if (isBackrooms && !isTransitionTunnel) {
      const gritMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 1,
        metalness: 0,
        vertexColors: true,
      });
      disposableMaterials.push(gritMaterial);
      const gritCount = 84;
      const grit = new THREE.InstancedMesh(this.geo.box, gritMaterial, gritCount);
      const transform = new THREE.Object3D();
      const tint = new THREE.Color();
      for (let i = 0; i < gritCount; i++) {
        transform.position.set(
          rng.range(-CELL_SIZE * 0.47, CELL_SIZE * 0.47),
          0.014 + rng.range(0, 0.004),
          rng.range(-CELL_SIZE * 0.47, CELL_SIZE * 0.47),
        );
        transform.rotation.set(0, rng.range(0, Math.PI), 0);
        transform.scale.set(
          rng.range(0.018, 0.062),
          0.003,
          rng.range(0.012, 0.042),
        );
        transform.updateMatrix();
        grit.setMatrixAt(i, transform.matrix);
        tint.setRGB(
          rng.range(0.34, 0.62),
          rng.range(0.29, 0.52),
          rng.range(0.20, 0.38),
        );
        grit.setColorAt(i, tint);
      }
      grit.instanceMatrix.needsUpdate = true;
      if (grit.instanceColor) grit.instanceColor.needsUpdate = true;
      grit.computeBoundingSphere();
      grit.frustumCulled = true;
      group.add(grit);
    }

    return {
      key,
      cx,
      cz,
      biome,
      isTransitionTunnel,
      tunnelStyle: tunnelMeta?.style,
      tunnelTargetBiome: tunnelMeta?.targetBiome,
      height,
      roomSerial,
      epoch,
      corrupted,
      group,
      colliders,
      lights,
      interactables,
      ramps,
      upperFloors,
      mannequins,
      disposableMaterials,
      shiftAnimProgress: animateRise ? 0 : 1,
    };
  }

  /**
   * Populates Procedural Mission stations, stealth hiding lockers, searchable supply cabinets,
   * doorway barricades, dynamic flood water planes, multi-floor access, and architectural style details
   * inside every room of an active Part 1 SectorBlueprint.
   */
  private attachBlueprintCellFeatures(
    cx: number,
    cz: number,
    wx: number,
    wz: number,
    height: number,
    openN: boolean,
    openS: boolean,
    openE: boolean,
    openW: boolean,
    rng: SeededRandom,
    group: THREE.Group,
    colliders: WallCollider[],
    interactables: InteractableItem[],
    lights: LightAnchor[],
    ramps: RampZone[],
    upperFloors: UpperFloorZone[],
    disposableMaterials: THREE.Material[],
  ): void {
    if (!this.activeBlueprint) return;
    const dx = cx - this.originCellX;
    const dz = cz - this.originCellZ;
    const room = this.activeBlueprint.rooms.get(`${dx},${dz}`);
    if (!room) return;
    const cKey = this.cellKey(cx, cz);

    // 1. Dynamic Flood Water Plane (drains physically when Water Pumps are activated!)
    if (room.isFlooded) {
      const waterMat = new THREE.MeshStandardMaterial({
        color: this.activeBlueprint.style === 'subterranean' ? 0x16383a : 0x1f4954,
        roughness: 0.14,
        metalness: 0.25,
        transparent: true,
        opacity: 0.72,
      });
      disposableMaterials.push(waterMat);
      const waterPlane = new THREE.Mesh(this.geo.box, waterMat);
      waterPlane.scale.set(CELL_SIZE - 0.3, 0.04, CELL_SIZE - 0.3);
      waterPlane.position.set(0, Math.max(0.02, this.currentWaterLevelM), 0);
      waterPlane.visible = this.currentWaterLevelM > 0.03;
      group.add(waterPlane);
      this.dynamicFloodPlanes.push({
        mesh: waterPlane,
        cellKey: cKey,
        minX: wx - CELL_SIZE * 0.45,
        maxX: wx + CELL_SIZE * 0.45,
        minZ: wz - CELL_SIZE * 0.45,
        maxZ: wz + CELL_SIZE * 0.45,
      });
    }

    // 2. Mission Objective Nodes inside this room
    if (this.activeMission) {
      const nodesHere = this.activeMission.nodes.filter((n) => n.dx === dx && n.dz === dz);
      nodesHere.forEach((node, idx) => {
        const offsetX = nodesHere.length > 1 ? (idx === 0 ? -1.45 : 1.45) : 0;
        const offsetZ = room.role === 'extraction_hall' ? -2.35 : -1.55;
        const propGroup = this.buildMissionNodeProp(node, disposableMaterials);
        propGroup.position.set(offsetX, 0, offsetZ);
        group.add(propGroup);
        this.missionNodeMeshes.set(node.id, propGroup);

        colliders.push({
          minX: wx + offsetX - 0.58,
          maxX: wx + offsetX + 0.58,
          minZ: wz + offsetZ - 0.48,
          maxZ: wz + offsetZ + 0.48,
        });

        const statusSuffix = node.completed
          ? ' (COMPLETE)'
          : !node.active
            ? ' (LOCKED — CHECK OBJECTIVES)'
            : '';
        interactables.push({
          id: `${cKey}:mission:${node.id}`,
          position: new THREE.Vector3(wx + offsetX, 1.35, wz + offsetZ + 0.65),
          kind: 'mission_node',
          prompt: `[E / SPACE] ${node.title}${statusSuffix}`,
          inspectText: node.description,
          missionNodeId: node.id,
          triggered: node.completed,
          mesh: propGroup,
        });

        const beaconColor = node.completed
          ? 0x10b981
          : node.interactionKind === 'extraction_gate'
            ? 0x38bdf8
            : node.interactionKind === 'moral_decision'
              ? 0xc084fc
              : node.optional
                ? 0x67e8f9
                : 0xf59e0b;
        lights.push({
          position: new THREE.Vector3(wx + offsetX, 2.05, wz + offsetZ + 0.4),
          baseColor: new THREE.Color(beaconColor),
          baseIntensity: node.completed ? 9 : 14,
          distance: 10,
          flickerSeed: rng.range(0, 100),
          flickerRate: node.interactionKind === 'survival_holdout' ? 12 : 2.2,
          isBroken: false,
          biome: this.activeLevelBiome,
        });
      });
    }

    // 3. Stealth Hiding Locker (mounted cleanly against a solid wall)
    const solidWalls: Array<'N' | 'S' | 'E' | 'W'> = [];
    if (!openN) solidWalls.push('N');
    if (!openS) solidWalls.push('S');
    if (!openE) solidWalls.push('E');
    if (!openW) solidWalls.push('W');

    if (room.hasHideSpot && solidWalls.length > 0) {
      const wall = solidWalls[0];
      const locker = new THREE.Group();
      const bodyMat = new THREE.MeshStandardMaterial({
        color: 0x374151,
        roughness: 0.58,
        metalness: 0.55,
      });
      const slatMat = new THREE.MeshStandardMaterial({
        color: 0x111827,
        roughness: 0.7,
        metalness: 0.3,
      });
      const handleMat = new THREE.MeshStandardMaterial({
        color: 0xd4d4d8,
        roughness: 0.28,
        metalness: 0.85,
      });
      disposableMaterials.push(bodyMat, slatMat, handleMat);

      const shell = new THREE.Mesh(this.geo.box, bodyMat);
      shell.scale.set(0.92, 2.08, 0.72);
      shell.position.set(0, 1.04, 0);
      locker.add(shell);

      for (let s = 0; s < 3; s++) {
        const louver = new THREE.Mesh(this.geo.box, slatMat);
        louver.scale.set(0.68, 0.06, 0.04);
        louver.position.set(0, 1.56 + s * 0.14, 0.37);
        locker.add(louver);
      }

      const handle = new THREE.Mesh(this.geo.box, handleMat);
      handle.scale.set(0.05, 0.22, 0.06);
      handle.position.set(0.32, 1.05, 0.38);
      locker.add(handle);

      const dist = CELL_SIZE * 0.5 - 0.58;
      let lx = 0;
      let lz = 0;
      let ix = 0;
      let iz = 0;
      if (wall === 'N') {
        lx = 1.9;
        lz = -dist;
        locker.rotation.y = 0;
        ix = lx;
        iz = lz + 0.65;
      } else if (wall === 'S') {
        lx = -1.9;
        lz = dist;
        locker.rotation.y = Math.PI;
        ix = lx;
        iz = lz - 0.65;
      } else if (wall === 'E') {
        lx = dist;
        lz = 1.8;
        locker.rotation.y = -Math.PI * 0.5;
        ix = lx - 0.65;
        iz = lz;
      } else {
        lx = -dist;
        lz = -1.8;
        locker.rotation.y = Math.PI * 0.5;
        ix = lx + 0.65;
        iz = lz;
      }
      locker.position.set(lx, 0, lz);
      group.add(locker);

      colliders.push({
        minX: wx + lx - 0.45,
        maxX: wx + lx + 0.45,
        minZ: wz + lz - 0.45,
        maxZ: wz + lz + 0.45,
      });

      interactables.push({
        id: `${cKey}:hide_locker`,
        position: new THREE.Vector3(wx + ix, 1.25, wz + iz),
        kind: 'hide_cabinet',
        prompt: '[E / SPACE] Hide Inside Utility Locker',
        inspectText: 'Stepped inside the utility locker. Hold still while the Predator passes.',
        mesh: locker,
      });
    }

    // 4. Searchable Tactical Supply Cabinet (Flares, Noise Decoys, Med/Oxygen Kits)
    if (room.hasSearchableCabinet && solidWalls.length > 0) {
      const wall = solidWalls[solidWalls.length - 1];
      const cab = new THREE.Group();
      const cabMat = new THREE.MeshStandardMaterial({
        color: 0x4b5563,
        roughness: 0.62,
        metalness: 0.4,
      });
      const drawerMat = new THREE.MeshStandardMaterial({
        color: 0xd97706,
        emissive: 0x92400e,
        emissiveIntensity: 0.35,
        roughness: 0.45,
      });
      disposableMaterials.push(cabMat, drawerMat);

      const base = new THREE.Mesh(this.geo.box, cabMat);
      base.scale.set(0.86, 1.18, 0.58);
      base.position.set(0, 0.59, 0);
      cab.add(base);

      const stripe = new THREE.Mesh(this.geo.box, drawerMat);
      stripe.scale.set(0.76, 0.14, 0.6);
      stripe.position.set(0, 1.02, 0);
      cab.add(stripe);

      const dist = CELL_SIZE * 0.5 - 0.56;
      let cxOff = 0;
      let czOff = 0;
      if (wall === 'N') {
        cxOff = -2.1;
        czOff = -dist;
      } else if (wall === 'S') {
        cxOff = 2.1;
        czOff = dist;
        cab.rotation.y = Math.PI;
      } else if (wall === 'E') {
        cxOff = dist;
        czOff = -2.1;
        cab.rotation.y = -Math.PI * 0.5;
      } else {
        cxOff = -dist;
        czOff = 2.1;
        cab.rotation.y = Math.PI * 0.5;
      }
      cab.position.set(cxOff, 0, czOff);
      group.add(cab);

      const lootPool: Array<'chem_flare' | 'noise_decoy' | 'med_oxygen_kit'> = [
        'chem_flare',
        'noise_decoy',
        'med_oxygen_kit',
      ];
      const loot = lootPool[Math.abs(dx * 7 + dz * 13 + this.sessionSalt) % lootPool.length];
      interactables.push({
        id: `${cKey}:search_cab`,
        position: new THREE.Vector3(wx + cxOff, 1.05, wz + czOff),
        kind: 'search_cabinet',
        prompt: '[E / SPACE] Search Emergency Supply Cabinet',
        inspectText: 'Searched the emergency supply locker for tactical equipment.',
        lootItem: loot,
        mesh: cab,
      });
    }

    // 5. Barricade Brace on corridor chokepoints (lets player slow the Predator!)
    if (
      (room.role === 'security_room' || room.role === 'power_station' || room.role === 'observation_lab') &&
      solidWalls.length > 0
    ) {
      const brace = new THREE.Group();
      const steelMat = new THREE.MeshStandardMaterial({
        color: 0x78350f,
        roughness: 0.72,
        metalness: 0.35,
      });
      disposableMaterials.push(steelMat);
      const beam = new THREE.Mesh(this.geo.box, steelMat);
      beam.scale.set(1.1, 0.16, 0.18);
      beam.position.set(0, 0.95, 0);
      brace.add(beam);
      brace.position.set(2.35, 0, 2.35);
      group.add(brace);

      interactables.push({
        id: `${cKey}:barricade`,
        position: new THREE.Vector3(wx + 2.35, 1.05, wz + 2.35),
        kind: 'barricade_door',
        prompt: '[E / SPACE] Deploy Security Barricade Brace',
        inspectText: 'Braced the access frame — delays Predator entry through this wing.',
        mesh: brace,
      });
    }

    // 6. Architectural Environmental Storytelling Detail (Fire Extinguisher)
    if (solidWalls.length > 0 && rng.chance(0.55)) {
      const extMat = new THREE.MeshStandardMaterial({
        color: 0xb91c1c,
        roughness: 0.35,
        metalness: 0.45,
      });
      disposableMaterials.push(extMat);
      const ext = new THREE.Mesh(this.geo.cyl8, extMat);
      ext.scale.set(0.11, 0.56, 0.11);
      ext.position.set(-2.95, 0.58, -2.95);
      group.add(ext);
    }

    // 7. Guaranteed Multi-Floor Stairwell Ramp when room.role === 'stairwell' and no ramp exists yet
    if (room.role === 'stairwell' && ramps.length === 0 && height >= 4.2) {
      const upperY = Math.min(3.0, height * 0.48);
      const stairMat = new THREE.MeshStandardMaterial({
        color: 0x52525b,
        roughness: 0.78,
        metalness: 0.25,
      });
      disposableMaterials.push(stairMat);
      const steps = 10;
      for (let i = 0; i < steps; i++) {
        const t = (i + 0.5) / steps;
        const step = new THREE.Mesh(this.geo.box, stairMat);
        step.scale.set(1.85, upperY / steps, 4.4 / steps);
        step.position.set(2.25, t * upperY, 2.2 - t * 4.4);
        group.add(step);
      }
      const landing = new THREE.Mesh(this.geo.box, stairMat);
      landing.scale.set(2.4, 0.18, 2.1);
      landing.position.set(2.1, upperY - 0.09, -2.75);
      group.add(landing);

      ramps.push({
        minX: wx + 1.25,
        maxX: wx + 3.25,
        minZ: wz - 2.2,
        maxZ: wz + 2.2,
        ascendAxis: '-z',
        topY: upperY,
      });
      upperFloors.push({
        minX: wx + 0.9,
        maxX: wx + 3.3,
        minZ: wz - 3.8,
        maxZ: wz - 1.7,
        y: upperY,
      });
    }
  }

  /**
   * Builds a composite 3D interactive mission prop visually tailored to each MissionNode type
   * (Power Generator, Water Pump, Security Terminal, Ventilation Damper, Extraction Bulkhead, etc.).
   */
  private buildMissionNodeProp(
    node: MissionNode,
    disposableMaterials: THREE.Material[],
  ): THREE.Group {
    const g = new THREE.Group();
    const isComplete = node.completed;

    const chassisHex =
      node.interactionKind === 'power_generator'
        ? 0x713f12
        : node.interactionKind === 'water_pump'
          ? 0x164e63
          : node.interactionKind === 'ventilation_control'
            ? 0x14532d
            : node.interactionKind === 'extraction_gate'
              ? 0x1e293b
              : node.interactionKind === 'moral_decision'
                ? 0x3b0764
                : 0x334155;

    const beaconHex = isComplete
      ? 0x10b981
      : node.interactionKind === 'extraction_gate'
        ? 0x38bdf8
        : node.interactionKind === 'moral_decision'
          ? 0xc084fc
          : node.optional
            ? 0x22d3ee
            : 0xf59e0b;

    const chassisMat = new THREE.MeshStandardMaterial({
      color: chassisHex,
      roughness: 0.56,
      metalness: 0.52,
    });
    const beaconMat = new THREE.MeshStandardMaterial({
      color: beaconHex,
      emissive: beaconHex,
      emissiveIntensity: isComplete ? 3.8 : 2.9,
      roughness: 0.25,
    });
    const leverArmMat = new THREE.MeshStandardMaterial({
      color: 0xd4d4d8,
      roughness: 0.3,
      metalness: 0.8,
    });
    disposableMaterials.push(chassisMat, beaconMat, leverArmMat);

    // Pedestal / Machine Body
    const body = new THREE.Mesh(this.geo.box, chassisMat);
    if (node.interactionKind === 'extraction_gate') {
      body.scale.set(2.1, 2.55, 0.45);
      body.position.set(0, 1.28, 0);
    } else if (node.interactionKind === 'power_generator' || node.interactionKind === 'water_pump') {
      body.scale.set(1.22, 1.38, 0.78);
      body.position.set(0, 0.69, 0);
    } else {
      body.scale.set(0.92, 1.48, 0.56);
      body.position.set(0, 0.74, 0);
    }
    g.add(body);

    // Status Beacon Bar / Terminal Screen
    const screen = new THREE.Mesh(this.geo.box, beaconMat);
    if (node.interactionKind === 'extraction_gate') {
      screen.scale.set(1.75, 0.24, 0.5);
      screen.position.set(0, 2.38, 0.04);
    } else {
      screen.scale.set(0.68, 0.34, 0.08);
      screen.position.set(0, 1.18, 0.32);
    }
    g.add(screen);

    // Mechanical Switch Lever Pivot (flips smoothly on activation!)
    const leverPivot = new THREE.Group();
    leverPivot.position.set(0.38, 0.96, 0.32);
    leverPivot.rotation.x = isComplete ? -0.58 : 0.45;
    const arm = new THREE.Mesh(this.geo.box, leverArmMat);
    arm.scale.set(0.06, 0.38, 0.06);
    arm.position.set(0, 0.18, 0.08);
    leverPivot.add(arm);
    const knob = new THREE.Mesh(this.geo.box, beaconMat);
    knob.scale.set(0.14, 0.09, 0.12);
    knob.position.set(0, 0.37, 0.08);
    leverPivot.add(knob);
    g.add(leverPivot);

    g.userData.beaconMat = beaconMat;
    g.userData.leverPivot = leverPivot;
    return g;
  }

  private disposeCell(cell: CellRecord): void {
    this.root.remove(cell.group);
    cell.disposableMaterials.forEach((m) => m.dispose());
    this.envAnimator.removeForCell(cell.key);
    for (let i = this.dynamicFloodPlanes.length - 1; i >= 0; i--) {
      if (this.dynamicFloodPlanes[i].cellKey === cell.key) {
        this.dynamicFloodPlanes.splice(i, 1);
      }
    }
    // Dispose cell-owned carts that are NOT actively being pushed by the player
    for (const [cartId, ownerKey] of this.cartCellOwner.entries()) {
      if (ownerKey === cell.key) {
        const cart = this.carts.get(cartId);
        if (cart && !cart.playerAttached) {
          this.cartRoot.remove(cart.rig.root);
          cart.rig.dispose();
          this.physics.removeBody(cart.body.id);
          this.carts.delete(cartId);
          this.cartCellOwner.delete(cartId);
        }
      }
    }
    // Dispose cell-owned dynamic props that are NOT held by player or loaded in a cart
    for (const [propId, ownerKey] of this.dynamicPropCellOwner.entries()) {
      if (ownerKey === cell.key) {
        const body = this.physics.bodies.get(propId);
        if (body && !body.heldByPlayer && !body.carriedInCartId) {
          const item = this.dynamicPropInteractables.get(propId);
          if (item?.mesh) this.dynamicPropsRoot.remove(item.mesh);
          this.dynamicPropInteractables.delete(propId);
          this.physics.removeBody(propId);
          this.dynamicPropCellOwner.delete(propId);
        }
      }
    }
  }

  public dispose(): void {
    this.clearAllDynamicPhysics();
    for (const cell of this.cells.values()) this.disposeCell(cell);
    this.cells.clear();
    this.staticWorldCachesDirty = true;
    this.neuralMats?.dispose();
    this.neuralMats = null;
    if (this.poolReflector) {
      this.root.remove(this.poolReflector);
      this.poolReflector.geometry.dispose();
      this.poolReflector.dispose();
    }
    this.mallShaftGeo.dispose();
    this.mallShaftMat.dispose();
    this.poolShaftGeo.dispose();
    this.poolShaftMat.dispose();
    this.archMats.dispose();
    this.geo.dispose();
  }
}
