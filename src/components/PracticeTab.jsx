import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Heart, Sparkles, Star, Volume2, RotateCcw, Layers,
  BookOpen, ArrowLeftRight, Headphones, Shuffle, Search, X,
} from 'lucide-react';
import { speakWord } from '../utils/speech';
import { isWordDue, MASTERY_META } from '../utils/srs';
import { useLocalStorage } from '../utils/storage';
import { shuffle } from '../utils/drillBuilder';
import { extractContextSentence } from '../utils/storyParser';
import {
  PRACTICE_QUIZ_MODES,
  PRACTICE_SIZES,
  buildPracticePool,
  dedupeByWord,
} from '../utils/practicePool';
import WordPopover from './WordPopover';

const QUIZ_MODE_ICONS = {
  meaning: { icon: BookOpen, cls: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300' },
  reverse: { icon: ArrowLeftRight, cls: 'text-sky-600 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-300' },
  spell: { icon: Headphones, cls: 'text-violet-600 bg-violet-50 dark:bg-violet-950/60 dark:text-violet-300' },
  mixed: { icon: Shuffle, cls: 'text-amber-600 bg-amber-50 dark:bg-amber-950/60 dark:text-amber-300' },
};

const RATING_BUTTONS = [
  { id: 'again', label: 'Missed', key: '1', cls: 'border-rose-700 bg-rose-500 text-white' },
  { id: 'hard', label: 'Hard', key: '2', cls: 'border-amber-600 bg-amber-400 text-amber-950' },
  { id: 'good', label: 'Got It', key: '3', cls: 'border-emerald-700 bg-emerald-500 text-white' },
  { id: 'easy', label: 'Easy', key: '4', cls: 'border-sky-700 bg-sky-500 text-white' },
];

const VAULT_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'learning', label: 'Learning' },
  { id: 'familiar', label: 'Familiar' },
  { id: 'mastered', label: 'Mastered' },
  { id: 'weak', label: '★ Weak' },
];

const EMPTY_TALLY = { again: 0, hard: 0, good: 0, easy: 0 };

function renderHighlightedSentence(sentence) {
  const parts = sentence.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-extrabold text-emerald-700 dark:text-emerald-300">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function PracticeTab({
  allWords,
  storyMap,
  masteryData,
  reviewData,
  difficultIds,
  hearts,
  maxHearts = 5,
  onToggleDifficult,
  onStartRefillHearts,
  onStartPracticeQuiz,
  onOpenStory,
  onRateWord,
  ttsLang,
}) {
  const [practiceSize, setPracticeSize] = useLocalStorage('vt_practiceSize', 10);
  const [flashDirection, setFlashDirection] = useLocalStorage('vt_flashDirection', 'en'); // 'en' | 'bn'

  const [flashMode, setFlashMode] = useState(null); // null | 'due' | 'weak' | 'vault'
  const [sessionDeck, setSessionDeck] = useState([]);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [tally, setTally] = useState(EMPTY_TALLY);

  const [vaultQuery, setVaultQuery] = useState('');
  const [vaultFilter, setVaultFilter] = useState('all');
  const [vaultLimit, setVaultLimit] = useState(40);
  const [popover, setPopover] = useState(null); // { vocab, anchorEl }

  const ratedIdsRef = useRef(new Set());
  const requeuedIdsRef = useRef(new Set());

  const dueWords = useMemo(
    () => allWords.filter((w) => isWordDue(reviewData[w.id])),
    [allWords, reviewData]
  );

  const weakWords = useMemo(
    () => allWords.filter((w) => difficultIds.includes(w.id)),
    [allWords, difficultIds]
  );

  const collectedWords = useMemo(
    () => allWords.filter((w) => masteryData[w.id] && masteryData[w.id] !== 'new'),
    [allWords, masteryData]
  );

  const vaultBreakdown = useMemo(() => {
    let learning = 0;
    let familiar = 0;
    let mastered = 0;
    for (const w of collectedWords) {
      const lvl = masteryData[w.id];
      if (lvl === 'mastered') mastered++;
      else if (lvl === 'familiar') familiar++;
      else learning++;
    }
    return { learning, familiar, mastered };
  }, [collectedWords, masteryData]);

  const filteredVault = useMemo(() => {
    const q = vaultQuery.trim().toLowerCase();
    const weakSet = new Set(difficultIds);
    return collectedWords.filter((w) => {
      if (vaultFilter === 'weak' && !weakSet.has(w.id)) return false;
      if (
        (vaultFilter === 'learning' || vaultFilter === 'familiar' || vaultFilter === 'mastered') &&
        masteryData[w.id] !== vaultFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        w.word.toLowerCase().includes(q) ||
        (w.meaningBn || '').toLowerCase().includes(q)
      );
    });
  }, [collectedWords, difficultIds, masteryData, vaultFilter, vaultQuery]);

  const startFlashSession = (mode) => {
    let snapshot = [];
    if (mode === 'due') {
      snapshot = shuffle(dedupeByWord(dueWords)).slice(0, practiceSize);
    } else if (mode === 'weak') {
      snapshot = shuffle(dedupeByWord(weakWords)).slice(0, practiceSize);
    } else {
      snapshot = buildPracticePool({
        allWords: collectedWords,
        masteryData,
        reviewData,
        difficultIds,
        size: practiceSize,
        includeUnseen: false,
      });
    }
    ratedIdsRef.current = new Set();
    requeuedIdsRef.current = new Set();
    setTally(EMPTY_TALLY);
    setSessionDeck(snapshot);
    setCardIdx(0);
    setFlipped(false);
    setPopover(null);
    setFlashMode(mode);
  };

  const handleRateCard = (card, rating) => {
    if (!card) return;
    if (!ratedIdsRef.current.has(card.id)) {
      ratedIdsRef.current.add(card.id);
      onRateWord(card.id, rating);
      setTally((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));
    }
    if (rating === 'again' && !requeuedIdsRef.current.has(card.id)) {
      requeuedIdsRef.current.add(card.id);
      setSessionDeck((prev) => [...prev, card]);
    }
    setCardIdx((i) => i + 1);
    setFlipped(false);
  };

  const activeCard = flashMode ? sessionDeck[cardIdx] : null;

  useEffect(() => {
    if (!flashMode || !activeCard) return undefined;
    const onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        setFlipped((f) => !f);
        return;
      }
      if (e.key.toLowerCase() === 's') {
        if (flashDirection === 'en' || flipped) {
          e.preventDefault();
          speakWord(activeCard.word, ttsLang);
        }
        return;
      }
      if (flipped) {
        const btn = RATING_BUTTONS.find((b) => b.key === e.key);
        if (btn) {
          e.preventDefault();
          handleRateCard(activeCard, btn.id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flashMode, activeCard, flipped, flashDirection, ttsLang]);

  if (flashMode) {
    const card = activeCard;
    const progressPct = sessionDeck.length
      ? Math.min(100, Math.round((cardIdx / sessionDeck.length) * 100))
      : 100;

    if (!card) {
      return (
        <div className="mx-auto max-w-lg space-y-4 pb-24">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <Sparkles className="mx-auto h-10 w-10 text-emerald-500" />
            <h2 className="mt-3 text-lg font-black text-slate-900 dark:text-white">
              Review Session Finished!
            </h2>

            <div className="mt-4 grid grid-cols-4 gap-2">
              {[
                { label: 'Missed', val: tally.again, cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' },
                { label: 'Hard', val: tally.hard, cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300' },
                { label: 'Got It', val: tally.good, cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' },
                { label: 'Easy', val: tally.easy, cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300' },
              ].map((item) => (
                <div key={item.label} className={`rounded-xl p-2.5 ${item.cls}`}>
                  <div className="text-lg font-black">{item.val}</div>
                  <div className="text-[10px] font-bold uppercase">{item.label}</div>
                </div>
              ))}
            </div>

            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => startFlashSession(flashMode)}
                className="w-full rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 py-3 text-sm font-black text-white active:translate-y-[2px]"
              >
                Practice Again
              </button>
              <button
                type="button"
                onClick={() => {
                  setFlashMode(null);
                  setSessionDeck([]);
                  setCardIdx(0);
                  setFlipped(false);
                }}
                className="w-full rounded-2xl border border-slate-200 bg-white py-3 text-sm font-extrabold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Back to Practice
              </button>
            </div>
          </div>
        </div>
      );
    }

    const contextSentence = extractContextSentence(
      storyMap?.get(`${card.lessonId}-${card.storyIndex}`) || '',
      card.word
    );
    const showEnglishFront = flashDirection === 'en';

    return (
      <div className="mx-auto max-w-lg space-y-4 pb-24">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setFlashMode(null)}
            className="shrink-0 text-xs font-extrabold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            ← Back
          </button>
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="shrink-0 text-xs font-extrabold text-slate-500">
            {cardIdx + 1} / {sessionDeck.length}
          </span>
        </div>

        <div
          onClick={() => setFlipped((f) => !f)}
          className="cursor-pointer rounded-3xl border-2 border-slate-200 bg-white p-7 text-center shadow-sm transition active:scale-[0.99] dark:border-slate-800 dark:bg-slate-900"
        >
          {!flipped ? (
            showEnglishFront ? (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    speakWord(card.word, ttsLang);
                  }}
                  aria-label="Pronounce word"
                  className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300"
                >
                  <Volume2 className="h-6 w-6" />
                </button>
                <h2 className="mt-4 text-3xl font-black text-slate-900 dark:text-white">
                  {card.word}
                </h2>
                {card.pronunciationBn && card.pronunciationBn !== '—' && (
                  <div className="mt-1 text-sm text-slate-500">({card.pronunciationBn})</div>
                )}
                <div className="mt-6 text-xs font-bold text-slate-400">
                  Tap card (or press Space) to reveal meaning
                </div>
              </>
            ) : (
              <>
                <div className="inline-flex rounded-full bg-amber-50 px-3 py-1 text-[11px] font-extrabold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                  বাংলা → English
                </div>
                <h2 className="mt-4 text-2xl font-black text-slate-900 dark:text-white">
                  {card.meaningBn}
                </h2>
                <div className="mt-6 text-xs font-bold text-slate-400">
                  Tap card (or press Space) to reveal English word
                </div>
              </>
            )
          ) : (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  speakWord(card.word, ttsLang);
                }}
                aria-label="Pronounce word"
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-300"
              >
                <Volume2 className="h-6 w-6" />
              </button>
              <h2 className="mt-3 text-3xl font-black text-slate-900 dark:text-white">
                {card.word}
              </h2>
              {card.pronunciationBn && card.pronunciationBn !== '—' && (
                <div className="mt-1 text-sm text-slate-500">({card.pronunciationBn})</div>
              )}
              <div className="mt-4 rounded-2xl bg-emerald-50 p-4 text-xl font-extrabold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                {card.meaningBn}
              </div>
              {contextSentence && (
                <p className="mt-4 rounded-xl bg-slate-50 p-3 text-left text-xs leading-relaxed text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                  {renderHighlightedSentence(contextSentence)}
                </p>
              )}
            </>
          )}
        </div>

        {flipped && (
          <div className="grid grid-cols-4 gap-2">
            {RATING_BUTTONS.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => handleRateCard(card, btn.id)}
                className={`rounded-2xl border-b-4 py-3 text-xs font-black uppercase active:translate-y-[2px] ${btn.cls}`}
              >
                {btn.label}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  const visibleVault = filteredVault.slice(0, vaultLimit);

  return (
    <div className="mx-auto max-w-lg space-y-5 pb-24">
      {/* Refill Hearts Card */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-rose-200 bg-rose-50 p-4 dark:border-rose-900/60 dark:bg-rose-950/40">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-rose-500 text-white">
            <Heart className="h-6 w-6 fill-current" />
          </div>
          <div>
            <div className="text-sm font-black text-rose-900 dark:text-rose-100">
              Hearts: {hearts} / {maxHearts}
            </div>
            <div className="text-xs font-semibold text-rose-700 dark:text-rose-300">
              {hearts < maxHearts
                ? 'Practice saved words to earn +1 Heart!'
                : 'Hearts full — keep climbing the path!'}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onStartRefillHearts}
          className="shrink-0 rounded-xl border-b-4 border-rose-700 bg-rose-500 px-3.5 py-2 text-xs font-black text-white active:translate-y-[2px]"
        >
          Practice +❤️
        </button>
      </div>

      {/* Session Size */}
      <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <span className="text-xs font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Session Size
        </span>
        <div className="inline-flex gap-1.5">
          {PRACTICE_SIZES.map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => setPracticeSize(sz)}
              className={`rounded-xl px-3 py-1.5 text-xs font-black transition ${
                practiceSize === sz
                  ? 'bg-emerald-500 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {sz}
            </button>
          ))}
        </div>
      </div>

      {/* Quizzes 2x2 Grid */}
      <section className="space-y-2">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">Quizzes</h2>
          <span className="text-[11px] font-semibold text-slate-500">
            Due &amp; weak words first, then new ones
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {Object.values(PRACTICE_QUIZ_MODES).map((mode) => {
            const meta = QUIZ_MODE_ICONS[mode.id];
            const Icon = meta.icon;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => onStartPracticeQuiz(mode.id, practiceSize)}
                className="flex flex-col items-start justify-between rounded-2xl border-2 border-slate-200 bg-white p-4 text-left shadow-2xs transition active:scale-95 dark:border-slate-800 dark:bg-slate-900"
              >
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${meta.cls}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <div className="mt-3">
                  <div className="text-sm font-black text-slate-900 dark:text-white">
                    {mode.title}
                  </div>
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    {mode.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Flashcards Row */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">Flashcards</h2>
          <button
            type="button"
            onClick={() => setFlashDirection((d) => (d === 'en' ? 'bn' : 'en'))}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-extrabold text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeftRight className="h-3 w-3" />
            <span>{flashDirection === 'en' ? 'EN → BN' : 'BN → EN'}</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            disabled={dueWords.length === 0}
            onClick={() => startFlashSession('due')}
            className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-3.5 text-left shadow-2xs transition active:scale-95 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900"
          >
            <RotateCcw className="h-5 w-5 text-amber-500" />
            <div className="mt-2.5">
              <div className="text-xs font-black text-slate-900 dark:text-white">Due Reviews</div>
              <div className="text-[11px] font-bold text-amber-600">{dueWords.length} ready</div>
            </div>
          </button>

          <button
            type="button"
            disabled={weakWords.length === 0}
            onClick={() => startFlashSession('weak')}
            className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-3.5 text-left shadow-2xs transition active:scale-95 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900"
          >
            <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
            <div className="mt-2.5">
              <div className="text-xs font-black text-slate-900 dark:text-white">Weak Words</div>
              <div className="text-[11px] font-bold text-rose-500">{weakWords.length} saved</div>
            </div>
          </button>

          <button
            type="button"
            disabled={collectedWords.length === 0}
            onClick={() => startFlashSession('vault')}
            className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-3.5 text-left shadow-2xs transition active:scale-95 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900"
          >
            <Layers className="h-5 w-5 text-emerald-500" />
            <div className="mt-2.5">
              <div className="text-xs font-black text-slate-900 dark:text-white">Vault Shuffle</div>
              <div className="text-[11px] font-bold text-emerald-600">
                {collectedWords.length} words
              </div>
            </div>
          </button>
        </div>
      </section>

      {/* Word Vault */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <h2 className="text-sm font-black text-slate-900 dark:text-white">
            Session Word Vault · জমানো শব্দ ({collectedWords.length})
          </h2>
          <p className="text-[11px] font-semibold text-slate-500">
            {vaultBreakdown.learning} learning · {vaultBreakdown.familiar} familiar ·{' '}
            {vaultBreakdown.mastered} mastered
          </p>
        </div>

        {collectedWords.length > 0 && (
          <div className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={vaultQuery}
                onChange={(e) => {
                  setVaultQuery(e.target.value);
                  setVaultLimit(40);
                }}
                placeholder="Search saved English word or বাংলা অর্থ..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-xs font-semibold outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800"
              />
              {vaultQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setVaultQuery('');
                    setVaultLimit(40);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex gap-1.5 overflow-x-auto pb-0.5">
              {VAULT_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setVaultFilter(f.id);
                    setVaultLimit(40);
                  }}
                  className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold transition ${
                    vaultFilter === f.id
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {collectedWords.length === 0 ? (
          <div className="rounded-xl bg-slate-50 p-6 text-center text-xs font-semibold text-slate-500 dark:bg-slate-800/60">
            Complete your first lesson on the Path to start collecting words here!
          </div>
        ) : visibleVault.length === 0 ? (
          <div className="rounded-xl bg-slate-50 p-5 text-center text-xs font-semibold text-slate-500 dark:bg-slate-800/60">
            No saved words match this filter.
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleVault.map((w) => {
                const lvl = masteryData[w.id] || 'learning';
                const isWeak = difficultIds.includes(w.id);
                return (
                  <div key={w.id} className="flex items-center justify-between gap-2 py-2.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        const anchorEl = e.currentTarget;
                        speakWord(w.word, ttsLang);
                        setPopover((prev) =>
                          prev?.vocab?.id === w.id && prev?.anchorEl === anchorEl
                            ? null
                            : { vocab: w, anchorEl }
                        );
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {w.word}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-800">
                          {MASTERY_META[lvl]?.label || lvl}
                        </span>
                      </div>
                      <div className="truncate text-xs text-slate-600 dark:text-slate-300">
                        {w.meaningBn}
                      </div>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => speakWord(w.word, ttsLang)}
                        className="rounded-lg p-2 text-slate-400 hover:text-emerald-600"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleDifficult(w.id)}
                        className={`rounded-lg p-2 ${isWeak ? 'text-amber-500' : 'text-slate-300'}`}
                      >
                        <Star className={`h-4 w-4 ${isWeak ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {filteredVault.length > vaultLimit && (
              <button
                type="button"
                onClick={() => setVaultLimit((n) => n + 40)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Show more ({filteredVault.length - vaultLimit} remaining)
              </button>
            )}
          </>
        )}

        {popover && (
          <WordPopover
            vocab={popover.vocab}
            anchorEl={popover.anchorEl}
            onClose={() => setPopover(null)}
            ttsLang={ttsLang}
            masteryLevel={masteryData[popover.vocab.id]}
            isWeak={difficultIds.includes(popover.vocab.id)}
            onToggleWeak={() => onToggleDifficult(popover.vocab.id)}
            showOpenStory
            onOpenLesson={onOpenStory}
          />
        )}
      </section>
    </div>
  );
}
