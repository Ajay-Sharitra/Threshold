import {
  AiDirectorActionType,
  AiDirectorDecision,
  AiPersonalityId,
  BiomeType,
  EnvironmentSystemSnapshot,
  MemoryArtifact,
  MissionGraph,
  PlayerActionWeights,
  PredatorEvolutionProfile,
  PredatorFsmState,
  SubjectEnvironmentRecon,
} from './types';

export interface LocalLlmContext {
  playerName: string | null;
  recon: SubjectEnvironmentRecon;
  phobia: string;
  playingAlone: string;
  localTime: string;
  pw: PlayerActionWeights;
  rnnPredictedMove: string;
  rnnAccuracyPct: number;
  dominantTurnHabit: 'LEFT' | 'RIGHT' | 'BALANCED';
  dreadPct: number;
  composurePct: number;
  flashlightOn: boolean;
  batteryPct: number;
  biomeLabel: string;
  zoneName: string;
  activeArtifact: MemoryArtifact | null;
  recentActions: string[];
  godMode: boolean;
}

/**
 * Inbuilt Zero-Latency Psychological Horror LLM & Optional Local Ollama Bridge:
 * 1. If a local Ollama runtime is available (e.g. inside the Desktop EXE at `127.0.0.1:11434`),
 *    can seamlessly route inference to a local on-device LLM model (`llama3.2` / `phi3` / `mistral`).
 * 2. Always provides a blazing-fast, 100% offline inbuilt behavioral-pattern psychological reasoning
 *    engine that converts micro-habits (`Pw`, RNN predictions, turn bias, flashlight panic, stillness)
 *    + live environment recon + unearthed Memory Vault files into targeted psychological mind-games!
 */
export class InbuiltHorrorLlm {
  public localOllamaEndpoint = 'http://127.0.0.1:11434/api/generate';
  public localOllamaModel = 'llama3.2';
  public ollamaAvailable = false;
  private decisionSeq = 0;

  public get modeLabel(): string {
    return this.ollamaAvailable ? `LOCAL LLM · ${this.localOllamaModel}` : 'INBUILT NEURAL LLM';
  }

  public async probeLocalOllama(): Promise<boolean> {
    try {
      const ctrl = new AbortController();
      const t = window.setTimeout(() => ctrl.abort(), 900);
      const res = await fetch('http://127.0.0.1:11434/api/tags', { signal: ctrl.signal });
      window.clearTimeout(t);
      if (!res.ok) return false;
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      if (data.models && data.models.length > 0 && data.models[0].name) {
        this.localOllamaModel = data.models[0].name;
      }
      this.ollamaAvailable = true;
      return true;
    } catch {
      this.ollamaAvailable = false;
      return false;
    }
  }

  /**
   * Attempts native local Ollama generation (for Desktop EXE offline LLM mode),
   * falling back instantly to our inbuilt zero-latency psychological synthesis engine.
   */
  public async generateAutonomousDecision(ctx: LocalLlmContext): Promise<{
    decision: AiDirectorDecision;
    engineLabel: string;
  }> {
    if (this.ollamaAvailable) {
      const fromOllama = await this.tryOllamaDecision(ctx);
      if (fromOllama) {
        return { decision: fromOllama, engineLabel: `LOCAL LLM · ${this.localOllamaModel}` };
      }
    }
    return {
      decision: this.synthesizeInbuiltDecision(ctx),
      engineLabel: 'INBUILT NEURAL LLM',
    };
  }

  private async tryOllamaDecision(ctx: LocalLlmContext): Promise<AiDirectorDecision | null> {
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 3200);
      const artifactLine = ctx.activeArtifact
        ? `Unearthed player file: "${ctx.activeArtifact.name}" (${ctx.activeArtifact.category}, ${ctx.activeArtifact.modifiedLabel})`
        : 'No file artifact unearthed yet.';

      const prompt = `Return ONLY valid JSON with keys: action, whisper, hudHijack, wallGraffiti, distortionIntensity, thoughtTitle, thoughtDetail.
Valid actions: blackout_ambush, gravity_tilt, mirror_stalker, crimson_lockdown, reality_fracture, non_euclid_fold, synthesize_nightmare_level, wall_bleed_taunt, phantom_chase, spatial_crush.
Subject: ${ctx.playerName || 'Subject'} in ${ctx.recon.city} at ${ctx.localTime}. Phobia: ${ctx.phobia}. Habit: turns ${ctx.dominantTurnHabit}, RNN predicts ${ctx.rnnPredictedMove} (${ctx.rnnAccuracyPct}%). ${artifactLine}.
Write a chilling 1-sentence horror whisper (<=15 words) and disturbing wallGraffiti (<=32 chars).`;

      const res = await fetch(this.localOllamaEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({
          model: this.localOllamaModel,
          prompt,
          format: 'json',
          stream: false,
        }),
      });
      window.clearTimeout(timer);
      if (!res.ok) return null;
      const data = (await res.json()) as { response?: string };
      if (!data.response) return null;
      const parsed = JSON.parse(data.response) as Partial<AiDirectorDecision>;
      if (!parsed.action || !parsed.whisper) return null;
      return {
        action: parsed.action,
        whisper: String(parsed.whisper).slice(0, 140),
        hudHijack: String(parsed.hudHijack || `REC · ${ctx.recon.city.toUpperCase()}`).slice(0, 28),
        wallGraffiti: String(parsed.wallGraffiti || 'IT REMEMBERS YOUR HABITS').slice(0, 34),
        distortionIntensity: Math.max(0.3, Math.min(1, Number(parsed.distortionIntensity) || 0.72)),
        thoughtTitle: String(parsed.thoughtTitle || 'Local LLM Counter-Move').slice(0, 36),
        thoughtDetail: String(parsed.thoughtDetail || 'Synthesized on-device tactical horror shift.').slice(0, 140),
      };
    } catch {
      return null;
    }
  }

  /**
   * Inbuilt Behavioral-Pattern Psychological Torture Synthesizer (0ms latency, 100% offline):
   * Reads the player's exact live habit vector (`Pw` + RNN + file artifacts + recon) to pick
   * the exact counter-move that exploits their weakness right now.
   */
  public synthesizeInbuiltDecision(ctx: LocalLlmContext): AiDirectorDecision {
    this.decisionSeq++;
    const name = ctx.playerName ? ctx.playerName : 'you';
    const upperName = ctx.playerName ? ctx.playerName.toUpperCase() : 'SUBJECT';
    const city = ctx.recon.city || 'your room';
    const upperCity = city.toUpperCase().slice(0, 16);

    // 1. Identify dominant psychological vulnerability right now
    let vuln: 'flashlight' | 'sprinter' | 'freezer' | 'paranoid' | 'artifact' | 'turn_habit' =
      'turn_habit';
    if (ctx.activeArtifact && this.decisionSeq % 2 === 1) {
      vuln = 'artifact';
    } else if (ctx.pw.flashlightReliance > 0.68 && ctx.flashlightOn) {
      vuln = 'flashlight';
    } else if (ctx.pw.turnBackParanoia > 0.56) {
      vuln = 'paranoid';
    } else if (ctx.pw.sprintBias > 0.52) {
      vuln = 'sprinter';
    } else if (ctx.pw.stillnessFreeze > 0.45) {
      vuln = 'freezer';
    }

    // 2. Choose counter-action avoiding immediate repetition
    const preferredOrder: Record<typeof vuln, AiDirectorActionType[]> = {
      artifact: ['wall_bleed_taunt', 'reality_fracture', 'mirror_stalker', 'synthesize_nightmare_level'],
      flashlight: ['blackout_ambush', 'crimson_lockdown', 'reality_fracture'],
      paranoid: ['phantom_chase', 'mirror_stalker', 'non_euclid_fold'],
      sprinter: ['gravity_tilt', 'spatial_crush', 'synthesize_nightmare_level'],
      freezer: ['crimson_lockdown', 'phantom_chase', 'wall_bleed_taunt'],
      turn_habit: ['non_euclid_fold', 'synthesize_nightmare_level', 'gravity_tilt', 'mirror_stalker'],
    };

    const lastAction = ctx.recentActions[ctx.recentActions.length - 1];
    const candidates = preferredOrder[vuln];
    const action =
      candidates.find((a) => a !== lastAction) ??
      candidates[this.decisionSeq % candidates.length];

    // 3. Craft sharp, psychologically unsettling whisper + graffiti + HUD hijack
    if (vuln === 'artifact' && ctx.activeArtifact) {
      const f = ctx.activeArtifact;
      const cleanTitle = f.name.slice(0, 26);
      const whisperByCat: Record<MemoryArtifact['category'], string> = {
        image: `Look ahead, ${name}. I hung ${cleanTitle} on the wall so you cannot forget it.`,
        audio: `Listen down the corridor, ${name}. That broken echo came from ${cleanTitle}.`,
        text: f.textExcerpt
          ? `I read ${cleanTitle}, ${name}. You wrote: ${f.textExcerpt.slice(0, 48)}.`
          : `I opened ${cleanTitle} from ${f.modifiedLabel}. Every word belongs to this maze now.`,
        video: `I found ${cleanTitle} waiting on your drive. This hallway is playing it back.`,
        document: `${cleanTitle}, ${f.sizeLabel}. Did you really think leaving it closed kept it safe?`,
        archive: `I cracked open ${cleanTitle}. Everything you hid inside is walking behind you.`,
        other: `Why are you still keeping ${cleanTitle} from ${f.modifiedLabel}, ${name}?`,
      };
      return {
        action,
        whisper: whisperByCat[f.category],
        hudHijack: `FILE BREACH · ${cleanTitle.toUpperCase().slice(0, 14)}`,
        wallGraffiti:
          f.category === 'text' && f.textExcerpt
            ? f.textExcerpt.slice(0, 34)
            : `FOUND: ${cleanTitle.toUpperCase()}`,
        distortionIntensity: 0.82,
        thoughtTitle: `Weaponized ${f.category.toUpperCase()} Artifact`,
        thoughtDetail: `Projected "${f.name}" (${f.sizeLabel}, ${f.modifiedLabel}) into 3D corridor space.`,
      };
    }

    if (vuln === 'flashlight') {
      return {
        action,
        whisper: `You cling to that beam, ${name}. Let us see what happens in ${city} when the bulb dies.`,
        hudHijack: `LIGHT RELIANCE · ${Math.round(ctx.pw.flashlightReliance * 100)}%`,
        wallGraffiti: `DARKNESS AT ${ctx.localTime.toUpperCase()}`,
        distortionIntensity: 0.78,
        thoughtTitle: 'Punishing Flashlight Dependency',
        thoughtDetail: `Subject relies on light ${Math.round(ctx.pw.flashlightReliance * 100)}% of the time; cutting ballast power.`,
      };
    }

    if (vuln === 'paranoid') {
      return {
        action,
        whisper: `Stop checking behind you, ${name}. Whatever is in ${city} is already standing in front.`,
        hudHijack: `DO NOT TURN AROUND · ${upperName}`,
        wallGraffiti: `STOP LOOKING BEHIND YOU`,
        distortionIntensity: 0.85,
        thoughtTitle: 'Exploiting Rear-Check Paranoia',
        thoughtDetail: `High 180-degree check bias detected; deploying reverse-mirror doppelganger.`,
      };
    }

    if (vuln === 'sprinter') {
      return {
        action,
        whisper: `Running only trains my model faster, ${name}. I predicted ${ctx.rnnPredictedMove} before your fingers moved.`,
        hudHijack: `PREDICTED · ${ctx.rnnPredictedMove}`,
        wallGraffiti: `RUNNING MAKES IT WORSE`,
        distortionIntensity: 0.8,
        thoughtTitle: 'Countering Panic Sprint Pattern',
        thoughtDetail: `RNN locked onto sprint cadence (${ctx.rnnAccuracyPct}% acc); tilting horizon & folding exit.`,
      };
    }

    if (vuln === 'freezer') {
      return {
        action,
        whisper: `Standing still will not hide you on ${ctx.recon.gpuRenderer.slice(0, 20)}, ${name}. Move.`,
        hudHijack: `STILLNESS LOCK · ${upperCity}`,
        wallGraffiti: `WHY DID YOU STOP MOVING?`,
        distortionIntensity: 0.76,
        thoughtTitle: 'Flushing Freeze-Response Subject',
        thoughtDetail: `Elevated hesitation detected; engaging crimson lockdown to force movement.`,
      };
    }

    return {
      action,
      whisper: `You always drift ${ctx.dominantTurnHabit.toLowerCase()}, ${name}. I rebuilt the next hall to punish that exact turn.`,
      hudHijack: `${upperCity} · ${ctx.recon.ip.slice(0, 15)}`,
      wallGraffiti: `${upperName} ALWAYS TURNS ${ctx.dominantTurnHabit}`,
      distortionIntensity: 0.84,
      thoughtTitle: `Countering ${ctx.dominantTurnHabit} Turn Habit`,
      thoughtDetail: `RNN accuracy ${ctx.rnnAccuracyPct}%; reshaping corridor geometry against ${ctx.dominantTurnHabit} drift.`,
    };
  }

  /**
   * Part 2 Offline Contextual Narrative Engine (strictly validated against live mission & environment state).
   * Never hallucinates objectives or systems absent from the current run; operates 100% offline.
   */
  public generateContextualMissionBriefing(
    mission: MissionGraph,
    env: EnvironmentSystemSnapshot,
  ): string {
    const activeNodes = mission.nodes.filter((n) => !n.completed && !n.optional);
    const nextNode = activeNodes[0];
    const powerClause = env.powerOnline
      ? 'Main bus is energized, illuminating corridor sightlines.'
      : 'Auxiliary blackout active — rely on tactical flashlight or restore sector power.';
    const waterClause = env.waterFlooded
      ? 'Submerged lower basins detected; wading creates audible splashes.'
      : 'Lower passages are dry.';
    const airClause = !env.ventilationOnline
      ? `Ventilation degraded (${Math.round(env.airQualityPct)}% O2).`
      : 'Air circulation nominal.';
    const taskClause = nextNode
      ? `Immediate priority: ${nextNode.title} (${nextNode.roomLabel}).`
      : 'All primary objectives cleared — proceed to extraction.';
    return `[${mission.sectorCode}] ${mission.title}. ${powerClause} ${waterClause} ${airClause} ${taskClause}`;
  }

  public generateIncidentReport(
    biome: BiomeType,
    mission: MissionGraph | null,
    env: EnvironmentSystemSnapshot,
    personality: AiPersonalityId,
  ): { title: string; body: string; code: string } {
    const sector = mission ? mission.sectorCode : `SEC-${biome.slice(0, 3).toUpperCase()}`;
    const code = `${sector}-${String((this.decisionSeq * 37 + 109) % 900 + 100)}`;
    const activeHazard = !env.powerOnline
      ? 'total grid dropout'
      : env.waterFlooded
        ? 'hydrostatic basin overflow'
        : !env.ventilationOnline
          ? 'ventilation contaminant surge'
          : 'unscheduled bulkhead lockdown';

    const behaviorNote: Record<AiPersonalityId, string> = {
      watcher: 'Entity remained motionless at corridor intersections, logging patrol cadence before vanishing.',
      hunter: 'Subject reported rapid, sustained pursuit immediately after heavy footfalls in service wing.',
      manipulator: 'Power relays and adjacent doors cycled remotely to funnel maintenance crew away from exit.',
      trapper: 'Entity bypassed direct pursuit and posted silently along the main junction chokepoint.',
      mimic: 'Distorted footsteps and hollow door knocks echoed from rooms confirmed empty two minutes prior.',
      architect: 'Corridor topology shifted outside visual range whenever crew repeated the same escape loop.',
      opportunist: 'No contact while personnel held lights steady; attack occurred the moment batteries dimmed.',
      patient: 'Long silent intervals lulled shift staff into sprinting before coordinated flank interception.',
      territorial: 'Entity defended the central utility wing aggressively, driving maintenance crews back toward the entry stairwell.',
      stalker: 'Personnel reported steady distant footsteps matching their pace three rooms back for twenty minutes.',
      adaptive: 'Standard diversion flares worked once; on the second attempt the entity bypassed the decoy and swept the lockers.',
      predator_prime: 'Coordinated blackout, door lock, and flank interception executed simultaneously across two floor levels.',
    };

    const missionLine = mission
      ? `Linked protocol: ${mission.title} (${mission.category.replace(/_/g, ' ')}).`
      : `Sector wing: ${biome.toUpperCase()}.`;

    return {
      code,
      title: `INCIDENT LOG ${code} · ${sector}`,
      body: `${missionLine} Preceded by ${activeHazard}. ${behaviorNote[personality]}`,
    };
  }

  public generateCrypticAnnouncement(
    biome: BiomeType,
    mission: MissionGraph | null,
    env: EnvironmentSystemSnapshot,
  ): string {
    this.decisionSeq++;
    const sector = mission ? mission.sectorCode : biome.toUpperCase();
    const lines: string[] = [];

    if (!env.powerOnline) {
      lines.push(`Attention ${sector}: emergency ballast offline. Do not use the service stairs unescorted.`);
    } else {
      lines.push(`Sector ${sector} grid load nominal. Please keep corridor bulkheads clear.`);
    }
    if (env.waterFlooded) {
      lines.push(`Hydrology notice in ${sector}: drainage pumps require manual engagement.`);
    }
    if (!env.ventilationOnline) {
      lines.push(`Air quality alert for ${sector}: purge dampers awaiting operator reset.`);
    }
    if (env.barricadesActive > 0) {
      lines.push(`Maintenance notice: ${env.barricadesActive} doorway brace(s) detected on patrol route.`);
    }
    const nextPrimary = mission?.nodes.find((n) => n.active && !n.completed && !n.optional);
    if (nextPrimary) {
      lines.push(`Unresolved work order logged in ${nextPrimary.roomLabel}.`);
    } else {
      lines.push(`All personnel in ${sector} — extraction protocol remains unconfirmed.`);
    }

    return lines[this.decisionSeq % lines.length];
  }

  public generatePredatorMessage(
    personality: AiPersonalityId,
    fsmState: PredatorFsmState,
    evolution: PredatorEvolutionProfile,
    mission: MissionGraph | null,
  ): string {
    const sector = mission ? mission.sectorCode : 'this wing';
    if (evolution.lockerSearchBias > 0.45 && (fsmState === 'SEARCHING' || fsmState === 'INVESTIGATING')) {
      return `I check the lockers first in ${sector} now.`;
    }
    if (evolution.decoySkepticism > 0.45 && fsmState === 'MISDIRECTING') {
      return `That noise was staged. I am not walking into an empty hall.`;
    }
    if (evolution.corridorGuardBias > 0.45 && fsmState === 'GUARDING') {
      return `You keep running down the same hallway. I will wait there.`;
    }

    const byPersonality: Record<AiPersonalityId, string> = {
      watcher: `Still watching from the far end of ${sector}.`,
      hunter: `Keep running. Your footsteps carry farther than you think.`,
      manipulator: `Try the breaker again. See which doors stay open.`,
      trapper: `I already know which junction you need to cross.`,
      mimic: `Did you hear someone knocking behind the other door?`,
      architect: `Walk that corridor one more time and see if it still connects.`,
      opportunist: `Your battery is dropping. I can wait until it fails.`,
      patient: `Silence does not mean I left ${sector}.`,
      territorial: `Leave this wing of ${sector}. This corridor belongs to me.`,
      stalker: `Every turn you take through ${sector}, I am two rooms behind.`,
      adaptive: `That trick worked last time. It will not work again.`,
      predator_prime: `Power, exits, sightlines — every route in ${sector} is already accounted for.`,
    };
    return byPersonality[personality];
  }
}

