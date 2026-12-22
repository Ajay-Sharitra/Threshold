import type { AcousticSurface, BiomeType } from './types';

export type FootstepMovement = 'crouch' | 'walk' | 'sprint';
export type PlayerNoiseState = FootstepMovement | 'idle' | 'hidden';

export interface FootstepAcousticProfile {
  surface: AcousticSurface;
  eventKind: 'footstep_crouch' | 'footstep_walk' | 'footstep_sprint' | 'water_splash';
  loudness: number;
  radiusM: number;
  noisePct: number;
}

interface SurfaceMovementProfile {
  loudness: number;
  radiusM: number;
  noisePct: number;
}

type ActiveSurfaceProfile = Record<FootstepMovement, SurfaceMovementProfile>;

export const BIOME_FOOTSTEP_SURFACE: Record<BiomeType, AcousticSurface> = {
  backrooms: 'carpet',
  poolrooms: 'tile',
  school: 'tile',
  arcade: 'tile',
  library: 'carpet',
  playrooms: 'carpet',
  supermarket: 'tile',
  mall: 'tile',
  emerald: 'stone',
  house: 'carpet',
  neural: 'stone',
  hospital: 'tile',
  metro: 'metal',
  airport: 'concrete',
  industrial: 'metal',
  hotel: 'carpet',
  bunker: 'metal',
  office: 'carpet',
  cavern: 'stone',
  apartments: 'carpet',
  fracture: 'stone',
  research: 'metal',
  parking: 'concrete',
  water_treatment: 'metal',
  warehouse: 'concrete',
  theme_park: 'tile',
};

const SURFACE_PROFILES: Record<AcousticSurface, ActiveSurfaceProfile> = {
  carpet: {
    crouch: { loudness: 0.045, radiusM: 3.5, noisePct: 9 },
    walk: { loudness: 0.16, radiusM: 8, noisePct: 30 },
    sprint: { loudness: 0.56, radiusM: 20, noisePct: 70 },
  },
  tile: {
    crouch: { loudness: 0.075, radiusM: 4.5, noisePct: 13 },
    walk: { loudness: 0.24, radiusM: 11, noisePct: 44 },
    sprint: { loudness: 0.7, radiusM: 25, noisePct: 86 },
  },
  metal: {
    crouch: { loudness: 0.11, radiusM: 5.5, noisePct: 18 },
    walk: { loudness: 0.31, radiusM: 14, noisePct: 56 },
    sprint: { loudness: 0.84, radiusM: 30, noisePct: 100 },
  },
  concrete: {
    crouch: { loudness: 0.065, radiusM: 4, noisePct: 12 },
    walk: { loudness: 0.22, radiusM: 10, noisePct: 40 },
    sprint: { loudness: 0.64, radiusM: 23, noisePct: 78 },
  },
  stone: {
    crouch: { loudness: 0.06, radiusM: 4, noisePct: 11 },
    walk: { loudness: 0.2, radiusM: 10, noisePct: 38 },
    sprint: { loudness: 0.62, radiusM: 22, noisePct: 76 },
  },
  water: {
    crouch: { loudness: 0.2, radiusM: 9, noisePct: 28 },
    walk: { loudness: 0.46, radiusM: 18, noisePct: 58 },
    sprint: { loudness: 0.86, radiusM: 30, noisePct: 94 },
  },
};

const EXPECTED_SPEED_MPS: Record<FootstepMovement, number> = {
  crouch: 1.85,
  walk: 3.45,
  sprint: 6,
};

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

/**
 * Resolves the surface sound profile used by both the stealth meter and the Predator's
 * hearing model. Movement speed scales the profile slightly so slow walking is quieter
 * than moving at full pace without allowing a surface to invert the crouch/walk/sprint order.
 */
export function getFootstepAcousticProfile(
  biome: BiomeType,
  submerged: boolean,
  movement: FootstepMovement,
  speedMps: number,
): FootstepAcousticProfile {
  const surface: AcousticSurface = submerged ? 'water' : BIOME_FOOTSTEP_SURFACE[biome];
  const base = SURFACE_PROFILES[surface][movement];
  const speedFactor =
    0.86 +
    clamp01(Math.max(0, speedMps) / EXPECTED_SPEED_MPS[movement]) * 0.14;

  const eventKind =
    surface === 'water'
      ? 'water_splash'
      : movement === 'sprint'
        ? 'footstep_sprint'
        : movement === 'crouch'
          ? 'footstep_crouch'
          : 'footstep_walk';

  return {
    surface,
    eventKind,
    loudness: Number(Math.min(0.98, base.loudness * speedFactor).toFixed(3)),
    radiusM: Number((base.radiusM * (0.9 + speedFactor * 0.1)).toFixed(1)),
    noisePct: Math.round(base.noisePct * speedFactor),
  };
}

/** The live stealth meter uses exactly the same material response as Predator hearing. */
export function getStealthNoiseTargetPct(
  biome: BiomeType,
  submerged: boolean,
  state: PlayerNoiseState,
  speedMps: number,
): number {
  if (state === 'hidden') return 2;
  if (state === 'idle') return 5;
  return getFootstepAcousticProfile(biome, submerged, state, speedMps).noisePct;
}
