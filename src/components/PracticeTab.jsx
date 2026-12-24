import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Heart, Sparkles, Star, Volume2, RotateCcw, Layers,
  BookOpen, ArrowLeftRight, Headphones, Shuffle, Search, X,
  Zap, Timer, Keyboard, Trophy, Infinity as InfinityIcon,
} from 'lucide-react';
import { speakWord } from '../utils/speech';
import { playCorrectSound, playWrongSound, playCompleteSound } from '../utils/sound';
import { isWordDue, getWordMemoryStrength, MASTERY_META } from '../utils/srs';
import { useLocalStorage } from '../utils/storage';
import { shuffle } from '../utils/drillBuilder';
import { extractContextSentence, splitSentenceHighlightParts } from '../utils/storyParser';
import {
  PRACTICE_QUIZ_MODES,
  PRACTICE_SIZES,
  buildPracticePool,
  dedupeByWord,
  pickDistinctMeaningBatch,
} from '../utils/practicePool';
import { getMasteryForWord, getReviewForWord, getWordKey, isWordInList } from '../utils/wordKey';
import WordPopover from './WordPopover';

const QUIZ_MODE_ICONS = {
  meaning: { icon: BookOpen, cls: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300' },
  reverse: { icon: ArrowLeftRight, cls: 'text-sky-600 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-300' },
  listen: { icon: Headphones, cls: 'text-cyan-600 bg-cyan-50 dark:bg-cyan-950/60 dark:text-cyan-300' },
  spell: { icon: Keyboard, cls: 'text-violet-600 bg-violet-50 dark:bg-violet-950/60 dark:text-violet-300' },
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
  { id: 'due', label: 'Due' },
  { id: 'learning', label: 'Learning' },
  { id: 'familiar', label: 'Familiar' },
  { id: 'mastered', label: 'Mastered' },
  { id: 'weak', label: '★ Weak' },
];

const EMPTY_TALLY = { again: 0, hard: 0, good: 0, easy: 0 };

function renderTargetSentence(sentence, targetWord) {
  const parts = splitSentenceHighlightParts(sentence, targetWord);
  return parts.map((part, idx) =>
    part.highlight ? (
      <strong key={idx} className="font-extrabold text-emerald-700 dark:text-emerald-300">
        {part.text}
      </strong>
    ) : (
      <span key={idx}>{part.text}</span>
    )
  );
}

const STRENGTH_CLS = {
  overdue: 'text-rose-600 dark:text-rose-400',
  due: 'text-amber-600 dark:text-amber-400',
  fading: 'text-amber-500 dark:text-amber-300',
  strong: 'text-emerald-600 dark:text-emerald-400',
  new: 'text-slate-400',
};

export default function PracticeTab({
  allWords,
  storyMap,
  wordEchoMap,
  wordSentencesMap,
  masteryData,
  reviewData,
  difficultIds,
  wordNotes = {},
  onSaveNote,
  onSetMastery,
  hearts,
  maxHearts = 5,
  relaxedMode = false,
  nextHeartMinutes = null,
  today,
  soundEnabled = true,
  blitzBest = 0,
  onRecordBlitzScore,
  onAwardFlashcardXp,
  onToggleDifficult,
  onStartRefillHearts,
  onStartPracticeQuiz,
  onOpenStory,
  onRateWord,
  launchRequest = null,
  onConsumeLaunchRequest,
  ttsLang,
  uiLang = 'en',
}) {
  const [practiceSize, setPracticeSize] = useLocalStorage('vt_practiceSize', 10);
  const [flashDirection, setFlashDirection] = useLocalStorage('vt_flashDirection', 'en'); // 'en' | 'bn'

  // Flashcard session state
  const [flashMode, setFlashMode] = useState(null); // null | 'due' | 'weak' | 'vault'
  const [sessionDeck, setSessionDeck] = useState([]);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [tally, setTally] = useState(EMPTY_TALLY);
  const [flashXpEarned, setFlashXpEarned] = useState(0);

  // 60-Second Blitz speed-match state
  const [blitzActive, setBlitzActive] = useState(false);
  const [blitzDone, setBlitzDone] = useState(false);
  const [blitzTimeLeft, setBlitzTimeLeft] = useState(60);
  const [blitzMatches, setBlitzMatches] = useState(0);
  const [blitzCombo, setBlitzCombo] = useState(0);
  const [blitzRound, setBlitzRound] = useState({ left: [], right: [] });
  const [blitzMatchedIds, setBlitzMatchedIds] = useState([]);
  const [blitzPickedLeft, setBlitzPickedLeft] = useState(null);
  const [blitzWrongPair, setBlitzWrongPair] = useState(null);
  const blitzWrongTimerRef = useRef(null);
  const blitzRecordedRef = useRef(false);

  // Vault state
  const [vaultQuery, setVaultQuery] = useState('');
  const [vaultFilter, setVaultFilter] = useState('all');
  const [vaultLimit, setVaultLimit] = useState(40);
  const [popover, setPopover] = useState(null); // { vocab, anchorEl }

  const ratedIdsRef = useRef(new Set());
  const requeuedIdsRef = useRef(new Set());
  const flashRewardedRef = useRef(false);
  const keyHandlerRef = useRef(null);

  const dueWords = useMemo(
    () => allWords.filter((w) => isWordDue(getReviewForWord(reviewData, w), today)),
    [allWords, reviewData, today]
  );

  const weakWords = useMemo(
    () => allWords.filter((w) => isWordInList(difficultIds, w)),
    [allWords, difficultIds]
  );

  // Include BOTH studied words AND bookmarked weak words so ★ Weak items never vanish from the Vault!
  const collectedWords = useMemo(
    () =>
      allWords.filter((w) => {
        const lvl = getMasteryForWord(masteryData, w);
        return (lvl && lvl !== 'new') || isWordInList(difficultIds, w);
      }),
    [allWords, masteryData, difficultIds]
  );

  const vaultBreakdown = useMemo(() => {
    let learning = 0;
    let familiar = 0;
    let mastered = 0;
    for (const w of collectedWords) {
      const lvl = getMasteryForWord(masteryData, w);
      if (lvl === 'mastered') mastered++;
      else if (lvl === 'familiar') familiar++;
      else learning++;
    }
    return { learning, familiar, mastered };
  }, [collectedWords, masteryData]);

  const filteredVault = useMemo(() => {
    const q = vaultQuery.trim().toLowerCase();
    return collectedWords.filter((w) => {
      if (vaultFilter === 'weak' && !isWordInList(difficultIds, w)) return false;
      if (vaultFilter === 'due' && !isWordDue(getReviewForWord(reviewData, w), today)) return false;
      if (vaultFilter === 'learning' || vaultFilter === 'familiar' || vaultFilter === 'mastered') {
        if (getMasteryForWord(masteryData, w) !== vaultFilter) return false;
      }
      if (!q) return true;
      const note = wordNotes[getWordKey(w)] || '';
      return (
        w.word.toLowerCase().includes(q) ||
        (w.meaningBn || '').toLowerCase().includes(q) ||
        note.toLowerCase().includes(q)
      );
    });
  }, [collectedWords, difficultIds, masteryData, reviewData, today, vaultFilter, vaultQuery, wordNotes]);

  const startFlashSession = useCallback(
    (mode) => {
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
          today,
        });
      }
      if (snapshot.length === 0) return false;
      ratedIdsRef.current = new Set();
      requeuedIdsRef.current = new Set();
      flashRewardedRef.current = false;
      setTally(EMPTY_TALLY);
      setFlashXpEarned(0);
      setSessionDeck(snapshot);
      setCardIdx(0);
      setFlipped(false);
      setPopover(null);
      setFlashMode(mode);
      return true;
    },
    [dueWords, weakWords, collectedWords, masteryData, reviewData, difficultIds, practiceSize, today]
  );

  // Honor external quick-launch request (e.g. "Words Fading Today" banner on LearningPath)
  useEffect(() => {
    if (launchRequest?.mode === 'due') {
      if (dueWords.length > 0) {
        startFlashSession('due');
      }
      onConsumeLaunchRequest?.();
    }
  }, [launchRequest, dueWords.length, startFlashSession, onConsumeLaunchRequest]);

  // Award XP once a flashcard session reaches the completion screen
  const activeCard = flashMode ? sessionDeck[cardIdx] : null;
  useEffect(() => {
    if (!flashMode || activeCard || flashRewardedRef.current) return;
    const totalRated = tally.again + tally.hard + tally.good + tally.easy;
    if (totalRated === 0) return;
    flashRewardedRef.current = true;
    const clearedDueBonus = flashMode === 'due' && dueWords.length === 0 ? 10 : 0;
    const xp = totalRated * 2 + clearedDueBonus;
    setFlashXpEarned(xp);
    onAwardFlashcardXp?.(xp, totalRated);
  }, [flashMode, activeCard, tally, dueWords.length, onAwardFlashcardXp]);

  const handleRateCard = (card, rating) => {
    if (!card) return;
    const key = getWordKey(card);
    if (!ratedIdsRef.current.has(key)) {
      ratedIdsRef.current.add(key);
      onRateWord(card, rating);
      setTally((prev) => ({ ...prev, [rating]: prev[rating] + 1 }));
    }
    if (rating === 'again' && !requeuedIdsRef.current.has(key)) {
      requeuedIdsRef.current.add(key);
      setSessionDeck((prev) => [...prev, card]);
    }
    setCardIdx((i) => i + 1);
    setFlipped(false);
  };

  // Fresh keyboard ref so shortcuts never hold stale closures
  keyHandlerRef.current = (e) => {
    if (!flashMode || !activeCard) return;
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

  useEffect(() => {
    const listener = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  // 60-Second Blitz logic
  const dealNextBlitzRound = useCallback(() => {
    const source = collectedWords.length >= 8 ? collectedWords : allWords;
    const batch = pickDistinctMeaningBatch(source, 4);
    setBlitzRound({ left: shuffle(batch), right: shuffle(batch) });
    setBlitzMatchedIds([]);
    setBlitzPickedLeft(null);
    setBlitzWrongPair(null);
  }, [collectedWords, allWords]);

  const startBlitz = () => {
    clearTimeout(blitzWrongTimerRef.current);
    blitzRecordedRef.current = false;
    setBlitzMatches(0);
    setBlitzCombo(0);
    setBlitzTimeLeft(60);
    setBlitzDone(false);
    setBlitzActive(true);
    setPopover(null);
    dealNextBlitzRound();
  };

  useEffect(() => {
    if (!blitzActive || blitzDone) return undefined;
    const id = setInterval(() => {
      setBlitzTimeLeft((t) => {
        if (t <= 1) {
          clearInterval(id);
          setBlitzDone(true);
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [blitzActive, blitzDone]);

  useEffect(() => {
    if (blitzActive && blitzDone && !blitzRecordedRef.current) {
      blitzRecordedRef.current = true;
      playCompleteSound(soundEnabled);
      onRecordBlitzScore?.(blitzMatches);
    }
  }, [blitzActive, blitzDone, blitzMatches, soundEnabled, onRecordBlitzScore]);

  useEffect(() => () => clearTimeout(blitzWrongTimerRef.current), []);

  const handleBlitzRight = (item) => {
    if (!blitzPickedLeft || blitzMatchedIds.includes(item.id) || blitzWrongPair || blitzDone) return;
    const sameMeaning =
      String(blitzPickedLeft.meaningBn || '').trim().toLowerCase() ===
      String(item.meaningBn || '').trim().toLowerCase();
    if (blitzPickedLeft.id === item.id || sameMeaning) {
      playCorrectSound(soundEnabled);
      const nextMatched = Array.from(new Set([...blitzMatchedIds, blitzPickedLeft.id, item.id]));
      setBlitzMatches((m) => m + 1);
      setBlitzCombo((c) => c + 1);
      setBlitzMatchedIds(nextMatched);
      setBlitzPickedLeft(null);
      if (nextMatched.length >= blitzRound.left.length) {
        dealNextBlitzRound();
      }
    } else {
      playWrongSound(soundEnabled);
      setBlitzCombo(0);
      setBlitzWrongPair([blitzPickedLeft.id, item.id]);
      clearTimeout(blitzWrongTimerRef.current);
      blitzWrongTimerRef.current = setTimeout(() => {
        setBlitzWrongPair(null);
        setBlitzPickedLeft(null);
      }, 280);
    }
  };

  // --- 60-Second Blitz Screen ---
  if (blitzActive) {
    if (blitzDone) {
      const earnedXp = Math.max(5, Math.min(40, blitzMatches * 2));
      return (
        <div className="mx-auto max-w-lg space-y-4 pb-24">
          <div className="vp-pop rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 dark:bg-amber-950/60">
              <Trophy className="h-9 w-9" />
            </div>
            <h2 className="mt-3 text-xl font-black text-slate-900 dark:text-white">
              Time&apos;s Up! ⚡
            </h2>
            <p className="mt-1 text-xs font-semibold text-slate-500">
              {blitzMatches >= blitzBest && blitzMatches > 0
                ? 'New personal record!'
                : `Personal best: ${blitzBest} matches`}
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-emerald-50 p-3 dark:bg-emerald-950/50">
                <div className="text-2xl font-black text-emerald-600">{blitzMatches}</div>
                <div className="text-[10px] font-extrabold uppercase text-emerald-700 dark:text-emerald-300">
                  Matches
                </div>
              </div>
              <div className="rounded-2xl bg-amber-50 p-3 dark:bg-amber-950/50">
                <div className="text-2xl font-black text-amber-600">+{earnedXp}</div>
                <div className="text-[10px] font-extrabold uppercase text-amber-700 dark:text-amber-300">
                  XP Earned
                </div>
              </div>
            </div>

            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={startBlitz}
                className="w-full rounded-2xl border-b-4 border-amber-600 bg-amber-400 py-3 text-sm font-black text-amber-950 active:translate-y-[2px]"
              >
                Play Again ⚡
              </button>
              <button
                type="button"
                onClick={() => setBlitzActive(false)}
                className="w-full rounded-2xl border border-slate-200 bg-white py-3 text-sm font-extrabold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Back to Practice
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-lg space-y-4 pb-24">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setBlitzActive(false)}
            className="text-xs font-extrabold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            ← Exit
          </button>
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Zap className="h-3.5 w-3.5 fill-current" /> {blitzMatches}
              {blitzCombo >= 3 && <span className="text-orange-500">· {blitzCombo}x</span>}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-black ${
                blitzTimeLeft <= 10
                  ? 'animate-pulse bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                  : 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              <Timer className="h-3.5 w-3.5" /> {blitzTimeLeft}s
            </span>
          </div>
        </div>

        <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className={`h-full rounded-full transition-all duration-1000 ${
              blitzTimeLeft <= 10 ? 'bg-rose-500' : 'bg-amber-400'
            }`}
            style={{ width: `${(blitzTimeLeft / 60) * 100}%` }}
          />
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <div className="space-y-2.5">
            {blitzRound.left.map((item) => {
              const done = blitzMatchedIds.includes(item.id);
              const sel = blitzPickedLeft?.id === item.id;
              const wrong = blitzWrongPair?.[0] === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={done}
                  onClick={() => setBlitzPickedLeft(item)}
                  className={`min-h-[58px] w-full rounded-2xl border-2 border-b-4 px-3 py-2.5 text-left text-sm font-extrabold transition ${
                    done
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-500 opacity-35 dark:border-emerald-900 dark:bg-emerald-950/30'
                      : wrong
                        ? 'border-rose-500 bg-rose-50 text-rose-700'
                        : sel
                          ? 'border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950/60 dark:text-sky-100'
                          : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                  }`}
                >
                  {item.word}
                </button>
              );
            })}
          </div>
          <div className="space-y-2.5">
            {blitzRound.right.map((item) => {
              const done = blitzMatchedIds.includes(item.id);
              const wrong = blitzWrongPair?.[1] === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={done}
                  onClick={() => handleBlitzRight(item)}
                  className={`min-h-[58px] w-full rounded-2xl border-2 border-b-4 px-3 py-2.5 text-left text-xs font-bold transition ${
                    done
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-500 opacity-35 dark:border-emerald-900 dark:bg-emerald-950/30'
                      : wrong
                        ? 'border-rose-500 bg-rose-50 text-rose-700'
                        : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                  }`}
                >
                  {item.meaningBn}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // --- Flashcards Session Screen ---
  if (flashMode) {
    const card = activeCard;
    const progressPct = sessionDeck.length
      ? Math.min(100, Math.round((cardIdx / sessionDeck.length) * 100))
      : 100;

    if (!card) {
      const remainingForMode =
        flashMode === 'due'
          ? dueWords.length
          : flashMode === 'weak'
            ? weakWords.length
            : collectedWords.length;

      return (
        <div className="mx-auto max-w-lg space-y-4 pb-24">
          <div className="vp-pop rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <Sparkles className="mx-auto h-10 w-10 text-emerald-500" />
            <h2 className="mt-3 text-lg font-black text-slate-900 dark:text-white">
              Review Session Finished!
            </h2>
            {flashXpEarned > 0 && (
              <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-black text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                <Zap className="h-3.5 w-3.5 fill-current" /> +{flashXpEarned} XP earned!
              </div>
            )}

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
              {remainingForMode > 0 ? (
                <button
                  type="button"
                  onClick={() => startFlashSession(flashMode)}
                  className="w-full rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 py-3 text-sm font-black text-white active:translate-y-[2px]"
                >
                  Practice Again ({remainingForMode} ready)
                </button>
              ) : collectedWords.length > 0 && flashMode !== 'vault' ? (
                <button
                  type="button"
                  onClick={() => startFlashSession('vault')}
                  className="w-full rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 py-3 text-sm font-black text-white active:translate-y-[2px]"
                >
                  All caught up! Try Vault Shuffle
                </button>
              ) : null}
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
    const cardNote = wordNotes[getWordKey(card)] || '';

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
          role="button"
          tabIndex={0}
          onClick={() => setFlipped((f) => !f)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setFlipped((f) => !f);
            }
          }}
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
              {cardNote && (
                <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  💡 {cardNote}
                </div>
              )}
              {contextSentence && (
                <p className="mt-4 rounded-xl bg-slate-50 p-3 text-left text-xs leading-relaxed text-slate-600 dark:bg-slate-800/70 dark:text-slate-300">
                  {renderTargetSentence(contextSentence, card.word)}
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
  const heartsFull = hearts >= maxHearts;

  return (
    <div className="mx-auto max-w-lg space-y-5 pb-24">
      {/* Refill Hearts / Relaxed Mode Card */}
      {relaxedMode ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border-2 border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-500 text-white">
              <InfinityIcon className="h-6 w-6" />
            </div>
            <div>
              <div className="text-sm font-black text-emerald-950 dark:text-emerald-100">
                Relaxed Mode Active
              </div>
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                Unlimited hearts — practice freely without interruption!
              </div>
            </div>
          </div>
        </div>
      ) : (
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
                {heartsFull
                  ? 'Hearts full — keep climbing the path!'
                  : `Auto-refill in ~${nextHeartMinutes || 30}m, or practice now for +1 ❤️`}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={heartsFull}
            onClick={onStartRefillHearts}
            className="shrink-0 rounded-xl border-b-4 border-rose-700 bg-rose-500 px-3.5 py-2 text-xs font-black text-white active:translate-y-[2px] disabled:border-rose-300 disabled:bg-rose-200 disabled:text-rose-500 dark:disabled:border-rose-900 dark:disabled:bg-rose-950"
          >
            {heartsFull ? 'Full ❤️' : 'Practice +❤️'}
          </button>
        </div>
      )}

      {/* 60-Second Blitz Banner */}
      <button
        type="button"
        onClick={startBlitz}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border-b-4 border-amber-600 bg-gradient-to-r from-amber-400 to-orange-400 p-4 text-left text-amber-950 shadow-sm transition active:translate-y-[2px]"
      >
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/85 text-amber-600 shadow-2xs">
            <Zap className="h-6 w-6 fill-current" />
          </span>
          <div>
            <div className="text-sm font-black">
              {uiLang === 'bn' ? '৬০-সেকেন্ড স্পিড ব্লিটজ ⚡' : '60-Second Speed Blitz ⚡'}
            </div>
            <div className="text-xs font-bold opacity-85">
              Match as many EN ↔ বাংলা pairs as fast as you can!
              {blitzBest > 0 ? ` · Best: ${blitzBest}` : ''}
            </div>
          </div>
        </div>
        <span className="shrink-0 rounded-xl bg-amber-950 px-3 py-1.5 text-xs font-black text-amber-200">
          Play
        </span>
      </button>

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

      {/* Quizzes Grid */}
      <section className="space-y-2">
        <div className="flex items-baseline justify-between px-1">
          <h2 className="text-sm font-black text-slate-900 dark:text-white">
            {uiLang === 'bn' ? 'কুইজ অনুশীলন' : 'Quizzes'}
          </h2>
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
                className={`flex flex-col items-start justify-between rounded-2xl border-2 border-slate-200 bg-white p-4 text-left shadow-2xs transition active:scale-95 dark:border-slate-800 dark:bg-slate-900 ${
                  mode.id === 'mixed' ? 'col-span-2 flex-row items-center' : ''
                }`}
              >
                <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.cls}`}>
                  <Icon className="h-5 w-5" />
                </span>
                <div className={mode.id === 'mixed' ? 'ml-3 flex-1' : 'mt-3'}>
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
          <h2 className="text-sm font-black text-slate-900 dark:text-white">
            {uiLang === 'bn' ? 'ফ্ল্যাশকার্ড রিভিউ (+XP)' : 'Flashcards (+XP)'}
          </h2>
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
            Word Vault · জমানো শব্দ ({collectedWords.length})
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
                placeholder="Search saved word, বাংলা অর্থ, or personal note..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-8 text-xs font-semibold outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800"
              />
              {vaultQuery && (
                <button
                  type="button"
                  aria-label="Clear vault search"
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

            <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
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
            Complete a lesson or bookmark words in Stories to start building your Word Vault!
          </div>
        ) : visibleVault.length === 0 ? (
          <div className="rounded-xl bg-slate-50 p-5 text-center text-xs font-semibold text-slate-500 dark:bg-slate-800/60">
            No saved words match this filter.
          </div>
        ) : (
          <>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleVault.map((w) => {
                const key = getWordKey(w);
                const lvl = getMasteryForWord(masteryData, w);
                const isWeak = isWordInList(difficultIds, w);
                const mem = getWordMemoryStrength(getReviewForWord(reviewData, w), today);
                const hasNote = Boolean(wordNotes[key]);

                return (
                  <div key={key} className="flex items-center justify-between gap-2 py-2.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        const anchorEl = e.currentTarget;
                        speakWord(w.word, ttsLang);
                        setPopover((prev) =>
                          prev?.vocab && getWordKey(prev.vocab) === key && prev?.anchorEl === anchorEl
                            ? null
                            : { vocab: w, anchorEl }
                        );
                      }}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                          {w.word}
                        </span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-800">
                          {MASTERY_META[lvl]?.label || lvl}
                        </span>
                        {mem.status !== 'new' && (
                          <span className={`text-[10px] font-bold ${STRENGTH_CLS[mem.status]}`}>
                            · {mem.label}
                          </span>
                        )}
                        {hasNote && <span title="Has memory note" className="text-[11px]">💡</span>}
                      </div>
                      <div className="truncate text-xs text-slate-600 dark:text-slate-300">
                        {w.meaningBn}
                      </div>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Pronounce ${w.word}`}
                        onClick={() => speakWord(w.word, ttsLang)}
                        className="rounded-lg p-2 text-slate-400 hover:text-emerald-600"
                      >
                        <Volume2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={isWeak ? `Remove ${w.word} from weak words` : `Bookmark ${w.word}`}
                        onClick={() => onToggleDifficult(w)}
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

        {popover && (() => {
          const k = getWordKey(popover.vocab);
          const echoes = (wordEchoMap?.get(k) || []).filter((e) => e.lessonId !== popover.vocab.lessonId);
          const sentences = wordSentencesMap?.get(k) || [];
          return (
            <WordPopover
              vocab={popover.vocab}
              anchorEl={popover.anchorEl}
              onClose={() => setPopover(null)}
              ttsLang={ttsLang}
              masteryLevel={getMasteryForWord(masteryData, popover.vocab)}
              isWeak={isWordInList(difficultIds, popover.vocab)}
              onToggleWeak={() => onToggleDifficult(popover.vocab)}
              onMarkMastered={onSetMastery ? () => onSetMastery(popover.vocab, 'mastered') : undefined}
              note={wordNotes[k] || ''}
              onSaveNote={onSaveNote ? (txt) => onSaveNote(k, txt) : undefined}
              echoes={echoes}
              contextSentences={sentences.slice(0, 2)}
              showOpenStory
              onOpenLesson={onOpenStory}
            />
          );
        })()}
      </section>
    </div>
  );
}
