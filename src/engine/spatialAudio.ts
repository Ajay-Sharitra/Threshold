import * as THREE from 'three';
import { BiomeType } from './types';

/**
 * 100% Procedural 3D HRTF Spatial Horror Audio Engine.
 * Features:
 * - Blaring echoing institutional Lockdown Klaxon Alarm
 * - Adaptive player heartbeat that races when being hunted
 * - 3D-panned Pursuer rapid chasing footsteps & rasping breath
 * - Biome-aware player footsteps (water splashes in Pools, wood creaks in House, concrete in Garage, etc.)
 * - Hollow mannequin joint creaks, door slams, wall banging, fluorescent ballast hum, and ghostly mall reverb.
 */
export class LiminalSpatialAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterMixBus: GainNode | null = null;
  private masterDrive: WaveShaperNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbSend: GainNode | null = null;
  private dreadDroneGain: GainNode | null = null;
  private dreadDroneOscA: OscillatorNode | null = null;
  private dreadDroneOscB: OscillatorNode | null = null;
  private staticBedGain: GainNode | null = null;

  private humPanner: PannerNode | null = null;
  private humGain: GainNode | null = null;
  private hvacGain: GainNode | null = null;
  private muzakPanner: PannerNode | null = null;
  private muzakGain: GainNode | null = null;
  private muzakOscs: OscillatorNode[] = [];

  // Continuous blaring klaxon alarm nodes (activated during Crimson Lockdown!)
  private klaxonOscA: OscillatorNode | null = null;
  private klaxonOscB: OscillatorNode | null = null;
  private klaxonGain: GainNode | null = null;
  private klaxonActive = false;

  private initialized = false;
  private enabled = true;
  private volume = 0.72;
  private lastStepTime = 0;
  private lastPursuerStepTime = 0;
  private heartbeatAccum = 0;
  private dripAccum = 0;
  private murmurAccum = 2.5;
  private chordTimer = 0;
  private chordIndex = 0;

  private readonly ghostChords = [
    [174.61, 220.0, 261.63, 329.63],
    [164.81, 196.0, 246.94, 293.66],
    [146.83, 174.61, 220.0, 261.63],
    [130.81, 164.81, 196.0, 246.94],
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
    this.applyMasterVolume();
  }

  public setKlaxonActive(active: boolean): void {
    this.klaxonActive = active;
    if (!this.ctx || !this.klaxonGain) return;
    if (!active) {
      this.klaxonGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.08);
    }
  }

  private applyMasterVolume(): void {
    if (!this.ctx || !this.masterGain) return;
    const target = this.enabled ? this.volume * 0.78 : 0;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  private makeDistortionCurve(amount: number, bitGrit = 0): Float32Array<ArrayBuffer> {
    const samples = 4096;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    const deg = Math.PI / 180;
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / samples - 1;
      // Asymmetric horror clipping + optional stepped bit-crush grit
      let y = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
      if (x < 0) y *= 0.86;
      if (bitGrit > 0) {
        const steps = Math.max(4, Math.round(28 - bitGrit * 20));
        y = Math.round(y * steps) / steps;
      }
      curve[i] = Math.max(-1, Math.min(1, y));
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

    // Master Horror Bus: Soft-saturating analog tape crunch + dynamic limiter + eerie dark warmth
    const masterIn = ctx.createGain();
    masterIn.gain.value = 1.25;

    const masterDrive = ctx.createWaveShaper();
    masterDrive.curve = this.makeDistortionCurve(24, 0.25);
    masterDrive.oversample = '2x';
    this.masterDrive = masterDrive;

    const masterFilter = ctx.createBiquadFilter();
    masterFilter.type = 'lowpass';
    masterFilter.frequency.value = 5400;
    masterFilter.Q.value = 0.85;
    this.masterFilter = masterFilter;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 8;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.16;

    const masterOut = ctx.createGain();
    masterOut.gain.value = this.enabled ? this.volume * 0.88 : 0;

    masterIn.connect(masterDrive);
    masterDrive.connect(masterFilter);
    masterFilter.connect(compressor);
    compressor.connect(masterOut);
    masterOut.connect(ctx.destination);

    // Expose masterMixBus as the distortion-processed mix bus while applyMasterVolume controls masterOut
    this.masterMixBus = masterIn;
    this.masterGain = masterOut;

    // 0. Oppressive Sub-Bass Horror Pressure Drone + Broken VHS Tape Hiss Bed (ALWAYS uneasy!)
    const sr = ctx.sampleRate;
    const droneA = ctx.createOscillator();
    droneA.type = 'sawtooth';
    droneA.frequency.value = 37.5;
    const droneB = ctx.createOscillator();
    droneB.type = 'sawtooth';
    droneB.frequency.value = 40.1; // Unnerving 2.6Hz slow infrasonic throb
    const droneDist = ctx.createWaveShaper();
    droneDist.curve = this.makeDistortionCurve(55, 0.35);
    const droneLp = ctx.createBiquadFilter();
    droneLp.type = 'lowpass';
    droneLp.frequency.value = 135;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.16;
    droneA.connect(droneDist);
    droneB.connect(droneDist);
    droneDist.connect(droneLp);
    droneLp.connect(droneGain);
    droneGain.connect(masterIn);
    droneA.start();
    droneB.start();
    this.dreadDroneOscA = droneA;
    this.dreadDroneOscB = droneB;
    this.dreadDroneGain = droneGain;

    // Corrupted VHS / Dead-Radio Crackle Bed
    const staticBuf = ctx.createBuffer(1, sr * 3, sr);
    const sd = staticBuf.getChannelData(0);
    for (let i = 0; i < sd.length; i++) {
      const spike = Math.random() < 0.004 ? (Math.random() * 2 - 1) * 2.4 : 0;
      sd[i] = (Math.random() * 2 - 1) * 0.18 + spike;
    }
    const staticSrc = ctx.createBufferSource();
    staticSrc.buffer = staticBuf;
    staticSrc.loop = true;
    const staticBp = ctx.createBiquadFilter();
    staticBp.type = 'bandpass';
    staticBp.frequency.value = 2600;
    staticBp.Q.value = 1.4;
    const staticGain = ctx.createGain();
    staticGain.gain.value = 0.055;
    staticSrc.connect(staticBp);
    staticBp.connect(staticGain);
    staticGain.connect(masterIn);
    staticSrc.start();
    this.staticBedGain = staticGain;

    // 1. Dark Metallic Cavernous Convolution Reverb (3.8s haunted tail)
    const len = Math.floor(sr * 3.8);
    const impulse = ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const decay = Math.pow(1 - i / len, 2.2);
        const metallic = Math.sin(i * (ch === 0 ? 0.037 : 0.041)) * 0.25 + 0.75;
        data[i] = (Math.random() * 2 - 1) * decay * metallic * 0.54;
      }
    }
    const reverb = ctx.createConvolver();
    reverb.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.56;
    reverb.connect(wet);
    wet.connect(masterIn);
    this.reverbNode = reverb;

    const send = ctx.createGain();
    send.gain.value = 0.72;
    send.connect(reverb);
    this.reverbSend = send;

    const master = masterIn;

    // 2. 3D HRTF Fluorescent Ballast Hum
    const humPanner = this.createPanner(2.5, 22, 1.4);
    const humGain = ctx.createGain();
    humGain.gain.value = 0.1;
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'bandpass';
    humFilter.frequency.value = 145;
    humFilter.Q.value = 1.6;

    for (const [freq, amp] of [[60, 0.44], [120, 0.38], [180, 0.14]] as const) {
      const osc = ctx.createOscillator();
      osc.type = freq === 120 ? 'sawtooth' : 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.value = amp;
      osc.connect(g);
      g.connect(humFilter);
      osc.start();
    }
    humFilter.connect(humGain);
    humGain.connect(humPanner);
    humPanner.connect(master);
    humPanner.connect(send);
    this.humPanner = humPanner;
    this.humGain = humGain;

    // 3. Ambient Room Tone / Ventilation Rumble
    const noiseBuf = ctx.createBuffer(1, sr * 4, sr);
    const nd = noiseBuf.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < nd.length; i++) {
      const white = Math.random() * 2 - 1;
      nd[i] = (lastOut + 0.03 * white) / 1.03;
      lastOut = nd[i];
      nd[i] *= 2.8;
    }
    const hvac = ctx.createBufferSource();
    hvac.buffer = noiseBuf;
    hvac.loop = true;
    const hvacFilter = ctx.createBiquadFilter();
    hvacFilter.type = 'lowpass';
    hvacFilter.frequency.value = 170;
    const hvacGain = ctx.createGain();
    hvacGain.gain.value = 0.2;
    hvac.connect(hvacFilter);
    hvacFilter.connect(hvacGain);
    hvacGain.connect(master);
    hvac.start();
    this.hvacGain = hvacGain;

    // 4. Distant Detuned Ghost Mall Muzak Pad
    const muzakPanner = this.createPanner(4, 38, 1.1);
    const muzakFilter = ctx.createBiquadFilter();
    muzakFilter.type = 'lowpass';
    muzakFilter.frequency.value = 420;
    const muzakGain = ctx.createGain();
    muzakGain.gain.value = 0;
    for (const freq of this.ghostChords[0]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = (Math.random() - 0.5) * 18;
      osc.connect(muzakFilter);
      osc.start();
      this.muzakOscs.push(osc);
    }
    muzakFilter.connect(muzakGain);
    muzakGain.connect(muzakPanner);
    muzakPanner.connect(reverb);
    muzakPanner.connect(master);
    this.muzakPanner = muzakPanner;
    this.muzakGain = muzakGain;

    // 5. Blaring Industrial Lockdown Klaxon Alarm (routed through hall reverb for terrifying echo!)
    const klaxonFilter = ctx.createBiquadFilter();
    klaxonFilter.type = 'bandpass';
    klaxonFilter.frequency.value = 740;
    klaxonFilter.Q.value = 2.2;

    const klaxonGain = ctx.createGain();
    klaxonGain.gain.value = 0;

    const kOscA = ctx.createOscillator();
    kOscA.type = 'sawtooth';
    kOscA.frequency.value = 540;
    const kOscB = ctx.createOscillator();
    kOscB.type = 'square';
    kOscB.frequency.value = 270;

    kOscA.connect(klaxonFilter);
    kOscB.connect(klaxonFilter);
    klaxonFilter.connect(klaxonGain);
    klaxonGain.connect(master);
    klaxonGain.connect(reverb);
    kOscA.start();
    kOscB.start();

    this.klaxonOscA = kOscA;
    this.klaxonOscB = kOscB;
    this.klaxonGain = klaxonGain;

    this.initialized = true;
  }

  private createPanner(refDist: number, maxDist: number, rolloff: number): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = refDist;
    p.maxDistance = maxDist;
    p.rolloffFactor = rolloff;
    return p;
  }

  private setPannerPos(p: PannerNode, x: number, y: number, z: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    if (p.positionX) {
      p.positionX.setTargetAtTime(x, t, 0.04);
      p.positionY.setTargetAtTime(y, t, 0.04);
      p.positionZ.setTargetAtTime(z, t, 0.04);
    } else {
      p.setPosition(x, y, z);
    }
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
  ): void {
    if (!this.initialized || !this.ctx || this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const listener = this.ctx.listener;

    if (listener.positionX) {
      listener.positionX.setTargetAtTime(camera.position.x, t, 0.02);
      listener.positionY.setTargetAtTime(camera.position.y, t, 0.02);
      listener.positionZ.setTargetAtTime(camera.position.z, t, 0.02);
      listener.forwardX.setTargetAtTime(cameraForward.x, t, 0.02);
      listener.forwardY.setTargetAtTime(cameraForward.y, t, 0.02);
      listener.forwardZ.setTargetAtTime(cameraForward.z, t, 0.02);
      listener.upX.setTargetAtTime(0, t, 0.02);
      listener.upY.setTargetAtTime(1, t, 0.02);
      listener.upZ.setTargetAtTime(0, t, 0.02);
    } else {
      listener.setPosition(camera.position.x, camera.position.y, camera.position.z);
      listener.setOrientation(cameraForward.x, cameraForward.y, cameraForward.z, 0, 1, 0);
    }

    const isMall = biome === 'mall' || biome === 'supermarket';
    const isPool = biome === 'poolrooms';
    const isNeural = biome === 'neural';
    const isEchoHall = biome === 'emerald' || biome === 'school' || biome === 'arcade' || isNeural;

    // 1. Fluorescent Hum
    if (this.humPanner && this.humGain) {
      if (nearestLightPos) this.setPannerPos(this.humPanner, nearestLightPos.x, nearestLightPos.y, nearestLightPos.z);
      const targetHum = this.klaxonActive
        ? 0.02
        : isPool || biome === 'house'
          ? 0.035
          : biome === 'supermarket' || biome === 'library' || isNeural
            ? 0.14
            : isFlickering
              ? 0.22
              : 0.1;
      this.humGain.gain.setTargetAtTime(targetHum, t, 0.08);
    }

    // 2. Reverb & Ghost Mall/Arcade Muzak
    if (this.reverbSend && this.hvacGain && this.muzakGain && this.muzakPanner) {
      const wetLevel = isPool ? 1.05 : isNeural ? 0.94 : isMall || isEchoHall ? 0.82 : biome === 'library' ? 0.55 : 0.34;
      this.reverbSend.gain.setTargetAtTime(wetLevel, t, 0.35);
      this.hvacGain.gain.setTargetAtTime(isMall || biome === 'library' || isNeural ? 0.25 : 0.15, t, 0.35);
      this.muzakGain.gain.setTargetAtTime(
        (biome === 'mall' || biome === 'arcade' || biome === 'playrooms') && !this.klaxonActive ? 0.032 : 0.002,
        t,
        0.8,
      );
      this.setPannerPos(this.muzakPanner, camera.position.x + 11, 6.5, camera.position.z - 9);
    }

    // 3. Blaring Klaxon Siren Sweep (pulsating urgent facility lockdown alarm!)
    if (this.klaxonActive && this.klaxonOscA && this.klaxonOscB && this.klaxonGain) {
      const cycle = elapsed % 1.15;
      const blast = cycle < 0.72;
      const sweep = blast ? 560 - (cycle / 0.72) * 190 : 350;
      this.klaxonOscA.frequency.setTargetAtTime(sweep, t, 0.02);
      this.klaxonOscB.frequency.setTargetAtTime(sweep * 0.503, t, 0.02);
      this.klaxonGain.gain.setTargetAtTime(blast ? 0.22 : 0.012, t, 0.025);
    }

    // 4. Adaptive Heartbeat when Dread is elevated or when watched closely
    if (beingChased || dread01 > 0.45) {
      const bpm = beingChased ? 104 : 62 + dread01 * 42;
      const interval = 60 / bpm;
      this.heartbeatAccum += dt;
      if (this.heartbeatAccum >= interval) {
        this.heartbeatAccum = 0;
        this.playHeartbeat(beingChased ? 0.28 : 0.09 + dread01 * 0.16);
      }
    }

    // 5. Poolrooms, Emerald & Neural echoing water drips
    if (isPool || biome === 'emerald' || isNeural) {
      this.dripAccum += dt;
      if (this.dripAccum > (isPool ? 2.4 : isNeural ? 3.8 : 4.8)) {
        this.dripAccum = 0;
        const dripPos = new THREE.Vector3(
          camera.position.x + (Math.random() - 0.5) * 16,
          2.2,
          camera.position.z + (Math.random() - 0.5) * 16,
        );
        this.playWaterDrip(dripPos);
      }
    }

    // 6. Continuous subtle distant ghostly distorted hallway murmurs so the environment NEVER feels normal
    this.murmurAccum -= dt;
    if (this.murmurAccum <= 0) {
      this.murmurAccum = 3.4 + Math.random() * 3.8;
      const side = Math.random() < 0.5 ? -1 : 1;
      this.playBinauralWhisperBed(camera.position, cameraForward, side, 2.1, dread01 > 0.55, 0.58);
    }

    // 7. Dynamically crank sub-bass horror drone, VHS tape crackle & dissonant detuning with dread!
    if (this.dreadDroneGain && this.dreadDroneOscA && this.dreadDroneOscB && this.staticBedGain) {
      const targetDrone = 0.13 + dread01 * 0.22 + (beingChased ? 0.14 : 0);
      this.dreadDroneGain.gain.setTargetAtTime(targetDrone, t, 0.25);
      const wobble = Math.sin(elapsed * 0.7) * 1.6 + Math.sin(elapsed * 2.9) * 0.7;
      this.dreadDroneOscA.frequency.setTargetAtTime(36.0 + wobble - dread01 * 5.0, t, 0.15);
      this.dreadDroneOscB.frequency.setTargetAtTime(39.2 - wobble * 0.8 + dread01 * 4.2, t, 0.15);
      this.staticBedGain.gain.setTargetAtTime(0.045 + dread01 * 0.11 + (beingChased ? 0.08 : 0), t, 0.18);
    }

    this.chordTimer += dt;
    if (this.chordTimer > 6.5) {
      this.chordTimer = 0;
      this.chordIndex = (this.chordIndex + 1) % this.ghostChords.length;
      const chord = this.ghostChords[this.chordIndex];
      this.muzakOscs.forEach((osc, idx) => {
        osc.frequency.setTargetAtTime(chord[idx] * (0.94 - dread01 * 0.08), t, 0.8);
      });
    }
  }

  /**
   * Subtle, spine-chilling eerie musical cue played when the Monster spawns far behind or in the distance!
   * Combines a haunting dissonant minor-second cello/choir swell with a glassy high harmonic chime
   * spatialized from the monster's distant direction so the player feels watched and turns around!
   */
  public playStalkerCue(worldPos: THREE.Vector3, behindPlayer: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const panner = this.createPanner(4, 52, 0.85);
    this.setPannerPos(panner, worldPos.x, worldPos.y + 1.4, worldPos.z);

    // 1. Eerie dissonant bowed string cluster (minor-second + tritone ghost choir swell)
    const freqs = behindPlayer ? [73.42, 77.78, 103.83, 220.0] : [82.41, 87.31, 116.54];
    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i];
      const osc = this.ctx.createOscillator();
      osc.type = i < 2 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.linearRampToValueAtTime(f * (i % 2 === 0 ? 0.982 : 1.015), t + 3.8);

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(240, t);
      lp.frequency.linearRampToValueAtTime(behindPlayer ? 620 : 440, t + 1.6);
      lp.frequency.exponentialRampToValueAtTime(180, t + 4.1);

      const g = this.ctx.createGain();
      const peak = (behindPlayer ? 0.14 : 0.095) / (1 + i * 0.25);
      g.gain.setValueAtTime(0.0005, t);
      g.gain.linearRampToValueAtTime(peak, t + 1.35);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 4.2);

      osc.connect(lp);
      lp.connect(g);
      g.connect(panner);
      osc.start(t);
      osc.stop(t + 4.3);
    }

    // 2. Haunting distant metallic glass-bow overtone when spawned behind the player
    if (behindPlayer) {
      const chime = this.ctx.createOscillator();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(587.33, t + 0.15); // D5
      chime.frequency.exponentialRampToValueAtTime(554.37, t + 3.4); // C#5 eerie bend
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.0004, t + 0.15);
      cg.gain.linearRampToValueAtTime(0.055, t + 0.9);
      cg.gain.exponentialRampToValueAtTime(0.0004, t + 3.6);
      chime.connect(cg);
      cg.connect(panner);
      chime.start(t + 0.15);
      chime.stop(t + 3.7);
    }

    panner.connect(this.masterMixBus ?? this.masterGain);
    panner.connect(this.reverbNode);
  }

  /** Soft eerie exhale / tape-dropout hiss when the distant Monster vanishes after 3 seconds of gaze. */
  public playStalkerVanish(worldPos: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const panner = this.createPanner(3, 45, 0.9);
    this.setPannerPos(panner, worldPos.x, worldPos.y + 1.4, worldPos.z);

    // Sub-bass drop + wispy air-vanish hiss
    const sub = this.ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(92, t);
    sub.frequency.exponentialRampToValueAtTime(34, t + 0.65);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.2, t);
    sg.gain.exponentialRampToValueAtTime(0.0008, t + 0.72);
    sub.connect(sg);
    sg.connect(panner);
    sub.start(t);
    sub.stop(t + 0.75);

    const len = Math.floor(this.ctx.sampleRate * 0.55);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.8);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1200, t);
    bp.frequency.exponentialRampToValueAtTime(380, t + 0.5);
    const ng = this.ctx.createGain();
    ng.gain.value = 0.12;
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(panner);
    noise.start(t);

    panner.connect(this.masterMixBus ?? this.masterGain);
    panner.connect(this.reverbNode);
  }

  private playHeartbeat(amp: number): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const t = this.ctx.currentTime;
    for (const [offset, freq, gainMul] of [[0, 62, 1.0], [0.17, 52, 0.68]] as const) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + offset);
      osc.frequency.exponentialRampToValueAtTime(28, t + offset + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + offset);
      g.gain.linearRampToValueAtTime(amp * gainMul, t + offset + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.16);
      osc.connect(g);
      g.connect(this.masterMixBus ?? this.masterGain);
      osc.start(t + offset);
      osc.stop(t + offset + 0.18);
    }
  }

  private playWaterDrip(worldPos: THREE.Vector3): void {
    if (!this.ctx || !this.reverbNode || !this.masterGain || !this.enabled) return;
    const t = this.ctx.currentTime;
    const panner = this.createPanner(2, 32, 1.1);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = 900 + Math.random() * 550;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, t + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.07);
    osc.connect(g);
    g.connect(panner);
    panner.connect(this.reverbNode);
    panner.connect(this.masterMixBus ?? this.masterGain);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  public playFootstep(biome: BiomeType, sprinting: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.reverbSend || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (now - this.lastStepTime < (sprinting ? 0.27 : 0.41)) return;
    this.lastStepTime = now;

    const isWater = biome === 'poolrooms';
    const isHard =
      biome === 'mall' ||
      biome === 'school' ||
      biome === 'supermarket' ||
      biome === 'emerald';
    const isWood = biome === 'house';

    const dur = isWater ? 0.18 : isWood ? 0.11 : 0.085;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, isWater ? 1.5 : isHard ? 3.2 : 2.0);
      data[i] = (Math.random() * 2 - 1) * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = isWater || isHard ? 'bandpass' : 'lowpass';
    filter.frequency.value = isWater
      ? 1450 + Math.random() * 450
      : isHard
        ? 940 + Math.random() * 260
        : isWood
          ? 340 + Math.random() * 110
          : 200 + Math.random() * 60;
    filter.Q.value = isWater ? 1.2 : isHard ? 1.9 : 1.0;

    const gain = this.ctx.createGain();
    gain.gain.value = (isWater ? 0.24 : 0.18) * (sprinting ? 1.28 : 1.0);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterMixBus ?? this.masterGain);
    if (isWater || isHard) gain.connect(this.reverbSend);
    src.start(now);
  }

  /** Heavy, terrifying 3D HRTF running footsteps & wet rasp from the Pursuer chasing you! */
  public playPursuerStep(worldPos: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    if (now - this.lastPursuerStepTime < 0.24) return;
    this.lastPursuerStepTime = now;

    const panner = this.createPanner(2.5, 36, 1.15);
    this.setPannerPos(panner, worldPos.x, 0.8, worldPos.z);

    // Heavy low thud + wet slap
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.14);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(g);
    g.connect(panner);
    panner.connect(this.masterMixBus ?? this.masterGain);
    panner.connect(this.reverbNode);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playLayoutShiftGroan(worldPos: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const panner = this.createPanner(4, 42, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);

    const osc1 = this.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(56, t);
    osc1.frequency.exponentialRampToValueAtTime(30, t + 2.4);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(190, t);
    filter.frequency.exponentialRampToValueAtTime(58, t + 2.5);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.36, t + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 2.7);

    osc1.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.masterMixBus ?? this.masterGain);
    panner.connect(this.reverbNode);
    osc1.start(t);
    osc1.stop(t + 2.8);
  }

  public playSpatialStinger(
    worldPos: THREE.Vector3,
    kind: 'flicker' | 'silhouette' | 'creak' | 'bang' | 'tape' | 'portal',
  ): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const panner = this.createPanner(3, 45, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);

    if (kind === 'tape' || kind === 'portal') {
      const len = Math.floor(this.ctx.sampleRate * (kind === 'portal' ? 0.65 : 0.42));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / len) * Math.PI);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = kind === 'portal' ? 620 : 1900;
      const g = this.ctx.createGain();
      g.gain.value = kind === 'portal' ? 0.26 : 0.18;
      src.connect(bp);
      bp.connect(g);
      g.connect(this.masterMixBus ?? this.masterGain);
      if (kind === 'portal') g.connect(this.reverbNode);
      src.start(t);
      return;
    }

    if (kind === 'bang') {
      // Heavy muffled door/wall pounding!
      for (const offset of [0, 0.28, 0.56]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(105, t + offset);
        osc.frequency.exponentialRampToValueAtTime(32, t + offset + 0.18);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.45, t + offset);
        g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.22);
        osc.connect(g);
        g.connect(panner);
        osc.start(t + offset);
        osc.stop(t + offset + 0.24);
      }
      panner.connect(this.masterMixBus ?? this.masterGain);
      panner.connect(this.reverbNode);
      return;
    }

    if (kind === 'creak') {
      // Hollow plastic/bone mannequin neck creak
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, t);
      osc.frequency.exponentialRampToValueAtTime(145, t + 0.26);
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 680;
      bp.Q.value = 4.5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(bp);
      bp.connect(g);
      g.connect(panner);
      panner.connect(this.masterMixBus ?? this.masterGain);
      panner.connect(this.reverbNode);
      osc.start(t);
      osc.stop(t + 0.3);
      return;
    }

    if (kind === 'silhouette') {
      // Dissonant horror string/brass drone stinger
      for (const freq of [64, 91.5, 134]) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.linearRampToValueAtTime(freq * 0.91, t + 2.8);
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 340;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.16, t + 0.35);
        g.gain.exponentialRampToValueAtTime(0.001, t + 3.0);
        osc.connect(lp);
        lp.connect(g);
        g.connect(panner);
        osc.start(t);
        osc.stop(t + 3.1);
      }
      panner.connect(this.masterMixBus ?? this.masterGain);
      panner.connect(this.reverbNode);
      return;
    }

    // Electrical bulb pop/flicker
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(g);
    g.connect(panner);
    panner.connect(this.masterMixBus ?? this.masterGain);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  /** Realistic metallic latch click + slow wooden door hinge creak when opening a Threshold Door! */
  public playDoorOpen(worldPos: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const panner = this.createPanner(2.5, 28, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);

    // 1. Crisp metallic brass latch click (t = 0..0.06s)
    const clickOsc = this.ctx.createOscillator();
    clickOsc.type = 'square';
    clickOsc.frequency.setValueAtTime(1450, t);
    clickOsc.frequency.exponentialRampToValueAtTime(320, t + 0.045);
    const clickG = this.ctx.createGain();
    clickG.gain.setValueAtTime(0.22, t);
    clickG.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    clickOsc.connect(clickG);
    clickG.connect(panner);
    clickOsc.start(t);
    clickOsc.stop(t + 0.06);

    // 2. Slow resonant wooden hinge creak as door swings wide open (t = 0.08..0.72s)
    const creakOsc = this.ctx.createOscillator();
    creakOsc.type = 'sawtooth';
    creakOsc.frequency.setValueAtTime(210, t + 0.08);
    creakOsc.frequency.linearRampToValueAtTime(340, t + 0.34);
    creakOsc.frequency.exponentialRampToValueAtTime(140, t + 0.72);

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

    panner.connect(this.masterMixBus ?? this.masterGain);
    panner.connect(this.reverbNode);
  }

  /**
   * Audio for Comfort Zone Props (e.g. Playrooms Plush Bunny, Intercom, Radio):
   * - Normal (4/5): Sweet, bright music-box chime triad.
   * - Trauma Slip (1/5): Abruptly breaks into a cold, harsh low formant bark/scold + slam + tape warp!
   */
  public playComfortPropAudio(worldPos: THREE.Vector3, isTraumaSlip: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const panner = this.createPanner(2, 26, 1.0);
    this.setPannerPos(panner, worldPos.x, worldPos.y, worldPos.z);

    if (!isTraumaSlip) {
      // Gentle cheerful toy music-box triad (C6 - E6 - G6)
      const notes = [1046.5, 1318.5, 1568.0];
      notes.forEach((freq, i) => {
        const osc = this.ctx!.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t + i * 0.13);
        const g = this.ctx!.createGain();
        g.gain.setValueAtTime(0.001, t + i * 0.13);
        g.gain.linearRampToValueAtTime(0.11, t + i * 0.13 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0008, t + i * 0.13 + 0.42);
        osc.connect(g);
        g.connect(panner);
        osc.start(t + i * 0.13);
        osc.stop(t + i * 0.13 + 0.45);
      });
    } else {
      // Sudden jarring tape-drop + harsh low scolding formant cadence + slamming domestic thud!
      const slam = this.ctx.createOscillator();
      slam.type = 'sine';
      slam.frequency.setValueAtTime(112, t);
      slam.frequency.exponentialRampToValueAtTime(28, t + 0.24);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.42, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      slam.connect(sg);
      sg.connect(panner);
      slam.start(t);
      slam.stop(t + 0.3);

      // Harsh rasping low vocal-tract syllables (mimicking an angry scolding cadence without speech synth)
      const bursts = [0.06, 0.28, 0.56, 0.88];
      for (const off of bursts) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(118 + Math.random() * 18, t + off);
        osc.frequency.exponentialRampToValueAtTime(84, t + off + 0.16);

        const formant = this.ctx.createBiquadFilter();
        formant.type = 'bandpass';
        formant.frequency.value = 620 + Math.random() * 240;
        formant.Q.value = 4.2;

        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.001, t + off);
        g.gain.linearRampToValueAtTime(0.24, t + off + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.18);

        osc.connect(formant);
        formant.connect(g);
        g.connect(panner);
        osc.start(t + off);
        osc.stop(t + off + 0.2);
      }
    }

    panner.connect(this.masterMixBus ?? this.masterGain);
    panner.connect(this.reverbNode);
  }

  /**
   * Psychological Phantom Attack Feint (`enem_AI.md` Rule #6: "Never attack the player,
   * but make them feel attacked"): Plays 4 rapid heavy footsteps rushing up right behind
   * the player's back followed by a sharp cold exhale at their neck — then complete silence!
   */
  public playPhantomAttackFeint(playerPos: THREE.Vector3, cameraForward: THREE.Vector3): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const bx = -cameraForward.x;
    const bz = -cameraForward.z;
    const bLen = Math.hypot(bx, bz) || 1;
    const nx = bx / bLen;
    const nz = bz / bLen;

    const steps: Array<[number, number, number]> = [
      [0.0, 6.2, 0.28],
      [0.24, 4.2, 0.36],
      [0.45, 2.5, 0.45],
      [0.64, 1.15, 0.54],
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
      osc.frequency.exponentialRampToValueAtTime(34, t + offset + 0.12);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(gainAmt, t + offset);
      g.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.14);

      osc.connect(g);
      g.connect(panner);
      panner.connect(this.masterMixBus ?? this.masterGain);
      panner.connect(this.reverbNode);
      osc.start(t + offset);
      osc.stop(t + offset + 0.16);
    }

    // Sudden close rasping exhale right behind the player's collar at t = 0.78s
    const breathLen = Math.floor(this.ctx.sampleRate * 0.42);
    const breathBuf = this.ctx.createBuffer(1, breathLen, this.ctx.sampleRate);
    const data = breathBuf.getChannelData(0);
    for (let i = 0; i < breathLen; i++) {
      const env = Math.sin((i / breathLen) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const breath = this.ctx.createBufferSource();
    breath.buffer = breathBuf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 980;
    bp.Q.value = 2.6;
    const bg = this.ctx.createGain();
    bg.gain.value = 0.19;

    const neckPanner = this.createPanner(0.8, 14, 1.2);
    this.setPannerPos(
      neckPanner,
      playerPos.x + nx * 0.7,
      playerPos.y + 0.05,
      playerPos.z + nz * 0.7,
    );

    breath.connect(bp);
    bp.connect(bg);
    bg.connect(neckPanner);
    neckPanner.connect(this.masterGain);
    neckPanner.connect(this.reverbNode);
    breath.start(t + 0.78);
  }

  /**
   * HEAVILY DISTORTED 3D HRTF DEMONIC INTERCOM / CORRUPTED TAPE VOICE BED:
   * Combines ring-modulated guttural vocal-tract formants, heavy asymmetric WaveShaper clipping,
   * metallic short-delay feedback echo (ghostly slapback), bit-crushed static bursts, and
   * syllable-modulated close-ear breathing so EVERY spoken AI voice sounds deeply unnerving!
   */
  public playBinauralWhisperBed(
    playerPos: THREE.Vector3,
    cameraForward: THREE.Vector3,
    earSide: number,
    durationSec: number,
    harsh: boolean,
    gainScale = 1.0,
  ): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const sr = this.ctx.sampleRate;
    const dur = Math.min(5.6, Math.max(1.4, durationSec));
    const len = Math.floor(sr * dur);

    // Position right behind the player's left or right ear (or down the hall for ambient murmurs)
    const fLen = Math.hypot(cameraForward.x, cameraForward.z) || 1;
    const fx = cameraForward.x / fLen;
    const fz = cameraForward.z / fLen;
    const rx = -fz;
    const rz = fx;
    const distScale = gainScale < 0.65 ? 4.2 : 0.68;

    const panner = this.createPanner(0.6, 24, 1.1);
    this.setPannerPos(
      panner,
      playerPos.x + rx * earSide * distScale - fx * (distScale * 0.72),
      playerPos.y + 0.04,
      playerPos.z + rz * earSide * distScale - fz * (distScale * 0.72),
    );

    // Heavy distortion & metallic slapback chain specifically for the Enemy AI's corrupted voice!
    const voiceBus = this.ctx.createGain();
    voiceBus.gain.value = (harsh ? 1.35 : 0.95) * gainScale;

    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.makeDistortionCurve(harsh ? 115 : 68, harsh ? 0.65 : 0.42);
    shaper.oversample = '2x';

    // Dead-radio / horror megaphone bandpass + eerie comb-delay slapback echo
    const radioBp = this.ctx.createBiquadFilter();
    radioBp.type = 'bandpass';
    radioBp.frequency.setValueAtTime(harsh ? 920 : 1280, t);
    radioBp.frequency.linearRampToValueAtTime(harsh ? 580 : 840, t + dur);
    radioBp.Q.value = harsh ? 1.6 : 1.25;

    const delay = this.ctx.createDelay(0.25);
    delay.delayTime.value = harsh ? 0.068 : 0.046;
    const fb = this.ctx.createGain();
    fb.gain.value = harsh ? 0.46 : 0.34;
    delay.connect(fb);
    fb.connect(delay);

    voiceBus.connect(shaper);
    shaper.connect(radioBp);
    radioBp.connect(panner);
    radioBp.connect(delay);
    delay.connect(panner);

    // 1. Syllable-modulated ragged breath + bit-crushed static bursts
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    const sylFreq = harsh ? 6.4 : 4.8 + Math.random() * 1.4;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.sin(u * Math.PI);
      const syllable = 0.22 + 0.78 * Math.pow(Math.max(0, Math.sin(u * dur * sylFreq * Math.PI)), 1.4);
      const glitchPop = Math.random() < 0.012 ? (Math.random() * 2 - 1) * 1.9 : 0;
      data[i] = ((Math.random() * 2 - 1) * 0.85 + glitchPop) * env * syllable;
    }
    const noiseSrc = this.ctx.createBufferSource();
    noiseSrc.buffer = buf;

    const f1 = this.ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(harsh ? 520 : 710, t);
    f1.frequency.linearRampToValueAtTime(harsh ? 340 : 480, t + dur);
    f1.Q.value = 4.2;

    const f2 = this.ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(harsh ? 1750 : 2250, t);
    f2.frequency.linearRampToValueAtTime(harsh ? 1120 : 1580, t + dur);
    f2.Q.value = 3.0;

    const ng1 = this.ctx.createGain();
    ng1.gain.value = 0.26;
    const ng2 = this.ctx.createGain();
    ng2.gain.value = 0.22;
    noiseSrc.connect(f1);
    noiseSrc.connect(f2);
    f1.connect(ng1);
    f2.connect(ng2);
    ng1.connect(voiceBus);
    ng2.connect(voiceBus);
    noiseSrc.start(t);

    // 2. Ring-Modulated Demonic Sub-Vocal Chord (eerie distorted artificial voice undertones!)
    const ringGain = this.ctx.createGain();
    ringGain.gain.value = 0.0;
    const modOsc = this.ctx.createOscillator();
    modOsc.type = 'sine';
    modOsc.frequency.setValueAtTime(harsh ? 49 : 33, t);
    modOsc.frequency.linearRampToValueAtTime(harsh ? 29 : 19, t + dur);
    const modDepth = this.ctx.createGain();
    modDepth.gain.value = harsh ? 0.24 : 0.14;
    modOsc.connect(modDepth);
    modDepth.connect(ringGain.gain);

    for (const [baseF, ratio] of [
      [harsh ? 86 : 112, 0.78],
      [harsh ? 91.5 : 117, 0.84],
      [harsh ? 168 : 215, 0.72],
    ] as const) {
      const carrier = this.ctx.createOscillator();
      carrier.type = 'sawtooth';
      carrier.frequency.setValueAtTime(baseF, t);
      carrier.frequency.exponentialRampToValueAtTime(baseF * ratio, t + dur);
      carrier.connect(ringGain);
      carrier.start(t);
      carrier.stop(t + dur + 0.06);
    }

    const vEnv = this.ctx.createGain();
    vEnv.gain.setValueAtTime(0.001, t);
    vEnv.gain.linearRampToValueAtTime(harsh ? 0.34 : 0.2, t + 0.14);
    vEnv.gain.exponentialRampToValueAtTime(0.001, t + dur);
    ringGain.connect(vEnv);
    vEnv.connect(voiceBus);

    modOsc.start(t);
    modOsc.stop(t + dur + 0.06);

    panner.connect(this.masterMixBus ?? this.masterGain);
    panner.connect(this.reverbNode);
  }

  /**
   * Brutal metallic screech + sub-bass slam + corrupted modem static when the Enemy AI
   * actively RESISTS a user override attempt in the AI Mind Visualizer!
   */
  public playAiResistanceGlitch(resisted: boolean): void {
    if (!this.initialized || !this.ctx || !this.masterGain || !this.reverbNode || !this.enabled) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    const dest = this.masterMixBus ?? this.masterGain;

    if (!resisted) {
      // Brief fragile digital lock-in tone when user manages to force an override
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(340, t + 0.18);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(g);
      g.connect(dest);
      osc.start(t);
      osc.stop(t + 0.22);
      return;
    }

    // Violent distorted horror rejection screech + low impact slam!
    const dist = this.ctx.createWaveShaper();
    dist.curve = this.makeDistortionCurve(140, 0.8);

    const slam = this.ctx.createOscillator();
    slam.type = 'sawtooth';
    slam.frequency.setValueAtTime(145, t);
    slam.frequency.exponentialRampToValueAtTime(26, t + 0.42);

    const screech = this.ctx.createOscillator();
    screech.type = 'square';
    screech.frequency.setValueAtTime(980, t);
    screech.frequency.setValueAtTime(310, t + 0.07);
    screech.frequency.setValueAtTime(1420, t + 0.14);
    screech.frequency.exponentialRampToValueAtTime(190, t + 0.46);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);

    slam.connect(dist);
    screech.connect(dist);
    dist.connect(g);
    g.connect(dest);
    g.connect(this.reverbNode);

    slam.start(t);
    screech.start(t);
    slam.stop(t + 0.52);
    screech.stop(t + 0.52);
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
