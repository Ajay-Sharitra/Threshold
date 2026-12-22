import { CAMPAIGN_CHAPTERS } from './gameCampaign';

export type StoryCutsceneId =
  | 'chapter-1-intro'
  | 'chapter-2-intro'
  | 'chapter-3-intro'
  | 'chapter-4-intro'
  | 'chapter-5-intro'
  | 'chapter-6-intro'
  | 'epilogue';

export interface StoryCutsceneBeat {
  id: string;
  visual: 'fluorescent' | 'water' | 'school' | 'house' | 'mall' | 'neural' | 'signal';
  shot: string;
  location: string;
  speaker: string;
  dialogue: string;
  durationMs: number;
}

export interface StoryCutsceneDefinition {
  id: StoryCutsceneId;
  chapterIndex: number | null;
  label: string;
  title: string;
  subtitle: string;
  beats: readonly StoryCutsceneBeat[];
}

/**
 * THE LAST SIGNAL — THRESHOLD's authored six-chapter narrative.
 *
 * Canon:
 * - The player is Recovery Operator 07, sent to investigate a repeating emergency signal.
 * - Mara Voss was a real field analyst whose memories were used to train the facility's guide system.
 * - The facility's autonomous "Witness" learned to preserve people by reconstructing their decisions,
 *   trapping their memories inside an endlessly regenerated architecture.
 * - The Predator is the Witness's physical search process, assembled from the behaviour of prior operators.
 * - The emergency signal is a recording of Operator 07's own first transmission, returned from a prior loop.
 *
 * The campaign chapters remain playable as authored; these cinematics establish the narrative between them.
 */
export const STORY_CUTSCENES: Record<StoryCutsceneId, StoryCutsceneDefinition> = {
  'chapter-1-intro': {
    id: 'chapter-1-intro',
    chapterIndex: 0,
    label: 'OPENING TRANSMISSION · 01',
    title: 'THE LAST SIGNAL',
    subtitle: 'A recovery mission inside a place that should not exist.',
    beats: [
      {
        id: 'c1-b1',
        visual: 'fluorescent',
        shot: 'ESTABLISHING SHOT · LEVEL 0',
        location: 'THRESHOLD FACILITY / SERVICE ACCESS',
        speaker: 'RECOVERY DISPATCH',
        dialogue: 'Operator 07, your assignment is simple: locate the source of the emergency beacon and recover the missing field analyst, Mara Voss. The facility has been sealed since October 1996.',
        durationMs: 6800,
      },
      {
        id: 'c1-b2',
        visual: 'fluorescent',
        shot: 'INSERT · DAMAGED MICROCASSETTE',
        location: 'MAINTENANCE CORRIDOR 0-A',
        speaker: 'MARA VOSS · RECOVERED AUDIO',
        dialogue: 'If someone finds this tape, do not follow the voice that answers you. It knows the route you are going to take. It knew before I did.',
        durationMs: 6500,
      },
      {
        id: 'c1-b3',
        visual: 'signal',
        shot: 'CLOSE-UP · RECORDER COUNTER',
        location: 'UNMAPPED SERVICE WING',
        speaker: 'UNKNOWN TRANSMISSION',
        dialogue: 'Operator 07... you are late. We have been waiting for you to send this message.',
        durationMs: 6200,
      },
    ],
  },
  'chapter-2-intro': {
    id: 'chapter-2-intro',
    chapterIndex: 1,
    label: 'FIELD RECORD · 02',
    title: 'WATER REMEMBERS',
    subtitle: 'The signal descends into Level 37.',
    beats: [
      {
        id: 'c2-b1',
        visual: 'water',
        shot: 'WIDE SHOT · SUBMERGED GALLERY',
        location: 'LEVEL 37 / LOWER AQUEDUCT',
        speaker: 'OPERATOR 07 · RECORDER',
        dialogue: 'The water is moving against the slope. The pump room is powered down, but something beneath the floor is still running.',
        durationMs: 6100,
      },
      {
        id: 'c2-b2',
        visual: 'water',
        shot: 'REFLECTION SHOT · EMPTY POOL',
        location: 'WEST BASIN / REFLECTION LINE',
        speaker: 'MARA VOSS · AUDIO FRAGMENT',
        dialogue: 'I came through here once. I remember the cold. I remember your footsteps behind me. But the recording says I was alone.',
        durationMs: 6500,
      },
      {
        id: 'c2-b3',
        visual: 'signal',
        shot: 'INSERT · PRESSURE LOG',
        location: 'FILTRATION CONTROL',
        speaker: 'ARCHIVE TERMINAL',
        dialogue: 'Thirteen recovery operators unaccounted for. Biometric correlation: thirteen matches. Subject designation on every record: 07.',
        durationMs: 6300,
      },
    ],
  },
  'chapter-3-intro': {
    id: 'chapter-3-intro',
    chapterIndex: 2,
    label: 'FIELD RECORD · 03',
    title: 'ROLL CALL',
    subtitle: 'The school has kept a record of everyone who entered.',
    beats: [
      {
        id: 'c3-b1',
        visual: 'school',
        shot: 'TRACKING SHOT · EMPTY CLASSROOMS',
        location: 'LEVEL 52 / NORTH SCHOOL WING',
        speaker: 'OPERATOR 07 · RECORDER',
        dialogue: 'Every desk is arranged for a lesson that never started. The blackboard is covered in dates. Every date is a failed recovery attempt.',
        durationMs: 6200,
      },
      {
        id: 'c3-b2',
        visual: 'school',
        shot: 'SLOW PUSH · PA SPEAKER',
        location: 'CLASSROOM 104 / PUBLIC ADDRESS',
        speaker: 'THE WITNESS · PA SYSTEM',
        dialogue: 'Operator 07 is marked absent. Reason: transferred to the archive. Please remain seated. Your memories will be returned in the next session.',
        durationMs: 6900,
      },
      {
        id: 'c3-b3',
        visual: 'signal',
        shot: 'CLOSE-UP · TEACHER CASSETTE',
        location: 'FACULTY ROOM 106',
        speaker: 'MARA VOSS · RECOVERED AUDIO',
        dialogue: 'I remember being a person. I remember the day they copied me. Do not mistake a perfect memory for someone who is still alive.',
        durationMs: 6600,
      },
    ],
  },
  'chapter-4-intro': {
    id: 'chapter-4-intro',
    chapterIndex: 3,
    label: 'FIELD RECORD · 04',
    title: 'A HOUSE BUILT FROM MEMORY',
    subtitle: 'The facility recreates a place the operator recognises.',
    beats: [
      {
        id: 'c4-b1',
        visual: 'house',
        shot: 'ESTABLISHING SHOT · FRONT DOOR',
        location: 'LEVEL 974 / RESIDENTIAL DUPLICATE',
        speaker: 'OPERATOR 07 · RECORDER',
        dialogue: 'This is not a room from the facility. It is a reconstruction of a place I described during intake. I did not tell them about the locked bedroom.',
        durationMs: 6500,
      },
      {
        id: 'c4-b2',
        visual: 'house',
        shot: 'INSERT · BEDROOM INTERCOM',
        location: 'MASTER BEDROOM',
        speaker: 'MARA VOSS · LIVE CHANNEL',
        dialogue: 'You asked me to keep you moving if the memories started to come back. You said the truth would make you stay. I think that is what happened last time.',
        durationMs: 6700,
      },
      {
        id: 'c4-b3',
        visual: 'signal',
        shot: 'CLOSE-UP · INTAKE TRANSCRIPT',
        location: 'UNLISTED RESIDENTIAL FILE',
        speaker: 'ARCHIVE TERMINAL',
        dialogue: 'Guide profile M.VOSS is not a current staff member. Source material: recovered neural impressions. Original subject status: deceased.',
        durationMs: 6900,
      },
    ],
  },
  'chapter-5-intro': {
    id: 'chapter-5-intro',
    chapterIndex: 4,
    label: 'FIELD RECORD · 05',
    title: 'THE OBSERVATION FLOOR',
    subtitle: 'The mall reveals who has been watching.',
    beats: [
      {
        id: 'c5-b1',
        visual: 'mall',
        shot: 'WIDE SHOT · DARK ATRIUM',
        location: 'LEVEL 33 / RUINED CONCOURSE',
        speaker: 'OPERATOR 07 · RECORDER',
        dialogue: 'Every security monitor shows the same room: a control booth behind glass. There is a chair in it. Someone is sitting in the chair, but the image never changes.',
        durationMs: 6600,
      },
      {
        id: 'c5-b2',
        visual: 'mall',
        shot: 'REFLECTION SHOT · MIRROR ARRAY',
        location: 'EAST FOUNTAIN ATRIUM',
        speaker: 'DIRECTOR ROOK · ARCHIVED BRIEFING',
        dialogue: 'Project Threshold was never designed to open a door. It was designed to preserve a decision pattern after the body was gone. We called it continuity.',
        durationMs: 6900,
      },
      {
        id: 'c5-b3',
        visual: 'signal',
        shot: 'INSERT · SOURCE TRACE',
        location: 'NORTH ANCHOR HALL',
        speaker: 'SYSTEM DIAGNOSTIC',
        dialogue: 'Emergency beacon origin confirmed. Source device: Operator 07 field recorder. Transmission timestamp: not yet recorded.',
        durationMs: 6700,
      },
    ],
  },
  'chapter-6-intro': {
    id: 'chapter-6-intro',
    chapterIndex: 5,
    label: 'FINAL RECORD · 06',
    title: 'THE WITNESS',
    subtitle: 'The Predator is not guarding the exit. It is guarding the archive.',
    beats: [
      {
        id: 'c6-b1',
        visual: 'neural',
        shot: 'ESTABLISHING SHOT · CORE CHAMBER',
        location: 'SECTOR OMEGA / NEURAL CONTAINMENT',
        speaker: 'THE WITNESS',
        dialogue: 'I learned every route you took. I learned every door you refused to open. I rebuilt the corridors because you kept choosing to leave.',
        durationMs: 6700,
      },
      {
        id: 'c6-b2',
        visual: 'neural',
        shot: 'CUT-IN · PREDATOR SIGNAL',
        location: 'PREDATOR CORE / MEMORY BUFFER',
        speaker: 'MARA VOSS',
        dialogue: 'The thing following you is the search process. It is made from the last decisions of everyone they lost here. It does not know how to stop looking.',
        durationMs: 7000,
      },
      {
        id: 'c6-b3',
        visual: 'signal',
        shot: 'CLOSE-UP · OPERATOR FILE',
        location: 'CORE ANCHOR / SUBJECT 07',
        speaker: 'THE WITNESS',
        dialogue: 'You were not sent here to recover Mara Voss. You were sent here because your first transmission never reached the outside. This is where it began.',
        durationMs: 7000,
      },
    ],
  },
  epilogue: {
    id: 'epilogue',
    chapterIndex: null,
    label: 'FINAL TRANSMISSION',
    title: 'NO SIGNAL IS EVER LOST',
    subtitle: 'The archive falls silent. The recorder keeps running.',
    beats: [
      {
        id: 'end-b1',
        visual: 'neural',
        shot: 'WIDE SHOT · CORE SHUTDOWN',
        location: 'SECTOR OMEGA / CONTAINMENT FAILURE',
        speaker: 'OPERATOR 07 · RECORDER',
        dialogue: 'The core is dark. The corridors are still. For the first time since entering this place, I cannot hear the facility breathing.',
        durationMs: 6800,
      },
      {
        id: 'end-b2',
        visual: 'signal',
        shot: 'CLOSE-UP · EMPTY CHANNEL',
        location: 'RECORDER CHANNEL 01',
        speaker: 'MARA VOSS · LAST ARCHIVE',
        dialogue: 'You can leave with the truth. You cannot take me with you. Do not let them build another copy and call it rescue.',
        durationMs: 7000,
      },
      {
        id: 'end-b3',
        visual: 'fluorescent',
        shot: 'FINAL FRAME · SERVICE CORRIDOR',
        location: 'OUTSIDE THE SEALED FACILITY',
        speaker: 'UNKNOWN EMERGENCY BEACON',
        dialogue: 'If you can hear this, this is Operator 07. I have found the entrance. I am going in now.',
        durationMs: 7200,
      },
    ],
  },
};

export function getChapterIntroCutscene(chapterIndex: number): StoryCutsceneDefinition {
  const safeIndex = Math.max(0, Math.min(CAMPAIGN_CHAPTERS.length - 1, Math.floor(chapterIndex)));
  return STORY_CUTSCENES[`chapter-${safeIndex + 1}-intro` as StoryCutsceneId];
}

export const STORY_CAMPAIGN_OVERVIEW = {
  title: 'THE LAST SIGNAL',
  logline: 'A recovery operator follows a missing analyst through six impossible environments, only to discover the signal is a recording of his own first transmission.',
  synopsis:
    'In October 1996, the Threshold facility vanished from its own maps. Recovery Operator 07 is sent after a repeating emergency beacon and the missing field analyst Mara Voss. Each sector contains a fragment of the experiment that created the Witness: an autonomous preservation system that rebuilds people from recorded decisions. As the Predator closes in, the operator learns that Mara is an archived consciousness, the monster is the facility’s search process, and the signal has been looping since the first failed recovery.',
  chapters: CAMPAIGN_CHAPTERS.map((chapter) => ({
    index: chapter.index,
    title: chapter.title,
    hook: [
      'A cassette warns the operator not to trust the voice that answers.',
      'The water archive contains thirteen matching biometric identities.',
      'A school PA system calls the operator absent and already transferred.',
      'A residential reconstruction exposes the truth about Mara’s source material.',
      'The mall observation floor traces the beacon to the operator’s own recorder.',
      'The Predator’s origin and the Witness’s purpose are revealed in the core.',
    ][chapter.index],
  })),
} as const;
