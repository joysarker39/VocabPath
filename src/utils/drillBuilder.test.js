import { describe, it, expect } from 'vitest';
import { buildDistinctOptions, buildDrillQueue } from './drillBuilder.js';

describe('drillBuilder', () => {
  it('builds deduplicated options without empty strings or duplicate answers', () => {
    const opts = buildDistinctOptions('Pinnacle', ['Pinnacle', 'pinnacle', '', 'Chasm', 'Chasm', 'Arduous', 'Entice'], 4);
    expect(opts).toHaveLength(4);
    expect(new Set(opts.map((o) => o.toLowerCase())).size).toBe(4);
    expect(opts).toContain('Pinnacle');
  });

  it('falls back from meaning drill to cloze when meaningBn is empty', () => {
    const targetWords = [
      { id: 'w1', lessonId: 1, storyIndex: 1, word: 'Pinnacle', meaningBn: 'চূড়া' },
      { id: 'w2', lessonId: 1, storyIndex: 1, word: 'Unequivocally', meaningBn: '' },
    ];
    const allWords = [
      ...targetWords,
      { id: 'w3', lessonId: 1, storyIndex: 1, word: 'Arduous', meaningBn: 'কঠিন' },
      { id: 'w4', lessonId: 1, storyIndex: 1, word: 'Chasm', meaningBn: 'গভীর খাদ' },
      { id: 'w5', lessonId: 1, storyIndex: 1, word: 'Entice', meaningBn: 'প্রলুব্ধ করা' },
    ];
    const storyMap = new Map([['1-1', 'এভারেস্ট সর্বোচ্চ **Pinnacle** এবং **Unequivocally** বিশাল।']]);
    const q = buildDrillQueue(targetWords, allWords, storyMap, 'refill');
    const emptyMeaningItem = q.find((item) => item.wordObj.id === 'w2');
    expect(emptyMeaningItem.type).not.toBe('meaning');
    expect(emptyMeaningItem.wordOptions).toHaveLength(4);
  });

  it('respects count option and defaults refill to up to 10 drills', () => {
    const targetWords = Array.from({ length: 12 }, (_, i) => ({
      id: `w${i}`,
      lessonId: 1,
      storyIndex: 1,
      word: `Term${i}`,
      meaningBn: `অর্থ${i}`,
    }));
    const storyMap = new Map([['1-1', targetWords.map((w) => `**${w.word}**`).join(' ')]]);
    expect(buildDrillQueue(targetWords, targetWords, storyMap, 'practice', { count: 12 })).toHaveLength(12);
    expect(buildDrillQueue(targetWords, targetWords, storyMap, 'refill')).toHaveLength(10);
  });

  it('supports reverse quiz type and excludes duplicate-word meanings from distractors', () => {
    const targetWords = [
      { id: 'w1', lessonId: 1, storyIndex: 1, word: 'Pinnacle', meaningBn: 'চূড়া' },
    ];
    const allWords = [
      ...targetWords,
      { id: 'w1-dup', lessonId: 2, storyIndex: 1, word: 'pinnacle', meaningBn: 'শিখর' },
      { id: 'w2', lessonId: 1, storyIndex: 1, word: 'Arduous', meaningBn: 'কঠিন' },
      { id: 'w3', lessonId: 1, storyIndex: 1, word: 'Chasm', meaningBn: 'গভীর খাদ' },
      { id: 'w4', lessonId: 1, storyIndex: 1, word: 'Entice', meaningBn: 'প্রলুব্ধ করা' },
      { id: 'w5', lessonId: 1, storyIndex: 1, word: 'Frail', meaningBn: 'দুর্বল' },
    ];
    const storyMap = new Map([['1-1', 'এভারেস্ট সর্বোচ্চ **Pinnacle**।']]);

    const rev = buildDrillQueue(targetWords, allWords, storyMap, 'practice', { types: ['reverse'] });
    expect(rev[0].type).toBe('reverse');
    expect(rev[0].wordOptions).toContain('Pinnacle');

    const mean = buildDrillQueue(targetWords, allWords, storyMap, 'practice', { types: ['meaning'] });
    expect(mean[0].meaningOptions).toContain('চূড়া');
    expect(mean[0].meaningOptions).not.toContain('শিখর');
  });

  it('falls back from cloze to reverse when target word is not in the story', () => {
    const targetWords = [
      { id: 'w1', lessonId: 1, storyIndex: 1, word: 'Air', meaningBn: 'বাতাস' },
    ];
    const allWords = [
      ...targetWords,
      { id: 'w2', lessonId: 1, storyIndex: 1, word: 'Arduous', meaningBn: 'কঠিন' },
      { id: 'w3', lessonId: 1, storyIndex: 1, word: 'Chasm', meaningBn: 'গভীর খাদ' },
      { id: 'w4', lessonId: 1, storyIndex: 1, word: 'Entice', meaningBn: 'প্রলুব্ধ করা' },
    ];
    const storyMap = new Map([['1-1', 'তার নিজের **Flair** আছে।']]);
    const q = buildDrillQueue(targetWords, allWords, storyMap, 'practice', { types: ['cloze'] });
    expect(q[0].type).toBe('reverse');
    expect(q[0].masked).toBe('');
  });

  it('supports listen drill type and quizzes full 12-word unified lessons', () => {
    const targetWords = Array.from({ length: 12 }, (_, i) => ({
      id: `w${i}`,
      lessonId: 1,
      storyIndex: 1,
      word: `Vocab${i}`,
      meaningBn: `বাংলা অর্থ ${i}`,
    }));
    const storyMap = new Map([['1-1', targetWords.map((w) => `**${w.word}**`).join(' ')]]);
    const listenQ = buildDrillQueue(targetWords.slice(0, 2), targetWords, storyMap, 'practice', {
      count: 2,
      types: ['listen'],
    });
    expect(listenQ.every((d) => d.type === 'listen' && d.meaningOptions.length === 4)).toBe(true);

    const unifiedQ = buildDrillQueue(targetWords, targetWords, storyMap, 'unified');
    expect(unifiedQ).toHaveLength(12);
  });
});
