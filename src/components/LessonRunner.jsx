import { useEffect, useMemo, useRef, useState } from 'react';
import {
  X, Heart, Flame, Volume2, CheckCircle2, XCircle, Trophy,
  RotateCcw, ArrowRight, Lightbulb, Sparkles, BookOpen, Check,
} from 'lucide-react';
import { speakWord, stopSpeaking } from '../utils/speech';
import { playCorrectSound, playWrongSound, playCompleteSound } from '../utils/sound';
import { shuffle, buildDrillQueue } from '../utils/drillBuilder';
import InteractiveStoryBody from './InteractiveStoryBody';

export default function LessonRunner({
  session, // { sessionKey, kind: 'unified'|'legendary'|'boss'|'jump'|'refill', lesson?, unit?, title, xpReward }
  allWords,
  storyMap,
  wordEchoMap,
  masteryData,
  difficultIds,
  onToggleDifficult,
  onSetMastery,
  hearts,
  onLoseHeart,
  onRefillHeart,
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

  // Freeze target words, match pairs, and drill queue ONCE per mounted session
  const [targetWords] = useState(() => {
    if (session.words?.length) return session.words;
    if (lesson) return lesson.stories.flatMap((s) => s.vocab);
    if (unit) return shuffle(unit.lessons.flatMap((l) => l.stories.flatMap((s) => s.vocab))).slice(0, 8);
    const studied = allWords.filter((w) => masteryData[w.id] && masteryData[w.id] !== 'new');
    return shuffle(studied.length >= 6 ? studied : allWords).slice(0, 12);
  });

  const [matchState] = useState(() => {
    const validForMatch = targetWords.filter((w) => w.meaningBn && w.meaningBn.trim());
    const batch = shuffle(validForMatch).slice(0, 5);
    return {
      batch,
      left: shuffle(batch),
      right: shuffle(batch),
    };
  });

  const [initialDrills] = useState(() =>
    buildDrillQueue(targetWords, allWords, storyMap, kind, {
      count: session.words?.length,
      types: session.drillTypes,
    })
  );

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
  const sessionRatingsRef = useRef({});

  const rateInSession = (id, rating) => {
    const prev = sessionRatingsRef.current[id];
    if (prev === 'again') return;
    if (prev && rating !== 'again') return;
    sessionRatingsRef.current[id] = rating;
    onRateWord(id, rating);
  };

  const isChallengeMode = kind === 'legendary' || kind === 'boss' || kind === 'jump';
  const activeHearts = isChallengeMode ? localBossHearts : hearts;
  const currentDrill = queue[0];

  useEffect(() => {
    return () => clearTimeout(autoAdvanceTimer.current);
  }, []);

  // Auto-speak current word in Prep or Spell drill
  useEffect(() => {
    if (phase === 'prep' && targetWords[prepIdx]) {
      speakWord(targetWords[prepIdx].word, ttsLang, 0.9);
    } else if (phase === 'drills' && currentDrill?.type === 'spell') {
      speakWord(currentDrill.wordObj.word, ttsLang, 0.86);
    }
  }, [phase, prepIdx, currentDrill?.key, ttsLang, targetWords]);

  // Clear accurate step tracking + (X/X) label for every phase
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

    // Unified lesson weights: Prep (20%), Story (15%), Match (20%), Drills (45%)
    // Count only TRUE completions (`correctCount` only advances when answered right!)
    if (phase === 'prep') {
      const done = prepIdx + 1;
      const total = Math.max(1, targetWords.length);
      return {
        pct: Math.round((done / total) * 20),
        label: `Prep ${done}/${total}`,
      };
    }
    if (phase === 'story') {
      return {
        pct: 35,
        label: 'Story',
      };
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
    if (pickedLeft.id === item.id) {
      playCorrectSound(soundEnabled);
      speakWord(item.word, ttsLang);
      rateInSession(item.id, 'good');
      const next = [...matchedIds, item.id];
      setMatchedIds(next);
      setPickedLeft(null);
      if (next.length === matchState.batch.length) {
        setTimeout(() => setPhase('drills'), 450);
      }
    } else {
      playWrongSound(soundEnabled);
      setWrongPair([pickedLeft.id, item.id]);
      setTimeout(() => {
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
      if (kind === 'refill') onRefillHeart();
      setPassedResult(true);
      setPhase('done');
    } else {
      setQueue(nextQueue);
    }
  };

  const submitDrill = (given) => {
    if (!currentDrill || feedback) return;
    clearTimeout(autoAdvanceTimer.current);

    const expected =
      currentDrill.type === 'meaning'
        ? currentDrill.wordObj.meaningBn || '—'
        : currentDrill.wordObj.word;
    const isOk = given.trim().toLowerCase() === expected.trim().toLowerCase();

    setSelectedOpt(given);
    setAttemptCount((a) => a + 1);

    if (isOk) {
      playCorrectSound(soundEnabled);
      setCorrectCount((c) => c + 1);
      const nextCombo = combo + 1;
      setCombo(nextCombo);
      setBestCombo((b) => Math.max(b, nextCombo));
      rateInSession(currentDrill.wordObj.id, 'good');
      // Speak the English word when option is chosen
      speakWord(currentDrill.wordObj.word, ttsLang);
      setFeedback({ ok: true, answer: expected, fatal: false });

      // Smooth auto-advance after speaking & brief green flash
      const snapshotDrill = currentDrill;
      autoAdvanceTimer.current = setTimeout(() => {
        moveQueueForward(true, false, snapshotDrill);
      }, 750);
    } else {
      playWrongSound(soundEnabled);
      setCombo(0);
      rateInSession(currentDrill.wordObj.id, 'again');

      if (isChallengeMode) {
        const nextH = localBossHearts - 1;
        setLocalBossHearts(nextH);
        setFeedback({ ok: false, answer: expected, fatal: nextH <= 0 });
      } else if (kind === 'unified') {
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

  // Keyboard support in drills: 1-4 immediately choose & check option, Enter submits spell or continues wrong banner, S speaks
  useEffect(() => {
    if (phase !== 'drills' || !currentDrill) return;
    const onKey = (e) => {
      const inInput = e.target.tagName === 'INPUT';
      if (e.key === 'Enter') {
        if (feedback && !feedback.ok) {
          e.preventDefault();
          advanceManual();
        } else if (!feedback && currentDrill.type === 'spell' && typedInput.trim()) {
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
          currentDrill.type === 'reverse')
      ) {
        const opts =
          currentDrill.type === 'meaning'
            ? currentDrill.meaningOptions
            : currentDrill.wordOptions;
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < opts.length) {
          submitDrill(opts[idx]);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, currentDrill, feedback, typedInput, ttsLang]);

  if (phase === 'done') {
    const passed = Boolean(passedResult);
    const acc = Math.round((correctCount / Math.max(1, attemptCount)) * 100);
    const earnedXp = passed ? xpReward + Math.min(15, bestCombo * 2) : 5;

    return (
      <div className="safe-top safe-bottom fixed inset-0 z-50 flex flex-col justify-between bg-slate-50 px-5 py-8 dark:bg-slate-950">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center text-center">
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
                : 'Practice saved words for free to restore a heart and keep going!'}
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

  return (
    <div className="safe-top safe-bottom fixed inset-0 z-50 flex h-[100dvh] flex-col bg-white dark:bg-slate-950">
      {/* Top Duolingo Progress Bar with Clear (X/X) Counter */}
      <div className="mx-auto flex w-full max-w-lg items-center gap-2.5 px-4 py-3">
        <button
          type="button"
          onClick={() => {
            clearTimeout(autoAdvanceTimer.current);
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

        {kind !== 'refill' && kind !== 'practice' && (
          <div className="flex shrink-0 items-center gap-1 text-sm font-black text-rose-500">
            <Heart className="h-5 w-5 fill-current" />
            <span>{activeHearts}</span>
          </div>
        )}
      </div>

      {/* Main Scrollable Stage Content */}
      <div className="mx-auto w-full max-w-lg flex-1 overflow-y-auto px-4 pb-6">
        {phase === 'prep' && targetWords[prepIdx] && (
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
              <button
                type="button"
                onClick={() => speakWord(targetWords[prepIdx].word, ttsLang, 0.88)}
                className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border-b-4 border-sky-700 bg-sky-500 text-white active:translate-y-[2px]"
              >
                <Volume2 className="h-7 w-7" />
              </button>

              <h2 className="mt-5 text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                {targetWords[prepIdx].word}
              </h2>
              {targetWords[prepIdx].pronunciationBn &&
                targetWords[prepIdx].pronunciationBn !== '—' && (
                  <div className="mt-1.5 text-sm font-bold text-slate-500 dark:text-slate-400">
                    ({targetWords[prepIdx].pronunciationBn})
                  </div>
                )}
              <div className="mt-5 rounded-2xl bg-white p-4 text-xl font-extrabold text-emerald-700 shadow-2xs dark:bg-slate-800 dark:text-emerald-300">
                {targetWords[prepIdx].meaningBn || '—'}
              </div>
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
                শব্দে ট্যাপ করলে অর্থ ও উচ্চারণ দেখতে পাবেন।
              </p>
            </div>

            <InteractiveStoryBody
              lesson={lesson}
              stories={lesson.stories}
              selectedVocab={selectedVocab}
              onSelectVocab={setSelectedVocab}
              masteryData={masteryData}
              difficultIds={difficultIds}
              onToggleDifficult={onToggleDifficult}
              onQuickMastered={(id) => onSetMastery?.(id, 'mastered')}
              wordEchoMap={wordEchoMap}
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

            {currentDrill.type === 'meaning' && (
              <>
                <h2 className="text-lg font-black text-slate-900 dark:text-white">
                  Select the correct meaning
                </h2>
                <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900">
                  <button
                    type="button"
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
                    disabled={Boolean(feedback)}
                    onClick={() => {
                      const w = currentDrill.wordObj.word;
                      const next = Math.min(w.length, hintLen + 1);
                      setHintLen(next);
                      setTypedInput(w.slice(0, next));
                    }}
                    className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-600"
                  >
                    <Lightbulb className="h-4 w-4" /> Hint
                  </button>
                </div>

                <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-800 dark:bg-slate-900">
                  <button
                    type="button"
                    onClick={() => speakWord(currentDrill.wordObj.word, ttsLang, 0.85)}
                    className="flex h-14 w-14 items-center justify-center rounded-2xl border-b-4 border-sky-700 bg-sky-500 text-white active:translate-y-[2px]"
                  >
                    <Volume2 className="h-7 w-7" />
                  </button>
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
                  type="text"
                  value={typedInput}
                  disabled={Boolean(feedback)}
                  onChange={(e) => setTypedInput(e.target.value)}
                  placeholder={`Starts with "${currentDrill.wordObj.word[0]}" (${currentDrill.wordObj.word.length} letters)`}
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
              <div className="space-y-3">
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
                      {feedback.ok ? 'চমৎকার! Moving on…' : `সঠিক উত্তর: ${feedback.answer}`}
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
