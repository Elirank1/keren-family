import type {
  PracticePhase,
  AgeBand,
  ContrastItem,
  GeneratedMission,
  InterventionMode,
  MissionRequest,
  MissionStep,
  PracticePhrase,
  PracticeSentence,
  PracticeStory,
  PracticeSyllable,
  PracticeWord,
  WordPosition,
} from './types';
import type { LaviMissionMeta, NivMissionMeta } from '@/content';
import { makeRng, seededShuffle } from './rng';
import { uid, nowIso } from './ids';
import { targetWords } from './targets';
import { FOILS } from '@/content/foils';

export interface MissionEngineInput extends MissionRequest {
  words: PracticeWord[];
  sentences: PracticeSentence[];
  /** Syllable level content (generated). */
  syllables?: PracticeSyllable[];
  /** Phrase level content. */
  phrases?: PracticePhrase[];
  /** Conversation level: stories the reading child reads aloud. */
  stories?: PracticeStory[];
  laviMeta?: LaviMissionMeta;
  nivMeta?: NivMissionMeta;
  avoidWords: string[];
  /** Word ids that have a recorded model audio — preferred but never required. */
  wordsWithModelAudio?: Set<string>;
  bossSentenceIds?: string[];
  rewardId: string;
  /** Clinician's weekly focus position — biases word selection when set. */
  focusPosition?: WordPosition;
  /** Clinician-selected intervention mode. Defaults to 'unset' (neutral path). */
  mode?: InterventionMode;
  /** Share of items concentrated on the focus position (0..1). Default 0.66. */
  focusRatio?: number;
  /**
   * Contrast items the clinician has BOTH enabled AND approved. The engine adds
   * a contrast step only for minimal_pairs / integrated modes and only when this
   * list is non-empty — so contrast work never activates on its own.
   */
  enabledContrastItems?: ContrastItem[];
  /** Productions per target (clinician's maxRepetitions). Default 3; the service passes 5 for the school-age child. */
  repsPerWord?: number;
  /** Support level derived from recent parent ratings. Default acquisition. */
  phase?: PracticePhase;
}

const POSITION_ORDER = ['initial', 'medial', 'final'] as const;

// Select practice words for a mission honoring all engine rules:
//  - age band, enabled words, avoided words filtered out
//  - position mixing when possible
//  - no word appears more than twice
//  - prefer words that have model audio (stable, never blocking)
export function selectWords(
  words: PracticeWord[],
  sound: MissionRequest['sound'],
  ageBand: AgeBand,
  avoidWords: string[],
  maxItems: number,
  rng: () => number,
  wordsWithModelAudio?: Set<string>,
  focusPosition?: WordPosition,
  focusRatio = 0.66,
): PracticeWord[] {
  const avoidSet = new Set(avoidWords);
  const pool = words.filter(
    (w) =>
      w.sound === sound &&
      (w.enabled ?? true) &&
      w.ageBands.includes(ageBand) &&
      !avoidSet.has(w.id) &&
      !avoidSet.has(w.text),
  );

  // Prefer model-audio words first, then shuffle within each tier so we keep
  // variety while honoring the preference.
  const shuffled = seededShuffle(pool, rng);
  const withAudio: PracticeWord[] = [];
  const without: PracticeWord[] = [];
  for (const w of shuffled) {
    if (wordsWithModelAudio?.has(w.id)) withAudio.push(w);
    else without.push(w);
  }
  let ordered = [...withAudio, ...without];

  const selected: PracticeWord[] = [];
  const usedCount = new Map<string, number>();

  // When the clinician set a weekly focus position, deliberately CONCENTRATE on
  // it: front-load words that cover that position so it is over-represented,
  // while still leaving room for the others (we never fully exclude them).
  if (focusPosition) {
    const hasFocus = ordered.filter((w) => w.positions.includes(focusPosition));
    const rest = ordered.filter((w) => !w.positions.includes(focusPosition));
    // Concentrate the clinician-set share of the mission on the focus position.
    const ratio = Math.min(1, Math.max(0, focusRatio));
    const focusTarget = Math.ceil(maxItems * ratio);
    for (const w of hasFocus) {
      if (selected.length >= focusTarget) break;
      selected.push(w);
      usedCount.set(w.id, 1);
    }
    // Remaining slots mix in the other positions for generalization.
    ordered = [...rest, ...hasFocus];
  }

  // Position-mixing greedy pass: walk position buckets round-robin.
  const byPosition = new Map<string, PracticeWord[]>();
  for (const pos of POSITION_ORDER) byPosition.set(pos, []);
  for (const w of ordered) {
    if ((usedCount.get(w.id) ?? 0) > 0) continue; // already taken in focus pass
    const primary = POSITION_ORDER.find((p) => w.positions.includes(p)) ?? 'initial';
    byPosition.get(primary)!.push(w);
  }

  let exhausted = false;
  while (selected.length < maxItems && !exhausted) {
    let addedThisRound = false;
    for (const pos of POSITION_ORDER) {
      if (selected.length >= maxItems) break;
      const bucket = byPosition.get(pos)!;
      const next = bucket.shift();
      if (next && (usedCount.get(next.id) ?? 0) < 2) {
        selected.push(next);
        usedCount.set(next.id, (usedCount.get(next.id) ?? 0) + 1);
        addedThisRound = true;
      }
    }
    if (!addedThisRound) exhausted = true;
  }

  // If under target (small pool), allow a single controlled repeat up to twice.
  if (selected.length < maxItems && pool.length > 0) {
    const repeatable = seededShuffle(pool, rng);
    for (const w of repeatable) {
      if (selected.length >= maxItems) break;
      if ((usedCount.get(w.id) ?? 0) < 2) {
        selected.push(w);
        usedCount.set(w.id, (usedCount.get(w.id) ?? 0) + 1);
      }
    }
  }

  return selected;
}

export function generateMission(input: MissionEngineInput): GeneratedMission {
  const seed = input.seed ?? `${input.childId}:${input.sound}:default`;
  const rng = makeRng(seed);

  const selected = selectWords(
    input.words,
    input.sound,
    input.ageBand,
    input.avoidWords,
    input.maxItems,
    rng,
    input.wordsWithModelAudio,
    input.focusPosition,
    input.focusRatio,
  );

  // Mode drives composition. 'unset' (default) keeps the neutral practice path.
  const mode = input.mode ?? 'unset';
  const contrastPool = input.enabledContrastItems ?? [];
  // Contrast work activates ONLY for an explicit minimal_pairs / integrated mode
  // AND only when the clinician has enabled+approved contrast items. It is never
  // added on its own, and never inferred from age.
  const wantsContrast =
    (mode === 'minimal_pairs' || mode === 'integrated') && contrastPool.length > 0;
  // Perception-leaning modes open with passive listening before production.
  const perceptionFirst = mode === 'speech_perception' || mode === 'cycles';

  // Build the focused-listening word list for the target sound.
  const buildListeningIds = (seedId?: string): string[] => {
    const pool = seededShuffle(
      input.words.filter(
        (w) =>
          w.sound === input.sound &&
          (w.enabled ?? true) &&
          w.ageBands.includes(input.ageBand),
      ),
      rng,
    ).slice(0, 4);
    return Array.from(new Set([seedId, ...pool.map((w) => w.id)].filter(Boolean) as string[])).slice(0, 4);
  };

  const steps: MissionStep[] = [];
  const reps = Math.max(1, Math.min(input.repsPerWord ?? 3, 8));

  if (input.childId === 'lavi') {
    // School-age arena: briefing → [focused listening] → warm-up → targets at
    // the clinician's level → [contrast] → completion. The LEVEL decides what
    // the child produces (the hierarchy sound → syllable → word → phrase →
    // sentence); it never moves on its own.
    const stage = input.stage ?? 'word';
    steps.push({
      id: uid('step'),
      kind: 'briefing',
      title: input.laviMeta?.title ?? 'משימה',
    });
    if (perceptionFirst || stage === 'listening') {
      const ids = buildListeningIds();
      if (ids.length) steps.push({ id: uid('step'), kind: 'focused_listening', promptType: 'word', wordIds: ids });
    }
    // motor_articulation and the neutral default keep the production warm-up;
    // a pure perception session leads with listening instead.
    const warmup = () => steps.push({ id: uid('step'), kind: 'warmup', promptType: 'isolated_sound', reps: Math.max(3, reps + 1) });
    if (mode !== 'speech_perception') warmup();

    // Sentences for this sound: the mission's own first, then the rest.
    const soundSentences = input.sentences.filter(
      (x) => x.sound === input.sound && x.ageBands.includes(input.ageBand) && (x.enabled ?? true),
    );
    const boss = input.bossSentenceIds ?? [];
    const orderedSentences = [
      ...boss.map((id) => soundSentences.find((x) => x.id === id)).filter((x): x is PracticeSentence => !!x),
      ...seededShuffle(soundSentences.filter((x) => !boss.includes(x.id)), rng),
    ];
    const pushWords = (ws: PracticeWord[]) => {
      for (const w of ws) steps.push({ id: uid('step'), kind: 'word', promptType: 'word', wordId: w.id, reps });
    };
    const live = <T extends { sound: string; enabled?: boolean; ageBands?: AgeBand[] }>(xs: T[] | undefined) =>
      (xs ?? []).filter((x) => x.sound === input.sound && (x.enabled ?? true) && (!x.ageBands || x.ageBands.includes(input.ageBand)));
    const pushSyllables = (n: number) => {
      // Mix positions (start, middle, end); a clinician's focus position gets half.
      const pool = live(input.syllables);
      const byPos = (p: WordPosition) => seededShuffle(pool.filter((x) => x.position === p), rng);
      const order: WordPosition[] = input.focusPosition
        ? [input.focusPosition, ...POSITION_ORDER.filter((p) => p !== input.focusPosition)]
        : ['initial', 'final', 'medial'];
      const queues = order.map(byPos);
      const quota = input.focusPosition ? [Math.ceil(n / 2), Math.floor(n / 4), n - Math.ceil(n / 2) - Math.floor(n / 4)] : [Math.ceil(n * 0.4), Math.ceil(n * 0.35), n];
      const picked: PracticeSyllable[] = [];
      queues.forEach((q, i) => {
        for (const x of q) {
          if (picked.length >= n || picked.filter((y) => y.position === order[i]).length >= quota[i]!) break;
          picked.push(x);
        }
      });
      for (const x of picked) steps.push({ id: uid('step'), kind: 'syllable', promptType: 'syllable', syllableId: x.id, reps });
      return picked.length;
    };
    const pushPhrases = (n: number) => {
      const pool = seededShuffle(live(input.phrases), rng).slice(0, n);
      for (const x of pool) steps.push({ id: uid('step'), kind: 'phrase', promptType: 'phrase', phraseId: x.id, reps });
      return pool.length;
    };
    const pushStory = () => {
      const story = seededShuffle(live(input.stories), rng)[0];
      if (!story) return false;
      // Every target word read aloud is one production, tallied by the parent.
      const n = story.sentences.reduce((k, s) => k + targetWords(s.textWithNikud ?? s.text, input.sound).length, 0);
      steps.push({ id: uid('step'), kind: 'story', promptType: 'story', storyId: story.id, reps: Math.max(1, n) });
      return true;
    };
    const pushSentences = (n: number, sReps: number) => {
      for (const x of orderedSentences.slice(0, n)) {
        steps.push({ id: uid('step'), kind: 'sentence', promptType: 'sentence', sentenceId: x.id, reps: sReps });
      }
    };

    if (stage === 'listening') {
      // Perception first: a second listening round, the sound itself, no words yet.
      const ids = buildListeningIds();
      if (ids.length) steps.push({ id: uid('step'), kind: 'focused_listening', promptType: 'word', wordIds: ids });
    } else if (stage === 'isolated_sound') {
      // The sound alone, in blocks (the warm-up above is the first block).
      for (let k = 0; k < 4; k++) warmup();
    } else if (stage === 'syllable') {
      // Nonsense syllables (sound + vowel), at the start, end and middle; a few
      // of the shortest real words close the session as a bridge to the word level.
      const shortest = [...selected].sort((x, y) => x.text.length - y.text.length);
      if (pushSyllables(8) === 0) {
        // No syllable content (older callers): the sound alone, then short words.
        warmup();
        pushWords(shortest.slice(0, 7));
      } else pushWords(shortest.slice(0, 2));
    } else if (stage === 'word') {
      pushWords(selected);
      pushSentences(1, 2); // one challenge sentence, as before
    } else if (stage === 'phrase') {
      // A few words to warm the sound up, then short phrases, then one sentence.
      const hasPhrases = live(input.phrases).length > 0;
      pushWords(selected.slice(0, hasPhrases ? 4 : 8));
      pushPhrases(6);
      pushSentences(hasPhrases ? 1 : 2, 3);
    } else if (stage === 'conversation' && (input.stories ?? []).length) {
      // Carryover: words and sentences warm up connected speech, then a story
      // read aloud, every target word tallied by the parent.
      pushWords(selected.slice(0, 4));
      pushSentences(2, 3);
      if (!pushStory()) pushSentences(2, 3);
    } else {
      // sentence: fewer single words, more connected speech.
      pushWords(selected.slice(0, 5));
      pushSentences(4, 3);
    }
    if (wantsContrast) {
      steps.push({ id: uid('step'), kind: 'contrast', contrastItemId: contrastPool[0].id });
    }
    steps.push({ id: uid('step'), kind: 'completion' });
  } else {
    // Preschool garden: greeting → [focused listening] → listen&choose →
    // [contrast] → say three → completion.
    steps.push({
      id: uid('step'),
      kind: 'briefing',
      title: input.nivMeta?.title ?? 'גן הצלילים',
    });
    const target = selected[0];
    if (target) {
      // Focused listening (passive): hear the target sound in real words first.
      // Neutral default; a Cycles clinician may reframe it as auditory
      // bombardment. Skipped only for a production-first motor mode.
      if (mode !== 'motor_articulation') {
        const ids = buildListeningIds(target.id);
        if (ids.length) {
          steps.push({ id: uid('step'), kind: 'focused_listening', promptType: 'word', wordIds: ids });
        }
      }
      // Two distractors of the same age band, different word.
      const distractors = seededShuffle(
        input.words.filter(
          (w) => w.id !== target.id && w.ageBands.includes(input.ageBand),
        ),
        rng,
      ).slice(0, 2);
      steps.push({
        id: uid('step'),
        kind: 'listen_choose',
        promptType: 'word',
        wordId: target.id,
        choiceWordIds: seededShuffle(
          [target.id, ...distractors.map((d) => d.id)],
          rng,
        ),
      });
      if (wantsContrast) {
        steps.push({ id: uid('step'), kind: 'contrast', contrastItemId: contrastPool[0].id });
      }
      // "Say it three times": 1 recorded + 2 quick parent-tapped repetitions,
      // for each of up to four target words (~12 productions) — short, playful, dosed.
      for (const w of selected.slice(0, 4)) {
        steps.push({
          id: uid('step'),
          kind: 'say_three',
          promptType: 'word',
          wordId: w.id,
          reps: 3,
        });
      }
      // Closing game — sound hunt (perception): the words just practised hide
      // among pictures with no hissing sound at all; tap and listen to find them.
      const huntWords = selected.slice(0, 3).filter((w) => !!w.id);
      if (huntWords.length >= 2) {
        steps.push({
          id: uid('step'),
          kind: 'sound_hunt',
          promptType: 'word',
          wordIds: huntWords.map((w) => w.id),
          foilIds: seededShuffle(FOILS.map((f) => f.id), rng).slice(0, 6 - huntWords.length),
        });
      }
    }
    steps.push({ id: uid('step'), kind: 'completion' });
  }

  return {
    id: uid('mission'),
    childId: input.childId,
    sound: input.sound,
    title:
      input.childId === 'lavi'
        ? input.laviMeta?.title ?? 'משימה'
        : input.nivMeta?.title ?? 'גן הצלילים',
    estimatedMinutes: input.childId === 'lavi' ? 11 : 5,
    steps,
    rewardId: input.rewardId,
    createdAt: nowIso(),
    phase: input.phase ?? 'acquisition',
  };
}

// The step index (in mission.steps) that marks half the practice, or null for
// short missions where a checkpoint would only interrupt.
export function halfwayStep(mission: GeneratedMission, start: number): number | null {
  const total = mission.steps.slice(start).filter((x) => x.kind !== 'completion').length;
  if (total < 5) return null;
  return start + Math.ceil(total / 2);
}
