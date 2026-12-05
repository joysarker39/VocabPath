import { extractContextSentence, maskWordInSentence } from './storyParser.js';

export function shuffle(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * Build a deduplicated list of `count` options guaranteed to contain `correctValue`.
 */
export function buildDistinctOptions(correctValue, candidatePool, count = 4) {
  const seen = new Set([correctValue.trim().toLowerCase()]);
  const distractors = [];
  for (const item of candidatePool) {
    const clean = String(item || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    distractors.push(clean);
    if (distractors.length >= count - 1) break;
  }
  return shuffle([correctValue.trim(), ...distractors]);
}

export function buildDrillQueue(targetWords, allWords, storyMap, mode) {
  const picked = shuffle(targetWords).slice(0, mode === 'refill' ? 6 : 8);
  const allOtherPool = shuffle(allWords);

  return picked.map((wordObj, idx) => {
    const storyText = storyMap.get(`${wordObj.lessonId}-${wordObj.storyIndex}`) || '';
    const rawSentence = extractContextSentence(storyText, wordObj.word);
    const masked =
      maskWordInSentence(rawSentence, wordObj.word) ||
      (wordObj.meaningBn ? `Meaning: "${wordObj.meaningBn}"` : 'Fill in the matching word');

    const hasMeaning = Boolean(wordObj.meaningBn && wordObj.meaningBn.trim());

    let qType =
      mode === 'legendary' || mode === 'boss' || mode === 'jump'
        ? idx % 3 === 2
          ? 'spell'
          : idx % 2 === 0
            ? 'cloze'
            : 'meaning'
        : mode === 'refill'
          ? idx % 2 === 0
            ? 'meaning'
            : 'cloze'
          : idx % 4 === 3
            ? 'spell'
            : idx % 2 === 0
              ? 'cloze'
              : 'meaning';

    if (qType === 'meaning' && !hasMeaning) {
      qType = 'cloze';
    }

    const wordCandidates = allOtherPool
      .filter((w) => w.word.toLowerCase() !== wordObj.word.toLowerCase())
      .map((w) => w.word);
    const meaningCandidates = allOtherPool
      .filter((w) => w.meaningBn && w.meaningBn.trim())
      .map((w) => w.meaningBn);

    return {
      key: `${wordObj.id}-${idx}`,
      type: qType,
      wordObj,
      masked,
      wordOptions: buildDistinctOptions(wordObj.word, wordCandidates, 4),
      meaningOptions: hasMeaning
        ? buildDistinctOptions(wordObj.meaningBn, meaningCandidates, 4)
        : [],
      isRetry: false,
    };
  });
}
