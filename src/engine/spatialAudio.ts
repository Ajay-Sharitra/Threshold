import * as THREE from 'three';
import { AcousticSurface, AudioBusVolumes, BiomeType } from './types';
import { BIOME_FOOTSTEP_SURFACE } from './stealthAcoustics';
import type { ChapterObjectiveMechanic } from './gameCampaign';

import { DEFAULT_AUDIO_BUSES } from './saveManager';

interface FootstepSurfaceTimbre {
  duration: number;
  frequency: number;
  spread: number;
  q: number;
  peak: number;
  reverb: boolean;
}

/** Immutable DSP presets reused by every footstep; never allocate a material table per step. */
const FOOTSTEP_SURFACE_TIMBRE: Record<AcousticSurface, FootstepSurfaceTimbre> = {
  carpet: { duration: 0.065, frequency: 220, spread: 45, q: 0.85, peak: 0.095, reverb: false },
  tile: { duration: 0.078, frequency: 1080, spread: 230, q: 2.2, peak: 0.14, reverb: true },
  metal: { duration: 0.115, frequency: 1960, spread: 300, q: 3.1, peak: 0.15, reverb: true },
  concrete: { duration: 0.082, frequency: 610, spread: 125, q: 1.7, peak: 0.12, reverb: true },
  stone: { duration: 0.09, frequency: 760, spread: 160, q: 1.9, peak: 0.125, reverb: true },
  water: { duration: 0.17, frequency: 1450, spread: 420, q: 1.2, peak: 0.18, reverb: true },
};


/**
 * Zero-Lag, High-Impact Cinematic Psychological Horror 3D Audio Engine.
 *
 * Performance architecture (eliminates ALL Web Audio lag & GC stutters):
 * - Pre-bakes all noise, breath, and dark-hall reverb buffers ONCE at startup (0 runtime buffer allocations).
 * - Uses ONE shared analog tape saturation shaper (`oversample: 'none'`, 512 samples) and ONE shared
 *   haunted slapback echo bus — ZERO per-event WaveShapers or leaked Delay feedback loops!
 * - Uses lightweight `equalpower` 3D panners + auto-disconnect cleanup on every one-shot sound.
 * - Throttles 3D listener updates cleanly to ~20Hz.
 * - Full 8-bus professional mix architecture: Master, Ambience, Music, Environment, Player, Predator, UI, Voice.
 *
 * Horror Sound Design (A24 / P.T. / Silent Hill philosophy):
 * - Massive dynamic range: suffocating quiet dark-room pressure so sudden cues hit like a shockwave.
 * - Authentic cinematic horror instruments: bowed metal / waterphone screeches, distant hollow knocks,
 *   unexplained footsteps that abruptly stop, detuned cursed piano/music-box notes, intimate close-ear
 *   breaths, sub-bass dread drops, and haunting dissonant minor-second string swells.
 */
export class LiminalSpatialAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterMixBus: GainNode | null = null;
  private ambienceBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private environmentBus: GainNode | null = null;
  private playerBus: GainNode | null = null;
  private predatorBus: GainNode | null = null;
  private uiBus: GainNode | null = null;
  private voiceBus: GainNode | null = null;
  private busVolumes: AudioBusVolumes = { ...DEFAULT_AUDIO_BUSES };
  private predatorProximity01 = 0;
  private gritSend: GainNode | null = null;
  private echoSend: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;

  // Pre-baked shared reusable buffers (zero runtime allocations!)
  private whiteNoiseBuf: AudioBuffer | null = null;
  private brownNoiseBuf: AudioBuffer | null = null;
  private breathNoiseBuf: AudioBuffer | null = null;

  // Clean oppressive infrasonic dread bed (pure chest-pressure sub beating, zero harsh buzz)
  private dreadDroneGain: GainNode | null = null;
  private dreadDroneOscA: OscillatorNode | null = null;
  private dreadDroneOscB: OscillatorNode | null = null;

  // Environmental room-tone, fluorescent hum & distant detuned muzak
  private humPanner: PannerNode | null = null;
  private humGain: GainNode | null = null;
  private hvacGain: GainNode | null = null;
  private muzakPanner: PannerNode | null = null;
  private muzakGain: GainNode | null = null;
  private muzakOscs: OscillatorNode[] = [];

  // Continuous blaring klaxon alarm nodes (activated during Crimson Lockdown)
  private klaxonOscA: OscillatorNode | null = null;
  private klaxonOscB: OscillatorNode | null = null;
  private klaxonGain: GainNode | null = null;
  private klaxonActive = false;

  // Continuous zero-GC shopping cart caster rolling & wobble squeak nodes
  private cartRollGain: GainNode | null = null;
  private cartRollFilter: BiquadFilterNode | null = null;
  private cartSqueakOsc: OscillatorNode | null = null;
  private cartSqueakGain: GainNode | null = null;

  private initialized = false;
  private enabled = true;
  private volume = 0.72;
  private lastStepTime = 0;
  private lastPursuerStepTime = 0;
  private listenerAccum = 0;
  private heartbeatAccum = 0;
  private dripAccum = 0;
  private scareEventAccum = 4.5;
  private chordTimer = 0;
  private chordIndex = 0;
  private silenceDuckActive = false;

  // Haunting minor / augmented decaying chords for distant abandoned mall/arcade
  private readonly ghostChords = [
    [146.83, 174.61, 207.65, 277.18], // Dm(maj7) eerie
    [138.59, 164.81, 196.0, 261.63],
    [130.81, 155.56, 196.0, 246.94],
    [123.47, 146.83, 185.0, 233.08],
  ];

  public unlock(): void {
    if (!this.initialized) this.initGraph();
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.applyMasterVolume();
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    this.busVolumes.master = this.volume;
    this.applyMasterVolume();
  }

  public setBusVolumes(buses: AudioBusVolumes): void {
    this.busVolumes = {
      master: Math.max(0, Math.min(1, buses.master)),
      ambience: Math.max(0, Math.min(1, buses.ambience)),
      music: Math.max(0, Math.min(1, buses.music)),
      environment: Math.max(0, Math.min(1, buses.environment)),
      player: Math.max(0, Math.min(1, buses.player)),
      predator: Math.max(0, Math.min(1, buses.predator)),
      ui: Math.max(0, Math.min(1, buses.ui)),
      voice: Math.max(0, Math.min(1, buses.voice)),
    };
    this.volume = this.busVolumes.master;
    this.applyMasterVolume();
    this.applyBusVolumes();
  }

  public getBusVolumes(): AudioBusVolumes {
    return { ...this.busVolumes };
  }

  /** Predator-proximity adaptive ducking: quietens music & background clutter as the threat closes in */
  public setPredatorProximity(proximity01: number): void {
    this.predatorProximity01 = Math.max(0, Math.min(1, proximity01));
    this.applyBusVolumes();
  }

  public setKlaxonActive(active: boolean): void {
    this.klaxonActive = active;
    if (!this.ctx || !this.klaxonGain) return;
    if (!active) {
      this.klaxonGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.08);
    }
  }

  public setSilenceDucking(active: boolean): void {
    this.silenceDuckActive = active;
    this.applyBusVolumes();
  }

  private applyMasterVolume(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.enabled ? this.busVolumes.master * 0.88 : 0;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  private applyBusVolumes(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const proximityDuck = 1 - this.predatorProximity01 * 0.42;
    const silenceDuck = this.silenceDuckActive ? 0.35 : 1.0;
    if (this.ambienceBus) {
      this.ambienceBus.gain.setTargetAtTime(
        this.busVolumes.ambience * (0.72 + 0.28 * proximityDuck) * silenceDuck,
        t,
        0.18,
      );
    }
    if (this.musicBus) {
      this.musicBus.gain.setTargetAtTime(
        this.busVolumes.music * proximityDuck * silenceDuck,
        t,
        0.22,
      );
    }
    if (this.environmentBus) {
      this.environmentBus.gain.setTargetAtTime(this.busVolumes.environment, t, 0.08);
    }
    if (this.playerBus) {
      this.playerBus.gain.setTargetAtTime(this.busVolumes.player, t, 0.08);
    }
    if (this.predatorBus) {
      this.predatorBus.gain.setTargetAtTime(
        this.busVolumes.predator * (1 + this.predatorProximity01 * 0.14),
        t,
        0.08,
      );
    }
    if (this.uiBus) {
      this.uiBus.gain.setTargetAtTime(this.busVolumes.ui, t, 0.05);
    }
    if (this.voiceBus) {
      this.voiceBus.gain.setTargetAtTime(this.busVolumes.voice, t, 0.08);
    }
  }

  /** Tactile industrial relay & surveillance terminal UI cues routed through the dedicated UI bus */
  public playUiCue(kind: 'hover' | 'click' | 'confirm' | 'alert' | 'error'): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.uiBus || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;

    if (kind === 'hover') {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(640, t);
      osc.frequency.exponentialRampToValueAtTime(480, t + 0.025);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.035, t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.03);
      osc.connect(g);
      g.connect(this.uiBus);
      osc.start(t);
      osc.stop(t + 0.035);
      return;
    }

    if (kind === 'click') {
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1180, t);
      osc.frequency.exponentialRampToValueAtTime(340, t + 0.032);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.075, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.042);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.uiBus);
      osc.start(t);
      osc.stop(t + 0.048);
      return;
    }

    if (kind === 'confirm') {
      const notes = [440, 660];
      notes.forEach((f, idx) => {
        const off = idx * 0.055;
        const osc = this.ctx!.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t + off);
        const g = this.ctx!.createGain();
        g.gain.setValueAtTime(0.07, t + off);
        g.gain.exponentialRampToValueAtTime(0.0008, t + off + 0.09);
        osc.connect(g);
        g.connect(this.uiBus!);
        osc.start(t + off);
        osc.stop(t + off + 0.1);
      });
      return;
    }

    if (kind === 'alert') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(310, t + 0.14);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1200;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.085, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.16);
      osc.connect(lp);
      lp.connect(g);
      g.connect(this.uiBus);
      osc.start(t);
      osc.stop(t + 0.17);
      return;
    }

    // error
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, t);
    osc.frequency.linearRampToValueAtTime(145, t + 0.12);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 620;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.uiBus);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  /** Fast 512-sample warm analog tape saturation curve (zero CPU overhead with oversample='none') */
  private makeWarmTapeCurve(drive: number): Float32Array<ArrayBuffer> {
    const n = 512;
    const curve = new Float32Array(new ArrayBuffer(n * 4));
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * drive);
    }
    return curve;
  }

  private initGraph(): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;
    const sr = ctx.sampleRate;

    // Pre-bake reusable audio buffers ONCE (zero main-thread allocation during gameplay!)
    this.whiteNoiseBuf = ctx.createBuffer(1, sr * 2, sr);
    const wd = this.whiteNoiseBuf.getChannelData(0);
    for (let i = 0; i < wd.length; i++) {
      wd[i] = Math.random() * 2 - 1;
    }

    this.brownNoiseBuf = ctx.createBuffer(1, sr * 3, sr);
    const bd = this.brownNoiseBuf.getChannelData(0);
    let lastBrown = 0;
    for (let i = 0; i < bd.length; i++) {
      const w = Math.random() * 2 - 1;
      lastBrown = (lastBrown + 0.025 * w) / 1.025;
      bd[i] = lastBrown * 3.1;
    }

    // Pink-filtered breath noise for realistic chilling close-ear exhales & whispers
    this.breathNoiseBuf = ctx.createBuffer(1, Math.floor(sr * 1.6), sr);
    const brd = this.breathNoiseBuf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < brd.length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      brd[i] = (b0 + b1 + b2 + white * 0.14) * 0.72;
    }

    // Clean high-dynamic-range master chain with transparent limiter (ZERO ugly constant fuzz!)
    const masterIn = ctx.createGain();
    masterIn.gain.value = 1.0;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 14;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.005;
    compressor.release.value = 0.18;

    const masterOut = ctx.createGain();
    masterOut.gain.value = this.enabled ? this.volume * 0.88 : 0;

    masterIn.connect(compressor);
    compressor.connect(masterOut);
    masterOut.connect(ctx.destination);

    this.masterMixBus = masterIn;
    this.masterGain = masterOut;

    // 8-Bus Modular Gain Matrix feeding the Master Bus
    const makeBus = (initialGain: number): GainNode => {
      const g = ctx.createGain();
      g.gain.value = initialGain;
      g.connect(masterIn);
      return g;
    };
    this.ambienceBus = makeBus(this.busVolumes.ambience);
    this.musicBus = makeBus(this.busVolumes.music);
    this.environmentBus = makeBus(this.busVolumes.environment);
    this.playerBus = makeBus(this.busVolumes.player);
    this.predatorBus = makeBus(this.busVolumes.predator);
    this.uiBus = makeBus(this.busVolumes.ui);
    this.voiceBus = makeBus(this.busVolumes.voice);

    // Shared Tape-Grit Bus (ONLY sounds explicitly sent here get eerie analog overdrive — zero lag!)
    const gritSend = ctx.createGain();
    gritSend.gain.value = 0.95;
    const sharedShaper = ctx.createWaveShaper();
    sharedShaper.curve = this.makeWarmTapeCurve(4.2);
    sharedShaper.oversample = 'none';
    const gritFilter = ctx.createBiquadFilter();
    gritFilter.type = 'lowpass';
    gritFilter.frequency.value = 3400;
    gritSend.connect(sharedShaper);
    sharedShaper.connect(gritFilter);
    gritFilter.connect(masterIn);
    this.gritSend = gritSend;

    // Shared Haunted Corridor Slapback Echo (created ONCE, zero node leaks!)
    const echoSend = ctx.createGain();
    echoSend.gain.value = 0.45;
    const echoDelay = ctx.createDelay(0.5);
    echoDelay.delayTime.value = 0.19;
    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.value = 1350;
    const echoFb = ctx.createGain();
    echoFb.gain.value = 0.34;
    echoSend.connect(echoDelay);
    echoDelay.connect(echoLp);
    echoLp.connect(echoFb);
    echoFb.connect(echoDelay);
    echoLp.connect(masterIn);
    this.echoSend = echoSend;

    // 1. Dark Concrete / Empty Hall Convolution Reverb (2.2s lean stereo tail — crisp, haunting, fast!)
    const revLen = Math.floor(sr * 2.2);
    const impulse = ctx.createBuffer(2, revLen, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lpState = 0;
      for (let i = 0; i < revLen; i++) {
        const decay = Math.pow(1 - i / revLen, 2.6);
        const raw = (Math.random() * 2 - 1) * decay;
        // Dark damping filter on impulse so reverb sounds like cold concrete/tile, not bright hiss!
        lpState = lpState * 0.72 + raw * 0.28;
        data[i] = lpState * 0.75;
      }
    }
    const reverb = ctx.createConvolver();
    reverb.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.58;
    reverb.connect(wet);
    wet.connect(masterIn);
    this.reverbNode = reverb;

    const send = ctx.createGain();
    send.gain.value = 0.65;
    send.connect(reverb);
    this.reverbSend = send;

    // 2. Oppressive Sub-Bass Abyssal Pressure Bed (clean beating sines — felt in your chest, NOT buzzing!)
    const droneA = ctx.createOscillator();
    droneA.type = 'sine';
    droneA.frequency.value = 34.0;
    const droneB = ctx.createOscillator();
    droneB.type = 'triangle';
    droneB.frequency.value = 35.8; // Slow 1.8Hz creeping pressure pulse
    const droneLp = ctx.createBiquadFilter();
    droneLp.type = 'lowpass';
    droneLp.frequency.value = 78;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.09;
    droneA.connect(droneLp);
    droneB.connect(droneLp);
    droneLp.connect(droneGain);
    droneGain.connect(this.ambienceBus);
    droneA.start();
    droneB.start();
    this.dreadDroneOscA = droneA;
    this.dreadDroneOscB = droneB;
    this.dreadDroneGain = droneGain;

    // 3. Subtle Fluorescent Ballast Hum (restrained & realistic, not obnoxious)
    const humPanner = this.createPanner(2.5, 20, 1.5);
    const humGain = ctx.createGain();
    humGain.gain.value = 0.045;
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'bandpass';
    humFilter.frequency.value = 120;
    humFilter.Q.value = 3.0;
    for (const [freq, amp] of [[60, 0.35], [120, 0.45]] as const) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = amp;
      osc.connect(g);
      g.connect(humFilter);
      osc.start();
    }
    humFilter.connect(humGain);
    humGain.connect(humPanner);
    humPanner.connect(this.ambienceBus);
    this.humPanner = humPanner;
    this.humGain = humGain;

    // 4. Deep Empty-Building Room Tone (very quiet dark air rumble so silence feels heavy)
    const hvac = ctx.createBufferSource();
    hvac.buffer = this.brownNoiseBuf;
    hvac.loop = true;
    const hvacFilter = ctx.createBiquadFilter();
    hvacFilter.type = 'lowpass';
    hvacFilter.frequency.value = 115;
    const hvacGain = ctx.createGain();
    hvacGain.gain.value = 0.12;
    hvac.connect(hvacFilter);
    hvacFilter.connect(hvacGain);
    hvacGain.connect(this.ambienceBus);
    hvac.start();
    this.hvacGain = hvacGain;

    // 5. Distant Haunting Out-of-Tune Ghost Hall Pad (routed through Music Bus)
    const muzakPanner = this.createPanner(4, 40, 1.1);
    const muzakFilter = ctx.createBiquadFilter();
    muzakFilter.type = 'lowpass';
    muzakFilter.frequency.value = 320;
    const muzakGain = ctx.createGain();
    muzakGain.gain.value = 0;
    for (const freq of this.ghostChords[0]) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.detune.value = (Math.random() - 0.5) * 28;
      osc.connect(muzakFilter);
      osc.start();
      this.muzakOscs.push(osc);
    }
    muzakFilter.connect(muzakGain);
    muzakGain.connect(muzakPanner);
    muzakPanner.connect(this.musicBus);
    this.muzakPanner = muzakPanner;
    this.muzakGain = muzakGain;

    // 6. Echoing Facility Lockdown Klaxon Alarm (Environment Bus)
    const klaxonFilter = ctx.createBiquadFilter();
    klaxonFilter.type = 'bandpass';
    klaxonFilter.frequency.value = 640;
    klaxonFilter.Q.value = 2.6;
    const klaxonGain = ctx.createGain();
    klaxonGain.gain.value = 0;
    const kOscA = ctx.createOscillator();
    kOscA.type = 'sawtooth';
    kOscA.frequency.value = 480;
    const kOscB = ctx.createOscillator();
    kOscB.type = 'triangle';
    kOscB.frequency.value = 240;
    kOscA.connect(klaxonFilter);
    kOscB.connect(klaxonFilter);
    klaxonFilter.connect(klaxonGain);
    klaxonGain.connect(this.environmentBus);
    klaxonGain.connect(reverb);
    kOscA.start();
    kOscB.start();
    this.klaxonOscA = kOscA;
    this.klaxonOscB = kOscB;
    this.klaxonGain = klaxonGain;

    // 7. Continuous Shopping Cart Caster Rolling & Worn-Wheel Wobble Squeak (Environment Bus)
    const cartNoise = ctx.createBufferSource();
    cartNoise.buffer = this.whiteNoiseBuf;
    cartNoise.loop = true;
    const cartBp = ctx.createBiquadFilter();
    cartBp.type = 'bandpass';
    cartBp.frequency.value = 420;
    cartBp.Q.value = 2.4;
    const cartGain = ctx.createGain();
    cartGain.gain.value = 0;
    cartNoise.connect(cartBp);
    cartBp.connect(cartGain);
    cartGain.connect(this.environmentBus);
    cartGain.connect(send);
    cartNoise.start();
    this.cartRollFilter = cartBp;
    this.cartRollGain = cartGain;

    const squeakOsc = ctx.createOscillator();
    squeakOsc.type = 'triangle';
    squeakOsc.frequency.value = 1880;
    const squeakGain = ctx.createGain();
    squeakGain.gain.value = 0;
    squeakOsc.connect(squeakGain);
    squeakGain.connect(this.environmentBus);
    squeakOsc.start();
    this.cartSqueakOsc = squeakOsc;
    this.cartSqueakGain = squeakGain;

    this.initialized = true;
    this.applyBusVolumes();
  }

  /** Ultra-fast equalpower 3D panner (zero expensive HRTF convolution CPU spikes!) */
  private createPanner(refDist: number, maxDist: number, rolloff: number): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = refDist;
    p.maxDistance = maxDist;
    p.rolloffFactor = rolloff;
    return p;
  }

  private setPannerPos(p: PannerNode, x: number, y: number, z: number): void {
    if (!this.ctx) return;
    if (p.positionX) {
      p.positionX.value = x;
      p.positionY.value = y;
      p.positionZ.value = z;
    } else {
      p.setPosition(x, y, z);
    }
  }

  private scheduleDisconnect(node: AudioNode, delayMs: number): void {
    window.setTimeout(() => {
      try {
        node.disconnect();
      } catch {
        // Already disconnected
      }
    }, delayMs);
  }

  public update(
    dt: number,
    elapsed: number,
    camera: THREE.PerspectiveCamera,
    cameraForward: THREE.Vector3,
    biome: BiomeType,
    nearestLightPos: THREE.Vector3 | null,
    isFlickering: boolean,
    dread01: number,
    beingChased: boolean,
    aiIntelligence01 = 0.5,
  ): void {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const isDormantOpening = aiIntelligence01 < 0.24;

    // Throttle 3D listener updates cleanly to ~20Hz (zero per-frame AudioParam spam!)
    this.listenerAccum += dt;
    if (this.listenerAccum >= 0.05) {
      this.listenerAccum = 0;
      const listener = this.ctx.listener;
      if (listener.positionX) {
        listener.positionX.value = camera.position.x;
        listener.positionY.value = camera.position.y;
        listener.positionZ.value = camera.position.z;
        listener.forwardX.value = cameraForward.x;
        listener.forwardY.value = cameraForward.y;
        listener.forwardZ.value = cameraForward.z;
        listener.upX.value = 0;
        listener.upY.value = 1;
        listener.upZ.value = 0;
      } else {
        listener.setPosition(camera.position.x, camera.position.y, camera.position.z);
        listener.setOrientation(cameraForward.x, cameraForward.y, cameraForward.z, 0, 1, 0);
      }

      const isMall = biome === 'mall' || biome === 'supermarket' || biome === 'airport';
      const isPool = biome === 'poolrooms' || biome === 'cavern';
      const isNeural = biome === 'neural' || biome === 'fracture';
      const isEchoHall =
        biome === 'emerald' ||
        biome === 'school' ||
        biome === 'arcade' ||
        biome === 'metro' ||
        biome === 'industrial' ||
        biome === 'hospital' ||
        isNeural;

      if (this.humPanner && this.humGain) {
        if (nearestLightPos) {
          this.setPannerPos(this.humPanner, nearestLightPos.x, nearestLightPos.y, nearestLightPos.z);
        }
        // Phase 0 Backrooms opening: prominent, hypnotic 60Hz/120Hz fluorescent ballast buzz!
        const baseBackroomsHum = isDormantOpening && biome === 'backrooms' ? 0.105 : 0.048;
        const targetHum = this.klaxonActive
          ? 0.008
          : isPool || biome === 'house' || biome === 'hotel'
            ? 0.015
            : isFlickering
              ? isDormantOpening
                ? 0.145
                : 0.11
              : baseBackroomsHum;
        this.humGain.gain.setTargetAtTime(targetHum, t, 0.12);
      }

      if (this.reverbSend && this.hvacGain && this.muzakGain && this.muzakPanner) {
        const wetLevel = isPool ? 0.96 : isNeural ? 0.9 : isMall || isEchoHall ? 0.74 : 0.42;
        this.reverbSend.gain.setTargetAtTime(wetLevel, t, 0.35);
        this.hvacGain.gain.setTargetAtTime(
          isDormantOpening ? 0.075 : isMall || isNeural || biome === 'industrial' || biome === 'bunker' ? 0.15 : 0.1,
          t,
          0.35,
        );
        this.muzakGain.gain.setTargetAtTime(
          !isDormantOpening &&
            (biome === 'mall' || biome === 'arcade' || biome === 'playrooms') &&
            !this.klaxonActive
            ? 0.022
            : 0.001,
          t,
          0.9,
        );
        this.setPannerPos(this.muzakPanner, camera.position.x + 12, 6.0, camera.position.z - 10);
      }

      // Clean chest-pressure sub-bass bed stays near-silent during Phase 0 or deliberate silence windows!
      if (this.dreadDroneGain && this.dreadDroneOscA && this.dreadDroneOscB) {
        const intelScale = isDormantOpening ? 0.18 : 0.45 + aiIntelligence01 * 0.65;
        const silenceMul = this.silenceDuckActive && !beingChased ? 0.16 : 1.0;
        const targetDrone = ((0.065 + dread01 * 0.15) * intelScale + (beingChased ? 0.12 : 0)) * silenceMul;
        this.dreadDroneGain.gain.setTargetAtTime(targetDrone, t, 0.35);
        const slowDrift = Math.sin(elapsed * 0.35) * 1.1;
        this.dreadDroneOscA.frequency.setTargetAtTime(32.5 + slowDrift - dread01 * 3.5, t, 0.25);
        this.dreadDroneOscB.frequency.setTargetAtTime(34.4 - slowDrift * 0.7 + dread01 * 2.2, t, 0.25);
      }
    }

    // Blaring Klaxon Sweep when active
    if (this.klaxonActive && this.klaxonOscA && this.klaxonOscB && this.klaxonGain) {
      const cycle = elapsed % 1.15;
      const blast = cycle < 0.72;
      const sweep = blast ? 520 - (cycle / 0.72) * 180 : 320;
      this.klaxonOscA.frequency.setTargetAtTime(sweep, t, 0.025);
      this.klaxonOscB.frequency.setTargetAtTime(sweep * 0.502, t, 0.025);
      this.klaxonGain.gain.setTargetAtTime(blast ? 0.2 : 0.01, t, 0.03);
    }

    // Adaptive Terrified Heartbeat
    if (!isDormantOpening && (beingChased || dread01 > 0.42)) {
      const bpm = beingChased ? 112 : 60 + dread01 * 44;
      const interval = 60 / bpm;
      this.heartbeatAccum += dt;
      if (this.heartbeatAccum >= interval) {
        this.heartbeatAccum = 0;
        this.playHeartbeat(beingChased ? 0.34 : 0.1 + dread01 * 0.18);
      }
    }

    // Echoing lonely water drips in Poolrooms / Cavern / Metro / Emerald / Neural
    if (
      biome === 'poolrooms' ||
      biome === 'cavern' ||
      biome === 'metro' ||
      biome === 'emerald' ||
      biome === 'neural'
    ) {
      this.dripAccum += dt;
      if (this.dripAccum > (biome === 'poolrooms' || biome === 'cavern' ? 2.4 : 4.6)) {
        this.dripAccum = 0;
        const dripPos = new THREE.Vector3(
          camera.position.x + (Math.random() - 0.5) * 14,
          2.2,
          camera.position.z + (Math.random() - 0.5) * 14,
        );
        this.playWaterDrip(dripPos);
      }
    }

    // Unexplained Cinematic Horror Micro-Scares ONLY begin once AI awakens past Phase 0 (>= 24%)!
    if (!isDormantOpening) {
      this.scareEventAccum -= dt;
      if (this.scareEventAccum <= 0) {
        const pace = Math.max(6.5, 16.5 - aiIntelligence01 * 5.5 - dread01 * 4.0);
        this.scareEventAccum = pace + Math.random() * 5.5;
        this.triggerUnexplainedHorrorCue(camera.position, cameraForward, dread01);
      }
    }

    this.chordTimer += dt;
    if (this.chordTimer > 7.5) {
      this.chordTimer = 0;
      this.chordIndex = (this.chordIndex + 1) % this.ghostChords.length;
      const chord = this.ghostChords[this.chordIndex];
      this.muzakOscs.forEach((osc, idx) => {
        osc.frequency.setTargetAtTime(chord[idx] * (0.94 - dread01 * 0.07), t, 1.2);
      });
    }
  }

  /**
   * Fires ONE genuine psychological horror audio cue from a dark direction around the player:
   * - Distant 3 hollow door knocks echoing in an empty corridor
   * - Bowed rusted metal / Waterphone horror screech
   * - Unexplained nearby footsteps that abruptly STOP
   * - Single cursed detuned piano/music-box note decaying into pitch-drop darkness
   * - Intimate close-ear cold inhale behind left/right ear
   */
  private triggerUnexplainedHorrorCue(
    playerPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
    dread01: number,
  ): void {
    const angle = Math.random() * Math.PI * 2;
    const dist = 7 + Math.random() * 11;
    const pos = new THREE.Vector3(
      playerPos.x + Math.cos(angle) * dist,
      playerPos.y,
      playerPos.z + Math.sin(angle) * dist,
    );

    const roll = Math.random();
    if (roll < 0.24) {
      this.playDistantKnocks(pos);
    } else if (roll < 0.48) {
      this.playWaterphoneScreech(pos, 0.72 + dread01 * 0.35);
    } else if (roll < 0.70) {
      this.playUnexplainedSteps(pos);
    } else if (roll < 0.86) {
      this.playCursedMusicNote(pos);
    } else {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.playBinauralWhisperBed(playerPos, cameraForward, side, 1.8, dread01 > 0.5, 0.75);
    }
  }

  /**
   * Iconic Horror Waterphone / Bowed Rusted Metal Screech:
   * FM-modulated inharmonic metallic partials gliding ominously through cavernous dark reverb.
   */
  private playWaterphoneScreech(worldPos: THREE.Vector3, intensity = 1.0): void {
    if (!this.ctx || !this.reverbNode || !this.masterMixBus || !this.enabled) return;
    const t = this.ctx.currentTime;
    const dur = 2.6 + Math.random() * 1.4;

    const panner = this.createPanner(3, 46, 0.9);
    this.setPannerPos(panner, worldPos.x, worldPos.y + 0.8, worldPos.z);

    // Carrier + inharmonic FM modulator creates authentic eerie bowed-steel / waterphone shimmer!
    const carrier = this.ctx.createOscillator();
    carrier.type = 'sine';
    const startF = 480 + Math.random() * 340;
    const peakF = startF * (1.28 + Math.random() * 0.35);
    carrier.frequency.setValueAtTime(startF, t);
    carrier.frequency.exponentialRampToValueAtTime(peakF, t + dur * 0.55);
    carrier.frequency.exponentialRampToValueAtTime(startF * 0.74, t + dur);

    const mod = this.ctx.createOscillator();
    mod.type = 'sine';
    mod.frequency.setValueAtTime(startF * 1.414, t); // irrational √2 metallic ratio!
    mod.frequency.linearRampToValueAtTime(peakF * 1.37, t + dur);

    const modGain = this.ctx.createGain();
    modGain.gain.setValueAtTime(18, t);
    modGain.gain.linearRampToValueAtTime(210 * intensity, t + dur * 0.48);
    modGain.gain.exponentialRampToValueAtTime(12, t + dur);

    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1150, t);
    bp.Q.value = 2.2;

    const env = this.ctx.createGain();
    env.gain.setValueAtTime(0.0004, t);
    env.gain.linearRampToValueAtTime(0.11 * intensity, t + dur * 0.38);
    env.gain.exponentialRampToValueAtTime(0.0004, t + dur);

    mod.connect(modGain);
    modGain.connect(carrier.frequency);
    carrier.connect(bp);
    bp.connect(env);
    env.connect(panner);
    panner.connect(this.reverbNode);
    panner.connect(this.masterMixBus);

    carrier.start(t);
    mod.start(t);
    carrier.stop(t + dur + 0.05);
    mod.stop(t + dur + 0.05);
    this.scheduleDisconnect(panner, (dur + 0.2) * 1000);
  }

  /** Three eerie hollow wooden knocks echoing from a dark unseen door, then dead silence. */
  private playDistantKnocks(worldPos: THREE.Vector3): void {
    if (!this.ctx || !this.reverbNode || !this.masterMixBus || !this.whiteNoiseBuf || !this.enabled) return;
    const t = this.ctx.currentTime;
    const panner = this.createPanner(2.5, 42, 0.95);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);

    const offsets = [0.0, 0.34, 0.72];
    for (const off of offsets) {
      // Hollow wood cavity thump
      const body = this.ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(195 + Math.random() * 25, t + off);
      body.frequency.exponentialRampToValueAtTime(76, t + off + 0.065);
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(0.32, t + off);
      bg.gain.exponentialRampToValueAtTime(0.001, t + off + 0.09);
      body.connect(bg);
      bg.connect(panner);
      body.start(t + off);
      body.stop(t + off + 0.1);

      // Crisp knuckle impact transient from pre-baked white noise
      const src = this.ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 820 + Math.random() * 180;
      bp.Q.value = 3.4;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.22, t + off);
      ng.gain.exponentialRampToValueAtTime(0.001, t + off + 0.038);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(panner);
      src.start(t + off, Math.random() * 0.8, 0.045);
    }

    panner.connect(this.reverbNode);
    panner.connect(this.masterMixBus);
    if (this.echoSend) panner.connect(this.echoSend);
    this.scheduleDisconnect(panner, 1600);
  }

  /** 4 slow heavy footsteps walking in an adjacent hallway... that suddenly freeze in silence! */
  private playUnexplainedSteps(worldPos: THREE.Vector3): void {
    if (!this.ctx || !this.reverbNode || !this.masterMixBus || !this.whiteNoiseBuf || !this.enabled) return;
    const t = this.ctx.currentTime;
    const panner = this.createPanner(2.5, 38, 1.0);
    this.setPannerPos(panner, worldPos.x, 0.5, worldPos.z);

    const stepTimes = [0, 0.52, 1.06, 1.62];
    stepTimes.forEach((off, idx) => {
      const thud = this.ctx!.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(98 - idx * 4, t + off);
      thud.frequency.exponentialRampToValueAtTime(34, t + off + 0.11);
      const tg = this.ctx!.createGain();
      tg.gain.setValueAtTime(0.24 + idx * 0.04, t + off);
      tg.gain.exponentialRampToValueAtTime(0.001, t + off + 0.13);
      thud.connect(tg);
      tg.connect(panner);
      thud.start(t + off);
      thud.stop(t + off + 0.15);

      const grit = this.ctx!.createBufferSource();
      grit.buffer = this.whiteNoiseBuf;
      const lp = this.ctx!.createBiquadFilter();
      lp.type = 'bandpass';
      lp.frequency.value = 540;
      lp.Q.value = 1.6;
      const gg = this.ctx!.createGain();
      gg.gain.setValueAtTime(0.11, t + off);
      gg.gain.exponentialRampToValueAtTime(0.001, t + off + 0.07);
      grit.connect(lp);
      lp.connect(gg);
      gg.connect(panner);
      grit.start(t + off, Math.random() * 1.1, 0.08);
    });

    panner.connect(this.reverbNode);
    panner.connect(this.masterMixBus);
    this.scheduleDisconnect(panner, 2400);
  }

  /** Lonely cursed haunted piano / broken music-box notes bending slowly out of tune in the dark */
  private playCursedMusicNote(worldPos: THREE.Vector3): void {
    if (!this.ctx || !this.reverbNode || !this.masterMixBus || !this.enabled) return;
    const t = this.ctx.currentTime;
    const panner = this.createPanner(3, 44, 0.9);
    this.setPannerPos(panner, worldPos.x, worldPos.y + 1.0, worldPos.z);

    // Eerie descending tritone / minor-second motif (D5 -> C#5 -> G#4)
    const motif = [
      [587.33, 0.0],
      [554.37, 0.72],
      [415.3, 1.55],
    ];
    for (const [freq, off] of motif) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t + off);
      // Sickly tape-warble pitch sag as the note decays
      osc.frequency.exponentialRampToValueAtTime(freq * 0.945, t + off + 1.45);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0005, t + off);
      g.gain.linearRampToValueAtTime(0.085, t + off + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0004, t + off + 1.5);

      osc.connect(g);
      g.connect(panner);
      osc.start(t + off);
      osc.stop(t + off + 1.55);
    }

    panner.connect(this.reverbNode);
    if (this.echoSend) panner.connect(this.echoSend);
    this.scheduleDisconnect(panner, 3600);
  }

  /**
   * Spine-chilling eerie musical cue played when the Predator spawns far away or behind you:
   * Combines a sub-bass stomach drop, dissonant minor-second bowed cello cluster (D2 + Eb2 + G#2),
   * and a haunted waterphone screech spatialized from the entity's exact direction!
   */
  public playStalkerCue(worldPos: THREE.Vector3, behindPlayer: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const panner = this.createPanner(4, 52, 0.85);
    this.setPannerPos(panner, worldPos.x, worldPos.y + 1.4, worldPos.z);

    // 1. Sub-bass horror stomach drop (deep visceral dread)
    const drop = this.ctx.createOscillator();
    drop.type = 'sine';
    drop.frequency.setValueAtTime(behindPlayer ? 78 : 66, t);
    drop.frequency.exponentialRampToValueAtTime(27, t + 2.4);
    const dg = this.ctx.createGain();
    dg.gain.setValueAtTime(0.001, t);
    dg.gain.linearRampToValueAtTime(behindPlayer ? 0.34 : 0.22, t + 0.14);
    dg.gain.exponentialRampToValueAtTime(0.0005, t + 2.6);
    drop.connect(dg);
    dg.connect(this.masterMixBus);
    drop.start(t);
    drop.stop(t + 2.7);

    // 2. Dissonant horror string cluster (minor-second + tritone slowly sliding apart)
    const freqs = behindPlayer ? [73.42, 77.78, 103.83, 233.08] : [82.41, 87.31, 116.54];
    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i];
      const osc = this.ctx.createOscillator();
      osc.type = i < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.linearRampToValueAtTime(f * (i % 2 === 0 ? 0.96 : 1.03), t + 3.6);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(220, t);
      lp.frequency.linearRampToValueAtTime(behindPlayer ? 760 : 520, t + 1.4);
      lp.frequency.exponentialRampToValueAtTime(160, t + 3.8);

      const g = this.ctx.createGain();
      const peak = (behindPlayer ? 0.15 : 0.1) / (1 + i * 0.25);
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(peak, t + 1.1);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 3.9);

      osc.connect(lp);
      lp.connect(g);
      g.connect(panner);
      osc.start(t);
      osc.stop(t + 4.0);
    }

    panner.connect(this.predatorBus ?? this.masterMixBus);
    panner.connect(this.reverbNode);
    this.scheduleDisconnect(panner, 4300);

    // 3. Layer eerie metallic waterphone bow when standing right behind the player!
    if (behindPlayer) {
      this.playWaterphoneScreech(worldPos, 1.15);
    }
  }

  /** Chilling reverse-suction air drop + sub thump when the distant Predator vanishes */
  public playStalkerVanish(worldPos: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.breathNoiseBuf || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const panner = this.createPanner(3, 45, 0.9);
    this.setPannerPos(panner, worldPos.x, worldPos.y + 1.4, worldPos.z);

    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(88, t);
    sub.frequency.exponentialRampToValueAtTime(29, t + 0.65);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.24, t);
    sg.gain.exponentialRampToValueAtTime(0.0008, t + 0.7);
    sub.connect(sg);
    sg.connect(panner);
    sub.start(t);
    sub.stop(t + 0.72);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.breathNoiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, t);
    bp.frequency.exponentialRampToValueAtTime(320, t + 0.55);
    bp.Q.value = 1.8;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, t);
    ng.gain.linearRampToValueAtTime(0.18, t + 0.08);
    ng.gain.exponentialRampToValueAtTime(0.0008, t + 0.6);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(panner);
    noise.start(t, 0, 0.62);

    panner.connect(this.masterMixBus);
    panner.connect(this.reverbNode);
    this.scheduleDisconnect(panner, 1100);
  }

  private playHeartbeat(amp: number): void {
    if (!this.ctx || !this.masterMixBus || !this.enabled) return;
    const t = this.ctx.currentTime;
    for (const [offset, freq, gainMul] of [[0, 58, 1.0], [0.16, 48, 0.72]] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + offset);
      osc.frequency.exponentialRampToValueAtTime(26, t + offset + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + offset);
      g.gain.linearRampToValueAtTime(amp * gainMul, t + offset + 0.018);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.16);
      osc.connect(g);
      g.connect(this.playerBus ?? this.masterMixBus);
      osc.start(t + offset);
      osc.stop(t + offset + 0.18);
    }
  }

  private playWaterDrip(worldPos: THREE.Vector3): void {
    if (!this.ctx || !this.reverbNode || !this.masterMixBus || !this.enabled) return;
    const t = this.ctx.currentTime;
    const panner = this.createPanner(2, 32, 1.1);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = 920 + Math.random() * 520;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.48, t + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.075, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(g);
    g.connect(panner);
    panner.connect(this.reverbNode);
    panner.connect(this.masterMixBus);
    osc.start(t);
    osc.stop(t + 0.08);
    this.scheduleDisconnect(panner, 300);
  }

  /** Surface-accurate PSX-era footsteps with material timbre, stealth posture & water override. */
  public playFootstep(
    biome: BiomeType,
    sprinting: boolean,
    crouching = false,
    inWater = false,
    surfaceOverride?: AcousticSurface,
  ): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbSend || !this.whiteNoiseBuf || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const minInterval = sprinting ? 0.27 : crouching ? 0.56 : 0.41;
    if (now - this.lastStepTime < minInterval) return;
    this.lastStepTime = now;

    // The engine resolves the biome's surface once and passes it through the same acoustic
    // profile used by stealth telemetry and Predator perception. Never infer water from a biome
    // name: cavern stone and water-treatment metal are not automatically underwater.
    const surface: AcousticSurface = inWater
      ? 'water'
      : surfaceOverride ?? BIOME_FOOTSTEP_SURFACE[biome];
    const timbre = FOOTSTEP_SURFACE_TIMBRE[surface];
    const duration = timbre.duration;

    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = surface === 'carpet' || surface === 'concrete' ? 'lowpass' : 'bandpass';
    filter.frequency.setValueAtTime(
      Math.max(80, timbre.frequency + (Math.random() - 0.5) * timbre.spread),
      now,
    );
    filter.Q.setValueAtTime(timbre.q, now);

    const gain = this.ctx.createGain();
    const crouchMul = crouching ? 0.42 : 1.0;
    const sprintMul = sprinting ? 1.32 : 1.0;
    gain.gain.setValueAtTime(timbre.peak * sprintMul * crouchMul, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.playerBus ?? this.masterMixBus);
    if (timbre.reverb && !crouching) gain.connect(this.reverbSend);
    src.start(now, Math.random() * 1.4, duration + 0.02);

    // Exposed metal has a short resonant ring that carpet/tile/concrete do not.
    if (surface === 'metal') {
      const ring = this.ctx.createOscillator();
      ring.type = 'triangle';
      ring.frequency.setValueAtTime(710 + Math.random() * 190, now);
      const ringGain = this.ctx.createGain();
      ringGain.gain.setValueAtTime(0.026 * sprintMul * crouchMul, now);
      ringGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.105);
      ring.connect(ringGain);
      ringGain.connect(this.playerBus ?? this.masterMixBus);
      ring.start(now);
      ring.stop(now + 0.11);
      this.scheduleDisconnect(ring, 150);
      this.scheduleDisconnect(ringGain, 150);
    }
  }

  /** Heavy 3D running footsteps from the Predator fleeing or stalking */
  public playPursuerStep(worldPos: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (now - this.lastPursuerStepTime < 0.24) return;
    this.lastPursuerStepTime = now;

    const panner = this.createPanner(2.5, 36, 1.1);
    this.setPannerPos(panner, worldPos.x, 0.8, worldPos.z);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.14);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.46, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(g);
    g.connect(panner);
    panner.connect(this.predatorBus ?? this.masterMixBus);
    panner.connect(this.reverbNode);
    osc.start(now);
    osc.stop(now + 0.18);
    this.scheduleDisconnect(panner, 400);
  }

  /** Deep tectonic concrete grinding groan when rooms shift or fold */
  public playLayoutShiftGroan(worldPos: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const panner = this.createPanner(4, 42, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(52, t);
    osc1.frequency.exponentialRampToValueAtTime(26, t + 2.4);

    const osc2 = this.ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(74, t);
    osc2.frequency.exponentialRampToValueAtTime(38, t + 2.4);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(185, t);
    filter.frequency.exponentialRampToValueAtTime(52, t + 2.5);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.36, t + 0.3);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 2.65);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterMixBus);
    panner.connect(this.reverbNode);
    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + 2.7);
    osc2.stop(t + 2.7);
    this.scheduleDisconnect(panner, 3100);
  }

  public playSpatialStinger(
    worldPos: THREE.Vector3,
    kind: 'flicker' | 'silhouette' | 'creak' | 'bang' | 'tape' | 'portal',
  ): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.whiteNoiseBuf || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const panner = this.createPanner(3, 45, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);

    if (kind === 'tape' || kind === 'portal') {
      const dur = kind === 'portal' ? 0.65 : 0.4;
      const src = this.ctx.createBufferSource();
      src.buffer = this.breathNoiseBuf ?? this.whiteNoiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(kind === 'portal' ? 520 : 1800, t);
      bp.frequency.exponentialRampToValueAtTime(kind === 'portal' ? 160 : 620, t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(kind === 'portal' ? 0.28 : 0.16, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterMixBus);
      if (kind === 'portal') g.connect(this.reverbNode);
      src.start(t, 0, dur + 0.02);
      this.scheduleDisconnect(panner, 200);
      return;
    }

    if (kind === 'bang') {
      this.playDistantKnocks(worldPos);
      this.scheduleDisconnect(panner, 200);
      return;
    }

    if (kind === 'creak') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(290, t);
      osc.frequency.exponentialRampToValueAtTime(125, t + 0.34);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 620;
      bp.Q.value = 5.5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(bp);
      bp.connect(g);
      g.connect(panner);
      panner.connect(this.masterMixBus);
      panner.connect(this.reverbNode);
      osc.start(t);
      osc.stop(t + 0.38);
      this.scheduleDisconnect(panner, 600);
      return;
    }

    if (kind === 'silhouette') {
      this.playWaterphoneScreech(worldPos, 1.0);
      this.scheduleDisconnect(panner, 200);
      return;
    }

    // Electrical bulb pop/flicker
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g);
    g.connect(panner);
    panner.connect(this.masterMixBus);
    osc.start(t);
    osc.stop(t + 0.2);
    this.scheduleDisconnect(panner, 350);
  }

  /**
   * Distinct procedural foley for the six campaign objective mechanisms.
   * These are small tactile cues, not loud UI bleeps: each operation has its
   * own attack, spectral character and completion cadence.
   */
  public playObjectiveMechanic(
    worldPos: THREE.Vector3,
    mechanic: ChapterObjectiveMechanic,
    step: number,
    totalSteps: number,
    complete = false,
  ): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.masterMixBus ||
      !this.reverbNode ||
      !this.enabled ||
      this.ctx.state !== 'running'
    ) return;

    const t = this.ctx.currentTime;
    const panner = this.createPanner(2.2, 32, 1.05);
    this.setPannerPos(panner, worldPos.x, worldPos.y + 0.8, worldPos.z);

    const progress = THREE.MathUtils.clamp(step / Math.max(1, totalSteps), 0, 1);
    const intensity = complete ? 1 : 0.62 + progress * 0.16;
    const output = this.ctx.createGain();
    output.gain.setValueAtTime(0.0001, t);
    output.gain.linearRampToValueAtTime(0.13 * intensity, t + 0.018);
    output.gain.exponentialRampToValueAtTime(0.0001, t + (complete ? 0.62 : 0.34));
    output.connect(panner);
    panner.connect(this.masterMixBus);
    panner.connect(this.reverbNode);

    const osc = this.ctx.createOscillator();
    const tone = this.ctx.createBiquadFilter();
    const noise = this.ctx.createBufferSource();
    const noiseFilter = this.ctx.createBiquadFilter();
    const noiseGain = this.ctx.createGain();
    noise.buffer = mechanic === 'memory_tape' ? this.brownNoiseBuf : this.whiteNoiseBuf;
    noise.loop = false;
    noiseFilter.type = 'bandpass';
    noiseGain.gain.value = 0;

    switch (mechanic) {
      case 'circuit_breaker':
        osc.type = 'square';
        osc.frequency.setValueAtTime(complete ? 220 : 360, t);
        osc.frequency.exponentialRampToValueAtTime(complete ? 68 : 105, t + 0.16);
        tone.type = 'lowpass';
        tone.frequency.value = 1450;
        noiseFilter.frequency.value = 1800;
        noiseGain.gain.setValueAtTime(0.045 * intensity, t);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
        break;
      case 'pressure_valve':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(complete ? 92 : 128, t);
        osc.frequency.exponentialRampToValueAtTime(complete ? 54 : 72, t + 0.42);
        tone.type = 'bandpass';
        tone.frequency.value = 260;
        tone.Q.value = 2.8;
        noiseFilter.frequency.value = 780;
        noiseGain.gain.setValueAtTime(0.085 * intensity, t);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
        break;
      case 'pa_override':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(complete ? 620 : 420 + step * 86, t);
        osc.frequency.exponentialRampToValueAtTime(complete ? 310 : 560 + step * 48, t + 0.24);
        tone.type = 'bandpass';
        tone.frequency.value = 1100;
        tone.Q.value = 1.7;
        noiseFilter.frequency.value = 2600;
        noiseGain.gain.setValueAtTime(0.04 * intensity, t);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.19);
        break;
      case 'memory_tape':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(complete ? 520 : 280, t);
        osc.frequency.exponentialRampToValueAtTime(complete ? 180 : 115, t + 0.33);
        tone.type = 'lowpass';
        tone.frequency.value = 1900;
        noiseFilter.frequency.value = 1350;
        noiseGain.gain.setValueAtTime(0.075 * intensity, t);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.29);
        break;
      case 'shutter_panel':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(complete ? 180 : 260, t);
        osc.frequency.exponentialRampToValueAtTime(complete ? 48 : 72, t + 0.38);
        tone.type = 'lowpass';
        tone.frequency.value = 920;
        noiseFilter.frequency.value = 640;
        noiseGain.gain.setValueAtTime(0.07 * intensity, t);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
        break;
      case 'neural_anchor':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(complete ? 42 : 74, t);
        osc.frequency.exponentialRampToValueAtTime(complete ? 24 : 38, t + 0.52);
        tone.type = 'lowpass';
        tone.frequency.value = 520;
        noiseFilter.frequency.value = 3600;
        noiseGain.gain.setValueAtTime(0.028 * intensity, t);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
        break;
      case 'water_purification':
        // Pump priming: low motor thrum with a pressurized water hiss.
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(complete ? 150 : 96, t);
        osc.frequency.exponentialRampToValueAtTime(complete ? 72 : 58, t + 0.48);
        tone.type = 'lowpass';
        tone.frequency.value = 720;
        noiseFilter.frequency.value = 1800;
        noiseGain.gain.setValueAtTime(0.095 * intensity, t);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.39);
        break;
      case 'mirror_alignment':
        // Mirror tuning: narrow high-pitched calibration sweep with a crystalline lock tone.
        osc.type = 'sine';
        osc.frequency.setValueAtTime(complete ? 1240 : 760 + step * 110, t);
        osc.frequency.exponentialRampToValueAtTime(complete ? 1860 : 520 + step * 60, t + 0.31);
        tone.type = 'bandpass';
        tone.frequency.value = 1480;
        tone.Q.value = 3.4;
        noiseFilter.frequency.value = 3100;
        noiseGain.gain.setValueAtTime(0.018 * intensity, t);
        noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.20);
        break;
    }

    osc.connect(tone);
    tone.connect(output);
    noise.connect(noiseFilter);
    noiseFilter.connect(noiseGain);
    noiseGain.connect(output);
    noise.start(t, 0, complete ? 0.55 : 0.32);
    osc.start(t);
    osc.stop(t + (complete ? 0.58 : 0.36));
    this.scheduleDisconnect(panner, complete ? 850 : 600);
  }

  /** Realistic brass latch click + slow wooden hinge creak */
  public playDoorOpen(worldPos: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const panner = this.createPanner(2.5, 28, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);

    const clickOsc = this.ctx.createOscillator();
    clickOsc.type = 'square';
    clickOsc.frequency.setValueAtTime(1450, t);
    clickOsc.frequency.exponentialRampToValueAtTime(320, t + 0.045);
    const clickG = this.ctx.createGain();
    clickG.gain.setValueAtTime(0.2, t);
    clickG.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    clickOsc.connect(clickG);
    clickG.connect(panner);
    clickOsc.start(t);
    clickOsc.stop(t + 0.06);

    const creakOsc = this.ctx.createOscillator();
    creakOsc.type = 'sawtooth';
    creakOsc.frequency.setValueAtTime(210, t + 0.08);
    creakOsc.frequency.linearRampToValueAtTime(340, t + 0.34);
    creakOsc.frequency.exponentialRampToValueAtTime(135, t + 0.72);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 540;
    bp.Q.value = 6.0;
    const creakG = this.ctx.createGain();
    creakG.gain.setValueAtTime(0.001, t + 0.08);
    creakG.gain.linearRampToValueAtTime(0.16, t + 0.22);
    creakG.gain.exponentialRampToValueAtTime(0.001, t + 0.74);
    creakOsc.connect(bp);
    bp.connect(creakG);
    creakG.connect(panner);
    creakOsc.start(t + 0.08);
    creakOsc.stop(t + 0.76);

    panner.connect(this.masterMixBus);
    panner.connect(this.reverbNode);
    this.scheduleDisconnect(panner, 1100);
  }

  /** Comfort Zone Prop audio (4/5 sweet toy music box, 1/5 jarring tape-drop trauma slam + screech!) */
  public playComfortPropAudio(worldPos: THREE.Vector3, isTraumaSlip: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const panner = this.createPanner(2, 26, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);

    if (!isTraumaSlip) {
      const notes = [1046.5, 1318.5, 1568.0];
      notes.forEach((freq, i) => {
        const osc = this.ctx!.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t + i * 0.13);
        const g = this.ctx!.createGain();
        g.gain.setValueAtTime(0.001, t + i * 0.13);
        g.gain.linearRampToValueAtTime(0.1, t + i * 0.13 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0008, t + i * 0.13 + 0.42);
        osc.connect(g);
        g.connect(panner);
        osc.start(t + i * 0.13);
        osc.stop(t + i * 0.13 + 0.45);
      });
    } else {
      // Violent sub-slam + sickly pitch-collapsing toy note
      const slam = this.ctx.createOscillator();
      slam.type = 'sine';
      slam.frequency.setValueAtTime(118, t);
      slam.frequency.exponentialRampToValueAtTime(25, t + 0.32);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.48, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      slam.connect(sg);
      sg.connect(panner);
      slam.start(t);
      slam.stop(t + 0.38);

      this.playWaterphoneScreech(worldPos, 1.1);
    }

    panner.connect(this.masterMixBus);
    panner.connect(this.reverbNode);
    this.scheduleDisconnect(panner, 1200);
  }

  /**
   * Terrifying Phantom Attack Feint:
   * 4 frantic heavy footsteps sprinting straight up behind your back (6.2m -> 0.9m),
   * followed by a sudden cold close-ear wet inhale + sharp metallic horror sting — then dead silence!
   */
  public playPhantomAttackFeint(playerPos: THREE.Vector3, cameraForward: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.breathNoiseBuf || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const bx = -cameraForward.x;
    const bz = -cameraForward.z;
    const bLen = Math.hypot(bx, bz) || 1;
    const nx = bx / bLen;
    const nz = bz / bLen;

    const steps: Array<[number, number, number]> = [
      [0.0, 6.0, 0.32],
      [0.21, 4.0, 0.42],
      [0.4, 2.2, 0.52],
      [0.57, 0.95, 0.64],
    ];

    for (const [offset, dist, gainAmt] of steps) {
      const panner = this.createPanner(1.5, 28, 1.1);
      this.setPannerPos(
        panner,
        playerPos.x + nx * dist,
        playerPos.y - 0.9,
        playerPos.z + nz * dist,
      );

      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(125, t + offset);
      osc.frequency.exponentialRampToValueAtTime(30, t + offset + 0.13);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(gainAmt, t + offset);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.15);
      osc.connect(g);
      g.connect(panner);
      panner.connect(this.masterMixBus);
      panner.connect(this.reverbNode);
      osc.start(t + offset);
      osc.stop(t + offset + 0.17);
      this.scheduleDisconnect(panner, (offset + 0.4) * 1000);
    }

    // Sudden close-collar rasping cold exhale + sub-thump right at the neck!
    const breath = this.ctx.createBufferSource();
    breath.buffer = this.breathNoiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1250, t + 0.68);
    bp.frequency.exponentialRampToValueAtTime(640, t + 1.25);
    bp.Q.value = 2.8;
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.001, t + 0.68);
    bg.gain.linearRampToValueAtTime(0.32, t + 0.78);
    bg.gain.exponentialRampToValueAtTime(0.0008, t + 1.32);

    const stereo = this.ctx.createStereoPanner();
    stereo.pan.value = Math.random() < 0.5 ? -0.78 : 0.78;

    breath.connect(bp);
    bp.connect(bg);
    bg.connect(stereo);
    stereo.connect(this.masterMixBus);
    stereo.connect(this.reverbNode);
    breath.start(t + 0.68, 0, 0.68);
    this.scheduleDisconnect(stereo, 1600);

    // Subtle sharp high horror sting right as the breath hits
    this.playWaterphoneScreech(
      new THREE.Vector3(playerPos.x + nx * 2.5, playerPos.y + 0.2, playerPos.z + nz * 2.5),
      0.85,
    );
  }

  /**
   * ZERO-LAG DISTORTED HORROR TRANSMISSION & RING-MODULATED WHISPER BED:
   * Wraps spoken voice shards in an unsettling dead-radio / demonic ring-modulated formant carrier,
   * close-ear cold breath, and brief analog tape-head static sputters — routed through the ONE shared
   * `gritSend` overdrive bus & `echoSend`/`reverbNode` (ZERO per-call WaveShaper allocations, 0 lag!).
   */
  public playBinauralWhisperBed(
    _playerPos: THREE.Vector3,
    _cameraForward: THREE.Vector3,
    earSide: number,
    durationSec: number,
    harsh: boolean,
    gainScale = 1.0,
  ): void {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.masterMixBus ||
      !this.reverbNode ||
      !this.breathNoiseBuf ||
      !this.whiteNoiseBuf ||
      !this.enabled
    ) {
      return;
    }
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const dur = Math.min(3.4, Math.max(1.1, durationSec));

    const stereo = this.ctx.createStereoPanner();
    stereo.pan.value = Math.max(-0.92, Math.min(0.92, earSide * 0.88));

    // 1. Corrupted dead-radio static burst at onset + tail (eerie broken intercom squelch)
    for (const [offset, burstDur, amp] of [
      [0.0, 0.085, harsh ? 0.16 : 0.1],
      [Math.max(0.2, dur - 0.14), 0.11, harsh ? 0.13 : 0.08],
    ] as const) {
      const clickSrc = this.ctx.createBufferSource();
      clickSrc.buffer = this.whiteNoiseBuf;
      const radioBp = this.ctx.createBiquadFilter();
      radioBp.type = 'bandpass';
      radioBp.frequency.value = 1850 + Math.random() * 650;
      radioBp.Q.value = 4.2;
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.0005, t + offset);
      cg.gain.linearRampToValueAtTime(amp * gainScale, t + offset + 0.012);
      cg.gain.exponentialRampToValueAtTime(0.0005, t + offset + burstDur);
      clickSrc.connect(radioBp);
      radioBp.connect(cg);
      cg.connect(stereo);
      clickSrc.start(t + offset, Math.random() * 0.9, burstDur + 0.02);
    }

    // 2. Ring-modulated dark vocal formant carrier (creepy distorted inhuman throat resonance!)
    const carrier = this.ctx.createOscillator();
    carrier.type = 'sawtooth';
    const baseFreq = harsh ? 64 + Math.random() * 14 : 82 + Math.random() * 14;
    carrier.frequency.setValueAtTime(baseFreq, t);
    carrier.frequency.exponentialRampToValueAtTime(baseFreq * 0.68, t + dur);

    const ringMod = this.ctx.createOscillator();
    ringMod.type = 'sine';
    ringMod.frequency.setValueAtTime(harsh ? 38 + Math.random() * 12 : 27 + Math.random() * 8, t);

    const ringGain = this.ctx.createGain();
    ringGain.gain.value = 0.5;
    const modDepth = this.ctx.createGain();
    modDepth.gain.value = 0.5;
    ringMod.connect(modDepth);
    modDepth.connect(ringGain.gain);

    const vocalBp = this.ctx.createBiquadFilter();
    vocalBp.type = 'bandpass';
    vocalBp.frequency.setValueAtTime(harsh ? 780 : 620, t);
    vocalBp.frequency.exponentialRampToValueAtTime(harsh ? 290 : 340, t + dur);
    vocalBp.Q.value = 3.2;

    const voiceEnv = this.ctx.createGain();
    voiceEnv.gain.setValueAtTime(0.0005, t);
    voiceEnv.gain.linearRampToValueAtTime((harsh ? 0.145 : 0.095) * gainScale, t + 0.16);
    voiceEnv.gain.exponentialRampToValueAtTime(0.0005, t + dur);

    carrier.connect(ringGain);
    ringGain.connect(vocalBp);
    vocalBp.connect(voiceEnv);
    voiceEnv.connect(stereo);
    carrier.start(t);
    ringMod.start(t);
    carrier.stop(t + dur + 0.05);
    ringMod.stop(t + dur + 0.05);

    // 3. Intimate close-ear cold rasping whisper breath sweeping through vocal formant
    const breathSrc = this.ctx.createBufferSource();
    breathSrc.buffer = this.breathNoiseBuf;
    breathSrc.loop = true;

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(harsh ? 1050 : 1380, t);
    formant.frequency.exponentialRampToValueAtTime(harsh ? 460 : 680, t + dur);
    formant.Q.value = 4.2;

    const breathGain = this.ctx.createGain();
    breathGain.gain.setValueAtTime(0.0005, t);
    breathGain.gain.linearRampToValueAtTime((harsh ? 0.16 : 0.11) * gainScale, t + 0.2);
    breathGain.gain.exponentialRampToValueAtTime(0.0005, t + dur);

    breathSrc.connect(formant);
    formant.connect(breathGain);
    breathGain.connect(stereo);
    breathSrc.start(t, Math.random() * 0.5, dur + 0.05);

    // Route through shared analog overdrive (`gritSend`) + dark concrete reverb + haunted slapback echo!
    stereo.connect(this.gritSend ?? this.masterMixBus);
    stereo.connect(this.reverbNode);
    if (this.echoSend) stereo.connect(this.echoSend);
    this.scheduleDisconnect(stereo, (dur + 0.3) * 1000);
  }

  /**
   * Sinister horror rejection sting when the AI resists a user override:
   * Deep visceral sub-bass slam + metallic bowed-steel horror shriek + dark tape-stop drop!
   * Routed through the single shared `gritSend` bus (ZERO lag, ZERO per-call WaveShaper allocation!).
   */
  public playAiResistanceGlitch(resisted: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;

    if (!resisted) {
      // Cold low-pitched terminal lock chime when override manages to pass
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, t);
      osc.frequency.exponentialRampToValueAtTime(293.66, t + 0.22);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(g);
      g.connect(this.masterMixBus);
      g.connect(this.reverbNode);
      osc.start(t);
      osc.stop(t + 0.28);
      return;
    }

    // 1. Chest-rattling sub-bass rejection slam
    const slam = this.ctx.createOscillator();
    slam.type = 'sine';
    slam.frequency.setValueAtTime(110, t);
    slam.frequency.exponentialRampToValueAtTime(24, t + 0.55);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.45, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
    slam.connect(sg);
    sg.connect(this.gritSend ?? this.masterMixBus);
    sg.connect(this.reverbNode);
    slam.start(t);
    slam.stop(t + 0.65);

    // 2. Sinister descending tape-stop / bowed-iron shriek
    const shriek = this.ctx.createOscillator();
    shriek.type = 'sawtooth';
    shriek.frequency.setValueAtTime(860, t);
    shriek.frequency.exponentialRampToValueAtTime(140, t + 0.58);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, t);
    bp.frequency.exponentialRampToValueAtTime(340, t + 0.58);
    bp.Q.value = 3.2;
    const kg = this.ctx.createGain();
    kg.gain.setValueAtTime(0.16, t);
    kg.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
    shriek.connect(bp);
    bp.connect(kg);
    kg.connect(this.gritSend ?? this.masterMixBus);
    kg.connect(this.reverbNode);
    if (this.echoSend) kg.connect(this.echoSend);
    shriek.start(t);
    shriek.stop(t + 0.65);
  }

  /**
   * Plays a short, pitch-dropped, distorted 3D echo of an unearthed local user audio file
   * down the corridor (processed 100% locally in Web Audio, zero external uploads).
   */
  public playDistortedUserAudio(audioUrl: string, worldPos: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.enabled) {
      return;
    }
    if (this.ctx.state !== 'running') return;

    const ctx = this.ctx;
    void fetch(audioUrl)
      .then((r) => r.arrayBuffer())
      .then((buf) => ctx.decodeAudioData(buf))
      .then((decoded) => {
        if (!this.ctx || this.ctx.state !== 'running' || !this.masterMixBus || !this.reverbNode) {
          return;
        }
        const t = this.ctx.currentTime;
        const maxOffset = Math.max(0, decoded.duration - 4.2);
        const offset = maxOffset > 0.5 ? Math.random() * maxOffset : 0;
        const playDur = Math.min(4.2, Math.max(1.2, decoded.duration - offset));

        const src = this.ctx.createBufferSource();
        src.buffer = decoded;
        src.playbackRate.setValueAtTime(0.72 + Math.random() * 0.08, t);

        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(920, t);
        bp.frequency.exponentialRampToValueAtTime(420, t + playDur);
        bp.Q.value = 1.9;

        const env = this.ctx.createGain();
        env.gain.setValueAtTime(0.001, t);
        env.gain.linearRampToValueAtTime(0.28, t + 0.35);
        env.gain.setValueAtTime(0.26, t + Math.max(0.4, playDur - 0.65));
        env.gain.exponentialRampToValueAtTime(0.0008, t + playDur);

        const panner = this.createPanner(3.0, 44.0, 0.95);
        this.setPannerPos(panner, worldPos.x, worldPos.y + 1.4, worldPos.z);

        src.connect(bp);
        bp.connect(env);
        env.connect(panner);
        panner.connect(this.gritSend ?? this.masterMixBus);
        panner.connect(this.reverbNode);
        if (this.echoSend) panner.connect(this.echoSend);

        src.start(t, offset, playDur + 0.05);
        this.scheduleDisconnect(panner, (playDur + 0.6) * 1000);
      })
      .catch(() => {
        // Ignore undecodable formats cleanly
      });
  }

  /** Crisp high-frequency glass shatter when breaking a fluorescent light fixture */
  public playGlassShatter(worldPos: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.whiteNoiseBuf || !this.enabled) return;
    if (this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const panner = this.createPanner(2.5, 42, 0.9);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);

    // Burst of high-pass shattered glass noise + 5 sparkling shard pings
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuf;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2600;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.36, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    src.connect(hp);
    hp.connect(ng);
    ng.connect(panner);
    src.start(t, Math.random() * 0.6, 0.36);

    for (let i = 0; i < 5; i++) {
      const off = i * 0.045 + Math.random() * 0.03;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2400 + Math.random() * 2800, t + off);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.11, t + off);
      og.gain.exponentialRampToValueAtTime(0.0008, t + off + 0.12);
      osc.connect(og);
      og.connect(panner);
      osc.start(t + off);
      osc.stop(t + off + 0.14);
    }

    panner.connect(this.masterMixBus);
    panner.connect(this.reverbNode);
    this.scheduleDisconnect(panner, 1100);
  }

  /** Heavy scraping floor resonance when shoving crates or wheeled carts */
  public playCrateScrape(worldPos: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.brownNoiseBuf || !this.enabled) return;
    if (this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const panner = this.createPanner(2.5, 36, 1.0);
    this.setPannerPos(panner, worldPos.x, 0.4, worldPos.z);

    const src = this.ctx.createBufferSource();
    src.buffer = this.brownNoiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(240, t);
    bp.frequency.linearRampToValueAtTime(420, t + 0.25);
    bp.frequency.linearRampToValueAtTime(170, t + 0.55);
    bp.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.32, t + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.58);

    src.connect(bp);
    bp.connect(g);
    g.connect(panner);
    panner.connect(this.masterMixBus);
    panner.connect(this.reverbNode);
    src.start(t, Math.random() * 0.7, 0.62);
    this.scheduleDisconnect(panner, 1000);
  }

  /** Electronic security keypad confirmation tones / mechanical damper switch */
  public playKeypadBeep(worldPos: THREE.Vector3, metallic = false): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const panner = this.createPanner(2.5, 32, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);

    const tones = metallic ? [190, 145] : [880, 1175, 1397];
    tones.forEach((f, i) => {
      const off = i * 0.095;
      const osc = this.ctx!.createOscillator();
      osc.type = metallic ? 'sawtooth' : 'sine';
      osc.frequency.setValueAtTime(f, t + off);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.16, t + off);
      g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.085);
      osc.connect(g);
      g.connect(panner);
      osc.start(t + off);
      osc.stop(t + off + 0.09);
    });

    panner.connect(this.masterMixBus);
    panner.connect(this.reverbNode);
    this.scheduleDisconnect(panner, 700);
  }

  /** Tense gasping breath when oxygen drops critically low in flooded Poolrooms/Cavern basins */
  public playOxygenGasp(): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.breathNoiseBuf || !this.enabled) return;
    if (this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.breathNoiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(620, t);
    bp.frequency.linearRampToValueAtTime(1150, t + 0.25);
    bp.Q.value = 2.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.24, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.masterMixBus);
    src.start(t, 0, 0.45);
  }

  /**
   * Wall-occluded 3D spatial cue for Predator manipulation & Autonomous World Director audio events.
   * Applies realistic low-pass muffling & gain attenuation proportional to the number of walls
   * separating the player from the sound source.
   */
  public playOccludedSpatialCue(
    worldPos: THREE.Vector3,
    kind: 'mimic_step' | 'knock' | 'pa_chime' | 'creak' | 'machinery' | 'locker' | 'heavy_door',
    occludingWalls = 0,
  ): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.whiteNoiseBuf || !this.enabled) {
      return;
    }
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const walls = Math.max(0, Math.min(6, Math.round(occludingWalls)));
    const occlusionMul = Math.pow(0.72, walls);
    const occlusionCutoff = Math.max(260, 4200 * Math.pow(0.54, walls));

    const occFilter = this.ctx.createBiquadFilter();
    occFilter.type = 'lowpass';
    occFilter.frequency.setValueAtTime(occlusionCutoff, t);

    const panner = this.createPanner(2.5, 42, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y + 0.9, worldPos.z);
    occFilter.connect(panner);
    panner.connect(this.masterMixBus);
    panner.connect(this.reverbNode);

    if (kind === 'mimic_step') {
      const times = [0, 0.44, 0.89];
      for (const off of times) {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(106, t + off);
        osc.frequency.exponentialRampToValueAtTime(34, t + off + 0.11);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.32 * occlusionMul, t + off);
        g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.13);
        osc.connect(g);
        g.connect(occFilter);
        osc.start(t + off);
        osc.stop(t + off + 0.14);
      }
      this.scheduleDisconnect(panner, 1400);
      return;
    }

    if (kind === 'pa_chime') {
      const notes = [523.25, 659.25, 466.16];
      notes.forEach((f, idx) => {
        const off = idx * 0.26;
        const osc = this.ctx!.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t + off);
        osc.frequency.exponentialRampToValueAtTime(f * 0.96, t + off + 0.42);
        const g = this.ctx!.createGain();
        g.gain.setValueAtTime(0.001, t + off);
        g.gain.linearRampToValueAtTime(0.11 * occlusionMul, t + off + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0008, t + off + 0.48);
        osc.connect(g);
        g.connect(occFilter);
        osc.start(t + off);
        osc.stop(t + off + 0.5);
      });
      this.scheduleDisconnect(panner, 1600);
      return;
    }

    if (kind === 'machinery') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.brownNoiseBuf ?? this.whiteNoiseBuf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(140, t);
      bp.frequency.linearRampToValueAtTime(290, t + 0.65);
      bp.frequency.linearRampToValueAtTime(110, t + 1.5);
      bp.Q.value = 2.4;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.32 * occlusionMul, t + 0.22);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.6);
      src.connect(bp);
      bp.connect(g);
      g.connect(occFilter);
      src.start(t, Math.random() * 0.8, 1.65);
      this.scheduleDisconnect(panner, 2100);
      return;
    }

    if (kind === 'heavy_door' || kind === 'locker') {
      const slam = this.ctx.createOscillator();
      slam.type = 'sawtooth';
      slam.frequency.setValueAtTime(kind === 'heavy_door' ? 145 : 320, t);
      slam.frequency.exponentialRampToValueAtTime(kind === 'heavy_door' ? 38 : 95, t + 0.22);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime((kind === 'heavy_door' ? 0.36 : 0.24) * occlusionMul, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      slam.connect(sg);
      sg.connect(occFilter);
      slam.start(t);
      slam.stop(t + 0.3);
      this.scheduleDisconnect(panner, 700);
      return;
    }

    if (kind === 'knock') {
      for (const off of [0, 0.3, 0.64]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(180, t + off);
        osc.frequency.exponentialRampToValueAtTime(72, t + off + 0.06);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.3 * occlusionMul, t + off);
        g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.08);
        osc.connect(g);
        g.connect(occFilter);
        osc.start(t + off);
        osc.stop(t + off + 0.09);
      }
      this.scheduleDisconnect(panner, 1200);
      return;
    }

    // creak
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(270, t);
    osc.frequency.exponentialRampToValueAtTime(118, t + 0.45);
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 540;
    bp.Q.value = 5.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18 * occlusionMul, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    osc.connect(bp);
    bp.connect(g);
    g.connect(occFilter);
    osc.start(t);
    osc.stop(t + 0.5);
    this.scheduleDisconnect(panner, 800);
  }

  /**
   * Modulates the zero-GC continuous shopping cart caster rolling rumble and rhythmic worn-wheel squeak.
   */
  public updateCartRollingAudio(
    active: boolean,
    volume01: number,
    pitch: number,
    wobble01: number,
    elapsed: number,
  ): void {
    if (!this.initialized || !this.ctx || !this.cartRollGain || !this.cartRollFilter || !this.cartSqueakOsc || !this.cartSqueakGain) {
      return;
    }
    const t = this.ctx.currentTime;
    if (!active || !this.enabled || volume01 < 0.02) {
      this.cartRollGain.gain.setTargetAtTime(0, t, 0.06);
      this.cartSqueakGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }
    const clampedVol = Math.min(1, Math.max(0, volume01));
    this.cartRollGain.gain.setTargetAtTime(clampedVol * 0.2, t, 0.05);
    this.cartRollFilter.frequency.setTargetAtTime(280 + pitch * 340 + Math.sin(elapsed * 24) * 45, t, 0.04);

    // Rhythmic worn front-right caster squeak proportional to wobble intensity
    const squeakPulse = wobble01 > 0.12 ? Math.max(0, Math.sin(elapsed * (9 + pitch * 5))) : 0;
    this.cartSqueakOsc.frequency.setTargetAtTime(1650 + pitch * 360 + wobble01 * 240, t, 0.04);
    this.cartSqueakGain.gain.setTargetAtTime(squeakPulse * wobble01 * 0.028 * clampedVol, t, 0.03);
  }

  /** Metallic wire-basket collision clang when a shopping cart strikes a wall or obstacle */
  public playCartImpact(worldPos: THREE.Vector3, intensity01: number): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.whiteNoiseBuf || !this.enabled) return;
    if (this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const amp = Math.min(1, Math.max(0.15, intensity01));
    const panner = this.createPanner(2.0, 32, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y + 0.6, worldPos.z);

    // Metallic wire harmonics (inharmonic tubular steel ring)
    for (const [freq, gainMul, dur] of [[390, 0.24, 0.28], [742, 0.16, 0.34], [1285, 0.1, 0.22]] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq * (0.96 + Math.random() * 0.08), t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.88, t + dur);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(amp * gainMul, t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      osc.connect(g);
      g.connect(panner);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    // Impact transient rattle
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 950;
    bp.Q.value = 1.8;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(amp * 0.22, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(panner);
    src.start(t, Math.random() * 0.8, 0.13);

    panner.connect(this.masterMixBus);
    panner.connect(this.reverbNode);
    this.scheduleDisconnect(panner, 550);
  }

  /** Dynamic prop pickup / drop / throw physical impact foley */
  public playPropFoley(worldPos: THREE.Vector3, kind: 'pickup' | 'drop' | 'throw' | 'load_cart', heavy = false): void {
    if (!this.initialized || !this.ctx || !this.masterMixBus || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const panner = this.createPanner(2.0, 26, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y + 0.6, worldPos.z);

    const osc = this.ctx.createOscillator();
    osc.type = kind === 'load_cart' ? 'triangle' : 'sine';
    const startF = kind === 'pickup' ? 320 : kind === 'throw' ? 420 : kind === 'load_cart' ? 540 : heavy ? 125 : 260;
    const endF = kind === 'pickup' ? 480 : kind === 'throw' ? 190 : kind === 'load_cart' ? 310 : heavy ? 46 : 98;
    const dur = kind === 'load_cart' ? 0.16 : 0.12;
    osc.frequency.setValueAtTime(startF, t);
    osc.frequency.exponentialRampToValueAtTime(endF, t + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(heavy ? 0.26 : 0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(panner);
    panner.connect(this.masterMixBus);
    panner.connect(this.reverbNode);
    osc.start(t);
    osc.stop(t + dur + 0.02);
    this.scheduleDisconnect(panner, 350);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
