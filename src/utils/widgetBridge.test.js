import { describe, it, expect } from 'vitest';
import { MAX_WIDGET_WORDS, buildWidgetSnapshot } from './widgetBridge';

describe('widgetBridge snapshot builder', () => {
  const sampleWords = [
    { id: 'w1', word: 'Abundant', meaningBn: 'প্রচুর', pronunciationBn: 'আবানডান্ট', lessonId: 1 },
    { id: 'w2', word: 'Candid', meaningBn: 'অকপট', pronunciationBn: 'ক্যানডিড', lessonId: 1 },
    { id: 'w3', word: 'Diligent', meaningBn: 'পরিশ্রমী', pronunciationBn: 'ডিলিজেন্ট', lessonId: 2 },
    { id: 'w4', word: 'Eloquent', meaningBn: 'বাগ্মী', pronunciationBn: 'এলোকুয়েন্ট', lessonId: 2 },
  ];

  it('prioritizes due words, then weak words, then learning words, then starters', () => {
    const snapshot = buildWidgetSnapshot({
      uniqueWords: sampleWords,
      masteryData: {
        diligent: 'learning',
        abundant: 'mastered',
      },
      reviewData: {
        eloquent: { last: '2026-05-01', next: '2026-05-05', interval: 4, reps: 2 },
        abundant: { last: '2026-05-09', next: '2026-05-20', interval: 11, reps: 4 },
      },
      difficultIds: ['candid'],
      streak: 8,
      dailyXp: 35,
      dailyGoalXp: 50,
      dueCount: 1,
      learnedCount: 12,
      lastStudyDate: '2026-05-10',
      uiLang: 'bn',
      today: '2026-05-10',
    });

    expect(snapshot.streak).toBe(8);
    expect(snapshot.dailyXp).toBe(35);
    expect(snapshot.dailyGoalXp).toBe(50);
    expect(snapshot.dueCount).toBe(1);
    expect(snapshot.uiLang).toBe('bn');
    expect(snapshot.words.map((w) => w.word)).toEqual([
      'Eloquent', // due
      'Candid', // weak
      'Diligent', // learning
      'Abundant', // starter fallback
    ]);
    expect(snapshot.words[0].isDue).toBe(true);
    expect(snapshot.words[1].isWeak).toBe(true);
  });

  it('caps widget deck size to MAX_WIDGET_WORDS and skips invalid entries', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({
      id: `w-${i}`,
      word: `Word${i}`,
      meaningBn: `অর্থ ${i}`,
      pronunciationBn: `উচ্চারণ ${i}`,
      lessonId: i + 1,
    }));
    many.unshift({ id: 'bad', word: '', meaningBn: '' });

    const snapshot = buildWidgetSnapshot({
      uniqueWords: many,
      today: '2026-05-10',
    });

    expect(snapshot.words).toHaveLength(MAX_WIDGET_WORDS);
    expect(snapshot.words[0].word).toBe('Word0');
  });
});
