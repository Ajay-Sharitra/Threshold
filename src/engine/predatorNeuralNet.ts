import * as THREE from 'three';
import {
  BiomeType,
  NeuralMoveClass,
  NeuralPredictionSnapshot,
  PlayerActionWeights,
  SynthesizedLevelBlueprint,
  SynthesizedTopology,
} from './types';

const NN_STORAGE_KEY = 'threshold_predator_nn_v1';

export const NN_INPUT_DIM = 14;
export const NN_HIDDEN_DIM = 24;
export const NN_MLP_DIM = 16;
export const NN_MOVE_CLASSES = 5; // 0: Forward, 1: TurnLeft, 2: TurnRight, 3: Reverse180, 4: Freeze
export const NN_REG_DIM = 2; // Continuous next local displacement (dx, dz)
export const NN_LATENT_DIM = 10; // Architectural synthesis genes

const MOVE_CLASS_NAMES: Record<NeuralMoveClass, string> = {
  0: 'ADVANCE',
  1: 'VEER LEFT',
  2: 'VEER RIGHT',
  3: '180° RETREAT',
  4: 'HESITATE',
};

const LEVEL_PREFIXES = [
  'SECTOR Ω',
  'SECTOR Ψ',
  'SECTOR Δ',
  'SECTOR Σ',
  'SECTOR Θ',
  'SECTOR Λ',
  'CHAMBER Ξ',
  'LIMEN Φ',
];

const LEVEL_ADJECTIVES: Record<SynthesizedTopology, string[]> = {
  hyper_maze: ['Folded', 'Non-Euclidean', 'Recurring', 'Shifting', 'Impossible'],
  impossible_atrium: ['Inverted', 'Hollow', 'Abyssal', 'Suspended', 'Fractured'],
  mirror_corridor: ['Mirrored', 'Converging', 'Infinite', 'Warped', 'Paradox'],
  megalith_hall: ['Monolithic', 'Cyclopean', 'Subterranean', 'Brutalist', 'Cathedral'],
  tilted_domestic: ['Uncanny', 'Displaced', 'Dissociated', 'Hollowed', 'Memory'],
  flooded_archive: ['Submerged', 'Drowned', 'Echoing', 'Sunken', 'Stillwater'],
};

const LEVEL_NOUNS: Record<SynthesizedTopology, string[]> = {
  hyper_maze: ['Labyrinth', 'Gallery', 'Concourse', 'Passage', 'Grid'],
  impossible_atrium: ['Atrium', 'Vault', 'Rotunda', 'Court', 'Spire'],
  mirror_corridor: ['Corridor', 'Hallway', 'Spindle', 'Tunnel', 'Spine'],
  megalith_hall: ['Colonnade', 'Basilica', 'Sanctum', 'Terminal', 'Foundry'],
  tilted_domestic: ['Residence', 'Parlor', 'Foyer', 'Wing', 'Manor'],
  flooded_archive: ['Archive', 'Cistern', 'Basin', 'Conservatory', 'Depository'],
};

/**
 * Dense Linear Parameter Tensor with built-in analytical Adam Optimizer state (`m`, `v`).
 * 100% written from scratch using Float32Arrays — zero external ML libraries.
 */
class AdamTensor {
  public readonly w: Float32Array;
  public readonly m: Float32Array;
  public readonly v: Float32Array;
  public readonly grad: Float32Array;
  public readonly size: number;

  constructor(size: number, initScale = 0.2) {
    this.size = size;
    this.w = new Float32Array(size);
    this.m = new Float32Array(size);
    this.v = new Float32Array(size);
    this.grad = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      // Xavier-like centered initialization
      this.w[i] = (Math.random() * 2 - 1) * initScale;
    }
  }

  public zeroGrad(): void {
    this.grad.fill(0);
  }

  public stepAdam(lr: number, stepCount: number, clipNorm = 1.5): void {
    const b1 = 0.9;
    const b2 = 0.999;
    const eps = 1e-8;
    const bc1 = 1 - Math.pow(b1, Math.max(1, stepCount));
    const bc2 = 1 - Math.pow(b2, Math.max(1, stepCount));

    // Gradient clipping for rock-solid online stability
    let normSq = 0;
    for (let i = 0; i < this.size; i++) normSq += this.grad[i] * this.grad[i];
    const scale = normSq > clipNorm * clipNorm ? clipNorm / Math.sqrt(normSq) : 1;

    for (let i = 0; i < this.size; i++) {
      const g = this.grad[i] * scale;
      this.m[i] = b1 * this.m[i] + (1 - b1) * g;
      this.v[i] = b2 * this.v[i] + (1 - b2) * g * g;
      const mHat = this.m[i] / bc1;
      const vHat = this.v[i] / bc2;
      this.w[i] -= (lr * mHat) / (Math.sqrt(vHat) + eps);
      // Mild L2 weight decay so weights stay crisp during infinite sessions
      this.w[i] *= 0.9997;
    }
  }
}

export interface MotionFeatureSample {
  velX: number;
  velZ: number;
  speed: number;
  isSprinting: boolean;
  yaw: number;
  deltaYaw: number;
  flashlightOn: boolean;
  turnLeftBias: number;
  turnRightBias: number;
  revisited: boolean;
  hesitation: number;
  comfortErosion: number;
  forwardWallClearance: number;
}

export interface PredictedTrajectory {
  predictedClass: NeuralMoveClass;
  predictedLabel: string;
  probabilities: Float32Array;
  confidence: number;
  /** Predicted next local-frame displacement (right, forward) */
  predLocalDx: number;
  predLocalDz: number;
  /** Multi-step rolled-out future world waypoints (3-4 steps ahead!) */
  futureWaypoints: Array<{ x: number; z: number }>;
  /** Exact predicted target grid cell 2 steps ahead */
  predictedCellX: number;
  predictedCellZ: number;
}

/**
 * From-Scratch Real-Time Recurrent Neural Network + Multi-Head Predictor + Level Synthesizer:
 *
 * 1. Recurrent Encoder (`14 -> 24 tanh` with recurrent matrix `W_hh`):
 *    Maintains temporal memory of the player's last turns, corridor preferences, hesitations & gaze.
 * 2. Policy & Trajectory Prediction Head (`24 -> 16 ReLU -> 5 Softmax + 2 Tanh Regressors`):
 *    Predicts both the player's next tactical decision (Forward / Left / Right / 180° / Hesitate)
 *    AND continuous velocity vector, training ONLINE via true analytical Backpropagation + Adam
 *    optimizer on EVERY movement transition!
 * 3. Adversarial Level Synthesizer Decoder (`24 -> 16 ReLU -> 10 Tanh Architectural Genes`):
 *    Decodes the player's learned recurrent psychological embedding into brand-new, never-repeating
 *    procedural 3D levels engineered to counter and disorient that exact player!
 */
export class PredatorNeuralNet {
  // Recurrent Encoder: h_t = tanh(W_ih * x_t + W_hh * h_{t-1} + b_h)
  private readonly W_ih = new AdamTensor(NN_HIDDEN_DIM * NN_INPUT_DIM, Math.sqrt(2 / (NN_INPUT_DIM + NN_HIDDEN_DIM)));
  private readonly W_hh = new AdamTensor(NN_HIDDEN_DIM * NN_HIDDEN_DIM, Math.sqrt(1.2 / (NN_HIDDEN_DIM * 2)));
  private readonly b_h = new AdamTensor(NN_HIDDEN_DIM, 0.05);

  // Prediction MLP Hidden Layer: z_t = ReLU(W_hm * h_t + b_m)
  private readonly W_hm = new AdamTensor(NN_MLP_DIM * NN_HIDDEN_DIM, Math.sqrt(2 / NN_HIDDEN_DIM));
  private readonly b_m = new AdamTensor(NN_MLP_DIM, 0.04);

  // Classification Head: logits = W_cls * z_t + b_cls
  private readonly W_cls = new AdamTensor(NN_MOVE_CLASSES * NN_MLP_DIM, Math.sqrt(1 / NN_MLP_DIM));
  private readonly b_cls = new AdamTensor(NN_MOVE_CLASSES, 0.02);

  // Continuous Displacement Regression Head: reg = tanh(W_reg * z_t + b_reg)
  private readonly W_reg = new AdamTensor(NN_REG_DIM * NN_MLP_DIM, Math.sqrt(1 / NN_MLP_DIM));
  private readonly b_reg = new AdamTensor(NN_REG_DIM, 0.02);

  // Generative Level-Synthesizer Decoder: genes = tanh(W_gen2 * ReLU(W_gen1 * h_t + b_g1) + b_g2)
  private readonly W_gen1 = new AdamTensor(NN_MLP_DIM * NN_HIDDEN_DIM, Math.sqrt(2 / NN_HIDDEN_DIM));
  private readonly b_g1 = new AdamTensor(NN_MLP_DIM, 0.08);
  private readonly W_gen2 = new AdamTensor(NN_LATENT_DIM * NN_MLP_DIM, Math.sqrt(1.5 / NN_MLP_DIM));
  private readonly b_g2 = new AdamTensor(NN_LATENT_DIM, 0.12);

  // Live pre-allocated forward/backward activation buffers (zero GC in loop!)
  private readonly xCur = new Float32Array(NN_INPUT_DIM);
  private readonly xPrev = new Float32Array(NN_INPUT_DIM);
  private readonly hPrev = new Float32Array(NN_HIDDEN_DIM);
  private readonly hPrev2 = new Float32Array(NN_HIDDEN_DIM);
  private readonly hCur = new Float32Array(NN_HIDDEN_DIM);
  private readonly mPre = new Float32Array(NN_MLP_DIM);
  private readonly mAct = new Float32Array(NN_MLP_DIM);
  private readonly logits = new Float32Array(NN_MOVE_CLASSES);
  private readonly probs = new Float32Array(NN_MOVE_CLASSES);
  private readonly regOut = new Float32Array(NN_REG_DIM);

  // Scratch backprop buffers
  private readonly dLogits = new Float32Array(NN_MOVE_CLASSES);
  private readonly dReg = new Float32Array(NN_REG_DIM);
  private readonly dM = new Float32Array(NN_MLP_DIM);
  private readonly dH = new Float32Array(NN_HIDDEN_DIM);
  private readonly genHidden = new Float32Array(NN_MLP_DIM);
  private readonly genGenes = new Float32Array(NN_LATENT_DIM);

  // Online learning telemetry (trainingSteps persists across runs; sessionSteps always starts fresh at 0!)
  public trainingSteps = 0;
  public sessionSteps = 0;
  public onlineAccuracyEma = 0.2;
  public runningLossEma = 1.61;
  public synthesizedCount = 0;
  public lastPredictedClass: NeuralMoveClass = 0;
  public lastConfidence = 0.2;
  private hasPrevSample = false;

  // Player directional habit tracker (fed into feature vector & disorientation logic)
  public turnLeftCount = 1;
  public turnRightCount = 1;
  private saveCounter = 0;

  constructor() {
    this.loadWeights();
  }

  private encodeSample(sample: MotionFeatureSample, out: Float32Array): void {
    out[0] = THREE.MathUtils.clamp(sample.velX / 6.0, -1, 1);
    out[1] = THREE.MathUtils.clamp(sample.velZ / 6.0, -1, 1);
    out[2] = THREE.MathUtils.clamp(sample.speed / 6.0, 0, 1);
    out[3] = sample.isSprinting ? 1 : -1;
    out[4] = Math.sin(sample.yaw);
    out[5] = Math.cos(sample.yaw);
    out[6] = THREE.MathUtils.clamp(sample.deltaYaw / 1.4, -1, 1);
    out[7] = sample.flashlightOn ? 1 : -1;
    out[8] = THREE.MathUtils.clamp(sample.turnLeftBias * 2 - 1, -1, 1);
    out[9] = THREE.MathUtils.clamp(sample.turnRightBias * 2 - 1, -1, 1);
    out[10] = sample.revisited ? 1 : -1;
    out[11] = THREE.MathUtils.clamp(sample.hesitation, 0, 1) * 2 - 1;
    out[12] = THREE.MathUtils.clamp(sample.comfortErosion, 0, 1) * 2 - 1;
    out[13] = THREE.MathUtils.clamp(sample.forwardWallClearance / 12.0, 0, 1) * 2 - 1;
  }

  /**
   * Executes a full Recurrent Forward Pass: (x, hPrev) -> (hCur, probs, regOut).
   */
  private forward(x: Float32Array, hIn: Float32Array): void {
    // 1. Recurrent Hidden Layer: h = tanh(W_ih * x + W_hh * hIn + b_h)
    for (let i = 0; i < NN_HIDDEN_DIM; i++) {
      let sum = this.b_h.w[i];
      const rowIn = i * NN_INPUT_DIM;
      for (let j = 0; j < NN_INPUT_DIM; j++) {
        sum += this.W_ih.w[rowIn + j] * x[j];
      }
      const rowH = i * NN_HIDDEN_DIM;
      for (let j = 0; j < NN_HIDDEN_DIM; j++) {
        sum += this.W_hh.w[rowH + j] * hIn[j];
      }
      this.hCur[i] = Math.tanh(sum);
    }

    // 2. Prediction MLP Hidden Layer (LeakyReLU for dead-neuron resistance)
    for (let i = 0; i < NN_MLP_DIM; i++) {
      let sum = this.b_m.w[i];
      const row = i * NN_HIDDEN_DIM;
      for (let j = 0; j < NN_HIDDEN_DIM; j++) {
        sum += this.W_hm.w[row + j] * this.hCur[j];
      }
      this.mPre[i] = sum;
      this.mAct[i] = sum > 0 ? sum : sum * 0.08;
    }

    // 3. Softmax Move Classifier
    let maxLogit = -Infinity;
    for (let c = 0; c < NN_MOVE_CLASSES; c++) {
      let sum = this.b_cls.w[c];
      const row = c * NN_MLP_DIM;
      for (let j = 0; j < NN_MLP_DIM; j++) {
        sum += this.W_cls.w[row + j] * this.mAct[j];
      }
      this.logits[c] = sum;
      if (sum > maxLogit) maxLogit = sum;
    }

    let expSum = 0;
    for (let c = 0; c < NN_MOVE_CLASSES; c++) {
      const e = Math.exp(this.logits[c] - maxLogit);
      this.probs[c] = e;
      expSum += e;
    }
    const invSum = 1 / Math.max(1e-8, expSum);
    for (let c = 0; c < NN_MOVE_CLASSES; c++) {
      this.probs[c] *= invSum;
    }

    // 4. Continuous Displacement Regressor (tanh -> [-1, 1])
    for (let r = 0; r < NN_REG_DIM; r++) {
      let sum = this.b_reg.w[r];
      const row = r * NN_MLP_DIM;
      for (let j = 0; j < NN_MLP_DIM; j++) {
        sum += this.W_reg.w[row + j] * this.mAct[j];
      }
      this.regOut[r] = Math.tanh(sum);
    }
  }

  /**
   * Classifies the player's actual observed movement transition into one of the 5 tactical classes.
   */
  private classifyObservedMove(deltaYaw: number, speed: number, localForwardDot: number): NeuralMoveClass {
    if (speed < 0.35 && Math.abs(deltaYaw) < 0.22) return 4; // Freeze / Hesitate
    if (Math.abs(deltaYaw) > 1.35 || localForwardDot < -0.55) return 3; // 180° Spin / Retreat
    if (deltaYaw > 0.22) return 1; // Turn Left (positive yaw in Three.js Y-up)
    if (deltaYaw < -0.22) return 2; // Turn Right
    return 0; // Continue Forward
  }

  /**
   * ONLINE TRAINING + LIVE PREDICTION STEP:
   * 1. Evaluates the previous step's prediction against the player's ACTUAL move right now.
   * 2. Runs exact analytical Backpropagation + Adam weight update to learn the player's exact habits!
   * 3. Runs a fresh forward pass on the current state to predict the player's NEXT move & trajectory!
   */
  public stepAndTrain(
    sample: MotionFeatureSample,
    localDxActual: number,
    localDzActual: number,
    playerPos: THREE.Vector3,
    cellSize: number,
  ): PredictedTrajectory {
    const actualClass = this.classifyObservedMove(sample.deltaYaw, sample.speed, -localDzActual);
    if (actualClass === 1) this.turnLeftCount++;
    else if (actualClass === 2) this.turnRightCount++;

    // 1. Online Backpropagation on the previous prediction -> actual outcome!
    if (this.hasPrevSample) {
      // Re-run forward on (xPrev, hPrev2) so activations match exact pre-transition state
      this.forward(this.xPrev, this.hPrev2);

      // Measure live Top-1 prediction accuracy BEFORE weight update (true out-of-sample online metric!)
      let argMax: NeuralMoveClass = 0;
      let maxP = this.probs[0];
      for (let c = 1; c < NN_MOVE_CLASSES; c++) {
        if (this.probs[c] > maxP) {
          maxP = this.probs[c];
          argMax = c as NeuralMoveClass;
        }
      }
      const hit = argMax === actualClass ? 1 : 0;
      this.onlineAccuracyEma = this.onlineAccuracyEma * 0.94 + hit * 0.06;

      // Cross-Entropy Loss + Continuous Trajectory MSE Loss
      const ceLoss = -Math.log(Math.max(1e-6, this.probs[actualClass]));
      const targetDx = THREE.MathUtils.clamp(localDxActual / 3.2, -1, 1);
      const targetDz = THREE.MathUtils.clamp(localDzActual / 3.2, -1, 1);
      const errDx = this.regOut[0] - targetDx;
      const errDz = this.regOut[1] - targetDz;
      const mseLoss = 0.5 * (errDx * errDx + errDz * errDz);
      this.runningLossEma = this.runningLossEma * 0.94 + (ceLoss + mseLoss) * 0.06;

      // Zero gradients
      this.W_ih.zeroGrad();
      this.W_hh.zeroGrad();
      this.b_h.zeroGrad();
      this.W_hm.zeroGrad();
      this.b_m.zeroGrad();
      this.W_cls.zeroGrad();
      this.b_cls.zeroGrad();
      this.W_reg.zeroGrad();
      this.b_reg.zeroGrad();

      // dL / dLogits = probs - one_hot(actualClass)
      for (let c = 0; c < NN_MOVE_CLASSES; c++) {
        this.dLogits[c] = this.probs[c] - (c === actualClass ? 1 : 0);
      }

      // dL / dRegPre = (regOut - target) * (1 - regOut^2)
      const regWeight = 0.65;
      this.dReg[0] = regWeight * errDx * (1 - this.regOut[0] * this.regOut[0]);
      this.dReg[1] = regWeight * errDz * (1 - this.regOut[1] * this.regOut[1]);

      // Backprop through Classification & Regression heads into mAct
      this.dM.fill(0);
      for (let c = 0; c < NN_MOVE_CLASSES; c++) {
        const dl = this.dLogits[c];
        this.b_cls.grad[c] += dl;
        const row = c * NN_MLP_DIM;
        for (let j = 0; j < NN_MLP_DIM; j++) {
          this.W_cls.grad[row + j] += dl * this.mAct[j];
          this.dM[j] += dl * this.W_cls.w[row + j];
        }
      }
      for (let r = 0; r < NN_REG_DIM; r++) {
        const dr = this.dReg[r];
        this.b_reg.grad[r] += dr;
        const row = r * NN_MLP_DIM;
        for (let j = 0; j < NN_MLP_DIM; j++) {
          this.W_reg.grad[row + j] += dr * this.mAct[j];
          this.dM[j] += dr * this.W_reg.w[row + j];
        }
      }

      // Backprop through LeakyReLU MLP layer into recurrent hidden state hCur
      this.dH.fill(0);
      for (let i = 0; i < NN_MLP_DIM; i++) {
        const dPre = this.dM[i] * (this.mPre[i] > 0 ? 1 : 0.08);
        this.b_m.grad[i] += dPre;
        const row = i * NN_HIDDEN_DIM;
        for (let j = 0; j < NN_HIDDEN_DIM; j++) {
          this.W_hm.grad[row + j] += dPre * this.hCur[j];
          this.dH[j] += dPre * this.W_hm.w[row + j];
        }
      }

      // Backprop through Recurrent Tanh cell into W_ih, W_hh, b_h
      for (let i = 0; i < NN_HIDDEN_DIM; i++) {
        const dtanh = this.dH[i] * (1 - this.hCur[i] * this.hCur[i]);
        this.b_h.grad[i] += dtanh;
        const rowIn = i * NN_INPUT_DIM;
        for (let j = 0; j < NN_INPUT_DIM; j++) {
          this.W_ih.grad[rowIn + j] += dtanh * this.xPrev[j];
        }
        const rowH = i * NN_HIDDEN_DIM;
        for (let j = 0; j < NN_HIDDEN_DIM; j++) {
          this.W_hh.grad[rowH + j] += dtanh * this.hPrev2[j];
        }
      }

      // Adam optimizer parameter updates (fast online adaptation!)
      this.trainingSteps++;
      this.sessionSteps++;
      const lr = this.trainingSteps < 60 ? 0.016 : 0.009;
      this.W_ih.stepAdam(lr, this.trainingSteps);
      this.W_hh.stepAdam(lr, this.trainingSteps);
      this.b_h.stepAdam(lr, this.trainingSteps);
      this.W_hm.stepAdam(lr, this.trainingSteps);
      this.b_m.stepAdam(lr, this.trainingSteps);
      this.W_cls.stepAdam(lr, this.trainingSteps);
      this.b_cls.stepAdam(lr, this.trainingSteps);
      this.W_reg.stepAdam(lr, this.trainingSteps);
      this.b_reg.stepAdam(lr, this.trainingSteps);

      // Periodically persist learned neural weights
      this.saveCounter++;
      if (this.saveCounter >= 25) {
        this.saveCounter = 0;
        this.saveWeights();
      }
    }

    // 2. Encode current sample & advance recurrent state: hPrev2 <- hPrev <- hCur
    this.encodeSample(sample, this.xCur);
    this.hPrev2.set(this.hPrev);
    this.xPrev.set(this.xCur);
    this.forward(this.xCur, this.hPrev);
    this.hPrev.set(this.hCur);
    this.hasPrevSample = true;

    // 3. Extract top-1 next-move prediction & unroll 4 future waypoints in world space!
    let bestClass: NeuralMoveClass = 0;
    let bestProb = this.probs[0];
    for (let c = 1; c < NN_MOVE_CLASSES; c++) {
      if (this.probs[c] > bestProb) {
        bestProb = this.probs[c];
        bestClass = c as NeuralMoveClass;
      }
    }
    this.lastPredictedClass = bestClass;
    this.lastConfidence = bestProb;

    const futureWaypoints = this.rolloutFuturePath(
      playerPos,
      sample.yaw,
      bestClass,
      this.regOut[0] * 3.2,
      this.regOut[1] * 3.2,
    );
    const targetPt = futureWaypoints[Math.min(2, futureWaypoints.length - 1)] ?? {
      x: playerPos.x,
      z: playerPos.z,
    };

    return {
      predictedClass: bestClass,
      predictedLabel: MOVE_CLASS_NAMES[bestClass],
      probabilities: this.probs,
      confidence: bestProb,
      predLocalDx: this.regOut[0] * 3.2,
      predLocalDz: this.regOut[1] * 3.2,
      futureWaypoints,
      predictedCellX: Math.round(targetPt.x / cellSize),
      predictedCellZ: Math.round(targetPt.z / cellSize),
    };
  }

  private rolloutFuturePath(
    startPos: THREE.Vector3,
    startYaw: number,
    predClass: NeuralMoveClass,
    localDx: number,
    localDz: number,
  ): Array<{ x: number; z: number }> {
    const pts: Array<{ x: number; z: number }> = [];
    let curX = startPos.x;
    let curZ = startPos.z;
    let curYaw = startYaw;

    // Expected yaw rotation per step from neural classification
    const stepYaw =
      predClass === 1
        ? 0.48
        : predClass === 2
          ? -0.48
          : predClass === 3
            ? Math.PI * 0.5
            : 0;
    const baseStepDist = predClass === 4 ? 0.6 : Math.max(2.4, Math.hypot(localDx, localDz) + 1.4);

    for (let step = 0; step < 4; step++) {
      curYaw += step === 0 ? stepYaw : stepYaw * 0.35;
      const fx = -Math.sin(curYaw);
      const fz = -Math.cos(curYaw);
      const rx = Math.cos(curYaw);
      const rz = -Math.sin(curYaw);

      const driftRight = step === 0 ? localDx * 0.35 : 0;
      curX += fx * baseStepDist + rx * driftRight;
      curZ += fz * baseStepDist + rz * driftRight;
      pts.push({ x: curX, z: curZ });
    }
    return pts;
  }

  /**
   * ADVERSARIAL ON-THE-GO LEVEL SYNTHESIZER:
   * Feeds the player's learned recurrent neural embedding `hCur` + behavioral weights `Pw` +
   * unique innovation noise through the generative decoder layers (`W_gen1`, `W_gen2`) to
   * invent a brand-new, never-repeating 3D Liminal Level specifically tailored to disorient this player!
   */
  public synthesizeNewLevel(
    pw: PlayerActionWeights,
    avoidedBiome: BiomeType | null,
    comfortBiome: BiomeType | null,
  ): SynthesizedLevelBlueprint {
    this.synthesizedCount++;

    // Combine learned recurrent hidden state with live psychological tension & innovation jitter
    const seed = (Date.now() ^ (this.synthesizedCount * 2654435761) ^ (this.trainingSteps * 97531)) >>> 0;
    let s = seed || 1337;
    const nextRand = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    // Forward pass through Generative Decoder MLP (`hCur -> genHidden -> 10 latent genes`)
    for (let i = 0; i < NN_MLP_DIM; i++) {
      let sum = this.b_g1.w[i] + (nextRand() * 2 - 1) * 0.55;
      const row = i * NN_HIDDEN_DIM;
      for (let j = 0; j < NN_HIDDEN_DIM; j++) {
        // Inject current recurrent memory + Pw modulation so architecture counters the player!
        const hMod = this.hCur[j] + (j % 2 === 0 ? pw.compositePw : pw.turnBackParanoia) * 0.45;
        sum += this.W_gen1.w[row + j] * hMod;
      }
      this.genHidden[i] = sum > 0 ? sum : sum * 0.1;
    }

    for (let g = 0; g < NN_LATENT_DIM; g++) {
      let sum = this.b_g2.w[g] + (nextRand() * 2 - 1) * 0.65;
      const row = g * NN_MLP_DIM;
      for (let j = 0; j < NN_MLP_DIM; j++) {
        sum += this.W_gen2.w[row + j] * this.genHidden[j];
      }
      this.genGenes[g] = Math.tanh(sum); // [-1, 1]
    }

    // Also lightly perturb generative weights via Hebbian novelty reinforcement so no two levels ever converge!
    for (let i = 0; i < this.b_g2.size; i++) {
      this.b_g2.w[i] = THREE.MathUtils.clamp(this.b_g2.w[i] - this.genGenes[i] * 0.08, -1.2, 1.2);
    }

    // Decode 10 continuous neural genes into rich architectural DNA!
    const g01 = (idx: number) => (this.genGenes[idx] + 1) * 0.5;

    const topologies: SynthesizedTopology[] = [
      'hyper_maze',
      'impossible_atrium',
      'mirror_corridor',
      'megalith_hall',
      'tilted_domestic',
      'flooded_archive',
    ];
    // Counter player tendencies: sprinters get tighter hyper-mazes/mirror corridors; freezers get megalith/atrium voids!
    let topoIdx = Math.floor(g01(0) * topologies.length) % topologies.length;
    if (pw.sprintBias > 0.6 && nextRand() < 0.55) topoIdx = nextRand() < 0.5 ? 0 : 2;
    else if (pw.stillnessFreeze > 0.5 && nextRand() < 0.55) topoIdx = nextRand() < 0.5 ? 1 : 3;
    const topology = topologies[topoIdx];

    // Ceiling height tailored by neural gene 1 + topology scale (2.55m claustrophobic .. 13.5m megalophobic!)
    const ceilingHeight =
      topology === 'impossible_atrium' || topology === 'megalith_hall'
        ? 7.2 + g01(1) * 6.2
        : topology === 'tilted_domestic'
          ? 2.6 + g01(1) * 1.1
          : topology === 'mirror_corridor'
            ? 2.75 + g01(1) * 1.6
            : 3.1 + g01(1) * 4.2;

    // Corridor openness gene 2
    const openness =
      topology === 'impossible_atrium' || topology === 'megalith_hall'
        ? 0.78 + g01(2) * 0.16
        : topology === 'mirror_corridor'
          ? 0.34 + g01(2) * 0.22
          : 0.44 + g01(2) * 0.38;

    // Curated liminal atmospheric color harmonics from neural genes 3, 4, 5 (always moody, never neon rainbow slop!)
    const hueBase = g01(3); // 0..1
    const wallHsl: [number, number, number] = [
      hueBase,
      0.12 + g01(4) * 0.32,
      0.24 + g01(5) * 0.28,
    ];
    const floorHsl: [number, number, number] = [
      (hueBase + 0.08 + g01(6) * 0.42) % 1,
      0.1 + g01(5) * 0.28,
      0.14 + g01(4) * 0.18,
    ];
    const accentHsl: [number, number, number] = [
      (hueBase + 0.5) % 1,
      0.42 + g01(7) * 0.36,
      0.42 + g01(6) * 0.2,
    ];

    const lightColor = new THREE.Color().setHSL(
      (hueBase + (g01(7) > 0.5 ? 0.06 : 0.48)) % 1,
      0.28 + g01(8) * 0.32,
      0.72,
    );
    const fogColor = new THREE.Color().setHSL(
      wallHsl[0],
      Math.min(0.45, wallHsl[1] + 0.08),
      0.045 + g01(5) * 0.04,
    );

    const wallPatterns: SynthesizedLevelBlueprint['wallPattern'][] = [
      'vertical_stripe',
      'tile_grid',
      'stained_concrete',
      'checker_optical',
      'wood_slats',
      'brutalist_rib',
    ];
    const floorPatterns: SynthesizedLevelBlueprint['floorPattern'][] = [
      'checker_optical',
      'wet_slate',
      'deep_carpet',
      'terrazzo_void',
      'mirror_tile',
    ];
    const propThemes: SynthesizedLevelBlueprint['propTheme'][] = [
      'floating_doors',
      'inverted_chairs',
      'monolith_pillars',
      'watching_mannequins',
      'endless_desks',
      'plush_effigies',
    ];

    const wallPattern = wallPatterns[Math.floor(g01(6) * wallPatterns.length) % wallPatterns.length];
    const floorPattern = floorPatterns[Math.floor(g01(7) * floorPatterns.length) % floorPatterns.length];
    const propTheme = propThemes[Math.floor(g01(8) * propThemes.length) % propThemes.length];

    // High disorientation factor scales up as the neural net trains more on this player!
    const disorientationFactor = THREE.MathUtils.clamp(
      0.45 + g01(9) * 0.35 + Math.min(0.2, this.onlineAccuracyEma * 0.25),
      0.42,
      0.98,
    );

    const prefix = LEVEL_PREFIXES[this.synthesizedCount % LEVEL_PREFIXES.length];
    const codeNum = (seed % 89) + 10;
    const adjs = LEVEL_ADJECTIVES[topology];
    const nouns = LEVEL_NOUNS[topology];
    const name = `${prefix}-${codeNum} · ${adjs[seed % adjs.length]} ${nouns[(seed >>> 4) % nouns.length]}`;

    const hasWater = topology === 'flooded_archive' || (g01(9) > 0.78 && topology !== 'tilted_domestic');
    const fogDensity =
      pw.flashlightReliance > 0.72
        ? 0.036 + g01(8) * 0.018 // Punish flashlight reliance with thick oppressive fog
        : 0.022 + g01(8) * 0.018;

    return {
      id: `nn_${seed.toString(16)}_${this.synthesizedCount}`,
      seed,
      generationIndex: this.synthesizedCount,
      name,
      shortName: `${prefix}-${codeNum}`,
      topology,
      ceilingHeight: Number(ceilingHeight.toFixed(2)),
      openness,
      wallPattern,
      floorPattern,
      wallHsl,
      floorHsl,
      accentHsl,
      lightColorHex: lightColor.getHex(),
      fogColorHex: fogColor.getHex(),
      fogDensity,
      flickerChaos: 0.22 + g01(9) * 0.65,
      disorientationFactor,
      hasWater,
      propTheme,
      counterTargetBiome: avoidedBiome ?? comfortBiome ?? 'house',
      preferredTurnCounter: this.turnLeftCount > this.turnRightCount ? 'left' : 'right',
    };
  }

  public getSnapshot(): NeuralPredictionSnapshot {
    return {
      trainingSteps: this.trainingSteps,
      onlineAccuracyPct: Math.round(this.onlineAccuracyEma * 100),
      runningLoss: Number(this.runningLossEma.toFixed(2)),
      predictedMoveLabel: MOVE_CLASS_NAMES[this.lastPredictedClass],
      confidencePct: Math.round(this.lastConfidence * 100),
      synthesizedLevelsCount: this.synthesizedCount,
      dominantTurnHabit:
        this.turnLeftCount > this.turnRightCount * 1.18
          ? 'LEFT'
          : this.turnRightCount > this.turnLeftCount * 1.18
            ? 'RIGHT'
            : 'BALANCED',
    };
  }

  public getLiveActivations(): {
    inputs: number[];
    hidden: number[];
    mlp: number[];
    probs: number[];
  } {
    return {
      inputs: Array.from(this.xCur),
      hidden: Array.from(this.hCur),
      mlp: Array.from(this.mAct),
      probs: Array.from(this.probs),
    };
  }

  public saveWeights(): void {
    try {
      const pack = (t: AdamTensor) => Array.from(t.w, (v) => Math.round(v * 10000) / 10000);
      const data = {
        v: 1,
        steps: this.trainingSteps,
        acc: this.onlineAccuracyEma,
        loss: this.runningLossEma,
        syn: this.synthesizedCount,
        tl: this.turnLeftCount,
        tr: this.turnRightCount,
        W_ih: pack(this.W_ih),
        W_hh: pack(this.W_hh),
        b_h: pack(this.b_h),
        W_hm: pack(this.W_hm),
        b_m: pack(this.b_m),
        W_cls: pack(this.W_cls),
        b_cls: pack(this.b_cls),
        W_reg: pack(this.W_reg),
        b_reg: pack(this.b_reg),
        W_gen1: pack(this.W_gen1),
        b_g1: pack(this.b_g1),
        W_gen2: pack(this.W_gen2),
        b_g2: pack(this.b_g2),
      };
      window.localStorage.setItem(NN_STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors
    }
  }

  private loadWeights(): void {
    try {
      const raw = window.localStorage.getItem(NN_STORAGE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as Record<string, unknown>;
      if (d.v !== 1) return;

      const loadInto = (tensor: AdamTensor, key: string) => {
        const arr = d[key];
        if (Array.isArray(arr) && arr.length === tensor.size) {
          for (let i = 0; i < tensor.size; i++) {
            const val = Number(arr[i]);
            if (Number.isFinite(val)) tensor.w[i] = val;
          }
        }
      };

      loadInto(this.W_ih, 'W_ih');
      loadInto(this.W_hh, 'W_hh');
      loadInto(this.b_h, 'b_h');
      loadInto(this.W_hm, 'W_hm');
      loadInto(this.b_m, 'b_m');
      loadInto(this.W_cls, 'W_cls');
      loadInto(this.b_cls, 'b_cls');
      loadInto(this.W_reg, 'W_reg');
      loadInto(this.b_reg, 'b_reg');
      loadInto(this.W_gen1, 'W_gen1');
      loadInto(this.b_g1, 'b_g1');
      loadInto(this.W_gen2, 'W_gen2');
      loadInto(this.b_g2, 'b_g2');

      if (typeof d.steps === 'number') this.trainingSteps = d.steps;
      if (typeof d.acc === 'number') this.onlineAccuracyEma = d.acc;
      if (typeof d.loss === 'number') this.runningLossEma = d.loss;
      if (typeof d.syn === 'number') this.synthesizedCount = d.syn;
      if (typeof d.tl === 'number') this.turnLeftCount = Math.max(1, d.tl);
      if (typeof d.tr === 'number') this.turnRightCount = Math.max(1, d.tr);
    } catch {
      // Corrupt or unavailable storage — start fresh
    }
  }
}
