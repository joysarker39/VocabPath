import { shuffle } from './drillBuilder.js';
import { isWordDue } from './srs.js';
import { todayKey } from './storage.js';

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
    types: ['meaning', 'reverse', 'cloze', 'spell'],
  },
};

export const PRACTICE_SIZES = [10, 20, 30];

export function dedupeByWord(words = []) {
  const seen = new Set();
  const out = [];
  for (const w of words) {
    const key = String(w?.word || '').trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(w);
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
  const weakSet = new Set(difficultIds);
  const due = [];
  const weak = [];
  const learning = [];
  const familiar = [];
  const mastered = [];
  const unseen = [];

  for (const w of allWords) {
    if (isWordDue(reviewData[w.id], today)) {
      due.push(w);
    } else if (weakSet.has(w.id)) {
      weak.push(w);
    } else {
      const lvl = masteryData[w.id];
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
