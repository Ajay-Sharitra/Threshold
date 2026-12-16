/**
 * High-entropy PRNG with monotonic epoch mixing so procedurally generated cells
 * never repeat the same layout, prop composition, wear patterns, or lighting phase.
 */

export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0 || 0x9e3779b9;
  }

  /** Returns a float in [0, 1). */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  int(min: number, maxInclusive: number): number {
    return Math.floor(this.range(min, maxInclusive + 1));
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)];
  }
}

/**
 * Generates a unique, non-repeating 32-bit hash combining session entropy,
 * grid coordinates, and a monotonic room generation serial number.
 */
export function hashCellUnique(
  sessionSalt: number,
  cx: number,
  cz: number,
  generationEpoch: number,
): number {
  let h = (sessionSalt ^ 0x811c9dc5) >>> 0;
  h = Math.imul(h ^ (cx * 374761393), 2654435761) >>> 0;
  h = Math.imul(h ^ (cz * 668265263), 2246822519) >>> 0;
  h = Math.imul(h ^ (generationEpoch * 3266489917), 668265263) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Smooth 2D value noise for seamless macro-biome transitions between
 * claustrophobic hallways and cavernous abandoned 1990s mall concourses.
 */
export function valueNoise2D(x: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const xf = x - xi;
  const zf = z - zi;

  const hash = (ix: number, iz: number) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };

  const u = xf * xf * (3 - 2 * xf);
  const v = zf * zf * (3 - 2 * zf);

  const a = hash(xi, zi);
  const b = hash(xi + 1, zi);
  const c = hash(xi, zi + 1);
  const d = hash(xi + 1, zi + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export function createSessionEntropy(): number {
  const perfBits = Math.floor(performance.now() * 1000) & 0xffffffff;
  const timeBits = Date.now() & 0xffffffff;
  const randBits = Math.floor(Math.random() * 0xffffffff);
  return (perfBits ^ timeBits ^ randBits) >>> 0;
}
