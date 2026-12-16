import * as THREE from 'three';
import { ActiveAnomaly, BiomeType, LightAnchor, SynthesizedLevelBlueprint } from './types';

const POOL_LIGHT_COUNT = 8;
const _tmpVec = new THREE.Vector3();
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
  keyInt: number;
  envInt: number;
}

/**
 * Reference-Accurate Per-Level Lighting Profiles (matched directly to the 21 uploaded reference images):
 * - backrooms: Classic muted damp yellow fluorescent office glow + dark shadow recesses
 * - poolrooms: Glossy cream tile corridor & soaring 11.5m cathedral cyan skylight halls
 * - school: Rosy-amber warm institutional corridor wash + modern white/teal lab hall reflections
 * - arcade: Dark moody emerald/purple hallway & shadowy navy golden-star cinema lobby spots
 * - library: Bright uncanny uniform fluorescent ceiling grid over "THE END" open hall
 * - playrooms: Eerily bright, saturated artificial daylight-fluorescent indoor turf playplace
 * - supermarket: Endless warm-yellow linear fluorescent tube ceiling over vast empty tile floor
 * - mall: Dramatic cold icy-blue daylight shaft pouring through ruined skylights into shadowed stores
 * - emerald: Pitch-black glossy corridor lit ONLY by vivid emerald green floor lights & glowing glass blocks
 * - house: Warm intimate amber tungsten lamps & dark oak residential shadows
 */
const BIOME_LIGHTING: Record<BiomeType, BiomeLightingProfile> = {
  backrooms: {
    fogColor: 0x110f0a,
    fogDensity: 0.036,
    hemiSky: 0xd8c68a,
    hemiGround: 0x1e1910,
    hemiInt: 0.26,
    keyColor: 0xf4e3b2,
    keyInt: 0.18,
    envInt: 0.3,
  },
  poolrooms: {
    fogColor: 0x0b1a1c,
    fogDensity: 0.022,
    hemiSky: 0xaad4cc,
    hemiGround: 0x142a2c,
    hemiInt: 0.34,
    keyColor: 0xd4f0ec,
    keyInt: 0.38,
    envInt: 0.38,
  },
  school: {
    fogColor: 0x16110e,
    fogDensity: 0.028,
    hemiSky: 0xd4b6a4,
    hemiGround: 0x261c18,
    hemiInt: 0.28,
    keyColor: 0xf2ccb4,
    keyInt: 0.22,
    envInt: 0.34,
  },
  arcade: {
    fogColor: 0x07060d,
    fogDensity: 0.034,
    hemiSky: 0x4e6678,
    hemiGround: 0x1d0f1a,
    hemiInt: 0.18,
    keyColor: 0xffd0a8,
    keyInt: 0.16,
    envInt: 0.28,
  },
  library: {
    fogColor: 0x161511,
    fogDensity: 0.019,
    hemiSky: 0xf0e4c8,
    hemiGround: 0x36322b,
    hemiInt: 0.44,
    keyColor: 0xfff2d6,
    keyInt: 0.32,
    envInt: 0.38,
  },
  playrooms: {
    fogColor: 0x0f1a18,
    fogDensity: 0.018,
    hemiSky: 0xcce8ff,
    hemiGround: 0x2a4526,
    hemiInt: 0.5,
    keyColor: 0xf5f9ff,
    keyInt: 0.42,
    envInt: 0.42,
  },
  supermarket: {
    fogColor: 0x161309,
    fogDensity: 0.02,
    hemiSky: 0xf2d88c,
    hemiGround: 0x2c2414,
    hemiInt: 0.36,
    keyColor: 0xffe49c,
    keyInt: 0.26,
    envInt: 0.36,
  },
  mall: {
    fogColor: 0x09101a,
    fogDensity: 0.021,
    hemiSky: 0x9ec4eb,
    hemiGround: 0x1b222c,
    hemiInt: 0.32,
    keyColor: 0xd2eaff,
    keyInt: 0.48,
    envInt: 0.4,
  },
  emerald: {
    fogColor: 0x020805,
    fogDensity: 0.038,
    hemiSky: 0x185c38,
    hemiGround: 0x041a0d,
    hemiInt: 0.1,
    keyColor: 0x38ff8c,
    keyInt: 0.08,
    envInt: 0.2,
  },
  house: {
    fogColor: 0x120b06,
    fogDensity: 0.036,
    hemiSky: 0xffba75,
    hemiGround: 0x26160b,
    hemiInt: 0.28,
    keyColor: 0xffc686,
    keyInt: 0.24,
    envInt: 0.34,
  },
  neural: {
    fogColor: 0x0b0a12,
    fogDensity: 0.03,
    hemiSky: 0x9cb6d8,
    hemiGround: 0x171422,
    hemiInt: 0.28,
    keyColor: 0xd8e2f6,
    keyInt: 0.26,
    envInt: 0.34,
  },
};

/**
 * Generates a cinematic high-contrast procedural PMREM reflection cube so chrome goggle rims,
 * rusted steel restraint bands, brass fixtures, and wet surfaces catch realistic specular highlights
 * without blinding white studio washout.
 */
function createCinematicDarkEnvTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x07080b);

  const stripGeo = new THREE.PlaneGeometry(5, 1.4);
  const warmMat = new THREE.MeshBasicMaterial({ color: 0x4a3822, side: THREE.DoubleSide });
  const coolMat = new THREE.MeshBasicMaterial({ color: 0x203848, side: THREE.DoubleSide });
  const rimMat = new THREE.MeshBasicMaterial({ color: 0x5c5852, side: THREE.DoubleSide });

  const topStrip = new THREE.Mesh(stripGeo, warmMat);
  topStrip.position.set(0, 7, 0);
  topStrip.rotation.x = Math.PI * 0.5;
  envScene.add(topStrip);

  const sideStrip = new THREE.Mesh(stripGeo, coolMat);
  sideStrip.position.set(7, 2.5, -4);
  sideStrip.lookAt(0, 0, 0);
  envScene.add(sideStrip);

  const backRim = new THREE.Mesh(stripGeo, rimMat);
  backRim.position.set(-6, 3.5, 5);
  backRim.lookAt(0, 0, 0);
  envScene.add(backRim);

  const tex = pmrem.fromScene(envScene, 0.06).texture;
  stripGeo.dispose();
  warmMat.dispose();
  coolMat.dispose();
  rimMat.dispose();
  pmrem.dispose();
  return tex;
}

export class AtmosphericLightingRig {
  private readonly scene: THREE.Scene;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly flashlight: THREE.SpotLight;
  private readonly flashlightTarget: THREE.Object3D;
  private readonly flashlightCone: THREE.Mesh;
  private readonly pooledLights: THREE.PointLight[] = [];
  private readonly fog: THREE.FogExp2;
  private readonly dustPoints: THREE.Points;
  private readonly dustPositions: Float32Array;
  private readonly envTexture: THREE.Texture;

  private readonly targetFogColor = new THREE.Color(0x0f0d08);
  private readonly emergencyLightColor = new THREE.Color(0xff1e16);

  private flashlightPower = 1;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, isSoftwareGl: boolean) {
    this.scene = scene;

    this.envTexture = createCinematicDarkEnvTexture(renderer);
    scene.environment = this.envTexture;
    scene.environmentIntensity = 0.3;

    this.fog = new THREE.FogExp2(0x0f0d08, 0.048);
    scene.fog = this.fog;
    scene.background = this.fog.color.clone();

    this.hemiLight = new THREE.HemisphereLight(0xc8b278, 0x1a150b, 0.18);
    scene.add(this.hemiLight);

    // High-resolution AAA Directional Skylight / Moonlight Shadow Caster (2048x2048 PCFSoft)
    this.keyLight = new THREE.DirectionalLight(0xd2e0f0, 0.18);
    this.keyLight.position.set(6, 22, 5);
    this.keyLight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      this.keyLight.shadow.mapSize.set(2048, 2048);
      this.keyLight.shadow.camera.near = 1;
      this.keyLight.shadow.camera.far = 52;
      const d = 18;
      this.keyLight.shadow.camera.left = -d;
      this.keyLight.shadow.camera.right = d;
      this.keyLight.shadow.camera.top = d;
      this.keyLight.shadow.camera.bottom = -d;
      this.keyLight.shadow.bias = -0.0004;
      this.keyLight.shadow.normalBias = 0.025;
      this.keyLight.shadow.radius = 2.5;
    }
    scene.add(this.keyLight);
    scene.add(this.keyLight.target);

    // AAA Real-Time Shadow-Casting Camcorder Flashlight (2048x2048 crisp dynamic shadows!)
    this.flashlight = new THREE.SpotLight(0xffeacc, 52, 40, Math.PI * 0.24, 0.55, 1.5);
    this.flashlight.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      this.flashlight.shadow.mapSize.set(2048, 2048);
      this.flashlight.shadow.camera.near = 0.18;
      this.flashlight.shadow.camera.far = 40;
      this.flashlight.shadow.bias = -0.00028;
      this.flashlight.shadow.normalBias = 0.022;
      this.flashlight.shadow.radius = 2.2;
    }
    this.flashlightTarget = new THREE.Object3D();
    scene.add(this.flashlight);
    scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // Subtle volumetric halogen dust beam
    const coneGeo = new THREE.ConeGeometry(2.15, 11.0, 22, 1, true);
    coneGeo.translate(0, -5.5, 0);
    coneGeo.rotateX(Math.PI * 0.5);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xffe8be,
      transparent: true,
      opacity: 0.024,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.flashlightCone = new THREE.Mesh(coneGeo, coneMat);
    scene.add(this.flashlightCone);

    // 8 Dynamic Pooled Real-Time PointLights (2 nearest room lights cast full omnidirectional real-time shadows!)
    for (let i = 0; i < POOL_LIGHT_COUNT; i++) {
      const pl = new THREE.PointLight(0xffebc0, 0, 22, 1.75);
      if (i < 2 && !isSoftwareGl) {
        pl.castShadow = true;
        pl.shadow.mapSize.set(512, 512);
        pl.shadow.camera.near = 0.3;
        pl.shadow.camera.far = 22;
        pl.shadow.bias = -0.001;
        pl.shadow.normalBias = 0.028;
      }
      scene.add(pl);
      this.pooledLights.push(pl);
    }

    // Floating atmospheric dust motes drifting through light shafts & flashlight cone
    const dustCount = 480;
    this.dustPositions = new Float32Array(dustCount * 3);
    for (let i = 0; i < dustCount; i++) {
      this.dustPositions[i * 3] = (Math.random() - 0.5) * 28;
      this.dustPositions[i * 3 + 1] = Math.random() * 8.5 + 0.2;
      this.dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 28;
    }
    const dustGeo = new THREE.BufferGeometry();
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const dustMat = new THREE.PointsMaterial({
      color: 0xeee4d2,
      size: 0.036,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;
    scene.add(this.dustPoints);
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
    const baseCfg = BIOME_LIGHTING[biome];
    const useNeural = biome === 'neural' && neuralSpec !== null;
    const cfgFogColor = useNeural ? neuralSpec.fogColorHex : baseCfg.fogColor;
    const cfgFogDensity = useNeural ? neuralSpec.fogDensity : baseCfg.fogDensity;
    const cfgKeyColor = useNeural ? neuralSpec.lightColorHex : baseCfg.keyColor;
    const cfgHemiSky = useNeural ? neuralSpec.lightColorHex : baseCfg.hemiSky;
    const cfgHemiGround = useNeural ? neuralSpec.fogColorHex : baseCfg.hemiGround;
    const cfgHemiInt = useNeural ? 0.26 + (1 - neuralSpec.flickerChaos) * 0.14 : baseCfg.hemiInt;
    const cfgKeyInt = useNeural ? 0.22 + (neuralSpec.openness * 0.2) : baseCfg.keyInt;
    const cfgEnvInt = useNeural ? 0.35 : baseCfg.envInt;
    const isAlarm = anomaly?.type === 'crimson_alarm';
    const isStalker = anomaly?.type === 'stalker_sighting';
    const colorAlpha = 1 - Math.exp(-3.4 * dt);
    const e = THREE.MathUtils.clamp(erosion01, 0, 1);

    // Update directional key light position, color, and crisp shadow frustum centered on player
    this.keyLight.position.set(camera.position.x + 6, 22, camera.position.z + 5);
    this.keyLight.target.position.set(camera.position.x, camera.position.y - 1.5, camera.position.z);
    _erosionColor.setHex(erosionTintHex);
    _erosionLightColor.copy(_erosionColor).offsetHSL(0, 0, 0.25);

    _tmpColor.setHex(isAlarm ? 0xaa1a14 : cfgKeyColor);
    if (!isAlarm && e > 0.02) {
      _tmpColor.lerp(_erosionColor, e * 0.45);
    }
    this.keyLight.color.lerp(_tmpColor, colorAlpha);
    const erosionDim = 1 - e * 0.48;
    const targetKeyInt = blackoutActive
      ? 0.01
      : isAlarm
        ? 0.06
        : (isHostileZone ? cfgKeyInt * 0.72 : cfgKeyInt) * erosionDim;
    this.keyLight.intensity = THREE.MathUtils.damp(this.keyLight.intensity, targetKeyInt, 4.0, dt);

    this.scene.environmentIntensity = THREE.MathUtils.damp(
      this.scene.environmentIntensity,
      blackoutActive ? 0.04 : cfgEnvInt * (1 - e * 0.35),
      3.5,
      dt,
    );

    if (blackoutActive) {
      this.targetFogColor.setHex(0x020203);
    } else if (isAlarm) {
      this.targetFogColor.setHex(0x1b0404);
    } else {
      // Smooth Sigmoid drift from the level's cozy palette toward the Predator's bruised trauma tint
      this.targetFogColor.setHex(cfgFogColor);
      if (e > 0.02) {
        this.targetFogColor.lerp(_erosionColor, e * 0.65);
      } else if (isHostileZone) {
        _tmpColor.setHex(0x06080b);
        this.targetFogColor.lerp(_tmpColor, 0.35);
      }
    }

    this.fog.color.lerp(this.targetFogColor, colorAlpha);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.fog.color);
    }

    const targetDensity = blackoutActive
      ? 0.095
      : isAlarm
        ? 0.058
        : cfgFogDensity + e * 0.022 + (isHostileZone ? 0.006 : 0);
    this.fog.density = THREE.MathUtils.damp(this.fog.density, targetDensity, 3.2, dt);

    const targetHemi = blackoutActive
      ? 0.015
      : isAlarm
        ? 0.07
        : (isStalker ? cfgHemiInt * 0.78 : cfgHemiInt) * (1 - e * 0.46);
    this.hemiLight.intensity = THREE.MathUtils.damp(this.hemiLight.intensity, targetHemi, 5.0, dt);
    _tmpColor.setHex(isAlarm ? 0x6b1212 : cfgHemiSky);
    if (!isAlarm && e > 0.02) {
      _tmpColor.lerp(_erosionColor, e * 0.4);
    }
    this.hemiLight.color.lerp(_tmpColor, colorAlpha);
    _tmpColor.setHex(cfgHemiGround);
    this.hemiLight.groundColor.lerp(_tmpColor, colorAlpha);

    // Handheld flashlight subtly dips during blackout, stalker sightings, or heavy nyctophobia erosion
    const targetFlash = flashlightOn ? 1 : 0;
    this.flashlightPower = THREE.MathUtils.damp(this.flashlightPower, targetFlash, 11, dt);
    const chaseFlicker = blackoutActive
      ? 0.04
      : (isStalker || e > 0.55) && Math.sin(elapsed * 29) > 0.88
        ? 0.62
        : 1.0;
    this.flashlight.intensity = 52 * this.flashlightPower * chaseFlicker;

    // Slight realistic hand-held offset so flashlight casts dramatic parallax shadows off furniture & monster
    this.flashlight.position.copy(camera.position);
    this.flashlight.position.y -= 0.14;
    _tmpVec.copy(camera.position).addScaledVector(cameraForward, 9.5);
    this.flashlightTarget.position.lerp(_tmpVec, 1 - Math.exp(-13 * dt));

    this.flashlightCone.visible = this.flashlightPower > 0.05 && !blackoutActive;
    this.flashlightCone.position.copy(this.flashlight.position);
    this.flashlightCone.lookAt(this.flashlightTarget.position);
    (this.flashlightCone.material as THREE.MeshBasicMaterial).opacity =
      0.024 * this.flashlightPower * chaseFlicker;

    // Bind 8 nearest dynamic ceiling/lamp anchors (2 closest cast real-time shadows!)
    const scored = allAnchors
      .map((anchor) => {
        const dx = anchor.position.x - camera.position.x;
        const dy = (anchor.position.y - camera.position.y) * 0.5;
        const dz = anchor.position.z - camera.position.z;
        return { anchor, distSq: dx * dx + dy * dy + dz * dz };
      })
      .sort((a, b) => a.distSq - b.distSq);

    let nearestFlickeringPos: THREE.Vector3 | null = null;
    const nearestLightPos = scored.length > 0 ? scored[0].anchor.position : null;

    for (let i = 0; i < POOL_LIGHT_COUNT; i++) {
      const pl = this.pooledLights[i];
      if (i >= scored.length) {
        pl.intensity = 0;
        continue;
      }

      const { anchor } = scored[i];
      pl.position.copy(anchor.position);
      pl.distance = anchor.distance;

      if (anchor.isBroken || blackoutActive) {
        pl.intensity = 0;
        if (anchor.emissiveMat) anchor.emissiveMat.emissiveIntensity = 0.04;
        continue;
      }

      const waveA = Math.sin(elapsed * anchor.flickerRate + anchor.flickerSeed);
      const waveB = Math.sin(elapsed * (anchor.flickerRate * 2.45) + anchor.flickerSeed * 1.7);
      let mod = 0.92 + 0.08 * waveA;
      let flickering = false;

      if (anchor.flickerRate > 6 && waveA * waveB < -0.58) {
        mod = 0.08;
        flickering = true;
      } else if ((isHostileZone || e > 0.35) && waveB < -0.72 + e * 0.22) {
        mod = 0.16;
        flickering = true;
      }

      if (isAlarm) {
        pl.color.copy(this.emergencyLightColor);
        const pulse = 0.3 + 0.7 * Math.max(0, Math.sin(elapsed * 7.2 + anchor.flickerSeed));
        pl.intensity = anchor.baseIntensity * 0.85 * pulse;
        if (anchor.emissiveMat) {
          anchor.emissiveMat.emissive.copy(this.emergencyLightColor);
          anchor.emissiveMat.emissiveIntensity = 2.4 * pulse;
        }
      } else {
        pl.color.copy(anchor.baseColor);
        if (e > 0.05) {
          pl.color.lerp(_erosionLightColor, e * 0.38);
        }
        const dimFactor = (isStalker ? 0.74 : 0.92) * (1 - e * 0.42);
        pl.intensity = anchor.baseIntensity * mod * dimFactor;
        if (anchor.emissiveMat) {
          anchor.emissiveMat.emissive.copy(pl.color);
          anchor.emissiveMat.emissiveIntensity = Math.max(0.12, 1.65 * mod * dimFactor);
        }
      }

      if (flickering && !nearestFlickeringPos) {
        nearestFlickeringPos = anchor.position;
      }
    }

    // Drift dust particles around camera
    const pos = this.dustPositions;
    const cx = camera.position.x;
    const cz = camera.position.z;
    for (let i = 0; i < pos.length; i += 3) {
      pos[i] += Math.sin(elapsed * 0.4 + i) * dt * 0.08;
      pos[i + 1] += dt * 0.045;
      pos[i + 2] += Math.cos(elapsed * 0.35 + i) * dt * 0.08;

      if (pos[i] - cx > 14) pos[i] -= 28;
      else if (pos[i] - cx < -14) pos[i] += 28;
      if (pos[i + 2] - cz > 14) pos[i + 2] -= 28;
      else if (pos[i + 2] - cz < -14) pos[i + 2] += 28;
      if (pos[i + 1] > camera.position.y + 6.5) pos[i + 1] = Math.max(0.15, camera.position.y - 1.5);
    }
    this.dustPoints.geometry.attributes.position.needsUpdate = true;

    return { nearestFlickeringPos, nearestLightPos };
  }

  public dispose(): void {
    this.envTexture.dispose();
    this.flashlightCone.geometry.dispose();
    (this.flashlightCone.material as THREE.Material).dispose();
    this.dustPoints.geometry.dispose();
    (this.dustPoints.material as THREE.Material).dispose();
  }
}
