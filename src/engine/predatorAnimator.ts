import * as THREE from 'three';
import { PredatorAnimationState } from './types';

interface RigPose {
  legAmp: number;
  armAmp: number;
  torsoPitch: number;
  torsoRoll: number;
  torsoDropY: number;
  headYaw: number;
  headPitch: number;
  headRoll: number;
  armLiftL: number;
  armLiftR: number;
  armSpread: number;
  strideFreq: number;
}

const DEFAULT_POSE: RigPose = {
  legAmp: 0,
  armAmp: 0,
  torsoPitch: 0.14,
  torsoRoll: 0,
  torsoDropY: 0,
  headYaw: 0,
  headPitch: 0.16,
  headRoll: -0.06,
  armLiftL: 0,
  armLiftR: 0,
  armSpread: 0,
  strideFreq: 1.6,
};

/**
 * THRESHOLD APOCALYPSE — PART 2 OF 3
 * 14-State Procedural Body-Language Animator for the Predator Rig.
 *
 * Features:
 * - Distinct body language for all 14 states:
 *   dormant, observing, turning, listening, walking, running, stalking,
 *   searching, inspecting, opening_door, investigating, attacking, retreating, recovering
 * - Smooth cross-state pose blending with instant interruption on attack/sighting
 * - Velocity-synchronized foot-placement stride phase (eliminates floor sliding)
 * - Independent procedural head tracking & look-at clamping
 * - Turning anticipation (head leads yaw change, torso banks into corners)
 * - Heel-strike footstep event emission synced to actual gait phase
 */
export class PredatorBodyLanguageAnimator {
  private currentState: PredatorAnimationState = 'dormant';
  private blendWeight = 1.0;
  private stridePhase = 0;
  private lastStepHalfCycle = 0;

  // Smoothed pose state (zero-GC scalar channels)
  private curLegAmp = 0;
  private curArmAmp = 0;
  private curTorsoPitch = 0.14;
  private curTorsoRoll = 0;
  private curTorsoDrop = 0;
  private curHeadYaw = 0;
  private curHeadPitch = 0.16;
  private curHeadRoll = -0.06;
  private curArmLiftL = 0;
  private curArmLiftR = 0;
  private curArmSpread = 0;

  public get activeState(): PredatorAnimationState {
    return this.currentState;
  }

  public get currentBlendWeight(): number {
    return this.blendWeight;
  }

  /**
   * Computes target pose for all 14 body-language animation states.
   */
  public resolveTargetPose(
    state: PredatorAnimationState,
    elapsed: number,
    turnRateRad: number,
  ): RigPose {
    const breathe = Math.sin(elapsed * 2.1);
    switch (state) {
      case 'dormant':
      case 'idle':
        return {
          ...DEFAULT_POSE,
          torsoPitch: 0.36 + breathe * 0.025,
          torsoDropY: -0.08,
          headPitch: 0.42,
          headRoll: -0.12,
          armLiftL: 0.08,
          armLiftR: 0.08,
          strideFreq: 0.9,
        };
      case 'observing':
        return {
          ...DEFAULT_POSE,
          torsoPitch: 0.06 + breathe * 0.015,
          headYaw: Math.sin(elapsed * 0.55) * 0.12,
          headPitch: 0.04,
          headRoll: -0.18 + Math.sin(elapsed * 0.7) * 0.05,
          strideFreq: 1.2,
        };
      case 'turning':
        return {
          ...DEFAULT_POSE,
          legAmp: 0.2,
          armAmp: 0.12,
          torsoPitch: 0.18,
          torsoRoll: Math.max(-0.22, Math.min(0.22, turnRateRad * 0.35)),
          headYaw: Math.max(-0.68, Math.min(0.68, turnRateRad * 0.85)),
          headPitch: 0.1,
          headRoll: -0.14,
          strideFreq: 4.0,
        };
      case 'listening':
        return {
          ...DEFAULT_POSE,
          torsoPitch: 0.22,
          torsoRoll: 0.09,
          torsoDropY: -0.03,
          headYaw: Math.sin(elapsed * 1.1) * 0.28,
          headPitch: -0.04,
          headRoll: 0.34, // Distinctive ear-cocked listening posture!
          armLiftL: -0.16,
          armLiftR: -0.08,
          strideFreq: 1.4,
        };
      case 'walking':
        return {
          ...DEFAULT_POSE,
          legAmp: 0.42,
          armAmp: 0.24,
          torsoPitch: 0.17,
          torsoRoll: Math.max(-0.1, Math.min(0.1, turnRateRad * 0.2)),
          headPitch: 0.12,
          headRoll: -0.06,
          strideFreq: 5.6,
        };
      case 'running':
      case 'hunting':
        return {
          ...DEFAULT_POSE,
          legAmp: 0.68,
          armAmp: 0.48,
          torsoPitch: 0.35,
          torsoRoll: Math.max(-0.18, Math.min(0.18, turnRateRad * 0.32)),
          torsoDropY: -0.04,
          headPitch: 0.02,
          headRoll: Math.sin(elapsed * 9) * 0.05,
          armSpread: 0.12,
          strideFreq: 9.8,
        };
      case 'stalking':
        return {
          ...DEFAULT_POSE,
          legAmp: 0.32,
          armAmp: 0.15,
          torsoPitch: 0.3,
          torsoDropY: -0.11, // Low predatory crouch-stalk posture
          headPitch: -0.06,
          headRoll: -0.16,
          armLiftL: -0.22,
          armLiftR: -0.18,
          armSpread: 0.08,
          strideFreq: 4.1,
        };
      case 'searching':
        return {
          ...DEFAULT_POSE,
          legAmp: 0.28,
          armAmp: 0.16,
          torsoPitch: 0.24,
          headYaw: Math.sin(elapsed * 2.15) * 0.56,
          headPitch: 0.14 + Math.sin(elapsed * 1.3) * 0.08,
          headRoll: Math.cos(elapsed * 1.8) * 0.14,
          armLiftR: -0.24,
          strideFreq: 4.4,
        };
      case 'inspecting':
        return {
          ...DEFAULT_POSE,
          legAmp: 0.08,
          torsoPitch: 0.44, // Deep lean down toward disturbed cart/object/locker
          torsoDropY: -0.1,
          headYaw: Math.sin(elapsed * 1.6) * 0.24,
          headPitch: 0.28,
          headRoll: 0.2,
          armLiftL: -0.45,
          armLiftR: -0.68 + Math.sin(elapsed * 3.2) * 0.08,
          strideFreq: 1.8,
        };
      case 'opening_door':
      case 'interacting':
        return {
          ...DEFAULT_POSE,
          legAmp: 0.1,
          torsoPitch: 0.26,
          headPitch: 0.14,
          headRoll: -0.1,
          armLiftL: -0.22,
          armLiftR: -0.92 + Math.sin(elapsed * 4.5) * 0.12, // Extended arm reaching handle/panel
          strideFreq: 2.2,
        };
      case 'investigating':
        return {
          ...DEFAULT_POSE,
          legAmp: 0.32,
          armAmp: 0.16,
          torsoPitch: 0.24,
          headYaw: Math.sin(elapsed * 1.75) * 0.38,
          headPitch: 0.12,
          headRoll: 0.18,
          armLiftL: -0.12,
          strideFreq: 5.0,
        };
      case 'attacking':
        return {
          ...DEFAULT_POSE,
          legAmp: 0.48,
          torsoPitch: 0.44,
          torsoDropY: -0.05,
          headPitch: -0.1,
          headRoll: Math.sin(elapsed * 15) * 0.14,
          armLiftL: -1.04 + Math.sin(elapsed * 12) * 0.16,
          armLiftR: -1.1 + Math.cos(elapsed * 12) * 0.16,
          armSpread: 0.24,
          strideFreq: 10.5,
        };
      case 'retreating':
        return {
          ...DEFAULT_POSE,
          legAmp: 0.58,
          armAmp: 0.36,
          torsoPitch: 0.3,
          torsoRoll: Math.max(-0.16, Math.min(0.16, turnRateRad * 0.28)),
          headYaw: Math.sin(elapsed * 4.5) * 0.38, // Glancing back while retreating
          headPitch: 0.08,
          strideFreq: 8.6,
        };
      case 'recovering':
        return {
          ...DEFAULT_POSE,
          legAmp: 0.05,
          torsoPitch: 0.48 + breathe * 0.06, // Heavy ragged breathing hunch
          torsoDropY: -0.14,
          headPitch: 0.38,
          headRoll: -0.2 + breathe * 0.06,
          armLiftL: -0.18,
          armLiftR: -0.18,
          strideFreq: 1.1,
        };
    }
  }

  /**
   * Advances animation blending, synchronizes gait to physical velocity (zero sliding),
   * applies clamped procedural look-at head tracking, and returns whether a heel-strike occurred.
   */
  public update(
    rig: THREE.Group,
    params: {
      dt: number;
      elapsed: number;
      state: PredatorAnimationState;
      speedMps: number;
      yawDiffRad: number;
      lookAtLocalYawRad?: number;
      lookAtLocalPitchRad?: number;
    },
  ): { footstepTriggered: boolean; blendWeight: number } {
    const { dt, elapsed, state, speedMps, yawDiffRad } = params;
    const safeDt = Math.max(0.001, Math.min(0.1, dt));

    // Handle state transitions & high-priority interruption
    if (state !== this.currentState) {
      const highPriorityInterrupt = state === 'attacking' || state === 'hunting' || state === 'retreating';
      this.currentState = state;
      this.blendWeight = highPriorityInterrupt ? 0.55 : 0.0;
    }
    const blendRate = state === 'attacking' || state === 'hunting' ? 14.0 : 7.5;
    this.blendWeight = Math.min(1.0, this.blendWeight + safeDt * blendRate);

    const target = this.resolveTargetPose(state, elapsed, yawDiffRad);

    // Blend smoothly toward target pose using frame-rate-independent exponential damping
    const dampLambda = state === 'attacking' ? 16.0 : 9.0;
    this.curLegAmp = THREE.MathUtils.damp(this.curLegAmp, target.legAmp, dampLambda, safeDt);
    this.curArmAmp = THREE.MathUtils.damp(this.curArmAmp, target.armAmp, dampLambda, safeDt);
    this.curTorsoPitch = THREE.MathUtils.damp(this.curTorsoPitch, target.torsoPitch, dampLambda, safeDt);
    this.curTorsoRoll = THREE.MathUtils.damp(this.curTorsoRoll, target.torsoRoll, dampLambda, safeDt);
    this.curTorsoDrop = THREE.MathUtils.damp(this.curTorsoDrop, target.torsoDropY, dampLambda, safeDt);
    this.curArmLiftL = THREE.MathUtils.damp(this.curArmLiftL, target.armLiftL, dampLambda, safeDt);
    this.curArmLiftR = THREE.MathUtils.damp(this.curArmLiftR, target.armLiftR, dampLambda, safeDt);
    this.curArmSpread = THREE.MathUtils.damp(this.curArmSpread, target.armSpread, dampLambda, safeDt);

    // Procedural Head Look-At + Turning Anticipation (clamped to anatomically eerie range)
    const lookYaw = THREE.MathUtils.clamp(params.lookAtLocalYawRad ?? 0, -0.78, 0.78);
    const lookPitch = THREE.MathUtils.clamp(params.lookAtLocalPitchRad ?? 0, -0.35, 0.42);
    const desiredHeadYaw = THREE.MathUtils.clamp(target.headYaw + lookYaw * 0.72 + yawDiffRad * 0.35, -0.88, 0.88);
    const desiredHeadPitch = THREE.MathUtils.clamp(target.headPitch + lookPitch * 0.6, -0.32, 0.52);

    this.curHeadYaw = THREE.MathUtils.damp(this.curHeadYaw, desiredHeadYaw, 11.0, safeDt);
    this.curHeadPitch = THREE.MathUtils.damp(this.curHeadPitch, desiredHeadPitch, 10.0, safeDt);
    this.curHeadRoll = THREE.MathUtils.damp(this.curHeadRoll, target.headRoll, 8.5, safeDt);

    // Velocity-synchronized stride phase (stride advances strictly with distance moved when walking/running!)
    const isMoving = speedMps > 0.14;
    if (isMoving) {
      // Stride length ~1.25m per half-cycle -> radians = speed * PI / 1.25
      const velocityPhaseRate = (speedMps * Math.PI) / 1.18;
      this.stridePhase += safeDt * Math.max(target.strideFreq * 0.45, velocityPhaseRate);
    } else {
      this.stridePhase += safeDt * 1.15;
    }

    let footstepTriggered = false;
    const halfCycle = Math.floor(this.stridePhase / Math.PI);
    if (isMoving && halfCycle !== this.lastStepHalfCycle) {
      this.lastStepHalfCycle = halfCycle;
      footstepTriggered = true;
    }

    const s = Math.sin(this.stridePhase);
    const speedScale = isMoving ? Math.min(1.18, Math.max(0.28, speedMps / 2.4)) : 0.12;

    const leftLeg = rig.userData.leftLegPivot as THREE.Group | undefined;
    const rightLeg = rig.userData.rightLegPivot as THREE.Group | undefined;
    const leftArm = rig.userData.leftArmPivot as THREE.Group | undefined;
    const rightArm = rig.userData.rightArmPivot as THREE.Group | undefined;
    const torso = rig.userData.torsoPivot as THREE.Group | undefined;
    const head = rig.userData.headPivot as THREE.Group | undefined;

    if (leftLeg && rightLeg && leftArm && rightArm && torso && head) {
      // Grounded foot-placement swing
      leftLeg.rotation.x = s * this.curLegAmp * speedScale;
      rightLeg.rotation.x = -s * this.curLegAmp * speedScale;

      // Counter-swing arms + contextual interaction/attack lift + spread
      leftArm.rotation.x = -s * this.curArmAmp * speedScale + this.curArmLiftL;
      rightArm.rotation.x = s * this.curArmAmp * speedScale + this.curArmLiftR;
      leftArm.rotation.z = -this.curArmSpread;
      rightArm.rotation.z = this.curArmSpread;

      // Torso bob synced to double-frequency step bounce + posture drop + turn banking
      const stepBob = isMoving ? Math.abs(s) * (0.02 + this.curLegAmp * 0.055) : Math.sin(elapsed * 2.1) * 0.01;
      torso.position.y = 1.08 + this.curTorsoDrop + stepBob;
      torso.rotation.x = this.curTorsoPitch;
      torso.rotation.z = this.curTorsoRoll;

      // Independent head tracking
      head.rotation.y = this.curHeadYaw;
      head.rotation.x = this.curHeadPitch;
      head.rotation.z = this.curHeadRoll;
    }

    return { footstepTriggered, blendWeight: this.blendWeight };
  }
}
