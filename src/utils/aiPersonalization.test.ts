import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_NAME_SUGGESTIONS,
  getDefaultAiNameForGender,
  getDefaultVoiceForGender,
  inferGenderFromExampleName,
  inferGenderFromVoice,
  isMaleVoiceName,
  resolvePersonalizationOnGenderChange,
  sanitizeAssistantName,
} from './aiPersonalization';

test('default AI names and voices map Female->ROSHNI/Aoede and Male->ROSHAN/Puck', () => {
  assert.equal(getDefaultAiNameForGender('female'), 'ROSHNI');
  assert.equal(getDefaultAiNameForGender('male'), 'ROSHAN');
  assert.equal(getDefaultVoiceForGender('female'), 'Aoede');
  assert.equal(getDefaultVoiceForGender('male'), 'Puck');
  assert.equal(isMaleVoiceName('Puck'), true);
  assert.equal(isMaleVoiceName('Aoede'), false);
  assert.equal(inferGenderFromVoice('Fenrir'), 'male');
  assert.equal(inferGenderFromVoice('Kore'), 'female');
});

test('paired name suggestions map Sita/Ram, Parbati/Shiva, Muna/Madan, Radha/Krishna cleanly', () => {
  assert.deepEqual(
    AI_NAME_SUGGESTIONS.map((s) => s.name),
    ['Roshni', 'Roshan', 'Sita', 'Ram', 'Parbati', 'Shiva', 'Muna', 'Madan', 'Radha', 'Krishna']
  );
  assert.equal(inferGenderFromExampleName('Sita'), 'female');
  assert.equal(inferGenderFromExampleName('Ram'), 'male');
  assert.equal(inferGenderFromExampleName('Parbati'), 'female');
  assert.equal(inferGenderFromExampleName('Shiva'), 'male');
  assert.equal(inferGenderFromExampleName('Muna'), 'female');
  assert.equal(inferGenderFromExampleName('Madan'), 'male');
  assert.equal(inferGenderFromExampleName('Radha'), 'female');
  assert.equal(inferGenderFromExampleName('Krishna'), 'male');
});

test('switching AI gender updates default name and opposite-gender voice while preserving custom names', () => {
  const toMale = resolvePersonalizationOnGenderChange({
    nextGender: 'male',
    currentName: 'ROSHNI',
    currentVoice: 'Aoede',
  });
  assert.deepEqual(toMale, {
    aiGender: 'male',
    assistantName: 'ROSHAN',
    voiceName: 'Puck',
  });

  const toFemale = resolvePersonalizationOnGenderChange({
    nextGender: 'female',
    currentName: 'ROSHAN',
    currentVoice: 'Puck',
  });
  assert.deepEqual(toFemale, {
    aiGender: 'female',
    assistantName: 'ROSHNI',
    voiceName: 'Aoede',
  });

  const customPreserved = resolvePersonalizationOnGenderChange({
    nextGender: 'male',
    currentName: 'Krishna',
    currentVoice: 'Kore',
  });
  assert.deepEqual(customPreserved, {
    aiGender: 'male',
    assistantName: 'Krishna',
    voiceName: 'Puck',
  });

  const maleVoiceKept = resolvePersonalizationOnGenderChange({
    nextGender: 'male',
    currentName: 'Madan',
    currentVoice: 'Fenrir',
  });
  assert.deepEqual(maleVoiceKept, {
    aiGender: 'male',
    assistantName: 'Madan',
    voiceName: 'Fenrir',
  });
});

test('sanitizeAssistantName trims custom names and falls back cleanly on blank input', () => {
  assert.equal(sanitizeAssistantName('  Parbati  ', 'female'), 'Parbati');
  assert.equal(sanitizeAssistantName('   ', 'female'), 'ROSHNI');
  assert.equal(sanitizeAssistantName('   ', 'male'), 'ROSHAN');
});
