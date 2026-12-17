import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import {
  AiEvolutionPhase,
  BiomePreference,
  BiomeType,
  InteractableItem,
  LightAnchor,
  RampZone,
  SynthesizedLevelBlueprint,
  UpperFloorZone,
  VisualizerCellSnapshot,
  WallCollider,
} from './types';
import { createSessionEntropy, hashCellUnique, SeededRandom } from './prng';
import { MaterialLibrary, SynthesizedMaterialPack } from './textures';
import {
  buildArcadeStarAlcove,
  buildArchitecturalArchwayWall,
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
  buildHouseFramedPainting,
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
  buildNeuralSurrealProp,
  buildPlayroomPlushBunny,
  buildPlayroomSetpiece,
  buildPoolCathedralArch,
  buildPoolLadder,
  buildReferenceClassroomSet,
  buildRetroSchoolOrangeLockers,
  buildSchoolWallFixtures,
  buildShutteredStorefront,
  buildSnowyMallDrift,
  buildSupermarketProps,
  buildSupermarketShelvingAisle,
  buildThresholdPortalDoor,
  buildTraumaBleedProp,
  buildVendingMachine,
  buildWalkableEscalator,
  buildWalkthroughDoorwayWall,
  createPropGeometryCache,
  DoorwayStyle,
  ImpossibleGeometryVariant,
  PropGeometryCache,
} from './props';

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
];

type HouseRoomType = 'hallway' | 'bedroom' | 'kitchen' | 'dining' | 'living' | 'stairs';
type SchoolRoomType = 'corridor' | 'classroom';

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
  private readonly sessionSalt: number;
  private readonly mats: MaterialLibrary;
  private readonly geo: PropGeometryCache;
  private readonly isSoftwareGl: boolean;

  private readonly mallShaftMat: THREE.ShaderMaterial;
  private readonly mallShaftGeo: THREE.CylinderGeometry;
  private readonly poolShaftMat: THREE.ShaderMaterial;
  private readonly poolShaftGeo: THREE.CylinderGeometry;

  private readonly poolReflector: Reflector | null;

  private readonly cells = new Map<string, CellRecord>();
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

  private lastCenterX = Number.NaN;
  private lastCenterZ = Number.NaN;
  private lastVisitedKey = '';
  private worldClockSec = 0;
  public readonly recentCellMutations = new Map<string, { timeSec: number; reason: string }>();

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

  public getBiomeDisplayName(biome: BiomeType): string {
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
   * Places a dedicated 3-cell-long (24m) enclosed Dark Transition Corridor branching off the active region!
   * Walking through its entire 24m length (Emerald Emergency Hall or Rainbow Glass-Block Tunnel)
   * naturally transitions the player into a brand-new level with ZERO jarring seams!
   */
  private setupTransitionTunnelForRegion(originX: number, originZ: number, curBiome: BiomeType): void {
    this.transitionTunnelCells.clear();
    this.activeTunnelTrigger = null;
    if (this.biomePreference !== 'seamless' || this.aiPhase < 2) return;

    const candidates = ALL_BIOMES.filter((b) => b !== curBiome && b !== this.lastWarpedFromBiome);
    const nextBiome =
      this.preferNeuralTransitions && curBiome !== 'neural' && (this.portalJumpSerial % 2 === 0)
        ? 'neural'
        : candidates[(this.portalJumpSerial + Math.abs(originX + originZ)) % candidates.length] ?? 'poolrooms';
    const style: 'emerald' | 'glassblock' =
      (this.portalJumpSerial + originX) % 2 === 0 ? 'glassblock' : 'emerald';

    // Branch a straight 3-cell-long dark tunnel eastward starting at (originX + 2, originZ - 1)
    const startX = originX + 2;
    const tz = originZ - 1;

    // Guarantee open connection from origin spine into tunnel entrance
    this.edgeOpen.set(this.southEdgeKey(originX, originZ - 1), true);
    this.edgeOpen.set(this.eastEdgeKey(originX, tz), true);
    this.edgeOpen.set(this.eastEdgeKey(originX + 1, tz), true);

    for (let step = 0; step < 3; step++) {
      const tx = startX + step;
      this.transitionTunnelCells.set(this.cellKey(tx, tz), {
        step,
        style,
        targetBiome: nextBiome,
      });
      // Enclose north & south walls of the 24m dark transition corridor so it feels genuinely claustrophobic & sealed!
      this.edgeOpen.set(this.southEdgeKey(tx, tz - 1), false);
      this.edgeOpen.set(this.southEdgeKey(tx, tz), false);
      // Open along the tunnel axis
      if (step < 2) {
        this.edgeOpen.set(this.eastEdgeKey(tx, tz), true);
      } else {
        // Close far end with glowing destination door / threshold trigger!
        this.edgeOpen.set(this.eastEdgeKey(tx, tz), false);
      }
    }

    const endWorldX = (startX + 2) * CELL_SIZE;
    const endWorldZ = tz * CELL_SIZE;
    this.activeTunnelTrigger = {
      triggerMinX: endWorldX - 1.5,
      triggerMaxX: endWorldX + 3.6,
      triggerMinZ: endWorldZ - 3.6,
      triggerMaxZ: endWorldZ + 3.6,
      targetBiome: nextBiome,
      style,
    };
  }

  /**
   * Checks if the player has walked all the way to the far end of a 24m Dark Transition Corridor.
   * If so, seamlessly steps them into the destination level!
   */
  public checkTransitionTunnelArrival(
    playerPos: THREE.Vector3,
  ): { dest: THREE.Vector3; actualBiome: BiomeType } | null {
    const tr = this.activeTunnelTrigger;
    if (!tr || this.biomePreference !== 'seamless') return null;

    if (
      playerPos.x >= tr.triggerMinX &&
      playerPos.x <= tr.triggerMaxX &&
      playerPos.z >= tr.triggerMinZ &&
      playerPos.z <= tr.triggerMaxZ
    ) {
      return this.warpThroughPortal(tr.targetBiome, playerPos, `tunnel:${this.portalJumpSerial}`);
    }
    return null;
  }

  private getHouseRoomType(cx: number, cz: number): HouseRoomType {
    const h = hashCellUnique(this.sessionSalt + 419, cx, cz, 7);
    const mod = Math.abs(h) % 10;
    if (mod <= 2) return 'hallway';
    if (mod <= 4) return 'bedroom';
    if (mod === 5) return 'kitchen';
    if (mod === 6) return 'dining';
    if (mod <= 8) return 'living';
    return 'stairs';
  }

  private getSchoolRoomType(cx: number, cz: number): SchoolRoomType {
    if (Math.abs(cx - this.originCellX) % 2 === 0) return 'corridor';
    const h = hashCellUnique(this.sessionSalt + 823, cx, cz, 3);
    return Math.abs(h) % 5 === 0 ? 'corridor' : 'classroom';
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
    if (this.transitionTunnelCells.has(this.cellKey(cx, cz))) {
      return EMERALD_HEIGHT;
    }
    const biome = biomeOverride ?? this.getBiomeAt(cx, cz);
    switch (biome) {
      case 'house':
        return this.getHouseRoomType(cx, cz) === 'stairs' ? HOUSE_STAIR_HEIGHT : HOUSE_HEIGHT;
      case 'emerald':
        return EMERALD_HEIGHT;
      case 'backrooms': {
        if (this.aiPhase >= 1 && (cx !== this.originCellX || cz !== this.originCellZ)) {
          const h = Math.abs(hashCellUnique(this.sessionSalt + 313, cx, cz, 5)) % 10;
          if (h < 2) return 2.65; // Oppressive low-ceiling claustrophobic narrow hall
          if (h === 9) return 4.15; // Uncannily tall impossible commercial shaft
        }
        return BACKROOMS_HEIGHT;
      }
      case 'arcade':
        return this.isArcadeLobbyCell(cx, cz) ? 4.4 : ARCADE_HEIGHT;
      case 'school':
        return SCHOOL_HEIGHT;
      case 'playrooms':
        return PLAYROOMS_HEIGHT;
      case 'library':
        return LIBRARY_HEIGHT;
      case 'supermarket':
        return SUPERMARKET_HEIGHT;
      case 'mall':
        return MALL_HEIGHT;
      case 'poolrooms':
        return this.isPoolCathedralCell(cx, cz) ? POOL_HEIGHT : POOL_CORRIDOR_HEIGHT;
      case 'neural':
        return this.activeNeuralSpec?.ceilingHeight ?? 4.2;
    }
  }

  public getBiomeAt(cx: number, cz: number): BiomeType {
    if (this.transitionTunnelCells.has(this.cellKey(cx, cz))) {
      return 'emerald';
    }
    if (this.biomePreference !== 'seamless') {
      return this.biomePreference;
    }
    // Phases 0 & 1: Pure coherent Level 0 Backrooms (or current region) before cross-world fusion begins!
    if (this.aiPhase < 2) {
      return this.activeLevelBiome;
    }

    // Phases 2 & 3: AI organically fuses neighboring 3x3 macro-sectors (24m x 24m wings)
    // with other liminal worlds connected directly via seamless architectural doorways!
    const sx = Math.floor((cx - this.originCellX + 1) / 3);
    const sz = Math.floor((cz - this.originCellZ + 1) / 3);
    if (sx === 0 && sz === 0) {
      return this.activeLevelBiome;
    }

    const sectorHash = Math.abs(hashCellUnique(this.sessionSalt + 617, sx, sz, this.portalJumpSerial + 1));
    const fuseChance = this.aiPhase >= 3 ? 86 : 58;
    if (sectorHash % 100 >= fuseChance) {
      return this.activeLevelBiome;
    }

    const integratedPool: BiomeType[] = [
      'poolrooms',
      'school',
      'house',
      'arcade',
      'library',
      'mall',
      'emerald',
      'playrooms',
      'supermarket',
    ];
    if (this.aiPhase >= 3 && this.activeNeuralSpec) {
      integratedPool.push('neural');
    }
    const candidates = integratedPool.filter((b) => b !== this.activeLevelBiome);
    return candidates[sectorHash % candidates.length] ?? 'poolrooms';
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

    // 3. School: long straight locker/stripe corridors (N-S spines) flanked by enclosed classrooms!
    if (biome === 'school') {
      const r1 = this.getSchoolRoomType(cx1, cz1);
      const r2 = this.getSchoolRoomType(cx2, cz2);
      if (r1 === 'corridor' && r2 === 'corridor' && !isHorizontal) {
        this.edgeOpen.set(key, true);
        return true;
      }
      if ((r1 === 'corridor' && r2 === 'classroom') || (r1 === 'classroom' && r2 === 'corridor')) {
        const openDoor = rng.chance(0.74);
        this.edgeOpen.set(key, openDoor);
        return openDoor;
      }
      const openJoin = rng.chance(0.22);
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

    // 7. Backrooms & House: authentic narrow winding maze corridors & cozy domestic rooms
    const onBackbone = isHorizontal ? cz1 % 2 === 0 : cx1 % 2 === 0;
    const openProb =
      biome === 'house'
        ? onBackbone
          ? 0.78
          : 0.44
        : onBackbone
          ? 0.72
          : 0.38;
    const open = rng.chance(openProb);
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

  public updateAround(playerPos: THREE.Vector3, forceRebuild = false): void {
    const centerX = Math.round(playerPos.x / CELL_SIZE);
    const centerZ = Math.round(playerPos.z / CELL_SIZE);

    if (!forceRebuild && centerX === this.lastCenterX && centerZ === this.lastCenterZ) {
      return;
    }

    this.lastCenterX = centerX;
    this.lastCenterZ = centerZ;

    const needed = new Set<string>();
    let changed = false;
    for (let dx = -ACTIVE_RADIUS; dx <= ACTIVE_RADIUS; dx++) {
      for (let dz = -ACTIVE_RADIUS; dz <= ACTIVE_RADIUS; dz++) {
        const cx = centerX + dx;
        const cz = centerZ + dz;
        const key = this.cellKey(cx, cz);
        needed.add(key);
        if (!this.cells.has(key)) {
          const visits = this.visitCounts.get(key) ?? 0;
          const cell = this.buildCell(cx, cz, false, visits >= 2);
          this.cells.set(key, cell);
          this.root.add(cell.group);
          changed = true;
        }
      }
    }

    for (const [key, cell] of this.cells.entries()) {
      if (!needed.has(key)) {
        this.disposeCell(cell);
        this.cells.delete(key);
        changed = true;
      }
    }

    if (changed || forceRebuild) {
      this.rebuildPoolReflectorGeometry();
    }
  }

  public animateWorld(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
  ): void {
    this.worldClockSec = elapsed;
    const toMannequin = new THREE.Vector3();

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
          headPivot.rotation.y = THREE.MathUtils.damp(headPivot.rotation.y, localYaw, 4.5, dt);
        }
      }
    }
  }

  public setBiomePreference(pref: BiomePreference, playerPos: THREE.Vector3): void {
    if (this.biomePreference === pref && pref !== 'neural') return;
    this.biomePreference = pref;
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
    const chosen = candidates.slice(0, Math.min(5, candidates.length));
    const affectedKeys = new Set<string>();
    let origin: THREE.Vector3 | null = null;

    for (const cell of chosen) {
      const nextEpoch = (this.cellEpochs.get(cell.key) ?? 0) + 1;
      this.cellEpochs.set(cell.key, nextEpoch);
      affectedKeys.add(cell.key);
      if (!origin) origin = new THREE.Vector3(cell.cx * CELL_SIZE, 1.8, cell.cz * CELL_SIZE);

      // Only toggle walls in room/corridor levels, not open supermarket/library expanses
      if (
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
    return best;
  }

  public getCellAtWorld(x: number, z: number): CellRecord | undefined {
    const cx = Math.round(x / CELL_SIZE);
    const cz = Math.round(z / CELL_SIZE);
    return this.cells.get(this.cellKey(cx, cz));
  }

  public getAllLights(): LightAnchor[] {
    const list: LightAnchor[] = [];
    for (const cell of this.cells.values()) {
      for (const l of cell.lights) list.push(l);
    }
    return list;
  }

  public getOpenNeighbors(cx: number, cz: number): Array<{ cx: number; cz: number; dx: number; dz: number }> {
    const dirs: Array<[number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const open: Array<{ cx: number; cz: number; dx: number; dz: number }> = [];
    for (const [dx, dz] of dirs) {
      if (this.isEdgeOpen(cx, cz, cx + dx, cz + dz)) {
        open.push({ cx: cx + dx, cz: cz + dz, dx, dz });
      }
    }
    return open;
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
    ) => {
      interactables.push({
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
      });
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

        // Far-end glowing destination threshold sign inside the 24m Transition Corridor!
        if (isTransitionTunnel && tunnelMeta && tunnelMeta.step === 2 && d.dx === 1) {
          const portal = buildThresholdPortalDoor(
            this.mats,
            this.geo,
            tunnelMeta.targetBiome,
            false,
            false,
          );
          portal.position.set(innerFaceX, 0, innerFaceZ);
          portal.rotation.y = d.rotY;
          trackDisposable(portal);
          group.add(portal);
          continue;
        }

        if (isTransitionTunnel) continue;

        const isReturnSide = isForcedReturnCell && d.dz === 1 && !placedPortal;
        // Phase 0 in seamless mode stays PURE realistic Level 0 Backrooms (no premature portal doors!)
        const portalsUnlocked = this.biomePreference !== 'seamless' || this.aiPhase >= 1;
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
            (isHouse ? isSecretHousePortalCell : rng.chance(this.aiPhase >= 2 ? 0.22 : 0.14)));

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

        // Closed Animated Non-Euclidean Shifting Threshold Door!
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
        if (isSchool && schoolRoomType === 'corridor') {
          const lockers = buildRetroSchoolOrangeLockers(this.mats, this.geo, corrupted);
          lockers.position.set(innerFaceX, 0, innerFaceZ);
          lockers.rotation.y = d.rotY;
          group.add(lockers);
          addColliderLocal(
            innerFaceX - d.dx * 0.25,
            innerFaceZ - d.dz * 0.25,
            d.isXSpan ? 3.3 : 0.5,
            d.isXSpan ? 0.5 : 3.3,
          );
        } else if (isSchool && schoolRoomType === 'classroom') {
          const fixtures = buildSchoolWallFixtures(this.mats, this.geo, corrupted);
          fixtures.position.set(innerFaceX, 0, innerFaceZ);
          fixtures.rotation.y = d.rotY;
          group.add(fixtures);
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
          // Real residential framed doorways separating hallway, bedrooms, dining, kitchen, living room!
          if ((roomChanged || edgeRng.chance(0.55)) && houseRoomType !== 'stairs' && nRoom !== 'stairs') {
            placeDoorway(1.95, 2.32, 'house');
          } else {
            const header = new THREE.Mesh(this.geo.box, wallMat);
            if (d.isXSpan) header.scale.set(CELL_SIZE, 0.44, WALL_THICKNESS);
            else header.scale.set(WALL_THICKNESS, 0.44, CELL_SIZE);
            header.position.set(edgeX, edgeHeight - 0.22, edgeZ);
            group.add(header);
          }
        } else if (isSchool) {
          const nRoom = this.getSchoolRoomType(ncx, ncz);
          if (nRoom !== schoolRoomType) {
            // Every Corridor <-> Classroom opening gets an authentic wired-glass-transom classroom doorway!
            placeDoorway(2.0, 2.36, 'school');
          } else if (schoolRoomType === 'corridor' && d.dz === -1 && Math.abs(cz) % 2 === 1) {
            // Institutional wing frame portal along long school hallway
            placeDoorway(3.8, 2.75, 'school');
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
      // Vast abandoned supermarket: lone dangling ceiling power cord + distant empty counter + twin shelving aisles!
      const isCordCell = cx === this.originCellX && cz === this.originCellZ - 2;
      const isCounterCell = cx === this.originCellX && cz === this.originCellZ - 4;
      if (isCordCell || isCounterCell) {
        const smProps = buildSupermarketProps(this.mats, this.geo, height, isCordCell, isCounterCell);
        group.add(smProps);
        if (isCounterCell) {
          addColliderLocal(0, -2.6, 4.8, 0.9);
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
        }
      }
    } else if (isSchool) {
      if (schoolRoomType === 'corridor' && Math.abs(cz) % 2 === 1) {
        // Hanging blue "↑ LABS 119-24" corridor sign overhead (image_bf72b976.png)
        const labSign = new THREE.Mesh(this.geo.box, this.mats.schoolLabSign);
        labSign.scale.set(1.85, 0.42, 0.08);
        labSign.position.set(0, height - 0.58, 0);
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
        const classroom = buildReferenceClassroomSet(this.mats, this.geo, corrupted || erosion01 > 0.48);
        trackDisposable(classroom);
        group.add(classroom);
        addColliderLocal(-1.55, 0.35, 1.75, 0.8);
        addColliderLocal(1.45, -0.45, 1.75, 0.8);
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
        // Ruined snowy mall escalator under broken icy-blue skylight (image_17987cd0.png)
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
      if (houseRoomType === 'stairs') {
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
          maxX: wx + 0.6,
          minZ: wz - 3.7,
          maxZ: wz - 1.85,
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
    } else if (isBackrooms && !isOriginCell && !isNarrowBackroomsNS && !isNarrowBackroomsEW && rng.chance(0.18)) {
      if (rng.chance(0.45)) {
        const vend = buildVendingMachine(this.mats, this.geo);
        vend.position.set(2.4, 0, -2.4);
        group.add(vend);
        addColliderLocal(2.4, -2.4, 1.1, 0.8);
      } else {
        const cone = buildCautionCone(this.mats, this.geo);
        cone.position.set(rng.range(-1.4, 1.4), 0, rng.range(-1.4, 1.4));
        group.add(cone);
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

  private disposeCell(cell: CellRecord): void {
    this.root.remove(cell.group);
    cell.disposableMaterials.forEach((m) => m.dispose());
  }

  public dispose(): void {
    for (const cell of this.cells.values()) this.disposeCell(cell);
    this.cells.clear();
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
    this.geo.dispose();
  }
}
