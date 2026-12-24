import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X, Heart, Flame, Volume2, CheckCircle2, XCircle, Trophy,
  RotateCcw, ArrowRight, Lightbulb, Sparkles, BookOpen, Check, Turtle, Repeat, Headphones,
} from 'lucide-react';
import { speakWord, stopSpeaking } from '../utils/speech';
import { playCorrectSound, playWrongSound, playCompleteSound } from '../utils/sound';
import { shuffle, buildDrillQueue } from '../utils/drillBuilder';
import { pickDistinctMeaningBatch } from '../utils/practicePool';
import { getWordKey, normalizeSpellAnswer } from '../utils/wordKey';
import InteractiveStoryBody from './InteractiveStoryBody';

const CONFETTI_PIECES = [
  { left: '12%', bg: 'bg-emerald-400', delay: '0ms' },
  { left: '24%', bg: 'bg-amber-400', delay: '90ms' },
  { left: '38%', bg: 'bg-sky-400', delay: '40ms' },
  { left: '50%', bg: 'bg-rose-400', delay: '130ms' },
  { left: '64%', bg: 'bg-violet-400', delay: '70ms' },
  { left: '78%', bg: 'bg-amber-300', delay: '160ms' },
  { left: '88%', bg: 'bg-emerald-500', delay: '110ms' },
];

function buildSpellPlaceholder(word) {
  const clean = String(word || '').trim();
  const parts = clean.split(/[\s-]+/).filter(Boolean);
  if (parts.length > 1) {
    return `${parts.length} words · starts with "${clean[0]}"`;
  }
  return `Starts with "${clean[0]}" (${clean.length} letters)`;
}

export default function LessonRunner({
  session, // { sessionKey, kind: 'unified'|'legendary'|'boss'|'jump'|'refill'|'practice', lesson?, unit?, title, xpReward }
  allWords,
  storyMap,
  wordEchoMap,
  wordSentencesMap,
  masteryData,
  difficultIds,
  wordNotes = {},
  onSaveNote,
  onToggleDifficult,
  onSetMastery,
  hearts,
  relaxedMode = false,
  onLoseHeart,
  onSwitchToRefill,
  ttsLang,
  soundEnabled,
  paperMode,
  setPaperMode,
  fontSize,
  setFontSize,
  inlineGlosses,
  setInlineGlosses,
  onRateWord,
  onCompleteSession,
  onClose,
  dictionary = null,
}) {
  const { kind, lesson, unit, xpReward } = session;
  const isUnified = kind === 'unified';

  // Freeze target words & distinct-meaning match pairs ONCE per mounted session
  const [targetWords] = useState(() => {
    if (session.words?.length) return session.words;
    if (lesson) return lesson.stories.flatMap((s) => s.vocab);
    if (unit) return shuffle(unit.lessons.flatMap((l) => l.stories.flatMap((s) => s.vocab))).slice(0, 8);
    return shuffle(allWords).slice(0, 12);
  });

  // Deduplicate Match batch by BOTH word AND meaningBn so two right-hand cards never show identical Bangla text!
  const [matchState] = useState(() => {
    const batch = pickDistinctMeaningBatch(targetWords, 5);
    return {
      batch,
      left: shuffle(batch),
      right: shuffle(batch),
    };
  });

  // Prioritize words NOT covered in Match so 100% of typical lessons are actively quizzed
  const [initialDrills] = useState(() => {
    const matchedSet = new Set(matchState.batch.map((w) => w.id));
    const priorityIds = isUnified
      ? targetWords.filter((w) => !matchedSet.has(w.id)).map((w) => w.id)
      : [];
    return buildDrillQueue(targetWords, allWords, storyMap, kind, {
      count: session.words?.length,
      types: session.drillTypes,
      priorityIds,
    });
  });

  // Unified Flow Phases: 'prep' -> 'story' -> 'match' -> 'drills' -> 'done'
  const [phase, setPhase] = useState(isUnified ? 'prep' : 'drills');
  const [prepIdx, setPrepIdx] = useState(0);
  const [selectedVocab, setSelectedVocab] = useState(null);

  // Match phase state
  const [pickedLeft, setPickedLeft] = useState(null);
  const [matchedIds, setMatchedIds] = useState([]);
  const [wrongPair, setWrongPair] = useState(null);

  // Drills queue state
  const [queue, setQueue] = useState(initialDrills);
  const [localBossHearts, setLocalBossHearts] = useState(3);
  const [combo, setCombo] = useState(0);
  const [bestCombo, setBestCombo] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const [attemptCount, setAttemptCount] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState('');
  const [typedInput, setTypedInput] = useState('');
  const [hintLen, setHintLen] = useState(0);
  const [feedback, setFeedback] = useState(null); // { ok, answer, fatal }
  const [passedResult, setPassedResult] = useState(null);

  const autoAdvanceTimer = useRef(null);
  const matchPhaseTimer = useRef(null);
  const wrongPairTimer = useRef(null);
  const sessionRatingsRef = useRef({});
  const spellInputRef = useRef(null);
  const keyHandlerRef = useRef(null);

  const rateInSession = (wordObj, rating) => {
    const key = getWordKey(wordObj);
    if (!key) return;
    const prev = sessionRatingsRef.current[key];
    if (prev === 'again') return;
    if (prev && rating !== 'again') return;
    sessionRatingsRef.current[key] = rating;
    onRateWord(wordObj, rating);
  };

  const isChallengeMode = kind === 'legendary' || kind === 'boss' || kind === 'jump';
  const showHearts =
    kind !== 'refill' && kind !== 'practice' && (isChallengeMode || !relaxedMode);
  const activeHearts = isChallengeMode ? localBossHearts : hearts;
  const currentDrill = queue[0];

  useEffect(() => {
    return () => {
      clearTimeout(autoAdvanceTimer.current);
      clearTimeout(matchPhaseTimer.current);
      clearTimeout(wrongPairTimer.current);
      stopSpeaking();
    };
  }, []);

  // Auto-speak current word in Prep, Spell, or Listen drill & auto-focus Spell input
  useEffect(() => {
    if (phase === 'prep' && targetWords[prepIdx]) {
      speakWord(targetWords[prepIdx].word, ttsLang, 0.9);
    } else if (phase === 'drills' && currentDrill) {
      if (currentDrill.type === 'spell' || currentDrill.type === 'listen') {
        speakWord(currentDrill.wordObj.word, ttsLang, 0.86);
      }
      if (currentDrill.type === 'spell') {
        setTimeout(() => spellInputRef.current?.focus(), 40);
      }
    }
  }, [phase, prepIdx, currentDrill?.key, currentDrill?.type, currentDrill?.wordObj?.word, ttsLang, targetWords]);

  const progressMeta = useMemo(() => {
    if (phase === 'done') {
      return { pct: 100, label: `${initialDrills.length}/${initialDrills.length}` };
    }

    if (!isUnified) {
      const total = Math.max(1, initialDrills.length);
      return {
        pct: Math.round((correctCount / total) * 100),
        label: `${correctCount}/${total}`,
      };
    }

    if (phase === 'prep') {
      const done = prepIdx + 1;
      const total = Math.max(1, targetWords.length);
      return {
        pct: Math.round((done / total) * 20),
        label: `Prep ${done}/${total}`,
      };
    }
    if (phase === 'story') {
      return { pct: 35, label: 'Story' };
    }
    if (phase === 'match') {
      const done = matchedIds.length;
      const total = Math.max(1, matchState.batch.length);
      return {
        pct: 35 + Math.round((done / total) * 20),
        label: `Match ${done}/${total}`,
      };
    }
    const total = Math.max(1, initialDrills.length);
    return {
      pct: Math.min(100, 55 + Math.round((correctCount / total) * 45)),
      label: `Quiz ${correctCount}/${total}`,
    };
  }, [
    phase,
    isUnified,
    prepIdx,
    targetWords.length,
    matchedIds.length,
    matchState.batch.length,
    correctCount,
    initialDrills.length,
  ]);

  const handleMatchRight = (item) => {
    if (!pickedLeft || matchedIds.includes(item.id) || wrongPair) return;
    const isSameMeaning =
      String(pickedLeft.meaningBn || '').trim().toLowerCase() ===
      String(item.meaningBn || '').trim().toLowerCase();
    if (pickedLeft.id === item.id || isSameMeaning) {
      playCorrectSound(soundEnabled);
      speakWord(pickedLeft.word, ttsLang);
      rateInSession(pickedLeft, 'good');
      const next = Array.from(new Set([...matchedIds, pickedLeft.id, item.id]));
      setMatchedIds(next);
      setPickedLeft(null);
      if (next.length >= matchState.batch.length) {
        clearTimeout(matchPhaseTimer.current);
        matchPhaseTimer.current = setTimeout(() => setPhase('drills'), 450);
      }
    } else {
      playWrongSound(soundEnabled);
      setWrongPair([pickedLeft.id, item.id]);
      clearTimeout(wrongPairTimer.current);
      wrongPairTimer.current = setTimeout(() => {
        setWrongPair(null);
        setPickedLeft(null);
      }, 380);
    }
  };

  const moveQueueForward = (wasCorrect, wasFatal, drillItem) => {
    if (wasFatal) {
      setPassedResult(false);
      setPhase('done');
      return;
    }

    let nextQueue = queue.slice(1);
    if (!wasCorrect) {
      nextQueue = [
        ...nextQueue,
        { ...drillItem, key: `${drillItem.key}-r-${Date.now()}`, isRetry: true },
      ];
    }

    setFeedback(null);
    setSelectedOpt('');
    setTypedInput('');
    setHintLen(0);

    if (nextQueue.length === 0) {
      playCompleteSound(soundEnabled);
      setPassedResult(true);
      setPhase('done');
    } else {
      setQueue(nextQueue);
    }
  };

  const submitDrill = (given) => {
    if (!currentDrill || feedback) return;
    clearTimeout(autoAdvanceTimer.current);

    const isMeaningTarget = currentDrill.type === 'meaning' || currentDrill.type === 'listen';
    const expected = isMeaningTarget
      ? currentDrill.wordObj.meaningBn || '—'
      : currentDrill.wordObj.word;

    const isOk =
      currentDrill.type === 'spell'
        ? normalizeSpellAnswer(given) === normalizeSpellAnswer(expected)
        : given.trim().toLowerCase() === expected.trim().toLowerCase();

    setSelectedOpt(given);
    setAttemptCount((a) => a + 1);

    if (isOk) {
      playCorrectSound(soundEnabled);
      setCorrectCount((c) => c + 1);
      const nextCombo = combo + 1;
      setCombo(nextCombo);
      setBestCombo((b) => Math.max(b, nextCombo));
      // If learner needed 2+ hints on spelling, rate 'hard' so SRS reinforces it sooner
      const rating = currentDrill.type === 'spell' && hintLen >= 2 ? 'hard' : 'good';
      rateInSession(currentDrill.wordObj, rating);
      speakWord(currentDrill.wordObj.word, ttsLang);
      setFeedback({ ok: true, answer: expected, fatal: false });

      // Give speech & learner enough time (1150ms) so TTS isn't clipped before the next drill
      const snapshotDrill = currentDrill;
      autoAdvanceTimer.current = setTimeout(() => {
        moveQueueForward(true, false, snapshotDrill);
      }, 1150);
    } else {
      playWrongSound(soundEnabled);
      setCombo(0);
      rateInSession(currentDrill.wordObj, 'again');

      if (isChallengeMode) {
        const nextH = localBossHearts - 1;
        setLocalBossHearts(nextH);
        setFeedback({ ok: false, answer: expected, fatal: nextH <= 0 });
      } else if (kind === 'unified' && !relaxedMode) {
        const nextH = Math.max(0, hearts - 1);
        onLoseHeart();
        setFeedback({ ok: false, answer: expected, fatal: nextH <= 0 });
      } else {
        setFeedback({ ok: false, answer: expected, fatal: false });
      }
    }
  };

  const advanceManual = () => {
    if (!currentDrill || !feedback) return;
    clearTimeout(autoAdvanceTimer.current);
    moveQueueForward(feedback.ok, feedback.fatal, currentDrill);
  };

  // Always keep latest keyboard handler in ref to eliminate stale closures
  keyHandlerRef.current = (e) => {
    if (phase !== 'drills' || !currentDrill) return;
    const inInput = e.target.tagName === 'INPUT';
    if (e.key === 'Enter') {
      if (feedback) {
        e.preventDefault();
        advanceManual();
      } else if (currentDrill.type === 'spell' && typedInput.trim()) {
        e.preventDefault();
        submitDrill(typedInput);
      }
      return;
    }
    if (!inInput && e.key.toLowerCase() === 's') {
      e.preventDefault();
      speakWord(currentDrill.wordObj.word, ttsLang, 0.88);
      return;
    }
    if (
      !inInput &&
      !feedback &&
      (currentDrill.type === 'cloze' ||
        currentDrill.type === 'meaning' ||
        currentDrill.type === 'listen' ||
        currentDrill.type === 'reverse')
    ) {
      const opts =
        currentDrill.type === 'meaning' || currentDrill.type === 'listen'
          ? currentDrill.meaningOptions
          : currentDrill.wordOptions;
      const idx = Number(e.key) - 1;
      if (idx >= 0 && idx < opts.length) {
        submitDrill(opts[idx]);
      }
    }
  };

  useEffect(() => {
    const listener = (e) => keyHandlerRef.current?.(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const handleSpellHint = () => {
    if (!currentDrill || feedback) return;
    const target = currentDrill.wordObj.word;
    const cur = typedInput;
    // Preserve any correct prefix the learner already typed instead of wiping their answer!
    let matchedPrefix = 0;
    while (
      matchedPrefix < cur.length &&
      matchedPrefix < target.length &&
      normalizeSpellAnswer(cur[matchedPrefix]) === normalizeSpellAnswer(target[matchedPrefix])
    ) {
      matchedPrefix++;
    }
    const maxAllowedHint = Math.max(1, target.length - 1);
    const nextLen = Math.min(maxAllowedHint, Math.max(matchedPrefix, hintLen) + 1);
    setHintLen(nextLen);
    setTypedInput(target.slice(0, nextLen));
    spellInputRef.current?.focus();
  };

  if (phase === 'done') {
    const passed = Boolean(passedResult);
    const acc = Math.round((correctCount / Math.max(1, attemptCount)) * 100);
    const earnedXp = passed ? xpReward + Math.min(15, bestCombo * 2) : 5;

    return (
      <div className="safe-top safe-bottom fixed inset-0 z-50 flex flex-col justify-between bg-slate-50 px-5 py-8 dark:bg-slate-950">
        {passed && (
          <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-12 mx-auto h-36 max-w-md overflow-hidden">
            {CONFETTI_PIECES.map((c, idx) => (
              <span
                key={idx}
                style={{ left: c.left, animationDelay: c.delay }}
                className={`vp-confetti absolute top-0 h-3 w-2 rounded-xs ${c.bg}`}
              />
            ))}
          </div>
        )}

        <div className="vp-pop mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center text-center">
          {passed ? (
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-amber-100 text-amber-500 shadow-inner dark:bg-amber-950/60">
              <Trophy className="h-12 w-12" />
            </div>
          ) : (
            <div className="flex h-24 w-24 items-center justify-center rounded-full bg-rose-100 text-rose-500 dark:bg-rose-950/60">
              <Heart className="h-12 w-12 fill-current" />
            </div>
          )}

          <h2 className="mt-5 text-2xl font-black text-slate-900 dark:text-white">
            {passed
              ? kind === 'refill'
                ? 'Heart Restored! ❤️'
                : kind === 'practice'
                  ? 'অনুশীলন সম্পন্ন! Practice Complete!'
                  : 'পাঠ সম্পন্ন! Lesson Complete!'
              : 'Out of Hearts!'}
          </h2>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {passed
              ? kind === 'practice'
                ? `${initialDrills.length} words reviewed — great focus!`
                : lesson
                  ? `${targetWords.length} words practiced & saved to your Practice Vault.`
                  : 'Great focus!'
              : isChallengeMode
                ? 'That 3-Heart challenge is tough — review the story and try again!'
                : 'Practice saved words for free to restore a heart (or switch on Relaxed Mode in Profile).'}
          </p>

          <div className="mt-6 grid w-full grid-cols-3 gap-3">
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-900 dark:bg-amber-950/50">
              <div className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-300">XP</div>
              <div className="mt-1 text-xl font-black text-amber-600">+{earnedXp}</div>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/50">
              <div className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300">Accuracy</div>
              <div className="mt-1 text-xl font-black text-emerald-600">{acc}%</div>
            </div>
            <div className="rounded-2xl border border-orange-200 bg-orange-50 p-3 dark:border-orange-900 dark:bg-orange-950/50">
              <div className="text-[10px] font-black uppercase text-orange-700 dark:text-orange-300">Combo</div>
              <div className="mt-1 text-xl font-black text-orange-600">{bestCombo}x</div>
            </div>
          </div>
        </div>

        <div className="mx-auto w-full max-w-md space-y-2.5">
          {!passed && !isChallengeMode && onSwitchToRefill && (
            <button
              type="button"
              onClick={() => onSwitchToRefill(earnedXp)}
              className="w-full rounded-2xl border-b-4 border-rose-700 bg-rose-500 py-4 text-sm font-black uppercase tracking-wide text-white active:translate-y-[2px]"
            >
              Practice to Refill Heart ❤️
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onCompleteSession({
                xp: earnedXp,
                bestCombo,
                accuracy: acc,
                passed,
              })
            }
            className="w-full rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 py-4 text-sm font-black uppercase tracking-wide text-white active:translate-y-[2px]"
          >
            {passed ? 'Continue' : 'Back to Path'}
          </button>
        </div>
      </div>
    );
  }

  const prepWord = phase === 'prep' ? targetWords[prepIdx] : null;
  const prepEchoes =
    prepWord && wordEchoMap
      ? (wordEchoMap.get(getWordKey(prepWord)) || []).filter((e) => e.lessonId !== lesson?.id)
      : [];
  const prepNote = prepWord ? wordNotes[getWordKey(prepWord)] : '';

  return (
    <div className="safe-top safe-bottom fixed inset-0 z-50 flex h-[100dvh] flex-col bg-white dark:bg-slate-950">
      {/* Top Progress Bar */}
      <div className="mx-auto flex w-full max-w-lg items-center gap-2.5 px-4 py-3">
        <button
          type="button"
          aria-label="Exit session"
          onClick={() => {
            clearTimeout(autoAdvanceTimer.current);
            clearTimeout(matchPhaseTimer.current);
            clearTimeout(wrongPairTimer.current);
            stopSpeaking();
            onClose();
          }}
          className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="h-6 w-6" />
        </button>

        <div className="h-3.5 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${progressMeta.pct}%` }}
          />
        </div>

        <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-black text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {progressMeta.label}
        </span>

        {combo >= 2 && (
          <span className="inline-flex shrink-0 items-center gap-0.5 text-xs font-black text-orange-500">
            <Flame className="h-4 w-4 fill-current" />
            {combo}
          </span>
        )}

        {showHearts && (
          <div className="flex shrink-0 items-center gap-1 text-sm font-black text-rose-500">
            <Heart className="h-5 w-5 fill-current" />
            <span>{activeHearts}</span>
          </div>
        )}
      </div>

      {/* Main Scrollable Stage Content */}
      <div className="mx-auto w-full max-w-lg flex-1 overflow-y-auto px-4 pb-6">
        {phase === 'prep' && prepWord && (
          <div className="flex h-full flex-col justify-between py-2">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-black text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                <span>শব্দ পরিচিতি ({prepIdx + 1}/{targetWords.length})</span>
              </div>
              <p className="mt-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                গল্প পড়ার আগে শব্দগুলো একবার দেখে ও শুনে নিন:
              </p>
            </div>

            <div className="my-4 rounded-3xl border-2 border-slate-200 bg-slate-50 p-7 text-center shadow-xs dark:border-slate-800 dark:bg-slate-900">
              {prepEchoes.length > 0 && (
                <div className="mb-3 inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1 text-[11px] font-extrabold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                  <Repeat className="h-3 w-3" />
                  <span>Also seen in {prepEchoes[0].lessonLabel}</span>
                </div>
              )}

              <div className="flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  aria-label="Pronounce word"
                  onClick={() => speakWord(prepWord.word, ttsLang, 0.9)}
                  className="flex h-14 w-14 items-center justify-center rounded-2xl border-b-4 border-sky-700 bg-sky-500 text-white active:translate-y-[2px]"
                >
                  <Volume2 className="h-7 w-7" />
                </button>
                <button
                  type="button"
                  aria-label="Pronounce slowly"
                  title="Slow pronunciation (0.65x)"
                  onClick={() => speakWord(prepWord.word, ttsLang, 0.65)}
                  className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-200 bg-white text-sky-600 active:scale-95 dark:border-sky-800 dark:bg-slate-800 dark:text-sky-300"
                >
                  <Turtle className="h-5 w-5" />
                </button>
              </div>

              <h2 className="mt-5 text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                {prepWord.word}
              </h2>
              {prepWord.pronunciationBn && prepWord.pronunciationBn !== '—' && (
                <div className="mt-1.5 text-sm font-bold text-slate-500 dark:text-slate-400">
                  ({prepWord.pronunciationBn})
                </div>
              )}
              <div className="mt-5 rounded-2xl bg-white p-4 text-xl font-extrabold text-emerald-700 shadow-2xs dark:bg-slate-800 dark:text-emerald-300">
                {prepWord.meaningBn || '—'}
              </div>
              {prepNote && (
                <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                  💡 {prepNote}
                </div>
              )}
            </div>

            <div className="text-center">
              <button
                type="button"
                onClick={() => setPhase('story')}
                className="text-xs font-bold text-slate-400 underline hover:text-slate-600"
              >
                Skip to story
              </button>
            </div>
          </div>
        )}

        {phase === 'story' && lesson && (
          <div className="space-y-4 py-2">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-[11px] font-black text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                <BookOpen className="h-3.5 w-3.5" />
                <span>গল্প পাঠ</span>
              </div>
              <p className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                শব্দে ট্যাপ করলে অর্থ, উচ্চারণ ও নোট দেখতে পাবেন।
              </p>
            </div>

            <InteractiveStoryBody
              lesson={lesson}
              stories={lesson.stories}
              selectedVocab={selectedVocab}
              onSelectVocab={setSelectedVocab}
              masteryData={masteryData}
              difficultIds={difficultIds}
              wordNotes={wordNotes}
              onSaveNote={onSaveNote}
              onToggleDifficult={onToggleDifficult}
              onQuickMastered={(w) => onSetMastery?.(w, 'mastered')}
              wordEchoMap={wordEchoMap}
              wordSentencesMap={wordSentencesMap}
              ttsLang={ttsLang}
              readingMode="read"
              fontSize={fontSize}
              setFontSize={setFontSize}
              paperMode={paperMode}
              setPaperMode={setPaperMode}
              inlineGlosses={inlineGlosses}
              setInlineGlosses={setInlineGlosses}
              dictionary={dictionary}
            />
          </div>
        )}

        {phase === 'match' && (
          <div className="space-y-4 py-2">
            <h2 className="text-lg font-black text-slate-900 dark:text-white">
              Tap the matching pairs
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2.5">
                {matchState.left.map((item) => {
                  const done = matchedIds.includes(item.id);
                  const sel = pickedLeft?.id === item.id;
                  const wrong = wrongPair?.[0] === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={done}
                      onClick={() => setPickedLeft(item)}
                      className={`min-h-[52px] w-full rounded-2xl border-2 border-b-4 px-3 py-2.5 text-left text-sm font-extrabold transition ${
                        done
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-500 opacity-40 dark:border-emerald-900 dark:bg-emerald-950/30'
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
                {matchState.right.map((item) => {
                  const done = matchedIds.includes(item.id);
                  const wrong = wrongPair?.[1] === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={done}
                      onClick={() => handleMatchRight(item)}
                      className={`min-h-[52px] w-full rounded-2xl border-2 border-b-4 px-3 py-2.5 text-left text-xs font-bold transition ${
                        done
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-500 opacity-40 dark:border-emerald-900 dark:bg-emerald-950/30'
                          : wrong
                            ? 'border-rose-500 bg-rose-50 text-rose-700'
                            : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900'
                      }`}
                    >
                      {item.meaningBn || '—'}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {phase === 'drills' && currentDrill && (
          <div className="space-y-4 py-2">
            {currentDrill.isRetry && (
              <div className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                <RotateCcw className="h-3 w-3" /> Previous mistake — try again!
              </div>
            )}

            {currentDrill.type === 'cloze' && (
              <>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  Fill in the blank
                </h2>
                <div className="rounded-2xl border border-[#e8dcc5] bg-[#fbf6ec] p-4 text-base leading-8 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                  {currentDrill.masked}
                </div>
                {currentDrill.wordObj.meaningBn && (
                  <div className="text-xs font-bold text-slate-500">
                    অর্থ:{' '}
                    <span className="text-slate-800 dark:text-slate-200">
                      {currentDrill.wordObj.meaningBn}
                    </span>
                  </div>
                )}
                <div className="grid gap-2.5 pt-1">
                  {currentDrill.wordOptions.map((opt) => {
                    const isAnswer =
                      opt.trim().toLowerCase() === currentDrill.wordObj.word.trim().toLowerCase();
                    const sel = selectedOpt === opt;

                    let cls =
                      'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900';
                    if (feedback) {
                      if (isAnswer) {
                        cls =
                          'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100';
                      } else if (sel) {
                        cls =
                          'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-100';
                      }
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => submitDrill(opt)}
                        className={`min-h-[52px] w-full rounded-2xl border-2 border-b-4 px-4 py-3 text-left text-sm font-extrabold transition active:translate-y-[1px] ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {(currentDrill.type === 'meaning' || currentDrill.type === 'listen') && (
              <>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  {currentDrill.type === 'listen'
                    ? 'Listen & select the meaning'
                    : 'Select the correct meaning'}
                </h2>

                {currentDrill.type === 'listen' ? (
                  <div className="flex flex-col items-center gap-3 rounded-2xl border border-sky-200 bg-sky-50/70 p-5 dark:border-sky-900/60 dark:bg-sky-950/30">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        aria-label="Play word audio"
                        onClick={() => speakWord(currentDrill.wordObj.word, ttsLang, 0.88)}
                        className="flex h-14 w-14 items-center justify-center rounded-2xl border-b-4 border-sky-700 bg-sky-500 text-white active:translate-y-[2px]"
                      >
                        <Headphones className="h-7 w-7" />
                      </button>
                      <button
                        type="button"
                        aria-label="Play slowly"
                        onClick={() => speakWord(currentDrill.wordObj.word, ttsLang, 0.65)}
                        className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-200 bg-white text-sky-600 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-300"
                      >
                        <Turtle className="h-5 w-5" />
                      </button>
                    </div>
                    <div className="text-xs font-bold text-sky-700 dark:text-sky-300">
                      {feedback
                        ? currentDrill.wordObj.word
                        : 'Tap to replay audio (or press S)'}
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
                    <button
                      type="button"
                      aria-label="Pronounce word"
                      onClick={() => speakWord(currentDrill.wordObj.word, ttsLang)}
                      className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border-b-4 border-sky-700 bg-sky-500 text-white active:translate-y-[2px]"
                    >
                      <Volume2 className="h-6 w-6" />
                    </button>
                    <div>
                      <div className="text-xl font-black text-slate-900 dark:text-white">
                        {currentDrill.wordObj.word}
                      </div>
                      {currentDrill.wordObj.pronunciationBn &&
                        currentDrill.wordObj.pronunciationBn !== '—' && (
                          <div className="text-xs font-semibold text-slate-500">
                            ({currentDrill.wordObj.pronunciationBn})
                          </div>
                        )}
                    </div>
                  </div>
                )}

                <div className="grid gap-2.5">
                  {currentDrill.meaningOptions.map((opt) => {
                    const isAnswer =
                      opt.trim().toLowerCase() ===
                      (currentDrill.wordObj.meaningBn || '').trim().toLowerCase();
                    const sel = selectedOpt === opt;

                    let cls =
                      'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900';
                    if (feedback) {
                      if (isAnswer) {
                        cls =
                          'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100';
                      } else if (sel) {
                        cls =
                          'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-100';
                      }
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => submitDrill(opt)}
                        className={`min-h-[52px] w-full rounded-2xl border-2 border-b-4 px-4 py-3 text-left text-sm font-bold transition active:translate-y-[1px] ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {currentDrill.type === 'reverse' && (
              <>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  Choose the English word
                </h2>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-center dark:border-slate-800 dark:bg-slate-900">
                  <div className="text-xl font-black text-slate-900 dark:text-white">
                    {currentDrill.wordObj.meaningBn}
                  </div>
                </div>
                <div className="grid gap-2.5 pt-1">
                  {currentDrill.wordOptions.map((opt) => {
                    const isAnswer =
                      opt.trim().toLowerCase() === currentDrill.wordObj.word.trim().toLowerCase();
                    const sel = selectedOpt === opt;

                    let cls =
                      'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900';
                    if (feedback) {
                      if (isAnswer) {
                        cls =
                          'border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-100';
                      } else if (sel) {
                        cls =
                          'border-rose-500 bg-rose-50 text-rose-900 dark:bg-rose-950/60 dark:text-rose-100';
                      }
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={Boolean(feedback)}
                        onClick={() => submitDrill(opt)}
                        className={`min-h-[52px] w-full rounded-2xl border-2 border-b-4 px-4 py-3 text-left text-sm font-extrabold transition active:translate-y-[1px] ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            {currentDrill.type === 'spell' && (
              <>
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-black text-slate-900 dark:text-white">
                    Type what you hear
                  </h2>
                  <button
                    type="button"
                    disabled={Boolean(feedback) || hintLen >= Math.max(1, currentDrill.wordObj.word.length - 1)}
                    onClick={handleSpellHint}
                    className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-600 disabled:opacity-40"
                  >
                    <Lightbulb className="h-4 w-4" /> Hint
                  </button>
                </div>

                <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      aria-label="Play pronunciation"
                      onClick={() => speakWord(currentDrill.wordObj.word, ttsLang, 0.85)}
                      className="flex h-14 w-14 items-center justify-center rounded-2xl border-b-4 border-sky-700 bg-sky-500 text-white active:translate-y-[2px]"
                    >
                      <Volume2 className="h-7 w-7" />
                    </button>
                    <button
                      type="button"
                      aria-label="Play slowly"
                      onClick={() => speakWord(currentDrill.wordObj.word, ttsLang, 0.62)}
                      className="flex h-11 w-11 items-center justify-center rounded-2xl border border-sky-200 bg-white text-sky-600 dark:border-sky-800 dark:bg-slate-800 dark:text-sky-300"
                    >
                      <Turtle className="h-5 w-5" />
                    </button>
                  </div>
                  {currentDrill.wordObj.meaningBn && (
                    <div className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                      {currentDrill.wordObj.meaningBn}
                    </div>
                  )}
                  {currentDrill.masked && (
                    <p className="text-center text-xs text-slate-500">{currentDrill.masked}</p>
                  )}
                </div>

                <input
                  ref={spellInputRef}
                  type="text"
                  value={typedInput}
                  disabled={Boolean(feedback)}
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="done"
                  onChange={(e) => setTypedInput(e.target.value)}
                  placeholder={buildSpellPlaceholder(currentDrill.wordObj.word)}
                  className="w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-4 py-3.5 text-center text-base font-black outline-none focus:border-emerald-500 focus:bg-white dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                />
              </>
            )}
          </div>
        )}
      </div>

      {/* Fixed Bottom Thumb Action Bar */}
      {(phase !== 'drills' || currentDrill?.type === 'spell' || feedback) && (
        <div
          className={`border-t px-4 py-3.5 ${
            feedback
              ? feedback.ok
                ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/90'
                : 'border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/90'
              : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-950'
          }`}
        >
          <div className="mx-auto max-w-lg">
            {phase === 'prep' && (
              <button
                type="button"
                onClick={() => {
                  if (prepIdx + 1 < targetWords.length) {
                    setPrepIdx((i) => i + 1);
                  } else {
                    setPhase('story');
                  }
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 py-3.5 text-sm font-black uppercase tracking-wide text-white active:translate-y-[2px]"
              >
                <span>{prepIdx + 1 < targetWords.length ? 'Next Word' : 'Read the Story'}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {phase === 'story' && (
              <button
                type="button"
                onClick={() => setPhase(matchState.batch.length >= 2 ? 'match' : 'drills')}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 py-3.5 text-sm font-black uppercase tracking-wide text-white active:translate-y-[2px]"
              >
                <Check className="h-4 w-4" />
                <span>Start Practice Drills</span>
              </button>
            )}

            {phase === 'match' && (
              <div className="text-center text-xs font-bold text-slate-400">
                Match all {matchState.batch.length} pairs ({matchedIds.length}/{matchState.batch.length})
              </div>
            )}

            {phase === 'drills' && !feedback && currentDrill?.type === 'spell' && (
              <button
                type="button"
                disabled={!typedInput.trim()}
                onClick={() => submitDrill(typedInput)}
                className="w-full rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 py-3.5 text-sm font-black uppercase tracking-wide text-white disabled:border-slate-300 disabled:bg-slate-200 disabled:text-slate-400 dark:disabled:border-slate-700 dark:disabled:bg-slate-800 active:translate-y-[2px]"
              >
                Check
              </button>
            )}

            {phase === 'drills' && feedback && (
              <div
                onClick={() => feedback.ok && advanceManual()}
                className={`space-y-3 ${feedback.ok ? 'cursor-pointer' : ''}`}
              >
                <div className="flex items-center gap-2.5">
                  {feedback.ok ? (
                    <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="h-6 w-6 shrink-0 text-rose-600" />
                  )}
                  <div className="min-w-0">
                    <div
                      className={`text-sm font-black ${
                        feedback.ok
                          ? 'text-emerald-800 dark:text-emerald-200'
                          : 'text-rose-800 dark:text-rose-200'
                      }`}
                    >
                      {feedback.ok ? 'চমৎকার! Tap or press Enter…' : `সঠিক উত্তর: ${feedback.answer}`}
                    </div>
                    <div className="truncate text-xs opacity-80">
                      {currentDrill?.wordObj.word} — {currentDrill?.wordObj.meaningBn}
                    </div>
                  </div>
                </div>

                {!feedback.ok && (
                  <button
                    type="button"
                    onClick={advanceManual}
                    className="w-full rounded-2xl border-b-4 border-rose-700 bg-rose-500 py-3.5 text-sm font-black uppercase tracking-wide text-white active:translate-y-[2px]"
                  >
                    Continue
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
