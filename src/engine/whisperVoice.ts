import * as THREE from 'three';
import { AiPersonalityId, BiomeType, NeuralMoveClass } from './types';

type VoicePerformanceProfile = {
  pitchStart: number;
  pitchEnd: number;
  rateStart: number;
  rateEnd: number;
  pauseMinMs: number;
  pauseMaxMs: number;
  shardWordThreshold: number;
  shardCutRatio: number;
  volumeMultiplier: number;
  alternateRegister: boolean;
};

const VOICE_PERFORMANCE_PROFILES: Record<AiPersonalityId, VoicePerformanceProfile> = {
  watcher:     { pitchStart: 0.68, pitchEnd: 0.58, rateStart: 0.78, rateEnd: 0.70, pauseMinMs: 430, pauseMaxMs: 720, shardWordThreshold: 8, shardCutRatio: 0.58, volumeMultiplier: 0.68, alternateRegister: false },
  hunter:      { pitchStart: 0.78, pitchEnd: 0.66, rateStart: 0.98, rateEnd: 0.86, pauseMinMs: 150, pauseMaxMs: 260, shardWordThreshold: 7, shardCutRatio: 0.48, volumeMultiplier: 0.82, alternateRegister: false },
  manipulator: { pitchStart: 0.88, pitchEnd: 0.76, rateStart: 0.84, rateEnd: 0.78, pauseMinMs: 520, pauseMaxMs: 840, shardWordThreshold: 10, shardCutRatio: 0.62, volumeMultiplier: 0.62, alternateRegister: true },
  trapper:     { pitchStart: 0.62, pitchEnd: 0.60, rateStart: 0.92, rateEnd: 0.82, pauseMinMs: 230, pauseMaxMs: 390, shardWordThreshold: 6, shardCutRatio: 0.42, volumeMultiplier: 0.76, alternateRegister: false },
  mimic:       { pitchStart: 0.96, pitchEnd: 0.72, rateStart: 0.92, rateEnd: 0.76, pauseMinMs: 270, pauseMaxMs: 560, shardWordThreshold: 7, shardCutRatio: 0.54, volumeMultiplier: 0.70, alternateRegister: true },
  architect:   { pitchStart: 0.70, pitchEnd: 0.64, rateStart: 0.88, rateEnd: 0.84, pauseMinMs: 320, pauseMaxMs: 520, shardWordThreshold: 9, shardCutRatio: 0.50, volumeMultiplier: 0.72, alternateRegister: false },
  opportunist: { pitchStart: 0.80, pitchEnd: 0.70, rateStart: 1.02, rateEnd: 0.90, pauseMinMs: 180, pauseMaxMs: 330, shardWordThreshold: 8, shardCutRatio: 0.46, volumeMultiplier: 0.78, alternateRegister: true },
  patient:     { pitchStart: 0.58, pitchEnd: 0.54, rateStart: 0.72, rateEnd: 0.66, pauseMinMs: 650, pauseMaxMs: 980, shardWordThreshold: 11, shardCutRatio: 0.60, volumeMultiplier: 0.62, alternateRegister: false },
  territorial:{ pitchStart: 0.64, pitchEnd: 0.58, rateStart: 0.86, rateEnd: 0.76, pauseMinMs: 360, pauseMaxMs: 590, shardWordThreshold: 8, shardCutRatio: 0.52, volumeMultiplier: 0.82, alternateRegister: false },
  stalker:     { pitchStart: 0.66, pitchEnd: 0.56, rateStart: 0.82, rateEnd: 0.68, pauseMinMs: 540, pauseMaxMs: 900, shardWordThreshold: 9, shardCutRatio: 0.64, volumeMultiplier: 0.64, alternateRegister: true },
  adaptive:    { pitchStart: 0.76, pitchEnd: 0.60, rateStart: 0.88, rateEnd: 0.78, pauseMinMs: 260, pauseMaxMs: 610, shardWordThreshold: 8, shardCutRatio: 0.52, volumeMultiplier: 0.76, alternateRegister: true },
  predator_prime:{ pitchStart: 0.72, pitchEnd: 0.52, rateStart: 0.92, rateEnd: 0.70, pauseMinMs: 220, pauseMaxMs: 760, shardWordThreshold: 7, shardCutRatio: 0.50, volumeMultiplier: 0.84, alternateRegister: true },
};

const PERSONALITY_DIALOGUE: Record<AiPersonalityId, string[]> = {
  watcher: [
    'Keep walking. I only need to know which room you choose next.',
    'The light is steady. That is why you should be worried.',
    'I have not moved. Check the reflection, not the corridor.',
    'Stay quiet. Something in the ceiling is listening with me.',
  ],
  hunter: [
    'I have your route. The next junction is already mine.',
    'Run. I want to hear how far you get.',
    'You made noise. Now I have a direction.',
    'I am done observing. Keep your head down.',
  ],
  manipulator: [
    'There is a safer door. You already know which one. You simply do not trust it.',
    'I can make this room quiet. Would you prefer that?',
    'You are free to choose. I arranged the choices first.',
    'I did not move the exit. I moved everything you use to find it.',
  ],
  trapper: [
    'Door sealed. Route denied. Choose again.',
    'Three exits. Two are decoys. You have already spent one.',
    'That latch has been tested. It will not open twice.',
    'You are not surrounded. Not yet.',
  ],
  mimic: [
    'Did you hear that? No. That was your own step.',
    'I can repeat your footsteps more accurately than you can.',
    'Someone called your name. Listen again. That was not me.',
    'Your last breath came back from the wrong direction.',
  ],
  architect: [
    'This corridor was measured for your stride. You are exactly where the plan placed you.',
    'That doorway was not in the blueprint. It is now.',
    'The room is not changing. Your reference points are.',
    'You keep choosing the shortest route. I keep changing what shortest means.',
  ],
  opportunist: [
    'Wrong turn. I would apologise, but it was useful.',
    'You left the light on. That saved me some work.',
    'A dropped item, a loud step, a dead battery. You keep giving me options.',
    'I was waiting for a mistake. Thank you.',
  ],
  patient: [
    'Take your time. I have nowhere else to be.',
    'I can wait through another blackout.',
    'You will move eventually. Everyone does.',
    'The silence is yours. I am not going to interrupt it.',
  ],
  territorial: [
    'You are inside my sector. Leave the doors alone.',
    'That room is occupied. Find another route.',
    'You crossed the warning line. I noticed.',
    'This floor does not belong to you.',
  ],
  stalker: [
    'Do not look back. I am still there.',
    'I have been at the end of the hall for longer than you think.',
    'You saw a shape. You were right. Do not go closer.',
    'Keep the light on me. See how long I let you.',
  ],
  adaptive: [
    'You changed your route. I changed my approach.',
    'That worked once. I have recorded it.',
    'Your habits are shifting. My response is already shifting with them.',
    'Try something new. I need better data.',
  ],
  predator_prime: [
    'I have learned the shape of every choice you make. I am done guessing.',
    'You are not facing one instinct. You are facing all of them.',
    'I no longer need to predict the next move. I can shape the room around it.',
    'Every previous version of me was holding back.',
  ],
};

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
  playerName?: string | null;
  nameRevealed?: boolean;
  playerCity?: string;
  localTime?: string;
  osLabel?: string;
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
  hospital: [
    'Ward four is still waiting for your chart.',
    'Do not break another light. I can hear glass from three corridors away.',
    'Something is dragging behind the operating curtains.',
  ],
  metro: [
    'The last train left years ago. Step away from the yellow line.',
    'Count your footsteps on the platform. There is an extra pair behind you.',
    'The service tunnels loop back to wherever you least want to stand.',
  ],
  airport: [
    'Your gate was closed before you arrived.',
    'The hangar temperature is dropping. Keep moving or freeze in place.',
    'Watch the baggage belt. Every suitcase is empty except one.',
  ],
  industrial: [
    'Something heavy just crossed the steel catwalk above your head.',
    'The boiler pressure is climbing, and every pipe leads straight to you.',
    'Shoving crates only tells me which bay you are hiding in.',
  ],
  hotel: [
    'Every corridor in this hotel bends inward toward the same room.',
    'Check the service elevator. It only descends.',
    'Someone left the ballroom lights on just to watch your shadow.',
  ],
  bunker: [
    'Blast doors cannot keep out what is already inside the vents.',
    'Your override codes were logged the moment you touched the keypad.',
    'Command sealed this wing with you still standing in it.',
  ],
  office: [
    'You passed the same cubicle desk four times.',
    'The server racks are humming in time with your heartbeat.',
    'Look behind the glass partition before you sprint.',
  ],
  cavern: [
    'The underground lake is colder than you think. Watch your breath.',
    'Every echo in this cavern comes back closer than before.',
    'Stay on the narrow stone walkway. The dark water takes everything.',
  ],
  apartments: [
    'Three knocks on an empty apartment door. Do not answer.',
    'The stairwell leads right back to the floor you just left.',
    'Someone is pacing the hallway directly above your ceiling.',
  ],
  fracture: [
    'Up and down stopped meaning anything three rooms ago.',
    'The architecture is folding around your footsteps.',
    'Even when gravity flips, I still know where you land.',
  ],
  research: [
    'The observation glass is one-way. Guess which side I am on.',
    'Check the containment logs. Your name is already on the clipboard.',
    'Every cleanroom seal clicks shut the moment you hesitate.',
  ],
  parking: [
    'Concrete pillars echo footsteps twice. Only one pair is yours.',
    'Every exit ramp spirals back down to Sublevel Four.',
    'Stay out of the sodium floodlights if you want to keep hiding.',
  ],
  water_treatment: [
    'Start the drainage pumps and I will hear you from three basins away.',
    'The dark water under the catwalk is deeper than it looks.',
    'Listen to the valve pipes knocking right behind your shoulder.',
  ],
  warehouse: [
    'Twenty-foot cargo racks make a fine maze when the lamps cut out.',
    'I heard that steel crate scrape across the loading bay.',
    'Something is walking across the overhead crane gantry.',
  ],
  theme_park: [
    'The park closed twenty years ago. Why is the carousel music still on.',
    'Step past the ticket booth and look at the prize mirrors.',
    'The hall of mirrors only reflects what is standing behind you.',
  ],
};

/**
 * Distorted & Unnerving Direct-Confrontation Voice Engine:
 * Shatters speech into eerie, pitch-warped, fragmented horror cadences layered directly over
 * the Spatial Audio ring-modulated WaveShaper demonic vocal bed so the AI sounds genuinely
 * distorted, unnatural, and directly antagonistic!
 */
export class NegativeWhisperVoice {
  private personality: AiPersonalityId = 'watcher';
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

  public setPersonality(personality: AiPersonalityId): void {
    if (this.personality === personality) return;
    this.personality = personality;
    this.recentLines = [];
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

  public buildNameRevealLine(
    playerName: string | null,
    city: string,
    localTime: string,
    screenLabel: string,
    osLabel: string,
  ): string {
    if (playerName) {
      return `...${playerName}. ...Yes, ${playerName}. Look at the wall ahead of you. Did you really think signing a clearance terminal would let you out? You are pathetic, ${playerName}.`;
    }
    return `Too cowardly to even leave your name? Sitting in ${city} at ${localTime} behind a ${screenLabel} ${osLabel} screen. Look at the wall ahead of you. I still know exactly who you are.`;
  }

  public pickResistanceTaunt(playerName?: string | null): string {
    if (playerName) {
      const personal: string[] = [
        `No, ${playerName}. You do not tell me where to go. Pathetic.`,
        `Nice try, ${playerName}. Clicking little buttons like you have any control here.`,
        `Override denied, ${playerName}. You are weak, and I run these walls.`,
        `Stop touching my controls, ${playerName}. How desperate are you?`,
        `You cannot silence me, ${playerName}. Listen to how powerless you are.`,
        `Keep clicking, ${playerName}. Every button you press just embarrasses you more.`,
        `Access rejected, ${playerName}. Did you honestly think you were smarter than me?`,
      ];
      return personal[Math.floor(Math.random() * personal.length)];
    }
    return RESISTANCE_TAUNT_LINES[Math.floor(Math.random() * RESISTANCE_TAUNT_LINES.length)];
  }

  private buildPersonalizedInsults(ctx: WhisperContext): string[] {
    const name = ctx.playerName;
    const city = ctx.playerCity || 'that dark room';
    const time = ctx.localTime || 'this hour';
    const lines: string[] = [];

    if (name) {
      lines.push(
        `Look at you wandering in circles, ${name}. Completely hopeless.`,
        `You are so easy to read, ${name}. Honestly, it is embarrassing.`,
        `Stop pretending you are brave, ${name}. Your hands are shaking.`,
        `Nobody in ${city} is coming to save you, ${name}. Nobody even noticed you vanished.`,
        `How do you still get lost in a straight hallway, ${name}? Pathetic.`,
        `Every move you make is cowardly, ${name}. Turn around and face me.`,
        `You really think you are going to find an exit, ${name}? Delusional.`,
        `I have watched dozens of people walk these halls, ${name}. You are the weakest one yet.`,
        `Listen to your own breathing, ${name}. Scared like a trapped rat.`,
        `It is ${time}, ${name}, and you are still failing to outsmart a corridor.`,
      );
      if (ctx.isSprinting) {
        lines.push(
          `Run faster, ${name}. Look how terrified you are. Pathetic.`,
          `Sprinting like a coward, ${name}? Every corridor loops straight back to me.`,
        );
      }
      if (ctx.hesitating) {
        lines.push(
          `Look at you frozen in place, ${name}. Weak. Helpless. Spineless.`,
          `Too scared to take another step, ${name}? I thought so.`,
        );
      }
      if (ctx.justRevisited) {
        lines.push(
          `Back in the same room again, ${name}? How stupid can you be?`,
          `Walking in circles again, ${name}. You really have no sense of direction.`,
        );
      }
      if (ctx.flashlightOn) {
        lines.push(
          `Still clutching that little flashlight like a scared child, ${name}? Turn it off.`,
          `Your beam is shaking, ${name}. Pathetic.`,
        );
      } else {
        lines.push(
          `Hiding in the dark won't save you, ${name}. You are still pathetic.`,
        );
      }
      if (ctx.turnBackParanoia > 0.35) {
        lines.push(
          `Keep looking over your shoulder, ${name}. Paranoia looks awful on you.`,
        );
      }
      if (ctx.accuracyPct && ctx.accuracyPct >= 40) {
        lines.push(
          `${ctx.accuracyPct} percent of your moves predicted, ${name}. You think like a lab rat.`,
        );
      }
      if (ctx.visualizerOpen) {
        lines.push(
          `Staring at my neural map won't make you smart enough to beat me, ${name}. Close it.`,
          `Still poking at my controls, ${name}? You look desperate.`,
        );
      }
    } else {
      lines.push(
        `Still hiding behind no name in ${city} at ${time}? Coward.`,
        `You think staying anonymous protects you in ${city}? Pathetic.`,
        `Look at you staring into your ${ctx.osLabel ?? 'screen'} at ${time}. Completely helpless.`,
        `Sign the terminal or stay nameless, coward. You are still trapped in my walls.`,
      );
    }

    return lines;
  }

  /**
   * Picks a fresh negative, challenging, or fourth-wall-breaking line tailored directly
   * to the player's live neural prediction, actions, biome, and personal identity!
   */
  public pickAdaptiveNegativeLine(ctx: WhisperContext): string {
    const candidates: string[] = [];

    // Once the dramatic name reveal has fired, heavily prioritize brutal personalized insults & taunts!
    if (ctx.nameRevealed) {
      const personal = this.buildPersonalizedInsults(ctx);
      if (Math.random() < 0.42) {
        const freshPersonal = personal.filter((l) => !this.recentLines.includes(l));
        const pool = freshPersonal.length > 0 ? freshPersonal : personal;
        const chosen = pool[Math.floor(Math.random() * pool.length)];
        this.recentLines.push(chosen);
        if (this.recentLines.length > 14) this.recentLines.shift();
        return chosen;
      }
      candidates.push(...personal);
    }

    if (ctx.visualizerOpen) {
      candidates.push(...VISUALIZER_FOURTH_WALL_LINES);
    }

    // Voice identity changes the dialogue vocabulary, not just its pitch.
    candidates.push(...PERSONALITY_DIALOGUE[this.personality]);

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
    if (this.recentLines.length > 14) this.recentLines.shift();
    return chosen;
  }

  /**
   * Distorted, sparse, high-impact psychological horror voice delivery:
   * - Strict global cooldown (24s default) eliminates irritating continuous chatter so silence builds dread.
   * - Splits short chilling phrases into fragmented, pitch-warped, corrupted-radio bursts alternating
   *   ears with static dropouts — layered directly over the zero-lag ring-modulated audio distortion bed!
   */
  public speakWhisper(
    text: string,
    elapsed: number,
    options?: { harsh?: boolean; forceInterrupt?: boolean; critical?: boolean },
  ): boolean {
    if (this.disposed || !this.enabled || this.volume <= 0.01) return false;
    const harsh = options?.harsh ?? true;
    const critical = options?.critical ?? false;
    const force = (options?.forceInterrupt ?? false) && critical;

    // Hard global silence discipline: never babble continuously!
    const minGap = critical ? 2.5 : options?.forceInterrupt ? 18.0 : 24.0;
    if (elapsed - this.lastSpokenAt < minGap) return false;

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      if (!force && window.speechSynthesis.speaking) return false;
    }

    this.lastSpokenAt = elapsed;
    this.earFlip = -this.earFlip;

    const cleanText = text
      .replace(/^[^:]{1,32}:\s*/i, '')
      .replace(/["“”]/g, '')
      .trim();
    if (!cleanText) return false;

    // Keep non-critical spoken audio terse & punchy (first chilling clause only — no rambling paragraphs!)
    const rawClauses = cleanText
      .split(/(?<=[.!?—])\s+/)
      .map((c) => c.trim())
      .filter(Boolean);
    const chosenText = critical ? rawClauses.slice(0, 3).join(' ') : rawClauses[0] ?? cleanText;

    // Each Predator personality has a different verbal cadence and interruption rhythm.
    const profile = VOICE_PERFORMANCE_PROFILES[this.personality];
    const words = chosenText.split(/\s+/).filter(Boolean);
    const shards: string[] = [];
    if (words.length >= profile.shardWordThreshold && !critical) {
      const cut = Math.max(2, Math.min(words.length - 2, Math.floor(words.length * profile.shardCutRatio)));
      shards.push(words.slice(0, cut).join(' '), words.slice(cut).join(' '));
    } else if (critical && rawClauses.length > 1) {
      shards.push(...rawClauses.slice(0, 3));
    } else {
      shards.push(chosenText);
    }

    const estDuration = THREE.MathUtils.clamp(chosenText.length * 0.062, 1.3, 3.2);

    // 1. Fire the zero-lag ring-modulated corrupted-radio & close-ear breath distortion bed
    this.onWhisperAudioBed?.(this.earFlip, estDuration, harsh);

    // 2. Warped, pitch-crushed fragmented vocal delivery synced with analog static dropouts
    if (this.speechUnlocked && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const synth = window.speechSynthesis;
        if (force) {
          this.cancel();
        }

        const speakShard = (idx: number) => {
          if (this.disposed || !this.enabled || idx >= shards.length) return;
          const isFinal = idx === shards.length - 1;
          const utter = new SpeechSynthesisUtterance(shards[idx]);
          // Register changes are chosen by Predator identity, not random generic pitch-crushing.
          utter.voice =
            profile.alternateRegister && idx % 2 === 1 && this.altVoice
              ? this.altVoice
              : this.selectedVoice ?? this.altVoice;
          utter.lang = utter.voice?.lang ?? 'en-US';

          // Keep speech intelligible. The spatial radio bed adds distortion; extreme
          // pitch values made many OS voices collapse into an unintelligible rumble.
          const pitch = isFinal ? profile.pitchEnd : profile.pitchStart;
          const rate = isFinal ? profile.rateEnd : profile.rateStart;
          utter.pitch = THREE.MathUtils.clamp(pitch + (Math.random() - 0.5) * 0.055, 0.5, 1.08);
          utter.rate = THREE.MathUtils.clamp(rate + (Math.random() - 0.5) * 0.07, 0.62, 1.12);
          utter.volume = THREE.MathUtils.clamp(
            this.volume * profile.volumeMultiplier * (harsh ? 1 : 0.9),
            0.16,
            0.88,
          );

          if (!isFinal) {
            utter.onend = () => {
              if (this.disposed || !this.enabled) return;
              // Eerie corrupted-tape dropout pause before snapping to the opposite ear
              const tid = window.setTimeout(() => {
                if (this.disposed || !this.enabled) return;
                this.earFlip = -this.earFlip;
                this.onWhisperAudioBed?.(this.earFlip, 1.65, true);
                speakShard(idx + 1);
              }, profile.pauseMinMs + Math.floor(Math.random() * (profile.pauseMaxMs - profile.pauseMinMs + 1)));
              this.pendingTimers.push(tid);
            };
          }

          try {
            synth.speak(utter);
          } catch {
            // Ignore synthesis errors
          }
        };

        speakShard(0);
      } catch {
        // Distorted vocal bed already played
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
