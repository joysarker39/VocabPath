import { describe, it, expect } from 'vitest';
import {
  buildWordDictionary,
  lookupDictionary,
  parseStorySegments,
  extractContextSentence,
  maskWordInSentence,
  findMatchingVocab,
  splitSentenceHighlightParts,
} from './storyParser.js';

describe('storyParser extended', () => {
  const dictWords = [
    { id: 'd1', word: 'Take', pronunciationBn: 'টেইক', meaningBn: 'নেওয়া' },
    { id: 'd2', word: 'Arid', pronunciationBn: 'আ্যারিড', meaningBn: 'অনুর্বর' },
    { id: 'd3', word: 'Conservation', pronunciationBn: 'কনজারভেশন', meaningBn: 'সংরক্ষণ' },
  ];
  const dict = buildWordDictionary(dictWords);

  it('resolves bold token missing from lesson vocab via dictionary lookup', () => {
    const segs = parseStorySegments('এখানে **Taking** শব্দটি আছে।', [], dict);
    const wordSeg = segs.find((s) => s.type === 'word');
    expect(wordSeg).toBeTruthy();
    expect(wordSeg.vocab?.word).toBe('Take');
    expect(lookupDictionary('Taking', dict)?.word).toBe('Take');
  });

  it('makes plain English tokens matching the dictionary tappable and leaves unknown tokens as text', () => {
    const segs = parseStorySegments('UNESCO এবং arid অঞ্চল নিয়ে আলোচনা।', [], dict);
    const wordSegs = segs.filter((s) => s.type === 'word');
    expect(wordSegs).toHaveLength(1);
    expect(wordSegs[0].text).toBe('arid');
    expect(wordSegs[0].plain).toBe(true);
    expect(wordSegs[0].vocab?.word).toBe('Arid');

    const unescoSeg = segs.find((s) => s.text.includes('UNESCO'));
    expect(unescoSeg?.type).toBe('text');
  });

  it('masks bolded inflected form like Petrified for Petrify', () => {
    const masked = maskWordInSentence('দেখে **Petrified** হয়ে', 'Petrify');
    expect(masked).toContain('______');
    expect(masked).not.toContain('Petrified');
  });

  it('returns empty string from extractContextSentence when word only appears as substring', () => {
    expect(extractContextSentence('তার নিজের **Flair** আছে।', 'Air')).toBe('');
  });

  it('returns empty string from maskWordInSentence when word is absent', () => {
    expect(maskWordInSentence('এখানে কোনো লক্ষ্য শব্দ নেই।', 'Pinnacle')).toBe('');
  });

  it('masks repeated occurrences of the target word', () => {
    const masked = maskWordInSentence('একটি **gourd** কিনলাম, **gourd** খুব সস্তা।', 'gourd');
    expect(masked).toBe('একটি ______ কিনলাম, ______ খুব সস্তা।');
  });

  it('prevents broad prefix false positives while matching inflected multi-word phrases', () => {
    const vocab = [
      { id: '1', word: 'Care' },
      { id: '2', word: 'Pass Away' },
      { id: '3', word: 'Stem from' },
      { id: '4', word: 'Even-handed' },
    ];
    expect(findMatchingVocab('Carpet', vocab)).toBeNull();
    expect(findMatchingVocab('Passed Away', vocab)?.word).toBe('Pass Away');
    expect(findMatchingVocab('Stemmed From', vocab)?.word).toBe('Stem from');
    expect(findMatchingVocab('Evenhanded', vocab)?.word).toBe('Even-handed');
  });

  it('highlights only the active target word in a multi-word story sentence', () => {
    const parts = splitSentenceHighlightParts(
      'বিমানটি **Glide** করছিলো এবং **Plummet** হয়ে পড়ে।',
      'Plummet'
    );
    const highlighted = parts.filter((p) => p.highlight).map((p) => p.text);
    expect(highlighted).toEqual(['Plummet']);
    expect(parts.map((p) => p.text).join('')).not.toContain('**');
  });
});
