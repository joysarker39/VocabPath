/** Spaced Repetition & Mastery helpers for Vocabulary Trainer. */
import { todayKey, addDaysKey, diffDaysKey } from './storage.js';
import { getMasteryForWord } from './wordKey.js';

export const MASTERY_LEVELS = ['new', 'learning', 'familiar', 'mastered'];

export const MASTERY_META = {
  new: { label: 'New', color: 'slate' },
  learning: { label: 'Learning', color: 'amber' },
  familiar: { label: 'Familiar', color: 'sky' },
  mastered: { label: 'Mastered', color: 'emerald' },
};

const BASE_INTERVALS = {
  new: 1,
  learning: 2,
  familiar: 6,
  mastered: 14,
};

/**
 * Apply an SRS rating ('again' | 'hard' | 'good' | 'easy') to a word's current mastery & review record.
 */
export function applySrsRating(currentLevel = 'new', currentReview = null, rating = 'good', baseDate = new Date()) {
  const idx = Math.max(0, MASTERY_LEVELS.indexOf(currentLevel));
  const prevInterval = currentReview?.interval || 1;
  let nextIdx = idx;
  let nextInterval = 1;

  if (rating === 'again') {
    // Once a learner encounters and misses a word, keep it in 'learning' so it remains visible in the Vault
    nextIdx = idx <= 1 ? 1 : Math.max(1, idx - 1);
    nextInterval = 1;
  } else if (rating === 'hard') {
    nextIdx = idx === 0 ? 1 : idx;
    nextInterval = Math.max(1, Math.round(prevInterval * 1.3));
  } else if (rating === 'good') {
    nextIdx = Math.min(MASTERY_LEVELS.length - 1, idx + 1);
    const nextLevelName = MASTERY_LEVELS[nextIdx];
    nextInterval = Math.max(BASE_INTERVALS[nextLevelName], Math.round(prevInterval * 2));
  } else if (rating === 'easy') {
    nextIdx = Math.min(MASTERY_LEVELS.length - 1, idx + 2);
    const nextLevelName = MASTERY_LEVELS[nextIdx];
    nextInterval = Math.max(BASE_INTERVALS[nextLevelName] + 2, Math.round(prevInterval * 2.6));
  }

  nextInterval = Math.min(45, Math.max(1, nextInterval));
  const nextLevel = MASTERY_LEVELS[nextIdx];

  return {
    level: nextLevel,
    review: {
      last: todayKey(baseDate),
      next: addDaysKey(nextInterval, baseDate),
      interval: nextInterval,
      reps: (currentReview?.reps || 0) + 1,
    },
  };
}

export function isWordDue(review, today = todayKey()) {
  if (!review || !review.next) return false;
  return review.next <= today;
}

/**
 * Estimate visual memory freshness for a reviewed word so learners can spot fading vocabulary.
 */
export function getWordMemoryStrength(review, today = todayKey()) {
  if (!review || !review.next) {
    return { status: 'new', label: 'New', pct: 0, daysUntilDue: null };
  }
  const daysUntilDue = diffDaysKey(today, review.next);
  const interval = Math.max(1, review.interval || 1);
  if (daysUntilDue < 0) {
    return { status: 'overdue', label: `${Math.abs(daysUntilDue)}d overdue`, pct: 12, daysUntilDue };
  }
  if (daysUntilDue === 0) {
    return { status: 'due', label: 'Due today', pct: 30, daysUntilDue: 0 };
  }
  const ratio = Math.min(1, daysUntilDue / interval);
  const pct = Math.max(35, Math.round(35 + ratio * 65));
  if (daysUntilDue <= 1 || ratio <= 0.35) {
    return { status: 'fading', label: `Due in ${daysUntilDue}d`, pct, daysUntilDue };
  }
  return { status: 'strong', label: `Strong (${daysUntilDue}d)`, pct, daysUntilDue };
}

export function getLessonStats(lesson, masteryData) {
  const words = lesson.stories.flatMap((s) => s.vocab);
  let mastered = 0;
  let familiar = 0;
  let learning = 0;
  for (const w of words) {
    const lvl = getMasteryForWord(masteryData, w);
    if (lvl === 'mastered') mastered++;
    else if (lvl === 'familiar') familiar++;
    else if (lvl === 'learning') learning++;
  }
  const learned = mastered + familiar;
  const total = words.length;
  const pct = total ? Math.round((learned / total) * 100) : 0;
  return { total, mastered, familiar, learning, learned, pct };
}
