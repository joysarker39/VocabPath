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

export function findMatchingVocab(token, vocabList) {
  const norm = normalizeToken(token);
  if (!norm) return null;

  const exact = vocabList.find((v) => normalizeToken(v.word) === norm);
  if (exact) return exact;

  return (
    vocabList.find((v) => {
      const vw = normalizeToken(v.word);
      return (
        (vw.length >= 4 && norm.startsWith(vw.slice(0, -1))) ||
        (norm.length >= 4 && vw.startsWith(norm.slice(0, -1)))
      );
    }) || null
  );
}

export function parseStorySegments(storyText, vocabList = []) {
  if (!storyText) return [];
  const parts = storyText.split(/(\*\*[^*]+\*\*)/g);
  return parts
    .filter((p) => p.length > 0)
    .map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        const display = part.slice(2, -2).trim();
        const vocab = findMatchingVocab(display, vocabList);
        return {
          key: `seg-${idx}`,
          type: 'word',
          text: display,
          vocab,
        };
      }
      return {
        key: `seg-${idx}`,
        type: 'text',
        text: part,
      };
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

export function extractContextSentence(storyText, targetWord) {
  if (!storyText || !targetWord) return '';
  const sentences = splitStorySentences(storyText);
  const normTarget = normalizeToken(targetWord);
  const found = sentences.find((s) => {
    const clean = normalizeToken(s.replace(/\*\*/g, ''));
    return clean.includes(normTarget) || (normTarget.length >= 5 && clean.includes(normTarget.slice(0, -1)));
  });
  return (found || sentences[0] || '').trim();
}

export function maskWordInSentence(sentence, targetWord) {
  if (!sentence || !targetWord) return sentence || '';
  const escaped = targetWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const boldRegex = new RegExp(`\\*\\*(${escaped}[a-zA-Z]*)\\*\\*`, 'i');
  if (boldRegex.test(sentence)) {
    return sentence.replace(boldRegex, '______').replace(/\*\*/g, '');
  }
  const plain = sentence.replace(/\*\*/g, '');
  const wordRegex = new RegExp(`\\b${escaped}[a-zA-Z]*\\b`, 'i');
  return plain.replace(wordRegex, '______');
}
