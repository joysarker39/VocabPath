/**
 * Canonical word-key helpers, forgiving spelling normalization, and one-time
 * migration from legacy per-lesson IDs (`L239-s1-w4`) to canonical word keys.
 */

const MASTERY_RANK = {
  new: 0,
  learning: 1,
  familiar: 2,
  mastered: 3,
};

export function getWordKey(wordOrObj) {
  const raw = typeof wordOrObj === 'string' ? wordOrObj : wordOrObj?.word;
  return String(raw || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Forgiving comparison normalization for Listen & Spell drills:
 * - Strips diacritics (`Façade` -> `facade`, `Naiveté` -> `naivete`, `Précis` -> `precis`)
 * - Treats hyphens/underscores equivalently to spaces (`Even-handed` -> `even handed`)
 * - Collapses extra whitespace and lowercases
 */
export function normalizeSpellAnswer(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[-–—_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function getMasteryForWord(masteryData = {}, wordOrObj) {
  if (!masteryData) return 'new';
  const key = getWordKey(wordOrObj);
  const id = typeof wordOrObj === 'object' ? wordOrObj?.id : null;
  if (key && masteryData[key]) return masteryData[key];
  if (id && masteryData[id]) return masteryData[id];
  return 'new';
}

export function getReviewForWord(reviewData = {}, wordOrObj) {
  if (!reviewData) return null;
  const key = getWordKey(wordOrObj);
  const id = typeof wordOrObj === 'object' ? wordOrObj?.id : null;
  if (key && reviewData[key]) return reviewData[key];
  if (id && reviewData[id]) return reviewData[id];
  return null;
}

export function isWordInList(idList = [], wordOrObj) {
  if (!Array.isArray(idList) || !idList.length) return false;
  const key = getWordKey(wordOrObj);
  const id = typeof wordOrObj === 'object' ? wordOrObj?.id : null;
  return (Boolean(key) && idList.includes(key)) || (Boolean(id) && idList.includes(id));
}

const LEGACY_ID_RE = /^(?:L|VT-)\d+-s\d+-w\d+$/i;

/**
 * Deduplicate vocab entries by canonical word key, preferring the entry with
 * the most complete pronunciation/meaning (and lowest lessonNumber).
 */
export function buildUniqueWordList(allWords = []) {
  const byKey = new Map();
  for (const w of allWords) {
    const key = getWordKey(w);
    if (!key) continue;
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, w);
    } else {
      const existingHasPron = existing.pronunciationBn && existing.pronunciationBn !== '—';
      const candHasPron = w.pronunciationBn && w.pronunciationBn !== '—';
      if (!existingHasPron && candHasPron && w.meaningBn) {
        byKey.set(key, w);
      }
    }
  }
  return Array.from(byKey.values());
}

/**
 * Migrate legacy per-lesson-ID records in localStorage (`L12-s1-w3`) to canonical
 * word keys (`indispensable`) so cross-lesson echoes share one mastery/SRS record.
 */
export function migrateLegacyWordStorage({
  masteryData = {},
  reviewData = {},
  difficultIds = [],
  allWords = [],
}) {
  const idToKey = new Map();
  for (const w of allWords) {
    const k = getWordKey(w);
    if (w?.id && k) idToKey.set(w.id, k);
  }

  let migrated = false;

  const nextMastery = {};
  for (const [rawKey, lvl] of Object.entries(masteryData || {})) {
    const mapped = idToKey.get(rawKey) || (LEGACY_ID_RE.test(rawKey) ? null : getWordKey(rawKey));
    if (!mapped) continue;
    if (mapped !== rawKey) migrated = true;
    const prevRank = MASTERY_RANK[nextMastery[mapped]] ?? -1;
    const curRank = MASTERY_RANK[lvl] ?? -1;
    if (curRank > prevRank) nextMastery[mapped] = lvl;
  }

  const nextReview = {};
  for (const [rawKey, rec] of Object.entries(reviewData || {})) {
    if (!rec || typeof rec !== 'object') continue;
    const mapped = idToKey.get(rawKey) || (LEGACY_ID_RE.test(rawKey) ? null : getWordKey(rawKey));
    if (!mapped) continue;
    if (mapped !== rawKey) migrated = true;
    const prev = nextReview[mapped];
    if (!prev || (rec.reps || 0) > (prev.reps || 0) || (rec.last || '') > (prev.last || '')) {
      nextReview[mapped] = rec;
    }
  }

  const nextDiffSet = new Set();
  for (const rawId of Array.isArray(difficultIds) ? difficultIds : []) {
    const mapped = idToKey.get(rawId) || (LEGACY_ID_RE.test(rawId) ? null : getWordKey(rawId));
    if (!mapped) continue;
    if (mapped !== rawId) migrated = true;
    nextDiffSet.add(mapped);
  }
  const nextDifficult = Array.from(nextDiffSet);
  if (nextDifficult.length !== (Array.isArray(difficultIds) ? difficultIds.length : 0)) {
    migrated = true;
  }

  return {
    masteryData: nextMastery,
    reviewData: nextReview,
    difficultIds: nextDifficult,
    migrated,
  };
}
