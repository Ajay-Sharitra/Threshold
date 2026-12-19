import * as THREE from 'three';
import { SeededRandom } from './prng';
import { BiomeType } from './types';

export interface ArchitecturalMaterialPack {
  wall: THREE.MeshStandardMaterial;
  wallSecondary: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  trim: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  metal: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  water?: THREE.MeshStandardMaterial;
}

export interface ArchitecturalMaterialRegistry {
  getPack: (biome: BiomeType) => ArchitecturalMaterialPack | null;
  pipeMetal: THREE.MeshStandardMaterial;
  ductGalvanized: THREE.MeshStandardMaterial;
  cableDark: THREE.MeshStandardMaterial;
  drainGrate: THREE.MeshStandardMaterial;
  crateIndustrial: THREE.MeshStandardMaterial;
  paperLore: THREE.MeshStandardMaterial;
  audioTape: THREE.MeshStandardMaterial;
  keypadPanel: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function createCanvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  return [c, ctx];
}

function heightToNormal(heightCanvas: HTMLCanvasElement, strength = 2.1): HTMLCanvasElement {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const [out, outCtx] = createCanvas(w, h);
  const dstImg = outCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dY = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const invLen = 1 / Math.sqrt(dX * dX + dY * dY + 1);
      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dX * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dY * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(dstImg, 0, 0);
  return out;
}

function bakeVerticalAO(ctx: CanvasRenderingContext2D, w: number, h: number, strength = 0.55): void {
  const top = ctx.createLinearGradient(0, 0, 0, h * 0.16);
  top.addColorStop(0, `rgba(8,10,12,${strength})`);
  top.addColorStop(1, 'rgba(8,10,12,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, w, h * 0.16);

  const bot = ctx.createLinearGradient(0, h * 0.78, 0, h);
  bot.addColorStop(0, 'rgba(8,10,12,0)');
  bot.addColorStop(1, `rgba(6,8,10,${strength + 0.12})`);
  ctx.fillStyle = bot;
  ctx.fillRect(0, h * 0.78, w, h * 0.22);
}

function addWeatheringStreaks(
  ctx: CanvasRenderingContext2D,
  rng: SeededRandom,
  size: number,
  color: string,
  count: number,
): void {
  for (let i = 0; i < count; i++) {
    const x = rng.next() * size;
    const w = 2 + rng.next() * 14;
    const g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, color);
    g.addColorStop(0.55, 'rgba(0,0,0,0)');
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, w, size);
  }
}

interface PackSpec {
  seed: number;
  wallBg: string;
  wallBand?: string;
  wallPattern: 'tile' | 'concrete' | 'damask' | 'bunker' | 'office' | 'rock' | 'plaster' | 'obsidian' | 'metro' | 'metal_panel';
  floorBg: string;
  floorPattern: 'linoleum' | 'concrete_rail' | 'terrazzo' | 'grate_steel' | 'carpet_hotel' | 'bunker_slab' | 'carpet_office' | 'wet_rock' | 'wood_apt' | 'fracture_grid';
  ceilBg: string;
  trimColor: number;
  accentColor: number;
  accentEmissive: number;
  metalColor: number;
  wallRoughness: number;
  floorRoughness: number;
  floorMetalness?: number;
  hasWater?: boolean;
  waterColor?: number;
}

const PACK_SPECS: Partial<Record<BiomeType, PackSpec>> = {
  hospital: {
    seed: 7101,
    wallBg: '#bfc9c4',
    wallBand: '#597a73',
    wallPattern: 'tile',
    floorBg: '#9aa7a1',
    floorPattern: 'linoleum',
    ceilBg: '#b8bfbc',
    trimColor: 0x3b4d4a,
    accentColor: 0x8be2d0,
    accentEmissive: 0x2f7d6e,
    metalColor: 0x9aa4a8,
    wallRoughness: 0.42,
    floorRoughness: 0.32,
  },
  metro: {
    seed: 7202,
    wallBg: '#949894',
    wallBand: '#b34729',
    wallPattern: 'metro',
    floorBg: '#4c5052',
    floorPattern: 'concrete_rail',
    ceilBg: '#373a3d',
    trimColor: 0x2b2f33,
    accentColor: 0xe6a12e,
    accentEmissive: 0x6b450b,
    metalColor: 0x5c6368,
    wallRoughness: 0.48,
    floorRoughness: 0.72,
  },
  airport: {
    seed: 7303,
    wallBg: '#c5cad0',
    wallBand: '#2e4a6b',
    wallPattern: 'metal_panel',
    floorBg: '#8d959e',
    floorPattern: 'terrazzo',
    ceilBg: '#464d56',
    trimColor: 0x263241,
    accentColor: 0x63b4ff,
    accentEmissive: 0x1d4b7a,
    metalColor: 0x8d99a6,
    wallRoughness: 0.52,
    floorRoughness: 0.24,
    floorMetalness: 0.14,
  },
  industrial: {
    seed: 7404,
    wallBg: '#5e564f',
    wallBand: '#b8761c',
    wallPattern: 'concrete',
    floorBg: '#3c3e40',
    floorPattern: 'grate_steel',
    ceilBg: '#2b2d30',
    trimColor: 0x423226,
    accentColor: 0xff8a24,
    accentEmissive: 0x7c3905,
    metalColor: 0x6e5340,
    wallRoughness: 0.84,
    floorRoughness: 0.54,
    floorMetalness: 0.45,
  },
  hotel: {
    seed: 7505,
    wallBg: '#693439',
    wallBand: '#3d241b',
    wallPattern: 'damask',
    floorBg: '#4f1e24',
    floorPattern: 'carpet_hotel',
    ceilBg: '#b8ae9c',
    trimColor: 0x3b2618,
    accentColor: 0xd9a84e,
    accentEmissive: 0x593d12,
    metalColor: 0xb8964e,
    wallRoughness: 0.74,
    floorRoughness: 0.92,
  },
  bunker: {
    seed: 7606,
    wallBg: '#565c57',
    wallBand: '#3b423c',
    wallPattern: 'bunker',
    floorBg: '#434744',
    floorPattern: 'bunker_slab',
    ceilBg: '#363a37',
    trimColor: 0x2b302c,
    accentColor: 0xd94e34,
    accentEmissive: 0x701e12,
    metalColor: 0x4b5450,
    wallRoughness: 0.88,
    floorRoughness: 0.78,
  },
  office: {
    seed: 7707,
    wallBg: '#b9b6ac',
    wallBand: '#727982',
    wallPattern: 'office',
    floorBg: '#58616b',
    floorPattern: 'carpet_office',
    ceilBg: '#c8c8c4',
    trimColor: 0x3c434a,
    accentColor: 0x99d9c2,
    accentEmissive: 0x2c6150,
    metalColor: 0x7a828a,
    wallRoughness: 0.78,
    floorRoughness: 0.94,
  },
  cavern: {
    seed: 7808,
    wallBg: '#3f3d3b',
    wallPattern: 'rock',
    floorBg: '#2e3133',
    floorPattern: 'wet_rock',
    ceilBg: '#272625',
    trimColor: 0x302e2c,
    accentColor: 0x5dc9d9,
    accentEmissive: 0x1c5966,
    metalColor: 0x4b4a48,
    wallRoughness: 0.92,
    floorRoughness: 0.38,
    hasWater: true,
    waterColor: 0x12323d,
  },
  apartments: {
    seed: 7909,
    wallBg: '#8c8a7e',
    wallBand: '#59635c',
    wallPattern: 'plaster',
    floorBg: '#69533e',
    floorPattern: 'wood_apt',
    ceilBg: '#9a988e',
    trimColor: 0x3e352c,
    accentColor: 0xdcb46b,
    accentEmissive: 0x573f14,
    metalColor: 0x5d6166,
    wallRoughness: 0.82,
    floorRoughness: 0.62,
  },
  fracture: {
    seed: 8010,
    wallBg: '#21222b',
    wallBand: '#463869',
    wallPattern: 'obsidian',
    floorBg: '#16171f',
    floorPattern: 'fracture_grid',
    ceilBg: '#14151c',
    trimColor: 0x352e4f,
    accentColor: 0xc27aff,
    accentEmissive: 0x5e289c,
    metalColor: 0x4e4866,
    wallRoughness: 0.34,
    floorRoughness: 0.22,
    floorMetalness: 0.35,
  },
  research: {
    seed: 8111,
    wallBg: '#c9d6dc',
    wallBand: '#2b5f70',
    wallPattern: 'metal_panel',
    floorBg: '#8f9ea6',
    floorPattern: 'linoleum',
    ceilBg: '#b8c4c9',
    trimColor: 0x233842,
    accentColor: 0x6ef0ff,
    accentEmissive: 0x167487,
    metalColor: 0x8fa3ad,
    wallRoughness: 0.34,
    floorRoughness: 0.28,
    floorMetalness: 0.16,
  },
  parking: {
    seed: 8212,
    wallBg: '#5e6163',
    wallBand: '#b8942e',
    wallPattern: 'concrete',
    floorBg: '#3e4144',
    floorPattern: 'concrete_rail',
    ceilBg: '#333638',
    trimColor: 0x2a2c2e,
    accentColor: 0xe8b861,
    accentEmissive: 0x735216,
    metalColor: 0x61666b,
    wallRoughness: 0.88,
    floorRoughness: 0.78,
  },
  water_treatment: {
    seed: 8313,
    wallBg: '#4c5f63',
    wallBand: '#2c7a78',
    wallPattern: 'concrete',
    floorBg: '#303b3e',
    floorPattern: 'grate_steel',
    ceilBg: '#242e30',
    trimColor: 0x1f3336,
    accentColor: 0x5ce0d8,
    accentEmissive: 0x166866,
    metalColor: 0x516b70,
    wallRoughness: 0.76,
    floorRoughness: 0.44,
    floorMetalness: 0.42,
    hasWater: true,
    waterColor: 0x0d343d,
  },
  warehouse: {
    seed: 8414,
    wallBg: '#665f56',
    wallBand: '#9c5221',
    wallPattern: 'metal_panel',
    floorBg: '#494743',
    floorPattern: 'bunker_slab',
    ceilBg: '#302e2c',
    trimColor: 0x3b2c1e,
    accentColor: 0xf29f4b,
    accentEmissive: 0x75400d,
    metalColor: 0x786756,
    wallRoughness: 0.78,
    floorRoughness: 0.68,
    floorMetalness: 0.18,
  },
  theme_park: {
    seed: 8515,
    wallBg: '#7a4f66',
    wallBand: '#c9a03c',
    wallPattern: 'damask',
    floorBg: '#45384a',
    floorPattern: 'terrazzo',
    ceilBg: '#271e2e',
    trimColor: 0x452236,
    accentColor: 0xff6ea8,
    accentEmissive: 0x851b4b,
    metalColor: 0xb08a52,
    wallRoughness: 0.66,
    floorRoughness: 0.48,
  },
};

export function createArchitecturalMaterials(maxAnisotropy: number): ArchitecturalMaterialRegistry {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const cache = new Map<BiomeType, ArchitecturalMaterialPack>();

  const makeTex = (canvas: HTMLCanvasElement, rx: number, ry: number, isColor: boolean, clampY = false) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = clampY ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.repeat.set(rx, ry);
    tex.anisotropy = aniso;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    textures.push(tex);
    return tex;
  };

  const buildPack = (spec: PackSpec): ArchitecturalMaterialPack => {
    const size = 256;
    const rng = new SeededRandom(spec.seed);

    // 1. WALL ALBEDO + HEIGHT -> NORMAL
    const [wC, wCtx] = createCanvas(size);
    const [wH, wHCtx] = createCanvas(size);
    wCtx.fillStyle = spec.wallBg;
    wCtx.fillRect(0, 0, size, size);
    wHCtx.fillStyle = '#808080';
    wHCtx.fillRect(0, 0, size, size);

    if (spec.wallPattern === 'tile' || spec.wallPattern === 'metro') {
      const tw = spec.wallPattern === 'metro' ? 32 : 24;
      const th = spec.wallPattern === 'metro' ? 16 : 24;
      for (let y = 0; y < size; y += th) {
        const offset = spec.wallPattern === 'metro' && ((y / th) | 0) % 2 === 1 ? tw * 0.5 : 0;
        for (let x = -tw; x < size + tw; x += tw) {
          const shade = (rng.next() - 0.5) * 16;
          wCtx.fillStyle = shade > 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
          wCtx.fillRect(x + offset + 1, y + 1, tw - 2, th - 2);
          wHCtx.fillStyle = '#9c9c9c';
          wHCtx.fillRect(x + offset + 2, y + 2, tw - 4, th - 4);
        }
      }
      wCtx.strokeStyle = 'rgba(24,30,28,0.45)';
      wCtx.lineWidth = 1.5;
      for (let y = 0; y <= size; y += th) {
        wCtx.beginPath(); wCtx.moveTo(0, y); wCtx.lineTo(size, y); wCtx.stroke();
      }
      if (spec.wallBand) {
        wCtx.fillStyle = spec.wallBand;
        wCtx.fillRect(0, size * 0.58, size, spec.wallPattern === 'metro' ? 24 : size * 0.42);
      }
    } else if (spec.wallPattern === 'damask') {
      wCtx.strokeStyle = 'rgba(210,170,92,0.16)';
      wCtx.lineWidth = 2;
      for (let x = 0; x < size; x += 32) {
        wCtx.fillStyle = 'rgba(0,0,0,0.12)';
        wCtx.fillRect(x, 0, 14, size);
        for (let y = 16; y < size; y += 48) {
          wCtx.beginPath();
          wCtx.moveTo(x + 16, y - 12);
          wCtx.lineTo(x + 24, y);
          wCtx.lineTo(x + 16, y + 12);
          wCtx.lineTo(x + 8, y);
          wCtx.closePath();
          wCtx.stroke();
        }
      }
      if (spec.wallBand) {
        wCtx.fillStyle = spec.wallBand;
        wCtx.fillRect(0, size * 0.68, size, size * 0.32);
        wCtx.fillStyle = '#a48446';
        wCtx.fillRect(0, size * 0.67, size, 5);
      }
    } else if (spec.wallPattern === 'bunker' || spec.wallPattern === 'concrete' || spec.wallPattern === 'metal_panel') {
      const panel = spec.wallPattern === 'metal_panel' ? 64 : 85;
      for (let i = 0; i < 600; i++) {
        const px = rng.next() * size;
        const py = rng.next() * size;
        const r = 1 + rng.next() * 7;
        wCtx.fillStyle = rng.next() > 0.5 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.04)';
        wCtx.fillRect(px, py, r, r);
        wHCtx.fillStyle = rng.next() > 0.5 ? '#686868' : '#959595';
        wHCtx.fillRect(px, py, 3, 3);
      }
      wCtx.strokeStyle = 'rgba(15,18,20,0.48)';
      wCtx.lineWidth = 2;
      for (let p = 0; p < size; p += panel) {
        wCtx.beginPath(); wCtx.moveTo(p, 0); wCtx.lineTo(p, size); wCtx.stroke();
        wCtx.beginPath(); wCtx.moveTo(0, p); wCtx.lineTo(size, p); wCtx.stroke();
      }
      if (spec.wallBand) {
        wCtx.fillStyle = spec.wallBand;
        wCtx.fillRect(0, size * 0.62, size, 16);
      }
    } else if (spec.wallPattern === 'rock') {
      for (let i = 0; i < 900; i++) {
        const px = rng.next() * size;
        const py = rng.next() * size;
        const rw = 4 + rng.next() * 20;
        const rh = 3 + rng.next() * 14;
        const dark = rng.next() > 0.45;
        wCtx.fillStyle = dark ? 'rgba(12,14,16,0.22)' : 'rgba(130,136,142,0.12)';
        wCtx.fillRect(px, py, rw, rh);
        wHCtx.fillStyle = dark ? '#454545' : '#b8b8b8';
        wHCtx.fillRect(px, py, rw, rh);
      }
    } else if (spec.wallPattern === 'obsidian') {
      wCtx.strokeStyle = 'rgba(162,112,255,0.24)';
      wCtx.lineWidth = 1.5;
      for (let i = 0; i < size; i += 32) {
        wCtx.beginPath(); wCtx.moveTo(i, 0); wCtx.lineTo(i, size); wCtx.stroke();
        wCtx.beginPath(); wCtx.moveTo(0, i); wCtx.lineTo(size, i); wCtx.stroke();
        wHCtx.fillStyle = '#383838';
        wHCtx.fillRect(i, 0, 2, size);
      }
      for (let i = 0; i < 6; i++) {
        const y = rng.next() * size;
        wCtx.fillStyle = 'rgba(194,122,255,0.16)';
        wCtx.fillRect(0, y, size, 3);
      }
    } else {
      // office / plaster
      for (let i = 0; i < 700; i++) {
        const px = rng.next() * size;
        const py = rng.next() * size;
        wCtx.fillStyle = rng.next() > 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
        wCtx.fillRect(px, py, 3, 3);
      }
      if (spec.wallBand) {
        wCtx.fillStyle = spec.wallBand;
        wCtx.fillRect(0, size * 0.65, size, size * 0.35);
      }
    }

    addWeatheringStreaks(wCtx, rng, size, 'rgba(18,16,14,0.22)', 16);
    bakeVerticalAO(wCtx, size, size, 0.52);

    const wallMap = makeTex(wC, 1.5, 1.0, true, true);
    const wallNorm = makeTex(heightToNormal(wH, 2.2), 1.5, 1.0, false, true);
    const wall = new THREE.MeshStandardMaterial({
      map: wallMap,
      normalMap: wallNorm,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: spec.wallRoughness,
      metalness: spec.wallPattern === 'metal_panel' ? 0.25 : 0.06,
    });

    const wallSecondary = new THREE.MeshStandardMaterial({
      map: wallMap,
      normalMap: wallNorm,
      normalScale: new THREE.Vector2(0.85, 0.85),
      color: new THREE.Color(0xd2d6d8),
      roughness: Math.min(0.95, spec.wallRoughness + 0.12),
      metalness: 0.08,
    });

    // 2. FLOOR ALBEDO + HEIGHT -> NORMAL
    const [fC, fCtx] = createCanvas(size);
    const [fH, fHCtx] = createCanvas(size);
    fCtx.fillStyle = spec.floorBg;
    fCtx.fillRect(0, 0, size, size);
    fHCtx.fillStyle = '#808080';
    fHCtx.fillRect(0, 0, size, size);

    if (spec.floorPattern === 'linoleum' || spec.floorPattern === 'bunker_slab' || spec.floorPattern === 'terrazzo') {
      const step = spec.floorPattern === 'bunker_slab' ? 64 : 32;
      for (let y = 0; y < size; y += step) {
        for (let x = 0; x < size; x += step) {
          const alt = (((x / step) | 0) + ((y / step) | 0)) % 2 === 0;
          fCtx.fillStyle = alt ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.06)';
          fCtx.fillRect(x + 1, y + 1, step - 2, step - 2);
          fHCtx.fillStyle = alt ? '#8d8d8d' : '#7a7a7a';
          fHCtx.fillRect(x + 1, y + 1, step - 2, step - 2);
        }
      }
      if (spec.floorPattern === 'terrazzo') {
        for (let i = 0; i < 420; i++) {
          fCtx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(20,28,38,0.18)';
          fCtx.fillRect(rng.next() * size, rng.next() * size, 3, 3);
        }
      }
    } else if (spec.floorPattern === 'grate_steel') {
      fCtx.strokeStyle = 'rgba(0,0,0,0.65)';
      fCtx.lineWidth = 3;
      for (let p = 0; p < size; p += 16) {
        fCtx.beginPath(); fCtx.moveTo(p, 0); fCtx.lineTo(p, size); fCtx.stroke();
        fCtx.beginPath(); fCtx.moveTo(0, p); fCtx.lineTo(size, p); fCtx.stroke();
        fHCtx.fillStyle = '#303030';
        fHCtx.fillRect(p, 0, 3, size);
        fHCtx.fillRect(0, p, size, 3);
      }
    } else if (spec.floorPattern === 'carpet_hotel' || spec.floorPattern === 'carpet_office') {
      for (let i = 0; i < 1800; i++) {
        fCtx.fillStyle = rng.next() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
        fCtx.fillRect(rng.next() * size, rng.next() * size, 2, 2);
      }
      if (spec.floorPattern === 'carpet_hotel') {
        fCtx.strokeStyle = 'rgba(218,170,76,0.22)';
        fCtx.lineWidth = 2;
        for (let y = 0; y < size; y += 32) {
          for (let x = 0; x < size; x += 32) {
            fCtx.strokeRect(x + 4, y + 4, 24, 24);
          }
        }
      }
    } else if (spec.floorPattern === 'wood_apt') {
      for (let y = 0; y < size; y += 16) {
        fCtx.fillStyle = y % 32 === 0 ? 'rgba(0,0,0,0.1)' : 'rgba(255,255,255,0.05)';
        fCtx.fillRect(0, y, size, 15);
        fCtx.fillStyle = 'rgba(18,12,8,0.5)';
        fCtx.fillRect(0, y + 15, size, 1);
      }
    } else if (spec.floorPattern === 'fracture_grid') {
      fCtx.strokeStyle = 'rgba(180,120,255,0.34)';
      fCtx.lineWidth = 1.5;
      for (let p = 0; p < size; p += 32) {
        fCtx.beginPath(); fCtx.moveTo(p, 0); fCtx.lineTo(p, size); fCtx.stroke();
        fCtx.beginPath(); fCtx.moveTo(0, p); fCtx.lineTo(size, p); fCtx.stroke();
      }
    } else {
      // concrete_rail / wet_rock
      for (let i = 0; i < 900; i++) {
        const px = rng.next() * size;
        const py = rng.next() * size;
        const d = 2 + rng.next() * 10;
        fCtx.fillStyle = rng.next() > 0.45 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.06)';
        fCtx.fillRect(px, py, d, d);
        fHCtx.fillStyle = rng.next() > 0.5 ? '#555555' : '#aaaaaa';
        fHCtx.fillRect(px, py, d, d);
      }
      if (spec.floorPattern === 'concrete_rail') {
        // Yellow platform safety tactile strip along one edge
        fCtx.fillStyle = '#c89b2b';
        fCtx.fillRect(0, size - 24, size, 14);
      }
    }

    const floorMap = makeTex(fC, 2, 2, true);
    const floorNorm = makeTex(heightToNormal(fH, 1.9), 2, 2, false);
    const floor = new THREE.MeshStandardMaterial({
      map: floorMap,
      normalMap: floorNorm,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: spec.floorRoughness,
      metalness: spec.floorMetalness ?? 0.08,
    });

    // 3. CEILING
    const [cC, cCtx] = createCanvas(128);
    cCtx.fillStyle = spec.ceilBg;
    cCtx.fillRect(0, 0, 128, 128);
    cCtx.strokeStyle = 'rgba(0,0,0,0.35)';
    cCtx.lineWidth = 2;
    cCtx.strokeRect(2, 2, 60, 60);
    cCtx.strokeRect(66, 2, 60, 60);
    cCtx.strokeRect(2, 66, 60, 60);
    cCtx.strokeRect(66, 66, 60, 60);
    const ceilMap = makeTex(cC, 2, 2, true);
    const ceiling = new THREE.MeshStandardMaterial({
      map: ceilMap,
      roughness: 0.88,
      metalness: 0.06,
    });

    const trim = new THREE.MeshStandardMaterial({
      color: spec.trimColor,
      roughness: 0.65,
      metalness: 0.18,
    });

    const accent = new THREE.MeshStandardMaterial({
      color: spec.accentColor,
      emissive: spec.accentEmissive,
      emissiveIntensity: 1.05,
      roughness: 0.35,
      metalness: 0.25,
    });

    const metal = new THREE.MeshStandardMaterial({
      color: spec.metalColor,
      roughness: 0.42,
      metalness: 0.72,
    });

    const glass = new THREE.MeshPhysicalMaterial({
      color: 0xaec8d6,
      roughness: 0.12,
      metalness: 0.05,
      transmission: 0.45,
      transparent: true,
      opacity: 0.46,
    });

    let water: THREE.MeshStandardMaterial | undefined;
    if (spec.hasWater) {
      water = new THREE.MeshStandardMaterial({
        color: spec.waterColor ?? 0x10303b,
        roughness: 0.12,
        metalness: 0.28,
        transparent: true,
        opacity: 0.82,
      });
      materials.push(water);
    }

    materials.push(wall, wallSecondary, floor, ceiling, trim, accent, metal, glass);
    return { wall, wallSecondary, floor, ceiling, trim, accent, metal, glass, water };
  };

  // Shared Architectural Detail Kit Materials
  const pipeMetal = new THREE.MeshStandardMaterial({ color: 0x4d5357, roughness: 0.48, metalness: 0.72 });
  const ductGalvanized = new THREE.MeshStandardMaterial({ color: 0x7a8288, roughness: 0.44, metalness: 0.66 });
  const cableDark = new THREE.MeshStandardMaterial({ color: 0x1e2024, roughness: 0.85, metalness: 0.1 });
  const drainGrate = new THREE.MeshStandardMaterial({ color: 0x2b2e30, roughness: 0.52, metalness: 0.78 });
  const crateIndustrial = new THREE.MeshStandardMaterial({ color: 0x7c6244, roughness: 0.82, metalness: 0.12 });
  const paperLore = new THREE.MeshStandardMaterial({
    color: 0xe6dec8,
    emissive: 0x3b3525,
    emissiveIntensity: 0.35,
    roughness: 0.88,
  });
  const audioTape = new THREE.MeshStandardMaterial({
    color: 0x2a2e38,
    emissive: 0x1b4f5c,
    emissiveIntensity: 0.55,
    roughness: 0.45,
    metalness: 0.35,
  });
  const keypadPanel = new THREE.MeshStandardMaterial({
    color: 0x20272e,
    emissive: 0x22a66f,
    emissiveIntensity: 0.72,
    roughness: 0.36,
    metalness: 0.55,
  });

  materials.push(
    pipeMetal,
    ductGalvanized,
    cableDark,
    drainGrate,
    crateIndustrial,
    paperLore,
    audioTape,
    keypadPanel,
  );

  return {
    getPack: (biome: BiomeType) => {
      const existing = cache.get(biome);
      if (existing) return existing;
      const spec = PACK_SPECS[biome];
      if (!spec) return null;
      const pack = buildPack(spec);
      cache.set(biome, pack);
      return pack;
    },
    pipeMetal,
    ductGalvanized,
    cableDark,
    drainGrate,
    crateIndustrial,
    paperLore,
    audioTape,
    keypadPanel,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
      cache.clear();
    },
  };
}
