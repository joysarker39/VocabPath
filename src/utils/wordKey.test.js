import { describe, it, expect } from 'vitest';
import {
  getWordKey,
  normalizeSpellAnswer,
  migrateLegacyWordStorage,
  buildUniqueWordList,
} from './wordKey.js';
import { buildBackupPayload, parseAndValidateBackup } from './backup.js';
import { diffDaysKey } from './storage.js';

describe('wordKey & spell normalization', () => {
  it('normalizes diacritics, hyphens, apostrophes, and spacing for spell checks', () => {
    expect(normalizeSpellAnswer('facade')).toBe(normalizeSpellAnswer('Façade'));
    expect(normalizeSpellAnswer('naivete')).toBe(normalizeSpellAnswer('Naiveté'));
    expect(normalizeSpellAnswer('precis')).toBe(normalizeSpellAnswer('Précis'));
    expect(normalizeSpellAnswer('even  handed')).toBe(normalizeSpellAnswer('Even-handed'));
  });

  it('migrates legacy per-lesson IDs to canonical word keys keeping highest mastery', () => {
    const allWords = [
      { id: 'L10-s1-w1', word: 'Indispensable', meaningBn: 'অপরিহার্য' },
      { id: 'L99-s1-w4', word: 'indispensable', meaningBn: 'অত্যন্ত জরুরি' },
      { id: 'L10-s1-w2', word: 'Arid', meaningBn: 'শুষ্ক' },
    ];
    const migrated = migrateLegacyWordStorage({
      masteryData: { 'L10-s1-w1': 'learning', 'L99-s1-w4': 'mastered' },
      reviewData: {
        'L10-s1-w1': { last: '2026-12-01', next: '2026-12-03', interval: 2, reps: 1 },
        'L99-s1-w4': { last: '2026-12-10', next: '2026-12-24', interval: 14, reps: 4 },
      },
      difficultIds: ['L10-s1-w1', 'L99-s1-w4', 'L10-s1-w2'],
      allWords,
    });
    expect(migrated.migrated).toBe(true);
    expect(migrated.masteryData).toEqual({ indispensable: 'mastered' });
    expect(migrated.reviewData.indispensable.reps).toBe(4);
    expect(migrated.difficultIds).toEqual(['indispensable', 'arid']);
  });

  it('deduplicates unique word list preferring entries with Bangla pronunciation', () => {
    const unique = buildUniqueWordList([
      { id: 'L1-s1-w1', word: 'Bound', pronunciationBn: '—', meaningBn: 'গমনরত' },
      { id: 'L2-s1-w1', word: 'bound', pronunciationBn: 'বাউন্ড', meaningBn: 'আবদ্ধ' },
    ]);
    expect(unique).toHaveLength(1);
    expect(unique[0].pronunciationBn).toBe('বাউন্ড');
    expect(getWordKey(unique[0])).toBe('bound');
  });
});

describe('backup serializer & validator', () => {
  it('round-trips a versioned backup and preserves empty lastStudyDate', () => {
    const payload = buildBackupPayload({
      masteryData: { arid: 'mastered' },
      reviewData: { arid: { last: '2026-12-20', next: '2027-01-03', interval: 14, reps: 3 } },
      difficultIds: ['frail'],
      wordNotes: { arid: 'Desert is arid' },
      totalXp: 120,
      hearts: 4,
      streak: 3,
      streakFreezes: 2,
      lastStudyDate: '',
      blitzBest: 18,
    });
    const parsed = parseAndValidateBackup(JSON.stringify(payload));
    expect(parsed.masteryData).toEqual({ arid: 'mastered' });
    expect(parsed.wordNotes).toEqual({ arid: 'Desert is arid' });
    expect(parsed.lastStudyDate).toBe('');
    expect(parsed.blitzBest).toBe(18);
  });

  it('rejects malformed JSON and sanitizes invalid field types', () => {
    expect(() => parseAndValidateBackup('{not json')).toThrow(/not valid JSON/i);
    expect(() => parseAndValidateBackup(JSON.stringify({ hello: 'world' }))).toThrow(/VocabPath backup/i);

    const sanitized = parseAndValidateBackup(
      JSON.stringify({
        masteryData: { arid: 'mastered', bad: 'hacked' },
        hearts: 999,
        streakFreezes: -5,
        totalXp: 500,
      })
    );
    expect(sanitized.masteryData).toEqual({ arid: 'mastered' });
    expect(sanitized.hearts).toBe(5);
    expect(sanitized.streakFreezes).toBe(0);
  });
});

describe('diffDaysKey', () => {
  it('computes exact integer day gaps across month/year boundaries', () => {
    expect(diffDaysKey('2026-12-30', '2027-01-02')).toBe(3);
    expect(diffDaysKey('2026-12-24', '2026-12-24')).toBe(0);
  });
});
