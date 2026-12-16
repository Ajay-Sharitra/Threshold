import * as THREE from 'three';

export type BiomeType =
  | 'backrooms'
  | 'poolrooms'
  | 'school'
  | 'arcade'
  | 'library'
  | 'playrooms'
  | 'supermarket'
  | 'mall'
  | 'emerald'
  | 'house';

export type BiomePreference = 'seamless' | BiomeType;
export type VhsPreset = 'cinematic' | '1996' | 'degraded';
export type MonsterMode = 'stalking' | 'distant' | 'off';

export type AnomalyType =
  | 'stalker_sighting'
  | 'crimson_alarm'
  | 'spatial_crush'
  | 'mannequin_ambush'
  | 'memory_corruption';

export interface ActiveAnomaly {
  type: AnomalyType;
  label: string;
  startedAt: number;
  duration: number;
  intensity: number;
  worldPos: THREE.Vector3;
}

export interface EngineSettings {
  biomePreference: BiomePreference;
  vhsPreset: VhsPreset;
  monsterMode: MonsterMode;
  flashlightOn: boolean;
  audioEnabled: boolean;
  audioVolume: number;
  autoWalk: boolean;
}

export interface InteractableItem {
  id: string;
  position: THREE.Vector3;
  kind: 'portal' | 'tv' | 'locker' | 'chalkboard' | 'breaker' | 'mannequin' | 'sign' | 'window';
  prompt: string;
  inspectText: string;
  targetBiome?: BiomeType;
  triggered?: boolean;
  mesh?: THREE.Object3D;
  doorPivot?: THREE.Group;
  portalLookPos?: THREE.Vector3;
  doorKey?: string;
}

export interface RampZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Direction along which height ascends from 0 to topY ('+x' | '-x' | '+z' | '-z') */
  ascendAxis: '+x' | '-x' | '+z' | '-z';
  topY: number;
}

export interface UpperFloorZone {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y: number;
}

export interface HudSnapshot {
  biomeLabel: string;
  biomeType: BiomeType;
  floorLevel: number;
  cellX: number;
  cellZ: number;
  roomSerial: number;
  visitCount: number;
  layoutShifts: number;
  dreadLevel: number; // 0..100
  adaptedBiomeLabel: string | null;
  activeAnomalyLabel: string | null;
  interactionPrompt: string | null;
  inspectMessage: string | null;
  tapeSeconds: number;
  pointerLocked: boolean;
  webglFailed: boolean;
}

export interface WallCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Optional vertical range so 2nd-floor colliders don't block 1st floor and vice versa */
  minY?: number;
  maxY?: number;
}

export interface LightAnchor {
  position: THREE.Vector3;
  baseColor: THREE.Color;
  baseIntensity: number;
  distance: number;
  flickerSeed: number;
  flickerRate: number;
  isBroken: boolean;
  biome: BiomeType;
  emissiveMat?: THREE.MeshStandardMaterial;
}
