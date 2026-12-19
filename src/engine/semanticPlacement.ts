import * as THREE from 'three';
import { BiomeType, WallCollider } from './types';
import { SeededRandom } from './prng';

export type PropAnchorCategory =
  | 'wall_mounted'
  | 'floor_mounted'
  | 'ceiling_mounted'
  | 'corner_mounted'
  | 'tabletop'
  | 'shelving'
  | 'countertop'
  | 'furniture_attachment'
  | 'decorative_grouping'
  | 'interactive_equipment'
  | 'structural_decoration';

export type SemanticZoneKind =
  | 'circulation_primary'
  | 'door_clearance'
  | 'center_exclusion'
  | 'furniture_zone'
  | 'wall_zone'
  | 'corner_zone'
  | 'cart_collection'
  | 'shelving_aisle'
  | 'checkout_counter'
  | 'bedside_zone'
  | 'workstation_cluster'
  | 'reception_zone'
  | 'seating_zone'
  | 'storage_zone'
  | 'maintenance_zone'
  | 'interaction_zone';

export interface Box2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface SemanticZone {
  id: string;
  kind: SemanticZoneKind;
  bounds: Box2D;
  facingYaw?: number;
  reserved: boolean;
}

export interface SemanticAnchor {
  id: string;
  category: PropAnchorCategory;
  zoneKind: SemanticZoneKind;
  localX: number;
  localY: number;
  localZ: number;
  facingYaw: number;
  maxWidth: number;
  maxDepth: number;
  wallSide?: 'N' | 'S' | 'E' | 'W';
  occupied: boolean;
}

export interface PlacedPropRecord {
  id: string;
  label: string;
  category: PropAnchorCategory;
  zoneKind: SemanticZoneKind;
  localX: number;
  localY: number;
  localZ: number;
  yaw: number;
  width: number;
  height: number;
  depth: number;
  bounds: Box2D;
  clearanceBounds: Box2D;
  blocksNavigation: boolean;
  allowCenter: boolean;
}

export interface RoomSpatialQualityScore {
  overall: number; // 0..100
  circulationScore: number;
  compositionScore: number;
  collisionFreeScore: number;
  accessibilityScore: number;
  densityScore: number;
  balanceScore: number;
  propCount: number;
  rejectedCount: number;
  warnings: string[];
}

export interface RoomSemanticSpec {
  cellKey: string;
  cx: number;
  cz: number;
  worldX: number;
  worldZ: number;
  biome: BiomeType;
  roomType: string;
  width: number;
  depth: number;
  floorElevation: number;
  ceilingHeight: number;
  wallThickness: number;
  openN: boolean;
  openS: boolean;
  openE: boolean;
  openW: boolean;
  hasStairs: boolean;
  centerSetpieceAllowed: boolean;
}

export interface PlacementRequest {
  id: string;
  label: string;
  category: PropAnchorCategory;
  preferredZones: SemanticZoneKind[];
  width: number;
  height: number;
  depth: number;
  floorOffset?: number;
  clearancePad?: number;
  allowCenter?: boolean;
  blocksNavigation?: boolean;
  /** Optional specific wall preference */
  preferredWall?: 'N' | 'S' | 'E' | 'W';
}

export interface PlacementResult {
  accepted: boolean;
  record?: PlacedPropRecord;
  anchor?: SemanticAnchor;
  reason?: string;
}

function boxesOverlap(a: Box2D, b: Box2D, eps = 0.01): boolean {
  return (
    a.minX < b.maxX - eps &&
    a.maxX > b.minX + eps &&
    a.minZ < b.maxZ - eps &&
    a.maxZ > b.minZ + eps
  );
}

function boxInside(inner: Box2D, outer: Box2D): boolean {
  return (
    inner.minX >= outer.minX &&
    inner.maxX <= outer.maxX &&
    inner.minZ >= outer.minZ &&
    inner.maxZ <= outer.maxZ
  );
}

function rotatedExtents(width: number, depth: number, yaw: number): { halfW: number; halfD: number } {
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  return {
    halfW: (width * c + depth * s) * 0.5,
    halfD: (width * s + depth * c) * 0.5,
  };
}

/**
 * THRESHOLD APOCALYPSE — PART 1 OF 3
 * Semantic Environment Placement Engine
 *
 * Eliminates arbitrary random room coordinates by building explicit spatial semantics for every cell:
 * - Closed-wall anchors, corner anchors, shelving/aisle anchors, reception/workstation/bedside zones
 * - Strict doorway clearance cones, primary circulation cross-corridors, and Room Centre Exclusion Rule
 * - Full AABB overlap, wall-penetration, door-obstruction, and navigation clearance validation
 * - Spatial Quality Scoring (0..100) + 3D Debug Wireframe Visualizer (toggleable in-game via F9)
 */
export class SemanticRoomPlanner {
  public readonly spec: RoomSemanticSpec;
  public readonly zones: SemanticZone[] = [];
  public readonly anchors: SemanticAnchor[] = [];
  public readonly placed: PlacedPropRecord[] = [];
  public rejectedCount = 0;

  private readonly innerHalfW: number;
  private readonly innerHalfD: number;
  private readonly roomInnerBounds: Box2D;
  private readonly reservedZones: Box2D[] = [];
  private readonly centerZone: Box2D;

  constructor(spec: RoomSemanticSpec) {
    this.spec = spec;
    const inset = spec.wallThickness + 0.08;
    this.innerHalfW = spec.width * 0.5 - inset;
    this.innerHalfD = spec.depth * 0.5 - inset;
    this.roomInnerBounds = {
      minX: -this.innerHalfW,
      maxX: this.innerHalfW,
      minZ: -this.innerHalfD,
      maxZ: this.innerHalfD,
    };

    // Room Centre Exclusion Zone (2.2m x 2.2m center reserved for circulation unless explicitly allowed)
    this.centerZone = { minX: -1.1, maxX: 1.1, minZ: -1.1, maxZ: 1.1 };
    this.zones.push({
      id: 'center_exclusion',
      kind: 'center_exclusion',
      bounds: { ...this.centerZone },
      reserved: !spec.centerSetpieceAllowed,
    });

    this.buildCirculationAndDoorZones();
    this.buildSemanticAnchors();
  }

  private buildCirculationAndDoorZones(): void {
    const { openN, openS, openE, openW, hasStairs } = this.spec;
    const doorClearHalfW = 1.45;
    const doorClearDepth = 1.85;

    // Door clearance rectangles so no furniture EVER blocks a doorway or swings into an opening
    if (openN) {
      const b: Box2D = {
        minX: -doorClearHalfW,
        maxX: doorClearHalfW,
        minZ: -this.innerHalfD,
        maxZ: -this.innerHalfD + doorClearDepth,
      };
      this.zones.push({ id: 'door_N', kind: 'door_clearance', bounds: b, reserved: true });
      this.reservedZones.push(b);
    }
    if (openS) {
      const b: Box2D = {
        minX: -doorClearHalfW,
        maxX: doorClearHalfW,
        minZ: this.innerHalfD - doorClearDepth,
        maxZ: this.innerHalfD,
      };
      this.zones.push({ id: 'door_S', kind: 'door_clearance', bounds: b, reserved: true });
      this.reservedZones.push(b);
    }
    if (openE) {
      const b: Box2D = {
        minX: this.innerHalfW - doorClearDepth,
        maxX: this.innerHalfW,
        minZ: -doorClearHalfW,
        maxZ: doorClearHalfW,
      };
      this.zones.push({ id: 'door_E', kind: 'door_clearance', bounds: b, reserved: true });
      this.reservedZones.push(b);
    }
    if (openW) {
      const b: Box2D = {
        minX: -this.innerHalfW,
        maxX: -this.innerHalfW + doorClearDepth,
        minZ: -doorClearHalfW,
        maxZ: doorClearHalfW,
      };
      this.zones.push({ id: 'door_W', kind: 'door_clearance', bounds: b, reserved: true });
      this.reservedZones.push(b);
    }

    // Primary cross-room circulation paths connecting open doorways cleanly (minimum 1.6m corridor width)
    const pathHalf = 0.85;
    if (openN && openS) {
      const b: Box2D = { minX: -pathHalf, maxX: pathHalf, minZ: -this.innerHalfD, maxZ: this.innerHalfD };
      this.zones.push({ id: 'path_NS', kind: 'circulation_primary', bounds: b, reserved: true });
      this.reservedZones.push(b);
    }
    if (openE && openW) {
      const b: Box2D = { minX: -this.innerHalfW, maxX: this.innerHalfW, minZ: -pathHalf, maxZ: pathHalf };
      this.zones.push({ id: 'path_EW', kind: 'circulation_primary', bounds: b, reserved: true });
      this.reservedZones.push(b);
    }
    // L-turn or dead-end room still needs a clean 1.6m walk lane from every open doorway to room center
    if (openN && !openS) {
      const b: Box2D = { minX: -pathHalf, maxX: pathHalf, minZ: -this.innerHalfD, maxZ: 0.7 };
      this.zones.push({ id: 'path_N_center', kind: 'circulation_primary', bounds: b, reserved: true });
      this.reservedZones.push(b);
    }
    if (openS && !openN) {
      const b: Box2D = { minX: -pathHalf, maxX: pathHalf, minZ: -0.7, maxZ: this.innerHalfD };
      this.zones.push({ id: 'path_S_center', kind: 'circulation_primary', bounds: b, reserved: true });
      this.reservedZones.push(b);
    }
    if (openE && !openW) {
      const b: Box2D = { minX: -0.7, maxX: this.innerHalfW, minZ: -pathHalf, maxZ: pathHalf };
      this.zones.push({ id: 'path_E_center', kind: 'circulation_primary', bounds: b, reserved: true });
      this.reservedZones.push(b);
    }
    if (openW && !openE) {
      const b: Box2D = { minX: -this.innerHalfW, maxX: 0.7, minZ: -pathHalf, maxZ: pathHalf };
      this.zones.push({ id: 'path_W_center', kind: 'circulation_primary', bounds: b, reserved: true });
      this.reservedZones.push(b);
    }

    if (hasStairs) {
      const stairPad: Box2D = { minX: -1.8, maxX: 1.8, minZ: -2.6, maxZ: 2.6 };
      this.zones.push({ id: 'stair_access', kind: 'circulation_primary', bounds: stairPad, reserved: true });
      this.reservedZones.push(stairPad);
    }
  }

  private buildSemanticAnchors(): void {
    const { openN, openS, openE, openW, floorElevation, ceilingHeight, biome } = this.spec;
    const hw = this.innerHalfW;
    const hd = this.innerHalfD;

    // 1. Solid Wall Anchors (ONLY on closed walls or solid side-jamb piers — NEVER floating in doorways!)
    const addWallSlots = (side: 'N' | 'S' | 'E' | 'W', isOpen: boolean) => {
      const facingYaw = side === 'N' ? 0 : side === 'S' ? Math.PI : side === 'E' ? -Math.PI * 0.5 : Math.PI * 0.5;
      // If wall is closed, we get 3 rich wall slots (left, center, right). If open, only far corner piers if wide enough.
      const offsets = isOpen ? [-2.45, 2.45] : [-2.15, 0, 2.15];
      offsets.forEach((off, idx) => {
        const localX = side === 'N' || side === 'S' ? off : side === 'E' ? hw - 0.06 : -hw + 0.06;
        const localZ = side === 'E' || side === 'W' ? off : side === 'S' ? hd - 0.06 : -hd + 0.06;
        const maxWidth = isOpen ? 1.15 : 1.95;

        // Wall-mounted fixture anchor (sconces, posters, keypads, breaker boxes)
        this.anchors.push({
          id: `wall_mount_${side}_${idx}`,
          category: 'wall_mounted',
          zoneKind: 'wall_zone',
          localX,
          localY: floorElevation + 1.55,
          localZ,
          facingYaw,
          maxWidth,
          maxDepth: 0.35,
          wallSide: side,
          occupied: false,
        });

        // Floor-against-wall anchor (vending machines, cabinets, shelves, desks, beds, counters)
        const insetDist = 0.55;
        const fx =
          side === 'E' ? hw - insetDist : side === 'W' ? -hw + insetDist : off;
        const fz =
          side === 'S' ? hd - insetDist : side === 'N' ? -hd + insetDist : off;
        const zoneKind: SemanticZoneKind =
          biome === 'supermarket'
            ? idx === 1
              ? 'shelving_aisle'
              : 'cart_collection'
            : biome === 'hospital'
              ? 'bedside_zone'
              : biome === 'office'
                ? 'workstation_cluster'
                : biome === 'hotel'
                  ? 'reception_zone'
                  : 'furniture_zone';

        this.anchors.push({
          id: `floor_wall_${side}_${idx}`,
          category: 'floor_mounted',
          zoneKind,
          localX: fx,
          localY: floorElevation,
          localZ: fz,
          facingYaw,
          maxWidth: isOpen ? 1.25 : 2.35,
          maxDepth: 1.35,
          wallSide: side,
          occupied: false,
        });
      });
    };

    addWallSlots('N', openN);
    addWallSlots('S', openS);
    addWallSlots('E', openE);
    addWallSlots('W', openW);

    // 2. Corner Anchors (4 room corners — ideal for carts, lockers, lamps, bins, storage stacks, vending)
    const corners: Array<{ id: string; x: number; z: number; yaw: number }> = [
      { id: 'corner_NW', x: -hw + 0.85, z: -hd + 0.85, yaw: Math.PI * 0.25 },
      { id: 'corner_NE', x: hw - 0.85, z: -hd + 0.85, yaw: -Math.PI * 0.25 },
      { id: 'corner_SW', x: -hw + 0.85, z: hd - 0.85, yaw: Math.PI * 0.75 },
      { id: 'corner_SE', x: hw - 0.85, z: hd - 0.85, yaw: -Math.PI * 0.75 },
    ];
    for (const c of corners) {
      this.anchors.push({
        id: c.id,
        category: 'corner_mounted',
        zoneKind: biome === 'supermarket' ? 'cart_collection' : 'corner_zone',
        localX: c.x,
        localY: floorElevation,
        localZ: c.z,
        facingYaw: c.yaw,
        maxWidth: 1.55,
        maxDepth: 1.55,
        occupied: false,
      });
      this.zones.push({
        id: `zone_${c.id}`,
        kind: biome === 'supermarket' ? 'cart_collection' : 'corner_zone',
        bounds: { minX: c.x - 0.75, maxX: c.x + 0.75, minZ: c.z - 0.75, maxZ: c.z + 0.75 },
        facingYaw: c.yaw,
        reserved: false,
      });
    }

    // 3. Secondary Aisle / Flanking Furniture Zones (explicitly off-center so main circulation stays clear)
    const flanks: Array<{ id: string; x: number; z: number; yaw: number; kind: SemanticZoneKind }> = [
      {
        id: 'flank_W',
        x: -2.15,
        z: 0,
        yaw: Math.PI * 0.5,
        kind: biome === 'supermarket' ? 'shelving_aisle' : biome === 'office' ? 'workstation_cluster' : 'seating_zone',
      },
      {
        id: 'flank_E',
        x: 2.15,
        z: 0,
        yaw: -Math.PI * 0.5,
        kind: biome === 'supermarket' ? 'shelving_aisle' : biome === 'hospital' ? 'bedside_zone' : 'storage_zone',
      },
      {
        id: 'flank_N',
        x: 0,
        z: -2.15,
        yaw: 0,
        kind: biome === 'hotel' || biome === 'supermarket' ? 'checkout_counter' : 'maintenance_zone',
      },
      {
        id: 'flank_S',
        x: 0,
        z: 2.15,
        yaw: Math.PI,
        kind: 'interactive_equipment' === 'interactive_equipment' ? 'interaction_zone' : 'furniture_zone',
      },
    ];
    for (const f of flanks) {
      this.anchors.push({
        id: f.id,
        category: 'decorative_grouping',
        zoneKind: f.kind,
        localX: f.x,
        localY: floorElevation,
        localZ: f.z,
        facingYaw: f.yaw,
        maxWidth: 1.85,
        maxDepth: 2.2,
        occupied: false,
      });
    }

    // 4. Ceiling Anchors (fans, hanging signs, lights, cables)
    this.anchors.push(
      {
        id: 'ceil_center',
        category: 'ceiling_mounted',
        zoneKind: 'structural_decoration' as unknown as SemanticZoneKind,
        localX: 0,
        localY: floorElevation + ceilingHeight,
        localZ: 0,
        facingYaw: 0,
        maxWidth: 2.4,
        maxDepth: 2.4,
        occupied: false,
      },
      {
        id: 'ceil_north',
        category: 'ceiling_mounted',
        zoneKind: 'wall_zone',
        localX: 0,
        localY: floorElevation + ceilingHeight,
        localZ: -1.8,
        facingYaw: 0,
        maxWidth: 1.8,
        maxDepth: 1.2,
        occupied: false,
      },
      {
        id: 'ceil_south',
        category: 'ceiling_mounted',
        zoneKind: 'wall_zone',
        localX: 0,
        localY: floorElevation + ceilingHeight,
        localZ: 1.8,
        facingYaw: Math.PI,
        maxWidth: 1.8,
        maxDepth: 1.2,
        occupied: false,
      },
    );
  }

  /**
   * Registers an already-built architectural obstacle (e.g., staircase, pillar, surgical table)
   * so all subsequent semantic prop placements strictly respect its footprint and clearance!
   */
  public registerExistingObstacle(
    id: string,
    label: string,
    localX: number,
    localZ: number,
    width: number,
    height: number,
    depth: number,
    allowCenter = true,
  ): void {
    const bounds: Box2D = {
      minX: localX - width * 0.5,
      maxX: localX + width * 0.5,
      minZ: localZ - depth * 0.5,
      maxZ: localZ + depth * 0.5,
    };
    const pad = 0.22;
    this.placed.push({
      id,
      label,
      category: 'structural_decoration',
      zoneKind: 'furniture_zone',
      localX,
      localY: this.spec.floorElevation,
      localZ,
      yaw: 0,
      width,
      height,
      depth,
      bounds,
      clearanceBounds: {
        minX: bounds.minX - pad,
        maxX: bounds.maxX + pad,
        minZ: bounds.minZ - pad,
        maxZ: bounds.maxZ + pad,
      },
      blocksNavigation: true,
      allowCenter,
    });
  }

  /**
   * Validates whether a candidate placement satisfies:
   *  1. Strictly inside room inner walls (zero wall clipping)
   *  2. Outside doorway clearance & primary circulation corridors
   *  3. Respects Room Centre Exclusion Rule (unless explicitly allowed)
   *  4. Zero AABB overlap against every already-placed prop & structural obstacle
   */
  public validateFootprint(
    localX: number,
    localZ: number,
    width: number,
    depth: number,
    yaw: number,
    opts: {
      clearancePad?: number;
      allowCenter?: boolean;
      isCeiling?: boolean;
      isWallMounted?: boolean;
    } = {},
  ): { valid: boolean; bounds: Box2D; clearanceBounds: Box2D; reason?: string } {
    const { halfW, halfD } = rotatedExtents(width, depth, yaw);
    const bounds: Box2D = {
      minX: localX - halfW,
      maxX: localX + halfW,
      minZ: localZ - halfD,
      maxZ: localZ + halfD,
    };
    const pad = opts.clearancePad ?? 0.24;
    const clearanceBounds: Box2D = {
      minX: bounds.minX - pad,
      maxX: bounds.maxX + pad,
      minZ: bounds.minZ - pad,
      maxZ: bounds.maxZ + pad,
    };

    if (opts.isCeiling) {
      return { valid: true, bounds, clearanceBounds };
    }

    // 1. Inside inner room walls (no wall intersection)
    const wallBounds: Box2D = opts.isWallMounted
      ? {
          minX: this.roomInnerBounds.minX - 0.16,
          maxX: this.roomInnerBounds.maxX + 0.16,
          minZ: this.roomInnerBounds.minZ - 0.16,
          maxZ: this.roomInnerBounds.maxZ + 0.16,
        }
      : this.roomInnerBounds;
    if (!boxInside(bounds, wallBounds)) {
      return { valid: false, bounds, clearanceBounds, reason: 'Intersects perimeter wall' };
    }

    // 2. Door clearance & primary circulation paths
    for (const r of this.reservedZones) {
      if (boxesOverlap(bounds, r, 0.02)) {
        return { valid: false, bounds, clearanceBounds, reason: 'Obstructs doorway or primary circulation path' };
      }
    }

    // 3. Room Centre Exclusion Rule
    if (!opts.allowCenter && !this.spec.centerSetpieceAllowed && boxesOverlap(bounds, this.centerZone, 0.02)) {
      return { valid: false, bounds, clearanceBounds, reason: 'Violates Room Centre Exclusion Rule' };
    }

    // 4. Overlap & clearance check against all existing props/furniture
    if (!opts.isWallMounted) {
      for (const existing of this.placed) {
        if (existing.category === 'ceiling_mounted' || existing.category === 'wall_mounted') continue;
        if (boxesOverlap(bounds, existing.clearanceBounds, 0.01) || boxesOverlap(clearanceBounds, existing.bounds, 0.01)) {
          return { valid: false, bounds, clearanceBounds, reason: `Overlaps existing prop (${existing.label})` };
        }
      }
    }

    return { valid: true, bounds, clearanceBounds };
  }

  /**
   * Finds the highest-scoring valid semantic anchor for a requested prop and reserves it.
   */
  public tryPlaceProp(req: PlacementRequest, rng: SeededRandom): PlacementResult {
    const isCeiling = req.category === 'ceiling_mounted';
    const isWallMounted = req.category === 'wall_mounted';

    // Score candidate anchors matching category or preferred semantic zones
    const candidates = this.anchors
      .filter((a) => {
        if (a.occupied) return false;
        if (isCeiling) return a.category === 'ceiling_mounted';
        if (isWallMounted) return a.category === 'wall_mounted';
        if (a.category === 'ceiling_mounted' || a.category === 'wall_mounted') return false;
        if (req.preferredWall && a.wallSide && a.wallSide !== req.preferredWall) return false;
        return true;
      })
      .map((anchor) => {
        let score = 0;
        if (anchor.category === req.category) score += 3.0;
        if (req.preferredZones.includes(anchor.zoneKind)) score += 4.0;
        if (req.preferredWall && anchor.wallSide === req.preferredWall) score += 2.5;
        // Slight deterministic tie-breaker
        score += rng.next() * 0.65;
        return { anchor, score };
      })
      .sort((a, b) => b.score - a.score);

    for (const { anchor } of candidates) {
      // Push floor-mounted wall furniture cleanly flush against the wall without clipping into it
      let px = anchor.localX;
      let pz = anchor.localZ;
      if (!isCeiling && !isWallMounted && anchor.wallSide) {
        const standOff = req.depth * 0.5 + 0.06;
        if (anchor.wallSide === 'N') pz = -this.innerHalfD + standOff;
        else if (anchor.wallSide === 'S') pz = this.innerHalfD - standOff;
        else if (anchor.wallSide === 'W') px = -this.innerHalfW + standOff;
        else if (anchor.wallSide === 'E') px = this.innerHalfW - standOff;
      }

      const check = this.validateFootprint(px, pz, req.width, req.depth, anchor.facingYaw, {
        clearancePad: req.clearancePad ?? 0.22,
        allowCenter: req.allowCenter ?? false,
        isCeiling,
        isWallMounted,
      });

      if (!check.valid) continue;

      anchor.occupied = true;
      const record: PlacedPropRecord = {
        id: req.id,
        label: req.label,
        category: req.category,
        zoneKind: anchor.zoneKind,
        localX: px,
        localY: isCeiling
          ? this.spec.floorElevation + this.spec.ceilingHeight - (req.floorOffset ?? 0)
          : isWallMounted
            ? anchor.localY
            : this.spec.floorElevation + (req.floorOffset ?? 0),
        localZ: pz,
        yaw: anchor.facingYaw,
        width: req.width,
        height: req.height,
        depth: req.depth,
        bounds: check.bounds,
        clearanceBounds: check.clearanceBounds,
        blocksNavigation: req.blocksNavigation ?? (!isCeiling && !isWallMounted),
        allowCenter: req.allowCenter ?? false,
      };
      this.placed.push(record);
      return { accepted: true, record, anchor };
    }

    this.rejectedCount++;
    return { accepted: false, reason: `No valid clear semantic anchor for ${req.label}` };
  }

  /**
   * Computes a comprehensive Spatial Quality Score (0..100) evaluating circulation,
   * composition, collision safety, doorway accessibility, prop density, and visual balance.
   */
  public evaluateQuality(): RoomSpatialQualityScore {
    const warnings: string[] = [];
    let collisionPenalties = 0;
    let circulationPenalties = 0;
    let centerViolations = 0;

    // Verify pairwise non-overlap of floor props
    const floorProps = this.placed.filter(
      (p) => p.category !== 'ceiling_mounted' && p.category !== 'wall_mounted',
    );
    for (let i = 0; i < floorProps.length; i++) {
      const a = floorProps[i];
      if (!boxInside(a.bounds, this.roomInnerBounds)) {
        collisionPenalties += 20;
        warnings.push(`Wall clip: ${a.label}`);
      }
      for (const r of this.reservedZones) {
        if (boxesOverlap(a.bounds, r, 0.02)) {
          circulationPenalties += 25;
          warnings.push(`Blocks path/door: ${a.label}`);
        }
      }
      if (!a.allowCenter && !this.spec.centerSetpieceAllowed && boxesOverlap(a.bounds, this.centerZone, 0.02)) {
        centerViolations++;
        warnings.push(`Center violation: ${a.label}`);
      }
      for (let j = i + 1; j < floorProps.length; j++) {
        if (boxesOverlap(a.bounds, floorProps[j].bounds, 0.02)) {
          collisionPenalties += 25;
          warnings.push(`Overlap: ${a.label} & ${floorProps[j].label}`);
        }
      }
    }

    // Balance across 4 room quadrants
    const quadCounts = [0, 0, 0, 0];
    for (const p of floorProps) {
      const qi = (p.localX >= 0 ? 1 : 0) + (p.localZ >= 0 ? 2 : 0);
      quadCounts[qi]++;
    }
    const maxQ = Math.max(...quadCounts);
    const minQ = Math.min(...quadCounts);
    const balanceScore = Math.max(55, 100 - Math.max(0, maxQ - minQ - 1) * 14);

    // Density: ideal 2..7 props in an 8x8m room
    const propCount = this.placed.length;
    const densityScore =
      propCount === 0
        ? 55
        : propCount <= 8
          ? 100
          : Math.max(40, 100 - (propCount - 8) * 10);

    const circulationScore = Math.max(0, 100 - circulationPenalties - centerViolations * 20);
    const collisionFreeScore = Math.max(0, 100 - collisionPenalties);
    const accessibilityScore = Math.max(0, 100 - circulationPenalties);
    const compositionScore = Math.round(balanceScore * 0.5 + densityScore * 0.5);

    const overall = Math.round(
      circulationScore * 0.3 +
        collisionFreeScore * 0.3 +
        accessibilityScore * 0.15 +
        compositionScore * 0.25,
    );

    return {
      overall,
      circulationScore,
      compositionScore,
      collisionFreeScore,
      accessibilityScore,
      densityScore,
      balanceScore,
      propCount,
      rejectedCount: this.rejectedCount,
      warnings,
    };
  }

  /**
   * Builds a lightweight toggleable 3D Debug Visualization Group showing:
   * - Green: primary circulation corridors & doorway clearance zones
   * - Yellow: Room Centre Exclusion Zone
   * - Cyan: placed prop AABB bounding boxes
   * - Magenta: semantic placement anchor pins
   */
  public buildDebugOverlayGroup(): THREE.Group {
    const dbg = new THREE.Group();
    dbg.name = `semantic_debug_${this.spec.cellKey}`;
    const y = this.spec.floorElevation + 0.05;

    const addRectOutline = (b: Box2D, colorHex: number, yPos: number) => {
      const pts = [
        new THREE.Vector3(b.minX, yPos, b.minZ),
        new THREE.Vector3(b.maxX, yPos, b.minZ),
        new THREE.Vector3(b.maxX, yPos, b.maxZ),
        new THREE.Vector3(b.minX, yPos, b.maxZ),
        new THREE.Vector3(b.minX, yPos, b.minZ),
      ];
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.8 });
      dbg.add(new THREE.Line(geo, mat));
    };

    for (const z of this.zones) {
      const col =
        z.kind === 'door_clearance'
          ? 0x22c55e
          : z.kind === 'circulation_primary'
            ? 0x10b981
            : z.kind === 'center_exclusion'
              ? 0xfacc15
              : 0x38bdf8;
      addRectOutline(z.bounds, col, y + (z.kind === 'center_exclusion' ? 0.02 : 0));
    }

    for (const p of this.placed) {
      const boxGeo = new THREE.BoxGeometry(p.width, Math.max(0.2, p.height), p.depth);
      const edges = new THREE.EdgesGeometry(boxGeo);
      boxGeo.dispose();
      const mat = new THREE.LineBasicMaterial({ color: 0x06b6d4 });
      const wire = new THREE.LineSegments(edges, mat);
      wire.position.set(p.localX, p.localY + Math.max(0.2, p.height) * 0.5, p.localZ);
      wire.rotation.y = p.yaw;
      dbg.add(wire);
    }

    const pinGeo = new THREE.OctahedronGeometry(0.08, 0);
    const occupiedMat = new THREE.MeshBasicMaterial({ color: 0xf43f5e });
    const freeMat = new THREE.MeshBasicMaterial({ color: 0xa855f7 });
    for (const a of this.anchors) {
      if (a.category === 'ceiling_mounted') continue;
      const pin = new THREE.Mesh(pinGeo, a.occupied ? occupiedMat : freeMat);
      pin.position.set(a.localX, a.localY + 0.14, a.localZ);
      dbg.add(pin);
    }

    return dbg;
  }

  /**
   * Helper to convert a placed prop record into an accurate world-space WallCollider.
   */
  public toWorldCollider(record: PlacedPropRecord): WallCollider {
    return {
      minX: this.spec.worldX + record.bounds.minX,
      maxX: this.spec.worldX + record.bounds.maxX,
      minZ: this.spec.worldZ + record.bounds.minZ,
      maxZ: this.spec.worldZ + record.bounds.maxZ,
      minY: record.localY,
      maxY: record.localY + record.height,
    };
  }
}

/**
 * Helper to generate a believable grouped furniture cluster (e.g., Desk + Chair + Monitor + Bin,
 * Bed + Nightstand + Lamp + Medical IV, Dining Table + Chairs + Plates, Maintenance Bench + Tools)
 * positioned strictly relative to a single validated semantic anchor — zero floating, zero wall clipping!
 */
export type SemanticFurnitureKind =
  | 'office_workstation'
  | 'hospital_bedside'
  | 'hotel_reception'
  | 'maintenance_bench'
  | 'dining_set'
  | 'supermarket_checkout'
  | 'broken_vending_machine'
  | 'security_monitor_console'
  | 'abandoned_workstation'
  | 'medical_iv_stand'
  | 'empty_luggage_cluster'
  | 'maintenance_toolbox'
  | 'broken_wall_clock'
  | 'emergency_wall_cabinet';

export interface StorytellingPropDescriptor {
  kind: SemanticFurnitureKind;
  label: string;
  category: PropAnchorCategory;
  preferredZones: SemanticZoneKind[];
  width: number;
  height: number;
  depth: number;
  biomes: BiomeType[];
}

export const STORYTELLING_PROP_CATALOG: readonly StorytellingPropDescriptor[] = [
  {
    kind: 'broken_vending_machine',
    label: 'Broken Vending Machine',
    category: 'floor_mounted',
    preferredZones: ['wall_zone', 'corner_zone', 'furniture_zone'],
    width: 1.04,
    height: 1.96,
    depth: 0.78,
    biomes: ['mall', 'hospital', 'school', 'office', 'metro', 'airport', 'hotel'],
  },
  {
    kind: 'security_monitor_console',
    label: 'Security Monitor Console',
    category: 'floor_mounted',
    preferredZones: ['workstation_cluster', 'reception_zone', 'wall_zone'],
    width: 1.62,
    height: 1.38,
    depth: 0.84,
    biomes: ['bunker', 'research', 'office', 'hospital', 'industrial', 'mall'],
  },
  {
    kind: 'abandoned_workstation',
    label: 'Abandoned Workstation',
    category: 'floor_mounted',
    preferredZones: ['workstation_cluster', 'furniture_zone', 'wall_zone'],
    width: 1.48,
    height: 1.18,
    depth: 0.94,
    biomes: ['office', 'research', 'bunker', 'backrooms', 'school'],
  },
  {
    kind: 'medical_iv_stand',
    label: 'Medical Equipment Stand',
    category: 'corner_mounted',
    preferredZones: ['bedside_zone', 'corner_zone', 'wall_zone'],
    width: 0.56,
    height: 1.88,
    depth: 0.56,
    biomes: ['hospital', 'research'],
  },
  {
    kind: 'empty_luggage_cluster',
    label: 'Abandoned Luggage',
    category: 'corner_mounted',
    preferredZones: ['corner_zone', 'reception_zone', 'seating_zone'],
    width: 0.86,
    height: 0.74,
    depth: 0.62,
    biomes: ['hotel', 'airport', 'metro', 'mall', 'apartments'],
  },
  {
    kind: 'maintenance_toolbox',
    label: 'Maintenance Toolbox',
    category: 'corner_mounted',
    preferredZones: ['maintenance_zone', 'corner_zone', 'storage_zone'],
    width: 0.78,
    height: 0.92,
    depth: 0.52,
    biomes: ['industrial', 'bunker', 'warehouse', 'parking', 'water_treatment', 'backrooms'],
  },
  {
    kind: 'broken_wall_clock',
    label: 'Stopped Institutional Clock',
    category: 'wall_mounted',
    preferredZones: ['wall_zone'],
    width: 0.44,
    height: 0.44,
    depth: 0.12,
    biomes: ['school', 'hospital', 'office', 'hotel', 'backrooms', 'bunker', 'research'],
  },
  {
    kind: 'emergency_wall_cabinet',
    label: 'Emergency Equipment Cabinet',
    category: 'wall_mounted',
    preferredZones: ['wall_zone'],
    width: 0.64,
    height: 0.82,
    depth: 0.24,
    biomes: ['hospital', 'industrial', 'bunker', 'research', 'metro', 'warehouse', 'school'],
  },
];

export function buildSemanticFurnitureGroup(
  kind: SemanticFurnitureKind,
  mats: {
    wood: THREE.Material;
    metal: THREE.Material;
    accent: THREE.Material;
    fabric: THREE.Material;
    dark: THREE.Material;
    glass: THREE.Material;
  },
): { group: THREE.Group; width: number; height: number; depth: number } {
  const group = new THREE.Group();
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, ry = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.rotation.y = ry;
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };
  const cyl = (r: number, h: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    return m;
  };

  switch (kind) {
    case 'office_workstation': {
      box(1.5, 0.06, 0.78, 0, 0.74, -0.18, mats.wood);
      for (const lx of [-0.68, 0.68]) {
        for (const lz of [-0.5, 0.14]) {
          box(0.05, 0.72, 0.05, lx, 0.36, lz, mats.metal);
        }
      }
      box(0.52, 0.34, 0.06, 0, 1.02, -0.38, mats.dark);
      box(0.46, 0.28, 0.02, 0, 1.02, -0.34, mats.accent);
      box(0.14, 0.12, 0.12, 0, 0.81, -0.38, mats.metal);
      box(0.42, 0.025, 0.16, 0, 0.785, -0.1, mats.dark);
      cyl(0.24, 0.04, 0, 0.04, 0.42, mats.metal);
      cyl(0.035, 0.42, 0, 0.25, 0.42, mats.metal);
      box(0.48, 0.07, 0.46, 0, 0.48, 0.42, mats.fabric);
      box(0.46, 0.46, 0.06, 0, 0.74, 0.62, mats.fabric);
      cyl(0.14, 0.34, 0.56, 0.17, -0.1, mats.dark);
      return { group, width: 1.56, height: 1.24, depth: 1.32 };
    }

    case 'hospital_bedside': {
      box(1.06, 0.12, 2.02, -0.22, 0.46, 0, mats.metal);
      box(0.98, 0.22, 1.94, -0.22, 0.62, 0, mats.fabric);
      box(0.76, 0.12, 0.34, -0.22, 0.78, -0.74, mats.glass);
      box(1.08, 0.58, 0.08, -0.22, 0.75, -1.0, mats.metal);
      for (const lx of [-0.68, 0.24]) {
        for (const lz of [-0.92, 0.92]) {
          cyl(0.04, 0.42, lx, 0.21, lz, mats.metal);
        }
      }
      box(0.48, 0.66, 0.44, 0.62, 0.33, -0.68, mats.wood);
      cyl(0.08, 0.24, 0.62, 0.78, -0.68, mats.metal);
      cyl(0.14, 0.16, 0.62, 0.94, -0.68, mats.accent);
      cyl(0.02, 1.85, 0.64, 0.925, -0.15, mats.metal);
      cyl(0.18, 0.04, 0.64, 0.02, -0.15, mats.metal);
      box(0.14, 0.22, 0.06, 0.64, 1.65, -0.15, mats.glass);
      return { group, width: 1.72, height: 1.86, depth: 2.12 };
    }

    case 'hotel_reception': {
      box(2.1, 1.02, 0.76, 0, 0.51, 0, mats.wood);
      box(2.16, 0.07, 0.36, 0, 1.05, 0.22, mats.glass);
      box(0.46, 0.34, 0.08, -0.42, 1.05, -0.14, mats.dark);
      box(0.4, 0.26, 0.02, -0.42, 1.05, -0.09, mats.accent);
      cyl(0.06, 0.05, 0.55, 1.11, 0.22, mats.metal);
      box(0.32, 0.03, 0.24, 0.12, 1.1, 0.2, mats.fabric);
      return { group, width: 2.2, height: 1.24, depth: 0.88 };
    }

    case 'maintenance_bench': {
      box(1.85, 0.08, 0.78, 0, 0.88, 0, mats.wood);
      for (const lx of [-0.86, 0.86]) {
        for (const lz of [-0.34, 0.34]) {
          box(0.07, 0.86, 0.07, lx, 0.43, lz, mats.metal);
        }
      }
      box(1.76, 0.04, 0.68, 0, 0.24, 0, mats.metal);
      box(0.56, 0.32, 0.38, -0.35, 0.42, 0, mats.accent);
      box(0.42, 0.26, 0.34, 0.38, 0.39, 0, mats.dark);
      box(1.84, 0.72, 0.04, 0, 1.28, -0.37, mats.metal);
      for (let i = -3; i <= 3; i++) {
        box(0.05, 0.32, 0.03, i * 0.22, 1.3, -0.33, mats.dark);
      }
      box(0.22, 0.16, 0.18, 0.72, 1.0, 0.24, mats.dark);
      return { group, width: 1.9, height: 1.66, depth: 0.84 };
    }

    case 'dining_set': {
      box(1.38, 0.06, 0.84, 0, 0.75, 0, mats.wood);
      for (const lx of [-0.6, 0.6]) {
        for (const lz of [-0.34, 0.34]) {
          box(0.06, 0.74, 0.06, lx, 0.37, lz, mats.wood);
        }
      }
      for (const px of [-0.36, 0.36]) {
        cyl(0.14, 0.02, px, 0.79, 0.18, mats.glass);
        cyl(0.14, 0.02, px, 0.79, -0.18, mats.glass);
      }
      for (const cz of [-0.62, 0.62]) {
        box(0.44, 0.05, 0.42, 0, 0.46, cz, mats.wood);
        box(0.44, 0.48, 0.05, 0, 0.72, cz + (cz > 0 ? 0.19 : -0.19), mats.wood);
        for (const lx of [-0.18, 0.18]) {
          for (const lz of [-0.17, 0.17]) {
            box(0.04, 0.45, 0.04, lx, 0.225, cz + lz, mats.wood);
          }
        }
      }
      return { group, width: 1.44, height: 0.98, depth: 1.72 };
    }

    case 'supermarket_checkout': {
      box(2.15, 0.88, 0.84, 0, 0.44, 0, mats.metal);
      box(1.45, 0.03, 0.56, -0.25, 0.895, 0, mats.dark);
      box(0.38, 0.28, 0.32, 0.62, 1.02, -0.18, mats.dark);
      box(0.3, 0.18, 0.03, 0.62, 1.18, -0.04, mats.accent);
      cyl(0.03, 1.25, 0.88, 1.5, -0.28, mats.metal);
      box(0.28, 0.22, 0.06, 0.88, 2.08, -0.28, mats.accent);
      return { group, width: 2.22, height: 2.2, depth: 0.92 };
    }

    case 'broken_vending_machine': {
      // Heavy steel vending housing flush to wall
      box(1.0, 1.92, 0.74, 0, 0.96, 0, mats.dark);
      // Recessed display glass bay & cracked shelf rows
      box(0.66, 1.16, 0.04, -0.1, 1.18, 0.36, mats.glass);
      for (const sy of [0.82, 1.08, 1.34, 1.58]) {
        const tray = box(0.6, 0.03, 0.48, -0.1, sy, 0.08, mats.metal);
        if (sy === 1.08) tray.rotation.z = 0.09; // jammed tilted shelf
      }
      // Keypad & bill acceptor panel
      box(0.22, 0.56, 0.06, 0.34, 1.18, 0.36, mats.metal);
      box(0.14, 0.1, 0.03, 0.34, 1.36, 0.39, mats.accent);
      // Bottom dispense chute
      box(0.68, 0.24, 0.12, -0.1, 0.3, 0.34, mats.metal);
      return { group, width: 1.04, height: 1.96, depth: 0.78 };
    }

    case 'security_monitor_console': {
      // Industrial angled steel surveillance desk
      box(1.58, 0.78, 0.78, 0, 0.39, 0, mats.dark);
      box(1.6, 0.06, 0.82, 0, 0.8, 0, mats.metal);
      // Triple CRT security monitors in slight arc
      for (const [mx, ry] of [[-0.48, 0.18], [0, 0], [0.48, -0.18]] as const) {
        box(0.42, 0.36, 0.32, mx, 1.02, -0.14, mats.dark, ry);
        box(0.34, 0.26, 0.03, mx, 1.03, 0.02, mats.accent, ry);
      }
      // Control switchboard & tape deck
      box(0.92, 0.08, 0.26, 0, 0.86, 0.22, mats.metal);
      box(0.32, 0.12, 0.22, -0.56, 0.88, 0.2, mats.dark);
      return { group, width: 1.62, height: 1.38, depth: 0.84 };
    }

    case 'abandoned_workstation': {
      // Steel frame desk with papers, dead terminal & angled chair
      box(1.44, 0.05, 0.72, 0, 0.74, -0.1, mats.wood);
      for (const lx of [-0.66, 0.66]) {
        box(0.05, 0.72, 0.66, lx, 0.36, -0.1, mats.metal);
      }
      // Old beige/steel terminal + knocked-over file stack
      box(0.38, 0.32, 0.34, -0.34, 0.92, -0.22, mats.metal, 0.12);
      box(0.3, 0.22, 0.03, -0.32, 0.93, -0.05, mats.accent, 0.12);
      box(0.28, 0.08, 0.22, 0.26, 0.8, -0.06, mats.fabric, -0.24);
      box(0.24, 0.04, 0.18, 0.32, 0.86, -0.04, mats.glass, 0.31);
      // Slightly angled abandoned chair
      cyl(0.22, 0.04, 0.14, 0.04, 0.34, mats.metal);
      cyl(0.035, 0.4, 0.14, 0.24, 0.34, mats.metal);
      box(0.44, 0.06, 0.42, 0.14, 0.46, 0.34, mats.fabric, 0.35);
      return { group, width: 1.48, height: 1.18, depth: 0.94 };
    }

    case 'medical_iv_stand': {
      // 5-point caster base + vertical stainless pole + dual saline bags + monitor clamp
      cyl(0.26, 0.04, 0, 0.04, 0, mats.metal);
      cyl(0.022, 1.82, 0, 0.95, 0, mats.metal);
      box(0.34, 0.025, 0.025, 0, 1.84, 0, mats.metal);
      box(0.11, 0.22, 0.05, -0.12, 1.66, 0, mats.glass);
      box(0.11, 0.18, 0.05, 0.12, 1.68, 0, mats.glass);
      box(0.24, 0.16, 0.18, 0, 1.12, 0.08, mats.dark);
      box(0.18, 0.1, 0.02, 0, 1.12, 0.18, mats.accent);
      return { group, width: 0.56, height: 1.88, depth: 0.56 };
    }

    case 'empty_luggage_cluster': {
      // Tall upright hardshell suitcase + fallen open leather travel case
      box(0.48, 0.68, 0.24, -0.16, 0.34, -0.08, mats.fabric, 0.14);
      box(0.16, 0.06, 0.04, -0.16, 0.71, -0.08, mats.metal, 0.14);
      box(0.42, 0.18, 0.32, 0.2, 0.09, 0.12, mats.wood, -0.32);
      box(0.38, 0.04, 0.28, 0.22, 0.2, 0.06, mats.dark, -0.25);
      return { group, width: 0.86, height: 0.74, depth: 0.62 };
    }

    case 'maintenance_toolbox': {
      // Rolling steel mechanics chest + upper latched toolbox + cable spool
      box(0.72, 0.62, 0.46, 0, 0.31, 0, mats.accent);
      box(0.66, 0.03, 0.03, 0, 0.52, 0.24, mats.metal);
      box(0.66, 0.03, 0.03, 0, 0.36, 0.24, mats.metal);
      box(0.48, 0.24, 0.26, -0.08, 0.74, -0.04, mats.dark, 0.08);
      cyl(0.12, 0.14, 0.24, 0.69, 0.04, mats.metal);
      return { group, width: 0.78, height: 0.92, depth: 0.52 };
    }

    case 'broken_wall_clock': {
      // Circular wall-mounted institutional clock with stopped hands (mounted flush to wall)
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.06, 18), mats.metal);
      rim.rotation.x = Math.PI * 0.5;
      rim.position.set(0, 0, 0.04);
      group.add(rim);
      const face = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.02, 18), mats.glass);
      face.rotation.x = Math.PI * 0.5;
      face.position.set(0, 0, 0.07);
      group.add(face);
      // Frozen hands at 03:17
      box(0.11, 0.015, 0.015, 0.04, 0.02, 0.09, mats.dark, 0);
      box(0.015, 0.13, 0.015, -0.02, -0.04, 0.09, mats.dark, 0);
      return { group, width: 0.44, height: 0.44, depth: 0.12 };
    }

    case 'emergency_wall_cabinet': {
      // Wall-mounted steel safety/first-aid/extinguisher cabinet
      box(0.6, 0.78, 0.2, 0, 0, 0.1, mats.accent);
      box(0.46, 0.56, 0.03, 0, 0.03, 0.2, mats.glass);
      box(0.04, 0.18, 0.04, 0.25, 0, 0.21, mats.metal);
      // Internal silhouette canister
      cyl(0.075, 0.44, -0.05, -0.04, 0.1, mats.dark);
      return { group, width: 0.64, height: 0.82, depth: 0.24 };
    }
  }
}
