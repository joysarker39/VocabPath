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
});
