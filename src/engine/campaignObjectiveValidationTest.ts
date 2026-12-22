import assert from 'node:assert/strict';
import {
  CAMPAIGN_CHAPTERS,
  CHAPTER_OBJECTIVE_PRESENTATION,
  CHAPTER_OBJECTIVE_STEPS,
  type ChapterObjectiveMechanic,
} from './gameCampaign';

const requiredMechanics: ChapterObjectiveMechanic[] = [
  'circuit_breaker',
  'pressure_valve',
  'pa_override',
  'memory_tape',
  'shutter_panel',
  'neural_anchor',
  'water_purification',
  'mirror_alignment',
];

assert.equal(CAMPAIGN_CHAPTERS.length, 6, 'Campaign must retain six chapters');
const usedMechanics = new Set<ChapterObjectiveMechanic>();

for (const chapter of CAMPAIGN_CHAPTERS) {
  assert.equal(chapter.objectives.length, 3, `${chapter.title}: expected three main tasks`);
  const chapterMechanics = new Set(chapter.objectives.map((objective) => objective.mechanic));
  assert.equal(
    chapterMechanics.size,
    3,
    `${chapter.title}: all three objectives must use different mechanics`,
  );

  for (const objective of chapter.objectives) {
    const mechanic = objective.mechanic;
    usedMechanics.add(mechanic);
    const presentation = CHAPTER_OBJECTIVE_PRESENTATION[mechanic];
    const steps = CHAPTER_OBJECTIVE_STEPS[mechanic];
    assert.ok(presentation.noun.length > 3, `${mechanic}: needs a recognizable prop name`);
    assert.ok(presentation.description.length > 20, `${mechanic}: needs an explicit task description`);
    assert.ok(steps.length >= 2, `${mechanic}: must require more than one interaction`);
    assert.ok(steps[0].label.includes('[E]'), `${mechanic}: first action must explain interaction key`);
    for (const step of steps) {
      assert.ok(step.label.length > 6, `${mechanic}: missing action text`);
      assert.ok(['interact', 'confirm', 'left', 'right', 'forward'].includes(step.input));
      assert.ok((step.repetitions ?? 1) >= 1);
    }
  }
}

assert.deepEqual(
  [...usedMechanics].sort(),
  [...requiredMechanics].sort(),
  'The campaign must include all eight physical task types',
);

assert.equal(CHAPTER_OBJECTIVE_STEPS.pressure_valve[1].input, 'right');
assert.equal(CHAPTER_OBJECTIVE_STEPS.pressure_valve[1].repetitions, 3);
assert.ok(CHAPTER_OBJECTIVE_STEPS.pa_override.some((step) => step.input === 'left'));
assert.ok(CHAPTER_OBJECTIVE_STEPS.pa_override.some((step) => step.input === 'right'));
assert.equal(CHAPTER_OBJECTIVE_STEPS.shutter_panel[1].input, 'forward');
assert.equal(CHAPTER_OBJECTIVE_STEPS.shutter_panel[1].repetitions, 3);
assert.equal(CHAPTER_OBJECTIVE_STEPS.neural_anchor[1].input, 'confirm');
assert.equal(CHAPTER_OBJECTIVE_STEPS.neural_anchor[1].repetitions, 2);
assert.equal(CHAPTER_OBJECTIVE_STEPS.water_purification[1].input, 'forward');
assert.equal(CHAPTER_OBJECTIVE_STEPS.water_purification[1].repetitions, 3);
assert.equal(CHAPTER_OBJECTIVE_STEPS.mirror_alignment[1].input, 'left');
assert.equal(CHAPTER_OBJECTIVE_STEPS.mirror_alignment[2].input, 'right');

console.log('[PASS] Campaign objective variety: 6 chapters, 18 objective slots, 8 unique physical mechanics, distinct task types per chapter, and action-specific inputs.');
