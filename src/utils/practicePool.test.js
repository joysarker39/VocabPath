import { describe, it, expect } from 'vitest';
import { dedupeByWord, buildPracticePool } from './practicePool.js';

describe('practicePool', () => {
  it('deduplicates words case-insensitively keeping the first entry', () => {
    const out = dedupeByWord([
      { id: '1', word: 'Arid' },
      { id: '2', word: ' arid ' },
      { id: '3', word: '' },
      { id: '4', word: 'Frail' },
    ]);
    expect(out.map((w) => w.id)).toEqual(['1', '4']);
  });

  it('picks due words before unseen words', () => {
    const allWords = [
      { id: 'd1', word: 'DueOne' },
      { id: 'd2', word: 'DueTwo' },
      { id: 'u1', word: 'UnseenOne' },
      { id: 'u2', word: 'UnseenTwo' },
      { id: 'u3', word: 'UnseenThree' },
      { id: 'u4', word: 'UnseenFour' },
      { id: 'u5', word: 'UnseenFive' },
    ];
    const reviewData = {
      d1: { next: '2026-12-01' },
      d2: { next: '2026-12-05' },
    };
    const pool = buildPracticePool({
      allWords,
      reviewData,
      size: 2,
      today: '2026-12-05',
    });
    const ids = pool.map((w) => w.id).sort();
    expect(ids).toEqual(['d1', 'd2']);
  });

  it('excludes new words when includeUnseen is false', () => {
    const allWords = [
      { id: 'l1', word: 'Learned' },
      { id: 'n1', word: 'UnseenOne' },
      { id: 'n2', word: 'UnseenTwo' },
    ];
    const pool = buildPracticePool({
      allWords,
      masteryData: { l1: 'learning', n1: 'new' },
      size: 10,
      includeUnseen: false,
      today: '2026-12-05',
    });
    expect(pool.map((w) => w.id)).toEqual(['l1']);
  });

  it('respects the requested size limit', () => {
    const allWords = Array.from({ length: 20 }, (_, i) => ({
      id: `w${i}`,
      word: `Word${i}`,
    }));
    const pool = buildPracticePool({ allWords, size: 7, today: '2026-12-05' });
    expect(pool).toHaveLength(7);
  });
});
