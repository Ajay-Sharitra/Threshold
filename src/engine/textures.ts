import * as THREE from 'three';
import { SeededRandom } from './prng';
import { SynthesizedLevelBlueprint } from './types';

// Shared PSX projected-vertex grid. Updated by LiminalEngine on resize so
// geometry snapping and framebuffer pixel sampling use the same virtual resolution.
const PSX_VERTEX_RESOLUTION = new THREE.Vector2(426, 240);

export function setPSXRenderResolution(width: number, height: number): void {
  const safeWidth = Math.max(1, Number.isFinite(width) ? width : 16 / 9);
  const safeHeight = Math.max(1, Number.isFinite(height) ? height : 1);
  const virtualHeight = 240;
  const virtualWidth = Math.max(160, Math.round(virtualHeight * (safeWidth / safeHeight)));
  PSX_VERTEX_RESOLUTION.set(virtualWidth, virtualHeight);
}

 
const PSX_PATCHED_MATERIALS = new WeakSet<THREE.Material>();
const PSX_HOOKED_OBJECTS = new WeakSet<THREE.Object3D>();

function setPointSampled(texture: THREE.Texture | null | undefined): void {
  if (!texture) return;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = 1;
  texture.needsUpdate = true;
}

/** Apply the shared PSX material contract to authored and dynamically spawned meshes. */
export function applyPSXMaterial(material: THREE.Material): void {
  if (PSX_PATCHED_MATERIALS.has(material)) return;

  const textureSlots = material as unknown as {
    map?: THREE.Texture | null;
    alphaMap?: THREE.Texture | null;
    emissiveMap?: THREE.Texture | null;
    lightMap?: THREE.Texture | null;
    aoMap?: THREE.Texture | null;
    bumpMap?: THREE.Texture | null;
    displacementMap?: THREE.Texture | null;
    normalMap?: THREE.Texture | null;
    roughnessMap?: THREE.Texture | null;
    metalnessMap?: THREE.Texture | null;
  };
  for (const texture of [
    textureSlots.map, textureSlots.alphaMap, textureSlots.emissiveMap,
    textureSlots.lightMap, textureSlots.aoMap, textureSlots.bumpMap,
    textureSlots.displacementMap, textureSlots.normalMap, textureSlots.roughnessMap,
    textureSlots.metalnessMap,
  ]) setPointSampled(texture);

  const standard = material as unknown as THREE.MeshStandardMaterial;
  if (standard.isMeshStandardMaterial) {
    // Transparent water and glass retain their optical response, but use the
    // same point-sampled textures and snapped polygon positions as opaque meshes.
    if (!standard.transparent) {
      standard.flatShading = true;
      standard.roughness = 1;
      standard.metalness = 0;
      standard.envMapIntensity = 0;
      standard.normalMap = null;
      standard.roughnessMap = null;
      standard.metalnessMap = null;
    }

    const previousOnBeforeCompile = standard.onBeforeCompile.bind(standard);
    standard.onBeforeCompile = (shader, renderer) => {
      previousOnBeforeCompile(shader, renderer);
      if (shader.vertexShader.includes('uThresholdPSXResolution')) return;
      shader.uniforms.uThresholdPSXResolution = { value: PSX_VERTEX_RESOLUTION };
      shader.vertexShader = 'uniform vec2 uThresholdPSXResolution;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        [
          '#include <project_vertex>',
          'vec2 thresholdNdc = gl_Position.xy / max(abs(gl_Position.w), 0.00001) * sign(gl_Position.w);',
          'vec2 thresholdGrid = max(uThresholdPSXResolution, vec2(160.0, 120.0));',
          'thresholdNdc = floor(thresholdNdc * thresholdGrid * 0.5 + 0.5) / (thresholdGrid * 0.5);',
          'gl_Position.xy = thresholdNdc * gl_Position.w;',
        ].join('\n'),
      );
    };
    const previousProgramCacheKey = standard.customProgramCacheKey.bind(standard);
    standard.customProgramCacheKey = () =>
      previousProgramCacheKey() + '|threshold-psx-vertex-snap-v1';
    standard.needsUpdate = true;
  }

  PSX_PATCHED_MATERIALS.add(material);
}

/**
 * Installs add-hooks through the live scene graph. Newly generated cells, props,
 * anomalies, cart cargo and lighting objects receive PSX treatment at insertion
 * time instead of requiring an expensive full-scene scan every frame.
 */
export function applyPSXObject3D(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!PSX_HOOKED_OBJECTS.has(node)) {
      PSX_HOOKED_OBJECTS.add(node);
      const originalAdd = node.add;
      node.add = function (this: THREE.Object3D, ...objects: THREE.Object3D[]) {
        const result = originalAdd.apply(this, objects);
        for (const child of objects) applyPSXObject3D(child);
        return result;
      } as typeof node.add;
    }

    const mesh = node as THREE.Mesh;
    if (mesh.isMesh) {
      const assigned = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of assigned) applyPSXMaterial(material);
    }
  });
}

export interface SynthesizedMaterialPack {
  wall: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  ceiling: THREE.MeshStandardMaterial;
  accent: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export interface MaterialLibrary {
  // Backrooms
  hallwayWall: THREE.MeshStandardMaterial;
  hallwayWallStained: THREE.MeshStandardMaterial;
  hallwayPillar: THREE.MeshStandardMaterial;
  hallwayCarpet: THREE.MeshStandardMaterial;
  acousticCeiling: THREE.MeshStandardMaterial;
  baseboard: THREE.MeshStandardMaterial;
  wetPuddle: THREE.MeshPhysicalMaterial;
  aoContactShadow: THREE.MeshBasicMaterial;

  // Multi-floor Mall
  mallTerrazzo: THREE.MeshStandardMaterial;
  mallFascia: THREE.MeshStandardMaterial;
  mallWallPlaster: THREE.MeshStandardMaterial;
  mallAccentTeal: THREE.MeshStandardMaterial;
  mallAccentRose: THREE.MeshStandardMaterial;
  mallColumn: THREE.MeshStandardMaterial;
  mallCeilingVault: THREE.MeshStandardMaterial;
  skylightGlass: THREE.MeshStandardMaterial;
  fountainWater: THREE.MeshStandardMaterial;
  escalatorStep: THREE.MeshStandardMaterial;

  // Poolrooms
  poolTileWhite: THREE.MeshStandardMaterial;
  poolTileAqua: THREE.MeshStandardMaterial;
  poolWaterSurface: THREE.MeshStandardMaterial;
  poolWaterDark: THREE.MeshStandardMaterial;
  poolWaterRippleOverlay: THREE.MeshStandardMaterial;

  // Abandoned Night School
  schoolLinoleum: THREE.MeshStandardMaterial;
  schoolWall: THREE.MeshStandardMaterial;
  lockerMetal: THREE.MeshStandardMaterial;
  chalkboardNormal: THREE.MeshStandardMaterial;
  chalkboardCorrupted: THREE.MeshStandardMaterial;
  schoolClockFace: THREE.MeshStandardMaterial;
  schoolBulletin: THREE.MeshStandardMaterial;

  // Endless Parking Garage
  parkingConcreteFloor: THREE.MeshStandardMaterial;
  parkingConcreteWall: THREE.MeshStandardMaterial;
  parkingPillar: THREE.MeshStandardMaterial;
  hazardStripe: THREE.MeshStandardMaterial;

  // Endless Domestic House
  houseWallpaper: THREE.MeshStandardMaterial;
  houseBedroomWall: THREE.MeshStandardMaterial;
  houseWoodFloor: THREE.MeshStandardMaterial;
  houseKitchenFloor: THREE.MeshStandardMaterial;
  houseCeiling: THREE.MeshStandardMaterial;
  houseRug: THREE.MeshStandardMaterial;
  houseTrimWhite: THREE.MeshStandardMaterial;
  houseFabricSofa: THREE.MeshStandardMaterial;
  houseBedSheet: THREE.MeshStandardMaterial;
  housePillow: THREE.MeshStandardMaterial;
  houseCountertop: THREE.MeshStandardMaterial;
  houseCabinetWood: THREE.MeshStandardMaterial;
  houseApplianceWhite: THREE.MeshStandardMaterial;
  houseCurtain: THREE.MeshStandardMaterial;
  housePainting: THREE.MeshStandardMaterial;
  houseNightSky: THREE.MeshBasicMaterial;
  crtStaticScreen: THREE.MeshStandardMaterial;

  // Reference Gas-Mask Restraint Monster PBR Materials
  monsterSuit: THREE.MeshStandardMaterial;
  monsterHood: THREE.MeshStandardMaterial;
  monsterRustedSteel: THREE.MeshStandardMaterial;
  monsterChromeBuckle: THREE.MeshStandardMaterial;
  monsterGoggleLens: THREE.MeshPhysicalMaterial;
  monsterHose: THREE.MeshStandardMaterial;

  // Shared & Horror Corruption
  doorWoodPanel: THREE.MeshStandardMaterial;
  brassHardware: THREE.MeshStandardMaterial;
  storefrontShutter: THREE.MeshStandardMaterial;
  storefrontGlass: THREE.MeshPhysicalMaterial;
  darkInterior: THREE.MeshStandardMaterial;
  brushedAluminum: THREE.MeshStandardMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  warmWood: THREE.MeshStandardMaterial;
  soil: THREE.MeshStandardMaterial;
  palmLeaf: THREE.MeshStandardMaterial;
  exitSignRed: THREE.MeshStandardMaterial;
  exitSignGreen: THREE.MeshStandardMaterial;
  directoryMap: THREE.MeshStandardMaterial;
  directoryCorrupted: THREE.MeshStandardMaterial;
  vendingFront: THREE.MeshStandardMaterial;
  cautionYellow: THREE.MeshStandardMaterial;
  neonSigns: THREE.MeshStandardMaterial[];
  corruptedSigns: THREE.MeshStandardMaterial[];
  mannequinPorcelain: THREE.MeshStandardMaterial;
  fluorescentTubeOff: THREE.MeshStandardMaterial;
  shadowEntity: THREE.MeshStandardMaterial;
  crimsonBeacon: THREE.MeshStandardMaterial;

  // Reference-Faithful New Level Materials (21-Image Pack)
  backroomsRedCarpet: THREE.MeshStandardMaterial;
  backroomsGrayCarpet: THREE.MeshStandardMaterial;
  poolBrickCream: THREE.MeshStandardMaterial;
  poolMosaicGreen: THREE.MeshStandardMaterial;
  schoolOrangeStripeWall: THREE.MeshStandardMaterial;
  schoolLockerOrange: THREE.MeshStandardMaterial;
  schoolTerrazzoRose: THREE.MeshStandardMaterial;
  schoolLabSign: THREE.MeshStandardMaterial;
  schoolYellowTable: THREE.MeshStandardMaterial;
  schoolCurtainStriped: THREE.MeshStandardMaterial;
  arcadeSwirlCarpet: THREE.MeshStandardMaterial;
  arcadeCheckerCeiling: THREE.MeshStandardMaterial;
  arcadeTwoToneWall: THREE.MeshStandardMaterial;
  arcadeStarDoorway: THREE.MeshStandardMaterial;
  arcadeStarCarpet: THREE.MeshStandardMaterial;
  arcadeTerracotta: THREE.MeshStandardMaterial;
  libraryCarpet: THREE.MeshStandardMaterial;
  libraryBookshelf: THREE.MeshStandardMaterial;
  libraryEndHeader: THREE.MeshStandardMaterial;
  libraryGreenPillar: THREE.MeshStandardMaterial;
  libraryOrangeChair: THREE.MeshStandardMaterial;
  playroomTurf: THREE.MeshStandardMaterial;
  playroomBlueRiver: THREE.MeshStandardMaterial;
  playroomSkyMural: THREE.MeshStandardMaterial;
  playroomWoodBark: THREE.MeshStandardMaterial;
  playroomPurpleSlide: THREE.MeshStandardMaterial;
  supermarketTileFloor: THREE.MeshStandardMaterial;
  supermarketWall: THREE.MeshStandardMaterial;
  supermarketBlueCarpet: THREE.MeshStandardMaterial;
  emeraldGlossFloor: THREE.MeshStandardMaterial;
  emeraldDarkWall: THREE.MeshStandardMaterial;
  emeraldBaseboardLight: THREE.MeshStandardMaterial;
  glassBlockRainbow: THREE.MeshStandardMaterial;
  mallSnowDrift: THREE.MeshStandardMaterial;
  nameGraffitiMat: THREE.MeshBasicMaterial;
  intakeTerminalScreen: THREE.MeshStandardMaterial;

  stampPlayerIdentity: (name: string | null, city: string) => void;
  stampCustomGraffiti: (headline: string, subline: string) => void;
  createFluorescentMaterial: (colorHex: number, intensity?: number) => THREE.MeshStandardMaterial;
  synthesizeLevelMaterials: (spec: SynthesizedLevelBlueprint) => SynthesizedMaterialPack;
  dispose: () => void;
}

function createCanvas(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  return [canvas, ctx];
}

function heightToNormalCanvas(heightCanvas: HTMLCanvasElement, strength = 2.4): HTMLCanvasElement {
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

function makeTex(
  canvas: HTMLCanvasElement,
  rx: number,
  ry: number,
  aniso: number,
  isColor: boolean,
  textures: THREE.Texture[],
  clampY = false,
): THREE.CanvasTexture {
  // PSX texture budget: reduce large generated canvases with point sampling.
  // This intentionally creates authored low-resolution texture detail rather than blurring
  // high-resolution PBR maps down at display time.
  const maxDimension = 128;
  let textureCanvas = canvas;
  const largestSide = Math.max(canvas.width, canvas.height);
  if (largestSide > maxDimension) {
    const scale = maxDimension / largestSide;
    const reduced = document.createElement('canvas');
    reduced.width = Math.max(1, Math.round(canvas.width * scale));
    reduced.height = Math.max(1, Math.round(canvas.height * scale));
    const reducedContext = reduced.getContext('2d');
    if (reducedContext) {
      reducedContext.imageSmoothingEnabled = false;
      reducedContext.drawImage(canvas, 0, 0, reduced.width, reduced.height);
      textureCanvas = reduced;
    }
  }

  const tex = new THREE.CanvasTexture(textureCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = clampY ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestMipmapNearestFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 1;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  textures.push(tex);
  return tex;
}

function bakeVerticalAO(ctx: CanvasRenderingContext2D, w: number, h: number, strength = 0.65): void {
  const top = ctx.createLinearGradient(0, 0, 0, h * 0.16);
  top.addColorStop(0, `rgba(12,10,8,${strength})`);
  top.addColorStop(1, 'rgba(12,10,8,0)');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, w, h * 0.16);

  const bot = ctx.createLinearGradient(0, h * 0.78, 0, h);
  bot.addColorStop(0, 'rgba(12,10,8,0)');
  bot.addColorStop(1, `rgba(10,8,6,${strength + 0.1})`);
  ctx.fillStyle = bot;
  ctx.fillRect(0, h * 0.78, w, h * 0.22);
}

function genWallpaper(aniso: number, stained: boolean, repeatX: number, textures: THREE.Texture[]) {
  const size = 512;
  const [cColor, ctx] = createCanvas(size);
  const [cH, hCtx] = createCanvas(size);
  const [cR, rCtx] = createCanvas(size);
  const rng = new SeededRandom(stained ? 91827 : 10472);

  ctx.fillStyle = stained ? '#ae9a62' : '#c4b174';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dadada';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6500; i++) {
    const px = rng.range(0, size);
    const py = rng.range(0, size);
    const dark = rng.chance(0.55);
    ctx.fillStyle = dark ? 'rgba(55,46,24,0.07)' : 'rgba(245,232,185,0.05)';
    ctx.fillRect(px, py, 1.5, rng.range(2, 6));
  }

  for (let x = 0; x < size; x += 64) {
    ctx.fillStyle = 'rgba(125,104,52,0.16)';
    ctx.fillRect(x + 6, 0, 22, size);
    ctx.strokeStyle = 'rgba(102,84,42,0.38)';
    ctx.lineWidth = 2;
    hCtx.strokeStyle = '#bcbcbc';
    hCtx.lineWidth = 2.5;
    for (let y = 0; y < size; y += 64) {
      const cx = x + 32;
      const cy = y + 32;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 17);
      ctx.lineTo(cx + 11, cy);
      ctx.lineTo(cx, cy + 17);
      ctx.lineTo(cx - 11, cy);
      ctx.closePath();
      ctx.stroke();

      hCtx.beginPath();
      hCtx.moveTo(cx, cy - 17);
      hCtx.lineTo(cx + 11, cy);
      hCtx.lineTo(cx, cy + 17);
      hCtx.lineTo(cx - 11, cy);
      hCtx.closePath();
      hCtx.stroke();
    }
    ctx.fillStyle = 'rgba(38,32,16,0.28)';
    ctx.fillRect(x, 0, 2, size);
    hCtx.fillStyle = '#383838';
    hCtx.fillRect(x, 0, 2, size);
  }

  const stains = stained ? 7 : 2;
  for (let s = 0; s < stains; s++) {
    const sx = rng.range(40, size - 40);
    const sy = stained ? rng.range(50, size - 20) : rng.range(size * 0.65, size);
    const sr = rng.range(40, 120);
    const g = ctx.createRadialGradient(sx, sy, 5, sx, sy, sr);
    g.addColorStop(0, stained ? 'rgba(42,32,16,0.52)' : 'rgba(56,44,22,0.25)');
    g.addColorStop(1, 'rgba(42,32,16,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);

    const rg = rCtx.createRadialGradient(sx, sy, 5, sx, sy, sr);
    rg.addColorStop(0, 'rgba(65,65,65,0.75)');
    rg.addColorStop(1, 'rgba(218,218,218,0)');
    rCtx.fillStyle = rg;
    rCtx.fillRect(sx - sr, sy - sr, sr * 2, sr * 2);
  }

  bakeVerticalAO(ctx, size, size, 0.62);
  return {
    map: makeTex(cColor, repeatX, 1, aniso, true, textures, true),
    normal: makeTex(heightToNormalCanvas(cH, 2.2), repeatX, 1, aniso, false, textures, true),
    rough: makeTex(cR, repeatX, 1, aniso, false, textures, true),
  };
}

function genCarpet(aniso: number, textures: THREE.Texture[]) {
  const size = 512;
  const [cColor, ctx] = createCanvas(size);
  const [cH, hCtx] = createCanvas(size);
  const rng = new SeededRandom(55102);

  ctx.fillStyle = '#786846';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 3) {
    for (let x = 0; x < size; x += 3) {
      const n = rng.next();
      const b = Math.floor(96 + n * 44);
      ctx.fillStyle = `rgb(${b + 14},${b + 2},${Math.max(0, b - 28)})`;
      ctx.fillRect(x, y, 2, 2);
      const hv = Math.floor(75 + n * 115);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, y, 2, 2);
    }
  }
  for (let i = 0; i < 6; i++) {
    const px = rng.range(60, size - 60);
    const py = rng.range(60, size - 60);
    const r = rng.range(45, 115);
    const g = ctx.createRadialGradient(px, py, 6, px, py, r);
    g.addColorStop(0, 'rgba(26,20,10,0.45)');
    g.addColorStop(1, 'rgba(26,20,10,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - r, py - r, r * 2, r * 2);
  }
  return {
    map: makeTex(cColor, 3, 3, aniso, true, textures),
    normal: makeTex(heightToNormalCanvas(cH, 2.4), 3, 3, aniso, false, textures),
  };
}

function genAcousticCeiling(aniso: number, textures: THREE.Texture[]) {
  const size = 512;
  const [cColor, ctx] = createCanvas(size);
  const [cH, hCtx] = createCanvas(size);
  const rng = new SeededRandom(77319);

  ctx.fillStyle = '#c0baaa';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#909090';
  hCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6500; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const pit = rng.chance(0.75);
    ctx.fillStyle = pit ? 'rgba(65,60,48,0.32)' : 'rgba(225,220,205,0.2)';
    ctx.fillRect(x, y, rng.range(1.5, 4), 2);
    hCtx.fillStyle = pit ? '#404040' : '#bababa';
    hCtx.fillRect(x, y, 2, 2);
  }
  ctx.strokeStyle = '#827e74';
  ctx.lineWidth = 8;
  hCtx.strokeStyle = '#dfdfdf';
  hCtx.lineWidth = 8;
  for (let x = 0; x <= size; x += 256) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke();
    hCtx.beginPath(); hCtx.moveTo(x, 0); hCtx.lineTo(x, size); hCtx.stroke();
  }
  for (let y = 0; y <= size; y += 128) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(size, y); ctx.stroke();
    hCtx.beginPath(); hCtx.moveTo(0, y); hCtx.lineTo(size, y); hCtx.stroke();
  }
  return {
    map: makeTex(cColor, 3, 3, aniso, true, textures),
    normal: makeTex(heightToNormalCanvas(cH, 2.5), 3, 3, aniso, false, textures),
  };
}

function genTerrazzo(aniso: number, textures: THREE.Texture[]) {
  const size = 512;
  const [cColor, ctx] = createCanvas(size);
  const [cH, hCtx] = createCanvas(size);
  const [cR, rCtx] = createCanvas(size);
  const rng = new SeededRandom(314159);

  // Gritty, weathered matte-satin mall stone tile roughness (no harsh mirror glare!)
  rCtx.fillStyle = '#9a9a9a';
  rCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#9a9a9a';
  hCtx.fillRect(0, 0, size, size);

  const tile = 128;
  for (let ty = 0; ty < 4; ty++) {
    for (let tx = 0; tx < 4; tx++) {
      const shade = rng.range(-7, 7);
      const isAlt = (tx + ty) % 2 === 0;
      const baseR = (isAlt ? 118 : 96) + shade;
      const baseG = (isAlt ? 115 : 94) + shade;
      const baseB = (isAlt ? 108 : 90) + shade;
      ctx.fillStyle = `rgb(${Math.round(baseR)},${Math.round(baseG)},${Math.round(baseB)})`;
      ctx.fillRect(tx * tile, ty * tile, tile, tile);

      // Cleanly centered dark slate diamond inset inside alternating tiles (zero edge clipping!)
      if (tx % 2 === 0 && ty % 2 === 0) {
        const cx = tx * tile + tile * 0.5;
        const cy = ty * tile + tile * 0.5;
        ctx.fillStyle = '#3c4d52';
        ctx.beginPath();
        ctx.moveTo(cx, cy - 18);
        ctx.lineTo(cx + 18, cy);
        ctx.lineTo(cx, cy + 18);
        ctx.lineTo(cx - 18, cy);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // Subtle gritty terrazzo stone flecks & dust scuffs
  const chips = ['#5b554e', '#465254', '#7a7468', '#8d887e', '#343536'];
  for (let i = 0; i < 2800; i++) {
    ctx.fillStyle = rng.pick(chips);
    ctx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(1.5, 4.0), rng.range(1.5, 4.0));
  }
  for (let i = 0; i < 10; i++) {
    const px = rng.range(40, size - 40);
    const py = rng.range(40, size - 40);
    const rad = rng.range(30, 80);
    const g = ctx.createRadialGradient(px, py, 4, px, py, rad);
    g.addColorStop(0, 'rgba(18,19,20,0.28)');
    g.addColorStop(1, 'rgba(18,19,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  // Deep worn grout joints
  ctx.strokeStyle = '#383836';
  ctx.lineWidth = 4;
  hCtx.strokeStyle = '#262626';
  hCtx.lineWidth = 5;
  rCtx.strokeStyle = '#ececec';
  rCtx.lineWidth = 5;
  for (let i = 0; i <= size; i += tile) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
    hCtx.beginPath(); hCtx.moveTo(i, 0); hCtx.lineTo(i, size); hCtx.moveTo(0, i); hCtx.lineTo(size, i); hCtx.stroke();
    rCtx.beginPath(); rCtx.moveTo(i, 0); rCtx.lineTo(i, size); rCtx.moveTo(0, i); rCtx.lineTo(size, i); rCtx.stroke();
  }
  return {
    map: makeTex(cColor, 2, 2, aniso, true, textures),
    normal: makeTex(heightToNormalCanvas(cH, 2.6), 2, 2, aniso, false, textures),
    rough: makeTex(cR, 2, 2, aniso, false, textures),
  };
}

function genMallPlaster(aniso: number, textures: THREE.Texture[]) {
  const size = 512;
  const [cColor, ctx] = createCanvas(size);
  const [cH, hCtx] = createCanvas(size);
  const rng = new SeededRandom(9012);

  ctx.fillStyle = '#8b877f';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#848484';
  hCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3600; i++) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(28,28,26,0.12)' : 'rgba(190,186,176,0.08)';
    ctx.fillRect(rng.range(0, size), rng.range(0, size), 4, 3);
  }
  ctx.fillStyle = '#395557';
  ctx.fillRect(0, size * 0.56, size, 14);
  ctx.fillStyle = '#7c5750';
  ctx.fillRect(0, size * 0.56 + 18, size, 8);
  hCtx.fillStyle = '#c4c4c4';
  hCtx.fillRect(0, size * 0.56, size, 26);
  ctx.strokeStyle = 'rgba(30,28,24,0.28)';
  ctx.lineWidth = 2;
  for (let x = 0; x <= size; x += 128) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, size); ctx.stroke();
  }
  bakeVerticalAO(ctx, size, size, 0.72);
  return {
    map: makeTex(cColor, 1, 1, aniso, true, textures, true),
    normal: makeTex(heightToNormalCanvas(cH, 2.0), 1, 1, aniso, false, textures, true),
  };
}

/**
 * Gritty Damp Abandoned Poolrooms Ceramic Grid Tile (muted weathered ceramic + dark grime grout, zero glare).
 */
function genPoolTile(aniso: number, aquaTint: boolean, textures: THREE.Texture[]) {
  const size = 512;
  const [cColor, ctx] = createCanvas(size);
  const [cH, hCtx] = createCanvas(size);
  const rng = new SeededRandom(aquaTint ? 37371 : 37001);

  const step = 32;
  hCtx.fillStyle = '#c0c0c0';
  hCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const v = rng.range(-12, 10);
      if (aquaTint) {
        ctx.fillStyle = `rgb(${Math.round(88 + v)},${Math.round(122 + v)},${Math.round(126 + v)})`;
      } else {
        ctx.fillStyle = `rgb(${Math.round(138 + v)},${Math.round(148 + v)},${Math.round(148 + v)})`;
      }
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
    }
  }

  // Grimy damp spots & aged mineral streaks
  for (let i = 0; i < 14; i++) {
    const px = rng.range(20, size - 20);
    const py = rng.range(20, size - 20);
    const r = rng.range(24, 70);
    const g = ctx.createRadialGradient(px, py, 2, px, py, r);
    g.addColorStop(0, 'rgba(18, 30, 28, 0.36)');
    g.addColorStop(1, 'rgba(18, 30, 28, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - r, py - r, r * 2, r * 2);
  }

  ctx.strokeStyle = aquaTint ? '#2b474a' : '#4a5a5c';
  ctx.lineWidth = 3;
  hCtx.strokeStyle = '#242424';
  hCtx.lineWidth = 4;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
    hCtx.beginPath(); hCtx.moveTo(i, 0); hCtx.lineTo(i, size); hCtx.moveTo(0, i); hCtx.lineTo(size, i); hCtx.stroke();
  }

  // Heavy dark algae/damp waterline gradient near bottom
  const algae = ctx.createLinearGradient(0, size * 0.72, 0, size);
  algae.addColorStop(0, 'rgba(12, 26, 22, 0)');
  algae.addColorStop(1, 'rgba(12, 26, 22, 0.56)');
  ctx.fillStyle = algae;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);

  bakeVerticalAO(ctx, size, size, 0.65);
  return {
    map: makeTex(cColor, 2, 1, aniso, true, textures),
    normal: makeTex(heightToNormalCanvas(cH, 2.8), 2, 1, aniso, false, textures),
  };
}

/**
 * Dark murky stagnant Poolrooms water surface (subtle dark ripples, ZERO harsh bright reflection glare!).
 */
function genPoolCaustics(aniso: number, dark: boolean, textures: THREE.Texture[]): THREE.CanvasTexture {
  const size = 512;
  const [c, ctx] = createCanvas(size);
  const rng = new SeededRandom(dark ? 8888 : 4444);

  ctx.fillStyle = dark ? '#051014' : '#0f363e';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = dark ? 'rgba(42, 84, 92, 0.14)' : 'rgba(92, 162, 174, 0.22)';
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 38; i++) {
    const cx = rng.range(0, size);
    const cy = rng.range(0, size);
    const r = rng.range(18, 60);
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * rng.range(0.5, 1.2), rng.range(0, Math.PI), 0, Math.PI * 2);
    ctx.stroke();
  }
  return makeTex(c, 3, 3, aniso, true, textures);
}

/**
 * Abandoned Night School Linoleum Checkerboard & Institutional Cinderblock Wall.
 */
function genSchoolTextures(aniso: number, textures: THREE.Texture[]) {
  const size = 512;
  const [cF, fCtx] = createCanvas(size);
  const [cFH, fhCtx] = createCanvas(size);
  const rng = new SeededRandom(9901);

  const tile = 64;
  fhCtx.fillStyle = '#9a9a9a';
  fhCtx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += tile) {
    for (let x = 0; x < size; x += tile) {
      const dark = ((x + y) / tile) % 2 === 0;
      fCtx.fillStyle = dark ? '#4e5854' : '#c6c2b4';
      fCtx.fillRect(x, y, tile, tile);
      for (let k = 0; k < 22; k++) {
        fCtx.fillStyle = dark ? 'rgba(210,210,195,0.12)' : 'rgba(60,65,60,0.12)';
        fCtx.fillRect(x + rng.range(2, tile - 4), y + rng.range(2, tile - 4), rng.range(2, 10), 2);
      }
    }
  }
  fCtx.strokeStyle = 'rgba(28,30,28,0.35)';
  fCtx.lineWidth = 2;
  fhCtx.strokeStyle = '#303030';
  fhCtx.lineWidth = 2;
  for (let i = 0; i <= size; i += tile) {
    fCtx.beginPath(); fCtx.moveTo(i, 0); fCtx.lineTo(i, size); fCtx.moveTo(0, i); fCtx.lineTo(size, i); fCtx.stroke();
    fhCtx.beginPath(); fhCtx.moveTo(i, 0); fhCtx.lineTo(i, size); fhCtx.moveTo(0, i); fhCtx.lineTo(size, i); fhCtx.stroke();
  }

  // Painted institutional cinderblock school wall (pale cream top + sickly sage-green lower wainscot)
  const [cW, wCtx] = createCanvas(size);
  const [cWH, whCtx] = createCanvas(size);
  wCtx.fillStyle = '#c8c5b6';
  wCtx.fillRect(0, 0, size, size * 0.54);
  wCtx.fillStyle = '#5c7366';
  wCtx.fillRect(0, size * 0.54, size, size * 0.46);
  wCtx.fillStyle = '#3e4d45';
  wCtx.fillRect(0, size * 0.53, size, 10);

  whCtx.fillStyle = '#929292';
  whCtx.fillRect(0, 0, size, size);
  wCtx.strokeStyle = 'rgba(35,40,36,0.22)';
  wCtx.lineWidth = 2;
  whCtx.strokeStyle = '#2d2d2d';
  whCtx.lineWidth = 3;
  for (let y = 0; y < size; y += 32) {
    const offset = (y / 32) % 2 === 0 ? 0 : 32;
    wCtx.beginPath(); wCtx.moveTo(0, y); wCtx.lineTo(size, y); wCtx.stroke();
    whCtx.beginPath(); whCtx.moveTo(0, y); whCtx.lineTo(size, y); whCtx.stroke();
    for (let x = offset; x < size; x += 64) {
      wCtx.beginPath(); wCtx.moveTo(x, y); wCtx.lineTo(x, y + 32); wCtx.stroke();
      whCtx.beginPath(); whCtx.moveTo(x, y); whCtx.lineTo(x, y + 32); whCtx.stroke();
    }
  }
  bakeVerticalAO(wCtx, size, size, 0.58);

  return {
    floorMap: makeTex(cF, 3, 3, aniso, true, textures),
    floorNorm: makeTex(heightToNormalCanvas(cFH, 2.0), 3, 3, aniso, false, textures),
    wallMap: makeTex(cW, 2, 1, aniso, true, textures, true),
    wallNorm: makeTex(heightToNormalCanvas(cWH, 2.8), 2, 1, aniso, false, textures, true),
  };
}

/**
 * Endless Sub-Level Parking Garage Raw Concrete Floor (with yellow lane paint) & Poured Concrete Wall.
 */
function genParkingTextures(aniso: number, textures: THREE.Texture[]) {
  const size = 512;
  const [cF, fCtx] = createCanvas(size);
  const [cFH, fhCtx] = createCanvas(size);
  const rng = new SeededRandom(4041);

  fCtx.fillStyle = '#4f5256';
  fCtx.fillRect(0, 0, size, size);
  fhCtx.fillStyle = '#828282';
  fhCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 8500; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const d = rng.chance(0.5);
    fCtx.fillStyle = d ? 'rgba(24,25,28,0.16)' : 'rgba(135,140,145,0.11)';
    fCtx.fillRect(x, y, rng.range(2, 6), rng.range(2, 6));
    fhCtx.fillStyle = d ? '#646464' : '#9c9c9c';
    fhCtx.fillRect(x, y, 3, 3);
  }
  // Oil tire marks & damp concrete streaks
  for (let i = 0; i < 5; i++) {
    const x = rng.range(60, size - 60);
    const y = rng.range(60, size - 60);
    const r = rng.range(45, 110);
    const g = fCtx.createRadialGradient(x, y, 5, x, y, r);
    g.addColorStop(0, 'rgba(18,19,21,0.48)');
    g.addColorStop(1, 'rgba(18,19,21,0)');
    fCtx.fillStyle = g;
    fCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Painted worn yellow parking stall stripes
  fCtx.fillStyle = 'rgba(218, 174, 42, 0.82)';
  fCtx.fillRect(24, 0, 14, size);
  fCtx.fillRect(size - 38, 0, 14, size);
  fCtx.fillRect(24, 24, size - 48, 12);

  // Poured raw concrete wall with formwork tie holes + warning band
  const [cW, wCtx] = createCanvas(size);
  const [cWH, whCtx] = createCanvas(size);
  wCtx.fillStyle = '#686b6e';
  wCtx.fillRect(0, 0, size, size);
  whCtx.fillStyle = '#808080';
  whCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 6500; i++) {
    wCtx.fillStyle = rng.chance(0.5) ? 'rgba(30,32,35,0.14)' : 'rgba(160,164,168,0.1)';
    wCtx.fillRect(rng.range(0, size), rng.range(0, size), 4, 3);
  }
  // Yellow/black lower warning stripe on garage wall
  wCtx.fillStyle = '#c89e28';
  wCtx.fillRect(0, size * 0.72, size, 28);
  wCtx.fillStyle = '#202226';
  for (let x = -size; x < size * 2; x += 44) {
    wCtx.beginPath();
    wCtx.moveTo(x, size * 0.72);
    wCtx.lineTo(x + 20, size * 0.72);
    wCtx.lineTo(x + 6, size * 0.72 + 28);
    wCtx.lineTo(x - 14, size * 0.72 + 28);
    wCtx.closePath();
    wCtx.fill();
  }
  bakeVerticalAO(wCtx, size, size, 0.68);

  return {
    floorMap: makeTex(cF, 1, 1, aniso, true, textures),
    floorNorm: makeTex(heightToNormalCanvas(cFH, 2.4), 1, 1, aniso, false, textures),
    wallMap: makeTex(cW, 2, 1, aniso, true, textures, true),
    wallNorm: makeTex(heightToNormalCanvas(cWH, 2.2), 2, 1, aniso, false, textures, true),
  };
}

/**
 * Authentic Creepy Domestic House: Deep Vintage Floral-Damask Wallpaper + Dark Oak Wainscoting
 * + Crown Molding + Aged Dark Walnut Hardwood Floorboards (completely distinct from Backrooms!).
 */
function genHouseTextures(aniso: number, textures: THREE.Texture[]) {
  const size = 512;
  const [cW, wCtx] = createCanvas(size);
  const [cWH, whCtx] = createCanvas(size);
  const rng = new SeededRandom(1984);

  // Upper 62%: Moody antique muted teal-slate / dusty floral wallpaper
  wCtx.fillStyle = '#474e4a';
  wCtx.fillRect(0, 0, size, size);
  whCtx.fillStyle = '#808080';
  whCtx.fillRect(0, 0, size, size);

  // Subtle vertical damask stripes & vintage motifs
  for (let x = 0; x < size; x += 32) {
    wCtx.fillStyle = x % 64 === 0 ? 'rgba(30,36,34,0.34)' : 'rgba(115,124,116,0.12)';
    wCtx.fillRect(x, 0, 12, size * 0.62);
    for (let y = 34; y < size * 0.6; y += 64) {
      wCtx.fillStyle = 'rgba(148, 132, 108, 0.22)';
      wCtx.beginPath();
      wCtx.ellipse(x + 16, y, 6, 11, 0, 0, Math.PI * 2);
      wCtx.fill();
    }
  }

  // White plaster crown molding at top edge
  wCtx.fillStyle = '#b4aea2';
  wCtx.fillRect(0, 0, size, 18);
  wCtx.fillStyle = '#68635a';
  wCtx.fillRect(0, 18, size, 5);
  whCtx.fillStyle = '#d4d4d4';
  whCtx.fillRect(0, 0, size, 20);

  // Lower 38%: Dark varnished oak wainscoting with recessed vertical panels & chair rail!
  const wainY = Math.floor(size * 0.62);
  wCtx.fillStyle = '#442f20';
  wCtx.fillRect(0, wainY, size, size - wainY);
  // Chair rail molding
  wCtx.fillStyle = '#624530';
  wCtx.fillRect(0, wainY - 8, size, 14);
  wCtx.fillStyle = '#24160d';
  wCtx.fillRect(0, wainY + 6, size, 4);
  whCtx.fillStyle = '#e0e0e0';
  whCtx.fillRect(0, wainY - 8, size, 14);

  // Recessed wainscoting rectangles
  for (let px = 14; px < size; px += 64) {
    wCtx.fillStyle = '#332217';
    wCtx.fillRect(px, wainY + 22, 42, size - wainY - 56);
    wCtx.strokeStyle = '#5c402c';
    wCtx.lineWidth = 3;
    wCtx.strokeRect(px, wainY + 22, 42, size - wainY - 56);
    whCtx.fillStyle = '#484848';
    whCtx.fillRect(px + 2, wainY + 24, 38, size - wainY - 60);
  }
  // Heavy dark wood baseboard at bottom
  wCtx.fillStyle = '#261910';
  wCtx.fillRect(0, size - 26, size, 26);

  bakeVerticalAO(wCtx, size, size, 0.72);

  // Deep aged walnut residential hardwood floor planks
  const [cF, fCtx] = createCanvas(size);
  const [cFH, fhCtx] = createCanvas(size);
  fCtx.fillStyle = '#3d281a';
  fCtx.fillRect(0, 0, size, size);
  fhCtx.fillStyle = '#888888';
  fhCtx.fillRect(0, 0, size, size);

  const plankH = 32;
  for (let y = 0; y < size; y += plankH) {
    const tone = rng.range(-12, 12);
    fCtx.fillStyle = `rgb(${Math.round(62 + tone)},${Math.round(41 + tone * 0.7)},${Math.round(27 + tone * 0.5)})`;
    fCtx.fillRect(0, y, size, plankH - 2);
    for (let g = 0; g < 18; g++) {
      fCtx.fillStyle = 'rgba(18,10,6,0.18)';
      fCtx.fillRect(0, y + rng.range(2, plankH - 4), size, 1.5);
    }
    // Staggered cross-joints between individual wood planks
    const jointX = Math.floor(rng.range(40, size - 40));
    fCtx.fillStyle = '#1b1008';
    fCtx.fillRect(jointX, y, 2, plankH);
    fCtx.fillRect(0, y + plankH - 2, size, 2);
    fhCtx.fillStyle = '#242424';
    fhCtx.fillRect(0, y + plankH - 2, size, 2);
    fhCtx.fillRect(jointX, y, 2, plankH);
  }

  return {
    wallMap: makeTex(cW, 2, 1, aniso, true, textures, true),
    wallNorm: makeTex(heightToNormalCanvas(cWH, 2.4), 2, 1, aniso, false, textures, true),
    floorMap: makeTex(cF, 3, 3, aniso, true, textures),
    floorNorm: makeTex(heightToNormalCanvas(cFH, 2.8), 3, 3, aniso, false, textures),
  };
}

/**
 * Realistic 6-panel architectural solid wooden door texture + normal map.
 */
function genDoorPanel(aniso: number, textures: THREE.Texture[]) {
  const [c, ctx] = createCanvas(256, 512);
  const [cH, hCtx] = createCanvas(256, 512);
  const rng = new SeededRandom(7331);

  ctx.fillStyle = '#4e3524';
  ctx.fillRect(0, 0, 256, 512);
  hCtx.fillStyle = '#a0a0a0';
  hCtx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rng.chance(0.5) ? 'rgba(24,14,8,0.14)' : 'rgba(115,82,56,0.1)';
    ctx.fillRect(rng.range(0, 256), rng.range(0, 512), 3, rng.range(16, 60));
  }

  // 6 classic recessed architectural door panels (2 columns x 3 rows)
  const panels: Array<[number, number, number, number]> = [
    [28, 36, 86, 126], [142, 36, 86, 126],
    [28, 192, 86, 126], [142, 192, 86, 126],
    [28, 348, 86, 126], [142, 348, 86, 126],
  ];
  for (const [px, py, pw, ph] of panels) {
    ctx.fillStyle = '#3b2619';
    ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = '#6c4d36';
    ctx.lineWidth = 4;
    ctx.strokeRect(px + 6, py + 6, pw - 12, ph - 12);
    ctx.strokeStyle = '#24160d';
    ctx.lineWidth = 3;
    ctx.strokeRect(px, py, pw, ph);

    hCtx.fillStyle = '#424242';
    hCtx.fillRect(px, py, pw, ph);
    hCtx.fillStyle = '#c8c8c8';
    hCtx.fillRect(px + 8, py + 8, pw - 16, ph - 16);
  }

  return {
    map: makeTex(c, 1, 1, aniso, true, textures, true),
    normal: makeTex(heightToNormalCanvas(cH, 2.8), 1, 1, aniso, false, textures, true),
  };
}

/**
 * Eerie vintage framed oil landscape painting for Endless House walls.
 */
function genHousePainting(aniso: number, textures: THREE.Texture[]): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 192);
  const g = ctx.createLinearGradient(0, 0, 0, 192);
  g.addColorStop(0, '#1e2830');
  g.addColorStop(0.58, '#4a534d');
  g.addColorStop(1, '#1a1e18');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 192);

  // Hazy pale moon
  ctx.fillStyle = 'rgba(225,222,204,0.68)';
  ctx.beginPath(); ctx.arc(185, 48, 14, 0, Math.PI * 2); ctx.fill();

  // Silhouette pine treeline
  ctx.fillStyle = '#121614';
  for (let x = -10; x < 270; x += 22) {
    const h = 48 + ((x * 37) % 34);
    ctx.beginPath();
    ctx.moveTo(x, 140);
    ctx.lineTo(x + 12, 140 - h);
    ctx.lineTo(x + 24, 140);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(0, 134, 256, 58);

  // Subtle aged varnish vignette
  const vig = ctx.createRadialGradient(128, 96, 40, 128, 96, 145);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(12,8,4,0.65)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, 256, 192);
  return makeTex(c, 1, 1, aniso, true, textures, true);
}

/**
 * Deep midnight suburban night sky + pale moon + wispy clouds seen outside House windows!
 */
function genNightWindowSky(aniso: number, textures: THREE.Texture[]): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 512);
  const rng = new SeededRandom(3003);

  const sky = ctx.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#040812');
  sky.addColorStop(0.55, '#0b1729');
  sky.addColorStop(0.85, '#132436');
  sky.addColorStop(1, '#091018');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 512);

  // Distant cold stars
  for (let i = 0; i < 95; i++) {
    const a = rng.range(0.18, 0.75);
    ctx.fillStyle = `rgba(215, 232, 255, ${a})`;
    ctx.fillRect(rng.range(0, 512), rng.range(0, 280), 2, 2);
  }

  // Pale misty full moon & lunar halo
  const halo = ctx.createRadialGradient(340, 135, 16, 340, 135, 135);
  halo.addColorStop(0, 'rgba(215, 234, 255, 0.85)');
  halo.addColorStop(0.3, 'rgba(130, 175, 215, 0.25)');
  halo.addColorStop(1, 'rgba(10, 20, 35, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(190, 0, 300, 280);

  ctx.fillStyle = '#e5f0ff';
  ctx.beginPath(); ctx.arc(340, 135, 22, 0, Math.PI * 2); ctx.fill();

  // Wispy low night clouds
  for (let i = 0; i < 12; i++) {
    const cx = rng.range(0, 512);
    const cy = rng.range(120, 310);
    const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, rng.range(50, 120));
    g.addColorStop(0, 'rgba(35, 52, 74, 0.32)');
    g.addColorStop(1, 'rgba(35, 52, 74, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(cx - 120, cy - 50, 240, 100);
  }

  return makeTex(c, 1, 1, aniso, true, textures, true);
}

function genShutter(aniso: number, textures: THREE.Texture[]) {
  const size = 256;
  const [c, ctx] = createCanvas(size);
  const [cH, hCtx] = createCanvas(size);
  for (let y = 0; y < size; y += 12) {
    const g = ctx.createLinearGradient(0, y, 0, y + 12);
    g.addColorStop(0, '#363b42');
    g.addColorStop(0.5, '#767d87');
    g.addColorStop(1, '#23272c');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, size, 12);
    hCtx.fillStyle = '#d8d8d8';
    hCtx.fillRect(0, y + 3, size, 6);
    hCtx.fillStyle = '#222222';
    hCtx.fillRect(0, y, size, 3);
  }
  return {
    map: makeTex(c, 2, 2, aniso, true, textures),
    normal: makeTex(heightToNormalCanvas(cH, 3.2), 2, 2, aniso, false, textures),
  };
}

function genSignMaterial(
  headline: string,
  subline: string,
  colorHex: string,
  bgHex: string,
  emissiveIntensity: number,
  aniso: number,
  textures: THREE.Texture[],
  materials: THREE.Material[],
): THREE.MeshStandardMaterial {
  const [c, ctx] = createCanvas(512, 192);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 192);

  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, 492, 172);

  ctx.shadowColor = colorHex;
  ctx.shadowBlur = 14;
  ctx.fillStyle = colorHex;
  ctx.font = '700 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(headline, 256, 78);

  ctx.shadowBlur = 4;
  ctx.fillStyle = '#e2e6e8';
  ctx.font = '600 20px monospace';
  ctx.fillText(subline, 256, 138);

  const tex = makeTex(c, 1, 1, aniso, true, textures, true);
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    emissiveMap: tex,
    emissive: new THREE.Color(colorHex),
    emissiveIntensity,
    roughness: 0.25,
    metalness: 0.1,
  });
  materials.push(mat);
  return mat;
}

function genChalkboard(
  corrupted: boolean,
  aniso: number,
  textures: THREE.Texture[],
): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512, 256);
  ctx.fillStyle = '#182b23';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = '#6b4c32';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 498, 242);

  ctx.textAlign = 'center';
  if (corrupted) {
    ctx.fillStyle = '#d94538';
    ctx.font = '700 44px monospace';
    ctx.fillText('NO EXIT', 256, 86);
    ctx.fillStyle = '#e3dfd2';
    ctx.font = '600 24px monospace';
    ctx.fillText('YOU ALREADY WALKED HERE', 256, 144);
    ctx.fillStyle = '#b85046';
    ctx.font = '600 20px monospace';
    ctx.fillText('IT KNOWS WHERE YOU HIDE', 256, 192);
  } else {
    ctx.fillStyle = 'rgba(232, 232, 224, 0.72)';
    ctx.font = '600 26px monospace';
    ctx.fillText('OCTOBER 14, 1996', 256, 80);
    ctx.font = '500 20px monospace';
    ctx.fillText('HALL PASS REQUIRED', 256, 134);
    ctx.fillStyle = 'rgba(232, 232, 224, 0.42)';
    ctx.fillText('PLEASE TURN OFF LIGHTS', 256, 182);
  }
  return makeTex(c, 1, 1, aniso, true, textures, true);
}

function genCrtStatic(aniso: number, textures: THREE.Texture[]): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256, 192);
  const rng = new SeededRandom(1996);
  for (let y = 0; y < 192; y += 3) {
    for (let x = 0; x < 256; x += 4) {
      const v = Math.floor(rng.range(40, 235));
      ctx.fillStyle = `rgb(${v - 15},${v},${Math.min(255, v + 22)})`;
      ctx.fillRect(x, y, 4, 2);
    }
  }
  ctx.fillStyle = 'rgba(10,12,16,0.55)';
  ctx.fillRect(0, 72, 256, 38);
  ctx.fillStyle = '#e8f0f5';
  ctx.font = '700 24px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('NO SIGNAL', 128, 98);
  return makeTex(c, 1, 1, aniso, true, textures, true);
}

function genDirectory(corrupted: boolean, aniso: number, textures: THREE.Texture[]): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(512);
  ctx.fillStyle = corrupted ? '#1a0a0a' : '#12171d';
  ctx.fillRect(0, 0, 512, 512);

  ctx.fillStyle = corrupted ? '#7a1919' : '#4a7272';
  ctx.fillRect(24, 24, 464, 58);
  ctx.fillStyle = '#ece9e0';
  ctx.font = '700 24px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(corrupted ? 'YOU CANNOT ESCAPE' : 'MALL CONCOURSE · 2 FLOORS', 38, 61);

  ctx.strokeStyle = corrupted ? '#b8322c' : '#9aa8aa';
  ctx.lineWidth = 3;
  ctx.strokeRect(44, 108, 424, 260);

  if (corrupted) {
    ctx.fillStyle = '#ff4438';
    ctx.font = '700 44px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NO EXIT', 256, 200);
    ctx.fillStyle = '#e0d6cc';
    ctx.font = '600 22px monospace';
    ctx.fillText('DO NOT TURN AROUND', 256, 265);
    ctx.fillText('IT FOLLOWS YOU', 256, 310);
  } else {
    ctx.fillStyle = '#202832';
    ctx.fillRect(62, 126, 120, 84);
    ctx.fillRect(198, 126, 114, 84);
    ctx.fillRect(328, 126, 120, 84);
    ctx.fillRect(62, 262, 175, 88);
    ctx.fillRect(268, 262, 180, 88);
    ctx.fillStyle = '#c48f85';
    ctx.fillRect(62, 224, 386, 24);
    ctx.fillStyle = '#ff5449';
    ctx.beginPath(); ctx.arc(256, 236, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c8d0d4';
    ctx.font = '600 18px monospace';
    ctx.fillText('L1: FOUNTAIN · SHOPS · POOLS', 44, 418);
    ctx.fillText('L2: MEZZANINE · ESCALATORS', 44, 452);
  }
  return makeTex(c, 1, 1, aniso, true, textures);
}

function genRadialAlpha(aniso: number, textures: THREE.Texture[]): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256);
  const g = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
  g.addColorStop(0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return makeTex(c, 1, 1, aniso, false, textures, true);
}

function genEscalatorTex(aniso: number, textures: THREE.Texture[]): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256);
  ctx.fillStyle = '#33373d';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 8) {
    ctx.fillStyle = x % 16 === 0 ? '#5c636b' : '#24272c';
    ctx.fillRect(x, 0, 4, 256);
  }
  ctx.fillStyle = '#d4a62a';
  ctx.fillRect(0, 0, 14, 256);
  ctx.fillRect(242, 0, 14, 256);
  ctx.fillRect(0, 238, 256, 18);
  return makeTex(c, 1, 1, aniso, true, textures);
}

function genSkylight(aniso: number, textures: THREE.Texture[]): THREE.CanvasTexture {
  const [c, ctx] = createCanvas(256);
  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, '#32465e');
  g.addColorStop(0.5, '#526b87');
  g.addColorStop(1, '#27364a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = '#12161c';
  ctx.lineWidth = 10;
  for (let i = 0; i <= 256; i += 64) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 256); ctx.moveTo(0, i); ctx.lineTo(256, i); ctx.stroke();
  }
  return makeTex(c, 2, 2, aniso, true, textures);
}

/**
 * Decayed mottled brown/charcoal leather-canvas containment suit & bumpy organic hood
 * sculpted directly from the user's gas-mask restraint monster reference image!
 */
function genMonsterTextures(aniso: number, textures: THREE.Texture[]) {
  const size = 256;
  const rng = new SeededRandom(66613);

  // 1. Decayed mottled dark brown-rust padded bio-suit + heavy crease normal map
  const [cSuit, sCtx] = createCanvas(size);
  const [cSuitH, shCtx] = createCanvas(size);
  sCtx.fillStyle = '#2d1f14';
  sCtx.fillRect(0, 0, size, size);
  shCtx.fillStyle = '#787878';
  shCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const r = rng.range(6, 26);
    const tone = rng.pick([
      'rgba(18,12,8,0.52)',
      'rgba(78,52,28,0.38)',
      'rgba(94,66,38,0.28)',
      'rgba(34,24,18,0.45)',
      'rgba(110,84,54,0.2)',
    ]);
    const g = sCtx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, tone);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    sCtx.fillStyle = g;
    sCtx.fillRect(x - r, y - r, r * 2, r * 2);

    const hg = shCtx.createRadialGradient(x, y, 1, x, y, r * 0.7);
    const hv = rng.chance(0.5) ? 'rgba(215,215,215,0.42)' : 'rgba(30,30,30,0.42)';
    hg.addColorStop(0, hv);
    hg.addColorStop(1, 'rgba(128,128,128,0)');
    shCtx.fillStyle = hg;
    shCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Stitch seams, rubbed folds, repair patches and long abrasion marks.
  sCtx.strokeStyle = 'rgba(15,10,6,0.7)';
  sCtx.lineWidth = 2;
  for (let y = 32; y < size; y += 64) {
    sCtx.beginPath(); sCtx.moveTo(0, y); sCtx.lineTo(size, y); sCtx.stroke();
  }
  sCtx.setLineDash([3, 5]);
  sCtx.strokeStyle = 'rgba(171,137,99,0.62)';
  sCtx.lineWidth = 1.25;
  for (const x of [28, 91, 168, 228]) {
    sCtx.beginPath(); sCtx.moveTo(x, 18); sCtx.lineTo(x + rng.range(-5, 5), 238); sCtx.stroke();
  }
  sCtx.setLineDash([]);
  for (let i = 0; i < 42; i++) {
    const x = rng.range(8, size - 8);
    const y = rng.range(8, size - 8);
    const length = rng.range(5, 26);
    sCtx.strokeStyle = rng.chance(0.5)
      ? 'rgba(8,6,5,0.62)'
      : 'rgba(126,91,64,0.44)';
    sCtx.lineWidth = rng.range(0.7, 2.1);
    sCtx.beginPath();
    sCtx.moveTo(x, y);
    sCtx.lineTo(x + rng.range(-4, 4), y + length);
    sCtx.stroke();
  }
  // Old stitched-on repair patch and salt-stained seams.
  sCtx.fillStyle = 'rgba(11,8,7,0.42)';
  sCtx.fillRect(174, 62, 48, 34);
  sCtx.strokeStyle = 'rgba(151,119,84,0.5)';
  sCtx.lineWidth = 1;
  sCtx.strokeRect(176, 64, 44, 30);

  // 2. Lumpy weathered gray-taupe organic leather gas-mask hood
  const [cHood, hCtx] = createCanvas(size);
  const [cHoodH, hhCtx] = createCanvas(size);
  hCtx.fillStyle = '#5a5044';
  hCtx.fillRect(0, 0, size, size);
  hhCtx.fillStyle = '#808080';
  hhCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 360; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const r = rng.range(5, 22);
    const g = hCtx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, rng.chance(0.5) ? 'rgba(42,36,30,0.48)' : 'rgba(128,116,98,0.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    hCtx.fillStyle = g;
    hCtx.fillRect(x - r, y - r, r * 2, r * 2);

    const hg = hhCtx.createRadialGradient(x, y, 1, x, y, r * 0.8);
    hg.addColorStop(0, rng.chance(0.55) ? 'rgba(235,235,235,0.55)' : 'rgba(25,25,25,0.55)');
    hg.addColorStop(1, 'rgba(128,128,128,0)');
    hhCtx.fillStyle = hg;
    hhCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Old surgical seam scars and coarse hand stitching across the hood.
  hCtx.strokeStyle = 'rgba(24,20,18,0.7)';
  hCtx.lineWidth = 2.2;
  hCtx.beginPath();
  hCtx.moveTo(36, 18);
  hCtx.bezierCurveTo(71, 70, 61, 142, 34, 232);
  hCtx.stroke();
  hCtx.beginPath();
  hCtx.moveTo(208, 24);
  hCtx.bezierCurveTo(176, 78, 198, 148, 224, 238);
  hCtx.stroke();
  hCtx.setLineDash([2, 5]);
  hCtx.strokeStyle = 'rgba(186,160,131,0.58)';
  hCtx.lineWidth = 1.4;
  hCtx.beginPath();
  hCtx.moveTo(40, 24);
  hCtx.bezierCurveTo(77, 78, 66, 145, 39, 226);
  hCtx.stroke();
  hCtx.beginPath();
  hCtx.moveTo(204, 30);
  hCtx.bezierCurveTo(178, 82, 197, 148, 219, 229);
  hCtx.stroke();
  hCtx.setLineDash([]);
  for (let i = 0; i < 34; i++) {
    const x = rng.range(12, size - 12);
    const y = rng.range(12, size - 12);
    hCtx.strokeStyle = rng.chance(0.55)
      ? 'rgba(18,14,12,0.5)'
      : 'rgba(145,121,96,0.32)';
    hCtx.lineWidth = rng.range(1, 2.4);
    hCtx.beginPath();
    hCtx.moveTo(x, y);
    hCtx.lineTo(x + rng.range(-7, 7), y + rng.range(4, 18));
    hCtx.stroke();
  }

  // 3. Mottled rusted oxidized steel restraint band
  const [cRust, rCtx] = createCanvas(size);
  const [cRustH, rhCtx] = createCanvas(size);
  rCtx.fillStyle = '#625e5c';
  rCtx.fillRect(0, 0, size, size);
  rhCtx.fillStyle = '#888888';
  rhCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 280; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const r = rng.range(6, 30);
    const g = rCtx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, rng.pick(['rgba(92,52,32,0.48)', 'rgba(42,40,44,0.42)', 'rgba(148,144,142,0.32)']));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    rCtx.fillStyle = g;
    rCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Oxide pitting, dried streaks and bright chipped edges around the restraint steel.
  for (let i = 0; i < 58; i++) {
    const x = rng.range(0, size);
    const y = rng.range(0, size);
    const streak = rng.range(8, 54);
    rCtx.strokeStyle = rng.chance(0.55)
      ? 'rgba(35,17,11,0.45)'
      : 'rgba(178,111,67,0.32)';
    rCtx.lineWidth = rng.range(1, 4);
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + rng.range(-3, 3), y + streak);
    rCtx.stroke();
  }

  // 4. Corrugated black rubber breathing hose normal map
  const [cHoseH, hoseCtx] = createCanvas(64, 256);
  for (let y = 0; y < 256; y++) {
    const v = Math.round(128 + Math.sin(y * 0.65) * 115);
    hoseCtx.fillStyle = `rgb(${v},${v},${v})`;
    hoseCtx.fillRect(0, y, 64, 1);
  }

  return {
    suitMap: makeTex(cSuit, 2, 2, aniso, true, textures),
    suitNorm: makeTex(heightToNormalCanvas(cSuitH, 3.4), 2, 2, aniso, false, textures),
    hoodMap: makeTex(cHood, 2, 2, aniso, true, textures),
    hoodNorm: makeTex(heightToNormalCanvas(cHoodH, 3.8), 2, 2, aniso, false, textures),
    rustMap: makeTex(cRust, 2, 1, aniso, true, textures),
    rustNorm: makeTex(heightToNormalCanvas(cRustH, 2.2), 2, 1, aniso, false, textures),
    hoseNorm: makeTex(heightToNormalCanvas(cHoseH, 3.5), 1, 6, aniso, false, textures),
  };
}

function genHouseExtraTextures(aniso: number, textures: THREE.Texture[]) {
  const size = 256;
  const rng = new SeededRandom(1987);

  // Warm cream/amber vintage floral bedroom wallpaper with white trim & warm wainscoting
  const [cBedW, bwCtx] = createCanvas(512);
  bwCtx.fillStyle = '#9e8d76';
  bwCtx.fillRect(0, 0, 512, 512);
  for (let x = 0; x < 512; x += 32) {
    bwCtx.fillStyle = x % 64 === 0 ? 'rgba(128,108,82,0.28)' : 'rgba(220,204,178,0.14)';
    bwCtx.fillRect(x, 0, 14, 330);
    for (let y = 32; y < 320; y += 56) {
      bwCtx.fillStyle = 'rgba(135,88,68,0.28)';
      bwCtx.beginPath();
      bwCtx.arc(x + 16, y, 6, 0, Math.PI * 2);
      bwCtx.fill();
    }
  }
  bwCtx.fillStyle = '#c8bfb0';
  bwCtx.fillRect(0, 0, 512, 18);
  bwCtx.fillRect(0, 332, 512, 14);
  bwCtx.fillStyle = '#dfd8ca';
  bwCtx.fillRect(0, 346, 512, 166);
  for (let px = 16; px < 512; px += 64) {
    bwCtx.strokeStyle = '#aba292';
    bwCtx.lineWidth = 3;
    bwCtx.strokeRect(px, 362, 42, 118);
  }
  bakeVerticalAO(bwCtx, 512, 512, 0.52);

  // Retro domestic kitchen checkered floor tile (warm ivory + slate)
  const [cKitF, kfCtx] = createCanvas(size);
  const t = 32;
  for (let y = 0; y < size; y += t) {
    for (let x = 0; x < size; x += t) {
      const dark = ((x + y) / t) % 2 === 0;
      kfCtx.fillStyle = dark ? '#3f4543' : '#b8b09c';
      kfCtx.fillRect(x, y, t, t);
    }
  }
  kfCtx.strokeStyle = 'rgba(20,20,18,0.35)';
  kfCtx.lineWidth = 2;
  for (let i = 0; i <= size; i += t) {
    kfCtx.beginPath(); kfCtx.moveTo(i, 0); kfCtx.lineTo(i, size); kfCtx.moveTo(0, i); kfCtx.lineTo(size, i); kfCtx.stroke();
  }

  // Quilted dark-burgundy/cream vintage bed blanket
  const [cBed, bCtx] = createCanvas(size);
  bCtx.fillStyle = '#5a2d2b';
  bCtx.fillRect(0, 0, size, size);
  bCtx.strokeStyle = 'rgba(218,196,168,0.22)';
  bCtx.lineWidth = 2;
  for (let i = -size; i < size * 2; i += 28) {
    bCtx.beginPath(); bCtx.moveTo(i, 0); bCtx.lineTo(i + size, size); bCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(i, size); bCtx.lineTo(i + size, 0); bCtx.stroke();
  }
  for (let i = 0; i < 60; i++) {
    bCtx.fillStyle = 'rgba(20,8,8,0.12)';
    bCtx.fillRect(rng.range(0, size), rng.range(0, size), rng.range(10, 32), rng.range(4, 14));
  }

  // Classic institutional 1990s school wall clock frozen at 3:17
  const [cClk, clkCtx] = createCanvas(256);
  clkCtx.fillStyle = '#222629';
  clkCtx.fillRect(0, 0, 256, 256);
  clkCtx.fillStyle = '#ddd8c8';
  clkCtx.beginPath(); clkCtx.arc(128, 128, 112, 0, Math.PI * 2); clkCtx.fill();
  clkCtx.strokeStyle = '#1b1d1f';
  clkCtx.lineWidth = 10;
  clkCtx.stroke();
  for (let h = 0; h < 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    clkCtx.beginPath();
    clkCtx.moveTo(128 + Math.cos(a) * 84, 128 + Math.sin(a) * 84);
    clkCtx.lineTo(128 + Math.cos(a) * 100, 128 + Math.sin(a) * 100);
    clkCtx.lineWidth = h % 3 === 0 ? 7 : 4;
    clkCtx.stroke();
  }
  // Hour & minute hands stuck at 3:17
  clkCtx.lineCap = 'round';
  clkCtx.lineWidth = 9;
  clkCtx.beginPath(); clkCtx.moveTo(128, 128); clkCtx.lineTo(188, 138); clkCtx.stroke();
  clkCtx.lineWidth = 6;
  clkCtx.beginPath(); clkCtx.moveTo(128, 128); clkCtx.lineTo(204, 152); clkCtx.stroke();
  clkCtx.strokeStyle = '#b52a24';
  clkCtx.lineWidth = 3;
  clkCtx.beginPath(); clkCtx.moveTo(128, 128); clkCtx.lineTo(128, 36); clkCtx.stroke();

  // School corridor cork bulletin board
  const [cBul, bulCtx] = createCanvas(256, 160);
  bulCtx.fillStyle = '#735334';
  bulCtx.fillRect(0, 0, 256, 160);
  bulCtx.strokeStyle = '#3b2816';
  bulCtx.lineWidth = 10;
  bulCtx.strokeRect(5, 5, 246, 150);
  const papers: Array<[number, number, number, number, string]> = [
    [22, 22, 54, 68, '#ddd5c2'],
    [92, 18, 62, 48, '#d4c392'],
    [172, 26, 56, 74, '#cfd6d2'],
    [42, 98, 70, 42, '#d9d3c6'],
    [130, 84, 52, 56, '#cfa8a0'],
  ];
  for (const [px, py, pw, ph, col] of papers) {
    bulCtx.fillStyle = col;
    bulCtx.fillRect(px, py, pw, ph);
    bulCtx.fillStyle = '#a82824';
    bulCtx.beginPath(); bulCtx.arc(px + pw * 0.5, py + 6, 3.5, 0, Math.PI * 2); bulCtx.fill();
  }

  // Rippled water normal map for real-time reflective Poolrooms surface
  const [cRip, ripCtx] = createCanvas(256);
  ripCtx.fillStyle = '#808080';
  ripCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    for (let x = 0; x < 256; x += 2) {
      const w =
        Math.sin(x * 0.14 + Math.cos(y * 0.09) * 1.4) * 0.5 +
        Math.cos(y * 0.16 - Math.sin(x * 0.11) * 1.2) * 0.5;
      const v = Math.round(128 + w * 95);
      ripCtx.fillStyle = `rgb(${v},${v},${v})`;
      ripCtx.fillRect(x, y, 2, 2);
    }
  }

  return {
    bedroomWall: makeTex(cBedW, 2, 1, aniso, true, textures, true),
    kitchenFloor: makeTex(cKitF, 4, 4, aniso, true, textures),
    bedSheet: makeTex(cBed, 2, 2, aniso, true, textures),
    clockFace: makeTex(cClk, 1, 1, aniso, true, textures, true),
    bulletin: makeTex(cBul, 1, 1, aniso, true, textures, true),
    waterRippleNorm: makeTex(heightToNormalCanvas(cRip, 1.5), 4, 4, aniso, false, textures),
  };
}

export function createMaterialLibrary(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): MaterialLibrary {
  const aniso = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];
  const track = <T extends THREE.Material>(m: T): T => {
    materials.push(m);

    applyPSXMaterial(m);
    return m;
  };

  const wallClean = genWallpaper(aniso, false, 2, textures);
  const wallStained = genWallpaper(aniso, true, 2, textures);
  const wallPillar = genWallpaper(aniso, false, 0.35, textures);
  const carpet = genCarpet(aniso, textures);
  const acoustic = genAcousticCeiling(aniso, textures);
  const terrazzo = genTerrazzo(aniso, textures);
  const mallPlaster = genMallPlaster(aniso, textures);
  const poolWhite = genPoolTile(aniso, false, textures);
  const poolAqua = genPoolTile(aniso, true, textures);
  const poolWaterTex = genPoolCaustics(aniso, false, textures);
  const poolWaterDarkTex = genPoolCaustics(aniso, true, textures);
  const school = genSchoolTextures(aniso, textures);
  const parking = genParkingTextures(aniso, textures);
  const house = genHouseTextures(aniso, textures);
  const houseExtra = genHouseExtraTextures(aniso, textures);
  const monsterTex = genMonsterTextures(aniso, textures);
  const doorPanelTex = genDoorPanel(aniso, textures);
  const shutter = genShutter(aniso, textures);
  const radialAlpha = genRadialAlpha(aniso, textures);

  const hallwayWall = track(new THREE.MeshStandardMaterial({
    map: wallClean.map, normalMap: wallClean.normal, normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: wallClean.rough, roughness: 0.88, metalness: 0.02, envMapIntensity: 0.55,
  }));
  const hallwayWallStained = track(new THREE.MeshStandardMaterial({
    map: wallStained.map, normalMap: wallStained.normal, normalScale: new THREE.Vector2(0.95, 0.95),
    roughnessMap: wallStained.rough, roughness: 0.84, metalness: 0.02, envMapIntensity: 0.58,
  }));
  const hallwayPillar = track(new THREE.MeshStandardMaterial({
    map: wallPillar.map, normalMap: wallPillar.normal, normalScale: new THREE.Vector2(0.75, 0.75),
    roughness: 0.86, metalness: 0.02, envMapIntensity: 0.55,
  }));
  const hallwayCarpet = track(new THREE.MeshStandardMaterial({
    map: carpet.map, normalMap: carpet.normal, normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.96, metalness: 0, envMapIntensity: 0.42,
  }));
  const acousticCeiling = track(new THREE.MeshStandardMaterial({
    map: acoustic.map, normalMap: acoustic.normal, normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.94, metalness: 0.02, envMapIntensity: 0.45,
  }));
  const baseboard = track(new THREE.MeshStandardMaterial({ color: 0x362f23, roughness: 0.46, metalness: 0.1, envMapIntensity: 0.95 }));

  const wetPuddle = track(new THREE.MeshPhysicalMaterial({
    color: 0x0b0e12, alphaMap: radialAlpha, transparent: true, opacity: 0.54,
    roughness: 0.07, metalness: 0.12, clearcoat: isSoftwareGl ? 0 : 1.0, clearcoatRoughness: 0.06,
    envMapIntensity: 1.75,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  const aoContactShadow = track(new THREE.MeshBasicMaterial({
    color: 0x040404, alphaMap: radialAlpha, transparent: true, opacity: 0.54,
    depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));

  // Physically-Calibrated Satin Mall Terrazzo (catches realistic skylight & fixture reflections!)
  const mallTerrazzo = track(new THREE.MeshStandardMaterial({
    map: terrazzo.map, normalMap: terrazzo.normal, normalScale: new THREE.Vector2(0.72, 0.72),
    roughnessMap: terrazzo.rough, roughness: 0.34, metalness: 0.06, envMapIntensity: 1.25,
  }));
  const mallFascia = track(new THREE.MeshStandardMaterial({
    color: 0x2a2f36, roughness: 0.78, metalness: 0.2,
  }));
  const mallWallPlaster = track(new THREE.MeshStandardMaterial({
    map: mallPlaster.map, normalMap: mallPlaster.normal, normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.82, metalness: 0.03,
  }));
  const mallAccentTeal = track(new THREE.MeshStandardMaterial({ color: 0x375657, roughness: 0.58, metalness: 0.12 }));
  const mallAccentRose = track(new THREE.MeshStandardMaterial({ color: 0x7d5852, roughness: 0.6, metalness: 0.08 }));
  const mallColumn = track(new THREE.MeshStandardMaterial({ color: 0x8d8980, roughness: 0.72, metalness: 0.04 }));
  const mallCeilingVault = track(new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.86, metalness: 0.18 }));
  const skylightGlass = track(new THREE.MeshStandardMaterial({
    map: genSkylight(aniso, textures), emissiveMap: textures[textures.length - 1],
    emissive: new THREE.Color(0x4b6a8c), emissiveIntensity: 0.55, roughness: 0.42, metalness: 0.15,
  }));
  const fountainWater = track(new THREE.MeshStandardMaterial({
    color: 0x0e2429, roughness: 0.32, metalness: 0.08, transparent: true, opacity: 0.88,
  }));
  const escalatorStep = track(new THREE.MeshStandardMaterial({
    map: genEscalatorTex(aniso, textures), roughness: 0.54, metalness: 0.55,
  }));

  // Physically-Based Glazed Ceramic Poolrooms & Mirror-Shimmer Water
  const poolTileWhite = track(new THREE.MeshStandardMaterial({
    map: poolWhite.map, normalMap: poolWhite.normal, normalScale: new THREE.Vector2(0.92, 0.92),
    roughness: 0.24, metalness: 0.05, envMapIntensity: 1.35,
  }));
  const poolTileAqua = track(new THREE.MeshStandardMaterial({
    map: poolAqua.map, normalMap: poolAqua.normal, normalScale: new THREE.Vector2(0.92, 0.92),
    roughness: 0.22, metalness: 0.06, envMapIntensity: 1.4,
  }));
  const poolWaterSurface = track(new THREE.MeshStandardMaterial({
    map: poolWaterTex, emissiveMap: poolWaterTex, emissive: new THREE.Color(0x164c59), emissiveIntensity: 0.12,
    roughness: 0.14, metalness: 0.14, envMapIntensity: 1.65, transparent: true, opacity: 0.78,
  }));
  const poolWaterDark = track(new THREE.MeshStandardMaterial({
    map: poolWaterDarkTex, emissiveMap: poolWaterDarkTex, emissive: new THREE.Color(0x06161c), emissiveIntensity: 0.06,
    roughness: 0.18, metalness: 0.14, envMapIntensity: 1.45, transparent: true, opacity: 0.88,
  }));
  const poolWaterRippleOverlay = track(new THREE.MeshStandardMaterial({
    color: 0x0e444e,
    normalMap: houseExtra.waterRippleNorm,
    normalScale: new THREE.Vector2(0.42, 0.42),
    roughness: 0.1,
    metalness: 0.18,
    envMapIntensity: 1.7,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  }));

  // School Materials (waxed corridor linoleum + metallic lockers catching ceiling tube reflections)
  const schoolLinoleum = track(new THREE.MeshStandardMaterial({
    map: school.floorMap, normalMap: school.floorNorm, normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.28, metalness: 0.06, envMapIntensity: 1.3,
  }));
  const schoolWall = track(new THREE.MeshStandardMaterial({
    map: school.wallMap, normalMap: school.wallNorm, normalScale: new THREE.Vector2(0.9, 0.9),
    roughness: 0.84, metalness: 0.02, envMapIntensity: 0.58,
  }));
  const lockerMetal = track(new THREE.MeshStandardMaterial({ color: 0x3b4d49, roughness: 0.34, metalness: 0.62, envMapIntensity: 1.35 }));
  const chalkboardNormal = track(new THREE.MeshStandardMaterial({
    map: genChalkboard(false, aniso, textures), roughness: 0.88, metalness: 0.02,
  }));
  const chalkboardCorrupted = track(new THREE.MeshStandardMaterial({
    map: genChalkboard(true, aniso, textures),
    emissiveMap: textures[textures.length - 1], emissive: new THREE.Color(0xb8382e), emissiveIntensity: 0.32,
    roughness: 0.85, metalness: 0.02,
  }));
  const schoolClockFace = track(new THREE.MeshStandardMaterial({
    map: houseExtra.clockFace, roughness: 0.35, metalness: 0.1,
  }));
  const schoolBulletin = track(new THREE.MeshStandardMaterial({
    map: houseExtra.bulletin, roughness: 0.9, metalness: 0,
  }));

  // Parking Garage Materials
  const parkingConcreteFloor = track(new THREE.MeshStandardMaterial({
    map: parking.floorMap, normalMap: parking.floorNorm, normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.84, metalness: 0.03,
  }));
  const parkingConcreteWall = track(new THREE.MeshStandardMaterial({
    map: parking.wallMap, normalMap: parking.wallNorm, normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.88, metalness: 0.03,
  }));
  const parkingPillar = track(new THREE.MeshStandardMaterial({ color: 0x525559, roughness: 0.88, metalness: 0.04 }));
  const hazardStripe = track(new THREE.MeshStandardMaterial({ color: 0xc29424, roughness: 0.58, metalness: 0.06 }));

  // Authentic Residential House Materials
  const houseWallpaper = track(new THREE.MeshStandardMaterial({
    map: house.wallMap, normalMap: house.wallNorm, normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.86, metalness: 0.02,
  }));
  const houseBedroomWall = track(new THREE.MeshStandardMaterial({
    map: houseExtra.bedroomWall, normalMap: house.wallNorm, normalScale: new THREE.Vector2(0.65, 0.65),
    roughness: 0.88, metalness: 0.02,
  }));
  const houseWoodFloor = track(new THREE.MeshStandardMaterial({
    map: house.floorMap, normalMap: house.floorNorm, normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.34, metalness: 0.05, envMapIntensity: 1.2,
  }));
  const houseKitchenFloor = track(new THREE.MeshStandardMaterial({
    map: houseExtra.kitchenFloor, roughness: 0.32, metalness: 0.05, envMapIntensity: 1.25,
  }));
  const houseCeiling = track(new THREE.MeshStandardMaterial({ color: 0xb6aea2, roughness: 0.94, metalness: 0 }));
  const houseRug = track(new THREE.MeshStandardMaterial({ color: 0x5c2422, roughness: 0.96, metalness: 0 }));
  const houseTrimWhite = track(new THREE.MeshStandardMaterial({ color: 0xc8c0b2, roughness: 0.65, metalness: 0.02 }));
  const houseFabricSofa = track(new THREE.MeshStandardMaterial({ color: 0x45332c, roughness: 0.95, metalness: 0 }));
  const houseBedSheet = track(new THREE.MeshStandardMaterial({
    map: houseExtra.bedSheet, roughness: 0.94, metalness: 0,
  }));
  const housePillow = track(new THREE.MeshStandardMaterial({ color: 0xc8c0b0, roughness: 0.95, metalness: 0 }));
  const houseCountertop = track(new THREE.MeshStandardMaterial({ color: 0x2c2b29, roughness: 0.34, metalness: 0.08 }));
  const houseCabinetWood = track(new THREE.MeshStandardMaterial({ color: 0x6b4a2e, roughness: 0.58, metalness: 0.04 }));
  const houseApplianceWhite = track(new THREE.MeshStandardMaterial({ color: 0xb4b2a8, roughness: 0.36, metalness: 0.14 }));
  const houseCurtain = track(new THREE.MeshStandardMaterial({ color: 0x7c756a, roughness: 0.92, metalness: 0, side: THREE.DoubleSide }));
  const housePainting = track(new THREE.MeshStandardMaterial({
    map: genHousePainting(aniso, textures), roughness: 0.65, metalness: 0.04,
  }));
  const houseNightSky = track(new THREE.MeshBasicMaterial({
    map: genNightWindowSky(aniso, textures),
  }));
  const crtStaticScreen = track(new THREE.MeshStandardMaterial({
    map: genCrtStatic(aniso, textures),
    emissiveMap: textures[textures.length - 1], emissive: new THREE.Color(0x98bede), emissiveIntensity: 1.15,
    roughness: 0.25, metalness: 0.08,
  }));

  // Reference Gas-Mask Restraint Monster PBR Materials
  const monsterSuit = track(new THREE.MeshStandardMaterial({
    map: monsterTex.suitMap,
    normalMap: monsterTex.suitNorm,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.86,
    metalness: 0.08,
  }));
  const monsterHood = track(new THREE.MeshStandardMaterial({
    map: monsterTex.hoodMap,
    normalMap: monsterTex.hoodNorm,
    normalScale: new THREE.Vector2(1.6, 1.6),
    roughness: 0.82,
    metalness: 0.06,
  }));
  const monsterRustedSteel = track(new THREE.MeshStandardMaterial({
    map: monsterTex.rustMap,
    normalMap: monsterTex.rustNorm,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.44,
    metalness: 0.8,
  }));
  const monsterChromeBuckle = track(new THREE.MeshStandardMaterial({
    color: 0xc2c6cc,
    roughness: 0.22,
    metalness: 0.94,
  }));
  const monsterGoggleLens = track(new THREE.MeshPhysicalMaterial({
    color: 0x0a0d12,
    roughness: 0.08,
    metalness: 0.3,
    clearcoat: isSoftwareGl ? 0 : 1.0,
    clearcoatRoughness: 0.08,
  }));
  const monsterHose = track(new THREE.MeshStandardMaterial({
    color: 0x0b0c0e,
    normalMap: monsterTex.hoseNorm,
    normalScale: new THREE.Vector2(1.8, 1.8),
    roughness: 0.34,
    metalness: 0.18,
  }));

  // Shared & Horror
  const doorWoodPanel = track(new THREE.MeshStandardMaterial({
    map: doorPanelTex.map, normalMap: doorPanelTex.normal, normalScale: new THREE.Vector2(0.95, 0.95),
    roughness: 0.64, metalness: 0.05,
  }));
  const brassHardware = track(new THREE.MeshStandardMaterial({ color: 0xb6954c, roughness: 0.26, metalness: 0.88, envMapIntensity: 1.45 }));
  const storefrontShutter = track(new THREE.MeshStandardMaterial({
    map: shutter.map, normalMap: shutter.normal, normalScale: new THREE.Vector2(1.3, 1.3),
    roughness: 0.44, metalness: 0.72, envMapIntensity: 1.2,
  }));
  const storefrontGlass = track(new THREE.MeshPhysicalMaterial({
    color: 0x0c1218, roughness: 0.12, metalness: 0.14, clearcoat: isSoftwareGl ? 0 : 0.9,
    envMapIntensity: 1.5, transparent: true, opacity: 0.36, depthWrite: false,
  }));
  const darkInterior = track(new THREE.MeshStandardMaterial({ color: 0x040507, roughness: 0.98, metalness: 0 }));
  const brushedAluminum = track(new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.3, metalness: 0.82, envMapIntensity: 1.4 }));
  const darkSteel = track(new THREE.MeshStandardMaterial({ color: 0x1e2226, roughness: 0.42, metalness: 0.74, envMapIntensity: 1.25 }));
  const warmWood = track(new THREE.MeshStandardMaterial({ color: 0x5c3c24, roughness: 0.62, metalness: 0.04 }));
  const soil = track(new THREE.MeshStandardMaterial({ color: 0x201a14, roughness: 0.98, metalness: 0 }));
  const palmLeaf = track(new THREE.MeshStandardMaterial({ color: 0x233d28, roughness: 0.62, side: THREE.DoubleSide }));

  const exitSignRed = genSignMaterial('EXIT', 'EMERGENCY ONLY', '#ff4238', '#220606', 1.45, aniso, textures, materials);
  const exitSignGreen = genSignMaterial('EXIT', 'LEVEL ACCESS', '#38d882', '#062012', 1.25, aniso, textures, materials);
  const directoryMap = track(new THREE.MeshStandardMaterial({
    map: genDirectory(false, aniso, textures),
    emissiveMap: textures[textures.length - 1], emissive: new THREE.Color(0x88b0b8), emissiveIntensity: 0.55, roughness: 0.34,
  }));
  const directoryCorrupted = track(new THREE.MeshStandardMaterial({
    map: genDirectory(true, aniso, textures),
    emissiveMap: textures[textures.length - 1], emissive: new THREE.Color(0xff4238), emissiveIntensity: 0.9, roughness: 0.34,
  }));
  const vendingFront = genSignMaterial('CRYSTAL', 'COLD BEVERAGES · 75¢', '#68b2cc', '#122436', 0.75, aniso, textures, materials);
  const cautionYellow = track(new THREE.MeshStandardMaterial({ color: 0xcc9d20, roughness: 0.44, metalness: 0.04 }));

  const neonSigns = [
    genSignMaterial('VIDEO 96', 'LOWER LEVEL ACCESS', '#4bc4c0', '#0c1820', 1.15, aniso, textures, materials),
    genSignMaterial('ARCADE', 'CLOSED 1996', '#d85c88', '#1d0d16', 1.15, aniso, textures, materials),
    genSignMaterial('PLAZA', 'LEVEL 2 · MEZZANINE', '#d69e46', '#1c150a', 1.1, aniso, textures, materials),
    genSignMaterial('OPTICS', 'CAMERAS · FILM · VHS', '#6c92d8', '#0e1424', 1.1, aniso, textures, materials),
  ];

  const corruptedSigns = [
    genSignMaterial('NO EXIT', 'YOU CANNOT ESCAPE', '#ff3b30', '#1c0505', 1.45, aniso, textures, materials),
    genSignMaterial('DON\'T LOOK', 'IT IS BEHIND YOU', '#ff4d42', '#170606', 1.4, aniso, textures, materials),
    genSignMaterial('LOOP DETECTED', 'YOU ALREADY PASSED HERE', '#e08e10', '#1a1105', 1.3, aniso, textures, materials),
    genSignMaterial('NOT SAFE', 'IT KNOWS WHERE YOU HIDE', '#ff3b30', '#180505', 1.5, aniso, textures, materials),
  ];

  const mannequinPorcelain = track(new THREE.MeshStandardMaterial({
    color: 0xc2bdb0, roughness: 0.46, metalness: 0.02,
  }));
  const fluorescentTubeOff = track(new THREE.MeshStandardMaterial({
    color: 0x484642, emissive: new THREE.Color(0x0c0c0a), emissiveIntensity: 0.08, roughness: 0.44,
  }));
  const shadowEntity = track(new THREE.MeshStandardMaterial({
    color: 0x020204, roughness: 0.98, metalness: 0,
  }));
  const crimsonBeacon = track(new THREE.MeshStandardMaterial({
    color: 0xff221a, emissive: new THREE.Color(0xff1e16), emissiveIntensity: 2.6, roughness: 0.24,
  }));

  const createFluorescentMaterial = (colorHex: number, intensity = 1.8) =>
    new THREE.MeshStandardMaterial({
      color: 0xece8dc,
      emissive: new THREE.Color(colorHex),
      emissiveIntensity: intensity,
      roughness: 0.28,
      metalness: 0.02,
    });

  // ============================================================================
  // 21-IMAGE REFERENCE PACK PROCEDURAL PBR MATERIALS
  // ============================================================================

  // 1. Backrooms Burgundy Office Carpet & Gray-Taupe Classic Carpet
  const backroomsRedCarpet = (() => {
    const [c, ctx] = createCanvas(256);
    const rng = new SeededRandom(1401);
    ctx.fillStyle = '#5e2329';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4500; i++) {
      ctx.fillStyle = rng.chance(0.5) ? 'rgba(32,10,14,0.22)' : 'rgba(148,68,74,0.14)';
      ctx.fillRect(rng.range(0, 256), rng.range(0, 256), 2, 2);
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 3, 3, aniso, true, textures),
      roughness: 0.94,
      metalness: 0,
    }));
  })();

  const backroomsGrayCarpet = (() => {
    const [c, ctx] = createCanvas(256);
    const rng = new SeededRandom(1402);
    ctx.fillStyle = '#757168';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4500; i++) {
      ctx.fillStyle = rng.chance(0.5) ? 'rgba(42,40,36,0.2)' : 'rgba(165,160,150,0.16)';
      ctx.fillRect(rng.range(0, 256), rng.range(0, 256), 2, 2);
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 3, 3, aniso, true, textures),
      roughness: 0.95,
      metalness: 0,
    }));
  })();

  // 2. Poolrooms Curved Corridor Glossy Cream Brick Tile + Green-Teal Speckled Mosaic Floor
  const poolBrickCream = (() => {
    const [c, ctx] = createCanvas(512);
    const [cH, hCtx] = createCanvas(512);
    const rng = new SeededRandom(2101);
    ctx.fillStyle = '#d4c9ab';
    ctx.fillRect(0, 0, 512, 512);
    hCtx.fillStyle = '#bcbcbc';
    hCtx.fillRect(0, 0, 512, 512);
    const rowH = 32;
    const colW = 86;
    for (let y = 0; y < 512; y += rowH) {
      const off = (y / rowH) % 2 === 0 ? 0 : colW * 0.5;
      for (let x = -colW; x < 512 + colW; x += colW) {
        const d = rng.range(-7, 7);
        ctx.fillStyle = `rgb(${Math.round(212 + d)},${Math.round(202 + d)},${Math.round(172 + d)})`;
        ctx.fillRect(x + off + 2, y + 2, colW - 4, rowH - 4);
      }
      ctx.fillStyle = '#928870';
      ctx.fillRect(0, y, 512, 2);
      hCtx.fillStyle = '#303030';
      hCtx.fillRect(0, y, 512, 3);
      for (let x = -colW; x < 512 + colW; x += colW) {
        ctx.fillRect(x + off, y, 2, rowH);
        hCtx.fillRect(x + off, y, 3, rowH);
      }
    }
    bakeVerticalAO(ctx, 512, 512, 0.35);
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 2, 1, aniso, true, textures, true),
      normalMap: makeTex(heightToNormalCanvas(cH, 2.2), 2, 1, aniso, false, textures, true),
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 0.2,
      metalness: 0.06,
      envMapIntensity: 1.4,
    }));
  })();

  const poolMosaicGreen = (() => {
    const [c, ctx] = createCanvas(512);
    const [cH, hCtx] = createCanvas(512);
    const rng = new SeededRandom(2102);
    const step = 16;
    const palette = ['#4c6e66', '#618278', '#7c9a8e', '#3c5952', '#95aba0', '#58786e'];
    hCtx.fillStyle = '#b4b4b4';
    hCtx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += step) {
      for (let x = 0; x < 512; x += step) {
        ctx.fillStyle = rng.pick(palette);
        ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
        hCtx.strokeStyle = '#323232';
        hCtx.strokeRect(x, y, step, step);
      }
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 3, 3, aniso, true, textures),
      normalMap: makeTex(heightToNormalCanvas(cH, 2.0), 3, 3, aniso, false, textures),
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughness: 0.42,
      metalness: 0.04,
    }));
  })();

  // 3. Retro School Orange-Stripe Corridor Wall, Mustard Lockers, Rosy Terrazzo, Lab Sign, Yellow Table, Striped Curtains
  const schoolOrangeStripeWall = (() => {
    const [c, ctx] = createCanvas(512);
    ctx.fillStyle = '#dad4c8';
    ctx.fillRect(0, 0, 512, 512);
    // Iconic horizontal retro burnt-orange & golden stripes
    ctx.fillStyle = '#d4742a';
    ctx.fillRect(0, 215, 512, 34);
    ctx.fillStyle = '#b8501c';
    ctx.fillRect(0, 255, 512, 16);
    ctx.fillStyle = '#e5a44c';
    ctx.fillRect(0, 200, 512, 11);
    // Dark brown institutional baseboard
    ctx.fillStyle = '#2d2420';
    ctx.fillRect(0, 484, 512, 28);
    bakeVerticalAO(ctx, 512, 512, 0.45);
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 2, 1, aniso, true, textures, true),
      roughness: 0.62,
      metalness: 0.02,
    }));
  })();

  const schoolLockerOrange = (() => {
    const [c, ctx] = createCanvas(256, 512);
    ctx.fillStyle = '#cf8934';
    ctx.fillRect(0, 0, 256, 512);
    ctx.strokeStyle = '#6c4212';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 248, 504);
    // Louver vent slits top and bottom
    ctx.fillStyle = '#3b240c';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(48, 42 + i * 14, 160, 6);
      ctx.fillRect(48, 390 + i * 14, 160, 6);
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 1, 1, aniso, true, textures, true),
      roughness: 0.42,
      metalness: 0.55,
    }));
  })();

  const schoolTerrazzoRose = (() => {
    const [c, ctx] = createCanvas(512);
    const rng = new SeededRandom(3105);
    ctx.fillStyle = '#b49890';
    ctx.fillRect(0, 0, 512, 512);
    const flecks = ['#8f726a', '#d6c2ba', '#6e5854', '#c9a696', '#e6dcd4'];
    for (let i = 0; i < 4200; i++) {
      ctx.fillStyle = rng.pick(flecks);
      ctx.fillRect(rng.range(0, 512), rng.range(0, 512), rng.range(2, 5), rng.range(2, 5));
    }
    ctx.strokeStyle = 'rgba(72,56,52,0.35)';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 512; i += 128) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 2, 2, aniso, true, textures),
      roughness: 0.18,
      metalness: 0.09,
      envMapIntensity: 1.45,
    }));
  })();

  const schoolLabSign = genSignMaterial('↑ LABS 119-24', 'CORRIDOR B · SCIENCE WING', '#e8eef5', '#1d3254', 0.45, aniso, textures, materials);
  const schoolYellowTable = track(new THREE.MeshStandardMaterial({ color: 0xe6c832, roughness: 0.36, metalness: 0.04 }));
  const schoolCurtainStriped = (() => {
    const [c, ctx] = createCanvas(256);
    for (let x = 0; x < 256; x += 24) {
      ctx.fillStyle = (x / 24) % 2 === 0 ? '#1e242c' : '#d6d4cc';
      ctx.fillRect(x, 0, 24, 256);
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 2, 1, aniso, true, textures),
      roughness: 0.88,
    }));
  })();

  // 4. Arcade Swirling Carpet, Black/White Checkered Ceiling, Emerald/Purple Wall, Star Doorway & Navy Star Cinema Carpet
  const arcadeSwirlCarpet = (() => {
    const [c, ctx] = createCanvas(512);
    const rng = new SeededRandom(3999);
    ctx.fillStyle = '#240c0c';
    ctx.fillRect(0, 0, 512, 512);
    const colors = ['#b8281c', '#d85c24', '#8f1b16', '#e08632', '#381214'];
    for (let i = 0; i < 160; i++) {
      const cx = rng.range(0, 512);
      const cy = rng.range(0, 512);
      const r = rng.range(18, 56);
      ctx.strokeStyle = rng.pick(colors);
      ctx.lineWidth = rng.range(5, 13);
      ctx.beginPath();
      ctx.arc(cx, cy, r, rng.range(0, Math.PI), rng.range(Math.PI, Math.PI * 2.4));
      ctx.stroke();
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 2, 2, aniso, true, textures),
      roughness: 0.92,
      metalness: 0,
    }));
  })();

  const arcadeCheckerCeiling = (() => {
    const [c, ctx] = createCanvas(512);
    const t = 128;
    for (let y = 0; y < 512; y += t) {
      for (let x = 0; x < 512; x += t) {
        ctx.fillStyle = ((x + y) / t) % 2 === 0 ? '#121316' : '#dcd9cf';
        ctx.fillRect(x, y, t, t);
      }
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 2, 2, aniso, true, textures),
      roughness: 0.72,
    }));
  })();

  const arcadeTwoToneWall = (() => {
    const [c, ctx] = createCanvas(512);
    ctx.fillStyle = '#15723c'; // Emerald green upper half
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = '#3c1e6e'; // Royal purple lower half
    ctx.fillRect(0, 256, 512, 256);
    ctx.fillStyle = '#120d1c';
    ctx.fillRect(0, 250, 512, 10);
    ctx.fillRect(0, 488, 512, 24);
    bakeVerticalAO(ctx, 512, 512, 0.55);
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 2, 1, aniso, true, textures, true),
      roughness: 0.65,
    }));
  })();

  const arcadeStarDoorway = (() => {
    const [c, ctx] = createCanvas(256, 512);
    const rng = new SeededRandom(4011);
    ctx.fillStyle = '#14161e';
    ctx.fillRect(0, 0, 256, 512);
    ctx.fillStyle = '#eef2f7';
    for (let i = 0; i < 65; i++) {
      const x = rng.range(16, 240);
      const y = rng.range(16, 496);
      const r = rng.range(5, 13);
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (k * 4 * Math.PI) / 5 - Math.PI / 2;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 1, 1, aniso, true, textures, true),
      roughness: 0.6,
    }));
  })();

  const arcadeStarCarpet = (() => {
    const [c, ctx] = createCanvas(512);
    const rng = new SeededRandom(4012);
    ctx.fillStyle = '#13224a'; // Deep cinema navy carpet
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = rng.chance(0.5) ? 'rgba(8,14,32,0.3)' : 'rgba(38,60,115,0.22)';
      ctx.fillRect(rng.range(0, 512), rng.range(0, 512), 2, 2);
    }
    // Golden cinema stars scattered across navy carpet
    for (let i = 0; i < 48; i++) {
      const x = rng.range(20, 492);
      const y = rng.range(20, 492);
      const r = rng.range(6, 12);
      ctx.fillStyle = rng.chance(0.75) ? '#cfa44c' : '#8f3028';
      ctx.beginPath();
      for (let k = 0; k < 5; k++) {
        const a = (k * 4 * Math.PI) / 5 - Math.PI / 2;
        const px = x + Math.cos(a) * r;
        const py = y + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 2, 2, aniso, true, textures),
      roughness: 0.94,
    }));
  })();

  const arcadeTerracotta = track(new THREE.MeshStandardMaterial({ color: 0x7c504a, roughness: 0.72, metalness: 0.04 }));

  // 5. Library ("THE END") Carpet, Packed Colorful Bookshelves, Yellow "THE END" Fascia, Sage Pillars, Orange Chairs
  const libraryCarpet = (() => {
    const [c, ctx] = createCanvas(256);
    const rng = new SeededRandom(5011);
    ctx.fillStyle = '#6c6a60';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 5000; i++) {
      ctx.fillStyle = rng.chance(0.5) ? 'rgba(42,40,36,0.2)' : 'rgba(155,150,140,0.18)';
      ctx.fillRect(rng.range(0, 256), rng.range(0, 256), 2, 2);
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 3, 3, aniso, true, textures),
      roughness: 0.95,
    }));
  })();

  const libraryBookshelf = (() => {
    const [c, ctx] = createCanvas(512, 512);
    const rng = new SeededRandom(5012);
    ctx.fillStyle = '#241a12';
    ctx.fillRect(0, 0, 512, 512);
    const spineColors = ['#8c2b26', '#284a6b', '#2d5c3e', '#c29238', '#52345e', '#b55a2c', '#d8cfbe', '#3e4248'];
    const shelfH = 84;
    for (let row = 0; row < 6; row++) {
      const sy = row * shelfH;
      // Oak wooden shelf plank
      ctx.fillStyle = '#b48752';
      ctx.fillRect(0, sy + shelfH - 12, 512, 12);
      // Row of packed colorful books
      let bx = 6;
      while (bx < 502) {
        const bw = Math.floor(rng.range(9, 21));
        const bh = Math.floor(rng.range(48, 68));
        if (rng.chance(0.9)) {
          ctx.fillStyle = rng.pick(spineColors);
          ctx.fillRect(bx, sy + shelfH - 12 - bh, bw - 1, bh);
          ctx.fillStyle = 'rgba(255,245,220,0.35)';
          ctx.fillRect(bx + 2, sy + shelfH - 12 - bh + 8, bw - 5, 4);
        }
        bx += bw + 1;
      }
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 1, 1, aniso, true, textures, true),
      roughness: 0.72,
    }));
  })();

  const libraryEndHeader = (() => {
    const [c, ctx] = createCanvas(512, 128);
    ctx.fillStyle = '#dfc86c';
    ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#242016';
    ctx.font = '700 54px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('THE END', 256, 68);
    const tex = makeTex(c, 1, 1, aniso, true, textures, true);
    return track(new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffeaa0),
      emissiveIntensity: 0.35,
      roughness: 0.45,
    }));
  })();

  const libraryGreenPillar = track(new THREE.MeshStandardMaterial({ color: 0x6c7c52, roughness: 0.74 }));
  const libraryOrangeChair = track(new THREE.MeshStandardMaterial({ color: 0xd46a2c, roughness: 0.56 }));

  // 6. Indoor Kids Playplace Turf Carpet, Glossy Blue River, Sky/Cloud/Hill Daycare Mural, Wood Bark, Purple Slide
  const playroomTurf = (() => {
    const [c, ctx] = createCanvas(512);
    const rng = new SeededRandom(6011);
    const tile = 128;
    for (let y = 0; y < 512; y += tile) {
      for (let x = 0; x < 512; x += tile) {
        const alt = ((x + y) / tile) % 2 === 0;
        ctx.fillStyle = alt ? '#5e9642' : '#74ad52';
        ctx.fillRect(x, y, tile, tile);
      }
    }
    for (let i = 0; i < 6500; i++) {
      ctx.fillStyle = rng.chance(0.5) ? 'rgba(35,70,22,0.18)' : 'rgba(175,220,115,0.14)';
      ctx.fillRect(rng.range(0, 512), rng.range(0, 512), 2, 3);
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 2, 2, aniso, true, textures),
      roughness: 0.9,
    }));
  })();

  const playroomBlueRiver = track(new THREE.MeshStandardMaterial({
    color: 0x1652c8,
    roughness: 0.14,
    metalness: 0.08,
  }));

  const playroomSkyMural = (() => {
    const [c, ctx] = createCanvas(512, 512);
    const sky = ctx.createLinearGradient(0, 0, 0, 340);
    sky.addColorStop(0, '#1d86cc');
    sky.addColorStop(0.65, '#6cc4e8');
    sky.addColorStop(1, '#bce4f2');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 512, 512);
    // Fluffy painted clouds
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (const [cx, cy, r] of [[90, 95, 34], [130, 90, 42], [170, 98, 30], [340, 125, 38], [385, 118, 46], [425, 130, 32]] as const) {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
    }
    // Rolling painted green hills along bottom third
    ctx.fillStyle = '#5c8c42';
    ctx.beginPath();
    ctx.moveTo(0, 360);
    ctx.quadraticCurveTo(128, 290, 256, 350);
    ctx.quadraticCurveTo(384, 405, 512, 345);
    ctx.lineTo(512, 512);
    ctx.lineTo(0, 512);
    ctx.closePath();
    ctx.fill();
    // Painted dark green foreground hill
    ctx.fillStyle = '#477234';
    ctx.beginPath();
    ctx.moveTo(0, 415);
    ctx.quadraticCurveTo(220, 355, 512, 415);
    ctx.lineTo(512, 512);
    ctx.lineTo(0, 512);
    ctx.closePath();
    ctx.fill();
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 1, 1, aniso, true, textures, true),
      roughness: 0.78,
    }));
  })();

  const playroomWoodBark = (() => {
    const [c, ctx] = createCanvas(256);
    const rng = new SeededRandom(6012);
    ctx.fillStyle = '#b48758';
    ctx.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 256; x += 28) {
      ctx.fillStyle = x % 56 === 0 ? 'rgba(130,86,46,0.35)' : 'rgba(220,185,138,0.22)';
      ctx.fillRect(x, 0, 16, 256);
    }
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = 'rgba(72,44,20,0.2)';
      ctx.fillRect(rng.range(0, 256), rng.range(0, 256), 2, rng.range(12, 42));
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 1, 2, aniso, true, textures),
      roughness: 0.72,
    }));
  })();

  const playroomPurpleSlide = track(new THREE.MeshStandardMaterial({ color: 0x6b3a82, roughness: 0.34, metalness: 0.06 }));

  // 7. Abandoned Giant Supermarket Scuffed Beige Tile Floor, Green/Brown Striped Wall, Blue Retail Carpet
  const supermarketTileFloor = (() => {
    const [c, ctx] = createCanvas(512);
    const [cH, hCtx] = createCanvas(512);
    const rng = new SeededRandom(7011);
    const tile = 64;
    hCtx.fillStyle = '#9e9e9e';
    hCtx.fillRect(0, 0, 512, 512);
    for (let y = 0; y < 512; y += tile) {
      for (let x = 0; x < 512; x += tile) {
        const d = rng.range(-8, 8);
        ctx.fillStyle = `rgb(${Math.round(178 + d)},${Math.round(162 + d)},${Math.round(126 + d)})`;
        ctx.fillRect(x, y, tile, tile);
      }
    }
    // Scuffs, adhesive marks, and occasional missing dark tile patch like the reference image!
    for (let i = 0; i < 12; i++) {
      const px = rng.range(20, 490);
      const py = rng.range(20, 490);
      const r = rng.range(18, 52);
      const g = ctx.createRadialGradient(px, py, 2, px, py, r);
      g.addColorStop(0, 'rgba(58,48,32,0.38)');
      g.addColorStop(1, 'rgba(58,48,32,0)');
      ctx.fillStyle = g;
      ctx.fillRect(px - r, py - r, r * 2, r * 2);
    }
    ctx.fillStyle = '#2d2820';
    ctx.fillRect(192, 128, 22, 12);
    ctx.strokeStyle = 'rgba(72,62,42,0.4)';
    ctx.lineWidth = 2;
    hCtx.strokeStyle = '#383838';
    hCtx.lineWidth = 2;
    for (let i = 0; i <= 512; i += tile) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 512); ctx.moveTo(0, i); ctx.lineTo(512, i); ctx.stroke();
      hCtx.beginPath(); hCtx.moveTo(i, 0); hCtx.lineTo(i, 512); hCtx.moveTo(0, i); hCtx.lineTo(512, i); hCtx.stroke();
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 2, 2, aniso, true, textures),
      normalMap: makeTex(heightToNormalCanvas(cH, 1.8), 2, 2, aniso, false, textures),
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.22,
      metalness: 0.06,
      envMapIntensity: 1.4,
    }));
  })();

  const supermarketWall = (() => {
    const [c, ctx] = createCanvas(512);
    ctx.fillStyle = '#aba084';
    ctx.fillRect(0, 0, 512, 512);
    // Iconic perimeter forest-green & dark-brown store stripes from the reference photo
    ctx.fillStyle = '#1e4234';
    ctx.fillRect(0, 72, 512, 54);
    ctx.fillStyle = '#3b2d1f';
    ctx.fillRect(0, 146, 512, 22);
    ctx.fillStyle = '#826b42';
    ctx.fillRect(0, 412, 512, 16);
    bakeVerticalAO(ctx, 512, 512, 0.62);
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 2, 1, aniso, true, textures, true),
      roughness: 0.78,
      envMapIntensity: 0.65,
    }));
  })();

  const supermarketBlueCarpet = (() => {
    const [c, ctx] = createCanvas(256);
    const rng = new SeededRandom(7012);
    ctx.fillStyle = '#1b3f75';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = rng.chance(0.5) ? 'rgba(10,22,48,0.28)' : 'rgba(65,112,182,0.22)';
      ctx.fillRect(rng.range(0, 256), rng.range(0, 256), 2, 2);
    }
    return track(new THREE.MeshStandardMaterial({
      map: makeTex(c, 3, 3, aniso, true, textures),
      roughness: 0.92,
      envMapIntensity: 0.45,
    }));
  })();

  // 8. Emerald Corridor Glossy Floor + Neon Baseboard Strip + Frosted Rainbow Glass-Block Wall
  const emeraldGlossFloor = track(new THREE.MeshStandardMaterial({
    color: 0x0a100c,
    roughness: 0.1,
    metalness: 0.24,
    envMapIntensity: 1.75,
  }));

  const emeraldDarkWall = track(new THREE.MeshStandardMaterial({
    color: 0x090c0a,
    roughness: 0.72,
    metalness: 0.05,
  }));

  const emeraldBaseboardLight = track(new THREE.MeshStandardMaterial({
    color: 0x3cff94,
    emissive: new THREE.Color(0x18ff6e),
    emissiveIntensity: 3.4,
    roughness: 0.2,
  }));

  const glassBlockRainbow = (() => {
    const [c, ctx] = createCanvas(512, 256);
    // Smooth backlit gradient from lime-green -> golden amber -> coral orange matching the reference tunnel!
    const grad = ctx.createLinearGradient(0, 0, 512, 0);
    grad.addColorStop(0.0, '#6ce868');
    grad.addColorStop(0.32, '#c8d658');
    grad.addColorStop(0.65, '#e89b4c');
    grad.addColorStop(1.0, '#d6684a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);
    // Square frosted glass block mortar grid + inner specular bevels
    const block = 32;
    for (let y = 0; y < 256; y += block) {
      for (let x = 0; x < 512; x += block) {
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 4, y + 4, block - 8, block - 8);
        ctx.strokeStyle = 'rgba(26,24,22,0.85)';
        ctx.lineWidth = 4;
        ctx.strokeRect(x, y, block, block);
      }
    }
    const tex = makeTex(c, 1, 1, aniso, true, textures, true);
    return track(new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.55,
      roughness: 0.22,
      metalness: 0.08,
    }));
  })();

  // 9. Ruined Daylight Mall Snow Drift (from collapsed skylight reference photo)
  const mallSnowDrift = track(new THREE.MeshStandardMaterial({
    color: 0xd8e6f2,
    roughness: 0.88,
    metalness: 0.02,
  }));

  // 10. Dynamic Smeared Crimson 3D Corridor Wall Graffiti + 1996 Exit Clearance Terminal CRT
  const [graffitiCanvas, graffitiCtx] = createCanvas(512, 256);
  const paintGraffitiCanvas = (headline: string, subline: string) => {
    graffitiCtx.clearRect(0, 0, 512, 256);
    // Subtle dark crimson grime wash behind the smeared letters
    const wash = graffitiCtx.createRadialGradient(256, 128, 22, 256, 128, 235);
    wash.addColorStop(0, 'rgba(32, 4, 4, 0.56)');
    wash.addColorStop(0.7, 'rgba(22, 3, 3, 0.24)');
    wash.addColorStop(1, 'rgba(0, 0, 0, 0)');
    graffitiCtx.fillStyle = wash;
    graffitiCtx.fillRect(0, 0, 512, 256);

    graffitiCtx.save();
    graffitiCtx.textAlign = 'center';
    graffitiCtx.textBaseline = 'middle';

    // Smeared ghosted shadow pass
    graffitiCtx.fillStyle = 'rgba(40, 2, 2, 0.85)';
    graffitiCtx.font = '900 44px Georgia, serif';
    graffitiCtx.fillText(headline, 260, 108);

    // Jagged crimson foreground scrawl
    graffitiCtx.fillStyle = '#c81c14';
    graffitiCtx.font = '900 44px Georgia, serif';
    graffitiCtx.fillText(headline, 256, 104);

    // Secondary mocking line
    graffitiCtx.fillStyle = '#e03628';
    graffitiCtx.font = '700 24px monospace';
    graffitiCtx.fillText(subline, 256, 162);

    // Painted vertical crimson drips beneath lettering
    const dripRng = new SeededRandom(headline.length * 733 + 19);
    for (let i = 0; i < 24; i++) {
      const dx = 72 + dripRng.range(0, 368);
      const dy = 112 + dripRng.range(0, 32);
      const dh = dripRng.range(16, 78);
      const dw = dripRng.range(2, 4.5);
      graffitiCtx.fillStyle = dripRng.chance(0.55) ? 'rgba(162, 18, 14, 0.82)' : 'rgba(95, 8, 8, 0.72)';
      graffitiCtx.fillRect(dx, dy, dw, dh);
      graffitiCtx.beginPath();
      graffitiCtx.arc(dx + dw * 0.5, dy + dh, dw * 0.75, 0, Math.PI * 2);
      graffitiCtx.fill();
    }

    // Angry jagged scratch underline
    graffitiCtx.strokeStyle = 'rgba(195, 24, 18, 0.75)';
    graffitiCtx.lineWidth = 3;
    graffitiCtx.beginPath();
    graffitiCtx.moveTo(64, 188);
    graffitiCtx.lineTo(188, 194);
    graffitiCtx.lineTo(318, 184);
    graffitiCtx.lineTo(448, 191);
    graffitiCtx.stroke();
    graffitiCtx.restore();
  };
  paintGraffitiCanvas('I SEE YOU', 'THERE IS NO EXIT');
  const graffitiTex = makeTex(graffitiCanvas, 1, 1, aniso, true, textures, true);
  const nameGraffitiMat = track(new THREE.MeshBasicMaterial({
    map: graffitiTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    side: THREE.DoubleSide,
  }));

  const [termCanvas, termCtx] = createCanvas(512, 320);
  const paintIntakeTerminal = (hijacked: boolean, tag: string) => {
    termCtx.fillStyle = hijacked ? '#140404' : '#05140c';
    termCtx.fillRect(0, 0, 512, 320);
    // Subtle CRT scanlines
    termCtx.fillStyle = 'rgba(0,0,0,0.28)';
    for (let y = 0; y < 320; y += 4) termCtx.fillRect(0, y, 512, 2);

    termCtx.strokeStyle = hijacked ? '#e5382c' : '#32d97b';
    termCtx.lineWidth = 3;
    termCtx.strokeRect(14, 14, 484, 292);

    termCtx.fillStyle = hijacked ? '#ff4638' : '#4ef596';
    termCtx.font = '700 22px monospace';
    termCtx.fillText(hijacked ? 'SECTOR 0 // ACCESS REVOKED' : 'SECTOR 0 // EXIT CLEARANCE', 32, 56);

    termCtx.fillStyle = hijacked ? '#ff9488' : '#a8f7c8';
    termCtx.font = '600 18px monospace';
    if (hijacked) {
      termCtx.fillText(`SUBJECT LOGGED: ${tag}`, 32, 114);
      termCtx.fillText('EMERGENCY EXIT #01: DOES NOT EXIST', 32, 152);
      termCtx.fillText('STATUS: WATCHING YOU', 32, 196);
      termCtx.fillStyle = '#ff382c';
      termCtx.font = '700 26px monospace';
      termCtx.fillText(`YOU CANNOT LEAVE, ${tag}`, 32, 258);
    } else {
      termCtx.fillText('FACILITY VISITOR LOG (1996)', 32, 108);
      termCtx.fillText('SIGN OPERATOR NAME TO UNLOCK', 32, 144);
      termCtx.fillText('EMERGENCY EXIT DOOR #01', 32, 174);
      termCtx.fillStyle = '#32d97b';
      termCtx.font = '700 22px monospace';
      termCtx.fillText('> PRESS [SPACE] TO SIGN IN_', 32, 252);
    }
  };
  paintIntakeTerminal(false, 'UNKNOWN');
  const termTex = makeTex(termCanvas, 1, 1, aniso, true, textures, true);
  const intakeTerminalScreen = track(new THREE.MeshStandardMaterial({
    map: termTex,
    emissiveMap: termTex,
    emissive: new THREE.Color(0x4ef596),
    emissiveIntensity: 1.25,
    roughness: 0.28,
    metalness: 0.08,
  }));

  /**
   * Live 3D World Identity Hijack: repaints all corrupted signage, chalkboards, directories,
   * static CRT monitors, the facility terminal, and the 3D wall graffiti decal IN PLACE!
   */
  const stampCustomGraffiti = (headline: string, subline: string) => {
    paintGraffitiCanvas(
      headline.trim().toUpperCase().slice(0, 34) || 'WE SEE YOU',
      subline.trim().toUpperCase().slice(0, 38) || 'DO NOT TURN AROUND',
    );
    graffitiTex.needsUpdate = true;
  };

  const stampPlayerIdentity = (rawName: string | null, city: string) => {
    const hasName = Boolean(rawName && rawName.trim().length >= 2);
    const upperName = hasName ? rawName!.trim().toUpperCase().slice(0, 16) : '';
    const upperCity = (city || 'HERE').toUpperCase().slice(0, 16);

    // 1. Repaint 3D Corridor Wall Graffiti
    paintGraffitiCanvas(
      hasName ? `I KNOW YOU, ${upperName}` : `WATCHING ${upperCity}`,
      hasName ? `${upperName} IS TRAPPED HERE` : 'NO NAME WILL HIDE YOU',
    );
    graffitiTex.needsUpdate = true;

    // 2. Hijack the Backrooms Intake Terminal CRT to crimson
    paintIntakeTerminal(true, hasName ? upperName : upperCity);
    intakeTerminalScreen.emissive.setHex(0xff3b30);
    termTex.needsUpdate = true;

    // 3. Repaint all 4 Corrupted Signs across the entire labyrinth in-place!
    const signPairs: Array<[string, string, string]> = hasName
      ? [
          [`NO EXIT, ${upperName}`, 'YOU CANNOT ESCAPE', '#ff3b30'],
          [`TURN AROUND, ${upperName}`, 'I AM RIGHT BEHIND YOU', '#ff4d42'],
          [`PATHETIC, ${upperName}`, 'STOP WALKING IN CIRCLES', '#e88e18'],
          [`FOUND YOU, ${upperName}`, `WATCHING FROM ${upperCity}`, '#ff3b30'],
        ]
      : [
          ['NO EXIT', `STILL IN ${upperCity}?`, '#ff3b30'],
          ['COWARD', 'REFUSING TO GIVE YOUR NAME', '#ff4d42'],
          ['I SEE YOU', 'BEHIND THAT SCREEN', '#e88e18'],
          ['NOT SAFE', 'THE WALLS KNOW YOU', '#ff3b30'],
        ];

    corruptedSigns.forEach((mat, idx) => {
      const tex = mat.map as THREE.CanvasTexture | null;
      const img = tex?.image as HTMLCanvasElement | undefined;
      if (!tex || !img || typeof img.getContext !== 'function') return;
      const ctx = img.getContext('2d');
      if (!ctx) return;
      const [title, sub, fg] = signPairs[idx % signPairs.length];
      ctx.fillStyle = '#180505';
      ctx.fillRect(0, 0, img.width, img.height);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 8;
      ctx.strokeRect(10, 10, img.width - 20, img.height - 20);
      ctx.fillStyle = fg;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = title.length > 14 ? '800 40px monospace' : '800 54px monospace';
      ctx.fillText(title, img.width * 0.5, img.height * 0.43);
      ctx.fillStyle = '#ffd2c8';
      ctx.font = '700 22px monospace';
      ctx.fillText(sub, img.width * 0.5, img.height * 0.76);
      tex.needsUpdate = true;
    });

    // 4. Repaint Corrupted School Chalkboard in-place
    const chalkTex = chalkboardCorrupted.map as THREE.CanvasTexture | null;
    const chalkImg = chalkTex?.image as HTMLCanvasElement | undefined;
    if (chalkTex && chalkImg && typeof chalkImg.getContext === 'function') {
      const ctx = chalkImg.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#19261d';
        ctx.fillRect(0, 0, chalkImg.width, chalkImg.height);
        ctx.fillStyle = 'rgba(255, 110, 96, 0.92)';
        ctx.textAlign = 'center';
        ctx.font = '700 32px Georgia, serif';
        ctx.fillText(hasName ? `SIT DOWN, ${upperName}.` : 'YOU FAILED AGAIN.', chalkImg.width * 0.5, 92);
        ctx.font = '600 22px monospace';
        ctx.fillStyle = 'rgba(240, 232, 220, 0.85)';
        ctx.fillText(
          hasName ? `EVERYONE KNOWS YOU ARE WEAK, ${upperName}` : `STILL HIDING IN ${upperCity}?`,
          chalkImg.width * 0.5,
          148,
        );
        ctx.fillStyle = 'rgba(225, 58, 48, 0.9)';
        ctx.fillText('THERE IS NO BELL. YOU NEVER LEAVE.', chalkImg.width * 0.5, 204);
        chalkTex.needsUpdate = true;
      }
    }

    // 5. Repaint Corrupted Mall Directory & Static CRT Screen
    const dirTex = directoryCorrupted.map as THREE.CanvasTexture | null;
    const dirImg = dirTex?.image as HTMLCanvasElement | undefined;
    if (dirTex && dirImg && typeof dirImg.getContext === 'function') {
      const ctx = dirImg.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#180608';
        ctx.fillRect(0, 0, dirImg.width, dirImg.height);
        ctx.strokeStyle = '#ff4238';
        ctx.lineWidth = 6;
        ctx.strokeRect(12, 12, dirImg.width - 24, dirImg.height - 24);
        ctx.fillStyle = '#ff4238';
        ctx.textAlign = 'center';
        ctx.font = '800 32px monospace';
        ctx.fillText(hasName ? `TARGET: ${upperName}` : `LOCATION: ${upperCity}`, dirImg.width * 0.5, 92);
        ctx.fillStyle = '#ffaba2';
        ctx.font = '700 22px monospace';
        ctx.fillText('YOU ARE HERE · FOREVER', dirImg.width * 0.5, 152);
        ctx.fillText('ALL EXITS SEALED', dirImg.width * 0.5, 204);
        dirTex.needsUpdate = true;
      }
    }

    const crtTex = crtStaticScreen.map as THREE.CanvasTexture | null;
    const crtImg = crtTex?.image as HTMLCanvasElement | undefined;
    if (crtTex && crtImg && typeof crtImg.getContext === 'function') {
      const ctx = crtImg.getContext('2d');
      if (ctx) {
        ctx.fillStyle = 'rgba(18, 4, 6, 0.72)';
        ctx.fillRect(0, 0, crtImg.width, crtImg.height);
        ctx.fillStyle = '#ff4e42';
        ctx.textAlign = 'center';
        ctx.font = '800 26px monospace';
        ctx.fillText(hasName ? `I SEE YOU, ${upperName}` : `I SEE ${upperCity}`, crtImg.width * 0.5, crtImg.height * 0.45);
        ctx.fillStyle = '#ffd0c8';
        ctx.font = '700 16px monospace';
        ctx.fillText('STOP STARING AT THE SCREEN', crtImg.width * 0.5, crtImg.height * 0.68);
        crtStaticScreen.emissive.setHex(0xff5248);
        crtTex.needsUpdate = true;
      }
    }
  };

  return {
    hallwayWall,
    hallwayWallStained,
    hallwayPillar,
    hallwayCarpet,
    acousticCeiling,
    baseboard,
    wetPuddle,
    aoContactShadow,
    mallTerrazzo,
    mallFascia,
    mallWallPlaster,
    mallAccentTeal,
    mallAccentRose,
    mallColumn,
    mallCeilingVault,
    skylightGlass,
    fountainWater,
    escalatorStep,
    poolTileWhite,
    poolTileAqua,
    poolWaterSurface,
    poolWaterDark,
    poolWaterRippleOverlay,
    schoolLinoleum,
    schoolWall,
    lockerMetal,
    chalkboardNormal,
    chalkboardCorrupted,
    schoolClockFace,
    schoolBulletin,
    parkingConcreteFloor,
    parkingConcreteWall,
    parkingPillar,
    hazardStripe,
    houseWallpaper,
    houseBedroomWall,
    houseWoodFloor,
    houseKitchenFloor,
    houseCeiling,
    houseRug,
    houseTrimWhite,
    houseFabricSofa,
    houseBedSheet,
    housePillow,
    houseCountertop,
    houseCabinetWood,
    houseApplianceWhite,
    houseCurtain,
    housePainting,
    houseNightSky,
    crtStaticScreen,
    monsterSuit,
    monsterHood,
    monsterRustedSteel,
    monsterChromeBuckle,
    monsterGoggleLens,
    monsterHose,
    doorWoodPanel,
    brassHardware,
    storefrontShutter,
    storefrontGlass,
    darkInterior,
    brushedAluminum,
    darkSteel,
    warmWood,
    soil,
    palmLeaf,
    exitSignRed,
    exitSignGreen,
    directoryMap,
    directoryCorrupted,
    vendingFront,
    cautionYellow,
    neonSigns,
    corruptedSigns,
    mannequinPorcelain,
    fluorescentTubeOff,
    shadowEntity,
    crimsonBeacon,
    backroomsRedCarpet,
    backroomsGrayCarpet,
    poolBrickCream,
    poolMosaicGreen,
    schoolOrangeStripeWall,
    schoolLockerOrange,
    schoolTerrazzoRose,
    schoolLabSign,
    schoolYellowTable,
    schoolCurtainStriped,
    arcadeSwirlCarpet,
    arcadeCheckerCeiling,
    arcadeTwoToneWall,
    arcadeStarDoorway,
    arcadeStarCarpet,
    arcadeTerracotta,
    libraryCarpet,
    libraryBookshelf,
    libraryEndHeader,
    libraryGreenPillar,
    libraryOrangeChair,
    playroomTurf,
    playroomBlueRiver,
    playroomSkyMural,
    playroomWoodBark,
    playroomPurpleSlide,
    supermarketTileFloor,
    supermarketWall,
    supermarketBlueCarpet,
    emeraldGlossFloor,
    emeraldDarkWall,
    emeraldBaseboardLight,
    glassBlockRainbow,
    mallSnowDrift,
    nameGraffitiMat,
    intakeTerminalScreen,
    stampPlayerIdentity,
    stampCustomGraffiti,
    createFluorescentMaterial,
    synthesizeLevelMaterials: (spec: SynthesizedLevelBlueprint): SynthesizedMaterialPack => {
      const localTextures: THREE.Texture[] = [];
      const localMaterials: THREE.Material[] = [];
      const rng = new SeededRandom(spec.seed ^ 0x5f3759df);
      const size = 256;

      const hslCss = (h: number, s: number, l: number) =>
        `hsl(${Math.round(((h % 1) + 1) % 1 * 360)}, ${Math.round(THREE.MathUtils.clamp(s, 0, 1) * 100)}%, ${Math.round(THREE.MathUtils.clamp(l, 0, 1) * 100)}%)`;

      const [wh, ws, wl] = spec.wallHsl;
      const [fh, fs, fl] = spec.floorHsl;
      const [ah, as, al] = spec.accentHsl;

      // 1. Procedural Wall Albedo + Height -> Normal
      const [wCanvas, wCtx] = createCanvas(size);
      const [wHCanvas, wHCtx] = createCanvas(size);
      wCtx.fillStyle = hslCss(wh, ws, wl);
      wCtx.fillRect(0, 0, size, size);
      wHCtx.fillStyle = '#808080';
      wHCtx.fillRect(0, 0, size, size);

      if (spec.wallPattern === 'vertical_stripe') {
        const stripeW = 16 + Math.floor(rng.next() * 16);
        for (let x = 0; x < size; x += stripeW) {
          const alt = ((x / stripeW) | 0) % 2 === 0;
          wCtx.fillStyle = alt ? hslCss(wh, ws * 1.15, wl * 1.12) : hslCss(wh, ws * 0.85, wl * 0.84);
          wCtx.fillRect(x, 0, stripeW, size);
          wHCtx.fillStyle = alt ? '#969696' : '#6c6c6c';
          wHCtx.fillRect(x, 0, stripeW, size);
        }
      } else if (spec.wallPattern === 'tile_grid') {
        const step = 32;
        for (let y = 0; y < size; y += step) {
          for (let x = 0; x < size; x += step) {
            const jitter = (rng.next() - 0.5) * 0.05;
            wCtx.fillStyle = hslCss(wh, ws, wl + jitter);
            wCtx.fillRect(x + 1, y + 1, step - 2, step - 2);
            wHCtx.fillStyle = '#9e9e9e';
            wHCtx.fillRect(x + 2, y + 2, step - 4, step - 4);
          }
        }
        wCtx.strokeStyle = hslCss(wh, ws * 0.5, wl * 0.45);
        wCtx.lineWidth = 2;
        wHCtx.strokeStyle = '#383838';
        wHCtx.lineWidth = 2;
        for (let p = 0; p <= size; p += step) {
          wCtx.beginPath(); wCtx.moveTo(p, 0); wCtx.lineTo(p, size); wCtx.stroke();
          wCtx.beginPath(); wCtx.moveTo(0, p); wCtx.lineTo(size, p); wCtx.stroke();
          wHCtx.beginPath(); wHCtx.moveTo(p, 0); wHCtx.lineTo(p, size); wHCtx.stroke();
          wHCtx.beginPath(); wHCtx.moveTo(0, p); wHCtx.lineTo(size, p); wHCtx.stroke();
        }
      } else if (spec.wallPattern === 'checker_optical') {
        const sq = 32;
        for (let y = 0; y < size; y += sq) {
          for (let x = 0; x < size; x += sq) {
            const odd = (((x / sq) | 0) + ((y / sq) | 0)) % 2 === 1;
            wCtx.fillStyle = odd ? hslCss(wh, ws * 0.45, Math.max(0.06, wl * 0.34)) : hslCss(wh, ws * 0.9, Math.min(0.68, wl * 1.48));
            wCtx.fillRect(x, y, sq, sq);
            wHCtx.fillStyle = odd ? '#606060' : '#a4a4a4';
            wHCtx.fillRect(x, y, sq, sq);
          }
        }
      } else if (spec.wallPattern === 'wood_slats') {
        const slat = 16;
        for (let x = 0; x < size; x += slat) {
          const shade = (rng.next() - 0.5) * 0.08;
          wCtx.fillStyle = hslCss(wh, Math.min(0.5, ws + 0.08), wl + shade);
          wCtx.fillRect(x + 1, 0, slat - 2, size);
          wCtx.fillStyle = 'rgba(0,0,0,0.45)';
          wCtx.fillRect(x, 0, 2, size);
          wHCtx.fillStyle = '#a0a0a0';
          wHCtx.fillRect(x + 2, 0, slat - 3, size);
          wHCtx.fillStyle = '#303030';
          wHCtx.fillRect(x, 0, 2, size);
        }
      } else if (spec.wallPattern === 'brutalist_rib') {
        const rib = 24;
        for (let y = 0; y < size; y += rib) {
          const grad = wCtx.createLinearGradient(0, y, 0, y + rib);
          grad.addColorStop(0, hslCss(wh, ws * 0.5, wl * 0.55));
          grad.addColorStop(0.5, hslCss(wh, ws * 0.65, wl * 1.12));
          grad.addColorStop(1, hslCss(wh, ws * 0.45, wl * 0.42));
          wCtx.fillStyle = grad;
          wCtx.fillRect(0, y, size, rib);
          wHCtx.fillStyle = '#b4b4b4';
          wHCtx.fillRect(0, y + 4, size, rib - 10);
          wHCtx.fillStyle = '#363636';
          wHCtx.fillRect(0, y, size, 4);
        }
      } else {
        // stained_concrete
        for (let i = 0; i < 650; i++) {
          const px = rng.next() * size;
          const py = rng.next() * size;
          const rad = 2 + rng.next() * 14;
          wCtx.fillStyle = rng.next() > 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.04)';
          wCtx.beginPath();
          wCtx.arc(px, py, rad, 0, Math.PI * 2);
          wCtx.fill();
          wHCtx.fillStyle = rng.next() > 0.5 ? '#6d6d6d' : '#929292';
          wHCtx.fillRect(px, py, 3, 3);
        }
      }

      // Subtle atmospheric grime & damp vertical streaks + vertical AO
      for (let i = 0; i < 18; i++) {
        const sx = rng.next() * size;
        const sw = 4 + rng.next() * 18;
        const g = wCtx.createLinearGradient(0, 0, 0, size);
        g.addColorStop(0, 'rgba(0,0,0,0.22)');
        g.addColorStop(0.45, 'rgba(0,0,0,0.04)');
        g.addColorStop(1, 'rgba(0,0,0,0.26)');
        wCtx.fillStyle = g;
        wCtx.fillRect(sx, 0, sw, size);
      }
      bakeVerticalAO(wCtx, size, size, 0.52);

      const wallMap = makeTex(wCanvas, 1.5, 1.0, aniso, true, localTextures, true);
      const wallNorm = makeTex(heightToNormalCanvas(wHCanvas, 2.2), 1.5, 1.0, aniso, false, localTextures, true);
      const wall = new THREE.MeshStandardMaterial({
        map: wallMap,
        normalMap: wallNorm,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: spec.wallPattern === 'tile_grid' ? 0.36 : 0.78,
        metalness: spec.wallPattern === 'brutalist_rib' ? 0.14 : 0.04,
      });
      localMaterials.push(wall);

      // 2. Procedural Floor Albedo + Height -> Normal
      const [fCanvas, fCtx] = createCanvas(size);
      const [fHCanvas, fHCtx] = createCanvas(size);
      fCtx.fillStyle = hslCss(fh, fs, fl);
      fCtx.fillRect(0, 0, size, size);
      fHCtx.fillStyle = '#808080';
      fHCtx.fillRect(0, 0, size, size);

      if (spec.floorPattern === 'checker_optical') {
        const sq = 32;
        for (let y = 0; y < size; y += sq) {
          for (let x = 0; x < size; x += sq) {
            const odd = (((x / sq) | 0) + ((y / sq) | 0)) % 2 === 1;
            fCtx.fillStyle = odd ? hslCss(fh, fs * 0.35, Math.max(0.05, fl * 0.38)) : hslCss(fh, fs * 0.7, Math.min(0.55, fl * 1.65));
            fCtx.fillRect(x, y, sq, sq);
            fHCtx.fillStyle = odd ? '#747474' : '#8c8c8c';
            fHCtx.fillRect(x, y, sq, sq);
          }
        }
      } else if (spec.floorPattern === 'deep_carpet') {
        for (let i = 0; i < 2400; i++) {
          const x = rng.next() * size;
          const y = rng.next() * size;
          fCtx.fillStyle = rng.next() > 0.5 ? hslCss(fh, fs * 1.15, fl * 1.25) : hslCss(fh, fs * 0.9, fl * 0.72);
          fCtx.fillRect(x, y, 2, 2);
          fHCtx.fillStyle = rng.next() > 0.5 ? '#9c9c9c' : '#646464';
          fHCtx.fillRect(x, y, 2, 2);
        }
      } else if (spec.floorPattern === 'terrazzo_void') {
        for (let i = 0; i < 360; i++) {
          const x = rng.next() * size;
          const y = rng.next() * size;
          const r = 1.5 + rng.next() * 4.5;
          fCtx.fillStyle = i % 5 === 0 ? hslCss(ah, as * 0.7, al * 0.85) : hslCss(fh, fs * 0.6, fl + (rng.next() - 0.3) * 0.25);
          fCtx.beginPath();
          fCtx.arc(x, y, r, 0, Math.PI * 2);
          fCtx.fill();
        }
      } else {
        // wet_slate / mirror_tile
        const step = spec.floorPattern === 'mirror_tile' ? 32 : 64;
        for (let y = 0; y < size; y += step) {
          for (let x = 0; x < size; x += step) {
            fCtx.fillStyle = hslCss(fh, fs, fl + (rng.next() - 0.5) * 0.04);
            fCtx.fillRect(x + 1, y + 1, step - 2, step - 2);
            fHCtx.fillStyle = '#929292';
            fHCtx.fillRect(x + 2, y + 2, step - 4, step - 4);
          }
        }
        fCtx.strokeStyle = 'rgba(0,0,0,0.45)';
        fCtx.lineWidth = 2;
        for (let p = 0; p <= size; p += step) {
          fCtx.beginPath(); fCtx.moveTo(p, 0); fCtx.lineTo(p, size); fCtx.stroke();
          fCtx.beginPath(); fCtx.moveTo(0, p); fCtx.lineTo(size, p); fCtx.stroke();
        }
      }

      const floorMap = makeTex(fCanvas, 2, 2, aniso, true, localTextures);
      const floorNorm = makeTex(heightToNormalCanvas(fHCanvas, 1.8), 2, 2, aniso, false, localTextures);
      const floor = new THREE.MeshStandardMaterial({
        map: floorMap,
        normalMap: floorNorm,
        normalScale: new THREE.Vector2(0.7, 0.7),
        roughness:
          spec.floorPattern === 'mirror_tile'
            ? 0.14
            : spec.floorPattern === 'wet_slate'
              ? 0.24
              : spec.floorPattern === 'deep_carpet'
                ? 0.94
                : 0.48,
        metalness: spec.floorPattern === 'mirror_tile' ? 0.22 : 0.06,
      });
      localMaterials.push(floor);

      // 3. Procedural Coffered Acoustic / Brutalist Ceiling
      const [cCanvas, cCtx] = createCanvas(128);
      cCtx.fillStyle = hslCss(wh, ws * 0.45, Math.max(0.08, wl * 0.52));
      cCtx.fillRect(0, 0, 128, 128);
      cCtx.strokeStyle = 'rgba(0,0,0,0.42)';
      cCtx.lineWidth = 3;
      cCtx.strokeRect(2, 2, 60, 60);
      cCtx.strokeRect(66, 2, 60, 60);
      cCtx.strokeRect(2, 66, 60, 60);
      cCtx.strokeRect(66, 66, 60, 60);
      const ceilMap = makeTex(cCanvas, 2, 2, aniso, true, localTextures);
      const ceiling = new THREE.MeshStandardMaterial({
        map: ceilMap,
        roughness: 0.86,
        metalness: 0.05,
      });
      localMaterials.push(ceiling);

      // 4. Surreal Accent Trim & Emissive Beacon Material
      const accentColor = new THREE.Color().setHSL(ah, as, al);
      const accent = new THREE.MeshStandardMaterial({
        color: accentColor,
        emissive: accentColor,
        emissiveIntensity: 0.95,
        roughness: 0.3,
        metalness: 0.35,
      });
      localMaterials.push(accent);

      return {
        wall,
        floor,
        ceiling,
        accent,
        dispose: () => {
          localTextures.forEach((t) => t.dispose());
          localMaterials.forEach((m) => m.dispose());
        },
      };
    },
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
