import { shuffle } from './drillBuilder.js';
import { isWordDue } from './srs.js';
import { todayKey } from './storage.js';
import { getMasteryForWord, getReviewForWord, getWordKey, isWordInList } from './wordKey.js';

export const PRACTICE_QUIZ_MODES = {
  meaning: {
    id: 'meaning',
    title: 'Meaning Quiz',
    subtitle: 'English → বাংলা',
    types: ['meaning'],
  },
  reverse: {
    id: 'reverse',
    title: 'Word Quiz',
    subtitle: 'বাংলা → English',
    types: ['reverse'],
  },
  listen: {
    id: 'listen',
    title: 'Listen & Choose',
    subtitle: 'Hear English → বাংলা',
    types: ['listen'],
  },
  spell: {
    id: 'spell',
    title: 'Listen & Spell',
    subtitle: 'Hear it, type it',
    types: ['spell'],
  },
  mixed: {
    id: 'mixed',
    title: 'Mixed Challenge',
    subtitle: 'All question types',
    types: ['meaning', 'reverse', 'cloze', 'listen', 'spell'],
  },
};

export const PRACTICE_SIZES = [10, 20, 30];

export function dedupeByWord(words = []) {
  const seen = new Set();
  const out = [];
  for (const w of words) {
    const key = getWordKey(w);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(w);
  }
  return out;
}

/**
 * Pick up to `count` words with distinct words AND distinct Bangla meanings
 * for Match games and 60-Second Blitz rounds so two right-hand cards never collide.
 */
export function pickDistinctMeaningBatch(words = [], count = 5) {
  const seenWords = new Set();
  const seenMeanings = new Set();
  const out = [];
  for (const w of shuffle(words)) {
    const wk = getWordKey(w);
    const mk = String(w?.meaningBn || '').trim().toLowerCase();
    if (!wk || !mk || seenWords.has(wk) || seenMeanings.has(mk)) continue;
    seenWords.add(wk);
    seenMeanings.add(mk);
    out.push(w);
    if (out.length >= count) break;
  }
  return out;
}

export function buildPracticePool({
  allWords = [],
  masteryData = {},
  reviewData = {},
  difficultIds = [],
  size = 10,
  includeUnseen = true,
  today = todayKey(),
}) {
  const due = [];
  const weak = [];
  const learning = [];
  const familiar = [];
  const mastered = [];
  const unseen = [];

  for (const w of dedupeByWord(allWords)) {
    const review = getReviewForWord(reviewData, w);
    if (isWordDue(review, today)) {
      due.push(w);
    } else if (isWordInList(difficultIds, w)) {
      weak.push(w);
    } else {
      const lvl = getMasteryForWord(masteryData, w);
      if (lvl === 'learning') learning.push(w);
      else if (lvl === 'familiar') familiar.push(w);
      else if (lvl === 'mastered') mastered.push(w);
      else unseen.push(w);
    }
  }

  const ordered = [
    ...shuffle(due),
    ...shuffle(weak),
    ...shuffle(learning),
    ...shuffle(familiar),
    ...shuffle(mastered),
    ...(includeUnseen ? shuffle(unseen) : []),
  ];

  return shuffle(dedupeByWord(ordered).slice(0, size));
}
