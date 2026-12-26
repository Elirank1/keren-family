import type { PromptType, RecordingAttempt } from './types';

/** Hebrew name of what the child produced, for lists and reports. */
export const PROMPT_LABEL: Record<PromptType, string> = {
  isolated_sound: 'צליל',
  syllable: 'הברה',
  word: 'מילה',
  phrase: 'צירוף',
  sentence: 'משפט',
  story: 'סיפור',
};

/** The production ladder in order, for tables that list every rung. */
export const PROMPT_ORDER: PromptType[] = ['isolated_sound', 'syllable', 'word', 'phrase', 'sentence', 'story'];

/** What an attempt was about, in words, for parent and clinician lists. */
export async function attemptItemLabel(
  a: Pick<RecordingAttempt, 'wordId' | 'sentenceId' | 'syllableId' | 'phraseId' | 'storyId' | 'promptType'>,
): Promise<string> {
  const { repo } = await import('@/db/repo');
  if (a.wordId) return (await repo.getWord(a.wordId))?.text ?? a.wordId;
  if (a.sentenceId) return (await repo.getSentence(a.sentenceId))?.text ?? a.sentenceId;
  if (a.phraseId) return (await repo.getPhrase(a.phraseId))?.text ?? a.phraseId;
  if (a.storyId) return `📖 ${(await repo.getStory(a.storyId))?.title ?? a.storyId}`;
  if (a.syllableId) {
    const { seedSyllables } = await import('@/content/syllables');
    return seedSyllables.find((x) => x.id === a.syllableId)?.text ?? a.syllableId;
  }
  return 'הצליל לבד';
}
