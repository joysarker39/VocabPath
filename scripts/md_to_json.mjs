#!/usr/bin/env node
/**
 * Parse all `docs/lessons-md/VT-*.md` files into `src/data/lessons.json`,
 * score theme via keyword-count ranking, score English vocabulary difficulty
 * using `scripts/word_freq.json` (Zipf frequency), and assign curriculum order
 * from Foundation (easiest) -> Mastery (hardest) without exposing raw VT-XXX codes.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cleanBanglaText } from '../src/utils/banglaSanitize.js';
import { buildUnits } from '../src/utils/progression.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const MD_DIR = path.join(ROOT, 'docs', 'lessons-md');
const FREQ_FILE = path.join(__dirname, 'word_freq.json');
const OUT_FILE = path.join(ROOT, 'src', 'data', 'lessons.json');

const THEME_RULES = [
  {
    theme: 'Nature & Climate',
    keywords: [
      'গাছ', 'বৃক্ষ', 'পর্বত', 'সুন্দরবন', 'নদী', 'প্রাণী', 'হাতি', 'জঙ্গল',
      'প্রকৃতি', 'বন্যা', 'ভূমিকম্প', 'ঘূর্ণিঝড়', 'জলবায়ু', 'তাপমাত্রা', 'সাগর',
      'বৃষ্টি', 'পাখি', 'বাঘ', 'মাছ', 'বন', 'পরিবেশ', 'তৃণভোজী', 'হিমবাহ',
      'earthquake', 'tectonic', 'inundation', 'climate', 'margosa', 'deciduous',
      'avalanche', 'biodiversity', 'deforestation', 'wildlife', 'volcano', 'herbivorous',
    ],
  },
  {
    theme: 'Politics & Economy',
    keywords: [
      'সরকার', 'ট্যারিফ', 'প্রেসিডেন্ট', 'বিনিয়োগ', 'অর্থনীতি', 'ব্যাংক', 'ডলার',
      'বাণিজ্য', 'রাজনীতি', 'নির্বাচন', 'সংসদ', 'মন্ত্রী', 'মুদ্রাস্ফীতি', 'বাজেট',
      'শিল্প', 'ব্যবসা', 'দাম', 'রাষ্ট্রপতি', 'ভোট', 'দল', 'কূটনৈতিক',
      'tariff', 'interim', 'monetary', 'levy', 'divest', 'inflation', 'election', 'wrangle',
    ],
  },
  {
    theme: 'Law & Justice',
    keywords: [
      'আদালত', 'বিচার', 'গ্রেপ্তার', 'পুলিশ', 'মামলা', 'দুর্নীতি', 'অপরাধ',
      'জামিন', 'কারাগার', 'আইন', 'চুরি', 'ডাকাতি', 'সন্ত্রাস', 'আসামি', 'শাস্তি',
      'bandit', 'espionage', 'incarcerate', 'apprehend', 'malfeasance', 'ransom', 'culprit',
    ],
  },
  {
    theme: 'Health & Medicine',
    keywords: [
      'চিকিৎসা', 'রোগ', 'স্বাস্থ্য', 'হাসপাতাল', 'ডাক্তার', 'ঔষধ', 'ঔষধি',
      'রক্ত', 'ক্যান্সার', 'দাঁত', 'চুলকানি', 'পুষ্টি', 'মানসিক', 'ফোলা',
      'antiseptic', 'immune', 'swollen', 'chronic', 'malady', 'diagnosis',
    ],
  },
  {
    theme: 'Science & Tech',
    keywords: [
      'বিজ্ঞান', 'প্রযুক্তি', 'কম্পিউটার', 'ইন্টারনেট', 'এআই', 'ড্রোন', 'বিদ্যুৎ',
      'মহাকাশ', 'গবেষণা', 'রোবট', 'যন্ত্র', 'উদ্ভাবন', 'পদার্থ', 'রাসায়নিক', 'পরমাণু',
      'missile', 'quantum', 'algorithm', 'drone', 'electricity', 'telescope',
    ],
  },
  {
    theme: 'History & Geopolitics',
    keywords: [
      'ইতিহাস', 'বিশ্বযুদ্ধ', 'যুদ্ধ', 'সাম্রাজ্য', 'রাজবংশ', 'মুক্তিযুদ্ধ', 'স্বাধীনতা',
      'প্রাচীন', 'সভ্যতা', 'প্রত্নতত্ত্ব', 'মিসাইল', 'সেনাবাহিনী', 'শাসন',
      'citadel', 'dynasty', 'relic', 'archaeologist', 'millennium', 'sovereign', 'anathema',
    ],
  },
  {
    theme: 'Culture & Sports',
    keywords: [
      'খেলা', 'ক্রিকেট', 'ফুটবল', 'বিশ্বকাপ', 'সিনেমা', 'সাহিত্য', 'কবিতা',
      'শিল্পী', 'সংগীত', 'বই', 'উৎসব', 'বিয়ে', 'মুভি', 'উপন্যাস', 'ম্যাচ',
      'soccer', 'cricket', 'protagonist', 'odyssey', 'saga', 'epic', 'anthem', 'novelist',
    ],
  },
  {
    theme: 'Society & Daily Life',
    keywords: [
      'সমাজ', 'বৈষম্য', 'পরিবার', 'মানুষ', 'সংস্কৃতি', 'ক্ষমতা', 'শিক্ষা',
      'ছাত্র', 'বিশ্ববিদ্যালয়', 'স্কুল', 'দারিদ্র্য', 'শিশু', 'নারী', 'কর্মসংস্থান',
      'গ্রাম', 'শহর', 'জীবন', 'রাস্তা', 'বন্ধু', 'বিয়ে', 'গরিব',
    ],
  },
];

function inferTheme(text) {
  const lower = text.toLowerCase();
  let bestTheme = 'Everyday Stories';
  let bestScore = 0;

  for (const rule of THEME_RULES) {
    let score = 0;
    for (const kw of rule.keywords) {
      const k = kw.toLowerCase();
      if (lower.includes(k)) {
        // Count occurrences (up to 3 per keyword) to prefer dominant topic
        const matches = lower.split(k).length - 1;
        score += Math.min(3, matches);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestTheme = rule.theme;
    }
  }
  return bestTheme;
}

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/);
  if (!match) return { meta: {}, body: raw };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    let val = line.slice(idx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    } else if (/^\d+$/.test(val)) {
      val = Number(val);
    }
    meta[key] = val;
  }
  return { meta, body: match[2] };
}

function parseStories(body, lessonId) {
  const storyChunks = body.split(/^##\s+Story\s+\d+\s*$/m).slice(1);
  const stories = [];

  for (let i = 0; i < storyChunks.length; i++) {
    const chunk = storyChunks[i].trim();
    const [storyPart, vocabPart = ''] = chunk.split(/^###\s+Vocabulary\s*$/m);
    const storyText = cleanBanglaText(storyPart.trim());

    const vocab = [];
    const lines = vocabPart.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('|')) continue;
      if (/^\|\s*Word\s*\|/i.test(trimmed) || /^\|\s*---/.test(trimmed)) continue;
      const cells = trimmed
        .slice(1, -1)
        .split(/(?<!\\)\|/)
        .map((c) => c.replace(/\\\|/g, '|').trim());
      if (cells.length >= 3 && cells[0]) {
        const cleanCell = (val) =>
          cleanBanglaText(val)
            .replace(/^[\s.:;\-–—]+|[\s.:;\-–—]+$/g, '')
            .trim();
        let pron = cleanCell(cells[1]);
        let meaning = cleanCell(cells[2]);

        const stripOuterDelims = (s) =>
          s
            .replace(/^[\s()\[\]'"‘’“”.,:;।\-–—€£/\\|]+/, '')
            .replace(/[\s(\[\-–—€£/\\|]+$/, '')
            .replace(/\s+/g, ' ')
            .trim();

        const hasValidPron = pron && pron !== '-' && pron !== '—';
        if (!hasValidPron) pron = '—';

        // Handle swapped row like "| Anguish | তীব্রব্যথা | (এউগুইশ) |"
        if (hasValidPron && /^\(([^()]{2,30})\)$/.test(meaning)) {
          const extractedPron = stripOuterDelims(meaning.slice(1, -1));
          if (extractedPron && /[\u0980-\u09ff]/.test(extractedPron)) {
            meaning = cleanCell(pron);
            pron = extractedPron;
          }
        }

        // Split "<junk/prefix>(<pron>) - <meaning>" or "<junk/prefix>(<pron> - <meaning>"
        let mParen = meaning.match(/^[^(]*?\(([^()]{2,45})\)\s*[-–—]\s*(.+)$/);
        if (mParen) {
          const innerPron = stripOuterDelims(mParen[1]);
          const rhs = stripOuterDelims(mParen[2]);
          const wordCount = innerPron.split(/\s+/).length;
          if (rhs && wordCount <= 3 && !/(হয়|হয়ে|করা|থাকা)$/.test(innerPron)) {
            if (pron === '—' && /[\u0980-\u09ff]/.test(innerPron) && !/[0-9০-৯]/.test(innerPron)) {
              pron = innerPron;
            }
            meaning = rhs;
          }
        } else {
          // Handle unclosed opening paren or bracket before dash: "(এডজেইসেন্ট -সংলগ্ন..." or "[য়া - তুচ্ছ"
          mParen = meaning.match(/^[\[(]\s*([^()\-\[\]]{2,40})\s*[-–—]\s*(.+)$/);
          if (mParen) {
            const innerPron = stripOuterDelims(mParen[1]);
            const rhs = stripOuterDelims(mParen[2]);
            if (rhs && innerPron.split(/\s+/).length <= 3) {
              if (pron === '—' && /[\u0980-\u09ff]/.test(innerPron) && !/[0-9০-৯]/.test(innerPron)) {
                pron = innerPron;
              }
              meaning = rhs;
            }
          }
        }

        // Remove empty "() -" or orphan leading ")-" / "]-" and trailing "(pron)" when pron missing
        meaning = meaning
          .replace(/^[\(\[]?\s*[\)\]]\s*[-–—]?\s*/, '')
          .replace(/^[0-9০-৯€£\/\\.\s]+\)/, '')
          .trim();

        const trailingPron = meaning.match(/^(.+?)\s*\(([^()\s]{2,25})\)\s*$/);
        if (trailingPron && pron === '—' && /[\u0980-\u09ff]/.test(trailingPron[2])) {
          const candMean = stripOuterDelims(trailingPron[1]);
          const candPron = stripOuterDelims(trailingPron[2]);
          if (candMean && !/(পরা|নিজের|দক্ষতা|ঝালাই)/.test(candPron)) {
            meaning = candMean;
            pron = candPron;
          }
        }

        // Balance or strip unmatched single parentheses left over from column clipping
        const openParens = (meaning.match(/\(/g) || []).length;
        const closeParens = (meaning.match(/\)/g) || []).length;
        if (openParens !== closeParens) {
          if (openParens === 1 && closeParens === 0 && meaning.startsWith('(')) {
            meaning = meaning.slice(1);
          } else if (closeParens === 1 && openParens === 0 && meaning.endsWith(')')) {
            meaning = meaning.slice(0, -1);
          }
        }

        pron = stripOuterDelims(pron)
          .replace(/\.{2,}/g, '')
          .replace(/([\u0980-\u09ff])\.+([\u0980-\u09ff])/g, '$1$2')
          .replace(/\s+/g, ' ')
          .trim() || '—';
        meaning = cleanCell(stripOuterDelims(meaning));
        // Clean stray unbalanced trailing ')' after punctuation like "শব্দ-সংশ্লিষ্ট\")"
        if ((meaning.match(/\(/g) || []).length < (meaning.match(/\)/g) || []).length) {
          meaning = meaning.replace(/\)\s*$/, '').trim();
        }
        // Strip dangling trailing commas, semicolons, or dandas left by OCR clipping
        meaning = meaning.replace(/[\s,;।]+$/, '').trim();

        vocab.push({
          id: `L${lessonId}-s${i + 1}-w${vocab.length + 1}`,
          lessonId,
          storyIndex: i + 1,
          word: cells[0],
          pronunciationBn: pron && pron !== '-' ? pron : '—',
          meaningBn: meaning,
        });
      }
    }

    const repairedStoryText = repairStoryBoldTokens(storyText, vocab);

    if (repairedStoryText || vocab.length) {
      stories.push({
        index: i + 1,
        text: repairedStoryText,
        vocab,
      });
    }
  }

  return stories;
}

function normAlpha(str) {
  return String(str || '').toLowerCase().replace(/[-'’]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function repairStoryBoldTokens(storyText, vocab) {
  if (!storyText || !vocab.length) return storyText;
  const vocabNormSet = new Set(vocab.map((v) => normAlpha(v.word)));

  // 1. Re-join consecutive bold tokens that together match a multi-word or hyphenated vocab phrase
  //    e.g. "**Far** **Right**" -> "**Far Right**", "**Mud** **slinging**" -> "**Mud-slinging**"
  let out = storyText.replace(
    /\*\*([^*]+)\*\*(\s*[-–]?\s*)\*\*([^*]+)\*\*/g,
    (full, a, sep, b) => {
      const combinedSpace = normAlpha(`${a} ${b}`);
      if (vocabNormSet.has(combinedSpace)) {
        const cleanSep = sep.includes('-') ? '-' : ' ';
        return `**${a.trim()}${cleanSep}${b.trim()}**`;
      }
      return full;
    }
  );

  // 2. Un-fuse adjacent red English vocab words merged by PDF span merging
  //    e.g. "**Beverage Consume**" -> "**Beverage** **Consume**", "**Magnitude Make out**" -> "**Magnitude** **Make out**"
  const sortedVocab = [...vocab].sort((a, b) => b.word.length - a.word.length);
  out = out.replace(/\*\*([^*]+)\*\*/g, (full, inner) => {
    const trimmed = inner.trim();
    if (!trimmed.includes(' ')) return full;
    if (vocabNormSet.has(normAlpha(trimmed))) return full;

    const words = trimmed.split(/\s+/);
    const segments = [];
    let idx = 0;
    while (idx < words.length) {
      let matchedLen = 0;
      for (const v of sortedVocab) {
        const vWords = v.word.trim().split(/\s+/);
        if (idx + vWords.length > words.length) continue;
        const sliceStr = words.slice(idx, idx + vWords.length).join(' ');
        if (normAlpha(sliceStr) === normAlpha(v.word)) {
          matchedLen = vWords.length;
          break;
        }
      }
      if (matchedLen > 0) {
        segments.push(words.slice(idx, idx + matchedLen).join(' '));
        idx += matchedLen;
      } else {
        return full;
      }
    }
    if (segments.length >= 2) {
      return segments.map((s) => `**${s}**`).join(' ');
    }
    return full;
  });

  return out;
}

function extractStorySnippet(stories) {
  const raw = (stories[0]?.text || '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  const firstSent = raw.split(/[।.!?]/)[0]?.trim() || raw;
  if (firstSent.length <= 82) return firstSent;
  const cut = firstSent.slice(0, 82);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

function main() {
  if (!fs.existsSync(MD_DIR)) {
    console.error(`Directory not found: ${MD_DIR}`);
    process.exit(1);
  }

  const freqMap = fs.existsSync(FREQ_FILE)
    ? JSON.parse(fs.readFileSync(FREQ_FILE, 'utf8'))
    : {};

  const files = fs
    .readdirSync(MD_DIR)
    .filter((f) => f.endsWith('.md'))
    .sort();

  const lessons = [];
  const seenVocabSignatures = new Map();

  for (const file of files) {
    const raw = fs.readFileSync(path.join(MD_DIR, file), 'utf8');
    const { meta, body } = parseFrontmatter(raw);
    const id = Number(meta.id) || Number(file.match(/(\d+)/)?.[1] || 0);
    const stories = parseStories(body, id);
    const allVocab = stories.flatMap((s) => s.vocab);
    const fullText = stories.map((s) => s.text).join(' ') + ' ' + allVocab.map((v) => v.word).join(' ');

    const sig = allVocab.map((v) => v.word.toLowerCase()).sort().join('|');
    const duplicateOf = sig && seenVocabSignatures.has(sig) ? seenVocabSignatures.get(sig) : null;
    if (sig && !duplicateOf) {
      seenVocabSignatures.set(sig, id);
    }

    const zipfs = allVocab.map((v) => {
      const z = freqMap[v.word.trim().toLowerCase()];
      return typeof z === 'number' ? z : 3.0;
    });
    const avgZipf = zipfs.length
      ? Number((zipfs.reduce((a, b) => a + b, 0) / zipfs.length).toFixed(3))
      : 3.0;

    // Combine Zipf rarity with slight penalty for longer 18+ word lessons
    const easeScore = Number((avgZipf - Math.max(0, allVocab.length - 14) * 0.04).toFixed(3));
    const difficulty =
      easeScore >= 3.30
        ? 'Foundation'
        : easeScore >= 3.02
          ? 'Intermediate'
          : easeScore >= 2.78
            ? 'Upper-Intermediate'
            : 'Mastery';

    const spotlight = allVocab.slice(0, 3).map((v) => v.word).join(' · ');

    lessons.push({
      id,
      title: spotlight || `Lesson ${id}`,
      snippetBn: extractStorySnippet(stories),
      theme: inferTheme(fullText),
      avgZipf,
      easeScore,
      difficulty,
      storyCount: stories.length,
      wordCount: allVocab.length,
      ...(duplicateOf ? { duplicateOf } : {}),
      stories,
    });
  }

  // Sort globally by easeScore descending first, then align lesson numbering with Learning Path unit order
  lessons.sort((a, b) => b.easeScore - a.easeScore || a.id - b.id);

  const pathUnits = buildUnits(lessons, 8);
  const pathOrderIds = new Map();
  let seq = 1;
  for (const unit of pathUnits) {
    for (const l of unit.lessons) {
      pathOrderIds.set(l.id, seq++);
    }
  }

  for (const l of lessons) {
    if (!l.duplicateOf && pathOrderIds.has(l.id)) {
      l.lessonNumber = pathOrderIds.get(l.id);
      l.label = `Lesson ${l.lessonNumber}`;
    } else if (!l.duplicateOf) {
      l.lessonNumber = seq++;
      l.label = `Lesson ${l.lessonNumber}`;
    } else {
      l.lessonNumber = null;
      l.label = `Duplicate Story`;
    }
    for (const s of l.stories) {
      for (const v of s.vocab) {
        v.lessonLabel = l.label;
      }
    }
  }

  // Keep lessons.json ordered in clean curriculum path order (duplicates at the end)
  lessons.sort((a, b) => {
    if (a.lessonNumber && b.lessonNumber) return a.lessonNumber - b.lessonNumber;
    if (a.lessonNumber) return -1;
    if (b.lessonNumber) return 1;
    return a.id - b.id;
  });

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify({ generatedAt: new Date().toISOString(), lessons }, null, 2));
  const totalWords = lessons.reduce((sum, l) => sum + l.wordCount, 0);
  console.log(`Synced ${lessons.length} lessons (${totalWords} words) -> ${path.relative(ROOT, OUT_FILE)}`);
}

main();
