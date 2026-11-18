import type { RoshniSettings } from '../types/roshni';

export type AiGender = 'female' | 'male';
export type AiVoiceName = RoshniSettings['voiceName'];

export const FEMALE_VOICES: ReadonlyArray<{ id: AiVoiceName; label: string }> = [
  { id: 'Aoede', label: 'Aoede (Female · Realistic & Warm)' },
  { id: 'Kore', label: 'Kore (Female · Clear & Bright)' },
  { id: 'Leda', label: 'Leda (Female · Soft & Gentle)' },
  { id: 'Zephyr', label: 'Zephyr (Female · Energetic)' },
];

export const MALE_VOICES: ReadonlyArray<{ id: AiVoiceName; label: string }> = [
  { id: 'Puck', label: 'Puck (Male · Confident & Crisp)' },
  { id: 'Fenrir', label: 'Fenrir (Male · Deep & Calm)' },
  { id: 'Charon', label: 'Charon (Male · Steady & Authoritative)' },
];

export const AI_NAME_SUGGESTIONS: ReadonlyArray<{ name: string; gender: AiGender }> = [
  { name: 'Roshni', gender: 'female' },
  { name: 'Roshan', gender: 'male' },
  { name: 'Sita', gender: 'female' },
  { name: 'Ram', gender: 'male' },
  { name: 'Parbati', gender: 'female' },
  { name: 'Shiva', gender: 'male' },
  { name: 'Muna', gender: 'female' },
  { name: 'Madan', gender: 'male' },
  { name: 'Radha', gender: 'female' },
  { name: 'Krishna', gender: 'male' },
];

export const ALL_AI_NAME_EXAMPLES = AI_NAME_SUGGESTIONS.map((s) => s.name);

export const AI_NAME_EXAMPLES_BY_GENDER: Record<AiGender, readonly string[]> = {
  female: ['Roshni', 'Sita', 'Parbati', 'Muna', 'Radha'],
  male: ['Roshan', 'Ram', 'Shiva', 'Madan', 'Krishna'],
};

const MALE_EXAMPLE_SET = new Set<string>(
  AI_NAME_SUGGESTIONS.filter((s) => s.gender === 'male').map((s) => s.name.toLowerCase())
);

const MALE_VOICE_SET = new Set<string>(['Puck', 'Fenrir', 'Charon']);

export function inferGenderFromExampleName(name: string, fallback: AiGender = 'female'): AiGender {
  const lower = name.trim().toLowerCase();
  if (MALE_EXAMPLE_SET.has(lower)) return 'male';
  if (AI_NAME_SUGGESTIONS.some((s) => s.gender === 'female' && s.name.toLowerCase() === lower)) {
    return 'female';
  }
  return fallback;
}

export function getDefaultAiNameForGender(gender: AiGender): string {
  return gender === 'male' ? 'ROSHAN' : 'ROSHNI';
}

export function getDefaultVoiceForGender(gender: AiGender): AiVoiceName {
  return gender === 'male' ? 'Puck' : 'Aoede';
}

export function isMaleVoiceName(voiceName?: string): boolean {
  return Boolean(voiceName && MALE_VOICE_SET.has(voiceName));
}

export function inferGenderFromVoice(voiceName?: string): AiGender {
  return isMaleVoiceName(voiceName) ? 'male' : 'female';
}

export function sanitizeAssistantName(raw: string, fallbackGender: AiGender): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 32);
  return cleaned || getDefaultAiNameForGender(fallbackGender);
}

/**
 * Resolves AI Name and Voice automatically when switching AI Gender between Female & Male:
 * - Always switches to a voice matching the target gender (Aoede for Female, Puck for Male)
 *   if the current voice belongs to the opposite gender.
 * - Automatically flips default names (ROSHNI <-> ROSHAN) unless the user entered a custom name.
 */
export function resolvePersonalizationOnGenderChange(params: {
  nextGender: AiGender;
  currentName: string;
  currentVoice: AiVoiceName;
}): {
  aiGender: AiGender;
  assistantName: string;
  voiceName: AiVoiceName;
} {
  const { nextGender, currentName, currentVoice } = params;
  const trimmedName = currentName.trim();
  const isDefaultFemaleName = trimmedName.toUpperCase() === 'ROSHNI';
  const isDefaultMaleName = trimmedName.toUpperCase() === 'ROSHAN';

  const assistantName =
    !trimmedName || isDefaultFemaleName || isDefaultMaleName
      ? getDefaultAiNameForGender(nextGender)
      : trimmedName.slice(0, 32);

  const currentVoiceIsMale = isMaleVoiceName(currentVoice);
  const voiceMatchesGender =
    (nextGender === 'male' && currentVoiceIsMale) ||
    (nextGender === 'female' && !currentVoiceIsMale);

  const voiceName = voiceMatchesGender ? currentVoice : getDefaultVoiceForGender(nextGender);

  return {
    aiGender: nextGender,
    assistantName,
    voiceName,
  };
}
