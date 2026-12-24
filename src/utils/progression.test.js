import { describe, it, expect } from 'vitest';
import {
  buildUnits,
  getLessonStageProgress,
  isUnitUnlocked,
  buildWordEchoMap,
  computeDailyQuests,
  computeBadges,
} from './progression.js';

describe('progression', () => {
  const sampleLessons = [
    { id: 10, lessonNumber: 1, label: 'Lesson 1', difficulty: 'Foundation', easeScore: 3.9, theme: 'Nature & Climate', stories: [{ index: 1, text: 'a', vocab: [{ word: 'Rustic' }] }] },
    { id: 2, lessonNumber: 2, label: 'Lesson 2', difficulty: 'Intermediate', easeScore: 3.1, theme: 'Politics & Economy', stories: [{ index: 1, text: 'b', vocab: [{ word: 'Tariff' }] }] },
    { id: 23, lessonNumber: 3, label: 'Lesson 3', difficulty: 'Mastery', easeScore: 2.4, theme: 'Law & Justice', stories: [{ index: 1, text: 'c', vocab: [{ word: 'Apprehend' }] }] },
    { id: 24, lessonNumber: null, label: 'Duplicate Story', difficulty: 'Mastery', easeScore: 2.4, theme: 'Law & Justice', duplicateOf: 23, stories: [{ index: 1, text: 'c', vocab: [{ word: 'Apprehend' }] }] },
    { id: 50, lessonNumber: 4, label: 'Lesson 4', difficulty: 'Foundation', easeScore: 3.7, theme: 'Nature & Climate', stories: [{ index: 1, text: 'd', vocab: [{ word: 'Apprehend' }] }] },
  ];

  it('orders Foundation lessons before Intermediate/Mastery and excludes duplicates', () => {
    const units = buildUnits(sampleLessons, 8);
    const flatIds = units.flatMap((u) => u.lessons.map((l) => l.id));
    expect(flatIds).not.toContain(24);
    expect(units[0].tier).toBe('Foundation');
    expect(units[0].lessons.map((l) => l.id)).toEqual([10, 50]);
  });

  it('tracks 4 core stages and unlocks next unit when unlockedUnitIds includes it', () => {
    const units = buildUnits(sampleLessons, 2);
    expect(isUnitUnlocked(0, units, {}, [], false)).toBe(true);
    expect(isUnitUnlocked(1, units, {}, [], false)).toBe(false);
    expect(isUnitUnlocked(1, units, {}, [units[1].id], false)).toBe(true);

    const p = getLessonStageProgress(10, { 10: { story: true, match: true, cloze: true, spell: true } });
    expect(p.isComplete).toBe(true);
    expect(p.nextStage.id).toBe('legendary');
  });

  it('builds cross-lesson word echo map with clean labels and computes daily quests', () => {
    const echo = buildWordEchoMap(sampleLessons);
    expect(echo.get('apprehend')).toHaveLength(2);
    expect(echo.get('apprehend')[0].lessonLabel).toBe('Lesson 3');
    const quests = computeDailyQuests({ xp: 55, stages: 2, bestCombo: 6 }, 50);
    expect(quests.every((q) => q.done)).toBe(true);
  });

  it('consolidates 1-lesson same-tier theme buckets so no single-lesson boss units form', () => {
    const manyFoundation = [
      ...Array.from({ length: 4 }, (_, i) => ({
        id: i + 1,
        difficulty: 'Foundation',
        easeScore: 3.9 - i * 0.05,
        theme: 'Nature & Climate',
        stories: [{ index: 1, text: 'x', vocab: [{ word: `N${i}` }] }],
      })),
      { id: 100, difficulty: 'Foundation', easeScore: 3.5, theme: 'Everyday Stories', stories: [{ index: 1, text: 'y', vocab: [{ word: 'One' }] }] },
    ];
    const units = buildUnits(manyFoundation, 8);
    expect(units).toHaveLength(1);
    expect(units[0].lessons).toHaveLength(5);

    const badges = computeBadges({ streak: 7, learnedCount: 60, completedLessons: 2, blitzBest: 18 });
    expect(badges.find((b) => b.id === 'streak-7')?.earned).toBe(true);
    expect(badges.find((b) => b.id === 'words-50')?.earned).toBe(true);
    expect(badges.find((b) => b.id === 'blitz-15')?.earned).toBe(true);
    expect(badges.find((b) => b.id === 'words-100')?.earned).toBe(false);
  });
});
