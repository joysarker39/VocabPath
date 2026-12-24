import { describe, it, expect } from 'vitest';
import {
  parseStorySegments,
  splitStoryParagraphs,
  extractContextSentence,
  maskWordInSentence,
} from './storyParser.js';
import { applySrsRating, isWordDue, getWordMemoryStrength } from './srs.js';

describe('storyParser', () => {
  const vocab = [
    { id: 'VT-11-s1-w1', word: 'Pinnacle', pronunciationBn: 'পিনাকল', meaningBn: 'চূড়া, শৃঙ্গ' },
    { id: 'VT-1-s2-w11', word: 'adorned', pronunciationBn: '—', meaningBn: 'অলঙ্কৃত করা' },
  ];

  it('splits bold words into interactive word segments and links inflections', () => {
    const segs = parseStorySegments('এভারেস্ট সর্বোচ্চ **pinnacle**, অলংকার **Adorn** করেছিল।', vocab);
    const wordSegs = segs.filter((s) => s.type === 'word');
    expect(wordSegs).toHaveLength(2);
    expect(wordSegs[0].vocab?.word).toBe('Pinnacle');
    expect(wordSegs[1].vocab?.word).toBe('adorned');
  });

  it('extracts and masks the sentence containing a target word', () => {
    const story = 'প্রথম বাক্য। দ্বিতীয় বাক্যে **Pinnacle** শব্দটি আছে।';
    const sentence = extractContextSentence(story, 'Pinnacle');
    expect(sentence).toContain('**Pinnacle**');
    expect(maskWordInSentence(sentence, 'Pinnacle')).toBe('দ্বিতীয় বাক্যে ______ শব্দটি আছে।');
  });

  it('chunks multi-sentence Bengali stories into readable paragraphs', () => {
    const longStory = 'প্রথম বাক্য। দ্বিতীয় বাক্য। তৃতীয় বাক্য। চতুর্থ বাক্য। পঞ্চম বাক্য।';
    const paras = splitStoryParagraphs(longStory, 3);
    expect(paras).toHaveLength(2);
    expect(paras[0]).toHaveLength(3);
    expect(paras[1]).toHaveLength(2);
  });
});

describe('srs', () => {
  it('advances mastery level and interval on good rating', () => {
    const base = new Date('2026-12-04T10:00:00');
    const r1 = applySrsRating('new', null, 'good', base);
    expect(r1.level).toBe('learning');
    expect(r1.review.interval).toBe(2);
    expect(r1.review.next).toBe('2026-12-06');
  });

  it('resets interval on again rating', () => {
    const base = new Date('2026-12-04T10:00:00');
    const r = applySrsRating('familiar', { interval: 6, reps: 2 }, 'again', base);
    expect(r.level).toBe('learning');
    expect(r.review.interval).toBe(1);
    expect(isWordDue({ next: '2026-12-04' }, '2026-12-04')).toBe(true);
  });

  it('promotes missed new words to learning so they stay visible in Word Vault', () => {
    const base = new Date('2026-12-04T10:00:00');
    const r = applySrsRating('new', null, 'again', base);
    expect(r.level).toBe('learning');
    expect(r.review.interval).toBe(1);
  });

  it('computes memory strength status for overdue, due, fading, and strong reviews', () => {
    expect(getWordMemoryStrength({ next: '2026-12-02', interval: 6 }, '2026-12-05').status).toBe('overdue');
    expect(getWordMemoryStrength({ next: '2026-12-05', interval: 6 }, '2026-12-05').status).toBe('due');
    expect(getWordMemoryStrength({ next: '2026-12-06', interval: 6 }, '2026-12-05').status).toBe('fading');
    expect(getWordMemoryStrength({ next: '2026-12-18', interval: 14 }, '2026-12-05').status).toBe('strong');
  });
});
