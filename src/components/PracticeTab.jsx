import { useMemo, useState } from 'react';
import {
  Heart, Sparkles, Star, Volume2, RotateCcw, Play, Layers,
} from 'lucide-react';
import { speakWord } from '../utils/speech';
import { isWordDue, MASTERY_META } from '../utils/srs';

export default function PracticeTab({
  allWords,
  masteryData,
  reviewData,
  difficultIds,
  hearts,
  maxHearts = 5,
  onToggleDifficult,
  onStartRefillHearts,
  onOpenStory,
  onRateWord,
  ttsLang,
}) {
  const [flashMode, setFlashMode] = useState(null); // null | 'due' | 'weak' | 'session'
  const [sessionDeck, setSessionDeck] = useState([]);
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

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

  const startFlashSession = (mode) => {
    const snapshot =
      mode === 'due'
        ? [...dueWords]
        : mode === 'weak'
          ? [...weakWords]
          : collectedWords.slice(0, 25);
    setSessionDeck(snapshot);
    setCardIdx(0);
    setFlipped(false);
    setFlashMode(mode);
  };

  if (flashMode) {
    const card = sessionDeck[cardIdx];
    if (!card) {
      return (
        <div className="mx-auto max-w-lg space-y-4 pb-24">
          <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <Sparkles className="mx-auto h-10 w-10 text-emerald-500" />
            <h2 className="mt-3 text-lg font-black">Review Session Finished!</h2>
            <button
              type="button"
              onClick={() => {
                setFlashMode(null);
                setSessionDeck([]);
                setCardIdx(0);
                setFlipped(false);
              }}
              className="mt-4 w-full rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 py-3 text-sm font-black text-white"
            >
              Back to Practice Hub
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="mx-auto max-w-lg space-y-4 pb-24">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setFlashMode(null)}
            className="text-xs font-extrabold text-slate-500 hover:text-slate-800"
          >
            ← Back
          </button>
          <span className="text-xs font-extrabold text-slate-500">
            {cardIdx + 1} / {sessionDeck.length}
          </span>
        </div>

        <div
          onClick={() => setFlipped((f) => !f)}
          className="cursor-pointer rounded-3xl border-2 border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900"
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              speakWord(card.word, ttsLang);
            }}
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

          {flipped ? (
            <div className="mt-6 rounded-2xl bg-emerald-50 p-4 text-xl font-extrabold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
              {card.meaningBn}
            </div>
          ) : (
            <div className="mt-6 text-xs font-bold text-slate-400">
              Tap card to reveal Bangla meaning
            </div>
          )}
        </div>

        {flipped && (
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { id: 'again', label: 'Missed', cls: 'border-rose-700 bg-rose-500 text-white' },
              { id: 'hard', label: 'Hard', cls: 'border-amber-600 bg-amber-400 text-amber-950' },
              { id: 'good', label: 'Got It', cls: 'border-emerald-700 bg-emerald-500 text-white' },
            ].map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => {
                  onRateWord(card.id, btn.id);
                  setCardIdx((i) => i + 1);
                  setFlipped(false);
                }}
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

  return (
    <div className="mx-auto max-w-lg space-y-5 pb-24">
      {/* Refill Hearts Card (Pure Duolingo) */}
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

      {/* Practice Cards (Pathdhara অনুশীলনী + Duolingo SRS) */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={dueWords.length === 0}
          onClick={() => startFlashSession('due')}
          className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-4 text-left shadow-2xs transition active:scale-95 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900"
        >
          <RotateCcw className="h-6 w-6 text-amber-500" />
          <div className="mt-3">
            <div className="text-sm font-black text-slate-900 dark:text-white">Due Reviews</div>
            <div className="text-xs font-bold text-amber-600">{dueWords.length} ready today</div>
          </div>
        </button>

        <button
          type="button"
          disabled={weakWords.length === 0}
          onClick={() => startFlashSession('weak')}
          className="flex flex-col justify-between rounded-2xl border-2 border-slate-200 bg-white p-4 text-left shadow-2xs transition active:scale-95 disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900"
        >
          <Star className="h-6 w-6 fill-amber-400 text-amber-400" />
          <div className="mt-3">
            <div className="text-sm font-black text-slate-900 dark:text-white">Weak Words</div>
            <div className="text-xs font-bold text-rose-500">{weakWords.length} bookmarked</div>
          </div>
        </button>
      </div>

      {/* Session Word Vault ("অনুশীলনী: সেশনে জমা শব্দ" inspired by Pathdhara) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-black text-slate-900 dark:text-white">
              Session Word Vault · জমানো শব্দ
            </h2>
            <p className="text-[11px] font-semibold text-slate-500">
              {collectedWords.length} words collected from your completed lessons
            </p>
          </div>
          {collectedWords.length > 0 && (
            <button
              type="button"
              onClick={() => startFlashSession('session')}
              className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-extrabold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
            >
              <Play className="h-3 w-3 fill-current" /> Flashcards
            </button>
          )}
        </div>

        {collectedWords.length === 0 ? (
          <div className="rounded-xl bg-slate-50 p-6 text-center text-xs font-semibold text-slate-500 dark:bg-slate-800/60">
            Complete your first lesson on the Path to start collecting words here!
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {collectedWords.slice(0, 40).map((w) => {
              const lvl = masteryData[w.id] || 'learning';
              const isWeak = difficultIds.includes(w.id);
              return (
                <div key={w.id} className="flex items-center justify-between gap-2 py-2.5">
                  <button
                    type="button"
                    onClick={() => onOpenStory(w.lessonId)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {w.word}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-800">
                        {MASTERY_META[lvl].label}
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
        )}
      </section>
    </div>
  );
}
