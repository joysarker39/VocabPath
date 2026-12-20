import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Volume2, Star, Check, X, BookOpen, Repeat } from 'lucide-react';
import { speakWord } from '../utils/speech';
import { MASTERY_META } from '../utils/srs';

const MASTERY_BADGE_CLS = {
  learning: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-200',
  familiar: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-200',
  mastered: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200',
};

export default function WordPopover({
  vocab,
  word,
  anchorEl,
  onClose,
  ttsLang = 'en-US',
  masteryLevel,
  isWeak = false,
  onToggleWeak,
  onMarkMastered,
  echoes = [],
  onOpenLesson,
  showOpenStory = false,
}) {
  const popoverRef = useRef(null);
  const onCloseRef = useRef(onClose);
  const [pos, setPos] = useState(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useLayoutEffect(() => {
    if (!anchorEl) return undefined;

    const update = () => {
      if (!anchorEl.isConnected) {
        onCloseRef.current?.();
        return;
      }
      const r = anchorEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) {
        onCloseRef.current?.();
        return;
      }
      const pop = popoverRef.current;
      if (!pop) return;
      const pw = pop.offsetWidth;
      const ph = pop.offsetHeight;

      let placement = 'below';
      let top = r.bottom + 8;
      if (top + ph > vh - 80 && r.top - 8 - ph >= 8) {
        top = r.top - 8 - ph;
        placement = 'above';
      } else if (top + ph > vh - 8) {
        top = Math.max(8, vh - 8 - ph);
      }

      const rawLeft = r.left + r.width / 2 - pw / 2;
      const left = Math.max(8, Math.min(vw - pw - 8, rawLeft));
      const arrowLeft = Math.max(16, Math.min(pw - 16, r.left + r.width / 2 - left));

      setPos({ top, left, arrowLeft, placement });
    };

    update();
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [anchorEl, vocab, word, echoes.length]);

  useEffect(() => {
    const onPointerDown = (e) => {
      const target = e.target;
      if (popoverRef.current?.contains(target)) return;
      if (anchorEl?.contains(target)) return;
      onCloseRef.current?.();
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onCloseRef.current?.();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [anchorEl]);

  if (!anchorEl) return null;

  const displayWord = vocab?.word || word || '';
  const pronunciation =
    vocab?.pronunciationBn && vocab.pronunciationBn !== '—' ? vocab.pronunciationBn : null;
  const meaning = vocab?.meaningBn && vocab.meaningBn.trim() ? vocab.meaningBn.trim() : null;
  const showMastery = masteryLevel && masteryLevel !== 'new' && MASTERY_META[masteryLevel];
  const hasActions =
    Boolean(onToggleWeak) ||
    Boolean(onMarkMastered) ||
    Boolean(showOpenStory && onOpenLesson && vocab?.lessonId);

  const node = (
    <div
      ref={popoverRef}
      role="dialog"
      aria-label={`Meaning of ${displayWord}`}
      style={{
        position: 'fixed',
        top: pos ? `${pos.top}px` : '0px',
        left: pos ? `${pos.left}px` : '0px',
        visibility: pos ? 'visible' : 'hidden',
      }}
      className="z-[80] w-[min(20rem,calc(100vw-1rem))] rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xl dark:border-slate-700 dark:bg-slate-900"
    >
      {pos && (
        <span
          aria-hidden="true"
          style={{ left: `${pos.arrowLeft}px` }}
          className={`pointer-events-none absolute h-3 w-3 -translate-x-1/2 rotate-45 border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900 ${
            pos.placement === 'below'
              ? '-top-1.5 border-l border-t'
              : '-bottom-1.5 border-b border-r'
          }`}
        />
      )}

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-base font-black text-slate-900 dark:text-white">
              {displayWord}
            </span>
            {showMastery && (
              <span
                className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                  MASTERY_BADGE_CLS[masteryLevel] ||
                  'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {MASTERY_META[masteryLevel].label}
              </span>
            )}
          </div>
          {pronunciation && (
            <div className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              ({pronunciation})
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => speakWord(displayWord, ttsLang)}
            title="Pronounce"
            aria-label="Pronounce word"
            className="rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
          >
            <Volume2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onCloseRef.current?.()}
            title="Close"
            aria-label="Close meaning popup"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="mt-2.5">
        {meaning ? (
          <div className="text-base font-extrabold leading-snug text-emerald-700 dark:text-emerald-300">
            {meaning}
          </div>
        ) : (
          <div className="text-sm font-medium text-slate-400 dark:text-slate-500">
            অর্থ সংরক্ষিত নেই
          </div>
        )}
      </div>

      {hasActions && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          {onToggleWeak && (
            <button
              type="button"
              onClick={onToggleWeak}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                isWeak
                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-slate-100 text-slate-600 hover:text-amber-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${isWeak ? 'fill-current' : ''}`} />
              <span>{isWeak ? 'Weak' : 'Bookmark'}</span>
            </button>
          )}

          {onMarkMastered && (
            <button
              type="button"
              onClick={onMarkMastered}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                masteryLevel === 'mastered'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-emerald-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              <Check className="h-3.5 w-3.5" />
              <span>{masteryLevel === 'mastered' ? 'Mastered' : 'Mark Mastered'}</span>
            </button>
          )}

          {showOpenStory && onOpenLesson && vocab?.lessonId && (
            <button
              type="button"
              onClick={() => {
                onOpenLesson(vocab.lessonId);
                onCloseRef.current?.();
              }}
              className="ml-auto inline-flex items-center gap-1 rounded-lg bg-sky-50 px-2.5 py-1.5 text-[11px] font-bold text-sky-700 hover:bg-sky-100 dark:bg-sky-950/60 dark:text-sky-300"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Open story</span>
            </button>
          )}
        </div>
      )}

      {echoes.length > 0 && (
        <div className="mt-2.5 flex flex-wrap items-center gap-1 border-t border-slate-100 pt-2 text-[11px] text-indigo-700 dark:border-slate-800 dark:text-indigo-300">
          <Repeat className="h-3 w-3 shrink-0" />
          <span>Also in:</span>
          {echoes.map((e) =>
            onOpenLesson ? (
              <button
                key={e.lessonId}
                type="button"
                onClick={() => {
                  onOpenLesson(e.lessonId);
                  onCloseRef.current?.();
                }}
                className="rounded bg-indigo-50 px-1.5 py-0.5 font-bold hover:underline dark:bg-indigo-950/60"
              >
                {e.lessonLabel}
              </button>
            ) : (
              <span
                key={e.lessonId}
                className="rounded bg-indigo-50 px-1.5 py-0.5 font-bold dark:bg-indigo-950/60"
              >
                {e.lessonLabel}
              </span>
            )
          )}
        </div>
      )}
    </div>
  );

  return createPortal(node, document.body);
}
