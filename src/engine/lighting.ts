import * as THREE from 'three';
import { ActiveAnomaly, BiomeType, LightAnchor, SynthesizedLevelBlueprint } from './types';

// Strict High-FPS Shadow Budget: MAX 2 real-time 1024x1024 shadow casters simultaneously
// (1 Handheld Tactical Flashlight + 1 nearest Overhead Ceiling Fixture OR Skylight)
// plus 5 zero-shadow inverse-square fill lights & 3 lightweight volumetric light cones!
const SHADOW_SPOT_COUNT = 1;
const VOLUMETRIC_CONE_COUNT = 3;
const FILL_POINT_COUNT = 5;

const _tmpVec = new THREE.Vector3();
const _rightVec = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _tmpColor = new THREE.Color();
const _erosionColor = new THREE.Color();
const _erosionLightColor = new THREE.Color();

interface BiomeLightingProfile {
  fogColor: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiInt: number;
  keyColor: number;
  keyInt: number; // Strictly non-zero ONLY for open-skylight biomes (Mall / Poolrooms)
  envInt: number;
  spotScale: number;
  hazeOpacity: number;
}

/**
 * Alien: Isolation–Inspired Physically-Calibrated Chiaroscuro Lighting Profiles:
 * - Deep shadowed dark corners + crisp pools of overhead directional fixture light
 * - Rich metallic/wet architectural specular bounce via HDR PMREM
 * - Zero outdoor directional bleed inside enclosed rooms
 * - Lightweight volumetric haze cones under active ceiling fixtures
 */
const BIOME_LIGHTING: Record<BiomeType, BiomeLightingProfile> = {
  backrooms: {
    fogColor: 0x0d0b07,
    fogDensity: 0.036,
    hemiSky: 0xcab47a,
    hemiGround: 0x1a160e,
    hemiInt: 0.17,
    keyColor: 0xf4e3b2,
    keyInt: 0.0,
    envInt: 0.72,
    spotScale: 1.38,
    hazeOpacity: 0.032,
  },
  poolrooms: {
    fogColor: 0x071518,
    fogDensity: 0.022,
    hemiSky: 0x9cd8d2,
    hemiGround: 0x102a2f,
    hemiInt: 0.25,
    keyColor: 0xd4f4f0,
    keyInt: 0.65,
    envInt: 0.98,
    spotScale: 1.32,
    hazeOpacity: 0.038,
  },
  school: {
    fogColor: 0x0e0c0b,
    fogDensity: 0.031,
    hemiSky: 0xc8b2a2,
    hemiGround: 0x1b1715,
    hemiInt: 0.18,
    keyColor: 0xf2ccb4,
    keyInt: 0.0,
    envInt: 0.82,
    spotScale: 1.36,
    hazeOpacity: 0.034,
  },
  arcade: {
    fogColor: 0x05050a,
    fogDensity: 0.035,
    hemiSky: 0x4e6680,
    hemiGround: 0x180c18,
    hemiInt: 0.12,
    keyColor: 0xffd0a8,
    keyInt: 0.0,
    envInt: 0.68,
    spotScale: 1.24,
    hazeOpacity: 0.04,
  },
  library: {
    fogColor: 0x100f0b,
    fogDensity: 0.022,
    hemiSky: 0xe2d4b8,
    hemiGround: 0x26211a,
    hemiInt: 0.24,
    keyColor: 0xfff2d6,
    keyInt: 0.0,
    envInt: 0.8,
    spotScale: 1.35,
    hazeOpacity: 0.028,
  },
  playrooms: {
    fogColor: 0x0b1616,
    fogDensity: 0.02,
    hemiSky: 0xc2e2f5,
    hemiGround: 0x1e361c,
    hemiInt: 0.3,
    keyColor: 0xf5f9ff,
    keyInt: 0.0,
    envInt: 0.84,
    spotScale: 1.35,
    hazeOpacity: 0.024,
  },
  supermarket: {
    fogColor: 0x100e08,
    fogDensity: 0.023,
    hemiSky: 0xe2cc86,
    hemiGround: 0x221c11,
    hemiInt: 0.23,
    keyColor: 0xffe49c,
    keyInt: 0.0,
    envInt: 0.88,
    spotScale: 1.4,
    hazeOpacity: 0.034,
  },
  mall: {
    fogColor: 0x070e18,
    fogDensity: 0.021,
    hemiSky: 0x90bce8,
    hemiGround: 0x141b24,
    hemiInt: 0.24,
    keyColor: 0xd0eaff,
    keyInt: 0.78,
    envInt: 0.96,
    spotScale: 1.3,
    hazeOpacity: 0.036,
  },
  emerald: {
    fogColor: 0x020704,
    fogDensity: 0.04,
    hemiSky: 0x165a34,
    hemiGround: 0x04180c,
    hemiInt: 0.08,
    keyColor: 0x38ff8c,
    keyInt: 0.0,
    envInt: 0.62,
    spotScale: 1.15,
    hazeOpacity: 0.044,
  },
  house: {
    fogColor: 0x0c0805,
    fogDensity: 0.036,
    hemiSky: 0xf0af6c,
    hemiGround: 0x1c1108,
    hemiInt: 0.16,
    keyColor: 0xffc686,
    keyInt: 0.0,
    envInt: 0.76,
    spotScale: 1.32,
    hazeOpacity: 0.026,
  },
  neural: {
    fogColor: 0x08080e,
    fogDensity: 0.031,
    hemiSky: 0x90b0d8,
    hemiGround: 0x141020,
    hemiInt: 0.18,
    keyColor: 0xd8e2f6,
    keyInt: 0.0,
    envInt: 0.84,
    spotScale: 1.35,
    hazeOpacity: 0.036,
  },
  hospital: {
    fogColor: 0x07100e,
    fogDensity: 0.034,
    hemiSky: 0x9ed8cc,
    hemiGround: 0x101c1a,
    hemiInt: 0.16,
    keyColor: 0xd8f5ec,
    keyInt: 0.0,
    envInt: 0.82,
    spotScale: 1.3,
    hazeOpacity: 0.032,
  },
  metro: {
    fogColor: 0x0b0907,
    fogDensity: 0.038,
    hemiSky: 0xd69f62,
    hemiGround: 0x141210,
    hemiInt: 0.13,
    keyColor: 0xffc67d,
    keyInt: 0.0,
    envInt: 0.72,
    spotScale: 1.25,
    hazeOpacity: 0.042,
  },
  airport: {
    fogColor: 0x070d14,
    fogDensity: 0.025,
    hemiSky: 0x9ac0e8,
    hemiGround: 0x121922,
    hemiInt: 0.2,
    keyColor: 0xcce2ff,
    keyInt: 0.14,
    envInt: 0.9,
    spotScale: 1.35,
    hazeOpacity: 0.028,
  },
  industrial: {
    fogColor: 0x0e0906,
    fogDensity: 0.036,
    hemiSky: 0xd48446,
    hemiGround: 0x19120c,
    hemiInt: 0.12,
    keyColor: 0xff9a44,
    keyInt: 0.0,
    envInt: 0.78,
    spotScale: 1.28,
    hazeOpacity: 0.046,
  },
  hotel: {
    fogColor: 0x100809,
    fogDensity: 0.035,
    hemiSky: 0xe2b174,
    hemiGround: 0x1f0e10,
    hemiInt: 0.15,
    keyColor: 0xffd28c,
    keyInt: 0.0,
    envInt: 0.76,
    spotScale: 1.32,
    hazeOpacity: 0.03,
  },
  bunker: {
    fogColor: 0x080a08,
    fogDensity: 0.04,
    hemiSky: 0x9ea899,
    hemiGround: 0x121412,
    hemiInt: 0.11,
    keyColor: 0xd9ccb0,
    keyInt: 0.0,
    envInt: 0.68,
    spotScale: 1.2,
    hazeOpacity: 0.038,
  },
  office: {
    fogColor: 0x0b0e0d,
    fogDensity: 0.03,
    hemiSky: 0xc2d4ca,
    hemiGround: 0x181c1a,
    hemiInt: 0.18,
    keyColor: 0xe6f2e8,
    keyInt: 0.0,
    envInt: 0.84,
    spotScale: 1.34,
    hazeOpacity: 0.026,
  },
  cavern: {
    fogColor: 0x05090c,
    fogDensity: 0.042,
    hemiSky: 0x5696a8,
    hemiGround: 0x0b1216,
    hemiInt: 0.1,
    keyColor: 0x7fd8e8,
    keyInt: 0.0,
    envInt: 0.64,
    spotScale: 1.18,
    hazeOpacity: 0.052,
  },
  apartments: {
    fogColor: 0x0c0b09,
    fogDensity: 0.035,
    hemiSky: 0xc4b59c,
    hemiGround: 0x1a1612,
    hemiInt: 0.15,
    keyColor: 0xf5d6a4,
    keyInt: 0.0,
    envInt: 0.74,
    spotScale: 1.28,
    hazeOpacity: 0.03,
  },
  fracture: {
    fogColor: 0x090612,
    fogDensity: 0.033,
    hemiSky: 0xa674e8,
    hemiGround: 0x160c24,
    hemiInt: 0.16,
    keyColor: 0xc68aff,
    keyInt: 0.0,
    envInt: 0.88,
    spotScale: 1.4,
    hazeOpacity: 0.045,
  },
  research: {
    fogColor: 0x070d12,
    fogDensity: 0.031,
    hemiSky: 0x99d6e6,
    hemiGround: 0x121d24,
    hemiInt: 0.17,
    keyColor: 0x8ef0ff,
    keyInt: 0.0,
    envInt: 0.9,
    spotScale: 1.35,
    hazeOpacity: 0.036,
  },
  parking: {
    fogColor: 0x090a0c,
    fogDensity: 0.037,
    hemiSky: 0xb8ad92,
    hemiGround: 0x141517,
    hemiInt: 0.13,
    keyColor: 0xf0c778,
    keyInt: 0.0,
    envInt: 0.72,
    spotScale: 1.34,
    hazeOpacity: 0.042,
  },
  water_treatment: {
    fogColor: 0x061013,
    fogDensity: 0.039,
    hemiSky: 0x7cb9c2,
    hemiGround: 0x0e1c20,
    hemiInt: 0.14,
    keyColor: 0x6ce3db,
    keyInt: 0.0,
    envInt: 0.84,
    spotScale: 1.32,
    hazeOpacity: 0.052,
  },
  warehouse: {
    fogColor: 0x0b0907,
    fogDensity: 0.034,
    hemiSky: 0xc9a374,
    hemiGround: 0x1a1510,
    hemiInt: 0.14,
    keyColor: 0xffb85c,
    keyInt: 0.0,
    envInt: 0.78,
    spotScale: 1.36,
    hazeOpacity: 0.04,
  },
  theme_park: {
    fogColor: 0x0e0812,
    fogDensity: 0.036,
    hemiSky: 0xd98ab8,
    hemiGround: 0x1b1021,
    hemiInt: 0.15,
    keyColor: 0xff70a6,
    keyInt: 0.0,
    envInt: 0.82,
    spotScale: 1.32,
    hazeOpacity: 0.044,
  },
};

/**
 * Generates an Alien: Isolation–grade HDR Architectural PMREM Environment Map:
 * High-contrast dark steel/concrete enclosure with sharp HDR fluorescent strip panels
 * and cool-cyan / warm-amber architectural rim catchlights so polished floors, lockers,
 * pool tiles, metal railings, brass hardware, and the Predator's goggles gleam realistically
 * with ZERO per-fragment RectAreaLight cost!
 */
function createArchitecturalIndoorEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x06080c);

  const disposables: Array<{ dispose: () => void }> = [];
  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    r: number,
    g: number,
    b: number,
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    const col = new THREE.Color().setRGB(r, g, b);
    const mat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    envScene.add(mesh);
    disposables.push(geo, mat);
  };

  // Deep dark enclosure walls (preserves high-contrast moody Sevastopol shadow separation)
  addBox(16, 0.2, 16, 0, -4.5, 0, 0.035, 0.038, 0.042);
  addBox(16, 0.2, 16, 0, 5.2, 0, 0.08, 0.085, 0.09);
  addBox(0.2, 10, 16, -7.5, 0.4, 0, 0.16, 0.15, 0.13);
  addBox(0.2, 10, 16, 7.5, 0.4, 0, 0.12, 0.16, 0.19);
  addBox(16, 10, 0.2, 0, 0.4, -7.5, 0.14, 0.14, 0.13);
  addBox(16, 10, 0.2, 0, 0.4, 7.5, 0.09, 0.1, 0.11);

  // Razor-sharp HDR overhead industrial light tubes (casts realistic floor & metal specular reflections!)
  addBox(1.5, 0.08, 5.4, 0, 4.96, -2.5, 4.6, 4.1, 3.1);
  addBox(1.5, 0.08, 5.4, 0, 4.96, 3.2, 3.6, 3.4, 2.75);
  addBox(1.2, 0.08, 4.4, -4.6, 4.96, 0, 2.4, 2.85, 3.3);
  addBox(1.2, 0.08, 4.4, 4.6, 4.96, 0, 2.9, 2.4, 1.85);

  // Industrial rim-light slits (crisp wet/metallic edge glints on corridor props & rails)
  addBox(0.1, 3.2, 1.0, 7.1, 1.3, -3.2, 1.9, 2.35, 2.75);
  addBox(0.1, 2.6, 1.0, -7.1, 1.1, 2.6, 2.15, 1.6, 1.05);

  const tex = pmrem.fromScene(envScene, 0.03).texture;
  for (const item of disposables) item.dispose();
  pmrem.dispose();
  return tex;
}

function createVolumetricPoolMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xffe8b8) },
      uOpacity: { value: 0.03 },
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
        float vFade = smoothstep(0.0, 0.42, vUv.y) * smoothstep(1.0, 0.78, vUv.y);
        float edge = pow(abs(dot(vNormal, vViewDir)), 1.65);
        gl_FragColor = vec4(uColor, vFade * edge * uOpacity);
      }
    `,
  });
}

interface BoundSpotSlot {
  light: THREE.SpotLight;
  target: THREE.Object3D;
  boundAnchor: LightAnchor | null;
  currentIntensity: number;
}

interface BoundFillSlot {
  light: THREE.PointLight;
  boundAnchor: LightAnchor | null;
  currentIntensity: number;
}

interface VolumetricConeSlot {
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
}

interface ScoredLightAnchor {
  anchor: LightAnchor;
  rawDist: number;
  score: number;
}

export class AtmosphericLightingRig {
  private readonly scene: THREE.Scene;
  private readonly isSoftwareGl: boolean;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly flashlight: THREE.SpotLight;
  private readonly flashlightTarget: THREE.Object3D;
  private readonly flashlightCone: THREE.Mesh;

  private readonly shadowSpots: BoundSpotSlot[] = [];
  private readonly fillPoints: BoundFillSlot[] = [];
  private readonly volumetricCones: VolumetricConeSlot[] = [];
  private readonly volumetricConeGeo: THREE.CylinderGeometry;

  // Fixture ranking is expensive (distance scoring + sorting + set construction).
  // Cache its result and refresh at 8 Hz; animate the selected lights every frame.
  private readonly anchorSetScratch = new Set<LightAnchor>();
  private readonly activeShadowAnchorsScratch = new Set<LightAnchor>();
  private readonly scoredAnchorsScratch: ScoredLightAnchor[] = [];
  private readonly chosenShadowSet = new Set<LightAnchor>();
  private readonly fillCandidatesScratch: LightAnchor[] = [];
  private readonly fillSet = new Set<LightAnchor>();
  private readonly unassignedShadowScratch: LightAnchor[] = [];
  private readonly unassignedFillScratch: LightAnchor[] = [];
  private readonly volumetricCandidatesScratch: ScoredLightAnchor[] = [];
  private cachedAnchorSource: LightAnchor[] | null = null;
  private lightSelectionAccumSec = 0;
  private nearestLightAnchor: LightAnchor | null = null;

  private readonly fog: THREE.FogExp2;
  private readonly dustPoints: THREE.Points;
  private readonly dustPositions: Float32Array;
  private readonly envTexture: THREE.Texture;

  private readonly targetFogColor = new THREE.Color(0x0d0b07);
  private readonly emergencyLightColor = new THREE.Color(0xff1e16);

  private flashlightPower = 1;
  private qualityVolumetricEnabled = true;
  private localizedBlackoutUntil = 0;

  public setQualityTier(tier: 'low' | 'medium' | 'high' | 'ultra'): void {
    this.qualityVolumetricEnabled = tier !== 'low';
    this.dustPoints.visible = tier !== 'low';
  }

  public triggerLocalizedBlackout(elapsed: number, durationSec: number): void {
    this.localizedBlackoutUntil = Math.max(this.localizedBlackoutUntil, elapsed + durationSec);
  }

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, isSoftwareGl: boolean) {
    this.scene = scene;
    this.isSoftwareGl = isSoftwareGl;

    this.envTexture = createArchitecturalIndoorEnv(renderer);
    scene.environment = this.envTexture;
    scene.environmentIntensity = 0.72;

    this.fog = new THREE.FogExp2(0x0d0b07, 0.036);
    scene.fog = this.fog;
    scene.background = this.fog.color.clone();

    // Low-key moody indirect bounce so shadows stay deep & atmospheric like Alien: Isolation
    this.hemiLight = new THREE.HemisphereLight(0xcab47a, 0x1a160e, 0.17);
    scene.add(this.hemiLight);

    // Texel-snapped Skylight Directional Light (1024x1024, active ONLY in open-skylight Mall & Poolrooms!)
    this.keyLight = new THREE.DirectionalLight(0xd0eaff, 0.0);
    this.keyLight.position.set(7, 24, 5);
    this.keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      this.keyLight.shadow.mapSize.set(1024, 1024);
      this.keyLight.shadow.camera.near = 1;
      this.keyLight.shadow.camera.far = 52;
      const d = 18;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0004;
      this.keyLight.shadow.normalBias = 0.025;
      this.keyLight.shadow.radius = 2.2;
    }
    scene.add(this.keyLight);
    scene.add(this.keyLight.target);

    // Crisp Alien: Isolation Tactical Handheld Flashlight (1024x1024 focused cool-halogen beam)
    this.flashlight = new THREE.SpotLight(0xf6f3ea, 36, 32, Math.PI * 0.22, 0.64, 2.0);
    this.flashlight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      this.flashlight.shadow.mapSize.set(1024, 1024);
      this.flashlight.shadow.camera.near = 0.24;
      this.flashlight.shadow.camera.far = 32;
      this.flashlight.shadow.bias = -0.0003;
      this.flashlight.shadow.normalBias = 0.022;
      this.flashlight.shadow.radius = 2.0;
    }
    this.flashlightTarget = new THREE.Object3D();
    scene.add(this.flashlight);
    scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Atmospheric volumetric flashlight beam cutting through corridor air
    const coneGeo = new THREE.ConeGeometry(1.75, 9.2, 18, 1, true);
    coneGeo.translate(0, -4.6, 0);
    coneGeo.rotateX(Math.PI * 0.5);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xeef4fa,
      transparent: true,
      opacity: 0.022,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.flashlightCone = new THREE.Mesh(coneGeo, coneMat);
    scene.add(this.flashlightCone);

    // 1 Hysteresis-Locked Overhead Ceiling Shadow-Casting SpotLight (1024x1024 crisp light pool!)
    for (let i = 0; i < SHADOW_SPOT_COUNT; i++) {
      const spot = new THREE.SpotLight(0xffebc0, 0, 18, Math.PI * 0.42, 0.72, 2.0);
      if (!isSoftwareGl) {
        spot.castShadow = true;
        spot.shadow.mapSize.set(1024, 1024);
        spot.shadow.camera.near = 0.25;
        spot.shadow.camera.far = 18;
        spot.shadow.bias = -0.00045;
        spot.shadow.normalBias = 0.026;
        spot.shadow.radius = 2.4;
      }
      const target = new THREE.Object3D();
      scene.add(spot);
      scene.add(target);
      spot.target = target;
      this.shadowSpots.push({
        light: spot,
        target,
        boundAnchor: null,
        currentIntensity: 0,
      });
    }

    // 5 Zero-Shadow Inverse-Square Room Fill PointLights (clean corridor depth, zero cross-wall bleed!)
    for (let i = 0; i < FILL_POINT_COUNT; i++) {
      const pl = new THREE.PointLight(0xffebc0, 0, 14, 2.0);
      scene.add(pl);
      this.fillPoints.push({
        light: pl,
        boundAnchor: null,
        currentIntensity: 0,
      });
    }

    // 3 Ultra-Cheap Volumetric Overhead Light Haze Cones (signature Alien: Isolation hazy ceiling pools!)
    this.volumetricConeGeo = new THREE.CylinderGeometry(0.45, 2.35, 1.0, 16, 1, true);
    for (let i = 0; i < VOLUMETRIC_CONE_COUNT; i++) {
      const mat = createVolumetricPoolMaterial();
      const mesh = new THREE.Mesh(this.volumetricConeGeo, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.volumetricCones.push({ mesh, mat });
    }

    // Floating dust motes catching overhead pools & flashlight beam (lean 280 particles)
    const dustCount = 280;
    this.dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      this.dustPositions[i * 3] = (Math.random() - 0.5) * 24;
      this.dustPositions[i * 3 + 1] = Math.random() * 6.5 + 0.25;
      this.dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 24;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xe6ecf2,
      size: 0.032,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;
    scene.add(this.dustPoints);
  }

  private evaluateAnchorMod(
    anchor: LightAnchor,
    elapsed: number,
    isHostileZone: boolean,
    erosion01: number,
  ): { mod: number; flickering: boolean } {
    const waveA = Math.sin(elapsed * anchor.flickerRate + anchor.flickerSeed);
    const waveB = Math.sin(elapsed * (anchor.flickerRate * 2.45) + anchor.flickerSeed * 1.7);
    let mod = 0.94 + 0.06 * waveA;
    let flickering = false;

    if (anchor.flickerRate > 6 && waveA * waveB < -0.58) {
      mod = 0.08;
      flickering = true;
    } else if ((isHostileZone || erosion01 > 0.35) && waveB < -0.74 + erosion01 * 0.2) {
      mod = 0.16;
      flickering = true;
    }
    return { mod, flickering };
  }

  private refreshFixtureSelection(
    camera: THREE.PerspectiveCamera,
    cameraForward: THREE.Vector3,
    allAnchors: LightAnchor[],
  ): void {
    const anchorSet = this.anchorSetScratch;
    anchorSet.clear();
    for (const anchor of allAnchors) anchorSet.add(anchor);

    const activeShadowAnchors = this.activeShadowAnchorsScratch;
    activeShadowAnchors.clear();
    for (const slot of this.shadowSpots) {
      if (slot.boundAnchor && anchorSet.has(slot.boundAnchor)) {
        activeShadowAnchors.add(slot.boundAnchor);
      } else {
        slot.boundAnchor = null;
      }
    }

    const scored = this.scoredAnchorsScratch;
    scored.length = 0;
    for (const anchor of allAnchors) {
      const dx = anchor.position.x - camera.position.x;
      const dy = (anchor.position.y - camera.position.y) * 0.45;
      const dz = anchor.position.z - camera.position.z;
      const rawDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const forwardDot =
        rawDist > 0.25 ? (dx * cameraForward.x + dz * cameraForward.z) / rawDist : 1.0;
      const forwardBonus = forwardDot > 0.1 ? -1.1 * forwardDot : 0.7;
      const hysteresisBonus = activeShadowAnchors.has(anchor) ? -2.2 : 0;
      scored.push({ anchor, rawDist, score: rawDist + forwardBonus + hysteresisBonus });
    }
    scored.sort((a, b) => a.score - b.score);
    this.nearestLightAnchor = scored.length > 0 ? scored[0].anchor : null;

    const chosenShadowSet = this.chosenShadowSet;
    chosenShadowSet.clear();
    for (let i = 0; i < scored.length && i < SHADOW_SPOT_COUNT; i++) {
      chosenShadowSet.add(scored[i].anchor);
    }

    const unassignedShadows = this.unassignedShadowScratch;
    unassignedShadows.length = 0;
    for (const entry of scored) {
      if (unassignedShadows.length >= SHADOW_SPOT_COUNT) break;
      if (chosenShadowSet.has(entry.anchor) &&
          !this.shadowSpots.some((slot) => slot.boundAnchor === entry.anchor)) {
        unassignedShadows.push(entry.anchor);
      }
    }

    let shadowIndex = 0;
    for (const slot of this.shadowSpots) {
      if (slot.boundAnchor && !chosenShadowSet.has(slot.boundAnchor)) {
        slot.boundAnchor = null;
      }
      if (!slot.boundAnchor && shadowIndex < unassignedShadows.length) {
        slot.boundAnchor = unassignedShadows[shadowIndex++];
        slot.currentIntensity = 0;
      }
    }

    const fillCandidates = this.fillCandidatesScratch;
    fillCandidates.length = 0;
    for (const entry of scored) {
      if (chosenShadowSet.has(entry.anchor)) continue;
      fillCandidates.push(entry.anchor);
      if (fillCandidates.length >= FILL_POINT_COUNT) break;
    }

    const fillSet = this.fillSet;
    fillSet.clear();
    for (const anchor of fillCandidates) fillSet.add(anchor);

    const unassignedFills = this.unassignedFillScratch;
    unassignedFills.length = 0;
    for (const anchor of fillCandidates) {
      if (!this.fillPoints.some((slot) => slot.boundAnchor === anchor)) {
        unassignedFills.push(anchor);
      }
    }

    let fillIndex = 0;
    for (const slot of this.fillPoints) {
      if (slot.boundAnchor && !fillSet.has(slot.boundAnchor)) {
        slot.boundAnchor = null;
      }
      if (!slot.boundAnchor && fillIndex < unassignedFills.length) {
        slot.boundAnchor = unassignedFills[fillIndex++];
        slot.currentIntensity = 0;
      }
    }
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    cameraForward: THREE.Vector3,
    biome: BiomeType,
    allAnchors: LightAnchor[],
    flashlightOn: boolean,
    anomaly: ActiveAnomaly | null,
    isHostileZone: boolean,
    blackoutActive: boolean,
    erosion01 = 0,
    erosionTintHex = 0x1a0e0c,
    neuralSpec: SynthesizedLevelBlueprint | null = null,
  ): { nearestFlickeringPos: THREE.Vector3 | null; nearestLightPos: THREE.Vector3 | null } {
    const effectiveBlackout = blackoutActive || elapsed < this.localizedBlackoutUntil;
    const baseCfg = BIOME_LIGHTING[biome];
    const useNeural = biome === 'neural' && neuralSpec !== null;
    const cfgFogColor = useNeural ? neuralSpec.fogColorHex : baseCfg.fogColor;
    const cfgFogDensity = useNeural ? neuralSpec.fogDensity : baseCfg.fogDensity;
    const cfgKeyColor = useNeural ? neuralSpec.lightColorHex : baseCfg.keyColor;
    const cfgHemiSky = useNeural ? neuralSpec.lightColorHex : baseCfg.hemiSky;
    const cfgHemiGround = useNeural ? neuralSpec.fogColorHex : baseCfg.hemiGround;
    const cfgHemiInt = useNeural ? 0.18 + (1 - neuralSpec.flickerChaos) * 0.1 : baseCfg.hemiInt;
    const cfgKeyInt = useNeural ? 0.0 : baseCfg.keyInt;
    const cfgEnvInt = useNeural ? 0.84 : baseCfg.envInt;
    const isAlarm = anomaly?.type === 'crimson_alarm';
    const isStalker = anomaly?.type === 'stalker_sighting';
    const colorAlpha = 1 - Math.exp(-3.4 * dt);
    const e = THREE.MathUtils.clamp(erosion01, 0, 1);

    // 1. Skylight Directional Light (strictly active ONLY in Mall & Poolrooms; texel-snapped!)
    const snap = 0.5;
    const snappedX = Math.round(camera.position.x / snap) * snap;
    const snappedZ = Math.round(camera.position.z / snap) * snap;
    this.keyLight.position.set(snappedX + 7, 24, snappedZ + 5);
    this.keyLight.target.position.set(snappedX, 0, snappedZ);
    this.keyLight.target.updateMatrixWorld();

    _erosionColor.setHex(erosionTintHex);
    _erosionLightColor.copy(_erosionColor).offsetHSL(0, 0, 0.25);

    _tmpColor.setHex(isAlarm ? 0xaa1a14 : cfgKeyColor);
    if (!isAlarm && e > 0.02) {
      _tmpColor.lerp(_erosionColor, e * 0.42);
    }
    this.keyLight.color.lerp(_tmpColor, colorAlpha);
    const erosionDim = 1 - e * 0.45;
    const targetKeyInt =
      effectiveBlackout || cfgKeyInt <= 0.001
        ? 0.0
        : isAlarm
          ? 0.08
          : (isHostileZone ? cfgKeyInt * 0.72 : cfgKeyInt) * erosionDim;
    this.keyLight.intensity = THREE.MathUtils.damp(this.keyLight.intensity, targetKeyInt, 4.0, dt);
    this.keyLight.visible = this.keyLight.intensity > 0.008;

    // 2. HDR Environment Reflection Intensity
    this.scene.environmentIntensity = THREE.MathUtils.damp(
      this.scene.environmentIntensity,
      effectiveBlackout ? 0.05 : cfgEnvInt * (1 - e * 0.3),
      3.5,
      dt,
    );

    // 3. Horizon-Matched Atmospheric Fog & Low-Key Indirect Bounce
    if (effectiveBlackout) {
      this.targetFogColor.setHex(0x010203);
    } else if (isAlarm) {
      this.targetFogColor.setHex(0x180303);
    } else {
      this.targetFogColor.setHex(cfgFogColor);
      if (e > 0.02) {
        this.targetFogColor.lerp(_erosionColor, e * 0.6);
      } else if (isHostileZone) {
        _tmpColor.setHex(0x05070a);
        this.targetFogColor.lerp(_tmpColor, 0.35);
      }
    }

    this.fog.color.lerp(this.targetFogColor, colorAlpha);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.fog.color);
    }

    const targetDensity = effectiveBlackout
      ? 0.095
      : isAlarm
        ? 0.052
        : cfgFogDensity + e * 0.018 + (isHostileZone ? 0.005 : 0);
    this.fog.density = THREE.MathUtils.damp(this.fog.density, targetDensity, 3.2, dt);

    const targetHemi = effectiveBlackout
      ? 0.015
      : isAlarm
        ? 0.06
        : (isStalker ? cfgHemiInt * 0.75 : cfgHemiInt) * (1 - e * 0.42);
    this.hemiLight.intensity = THREE.MathUtils.damp(this.hemiLight.intensity, targetHemi, 5.0, dt);
    _tmpColor.setHex(isAlarm ? 0x6b1212 : cfgHemiSky);
    if (!isAlarm && e > 0.02) {
      _tmpColor.lerp(_erosionColor, e * 0.38);
    }
    this.hemiLight.color.lerp(_tmpColor, colorAlpha);
    _tmpColor.setHex(cfgHemiGround);
    this.hemiLight.groundColor.lerp(_tmpColor, colorAlpha);

    // 4. Alien: Isolation Tactical Flashlight (oblique right-hand offset casting dramatic sharp shadows)
    const targetFlash = flashlightOn ? 1 : 0;
    this.flashlightPower = THREE.MathUtils.damp(this.flashlightPower, targetFlash, 11, dt);
    const chaseFlicker = blackoutActive
      ? 0.16 + 0.12 * Math.max(0, Math.sin(elapsed * 23))
      : (isStalker || e > 0.55) && Math.sin(elapsed * 29) > 0.88
        ? 0.56
        : 1.0;
    const brightRoomDuck = biome === 'playrooms' || biome === 'library' || biome === 'supermarket' ? 0.74 : 1.0;
    this.flashlight.intensity = 36 * brightRoomDuck * this.flashlightPower * chaseFlicker;
    this.flashlight.visible = this.flashlight.intensity > 0.25;

    _rightVec.crossVectors(cameraForward, _upVec).normalize();
    this.flashlight.position
      .copy(camera.position)
      .addScaledVector(_rightVec, 0.18)
      .setY(camera.position.y - 0.13);
    _tmpVec.copy(camera.position).addScaledVector(cameraForward, 10.0);
    this.flashlightTarget.position.lerp(_tmpVec, 1 - Math.exp(-14 * dt));
    this.flashlightTarget.updateMatrixWorld();

    this.flashlightCone.visible = this.flashlightPower > 0.05 && !blackoutActive;
    this.flashlightCone.position.copy(this.flashlight.position);
    this.flashlightCone.lookAt(this.flashlightTarget.position);
    (this.flashlightCone.material as THREE.MeshBasicMaterial).opacity =
      0.022 * brightRoomDuck * this.flashlightPower * chaseFlicker;

    // 5. Cached fixture selection: ranking/slot assignment is refreshed at 8 Hz,
    // while each selected light continues to animate at the render rate.
    this.lightSelectionAccumSec += dt;
    if (
      allAnchors !== this.cachedAnchorSource ||
      this.lightSelectionAccumSec >= 0.125
    ) {
      this.lightSelectionAccumSec = 0;
      this.cachedAnchorSource = allAnchors;
      this.refreshFixtureSelection(camera, cameraForward, allAnchors);
    }

    const scored = this.scoredAnchorsScratch;
    let nearestFlickeringPos: THREE.Vector3 | null = null;
    const nearestLightPos = this.nearestLightAnchor?.position ?? null;

    // Keep STRICT shadow budget <= 2: if Skylight Directional shadow is active, disable SpotLight shadow!
    const useSpotShadow = !this.isSoftwareGl && !this.keyLight.visible;

    // Update the primary Overhead Shadow-Casting SpotLight
    for (const slot of this.shadowSpots) {
      const anchor = slot.boundAnchor;
      const sp = slot.light;
      sp.castShadow = useSpotShadow;
      if (!anchor) {
        slot.currentIntensity = THREE.MathUtils.damp(slot.currentIntensity, 0, 8, dt);
        sp.intensity = slot.currentIntensity;
        sp.visible = sp.intensity > 0.1;
        continue;
      }

      const isFloorEmerald = anchor.biome === 'emerald' && anchor.position.y < 0.8;
      sp.position.set(
        anchor.position.x,
        isFloorEmerald ? anchor.position.y + 0.14 : anchor.position.y - 0.08,
        anchor.position.z,
      );
      if (isFloorEmerald) {
        slot.target.position.set(anchor.position.x, 0.0, anchor.position.z - 2.6);
        sp.angle = Math.PI * 0.44;
      } else {
        slot.target.position.set(anchor.position.x, Math.max(0, anchor.position.y - 4.0), anchor.position.z);
        sp.angle = anchor.position.y > 6.5 ? Math.PI * 0.45 : Math.PI * 0.41;
      }
      slot.target.updateMatrixWorld();
      sp.distance = Math.min(22, Math.max(11, anchor.distance));

      if (anchor.isBroken || blackoutActive) {
        slot.currentIntensity = THREE.MathUtils.damp(slot.currentIntensity, 0, 14, dt);
        sp.intensity = slot.currentIntensity;
        sp.visible = sp.intensity > 0.1;
        if (anchor.emissiveMat) anchor.emissiveMat.emissiveIntensity = 0.03;
        continue;
      }

      const { mod, flickering } = this.evaluateAnchorMod(anchor, elapsed, isHostileZone, e);
      let targetInt = 0;

      if (isAlarm) {
        sp.color.copy(this.emergencyLightColor);
        const pulse = 0.28 + 0.72 * Math.max(0, Math.sin(elapsed * 7.2 + anchor.flickerSeed));
        targetInt = anchor.baseIntensity * 1.25 * pulse;
        if (anchor.emissiveMat) {
          anchor.emissiveMat.emissive.copy(this.emergencyLightColor);
          anchor.emissiveMat.emissiveIntensity = 2.4 * pulse;
        }
      } else {
        sp.color.copy(anchor.baseColor);
        if (e > 0.05) {
          sp.color.lerp(_erosionLightColor, e * 0.36);
        }
        const dimFactor = (isStalker ? 0.76 : 1.0) * (1 - e * 0.38);
        targetInt = anchor.baseIntensity * baseCfg.spotScale * 1.45 * mod * dimFactor;
        if (anchor.emissiveMat) {
          anchor.emissiveMat.emissive.copy(sp.color);
          anchor.emissiveMat.emissiveIntensity = Math.max(0.14, 1.85 * mod * dimFactor);
        }
      }

      slot.currentIntensity = THREE.MathUtils.damp(slot.currentIntensity, targetInt, flickering ? 24 : 9, dt);
      sp.intensity = slot.currentIntensity;
      sp.visible = sp.intensity > 0.1;

      if (flickering && !nearestFlickeringPos) {
        nearestFlickeringPos = anchor.position;
      }
    }

    // 6. Tight Inverse-Square Fill PointLights use the cached fixture assignment.
    for (const slot of this.fillPoints) {
      const anchor = slot.boundAnchor;
      const pl = slot.light;
      if (!anchor) {
        slot.currentIntensity = THREE.MathUtils.damp(slot.currentIntensity, 0, 8, dt);
        pl.intensity = slot.currentIntensity;
        pl.visible = pl.intensity > 0.1;
        continue;
      }

      pl.position.copy(anchor.position);
      pl.distance = Math.min(14.5, Math.max(10.0, anchor.distance * 0.76));

      if (anchor.isBroken || blackoutActive) {
        slot.currentIntensity = THREE.MathUtils.damp(slot.currentIntensity, 0, 14, dt);
        pl.intensity = slot.currentIntensity;
        pl.visible = pl.intensity > 0.1;
        if (anchor.emissiveMat) anchor.emissiveMat.emissiveIntensity = 0.03;
        continue;
      }

      const { mod, flickering } = this.evaluateAnchorMod(anchor, elapsed, isHostileZone, e);
      let targetInt = 0;

      if (isAlarm) {
        pl.color.copy(this.emergencyLightColor);
        const pulse = 0.28 + 0.72 * Math.max(0, Math.sin(elapsed * 7.2 + anchor.flickerSeed));
        targetInt = anchor.baseIntensity * 0.72 * pulse;
        if (anchor.emissiveMat) {
          anchor.emissiveMat.emissive.copy(this.emergencyLightColor);
          anchor.emissiveMat.emissiveIntensity = 2.1 * pulse;
        }
      } else {
        pl.color.copy(anchor.baseColor);
        if (e > 0.05) {
          pl.color.lerp(_erosionLightColor, e * 0.36);
        }
        const dimFactor = (isStalker ? 0.74 : 0.94) * (1 - e * 0.4);
        targetInt = anchor.baseIntensity * 0.85 * mod * dimFactor;
        if (anchor.emissiveMat) {
          anchor.emissiveMat.emissive.copy(pl.color);
          anchor.emissiveMat.emissiveIntensity = Math.max(0.12, 1.65 * mod * dimFactor);
        }
      }

      slot.currentIntensity = THREE.MathUtils.damp(slot.currentIntensity, targetInt, flickering ? 24 : 7, dt);
      pl.intensity = slot.currentIntensity;
      pl.visible = pl.intensity > 0.1;

      if (flickering && !nearestFlickeringPos) {
        nearestFlickeringPos = anchor.position;
      }
    }

    // 7. Pin Lightweight Volumetric Overhead Haze Cones to the 3 Nearest Working Ceiling Fixtures!
    const volCandidates = this.volumetricCandidatesScratch;
    volCandidates.length = 0;
    for (const entry of scored) {
      if (!entry.anchor.isBroken && entry.anchor.position.y >= 2.2 && entry.rawDist < 22) {
        volCandidates.push(entry);
        if (volCandidates.length >= VOLUMETRIC_CONE_COUNT) break;
      }
    }

    for (let i = 0; i < this.volumetricCones.length; i++) {
      const vc = this.volumetricCones[i];
      const entry = volCandidates[i];
      if (!entry || effectiveBlackout || this.isSoftwareGl || !this.qualityVolumetricEnabled) {
        vc.mesh.visible = false;
        continue;
      }
      const anchor = entry.anchor;
      const { mod } = this.evaluateAnchorMod(anchor, elapsed, isHostileZone, e);
      const coneH = Math.min(3.8, Math.max(1.8, anchor.position.y - 0.1));
      vc.mesh.visible = mod > 0.2;
      vc.mesh.position.set(anchor.position.x, anchor.position.y - coneH * 0.5 + 0.12, anchor.position.z);
      vc.mesh.scale.set(1.0, coneH, 1.0);
      vc.mat.uniforms.uColor.value.copy(isAlarm ? this.emergencyLightColor : anchor.baseColor);
      vc.mat.uniforms.uOpacity.value = baseCfg.hazeOpacity * mod * (isAlarm ? 1.5 : 1.0);
    }

    // 8. Drift floating atmospheric dust motes around player
    const pos = this.dustPositions;
    const cx = camera.position.x;
    const cz = camera.position.z;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] += Math.sin(elapsed * 0.4 + i) * dt * 0.065;
      pos[i + 1] += dt * 0.036;
      pos[i + 2] += Math.cos(elapsed * 0.35 + i) * dt * 0.065;

      if (pos[i] - cx > 12) pos[i] -= 24;
      else if (pos[i] - cx < -12) pos[i] += 24;
      if (pos[i + 2] - cz > 12) pos[i + 2] -= 24;
      else if (pos[i + 2] - cz < -12) pos[i + 2] += 24;
      if (pos[i + 1] > camera.position.y + 5.2) pos[i + 1] = Math.max(0.18, camera.position.y - 1.5);
    }
    this.dustPoints.geometry.attributes.position.needsUpdate = true;

    return { nearestFlickeringPos, nearestLightPos };
  }

  public dispose(): void {
    this.envTexture.dispose();
    this.flashlightCone.geometry.dispose();
    (this.flashlightCone.material as THREE.Material).dispose();
    this.volumetricConeGeo.dispose();
    for (const vc of this.volumetricCones) vc.mat.dispose();
    this.dustPoints.geometry.dispose();
    (this.dustPoints.material as THREE.Material).dispose();
  }
}
