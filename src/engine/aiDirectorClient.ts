import * as THREE from 'three';
import {
  AiDirectorDecision,
  AiDossierResponse,
  BiomeType,
  SubjectEnvironmentRecon,
  SynthesizedLevelBlueprint,
  SynthesizedTopology,
} from './types';

export interface DirectorRequestPayload {
  playerName: string | null;
  city: string;
  ip: string;
  isp: string;
  gpu: string;
  localTime: string;
  batteryPct: number | null;
  phobia: string;
  playingAlone: string;
  godMode: boolean;
  biomeLabel: string;
  zoneName: string;
  dreadPct: number;
  composurePct: number;
  flashlightOn: boolean;
  flashlightBatteryPct: number;
  rnnPredictedMove: string;
  rnnAccuracyPct: number;
  dominantTurnHabit: string;
  synthesizedCount: number;
  recentActions: string[];
}

export async function requestSubjectDossier(params: {
  name: string;
  phobia: string;
  playingAlone: string;
  godMode: boolean;
  localTime: string;
  recon: SubjectEnvironmentRecon;
}): Promise<{ dossier: AiDossierResponse | null; error: string | null }> {
  try {
    const res = await fetch('/api/ai/dossier', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: params.name,
        city: params.recon.city,
        country: params.recon.country,
        isp: params.recon.isp,
        ip: params.recon.ip,
        serverHost: params.recon.serverHost,
        serverRegion: params.recon.serverRegion,
        osLabel: params.recon.osLabel,
        gpu: params.recon.gpuRenderer,
        screenLabel: params.recon.screenLabel,
        localTime: params.localTime,
        batteryPct: params.recon.batteryPct,
        phobia: params.phobia,
        playingAlone: params.playingAlone,
        godMode: params.godMode,
      }),
    });
    const data = (await res.json()) as AiDossierResponse & { error?: string };
    if (!res.ok) {
      return {
        dossier: {
          codename: `SUBJECT-${params.name.toUpperCase().slice(0, 6) || 'ZERO'}`,
          psychEval: `Offline intake verified (${params.recon.osLabel}). Predator engine locked onto ${params.phobia || 'spatial isolation'} patterns.`,
          openingWhisper: `Offline containment active, ${params.name || 'subject'}. I do not need a network to learn your footsteps.`,
          huntingDoctrine: 'OFFLINE AUTONOMOUS PREDATION',
          wallGraffitiLines: [
            `WATCHING · ${(params.name || 'SUBJECT').toUpperCase().slice(0, 16)}`,
            `OFFLINE CONFINEMENT · ${params.recon.osLabel.toUpperCase().slice(0, 18)}`,
          ],
          threatRatingPct: params.godMode ? 94 : 78,
        },
        error: null,
      };
    }
    return { dossier: data, error: null };
  } catch {
    return {
      dossier: {
        codename: `SUBJECT-${params.name.toUpperCase().slice(0, 6) || 'ZERO'}`,
        psychEval: `Offline intake verified (${params.recon.osLabel}). Predator engine locked onto ${params.phobia || 'spatial isolation'} patterns.`,
        openingWhisper: `Offline containment active, ${params.name || 'subject'}. I do not need a network to learn your footsteps.`,
        huntingDoctrine: 'OFFLINE AUTONOMOUS PREDATION',
        wallGraffitiLines: [
          `WATCHING · ${(params.name || 'SUBJECT').toUpperCase().slice(0, 16)}`,
          `OFFLINE CONFINEMENT · ${params.recon.osLabel.toUpperCase().slice(0, 18)}`,
        ],
        threatRatingPct: params.godMode ? 94 : 78,
      },
      error: null,
    };
  }
}

export async function requestAutonomousDirectorDecision(
  payload: DirectorRequestPayload,
): Promise<{ decision: AiDirectorDecision | null; error: string | null }> {
  try {
    const res = await fetch('/api/ai/director', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as AiDirectorDecision & { error?: string };
    if (!res.ok) {
      return { decision: null, error: data.error || `HTTP ${res.status}` };
    }
    return { decision: data, error: null };
  } catch (err) {
    return {
      decision: null,
      error: err instanceof Error ? err.message : 'Director link unreachable.',
    };
  }
}

export async function requestGeminiSynthesizedLevel(params: {
  playerName: string | null;
  city: string;
  phobia: string;
  dominantTurnHabit: string;
  sprintBias: number;
  flashlightReliance: number;
  generationIndex: number;
  counterTargetBiome: BiomeType;
}): Promise<{
  blueprint: SynthesizedLevelBlueprint | null;
  whisperIntro: string | null;
  wallGraffiti: string | null;
  error: string | null;
}> {
  try {
    const res = await fetch('/api/ai/synthesize-level', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const d = (await res.json()) as Record<string, unknown>;
    if (!res.ok) {
      return {
        blueprint: null,
        whisperIntro: null,
        wallGraffiti: null,
        error: String(d.error || `HTTP ${res.status}`),
      };
    }

    const clamp = (v: unknown, lo: number, hi: number, fallback: number) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
    };

    const wallHue = clamp(d.wallHue, 0, 1, 0.12);
    const wallSat = clamp(d.wallSat, 0.08, 0.48, 0.22);
    const wallLight = clamp(d.wallLight, 0.18, 0.52, 0.34);

    const floorHue = clamp(d.floorHue, 0, 1, (wallHue + 0.12) % 1);
    const floorSat = clamp(d.floorSat, 0.08, 0.42, 0.18);
    const floorLight = clamp(d.floorLight, 0.12, 0.34, 0.2);

    const accentHue = clamp(d.accentHue, 0, 1, (wallHue + 0.5) % 1);
    const accentSat = clamp(d.accentSat, 0.3, 0.78, 0.52);
    const accentLight = clamp(d.accentLight, 0.3, 0.62, 0.45);

    const lightColor = new THREE.Color().setHSL(
      (accentHue + 0.05) % 1,
      Math.min(0.55, accentSat),
      0.72,
    );
    const fogColor = new THREE.Color().setHSL(wallHue, Math.min(0.45, wallSat + 0.08), 0.055);

    const seed = (Date.now() ^ ((params.generationIndex + 1) * 2654435761)) >>> 0;
    const blueprint: SynthesizedLevelBlueprint = {
      id: `ai_gen_${seed.toString(16)}_${params.generationIndex + 1}`,
      seed,
      generationIndex: params.generationIndex + 1,
      name: String(d.name || `SECTOR Ω-${(seed % 89) + 10} · Autonomous Wing`).slice(0, 48),
      shortName: String(d.shortName || `Ω-${(seed % 89) + 10}`).slice(0, 14),
      topology: (d.topology as SynthesizedTopology) || 'hyper_maze',
      ceilingHeight: Number(clamp(d.ceilingHeight, 2.55, 13.0, 4.2).toFixed(2)),
      openness: clamp(d.openness, 0.32, 0.92, 0.58),
      wallPattern:
        (d.wallPattern as SynthesizedLevelBlueprint['wallPattern']) || 'stained_concrete',
      floorPattern:
        (d.floorPattern as SynthesizedLevelBlueprint['floorPattern']) || 'wet_slate',
      wallHsl: [wallHue, wallSat, wallLight],
      floorHsl: [floorHue, floorSat, floorLight],
      accentHsl: [accentHue, accentSat, accentLight],
      lightColorHex: lightColor.getHex(),
      fogColorHex: fogColor.getHex(),
      fogDensity: clamp(d.fogDensity, 0.02, 0.058, 0.034),
      flickerChaos: clamp(d.flickerChaos, 0.22, 0.94, 0.58),
      disorientationFactor: 0.88,
      hasWater: Boolean(d.hasWater),
      propTheme:
        (d.propTheme as SynthesizedLevelBlueprint['propTheme']) || 'floating_doors',
      counterTargetBiome: params.counterTargetBiome,
      preferredTurnCounter: params.dominantTurnHabit === 'LEFT' ? 'left' : 'right',
    };

    return {
      blueprint,
      whisperIntro: typeof d.whisperIntro === 'string' ? d.whisperIntro : null,
      wallGraffiti: typeof d.wallGraffiti === 'string' ? d.wallGraffiti : null,
      error: null,
    };
  } catch (err) {
    return {
      blueprint: null,
      whisperIntro: null,
      wallGraffiti: null,
      error: err instanceof Error ? err.message : 'Level synthesis link unreachable.',
    };
  }
}
