import * as THREE from 'three';
import { BiomeType, PhobiaProfile, PlayerActionWeights, PredatorMemorySnapshot } from './types';

const STORAGE_KEY = 'threshold_predator_memory_v1';

const ALL_BIOMES: BiomeType[] = [
  'backrooms',
  'poolrooms',
  'school',
  'arcade',
  'library',
  'playrooms',
  'supermarket',
  'mall',
  'emerald',
  'house',
  'neural',
  'hospital',
  'metro',
  'airport',
  'industrial',
  'hotel',
  'bunker',
  'office',
  'cavern',
  'apartments',
  'fracture',
];

/**
 * Smooth logistic sigmoid function in [0, 1].
 * Used to gradually lower a level's comfort score (Lw) and ramp environmental trauma distortion
 * along a subtle, unnerving gradient curve rather than abrupt switches.
 */
export function sigmoid(x: number, k = 1.0, midpoint = 0.0): number {
  return 1 / (1 + Math.exp(-k * (x - midpoint)));
}

export interface TraumaScript {
  phobia: PhobiaProfile;
  comfortBiome: BiomeType;
  avoidedBiome: BiomeType;
  label: string;
  /** Bleed biome whose domestic/unsettling props subtly invade the comfort zone as erosion rises */
  bleedBiome: BiomeType;
  /** 4 comforting/positive lines + 1 harsh trauma-projection line (exact 4:1 ratio, rising with erosion) */
  comfortLines: string[];
  traumaLines: string[];
  /** Subtle eerie taunts projected as environmental signs/whispers */
  whisperTaunts: string[];
  /** Color tint hex toward which lighting & fog gently drift along the sigmoid erosion curve */
  erosionTintHex: number;
}

const BIOME_TRAUMA_SCRIPTS: Record<BiomeType, Omit<TraumaScript, 'avoidedBiome'>> = {
  playrooms: {
    phobia: 'domestic_trauma',
    comfortBiome: 'playrooms',
    label: 'Escapism Projection · Home Intrusion',
    bleedBiome: 'house',
    comfortLines: [
      'Plush Bunny (low static): "Why are you still hiding in a child\'s playplace? Nobody is coming for you."',
      'Plush Bunny (cold whisper): "The painted trees won\'t keep the door locked. Listen to the footsteps."',
      'Plush Bunny (flat monotone): "You always run to bright colors whenever you break something."',
      'Plush Bunny (faint sobbing hiss): "Count the stepping stones. You will still end up back in that room."',
    ],
    traumaLines: [
      'Plush Bunny (harsh, low voice): "STOP HIDING IN HERE. GO TO YOUR ROOM. WHY CAN\'T YOU EVER DO ANYTHING RIGHT?"',
      'Plush Bunny (scraping static): "YOU THINK PAINTED TREES WILL KEEP THE DOOR CLOSED? HE\'S ALREADY COMING UP THE STAIRS."',
      'Plush Bunny (cold scolding whisper): "DON\'T CRY. PICK UP YOUR MESS BEFORE I GIVE YOU SOMETHING REAL TO CRY ABOUT."',
    ],
    whisperTaunts: [
      'A wooden dining chair shouldn\'t be sitting on the green playroom turf.',
      'Behind the painted sky wall, you hear a heavy front door lock shut.',
      'You always run to the bright colors whenever it gets too loud at home.',
      'The bunny\'s stitched smile looks wider than it did two minutes ago.',
    ],
    erosionTintHex: 0x3b1f18,
  },
  poolrooms: {
    phobia: 'thalassophobia',
    comfortBiome: 'poolrooms',
    label: 'Submersion Dread · Abyssal Drift',
    bleedBiome: 'emerald',
    comfortLines: [
      'Pool Intercom (hollow echo): "The water is getting deeper behind you. Do not look down."',
      'Pool Intercom (cold wet rasp): "Every echo off these tiles is half a second too late."',
      'Pool Intercom (low murmur): "Nobody hears you splash in here. Keep wading deeper."',
      'Pool Intercom (metallic hiss): "Look at the reflection on the ceiling. That shadow is not yours."',
    ],
    traumaLines: [
      'Pool Intercom (drowned metallic distortion): "HOLD YOUR BREATH. THE DRAIN JUST OPENED UNDER YOUR FEET."',
      'Pool Intercom (wet rasp): "WHY DID YOU LET GO? SOMETHING IS STILL STANDING ON THE BOTTOM TILE."',
    ],
    whisperTaunts: [
      'The water feels heavier around your ankles than when you walked in.',
      'Something reflected on the ceiling is not standing behind you.',
      'You feel safest where you can hear every footstep—so it learned to walk silently.',
    ],
    erosionTintHex: 0x051822,
  },
  library: {
    phobia: 'monophobia',
    comfortBiome: 'library',
    label: 'Isolation Mirror · Endless Archive',
    bleedBiome: 'school',
    comfortLines: [
      'Terminal Screen: "INDEX: EVERY BOOK ON THESE SHELVES IS A MISTAKE YOU NEVER FIXED."',
      'Terminal Screen: "THE SIGN SAYS THE END BECAUSE NOBODY IS WAITING OUTSIDE FOR YOU."',
      'Terminal Screen: "YOU ARE COMPLETELY ALONE HERE, AND YOU DESERVE THE SILENCE."',
      'Terminal Screen: "EXIT NOT FOUND. STOP PRETENDING YOU BELONG ANYWHERE ELSE."',
    ],
    traumaLines: [
      'Terminal Screen: "INDEX ENTRY: YOU KEEP COMING BACK HERE BECAUSE NOBODY WAITS FOR YOU OUTSIDE."',
      'Terminal Screen: "DO NOT BELIEVE THE SIGN. EVERY SHELF IS A RECORD OF EVERY TIME YOU RAN AWAY."',
    ],
    whisperTaunts: [
      'A chair across the empty aisle was pulled out while your back was turned.',
      'The yellow "THE END" sign hums louder every time you return.',
      'Every book spine on this shelf has the same title—your footsteps.',
    ],
    erosionTintHex: 0x261d14,
  },
  school: {
    phobia: 'scopophobia',
    comfortBiome: 'school',
    label: 'Scrutiny Echo · Failed Bell',
    bleedBiome: 'backrooms',
    comfortLines: [
      'Hallway Speaker (cold echo): "Everyone behind those classroom doors is whispering about you."',
      'Hallway Speaker (buzzing): "You failed again. That is why the bell will never let you leave."',
      'Hallway Speaker (low sneer): "Keep your head down. You never belonged in this hallway."',
      'Hallway Speaker (static): "Every wired glass window is watching you stumble past."',
    ],
    traumaLines: [
      'Hallway Speaker (shrill feedback): "STAND UP IN FRONT OF EVERYONE. EXPLAIN WHY YOU STILL HAVEN\'T LEARNED."',
      'Hallway Speaker (echoing laughter): "EVERY DOOR ON THIS CORRIDOR HAS EYES BEHIND THE WIRED GLASS."',
    ],
    whisperTaunts: [
      'A locker door clicked shut three halls behind you.',
      'The chalk dust spells out the exact route you walked two minutes ago.',
      'You keep checking behind you. It noticed.',
    ],
    erosionTintHex: 0x2b1616,
  },
  arcade: {
    phobia: 'nyctophobia',
    comfortBiome: 'arcade',
    label: 'Nostalgia Rot · Dead Token',
    bleedBiome: 'house',
    comfortLines: [
      'Arcade Cabinet (warped voice): "You wasted all your time hiding in neon dark. Nobody is left."',
      'Arcade Cabinet (dead hum): "Look at your face in the black glass. Something stands behind you."',
      'Arcade Cabinet (low static): "No continues left. You lost before you even stepped inside."',
      'Arcade Cabinet (cold whisper): "The music stopped years ago. Why are you still pacing here?"',
    ],
    traumaLines: [
      'Arcade Cabinet (warped tape): "YOU CAN\'T STAY A KID IN THE DARK FOREVER. TURN AROUND. TIME IS UP."',
      'Arcade Cabinet (dead CRT hum): "GAME OVER. IT HAS BEEN WATCHING YOUR REFLECTION IN THE GLASS."',
    ],
    whisperTaunts: [
      'The star carpet feels dimmer—as if the ceiling is absorbing the neon.',
      'Your favorite arcade hallway smells faintly like damp house drywall.',
      'It learned you linger where the lights feel familiar.',
    ],
    erosionTintHex: 0x16091e,
  },
  house: {
    phobia: 'intrusion_paranoia',
    comfortBiome: 'house',
    label: 'Domestic Breach · Uninvited Guest',
    bleedBiome: 'emerald',
    comfortLines: [
      'Mantel Radio (low hiss): "Lock every door. Whatever you fear was already upstairs."',
      'Mantel Radio (cold whisper): "This is not a safe home. You can still hear the yelling in the walls."',
      'Mantel Radio (crackling): "Someone moved the dining chair while your back was turned."',
      'Mantel Radio (breathing): "Do not climb the stairs. You know what waits in the dark hallway."',
    ],
    traumaLines: [
      'Mantel Radio (low breath on mic): "CHECK THE WINDOW AGAIN. THE BACK LATCH WAS OPEN THE WHOLE TIME."',
      'Mantel Radio (slamming door echo): "IT ALREADY KNOWS WHICH ROOM YOU FEEL SAFEST IN."',
    ],
    whisperTaunts: [
      'A chair in the dining room is angled toward the doorway you just came through.',
      'Warm tungsten light cannot reach the top of the stairs anymore.',
      'Someone stood outside the window while you were downstairs.',
    ],
    erosionTintHex: 0x1d0e0a,
  },
  supermarket: {
    phobia: 'kenophobia',
    comfortBiome: 'supermarket',
    label: 'Agoraphobic Void · Endless Aisle',
    bleedBiome: 'backrooms',
    comfortLines: [
      'Store PA (dead static): "Every shelf is stripped bare, just like everything you touch."',
      'Store PA (hollow echo): "You can see down the entire aisle, and it can see you too."',
      'Store PA (cold hiss): "Attention shopper. Nobody is coming to unlock the front doors."',
      'Store PA (low drone): "Keep walking between the empty shelves. You are going in circles."',
    ],
    traumaLines: [
      'Store PA (dead mic crackle): "BEING ABLE TO SEE FAR ONLY MEANS IT CAN SEE YOU FROM FURTHER AWAY."',
      'Store PA (hollow boom): "ATTENTION SHOPPER: YOU ARE WALKING IN A CIRCLE."',
    ],
    whisperTaunts: [
      'The dangling power cord is swaying even though there is no wind.',
      'You chose wide open sightlines because corners scare you. It adapted.',
      'Every fluorescent tube ahead flickered in sequence toward you.',
    ],
    erosionTintHex: 0x221b09,
  },
  mall: {
    phobia: 'agoraphobia',
    comfortBiome: 'mall',
    label: 'Hollow Atrium · Frozen Echo',
    bleedBiome: 'school',
    comfortLines: [
      'Atrium Chime (detuned): "Every shutter is welded down. You are trapped in the cold."',
      'Atrium Chime (whisper): "Watch the mannequins near the escalator. One just turned its head."',
      'Atrium Chime (cold hiss): "Nobody walks these halls anymore except you and what hunts you."',
      'Atrium Chime (flat static): "The skylight above you is watching every slow step."',
    ],
    traumaLines: [
      'Atrium Chime (distorted): "THE MANNEQUINS WERE NOT FACING THE ESCALATOR WHEN YOU WALKED PAST."',
      'Atrium Chime (cold whisper): "ALL EXITS SHUTTERED. STAY IN THE COLD."',
    ],
    whisperTaunts: [
      'One of the shuttered storefronts has faint breathing behind its steel grate.',
      'The skylight snow looks darker than before.',
      'Something watched you ride the escalator from the mezzanine rail.',
    ],
    erosionTintHex: 0x0b1524,
  },
  backrooms: {
    phobia: 'claustrophobia',
    comfortBiome: 'backrooms',
    label: 'Labyrinth Grip · Shrinking Halls',
    bleedBiome: 'emerald',
    comfortLines: [
      'Wall Note (wet ink): "Yellow walls, wet carpet, and no exit. You will rot in these doorways."',
      'Wall Note (scratched): "You walked past this doorway already. Stop lying to yourself."',
      'Wall Note (hissing): "The buzz inside the ceiling is louder than your own thoughts."',
      'Wall Note (cold): "Every office partition behind you closed the moment you looked away."',
    ],
    traumaLines: [
      'Wall Note (scratched deep): "YOU THOUGHT YOU LEARNED THE MAZE. THE MAZE LEARNED YOU."',
      'Wall Note (wet ink): "THE CEILING IS LOWER THAN IT WAS FIVE MINUTES AGO."',
    ],
    whisperTaunts: [
      'You walked past this exact damp stain two minutes ago.',
      'The fluorescent hum shifted down half a semitone.',
      'Something waited ten meters ahead until you blinked.',
    ],
    erosionTintHex: 0x24190c,
  },
  emerald: {
    phobia: 'nyctophobia',
    comfortBiome: 'emerald',
    label: 'Threshold Trap · Endless Passage',
    bleedBiome: 'house',
    comfortLines: [
      'Exit Sign (buzzing): "Those green floor lights do not lead out. They lead deeper down."',
      'Exit Sign (cold hiss): "Something is pacing half a step behind your shadow in this tunnel."',
      'Exit Sign (low rasp): "You only hide in dark corridors because you can\'t face what is inside."',
      'Exit Sign (dead buzz): "No passage ahead. Only another locked bulkhead."',
    ],
    traumaLines: [
      'Exit Sign (buzzing red): "IT ONLY FEELS LIKE A CORRIDOR. YOU NEVER LEFT THE ROOM."',
      'Exit Sign (static): "TURN OFF THE LIGHT. IT ALREADY KNOWS WHERE YOU ARE."',
    ],
    whisperTaunts: [
      'The green floor beacons look farther apart than a moment ago.',
      'You heard footsteps match yours—half a second late.',
      'You hide in transit corridors so you don\'t have to stay in any room.',
    ],
    erosionTintHex: 0x03190c,
  },
  neural: {
    phobia: 'kenophobia',
    comfortBiome: 'neural',
    label: 'Adversarial Synthesis · Mind Mirror',
    bleedBiome: 'house',
    comfortLines: [
      'Wall Relay (cold voice): "I built this entire hall from your panic. Every turn is already mine."',
      'Wall Relay (low whisper): "You think you are exploring, but you are just repeating your mistakes."',
      'Wall Relay (flat static): "The doorway behind you is gone. I erased it while you hesitated."',
      'Wall Relay (harsh hum): "Your habits gave you away twenty seconds ago. Give up."',
    ],
    traumaLines: [
      'Wall Relay (inverted static): "IT ALREADY KNOWS WHICH WAY YOU WILL TURN AT THE NEXT CORNER."',
      'Wall Relay (cold monotone): "THE DOOR BEHIND YOU IS NO LONGER THE ROOM YOU CAME FROM."',
      'Wall Relay (low hum): "STOP TRYING TO BE UNPREDICTABLE. EVEN YOUR HESITATION HAS A PATTERN."',
    ],
    whisperTaunts: [
      'The corridor behind you quietly changed length while you looked ahead.',
      'This room was assembled specifically to counter the turns you prefer.',
      'Every step you take feeds the architecture ahead of you.',
      'You hesitated for half a second—the walls adjusted before you moved.',
    ],
    erosionTintHex: 0x180a1c,
  },
  hospital: {
    phobia: 'claustrophobia',
    comfortBiome: 'hospital',
    label: 'Ward 4 · Sterile Anxiety',
    bleedBiome: 'bunker',
    comfortLines: ['Triage Intercom: "Vital signs stabilized. Please remain in the waiting corridor."'],
    traumaLines: ['Triage Intercom (distorted): "PATIENT STILL AWAKE ON THE OPERATING TABLE."'],
    whisperTaunts: ['The antiseptic smell hides something rotting in the morgue.', 'A fluorescent bulb popped in the next ward.'],
    erosionTintHex: 0x0a1c19,
  },
  metro: {
    phobia: 'claustrophobia',
    comfortBiome: 'metro',
    label: 'Line 9 · Subterranean Isolation',
    bleedBiome: 'industrial',
    comfortLines: ['Platform PA: "Next southbound departure delayed indefinitely."'],
    traumaLines: ['Platform PA: "STAND CLEAR. SOMETHING IS WALKING ALONG THE THIRD RAIL."'],
    whisperTaunts: ['The train doors opened onto a brick wall.', 'Echoes down the tunnel are getting faster.'],
    erosionTintHex: 0x1a140c,
  },
  airport: {
    phobia: 'agoraphobia',
    comfortBiome: 'airport',
    label: 'Gate 17 · Departure Dread',
    bleedBiome: 'mall',
    comfortLines: ['Terminal Speaker: "All flights are currently boarding at Gate 17."'],
    traumaLines: ['Terminal Speaker: "PASSENGER MANIFEST CONTAINS ONLY YOUR NAME."'],
    whisperTaunts: ['Cold wind is pouring out of the sealed hangar.', 'Security scanners beeped with nobody inside.'],
    erosionTintHex: 0x0b1420,
  },
  industrial: {
    phobia: 'nyctophobia',
    comfortBiome: 'industrial',
    label: 'Sector I-77 · Heavy Machinery',
    bleedBiome: 'bunker',
    comfortLines: ['Plant Monitor: "Boiler pressure nominal across catwalk level two."'],
    traumaLines: ['Plant Monitor: "CONTAINMENT VALVE RUPTURE. CATWALK FOOTSTEPS DETECTED."'],
    whisperTaunts: ['Metal footsteps clanged above your head.', 'The dark bay smells of rust and ozone.'],
    erosionTintHex: 0x1e1108,
  },
  hotel: {
    phobia: 'scopophobia',
    comfortBiome: 'hotel',
    label: 'Grand Meridian · Endless Corridor',
    bleedBiome: 'house',
    comfortLines: ['Front Desk Bell: "Your suite on the third floor has been prepared."'],
    traumaLines: ['Front Desk Bell: "CHECK-OUT HAS BEEN PERMANENTLY SUSPENDED."'],
    whisperTaunts: ['Every room number on this hallway is the same.', 'Someone is standing on the ballroom balcony.'],
    erosionTintHex: 0x1f0c10,
  },
  bunker: {
    phobia: 'claustrophobia',
    comfortBiome: 'bunker',
    label: 'Directive 14 · Sealed Command',
    bleedBiome: 'industrial',
    comfortLines: ['Command Console: "Bulkhead seals intact. Air filtration active."'],
    traumaLines: ['Command Console: "BREACH INSIDE INNER PERIMETER. DO NOT OPEN BLAST DOOR."'],
    whisperTaunts: ['The keypad remembers every code you tried.', 'Air vents are carrying whispers from the barracks.'],
    erosionTintHex: 0x141714,
  },
  office: {
    phobia: 'monophobia',
    comfortBiome: 'office',
    label: 'Floor 19 · Infinite Cubicles',
    bleedBiome: 'backrooms',
    comfortLines: ['Intercom: "Overtime shift continues until all server nodes report green."'],
    traumaLines: ['Intercom: "NOBODY ELSE WORKS ON THIS FLOOR. WHO IS TYPING?"'],
    whisperTaunts: ['The CRT monitors flicked on behind your back.', 'Every glass wall reflects an empty corridor.'],
    erosionTintHex: 0x101715,
  },
  cavern: {
    phobia: 'thalassophobia',
    comfortBiome: 'cavern',
    label: 'Survey 11 · Abyssal Water',
    bleedBiome: 'poolrooms',
    comfortLines: ['Survey Radio: "Oxygen levels stable above the subterranean basin."'],
    traumaLines: ['Survey Radio: "WATER LEVEL RISING. HYPOTHERMIA WARNING."'],
    whisperTaunts: ['Ripples spread across the dark underground lake.', 'Cold air is draining your stamina.'],
    erosionTintHex: 0x09161a,
  },
  apartments: {
    phobia: 'intrusion_paranoia',
    comfortBiome: 'apartments',
    label: 'Building 6 · Stairwell Loop',
    bleedBiome: 'house',
    comfortLines: ['Intercom: "Maintenance has inspected stairwell B and rooftop access."'],
    traumaLines: ['Intercom: "SOMEONE IS KNOCKING ON EVERY DOOR ON THIS LANDING."'],
    whisperTaunts: ['The hallway light went out right behind you.', 'The stairs returned you to the same floor.'],
    erosionTintHex: 0x171410,
  },
  fracture: {
    phobia: 'kenophobia',
    comfortBiome: 'fracture',
    label: 'Manifold X-00 · Gravity Collapse',
    bleedBiome: 'neural',
    comfortLines: ['Metric Beacon: "Local Euclidean geometry temporarily stabilized."'],
    traumaLines: ['Metric Beacon: "GRAVITY INVERSION IMMINENT. ORIENTATION LOST."'],
    whisperTaunts: ['The ceiling is closer than the floor.', 'Rotating monoliths are sealing your path.'],
    erosionTintHex: 0x170c24,
  },
  research: {
    phobia: 'scopophobia',
    comfortBiome: 'research',
    label: 'Site R-12 · Cleanroom Breach',
    bleedBiome: 'hospital',
    comfortLines: ['Lab Terminal: "Containment glass integrity nominal across Observation Wing."'],
    traumaLines: ['Lab Terminal: "THE SPECIMEN IS STANDING BEHIND THE TWO-WAY MIRROR."'],
    whisperTaunts: ['Look up at the observation gallery.', 'Every experiment here ended with locked doors.'],
    erosionTintHex: 0x0a1c24,
  },
  parking: {
    phobia: 'agoraphobia',
    comfortBiome: 'parking',
    label: 'Deck P-04 · Sublevel Concrete',
    bleedBiome: 'metro',
    comfortLines: ['Garage Intercom: "Exit ramp B is open. Please retain your ticket."'],
    traumaLines: ['Garage Intercom: "ALL EXIT BARRIERS LOWERED. ENGINE IDLE DETECTED BEHIND YOU."'],
    whisperTaunts: ['Every pillar hides a silhouette.', 'The ramp spirals downward forever.'],
    erosionTintHex: 0x151410,
  },
  water_treatment: {
    phobia: 'thalassophobia',
    comfortBiome: 'water_treatment',
    label: 'Plant W-08 · Flooded Intake',
    bleedBiome: 'poolrooms',
    comfortLines: ['Hydrology Console: "Pump turbines standing by on auxiliary pressure."'],
    traumaLines: ['Hydrology Console: "OVERFLOW GATES OPENED. DO NOT START THE PUMPS—IT HEARS THEM."'],
    whisperTaunts: ['The water is rising while you hesitate.', 'Something just slipped under the catwalk.'],
    erosionTintHex: 0x081a1f,
  },
  warehouse: {
    phobia: 'claustrophobia',
    comfortBiome: 'warehouse',
    label: 'Depot C-19 · High-Bay Cargo',
    bleedBiome: 'industrial',
    comfortLines: ['Manifest Printer: "Aisle 4 pallet inventory verified."'],
    traumaLines: ['Manifest Printer: "SHIPPING CRATE 09 OPENED FROM THE INSIDE."'],
    whisperTaunts: ['The crane rail moved above your aisle.', 'Boxes make loud cover when you push them.'],
    erosionTintHex: 0x1c140c,
  },
  theme_park: {
    phobia: 'monophobia',
    comfortBiome: 'theme_park',
    label: 'Midway T-05 · Closed Pavilion',
    bleedBiome: 'playrooms',
    comfortLines: ['PA Speaker: "Thank you for visiting Starlight Pavilion. Closing in five minutes."'],
    traumaLines: ['PA Speaker: "THE CAROUSEL IS STILL RUNNING. NOBODY ELSE BOUGHT A TICKET."'],
    whisperTaunts: ['The painted eyes follow you past the booths.', 'The ride gate just latched behind you.'],
    erosionTintHex: 0x1c0d1f,
  },
};

interface PersistedMemory {
  version: number;
  playthroughCount: number;
  levelWeights: Record<BiomeType, number>;
  erosionStages: Record<BiomeType, number>;
  actionWeights: PlayerActionWeights;
  lastComfortBiome: BiomeType | null;
  lastAvoidedBiome: BiomeType | null;
  learnedPhobia: PhobiaProfile;
  propInteractions: number;
}

function createZeroBiomeMap(): Record<BiomeType, number> {
  return {
    backrooms: 0,
    poolrooms: 0,
    school: 0,
    arcade: 0,
    library: 0,
    playrooms: 0,
    supermarket: 0,
    mall: 0,
    emerald: 0,
    house: 0,
    neural: 0,
    hospital: 0,
    metro: 0,
    airport: 0,
    industrial: 0,
    hotel: 0,
    bunker: 0,
    office: 0,
    cavern: 0,
    apartments: 0,
    fracture: 0,
    research: 0,
    parking: 0,
    water_treatment: 0,
    warehouse: 0,
    theme_park: 0,
  };
}

function createDefaultActionWeights(): PlayerActionWeights {
  return {
    sprintBias: 0.2,
    flashlightReliance: 0.5,
    turnBackParanoia: 0.15,
    stillnessFreeze: 0.15,
    propCuriosity: 0.2,
    chaseBoldness: 0.2,
    loopTendency: 0.1,
    compositePw: 0.22,
  };
}

/**
 * The Predator's Psychological Brain (`enem_AI.md`):
 * - Tracks Player Action Weights (`Pw`) continuously from movement, camera yaw flips, flashlight reliance,
 *   stillness, prop interactions, and approach/retreat reactions.
 * - Tracks Level Weights (`Lw`) across all 10 levels to infer Comfort Zones (highest `Lw`) and
 *   Explicitly Avoided Fear Zones (lowest `Lw` / rapid exits).
 * - Runs a 2-minute infiltration study cycle (plus accelerated visit-based ticks) that teleports the
 *   Predator's influence into the player's highest-`Lw` comfort room and gradually erodes its comfort
 *   score one step at a time along a smooth Sigmoid curve (`1 / (1 + exp(-k*(stage - mid)))`).
 * - Persists cross-playthrough behavioral memory in `localStorage` so every playthrough is unique
 *   while the Predator remembers how the player thinks and what they fear.
 */
export class PredatorBrain {
  public playthroughCount = 1;
  /** Raw accumulated Level Weights (Lw) per biome */
  public readonly levelWeights: Record<BiomeType, number> = createZeroBiomeMap();
  /** Incremental erosion steps applied to each level by the Predator (fed into smooth Sigmoid!) */
  public readonly erosionStages: Record<BiomeType, number> = createZeroBiomeMap();
  /** Continuous Player Action Weights (Pw) */
  public readonly pw: PlayerActionWeights = createDefaultActionWeights();

  /** Spatial path heatmap: cellKey ("biome:cx,cz") -> seconds spent there */
  public readonly pathHeatmap = new Map<string, number>();
  public readonly biomeVisits: Record<BiomeType, number> = createZeroBiomeMap();
  public readonly quickExits: Record<BiomeType, number> = createZeroBiomeMap();

  public primaryComfortBiome: BiomeType | null = null;
  public primaryAvoidedBiome: BiomeType | null = null;
  public learnedPhobia: PhobiaProfile = 'domestic_trauma';

  /** 2-minute (120s) Predator comfort-room infiltration timer */
  private studyTimerSec = 0;
  private readonly STUDY_INTERVAL_SEC = 120.0;
  private saveTimerSec = 0;
  private propInteractionCounter = 0;
  private lastBiome: BiomeType | null = null;
  private currentBiomeStaySec = 0;
  private lastYaw = 0;
  private yawSpinAccum = 0;
  private yawWindowSec = 0;

  /** Recent cell coordinates mapped by the Predator for predictive ambush/flee routing */
  public readonly recentPath: Array<{ x: number; z: number; biome: BiomeType }> = [];
  private pathSampleTimer = 0;

  public onInfiltrationEvent?: (biome: BiomeType, erosion01: number, message: string) => void;

  constructor() {
    this.loadMemory();
  }

  private loadMemory(): void {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        this.saveMemory();
        return;
      }
      const parsed = JSON.parse(raw) as Partial<PersistedMemory>;
      this.playthroughCount = (parsed.playthroughCount ?? 0) + 1;

      if (parsed.levelWeights) {
        for (const b of ALL_BIOMES) {
          // Carry over 40% of previous playthrough's Lw memory so the AI remembers player patterns!
          const prev = Number(parsed.levelWeights[b] ?? 0);
          this.levelWeights[b] = Number.isFinite(prev) ? prev * 0.4 : 0;
        }
      }
      // Every new run starts clean & uncorrupted from the beginning (erosion builds fresh from 0)
      for (const b of ALL_BIOMES) {
        this.erosionStages[b] = 0;
      }
      if (parsed.actionWeights) {
        Object.assign(this.pw, createDefaultActionWeights(), parsed.actionWeights);
      }
      if (parsed.lastComfortBiome && ALL_BIOMES.includes(parsed.lastComfortBiome)) {
        this.primaryComfortBiome = parsed.lastComfortBiome;
      }
      if (parsed.lastAvoidedBiome && ALL_BIOMES.includes(parsed.lastAvoidedBiome)) {
        this.primaryAvoidedBiome = parsed.lastAvoidedBiome;
      }
      if (parsed.learnedPhobia) {
        this.learnedPhobia = parsed.learnedPhobia;
      }
      this.propInteractionCounter = parsed.propInteractions ?? 0;
      this.saveMemory();
    } catch {
      // Storage unavailable (private browsing); continue cleanly in-memory
    }
  }

  public saveMemory(): void {
    try {
      const payload: PersistedMemory = {
        version: 1,
        playthroughCount: this.playthroughCount,
        levelWeights: { ...this.levelWeights },
        erosionStages: { ...this.erosionStages },
        actionWeights: { ...this.pw },
        lastComfortBiome: this.primaryComfortBiome,
        lastAvoidedBiome: this.primaryAvoidedBiome,
        learnedPhobia: this.learnedPhobia,
        propInteractions: this.propInteractionCounter,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }

  /**
   * Returns smooth Sigmoid erosion factor in [0, 1] for a given level.
   * Starts very gentle (subtle unease), accelerates smoothly across repeated visits/infiltrations,
   * and asymptotically approaches 1.0 so the environment degrades gradually rather than snapping.
   */
  public getSigmoidErosion(biome: BiomeType): number {
    const stage = this.erosionStages[biome] ?? 0;
    if (stage <= 0.01) return 0;
    // Shift baseline so stage=0 -> 0 and stage=1..6 follows a velvety logistic S-curve
    const raw = sigmoid(stage, 0.92, 2.55);
    const zeroFloor = sigmoid(0, 0.92, 2.55);
    return THREE.MathUtils.clamp((raw - zeroFloor) / (1 - zeroFloor), 0, 1);
  }

  /**
   * Returns effective comfort weight Lw_eff = Lw_raw * (1 - sigmoidErosion).
   * As the Predator erodes a comfort zone one step at a time, its comfort score drops smoothly!
   */
  public getEffectiveLevelWeight(biome: BiomeType): number {
    const raw = this.levelWeights[biome] ?? 0;
    const erosion = this.getSigmoidErosion(biome);
    return raw * (1 - erosion * 0.85);
  }

  /**
   * Called every frame by the engine to map player paths, update Pw & Lw,
   * detect avoided biomes, and run the 2-minute comfort-room infiltration cycle!
   */
  public observeFrame(
    dt: number,
    biome: BiomeType,
    playerPos: THREE.Vector3,
    cellX: number,
    cellZ: number,
    moveSpeed: number,
    isSprinting: boolean,
    flashlightOn: boolean,
    cameraYaw: number,
    justRevisited: boolean,
  ): void {
    // 1. Track biome transitions & detect explicit rapid avoidance!
    if (this.lastBiome !== biome) {
      if (this.lastBiome && this.currentBiomeStaySec > 0.8 && this.currentBiomeStaySec < 11.0) {
        // Player left this level quickly -> strong signal they actively avoid it!
        this.quickExits[this.lastBiome] = (this.quickExits[this.lastBiome] ?? 0) + 1;
        this.levelWeights[this.lastBiome] = Math.max(0, this.levelWeights[this.lastBiome] - 4.5);
      }
      this.biomeVisits[biome] = (this.biomeVisits[biome] ?? 0) + 1;
      this.currentBiomeStaySec = 0;

      // Returning to an established comfort zone nudges its sigmoid erosion subtly one notch further!
      if (this.biomeVisits[biome] >= 2 && this.levelWeights[biome] >= 18) {
        this.applySigmoidErosionStep(biome, 0.55, false);
      }
      this.lastBiome = biome;
    }
    this.currentBiomeStaySec += dt;

    // 2. Map spatial path heatmap (records exact cells where player lingers most)
    const heatKey = `${biome}:${cellX},${cellZ}`;
    this.pathHeatmap.set(heatKey, (this.pathHeatmap.get(heatKey) ?? 0) + dt);

    this.pathSampleTimer += dt;
    if (this.pathSampleTimer >= 1.5) {
      this.pathSampleTimer = 0;
      this.recentPath.push({ x: playerPos.x, z: playerPos.z, biome });
      if (this.recentPath.length > 60) this.recentPath.shift();
    }

    // 3. Update Player Action Weights (Pw) with smooth exponential moving averages
    const ema = 1 - Math.exp(-0.22 * dt);
    this.pw.sprintBias = THREE.MathUtils.lerp(this.pw.sprintBias, isSprinting ? 1 : 0, ema);
    this.pw.flashlightReliance = THREE.MathUtils.lerp(
      this.pw.flashlightReliance,
      flashlightOn ? 1 : 0,
      ema * 0.5,
    );
    this.pw.stillnessFreeze = THREE.MathUtils.lerp(
      this.pw.stillnessFreeze,
      moveSpeed < 0.25 ? 1 : 0,
      ema * 0.8,
    );

    // Detect frequent 180-degree paranoia checks behind the player!
    let dyaw = Math.abs(cameraYaw - this.lastYaw);
    if (dyaw > Math.PI) dyaw = Math.PI * 2 - dyaw;
    this.lastYaw = cameraYaw;
    this.yawSpinAccum += dyaw;
    this.yawWindowSec += dt;
    if (this.yawWindowSec >= 3.0) {
      const paranoiaSample = THREE.MathUtils.clamp((this.yawSpinAccum - 1.2) / 4.2, 0, 1);
      this.pw.turnBackParanoia = THREE.MathUtils.lerp(this.pw.turnBackParanoia, paranoiaSample, 0.35);
      this.yawSpinAccum = 0;
      this.yawWindowSec = 0;
    }

    if (justRevisited) {
      this.pw.loopTendency = Math.min(1, this.pw.loopTendency + 0.14);
    } else {
      this.pw.loopTendency = Math.max(0, this.pw.loopTendency - dt * 0.004);
    }

    // Composite Pw score (0..1) representing overall psychological vulnerability / tension signature
    this.pw.compositePw = THREE.MathUtils.clamp(
      this.pw.sprintBias * 0.18 +
        this.pw.flashlightReliance * 0.18 +
        this.pw.turnBackParanoia * 0.22 +
        this.pw.stillnessFreeze * 0.16 +
        this.pw.propCuriosity * 0.12 +
        this.pw.loopTendency * 0.14,
      0,
      1,
    );

    // 4. Accumulate Level Weight (Lw): calm exploration & lingering increase Lw fastest!
    const calmFactor = isSprinting ? 0.65 : moveSpeed < 0.25 ? 1.25 : 1.05;
    this.levelWeights[biome] = (this.levelWeights[biome] ?? 0) + dt * calmFactor;

    // Continuously refine primary Comfort Zone (max Lw) & Avoided Zone (min Lw / most quick exits)
    this.recomputePsychologicalProfile();

    // 5. Strict 2-Minute (120s) Comfort-Room Study & Infiltration Cycle!
    // Every 2 minutes the Predator transports to the player's highest-Lw comfort room, studies it,
    // and smoothly lowers its comfort score by one sigmoid step while subtly corrupting it!
    this.studyTimerSec += dt;
    if (this.studyTimerSec >= this.STUDY_INTERVAL_SEC) {
      this.studyTimerSec = 0;
      this.runTwoMinuteInfiltration();
    }

    // Subtle periodic erosion pressure if player camps continuously inside their comfort zone (>45s)
    if (
      this.primaryComfortBiome === biome &&
      this.currentBiomeStaySec > 45 &&
      Math.floor(this.currentBiomeStaySec) % 35 === 0 &&
      this.currentBiomeStaySec - dt < Math.floor(this.currentBiomeStaySec)
    ) {
      this.applySigmoidErosionStep(biome, 0.45, true);
    }

    // Periodically persist cross-playthrough memory to localStorage
    this.saveTimerSec += dt;
    if (this.saveTimerSec >= 12.0) {
      this.saveTimerSec = 0;
      this.saveMemory();
    }
  }

  /** Called when the player interacts with any prop (like the Playrooms Bunny or Terminal). */
  public recordPropInteraction(biome: BiomeType): void {
    this.propInteractionCounter++;
    this.pw.propCuriosity = Math.min(1, this.pw.propCuriosity + 0.14);
    this.levelWeights[biome] = (this.levelWeights[biome] ?? 0) + 4.0;
    // Interacting repeatedly with comfort props gives the Predator material to twist!
    if (this.propInteractionCounter % 3 === 0) {
      this.applySigmoidErosionStep(biome, 0.35, false);
    }
    this.saveMemory();
  }

  /** Called when the player approaches or chases the Predator instead of retreating. */
  public recordEntityReaction(approached: boolean): void {
    this.pw.chaseBoldness = THREE.MathUtils.clamp(
      this.pw.chaseBoldness + (approached ? 0.18 : -0.08),
      0,
      1,
    );
  }

  private recomputePsychologicalProfile(): void {
    let bestBiome: BiomeType | null = null;
    let bestLw = 14; // Minimum dwell weight before declaring a comfort zone
    let worstBiome: BiomeType = 'house';
    let worstScore = Infinity;

    for (const b of ALL_BIOMES) {
      const lw = this.levelWeights[b] ?? 0;
      if (lw > bestLw) {
        bestLw = lw;
        bestBiome = b;
      }
      // Avoided biome has low Lw AND/OR high quick exits
      const avoidScore = lw - (this.quickExits[b] ?? 0) * 14;
      if (avoidScore < worstScore) {
        worstScore = avoidScore;
        worstBiome = b;
      }
    }

    if (bestBiome) {
      this.primaryComfortBiome = bestBiome;
    }
    if (worstBiome !== bestBiome) {
      this.primaryAvoidedBiome = worstBiome;
    }

    // Infer deepest phobia/trauma association from (comfortZone, avoidedZone, Pw)!
    if (this.primaryComfortBiome === 'playrooms' && (this.levelWeights.house ?? 0) < (this.levelWeights.playrooms ?? 0) * 0.45) {
      this.learnedPhobia = 'domestic_trauma';
    } else if (this.pw.flashlightReliance > 0.78) {
      this.learnedPhobia = 'nyctophobia';
    } else if (this.pw.turnBackParanoia > 0.55) {
      this.learnedPhobia = 'scopophobia';
    } else if (this.pw.stillnessFreeze > 0.55) {
      this.learnedPhobia = 'claustrophobia';
    } else if (this.primaryComfortBiome) {
      this.learnedPhobia = BIOME_TRAUMA_SCRIPTS[this.primaryComfortBiome].phobia;
    }
  }

  private runTwoMinuteInfiltration(): void {
    const target = this.primaryComfortBiome ?? this.lastBiome ?? 'playrooms';
    this.applySigmoidErosionStep(target, 0.95, true);
    this.saveMemory();
  }

  public applySigmoidErosionStep(biome: BiomeType, stepSize: number, emitNotice: boolean): void {
    this.erosionStages[biome] = Math.min(7.0, (this.erosionStages[biome] ?? 0) + stepSize);
    const erosion01 = this.getSigmoidErosion(biome);
    if (emitNotice && this.onInfiltrationEvent) {
      const script = this.getTraumaScript(biome);
      const taunt = script.whisperTaunts[Math.floor(Math.random() * script.whisperTaunts.length)];
      this.onInfiltrationEvent(biome, erosion01, taunt);
    }
  }

  /**
   * Returns the highest-heat cell coordinate inside a biome so the Predator knows
   * the exact room where the player feels safest!
   */
  public getFavoriteCellInBiome(biome: BiomeType): { cx: number; cz: number } | null {
    const prefix = `${biome}:`;
    let bestKey: string | null = null;
    let bestTime = 0;
    for (const [k, t] of this.pathHeatmap.entries()) {
      if (k.startsWith(prefix) && t > bestTime) {
        bestTime = t;
        bestKey = k;
      }
    }
    if (!bestKey) return null;
    const coords = bestKey.slice(prefix.length).split(',');
    const cx = Number(coords[0]);
    const cz = Number(coords[1]);
    if (!Number.isFinite(cx) || !Number.isFinite(cz)) return null;
    return { cx, cz };
  }

  /**
   * Produces the next Comfort-Prop dialogue line (e.g. Playrooms Colorful Bunny):
   * Implements the exact 4-positive / 1-harsh-trauma ratio from `enem_AI.md`!
   * As sigmoid erosion rises, the disturbing slip-through frequency intensifies slightly (1/5 -> 2/5).
   */
  public getNextComfortPropLine(biome: BiomeType, interactionIdx: number): {
    text: string;
    isTraumaSlip: boolean;
  } {
    const script = this.getTraumaScript(biome);
    const erosion = this.getSigmoidErosion(biome);

    // NEVER lets the player feel normal or safe: alternates unsettling whispers with overt harsh trauma outbursts!
    const isTraumaSlip = interactionIdx % 2 === 1 || erosion > 0.45;

    if (isTraumaSlip) {
      const line = script.traumaLines[Math.floor(interactionIdx / 2) % script.traumaLines.length];
      return { text: line, isTraumaSlip: true };
    }
    const line = script.comfortLines[interactionIdx % script.comfortLines.length];
    return { text: line, isTraumaSlip: false };
  }

  public getTraumaScript(biome: BiomeType): TraumaScript {
    const base = BIOME_TRAUMA_SCRIPTS[biome];
    return {
      ...base,
      avoidedBiome: this.primaryAvoidedBiome ?? base.bleedBiome,
    };
  }

  public getSnapshot(currentBiome: BiomeType): PredatorMemorySnapshot {
    const erosion = this.getSigmoidErosion(currentBiome);
    const rawLw = this.levelWeights[currentBiome] ?? 0;
    const effLw = this.getEffectiveLevelWeight(currentBiome);
    return {
      playthroughCount: this.playthroughCount,
      comfortBiome: this.primaryComfortBiome,
      avoidedBiome: this.primaryAvoidedBiome,
      learnedPhobia: this.learnedPhobia,
      currentBiomeErosion01: erosion,
      currentLevelWeightRaw: rawLw,
      currentLevelWeightEffective: effLw,
      compositePw: this.pw.compositePw,
      nextInfiltrationInSec: Math.max(0, Math.round(this.STUDY_INTERVAL_SEC - this.studyTimerSec)),
    };
  }

  public resetMemory(): void {
    this.playthroughCount = 1;
    for (const b of ALL_BIOMES) {
      this.levelWeights[b] = 0;
      this.erosionStages[b] = 0;
      this.biomeVisits[b] = 0;
      this.quickExits[b] = 0;
    }
    Object.assign(this.pw, createDefaultActionWeights());
    this.pathHeatmap.clear();
    this.recentPath.length = 0;
    this.primaryComfortBiome = null;
    this.primaryAvoidedBiome = null;
    this.learnedPhobia = 'domestic_trauma';
    this.studyTimerSec = 0;
    this.propInteractionCounter = 0;
    this.lastBiome = null;
    this.currentBiomeStaySec = 0;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }
}
