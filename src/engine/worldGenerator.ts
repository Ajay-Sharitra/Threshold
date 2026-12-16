import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import {
  BiomePreference,
  BiomeType,
  InteractableItem,
  LightAnchor,
  RampZone,
  UpperFloorZone,
  WallCollider,
} from './types';
import { createSessionEntropy, hashCellUnique, SeededRandom } from './prng';
import { MaterialLibrary } from './textures';
import {
  buildArcadeStarAlcove,
  buildCautionCone,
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
  buildLibraryBookshelfRow,
  buildLibraryEndDesk,
  buildMallBench,
  buildMallFountain,
  buildMallPlanter,
  buildPlayroomSetpiece,
  buildPoolCathedralArch,
  buildPoolLadder,
  buildReferenceClassroomSet,
  buildRetroSchoolOrangeLockers,
  buildSchoolWallFixtures,
  buildShutteredStorefront,
  buildSnowyMallDrift,
  buildSupermarketProps,
  buildThresholdPortalDoor,
  buildVendingMachine,
  buildWalkableEscalator,
  createPropGeometryCache,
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
  public globalDread = 0;
  public crushIntensity = 0;

  private lastCenterX = Number.NaN;
  private lastCenterZ = Number.NaN;
  private lastVisitedKey = '';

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
      default:
        return 'Backrooms';
    }
  }

  /**
   * Places a dedicated 3-cell-long (24m) enclosed Dark Transition Corridor branching off the active region!
   * Walking through its entire 24m length (Emerald Emergency Hall or Rainbow Glass-Block Tunnel)
   * naturally transitions the player into a brand-new level with ZERO jarring seams!
   */
  private setupTransitionTunnelForRegion(originX: number, originZ: number, curBiome: BiomeType): void {
    this.transitionTunnelCells.clear();
    this.activeTunnelTrigger = null;
    if (this.biomePreference !== 'seamless') return;

    const candidates = ALL_BIOMES.filter((b) => b !== curBiome && b !== this.lastWarpedFromBiome);
    const nextBiome =
      candidates[(this.portalJumpSerial + Math.abs(originX + originZ)) % candidates.length] ?? 'poolrooms';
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
      case 'backrooms':
        return BACKROOMS_HEIGHT;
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
    }
  }

  public getBiomeAt(cx: number, cz: number): BiomeType {
    if (this.transitionTunnelCells.has(this.cellKey(cx, cz))) {
      return 'emerald';
    }
    if (this.biomePreference !== 'seamless') {
      return this.biomePreference;
    }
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

  public corruptCellInPlace(cx: number, cz: number): void {
    const key = this.cellKey(cx, cz);
    const existing = this.cells.get(key);
    if (!existing || existing.isTransitionTunnel) return;
    const nextEpoch = (this.cellEpochs.get(key) ?? 0) + 1;
    this.cellEpochs.set(key, nextEpoch);
    this.disposeCell(existing);
    const fresh = this.buildCell(cx, cz, false, true);
    this.cells.set(key, fresh);
    this.root.add(fresh.group);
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

    // 6. Backrooms & House: authentic interconnected office halls & cozy domestic rooms
    const onBackbone = isHorizontal ? cz1 % 2 === 0 : cx1 % 2 === 0;
    const openProb = biome === 'house' ? (onBackbone ? 0.78 : 0.44) : onBackbone ? 0.86 : 0.56;
    const open = rng.chance(openProb);
    this.edgeOpen.set(key, open);
    return open;
  }

  private rebuildPoolReflectorGeometry(): void {
    if (!this.poolReflector) return;

    const poolCells: CellRecord[] = [];
    for (const cell of this.cells.values()) {
      if (cell.biome === 'poolrooms' && !cell.isTransitionTunnel && this.isPoolCathedralCell(cell.cx, cell.cz)) {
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
    _elapsed: number,
    playerPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
  ): void {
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
    if (this.biomePreference === pref) return;
    this.biomePreference = pref;
    if (pref !== 'seamless') {
      this.activeLevelBiome = pref;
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
      });
    };

    // =========================================================================
    // 1. REFERENCE-FAITHFUL FLOOR PER LEVEL
    // =========================================================================
    const floorMat = isMall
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

    if (isPool && isPoolCathedral) {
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
      const ceilMat = isArcade && !isArcadeLobby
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

    // =========================================================================
    // 3. ORGANIC STRUCTURAL COLUMNS (NO STIFF PILASTERS ON EVERY 8m CELL!)
    // =========================================================================
    const isVastOpenLevel = isSupermarket || isLibrary || isPlayrooms || (isArcade && isArcadeLobby);
    if (isVastOpenLevel) {
      // Place ONE realistic slim structural bay pillar every 2nd cell (16m spacing) instead of choppy corner boxes!
      if ((cx + cz) % 2 === 0 && !(cx === this.originCellX && cz === this.originCellZ)) {
        const colMat = isLibrary
          ? this.mats.libraryGreenPillar
          : isArcade
            ? this.mats.arcadeTerracotta
            : isPlayrooms
              ? this.mats.houseTrimWhite
              : this.mats.brushedAluminum;
        const colW = isSupermarket ? 0.24 : 0.44;
        const col = new THREE.Mesh(isSupermarket ? this.geo.cyl12 : this.geo.box, colMat);
        col.scale.set(colW, height, colW);
        col.position.set(3.2, height * 0.5, -3.2);
        col.castShadow = true;
        col.receiveShadow = true;
        group.add(col);
        addColliderLocal(3.2, -3.2, colW + 0.14, colW + 0.14);
      }
    } else if (!isEmerald) {
      // Only add corner pilasters on room/corridor levels where walls meet cleanly
      const houseWallStyle =
        houseRoomType === 'bedroom' ? this.mats.houseBedroomWall : this.mats.houseWallpaper;
      const pilasterMat = isMall
        ? this.mats.mallColumn
        : isPool
          ? isPoolCathedral
            ? this.mats.poolTileWhite
            : this.mats.poolBrickCream
          : isSchool
            ? this.mats.schoolOrangeStripeWall
            : isArcade
              ? this.mats.arcadeTwoToneWall
              : isHouse
                ? houseWallStyle
                : this.mats.hallwayPillar;

      for (const sx of [-PILASTER_POS, PILASTER_POS]) {
        for (const sz of [-PILASTER_POS, PILASTER_POS]) {
          const pilaster = new THREE.Mesh(this.geo.box, pilasterMat);
          pilaster.scale.set(PILASTER_SIZE, height - 0.01, PILASTER_SIZE);
          pilaster.position.set(sx, (height - 0.01) * 0.5, sz);
          pilaster.castShadow = true;
          pilaster.receiveShadow = true;
          group.add(pilaster);
        }
      }
    }

    // =========================================================================
    // 4. CARDINAL WALLS, TRANSITION CORRIDOR WALLS & SHIFTING THRESHOLD DOORS
    // =========================================================================
    const houseWallStyle =
      houseRoomType === 'bedroom' ? this.mats.houseBedroomWall : this.mats.houseWallpaper;

    const wallMat = isEmerald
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
        if (d.isXSpan) wall.scale.set(WALL_SPAN, height - 0.01, WALL_THICKNESS);
        else wall.scale.set(WALL_THICKNESS, height - 0.01, WALL_SPAN);
        wall.position.set(wallPosX, (height - 0.01) * 0.5, wallPosZ);
        wall.castShadow = !useGlassBlock;
        wall.receiveShadow = true;
        group.add(wall);

        addColliderLocal(
          wallPosX,
          wallPosZ,
          d.isXSpan ? CELL_SIZE : WALL_THICKNESS + 0.16,
          d.isXSpan ? WALL_THICKNESS + 0.16 : CELL_SIZE,
        );

        // Emerald Corridor: mount glowing green floor-level baseboard beacon lights!
        if (isEmerald && !isGlassBlockCell && d.dz !== 0) {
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
        const forceOpeningPortal =
          cx === this.originCellX && cz === this.originCellZ && !placedPortal && d.dx === -1;
        const allowBiomePortal =
          !placedPortal &&
          (isReturnSide ||
            forceOpeningPortal ||
            (isHouse ? isSecretHousePortalCell : rng.chance(0.24)));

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
              : 'Cold midnight air outside. Dark pine trees sway under a pale moon.',
          );
          continue;
        }

        // Closed Animated Non-Euclidean Shifting Threshold Door!
        if (allowBiomePortal) {
          placedPortal = true;
          const otherBiomes = ALL_BIOMES.filter((b) => b !== biome && b !== this.lastWarpedFromBiome);
          const destBiome = rng.pick(otherBiomes.length > 0 ? otherBiomes : ALL_BIOMES.filter((b) => b !== biome));

          const portal = buildThresholdPortalDoor(this.mats, this.geo, destBiome, corrupted, isHouse);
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

        // Level-Specific Wall Architecture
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
        } else if (isHouse && rng.chance(0.55)) {
          const painting = buildHouseFramedPainting(this.mats, this.geo, corrupted);
          painting.position.set(innerFaceX, 1.56, innerFaceZ);
          painting.rotation.y = d.rotY;
          group.add(painting);
        } else if (isBackrooms && rng.chance(0.28)) {
          const door = buildFireExitDoor(this.mats, this.geo, corrupted);
          door.position.set(innerFaceX, 0, innerFaceZ);
          door.rotation.y = d.rotY;
          group.add(door);
        }
      } else {
        // Open archways & height headers
        if (isPool && isPoolCathedral && d.dz === -1 && (cx + cz) % 2 === 0) {
          const arch = buildPoolCathedralArch(this.mats, this.geo, POOL_HEIGHT, 'x');
          arch.position.set(0, 0, -CELL_SIZE * 0.5 + 0.45);
          group.add(arch);
        } else if (isBackrooms && rng.chance(0.32)) {
          const header = new THREE.Mesh(this.geo.box, wallMat);
          if (d.isXSpan) header.scale.set(WALL_SPAN, 0.52, WALL_THICKNESS);
          else header.scale.set(WALL_THICKNESS, 0.52, WALL_SPAN);
          header.position.set(wallPosX, height - 0.26, wallPosZ);
          group.add(header);
        } else if (isHouse) {
          const header = new THREE.Mesh(this.geo.box, wallMat);
          if (d.isXSpan) header.scale.set(WALL_SPAN, 0.52, WALL_THICKNESS);
          else header.scale.set(WALL_THICKNESS, 0.52, WALL_SPAN);
          header.position.set(wallPosX, HOUSE_HEIGHT - 0.26, wallPosZ);
          group.add(header);
        }
      }
    }

    // =========================================================================
    // 5. ICONIC REFERENCE-FAITHFUL INTERIOR SETPIECES PER LEVEL
    // =========================================================================
    const isOriginCell = cx === this.originCellX && cz === this.originCellZ;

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
          'tv',
          '[SPACE] Inspect "THE END" Terminal',
          'A beige CRT terminal sits beneath the yellow "THE END" sign. The screen reads: YOU HAVE REACHED THE END — DO NOT BELIEVE IT.',
        );
      } else if (!isOriginCell && Math.abs(cx - this.originCellX) % 2 === 1) {
        const shelves = buildLibraryBookshelfRow(this.mats, this.geo, Math.abs(cz) % 2 === 0);
        group.add(shelves);
        addColliderLocal(0, -1.85, 3.8, 0.55);
        addColliderLocal(0, 1.85, 3.8, 0.55);
      }
    } else if (isPlayrooms) {
      // Uncanny Indoor Kids Playplace: giant faux wood tree + playhouse + blue river + stepping stones!
      if (cx === this.originCellX && cz === this.originCellZ - 2) {
        const treeHouse = buildPlayroomSetpiece(this.mats, this.geo, 'tree_house', height);
        group.add(treeHouse);
        addColliderLocal(1.4, -0.6, 1.3, 1.3);
        addColliderLocal(-1.35, -0.9, 2.2, 1.9);
      } else if (cz === this.originCellZ - 1 && Math.abs(cx - this.originCellX) <= 2) {
        const river = buildPlayroomSetpiece(this.mats, this.geo, 'river_bridge', height);
        trackDisposable(river);
        group.add(river);
      } else if (!isOriginCell && (cx + cz) % 3 === 0) {
        const picnic = buildPlayroomSetpiece(this.mats, this.geo, 'picnic', height);
        group.add(picnic);
      }
    } else if (isSupermarket) {
      // Vast abandoned supermarket: lone dangling ceiling power cord + distant empty counter!
      const isCordCell = cx === this.originCellX && cz === this.originCellZ - 2;
      const isCounterCell = cx === this.originCellX && cz === this.originCellZ - 4;
      if (isCordCell || isCounterCell) {
        const smProps = buildSupermarketProps(this.mats, this.geo, height, isCordCell, isCounterCell);
        group.add(smProps);
        if (isCounterCell) addColliderLocal(0, -2.6, 4.8, 0.9);
      }
    } else if (isSchool) {
      if (schoolRoomType === 'corridor' && Math.abs(cz) % 2 === 1) {
        // Hanging blue "↑ LABS 119-24" corridor sign overhead (image_bf72b976.png)
        const labSign = new THREE.Mesh(this.geo.box, this.mats.schoolLabSign);
        labSign.scale.set(1.85, 0.42, 0.08);
        labSign.position.set(0, height - 0.58, 0);
        group.add(labSign);
      } else if (schoolRoomType === 'classroom') {
        const classroom = buildReferenceClassroomSet(this.mats, this.geo, corrupted);
        trackDisposable(classroom);
        group.add(classroom);
        addColliderLocal(-1.55, 0.35, 1.75, 0.8);
        addColliderLocal(1.45, -0.45, 1.75, 0.8);
      }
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
        const kiosk = buildDirectoryKiosk(this.mats, this.geo, corrupted);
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
        const bed = buildHouseBedroom(this.mats, this.geo, corrupted);
        trackDisposable(bed);
        group.add(bed);
        addColliderLocal(0, -0.45, 1.8, 2.2);
      } else if (houseRoomType === 'kitchen') {
        const kitchen = buildHouseKitchen(this.mats, this.geo);
        group.add(kitchen);
        addColliderLocal(0, -2.55, 3.6, 0.8);
      } else if (houseRoomType === 'dining') {
        const dining = buildHouseDiningRoom(this.mats, this.geo, corrupted);
        trackDisposable(dining);
        group.add(dining);
        addColliderLocal(0, 0, 2.1, 1.2);
      } else if (houseRoomType === 'living') {
        const living = buildHouseLivingRoom(this.mats, this.geo);
        group.add(living);
        addColliderLocal(0, -0.78, 2.2, 0.9);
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
    } else if (isBackrooms && !isOriginCell && rng.chance(0.22)) {
      if (rng.chance(0.5)) {
        const vend = buildVendingMachine(this.mats, this.geo);
        vend.position.set(2.4, 0, -2.4);
        group.add(vend);
        addColliderLocal(2.4, -2.4, 1.1, 0.8);
      } else {
        const cone = buildCautionCone(this.mats, this.geo);
        cone.position.set(rng.range(-1.6, 1.6), 0, rng.range(-1.6, 1.6));
        group.add(cone);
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
