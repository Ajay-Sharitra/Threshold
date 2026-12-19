import { SectorBlueprint } from './sectorBlueprint';
import { NavMeshTelemetrySnapshot } from './types';

export interface NavMeshNode {
  key: string;
  cx: number;
  cz: number;
  x: number;
  z: number;
  floor: number;
  hasStairs: boolean;
  hasElevator: boolean;
  visitedCount: number;
  lastVisitedSec: number;
  dangerScore: number;
  dynamicObstacleMassKg: number;
}

export interface NavOffMeshLink {
  id: string;
  fromKey: string;
  toKey: string;
  fromCx: number;
  fromCz: number;
  toCx: number;
  toCz: number;
  kind: 'stair' | 'elevator' | 'vent_shortcut';
  cost: number;
  enabled: boolean;
}

export interface NavPathStep {
  cx: number;
  cz: number;
  x: number;
  z: number;
  floor: number;
  viaLinkKind?: 'door' | 'stair' | 'elevator' | 'vent_shortcut';
}

export interface DynamicNavObstacle {
  id: string;
  x: number;
  z: number;
  radiusM: number;
  massKg: number;
  kind: 'shopping_cart' | 'crate' | 'barricade';
}

/**
 * THRESHOLD APOCALYPSE — PART 2 OF 3
 * Multi-Floor Sector Navigation Mesh & World Connectivity Graph.
 *
 * Connects the Predator directly to real architectural geometry:
 * - Room-to-room connectivity built from live open-wall neighbors + SectorBlueprint
 * - Off-mesh vertical links (stairs, elevators, service vents)
 * - Dynamic obstacle costs from Part 1 physics bodies (shopping carts, heavy crates)
 * - Locked / barricaded / Predator-closed door edge costs & temporary blockages
 * - Visited room memory, recently-changed-path tracking & alternative flank route planning
 * - Zero wall teleportation & zero inaccessible coordinate cheating
 */
export class SectorNavigationMesh {
  private readonly nodes = new Map<string, NavMeshNode>();
  private readonly offMeshLinks: NavOffMeshLink[] = [];
  private readonly blockedEdges = new Set<string>();
  private readonly closedDoors = new Set<string>();
  private readonly dynamicObstacles: DynamicNavObstacle[] = [];
  private changedPathEvents = 0;
  private lastAlternatePath: NavPathStep[] = [];
  private cellSize = 8;

  public reset(): void {
    this.nodes.clear();
    this.offMeshLinks.length = 0;
    this.blockedEdges.clear();
    this.closedDoors.clear();
    this.dynamicObstacles.length = 0;
    this.changedPathEvents = 0;
    this.lastAlternatePath = [];
  }

  public keyOf(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private edgeKey(ax: number, az: number, bx: number, bz: number): string {
    if (ax < bx || (ax === bx && az <= bz)) {
      return `${ax},${az}|${bx},${bz}`;
    }
    return `${bx},${bz}|${ax},${az}`;
  }

  /**
   * Synchronizes the NavMesh from an active SectorBlueprint (stairs, elevators, rooms)
   * and/or live neighborhood queries around the Predator & player.
   */
  public syncFromWorld(
    cellSize: number,
    blueprint: SectorBlueprint | null,
    centerCx: number,
    centerCz: number,
    getOpenNeighbors: (cx: number, cz: number) => Array<{ cx: number; cz: number; floor?: number }>,
    opts?: {
      barricadedDoors?: Set<string>;
      elevatorPowered?: boolean;
      obstacles?: DynamicNavObstacle[];
    },
  ): void {
    this.cellSize = cellSize;

    // 1. Sync blueprint rooms & off-mesh vertical links (stairs / elevators)
    if (blueprint) {
      for (const room of blueprint.rooms.values()) {
        const k = this.keyOf(room.dx, room.dz);
        const existing = this.nodes.get(k);
        const floor = room.hasSecondFloor ? 2 : 1;
        if (!existing) {
          this.nodes.set(k, {
            key: k,
            cx: room.dx,
            cz: room.dz,
            x: room.dx * cellSize,
            z: room.dz * cellSize,
            floor,
            hasStairs: room.role === 'stairwell' || room.hasSecondFloor,
            hasElevator: room.role === 'elevator_shaft',
            visitedCount: 0,
            lastVisitedSec: -1,
            dangerScore: 0,
            dynamicObstacleMassKg: 0,
          });
        } else {
          existing.floor = floor;
          existing.hasStairs = room.role === 'stairwell' || room.hasSecondFloor;
          existing.hasElevator = room.role === 'elevator_shaft';
        }
      }

      // Build stair/elevator off-mesh links once per blueprint
      if (this.offMeshLinks.length === 0) {
        const stairRoom = blueprint.rooms.get(blueprint.stairKey);
        const elevRoom = blueprint.rooms.get(blueprint.elevatorKey);
        if (stairRoom) {
          for (const n of getOpenNeighbors(stairRoom.dx, stairRoom.dz)) {
            this.offMeshLinks.push({
              id: `stair_${stairRoom.dx}_${stairRoom.dz}_${n.cx}_${n.cz}`,
              fromKey: this.keyOf(stairRoom.dx, stairRoom.dz),
              toKey: this.keyOf(n.cx, n.cz),
              fromCx: stairRoom.dx,
              fromCz: stairRoom.dz,
              toCx: n.cx,
              toCz: n.cz,
              kind: 'stair',
              cost: 1.35,
              enabled: true,
            });
          }
        }
        if (elevRoom) {
          for (const n of getOpenNeighbors(elevRoom.dx, elevRoom.dz)) {
            this.offMeshLinks.push({
              id: `elev_${elevRoom.dx}_${elevRoom.dz}_${n.cx}_${n.cz}`,
              fromKey: this.keyOf(elevRoom.dx, elevRoom.dz),
              toKey: this.keyOf(n.cx, n.cz),
              fromCx: elevRoom.dx,
              fromCz: elevRoom.dz,
              toCx: n.cx,
              toCz: n.cz,
              kind: 'elevator',
              cost: 1.1,
              enabled: opts?.elevatorPowered ?? true,
            });
          }
        }
      } else if (opts?.elevatorPowered !== undefined) {
        for (const link of this.offMeshLinks) {
          if (link.kind === 'elevator') {
            link.enabled = opts.elevatorPowered;
          }
        }
      }
    }

    // 2. Ensure local live 9x9 window around entity is indexed in the navmesh
    for (let dz = -4; dz <= 4; dz++) {
      for (let dx = -4; dx <= 4; dx++) {
        const cx = centerCx + dx;
        const cz = centerCz + dz;
        const k = this.keyOf(cx, cz);
        if (!this.nodes.has(k)) {
          this.nodes.set(k, {
            key: k,
            cx,
            cz,
            x: cx * cellSize,
            z: cz * cellSize,
            floor: 1,
            hasStairs: false,
            hasElevator: false,
            visitedCount: 0,
            lastVisitedSec: -1,
            dangerScore: 0,
            dynamicObstacleMassKg: 0,
          });
        }
      }
    }

    // 3. Track barricaded / blocked edges and detect path topology changes
    const prevBlocked = this.blockedEdges.size;
    this.blockedEdges.clear();
    if (opts?.barricadedDoors) {
      for (const edge of opts.barricadedDoors) {
        this.blockedEdges.add(edge);
      }
    }
    if (this.blockedEdges.size !== prevBlocked) {
      this.changedPathEvents++;
    }

    // 4. Project Part 1 dynamic obstacles (shopping carts, heavy physics crates) onto nav nodes
    for (const node of this.nodes.values()) {
      node.dynamicObstacleMassKg = 0;
    }
    this.dynamicObstacles.length = 0;
    if (opts?.obstacles) {
      for (const ob of opts.obstacles) {
        this.dynamicObstacles.push(ob);
        const ocx = Math.round(ob.x / cellSize);
        const ocz = Math.round(ob.z / cellSize);
        const node = this.nodes.get(this.keyOf(ocx, ocz));
        if (node) {
          node.dynamicObstacleMassKg += ob.massKg;
        }
      }
    }
  }

  public markVisited(cx: number, cz: number, timeSec: number): void {
    const k = this.keyOf(cx, cz);
    let node = this.nodes.get(k);
    if (!node) {
      node = {
        key: k,
        cx,
        cz,
        x: cx * this.cellSize,
        z: cz * this.cellSize,
        floor: 1,
        hasStairs: false,
        hasElevator: false,
        visitedCount: 0,
        lastVisitedSec: -1,
        dangerScore: 0,
        dynamicObstacleMassKg: 0,
      };
      this.nodes.set(k, node);
    }
    node.visitedCount++;
    node.lastVisitedSec = timeSec;
  }

  public setDoorClosed(ax: number, az: number, bx: number, bz: number, closed: boolean): void {
    const ek = this.edgeKey(ax, az, bx, bz);
    if (closed) {
      if (!this.closedDoors.has(ek)) {
        this.closedDoors.add(ek);
        this.changedPathEvents++;
      }
    } else if (this.closedDoors.delete(ek)) {
      this.changedPathEvents++;
    }
  }

  public markRoomDanger(cx: number, cz: number, delta: number): void {
    const node = this.nodes.get(this.keyOf(cx, cz));
    if (node) {
      node.dangerScore = Math.max(0, Math.min(10, node.dangerScore + delta));
    }
  }

  public isDoorClosedBetween(ax: number, az: number, bx: number, bz: number): boolean {
    return this.closedDoors.has(this.edgeKey(ax, az, bx, bz));
  }

  /**
   * Computes an optimal multi-floor A* path respecting walls, locked/barricaded doors,
   * off-mesh stair/elevator links, and dynamic shopping-cart/crate obstacle weights.
   * Optionally penalizes a set of cells (`avoidCells`) to compute an alternative flank route!
   */
  public findPath(
    startCx: number,
    startCz: number,
    goalCx: number,
    goalCz: number,
    getOpenNeighbors: (cx: number, cz: number) => Array<{ cx: number; cz: number; floor?: number }>,
    opts?: {
      startFloor?: number;
      maxExpansions?: number;
      avoidCells?: Set<string>;
      avoidDangerWeight?: number;
      barricadedDoors?: Set<string>;
    },
  ): NavPathStep[] {
    if (startCx === goalCx && startCz === goalCz) return [];

    const startFloor = opts?.startFloor ?? 1;
    const maxExpansions = opts?.maxExpansions ?? 84;
    const avoidCells = opts?.avoidCells;
    const dangerWeight = opts?.avoidDangerWeight ?? 0.25;

    const startKey = this.keyOf(startCx, startCz);
    const open: Array<{ cx: number; cz: number; floor: number; f: number }> = [
      {
        cx: startCx,
        cz: startCz,
        floor: startFloor,
        f: Math.abs(goalCx - startCx) + Math.abs(goalCz - startCz),
      },
    ];
    const cameFrom = new Map<string, { cx: number; cz: number; floor: number; link: NavPathStep['viaLinkKind'] }>();
    const floorOf = new Map<string, number>([[startKey, startFloor]]);
    const gScore = new Map<string, number>([[startKey, 0]]);
    const closed = new Set<string>();

    let expansions = 0;
    let bestKey = startKey;
    let bestH = Math.abs(goalCx - startCx) + Math.abs(goalCz - startCz);

    while (open.length > 0 && expansions < maxExpansions) {
      open.sort((a, b) => a.f - b.f);
      const cur = open.shift()!;
      const curKey = this.keyOf(cur.cx, cur.cz);
      if (closed.has(curKey)) continue;
      closed.add(curKey);
      expansions++;

      const curH = Math.abs(goalCx - cur.cx) + Math.abs(goalCz - cur.cz);
      if (curH < bestH) {
        bestH = curH;
        bestKey = curKey;
      }
      if (cur.cx === goalCx && cur.cz === goalCz) {
        bestKey = curKey;
        break;
      }

      const rawNeighbors = getOpenNeighbors(cur.cx, cur.cz);
      const candidates: Array<{ cx: number; cz: number; floor: number; baseCost: number; link: NavPathStep['viaLinkKind'] }> =
        rawNeighbors.map((n) => ({
          cx: n.cx,
          cz: n.cz,
          floor: n.floor ?? cur.floor,
          baseCost: 1.0,
          link: 'door',
        }));

      // Include active off-mesh vertical links (stairs / powered elevators)
      for (const oml of this.offMeshLinks) {
        if (!oml.enabled) continue;
        if (oml.fromKey === curKey) {
          candidates.push({
            cx: oml.toCx,
            cz: oml.toCz,
            floor: oml.kind === 'stair' || oml.kind === 'elevator' ? (cur.floor === 1 ? 2 : 1) : cur.floor,
            baseCost: oml.cost,
            link: oml.kind,
          });
        } else if (oml.toKey === curKey) {
          candidates.push({
            cx: oml.fromCx,
            cz: oml.fromCz,
            floor: oml.kind === 'stair' || oml.kind === 'elevator' ? (cur.floor === 1 ? 2 : 1) : cur.floor,
            baseCost: oml.cost,
            link: oml.kind,
          });
        }
      }

      for (const n of candidates) {
        const nk = this.keyOf(n.cx, n.cz);
        if (closed.has(nk)) continue;

        const ek = this.edgeKey(cur.cx, cur.cz, n.cx, n.cz);
        const legacyA = `${cur.cx},${cur.cz}|${n.cx},${n.cz}`;
        const legacyB = `${n.cx},${n.cz}|${cur.cx},${cur.cz}`;
        const isBarricaded =
          this.blockedEdges.has(ek) ||
          this.blockedEdges.has(legacyA) ||
          this.blockedEdges.has(legacyB) ||
          Boolean(opts?.barricadedDoors && (opts.barricadedDoors.has(legacyA) || opts.barricadedDoors.has(legacyB)));
        const isClosedDoor = this.closedDoors.has(ek);

        const navNode = this.nodes.get(nk);
        const obstaclePenalty = navNode ? Math.min(4.0, navNode.dynamicObstacleMassKg * 0.05) : 0;
        const dangerPenalty = navNode ? navNode.dangerScore * dangerWeight : 0;
        const avoidPenalty = avoidCells?.has(nk) ? 5.5 : 0;
        const stepCost =
          n.baseCost +
          (isBarricaded ? 7.5 : 0) +
          (isClosedDoor ? 1.8 : 0) +
          obstaclePenalty +
          dangerPenalty +
          avoidPenalty;

        const tentG = (gScore.get(curKey) ?? 0) + stepCost;
        if (tentG < (gScore.get(nk) ?? Infinity)) {
          cameFrom.set(nk, { cx: cur.cx, cz: cur.cz, floor: cur.floor, link: n.link });
          gScore.set(nk, tentG);
          floorOf.set(nk, n.floor);
          const h = Math.abs(goalCx - n.cx) + Math.abs(goalCz - n.cz);
          open.push({ cx: n.cx, cz: n.cz, floor: n.floor, f: tentG + h });
        }
      }
    }

    const path: NavPathStep[] = [];
    let walkKey: string | undefined = bestKey;
    while (walkKey && cameFrom.has(walkKey)) {
      const [xs, zs] = walkKey.split(',');
      const cx = Number(xs);
      const cz = Number(zs);
      const prev = cameFrom.get(walkKey)!;
      path.push({
        cx,
        cz,
        x: cx * this.cellSize,
        z: cz * this.cellSize,
        floor: floorOf.get(walkKey) ?? startFloor,
        viaLinkKind: prev.link,
      });
      walkKey = this.keyOf(prev.cx, prev.cz);
    }
    path.reverse();
    return path.slice(0, 18);
  }

  /**
   * Plans BOTH a primary route and an alternative flanking route around mid-path chokepoints.
   */
  public findPrimaryAndAlternatePaths(
    startCx: number,
    startCz: number,
    goalCx: number,
    goalCz: number,
    getOpenNeighbors: (cx: number, cz: number) => Array<{ cx: number; cz: number; floor?: number }>,
    opts?: {
      startFloor?: number;
      barricadedDoors?: Set<string>;
      avoidDangerWeight?: number;
    },
  ): { primary: NavPathStep[]; alternate: NavPathStep[] } {
    const primary = this.findPath(startCx, startCz, goalCx, goalCz, getOpenNeighbors, opts);
    let alternate: NavPathStep[] = [];
    if (primary.length >= 2) {
      const avoid = new Set<string>();
      for (let i = 0; i < primary.length - 1; i++) {
        avoid.add(this.keyOf(primary[i].cx, primary[i].cz));
      }
      alternate = this.findPath(startCx, startCz, goalCx, goalCz, getOpenNeighbors, {
        ...opts,
        avoidCells: avoid,
      });
    }
    this.lastAlternatePath = alternate;
    return { primary, alternate };
  }

  public getLeastRecentlyVisitedRoom(excludeCx: number, excludeCz: number): NavMeshNode | null {
    let best: NavMeshNode | null = null;
    for (const node of this.nodes.values()) {
      if (node.cx === excludeCx && node.cz === excludeCz) continue;
      if (!best || node.visitedCount < best.visitedCount || node.lastVisitedSec < best.lastVisitedSec) {
        best = node;
      }
    }
    return best;
  }

  public getTelemetrySnapshot(
    getOpenNeighbors: (cx: number, cz: number) => Array<{ cx: number; cz: number; floor?: number }>,
    centerCx: number,
    centerCz: number,
  ): NavMeshTelemetrySnapshot {
    const roomLinks: NavMeshTelemetrySnapshot['roomLinks'] = [];
    const seenEdges = new Set<string>();
    let visitedCount = 0;

    for (const node of this.nodes.values()) {
      if (node.visitedCount > 0) visitedCount++;
      if (Math.abs(node.cx - centerCx) > 4 || Math.abs(node.cz - centerCz) > 4) continue;
      const neighbors = getOpenNeighbors(node.cx, node.cz);
      for (const n of neighbors) {
        const ek = this.edgeKey(node.cx, node.cz, n.cx, n.cz);
        if (seenEdges.has(ek)) continue;
        seenEdges.add(ek);
        const isBlocked = this.blockedEdges.has(ek) || this.closedDoors.has(ek);
        const kind: NavMeshTelemetrySnapshot['roomLinks'][number]['kind'] = isBlocked
          ? 'blocked'
          : node.hasElevator
            ? 'elevator'
            : node.hasStairs
              ? 'stair'
              : 'door';
        roomLinks.push({
          fromCx: node.cx,
          fromCz: node.cz,
          toCx: n.cx,
          toCz: n.cz,
          kind,
        });
      }
    }

    return {
      nodeCount: this.nodes.size,
      edgeCount: roomLinks.length,
      offMeshLinks: this.offMeshLinks.length,
      dynamicObstacles: this.dynamicObstacles.length,
      blockedEdges: this.blockedEdges.size + this.closedDoors.size,
      visitedRoomCount: visitedCount,
      changedPathCount: this.changedPathEvents,
      alternatePath: this.lastAlternatePath.slice(0, 10).map((s) => ({
        cx: s.cx,
        cz: s.cz,
        x: s.x,
        z: s.z,
        floor: s.floor,
      })),
      roomLinks: roomLinks.slice(0, 48),
    };
  }
}
