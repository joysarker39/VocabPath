/**
 * Parse a story paragraph containing **bolded** target words into structured segments,
 * chunk Bengali prose into comfortable paragraphs/sentences, and match tokens back to VocabEntry.
 */

function normalizeToken(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeCompact(str) {
  return normalizeToken(str).replace(/[-\s]+/g, '');
}

export function normalizeWord(str) {
  return normalizeToken(str);
}

/**
 * Generate safe morphological root candidates for an English word token
 * without broad prefix collisions (so e.g. `care` never matches `carpet`).
 */
function getMorphCandidates(word) {
  const w = normalizeToken(word);
  if (!w) return [];
  const out = new Set([w]);
  if (w.length < 3) return [w];

  if (w.endsWith('ies') && w.length > 4) out.add(`${w.slice(0, -3)}y`);
  if (w.endsWith('ied') && w.length > 4) out.add(`${w.slice(0, -3)}y`);
  if (w.endsWith('es') && w.length > 3) out.add(w.slice(0, -2));
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) out.add(w.slice(0, -1));
  if (w.endsWith('ed') && w.length > 3) {
    const stem = w.slice(0, -2);
    out.add(stem);
    out.add(`${stem}e`);
    // Doubled consonant (e.g. stemmed -> stem, stopped -> stop)
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      out.add(stem.slice(0, -1));
    }
  }
  if (w.endsWith('d') && w.length > 3) out.add(w.slice(0, -1));
  if (w.endsWith('ing') && w.length > 4) {
    const stem = w.slice(0, -3);
    out.add(stem);
    out.add(`${stem}e`);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      out.add(stem.slice(0, -1));
    }
  }
  if (w.endsWith('ly') && w.length > 4) {
    out.add(w.slice(0, -2));
  }
  return Array.from(out);
}

function singleWordsMatch(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const setA = new Set(getMorphCandidates(a));
  for (const cand of getMorphCandidates(b)) {
    if (setA.has(cand)) return true;
  }
  return false;
}

function phrasesMatch(normToken, normVocab) {
  if (!normToken || !normVocab) return false;
  if (normToken === normVocab) return true;
  if (normalizeCompact(normToken) === normalizeCompact(normVocab)) return true;

  const tWords = normToken.replace(/-/g, ' ').split(/\s+/).filter(Boolean);
  const vWords = normVocab.replace(/-/g, ' ').split(/\s+/).filter(Boolean);

  if (tWords.length === 1 && vWords.length === 1) {
    return singleWordsMatch(tWords[0], vWords[0]);
  }

  if (tWords.length === vWords.length && tWords.length >= 2) {
    return tWords.every((tw, i) => singleWordsMatch(tw, vWords[i]));
  }

  // Handle dropped leading article in long idioms (e.g. "fairly large number of" vs "A fairly large number of")
  if (tWords.length >= 3 && vWords.length > tWords.length) {
    const joinedV = ` ${vWords.join(' ')} `;
    const joinedT = ` ${tWords.join(' ')} `;
    if (joinedV.includes(joinedT)) return true;
  }

  return false;
}

export function buildWordDictionary(words = []) {
  const dict = new Map();
  for (const w of words) {
    const key = normalizeToken(w?.word);
    if (!key || dict.has(key)) continue;
    dict.set(key, w);
  }
  return dict;
}

export function lookupDictionary(token, dictionary) {
  if (!dictionary) return null;
  const norm = normalizeToken(token);
  if (!norm) return null;

  for (const cand of getMorphCandidates(norm)) {
    if (cand && dictionary.has(cand)) return dictionary.get(cand);
  }
  return null;
}

export function findMatchingVocab(token, vocabList) {
  const norm = normalizeToken(token);
  if (!norm || !vocabList?.length) return null;

  const exact = vocabList.find((v) => normalizeToken(v.word) === norm);
  if (exact) return exact;

  const compact = normalizeCompact(norm);
  const compactMatch = vocabList.find((v) => normalizeCompact(v.word) === compact);
  if (compactMatch) return compactMatch;

  return vocabList.find((v) => phrasesMatch(norm, normalizeToken(v.word))) || null;
}

const PLAIN_ENGLISH_RE = /^[A-Za-z][A-Za-z'’-]*[A-Za-z]$/;

export function parseStorySegments(storyText, vocabList = [], dictionary = null) {
  if (!storyText) return [];
  const parts = storyText.split(/(\*\*[^*]+\*\*)/g);
  return parts
    .filter((p) => p.length > 0)
    .flatMap((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        const display = part.slice(2, -2).trim();
        const vocab =
          findMatchingVocab(display, vocabList) || lookupDictionary(display, dictionary);
        return [
          {
            key: `seg-${idx}`,
            type: 'word',
            text: display,
            vocab,
          },
        ];
      }

      if (!/[A-Za-z]/.test(part)) {
        return [
          {
            key: `seg-${idx}`,
            type: 'text',
            text: part,
          },
        ];
      }

      const pieces = part.split(/([A-Za-z][A-Za-z'’-]*[A-Za-z])/);
      const out = [];
      pieces.forEach((piece, j) => {
        if (!piece) return;
        if (PLAIN_ENGLISH_RE.test(piece)) {
          const norm = normalizeToken(piece);
          const vocab =
            vocabList.find((v) => normalizeToken(v.word) === norm) ||
            lookupDictionary(piece, dictionary);
          if (vocab) {
            out.push({
              key: `seg-${idx}-${j}`,
              type: 'word',
              text: piece,
              vocab,
              plain: true,
            });
            return;
          }
        }
        out.push({
          key: `seg-${idx}-${j}`,
          type: 'text',
          text: piece,
        });
      });
      return out;
    });
}

/**
 * Split a story into clean individual sentences at Bengali/English terminators.
 */
export function splitStorySentences(storyText) {
  if (!storyText) return [];
  return storyText
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[।!?])\s+|(?<=[a-zA-Z\u0980-\u09FF]\.)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Group sentences into breathable 2-3 sentence paragraphs so long stories never look like walls of text.
 */
export function splitStoryParagraphs(storyText, sentencesPerParagraph = 3) {
  const sentences = splitStorySentences(storyText);
  if (sentences.length <= sentencesPerParagraph) {
    return sentences.length ? [sentences] : [];
  }
  const paragraphs = [];
  for (let i = 0; i < sentences.length; i += sentencesPerParagraph) {
    paragraphs.push(sentences.slice(i, i + sentencesPerParagraph));
  }
  return paragraphs;
}

export function estimateReadMinutes(stories = []) {
  const totalWords = stories
    .map((s) => (s.text || '').split(/\s+/).length)
    .reduce((a, b) => a + b, 0);
  return Math.max(1, Math.round(totalWords / 110));
}

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function extractContextSentence(storyText, targetWord) {
  if (!storyText || !targetWord) return '';
  const sentences = splitStorySentences(storyText);
  const targetEntry = [{ word: targetWord }];

  // 1. Prefer a sentence containing a **bold** token that matches targetWord
  const boldMatch = sentences.find((s) => {
    const bolds = s.match(/\*\*([^*]+)\*\*/g);
    if (!bolds) return false;
    return bolds.some((b) => findMatchingVocab(b.slice(2, -2).trim(), targetEntry));
  });
  if (boldMatch) return boldMatch.trim();

  // 2. Fall back to plain whole-word match (with ** stripped)
  const wordRegex = new RegExp(`\\b${escapeRegExp(targetWord)}[a-zA-Z]*\\b`, 'i');
  const plainMatch = sentences.find((s) => wordRegex.test(s.replace(/\*\*/g, '')));
  if (plainMatch) return plainMatch.trim();

  return '';
}

export function maskWordInSentence(sentence, targetWord) {
  if (!sentence || !targetWord) return '';
  const targetEntry = [{ word: targetWord }];
  let replaced = false;

  // 1. Replace every **bold** token matching targetWord
  let result = sentence.replace(/\*\*([^*]+)\*\*/g, (m, inner) => {
    if (findMatchingVocab(inner.trim(), targetEntry)) {
      replaced = true;
      return '______';
    }
    return m;
  });

  // 2. If nothing replaced, strip ** and try whole-word regex (and stem if trailing e/y)
  if (!replaced) {
    const plain = sentence.replace(/\*\*/g, '');
    const wordRegex = new RegExp(`\\b${escapeRegExp(targetWord)}[a-zA-Z]*\\b`, 'gi');
    const next = plain.replace(wordRegex, () => {
      replaced = true;
      return '______';
    });
    result = next;

    if (!replaced && targetWord.length >= 5 && /[ey]$/i.test(targetWord)) {
      const stem = targetWord.slice(0, -1);
      const stemRegex = new RegExp(`\\b${escapeRegExp(stem)}[a-zA-Z]*\\b`, 'gi');
      result = plain.replace(stemRegex, () => {
        replaced = true;
        return '______';
      });
    }
  }

  const cleaned = result.replace(/\*\*/g, '');
  return cleaned.includes('______') ? cleaned : '';
}

/**
 * Split a story sentence into parts where ONLY `targetWord` is marked `highlight: true`
 * (other `**bold**` vocab markers are rendered cleanly as plain text).
 */
export function splitSentenceHighlightParts(sentence, targetWord) {
  if (!sentence) return [];
  const targetEntry = targetWord ? [{ word: targetWord }] : [];
  const parts = sentence.split(/(\*\*[^*]+\*\*)/g);
  let matchedAny = false;

  const out = parts
    .filter(Boolean)
    .map((part) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        const inner = part.slice(2, -2);
        const isTarget =
          targetEntry.length > 0 && Boolean(findMatchingVocab(inner.trim(), targetEntry));
        if (isTarget) matchedAny = true;
        return { text: inner, highlight: isTarget };
      }
      return { text: part, highlight: false };
    });

  if (matchedAny || !targetWord) return out;

  // Fallback: highlight plain occurrence of targetWord when it wasn't bolded in the story
  const plain = out.map((p) => p.text).join('');
  const re = new RegExp(`(\\b${escapeRegExp(targetWord)}[a-zA-Z]*\\b)`, 'gi');
  return plain
    .split(re)
    .filter(Boolean)
    .map((seg) => ({
      text: seg,
      highlight: new RegExp(`^${escapeRegExp(targetWord)}[a-zA-Z]*$`, 'i').test(seg),
    }));
}
