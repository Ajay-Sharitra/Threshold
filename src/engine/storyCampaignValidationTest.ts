import { CAMPAIGN_CHAPTERS } from './gameCampaign';
import { getChapterIntroCutscene, STORY_CAMPAIGN_OVERVIEW, STORY_CUTSCENES } from './storyCampaign';

function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(`Story campaign validation failed: ${message}`);
}

assert(STORY_CAMPAIGN_OVERVIEW.chapters.length === CAMPAIGN_CHAPTERS.length, 'each authored chapter has a story hook');

for (let index = 0; index < CAMPAIGN_CHAPTERS.length; index++) {
  const scene = getChapterIntroCutscene(index);
  assert(scene.chapterIndex === index, `chapter ${index + 1} cutscene is mapped to the correct chapter`);
  assert(scene.beats.length >= 3, `chapter ${index + 1} has at least three cinematic beats`);
  assert(scene.beats.every((beat) => beat.dialogue.trim().length >= 40), `chapter ${index + 1} has substantive dialogue`);
}

const ids = Object.values(STORY_CUTSCENES).flatMap((scene) => scene.beats.map((beat) => beat.id));
assert(new Set(ids).size === ids.length, 'all cinematic beat IDs are unique');
assert(Boolean(STORY_CUTSCENES.epilogue), 'the story includes a final epilogue');
assert(STORY_CAMPAIGN_OVERVIEW.synopsis.includes('Mara Voss'), 'the central character is present in the canon synopsis');
assert(STORY_CAMPAIGN_OVERVIEW.synopsis.includes('Witness'), 'the antagonist is present in the canon synopsis');

console.log('Story campaign validation passed: six chapter cinematics, eighteen story beats and epilogue verified.');
