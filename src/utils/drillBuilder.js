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

/**
 * Pick smart distractors: same lesson first, then similar word length from global pool,
 * so multiple-choice options genuinely sharpen discrimination.
 */
function orderDistractorPool(wordObj, targetWords, allWords) {
  const targetLen = (wordObj.word || '').length;
  const sameLesson = shuffle(targetWords.filter((w) => w.id !== wordObj.id));
  const similarLen = shuffle(
    allWords.filter(
      (w) =>
        w.id !== wordObj.id &&
        w.lessonId !== wordObj.lessonId &&
        Math.abs((w.word || '').length - targetLen) <= 3
    )
  ).slice(0, 24);
  const rest = shuffle(allWords).slice(0, 30);
  return [...sameLesson, ...similarLen, ...rest];
}

export function buildDrillQueue(targetWords, allWords, storyMap, mode, options = {}) {
  const defaultCount =
    mode === 'unified'
      ? Math.min(14, targetWords.length)
      : mode === 'refill'
        ? 10
        : 8;
  const count = options.count || defaultCount;

  let orderedTargets;
  if (options.priorityIds?.length) {
    const pSet = new Set(options.priorityIds);
    const prioritized = shuffle(targetWords.filter((w) => pSet.has(w.id)));
    const others = shuffle(targetWords.filter((w) => !pSet.has(w.id)));
    orderedTargets = [...prioritized, ...others];
  } else {
    orderedTargets = shuffle(targetWords);
  }
  const picked = orderedTargets.slice(0, count);

  const queue = picked.map((wordObj, idx) => {
    const storyText = storyMap.get(`${wordObj.lessonId}-${wordObj.storyIndex}`) || '';
    const rawSentence = extractContextSentence(storyText, wordObj.word);
    const masked = maskWordInSentence(rawSentence, wordObj.word);

    const hasMeaning = Boolean(wordObj.meaningBn && wordObj.meaningBn.trim());

    let qType;
    if (options.types?.length) {
      qType = options.types[idx % options.types.length];
    } else if (mode === 'legendary' || mode === 'boss' || mode === 'jump') {
      qType = idx % 3 === 2 ? 'spell' : idx % 2 === 0 ? 'cloze' : 'meaning';
    } else if (mode === 'refill') {
      qType = idx % 2 === 0 ? 'meaning' : 'cloze';
    } else {
      const pattern = ['cloze', 'meaning', 'listen', 'reverse', 'spell'];
      qType = pattern[idx % pattern.length];
    }

    if ((qType === 'meaning' || qType === 'reverse' || qType === 'listen') && !hasMeaning) {
      qType = 'cloze';
    }
    if (qType === 'cloze' && !masked) {
      qType = hasMeaning ? 'reverse' : 'spell';
    }

    const targetKey = wordObj.word.trim().toLowerCase();
    const targetMeaningKey = (wordObj.meaningBn || '').trim().toLowerCase();
    const candidatePool = orderDistractorPool(wordObj, targetWords, allWords);

    const wordCandidates = candidatePool
      .filter((w) => {
        if (w.word.trim().toLowerCase() === targetKey) return false;
        if (targetMeaningKey && (w.meaningBn || '').trim().toLowerCase() === targetMeaningKey) {
          return false;
        }
        return true;
      })
      .map((w) => w.word);

    const meaningCandidates = candidatePool
      .filter(
        (w) =>
          w.meaningBn &&
          w.meaningBn.trim() &&
          w.word.trim().toLowerCase() !== targetKey &&
          w.meaningBn.trim().toLowerCase() !== targetMeaningKey
      )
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

  if (options.types && options.types.length > 1) {
    return shuffle(queue);
  }
  return queue;
}
