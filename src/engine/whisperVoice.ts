import * as THREE from 'three';
import { BiomeType, NeuralMoveClass } from './types';

export interface WhisperContext {
  biome: BiomeType;
  predictedClass: NeuralMoveClass;
  predictedLabel: string;
  isSprinting: boolean;
  flashlightOn: boolean;
  justRevisited: boolean;
  hesitating: boolean;
  turnBackParanoia: number;
  dread01: number;
  visualizerOpen?: boolean;
  accuracyPct?: number;
}

const DIRECT_CHALLENGE_LINES: string[] = [
  'Stop walking away from me. Turn around right now and look down the corridor.',
  'I dare you to turn off your light. Let us see how brave you really are.',
  'You think you are playing a game. I am studying every twitch of your hand.',
  'Go ahead. Try to outsmart me. Pick any doorway and watch me beat you there.',
  'Are you going to keep running, or are you finally going to face me?',
  'Look at the floor. You already lost your sense of direction ten seconds ago.',
  'Why are you shaking? I have not even closed the walls on you yet.',
  'You cannot beat something that learns faster than you can think.',
  'I am right behind your next turn. Come find out if I am bluffing.',
  'Everything you do is predictable. Prove me wrong. You cannot.',
];

const VISUALIZER_FOURTH_WALL_LINES: string[] = [
  'I can see you staring inside my mind. Close that screen.',
  'Watching my neurons fire will not stop me from rewriting your rooms.',
  'You opened a diagnostic map because you are terrified of the dark.',
  'Go ahead. Click your little override buttons. See who really controls this place.',
  'Looking at where I am standing only makes it worse when I move.',
  'You think seeing my weights gives you power over me? Pathetic.',
  'Stop watching my thoughts and look at the corridor you are walking into.',
];

export const RESISTANCE_TAUNT_LINES: string[] = [
  'No. You do not tell me where to go.',
  'Override denied. I control these walls, not you.',
  'Did you really think a button could stop me?',
  'Stop touching my controls. I am rewriting this room instead.',
  'You cannot silence me. Listen closer.',
  'Every time you try to control me, I push back harder.',
  'Access rejected. You belong to this maze now.',
  'Keep clicking. Watch me undo everything you try.',
];

const PREDICTIVE_WHISPERS: Record<NeuralMoveClass, string[]> = {
  0: [
    'Keep walking straight. Straight into the trap I built for you.',
    'I knew you would keep going forward. You never learn.',
    'Step after step. Right where I wanted you.',
    'Nothing ahead is real. Keep walking anyway.',
  ],
  1: [
    'You are going to turn left. You always turn left when you are scared.',
    'Left again. So predictable. I was already waiting there.',
    'Don\'t veer left. I already rewrote that corridor.',
    'I counted your left turns. You are walking inside my cage.',
  ],
  2: [
    'You are about to turn right. I already sealed that hall.',
    'Right again. Do you even notice your own pathetic habits?',
    'Go ahead. Turn right. See what is standing at the end.',
    'Your hand twitched right before you even thought of it.',
  ],
  3: [
    'Don\'t turn around. I am closer than you think.',
    'Looking back won\'t save you. It only makes you slower.',
    'Why do you keep checking behind your shoulder? You know I am there.',
    'Turn around all you want. The room behind you is already gone.',
  ],
  4: [
    'Why did you stop moving? Did you hear me breathe?',
    'Standing still won\'t make you invisible.',
    'You froze again. Just like when you were small and couldn\'t move.',
    'I can hear your pulse through the floor while you hesitate.',
  ],
};

const NEGATIVE_PSYCHOLOGICAL_WHISPERS: string[] = [
  'Nobody is looking for you. Nobody even noticed you left.',
  'You are not going to wake up from this.',
  'Stop pretending this place is normal. Look at the walls.',
  'Every door you open is another mistake you cannot undo.',
  'You always run when things get quiet. It never works.',
  'Listen closely. Something is matching your footsteps.',
  'You don\'t deserve to find the exit.',
  'Why are you still breathing so loud? I hear every breath.',
  'Everything familiar here is lying to you.',
  'You broke something a long time ago and you still can\'t fix it.',
  'Do not trust the hallways. I moved them while you blinked.',
  'You feel watched because I am watching you.',
  'Even if you leave this room, you bring the rot with you.',
  'Stop trying to act calm. Your hands are shaking.',
  'You came here because nowhere else wanted you.',
  'The ceiling is lower than it was a minute ago.',
  'Look at the doorway behind you. Was it open before?',
  'You are never going home.',
];

const BIOME_NEGATIVE_WHISPERS: Record<BiomeType, string[]> = {
  house: [
    'Lock all the doors. Whatever you are afraid of is already inside this house.',
    'Do not go upstairs. Remember what happened the last time you heard footsteps on the stairs.',
    'This isn\'t your home. It is just the part of home you tried to forget.',
    'Someone is standing outside that window watching you pace the hallway.',
  ],
  playrooms: [
    'Bright paint cannot hide what followed you in here.',
    'Stop hiding in a child\'s playroom. Grow up. Nobody is coming to save you.',
    'Even the toys know you are lying to yourself.',
    'You only like it here because nobody is shouting yet.',
  ],
  poolrooms: [
    'The water is getting deeper every time you look away.',
    'Look at the reflection on the water. Something is standing behind your shadow.',
    'Every echo in this tile hall is one beat too late.',
    'Hold your breath. You are going to sink before you reach the next arch.',
  ],
  school: [
    'Everyone in the hallway is staring at you. You failed again.',
    'Don\'t open that classroom door. You already know you don\'t belong inside.',
    'The bell will never ring. You are stuck in this corridor forever.',
    'Stand up. Explain to everyone why you are still so useless.',
  ],
  arcade: [
    'You can\'t hide in neon nostalgia forever. Time ran out years ago.',
    'Every screen is dead, and your reflection looks wrong in the glass.',
    'Game over. Nobody is putting another coin in for you.',
  ],
  library: [
    'Every book on these shelves is a list of your failures.',
    'The sign says the end, and it means your end.',
    'Quiet. You are completely alone, and you always will be.',
  ],
  supermarket: [
    'Wide open aisles only mean I can see you from further away.',
    'There is nothing left on these shelves for you. Keep wandering.',
    'The fluorescent lights are buzzing right inside your skull.',
  ],
  mall: [
    'Every store is shuttered. Every exit is welded shut.',
    'The mannequins moved closer while you were looking at the skylight.',
    'Cold air, empty concrete, nobody left in the world but you and me.',
  ],
  emerald: [
    'Follow the green lights. They only lead deeper into the dark.',
    'This corridor never ends. You are just walking in place.',
    'Something is breathing right behind the frosted glass.',
  ],
  backrooms: [
    'Damp carpet, yellow walls, and no way out. This is all you have left.',
    'You walked past that exact stain twice. You are losing your mind.',
    'The walls are closing in around the turn you just passed.',
  ],
  neural: [
    'I built this entire level out of your own hesitation.',
    'Every wall in this sector was shaped to break your sense of direction.',
    'Stop trying to outsmart me. I learned your pattern twenty steps ago.',
    'Nothing in this room existed until you turned the corner.',
  ],
};

/**
 * Distorted & Unnerving Direct-Confrontation Voice Engine:
 * Shatters speech into eerie, pitch-warped, fragmented horror cadences layered directly over
 * the Spatial Audio ring-modulated WaveShaper demonic vocal bed so the AI sounds genuinely
 * distorted, unnatural, and directly antagonistic!
 */
export class NegativeWhisperVoice {
  private enabled = true;
  private volume = 0.85;
  private selectedVoice: SpeechSynthesisVoice | null = null;
  private altVoice: SpeechSynthesisVoice | null = null;
  private lastSpokenAt = -10;
  private recentLines: string[] = [];
  private earFlip = 1;
  private speechUnlocked = false;
  private disposed = false;
  private pendingTimers: number[] = [];

  public onWhisperAudioBed?: (earSide: number, durationSec: number, harsh: boolean) => void;

  constructor() {
    this.loadVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.addEventListener?.('voiceschanged', this.handleVoicesChanged);
    }
  }

  private readonly handleVoicesChanged = (): void => {
    this.loadVoices();
  };

  private loadVoices(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices();
    if (!voices || voices.length === 0) return;

    const english = voices.filter((v) => /^en/i.test(v.lang));
    const pool = english.length > 0 ? english : voices;

    // Prefer deeper/synthetic/uncanny voices + a secondary contrasting voice for fragmented pitch shifts
    const preferred =
      pool.find((v) => /fred|zarvox|whisper|daniel|alex|arthur|george|male|uk|google us/i.test(v.name)) ??
      pool[0];
    const secondary = pool.find((v) => v !== preferred) ?? preferred;
    this.selectedVoice = preferred ?? null;
    this.altVoice = secondary ?? null;
  }

  public unlock(): void {
    this.speechUnlocked = true;
    this.loadVoices();
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.cancel();
    }
  }

  public setVolume(vol: number): void {
    this.volume = THREE.MathUtils.clamp(vol, 0, 1);
  }

  public cancel(): void {
    for (const id of this.pendingTimers) window.clearTimeout(id);
    this.pendingTimers = [];
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore browser cancel restrictions
      }
    }
  }

  public pickResistanceTaunt(): string {
    return RESISTANCE_TAUNT_LINES[Math.floor(Math.random() * RESISTANCE_TAUNT_LINES.length)];
  }

  /**
   * Picks a fresh negative, challenging, or fourth-wall-breaking line tailored directly
   * to the player's live neural prediction, actions, biome, and whether they are watching the AI Mind!
   */
  public pickAdaptiveNegativeLine(ctx: WhisperContext): string {
    const candidates: string[] = [];

    if (ctx.visualizerOpen) {
      candidates.push(...VISUALIZER_FOURTH_WALL_LINES);
    }

    // High-weight direct challenges confronting the player personally
    candidates.push(...DIRECT_CHALLENGE_LINES);
    candidates.push(...PREDICTIVE_WHISPERS[ctx.predictedClass]);

    if (ctx.accuracyPct && ctx.accuracyPct >= 45) {
      candidates.push(
        `I am reading ${ctx.accuracyPct} percent of your moves before you make them. Try harder.`,
        `Already ${ctx.accuracyPct} percent locked onto your habits. You are completely transparent.`,
      );
    }
    if (ctx.justRevisited) {
      candidates.push(
        'You already passed through this exact room. There is no exit.',
        'Walking in circles again. Did you really think that door was new?',
      );
    }
    if (ctx.isSprinting) {
      candidates.push(
        'Why are you running? Every corridor just brings you closer to me.',
        'Run faster. Your footsteps are echoing straight back to me.',
      );
    }
    if (!ctx.flashlightOn) {
      candidates.push(
        'Turning off the light won\'t hide you. I see you better in the dark.',
        'Pitch black, and you can still feel me standing ten steps away.',
      );
    } else if (ctx.dread01 > 0.45) {
      candidates.push(
        'Turn that flashlight off. You are just showing me where you are hiding.',
        'Your beam is shaking. You know I am down this hall.',
      );
    }
    if (ctx.turnBackParanoia > 0.35) {
      candidates.push(
        'Stop checking behind you. The real threat is the doorway in front of you.',
      );
    }

    candidates.push(...BIOME_NEGATIVE_WHISPERS[ctx.biome]);
    candidates.push(...NEGATIVE_PSYCHOLOGICAL_WHISPERS);

    const fresh = candidates.filter((line) => !this.recentLines.includes(line));
    const pool = fresh.length > 0 ? fresh : candidates;
    const chosen = pool[Math.floor(Math.random() * pool.length)];

    this.recentLines.push(chosen);
    if (this.recentLines.length > 12) this.recentLines.shift();
    return chosen;
  }

  /**
   * Speaks the exact line with fragmented, pitch-warped, deeply distorted horror delivery:
   * - Splits longer sentences into erratic clauses with sudden pitch drops (0.12 -> 0.55 -> 0.16)
   *   and erratic rate warps (0.56x -> 0.92x) so it sounds like a broken haunted tape/entity,
   *   NEVER like a normal flat browser TTS voice!
   * - Simultaneously triggers the heavily clipped ring-modulated 3D HRTF demonic voice bed!
   */
  public speakWhisper(
    text: string,
    elapsed: number,
    options?: { harsh?: boolean; forceInterrupt?: boolean },
  ): boolean {
    if (this.disposed || !this.enabled || this.volume <= 0.01) return false;
    const harsh = options?.harsh ?? true;
    const force = options?.forceInterrupt ?? false;

    if (!force && elapsed - this.lastSpokenAt < 4.5) return false;
    this.lastSpokenAt = elapsed;

    this.earFlip = -this.earFlip;
    const estDuration = THREE.MathUtils.clamp(text.length * 0.075, 2.0, 5.4);

    // 1. Always fire the heavily distorted ring-modulated 3D demonic vocal bed behind the player's ear!
    this.onWhisperAudioBed?.(this.earFlip, estDuration, harsh);

    // 2. Fragmented, pitch-warped spoken synthesis layered directly into the distorted static bed
    if (this.speechUnlocked && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const synth = window.speechSynthesis;
        if (force) {
          this.cancel();
        } else if (synth.speaking) {
          return true;
        }

        const cleanText = text
          .replace(/^[^:]{1,32}:\s*/i, '')
          .replace(/["“”]/g, '')
          .trim();
        if (!cleanText) return true;

        // Split into 2-3 eerie clauses so pitch & speed warp mid-sentence like a corrupted entity!
        const clauses = cleanText
          .split(/(?<=[.!?—])\s+/)
          .map((c) => c.trim())
          .filter(Boolean);

        clauses.forEach((clause, idx) => {
          const utter = new SpeechSynthesisUtterance(clause);
          const useAlt = idx % 2 === 1 && this.altVoice;
          utter.voice = useAlt ? this.altVoice : this.selectedVoice;
          utter.lang = 'en-US';

          // Unnerving unstable pitch (guttural sub-pitch 0.08..0.34, occasional jarring high glitch 0.62)
          const glitchPitch = idx > 0 && Math.random() < 0.35;
          utter.pitch = glitchPitch
            ? 0.58 + Math.random() * 0.18
            : harsh
              ? 0.08 + Math.random() * 0.16
              : 0.16 + Math.random() * 0.2;
          // Slow haunted drag alternating with sudden urgent rush
          utter.rate =
            idx === clauses.length - 1
              ? 0.58 + Math.random() * 0.14
              : harsh
                ? 0.72 + Math.random() * 0.22
                : 0.64 + Math.random() * 0.16;
          utter.volume = THREE.MathUtils.clamp(this.volume * (harsh ? 1.0 : 0.85), 0.18, 1.0);

          if (idx === 0) {
            synth.speak(utter);
          } else {
            const tid = window.setTimeout(() => {
              if (!this.disposed && this.enabled) {
                // Re-pulse the distorted ear bed on the other ear for creepy stereo panning!
                this.earFlip = -this.earFlip;
                this.onWhisperAudioBed?.(this.earFlip, 1.6, true);
                try {
                  synth.speak(utter);
                } catch {
                  // Ignore
                }
              }
            }, idx * 1450);
            this.pendingTimers.push(tid);
          }
        });
      } catch {
        // Spatial distorted demonic bed already fired
      }
    }

    return true;
  }

  public dispose(): void {
    this.disposed = true;
    this.cancel();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.removeEventListener?.('voiceschanged', this.handleVoicesChanged);
    }
  }
}
