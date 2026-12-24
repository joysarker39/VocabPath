import { useEffect, useMemo, useState } from 'react';
import {
  Check, Crown, Lock, Play, Trophy, FastForward, ChevronDown, BookOpen,
  RotateCcw, Navigation,
} from 'lucide-react';
import {
  DIFFICULTY_TIERS,
  findActivePathTarget,
  getLessonStageProgress,
  isLessonUnlocked,
  isUnitUnlocked,
} from '../utils/progression';

// Clean mobile-safe horizontal wave offsets (fits inside 360px phone screens without horizontal overflow)
const WAVE_OFFSETS = [0, 34, 52, 34, 0, -34, -52, -34];

export default function LearningPath({
  units,
  stageProgress,
  unlockedUnitIds,
  bossPassedUnitIds,
  freeExplore,
  dueCount = 0,
  uiLang = 'en',
  onQuickStartDueReview,
  onStartUnifiedLesson,
  onStartUnitBoss,
  onStartUnitJump,
  onOpenReadFlow,
}) {
  const activeTarget = useMemo(
    () => findActivePathTarget(units, stageProgress, unlockedUnitIds, freeExplore),
    [units, stageProgress, unlockedUnitIds, freeExplore]
  );

  const activeTierDefault =
    units.find((u) => u.id === activeTarget?.unitId)?.tier || 'Foundation';

  const [selectedTier, setSelectedTier] = useState(activeTierDefault);
  const [selectedLessonId, setSelectedLessonId] = useState(null);
  const [showSectionPicker, setShowSectionPicker] = useState(false);

  // Sync section automatically when activeTarget moves to a new difficulty tier (e.g. placement or clearing a tier)
  useEffect(() => {
    setSelectedTier(activeTierDefault);
  }, [activeTierDefault]);

  const tierMeta = DIFFICULTY_TIERS.find((t) => t.id === selectedTier) || DIFFICULTY_TIERS[0];
  const tierUnits = useMemo(
    () => units.filter((u) => u.tier === selectedTier),
    [units, selectedTier]
  );

  const tierDoneCount = useMemo(() => {
    const all = tierUnits.flatMap((u) => u.lessons);
    const done = all.filter((l) => getLessonStageProgress(l.id, stageProgress).isComplete).length;
    return { done, total: all.length };
  }, [tierUnits, stageProgress]);

  const jumpToCurrentLesson = () => {
    if (!activeTarget) return;
    if (selectedTier !== activeTierDefault) {
      setSelectedTier(activeTierDefault);
    }
    setSelectedLessonId(activeTarget.lessonId);
    setTimeout(() => {
      document
        .getElementById(`path-node-${activeTarget.lessonId}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 60);
  };

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-24">
      {/* Smart Due Reviews Banner — closes the SRS retention loop right on the Home Path */}
      {dueCount > 0 && onQuickStartDueReview && (
        <button
          type="button"
          onClick={onQuickStartDueReview}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border-2 border-amber-300 bg-gradient-to-r from-amber-50 to-orange-50 px-4 py-3 text-left shadow-2xs transition active:scale-[0.99] dark:border-amber-800/70 dark:from-amber-950/50 dark:to-orange-950/40"
        >
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-white shadow-2xs">
              <RotateCcw className="h-5 w-5" />
            </span>
            <div>
              <div className="text-xs font-black text-amber-950 dark:text-amber-100">
                {uiLang === 'bn'
                  ? `${dueCount}টি শব্দ রিভিউয়ের সময় হয়েছে!`
                  : `${dueCount} ${dueCount === 1 ? 'word' : 'words'} fading today!`}
              </div>
              <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                {uiLang === 'bn'
                  ? '২ মিনিটের ফ্ল্যাশকার্ড রিভিউ করে XP অর্জন করুন'
                  : 'Quick 2-min spaced review to lock them in (+XP)'}
              </div>
            </div>
          </div>
          <span className="shrink-0 rounded-xl bg-amber-500 px-3 py-1.5 text-[11px] font-black text-white">
            {uiLang === 'bn' ? 'রিভিউ' : 'Review'}
          </span>
        </button>
      )}

      {/* Duolingo Section Selector Header + Jump to Active */}
      <div className="relative flex items-stretch gap-2">
        <button
          type="button"
          onClick={() => setShowSectionPicker((s) => !s)}
          aria-expanded={showSectionPicker}
          className="flex flex-1 items-center justify-between rounded-2xl border-2 border-slate-200 bg-white px-4 py-3 text-left shadow-2xs transition active:scale-[0.99] dark:border-slate-800 dark:bg-slate-900"
        >
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              {tierMeta.title}
            </div>
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {tierDoneCount.done} of {tierDoneCount.total} lessons completed
            </div>
          </div>
          <ChevronDown
            className={`h-5 w-5 text-slate-400 transition-transform ${
              showSectionPicker ? 'rotate-180' : ''
            }`}
          />
        </button>

        {activeTarget && (
          <button
            type="button"
            onClick={jumpToCurrentLesson}
            title="Scroll to your current lesson"
            aria-label="Jump to current lesson"
            className="flex shrink-0 flex-col items-center justify-center rounded-2xl border-2 border-emerald-200 bg-emerald-50 px-3 text-emerald-700 transition hover:bg-emerald-100 active:scale-95 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300"
          >
            <Navigation className="h-4 w-4" />
            <span className="mt-0.5 text-[10px] font-black">{uiLang === 'bn' ? 'চলতি' : 'Next'}</span>
          </button>
        )}
      </div>

      {showSectionPicker && (
        <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-2 shadow-xl dark:border-slate-700 dark:bg-slate-900">
          {DIFFICULTY_TIERS.map((tier) => {
            const tUnits = units.filter((u) => u.tier === tier.id);
            const tLessons = tUnits.flatMap((u) => u.lessons);
            const tDone = tLessons.filter(
              (l) => getLessonStageProgress(l.id, stageProgress).isComplete
            ).length;
            const active = tier.id === selectedTier;
            return (
              <button
                key={tier.id}
                type="button"
                onClick={() => {
                  setSelectedTier(tier.id);
                  setShowSectionPicker(false);
                  setSelectedLessonId(null);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-left transition ${
                  active
                    ? 'bg-emerald-50 text-emerald-900 ring-1 ring-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-100'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div>
                  <div className="text-xs font-extrabold">{tier.title}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {tier.subtitle}
                  </div>
                </div>
                <span className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-extrabold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {tDone}/{tLessons.length}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Units in Selected Section */}
      {tierUnits.map((unit) => {
        const globalUnitIdx = units.findIndex((u) => u.id === unit.id);
        const unitUnlocked = isUnitUnlocked(
          globalUnitIdx,
          units,
          stageProgress,
          unlockedUnitIds,
          freeExplore
        );
        const bossPassed = bossPassedUnitIds.includes(unit.id);
        const completedInUnit = unit.lessons.filter(
          (l) => getLessonStageProgress(l.id, stageProgress).isComplete
        ).length;

        return (
          <section key={unit.id} className="space-y-4">
            {/* Unit Banner */}
            <div
              className={`rounded-2xl bg-gradient-to-r ${unit.style.gradient} p-4 text-white shadow-sm`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/85">
                    Unit {unit.number} ({completedInUnit}/{unit.lessons.length})
                  </div>
                  <h2 className="truncate text-lg font-black tracking-tight">{unit.title}</h2>
                </div>

                {!unitUnlocked ? (
                  <button
                    type="button"
                    onClick={() => onStartUnitJump(unit)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border-b-2 border-slate-300 bg-white px-3 py-2 text-xs font-black text-slate-900 active:translate-y-[1px]"
                  >
                    <FastForward className="h-3.5 w-3.5 text-emerald-600" />
                    <span>{uiLang === 'bn' ? 'জাম্প' : 'Jump'}</span>
                  </button>
                ) : (
                  <span className="shrink-0 rounded-xl bg-white/20 px-2.5 py-1 text-[11px] font-extrabold">
                    {bossPassed ? 'Cleared ★' : 'Active'}
                  </span>
                )}
              </div>
            </div>

            {/* Winding Stepping Stones */}
            <div className="relative flex flex-col items-center py-2">
              {unit.lessons.map((lesson, idx) => {
                const prog = getLessonStageProgress(lesson.id, stageProgress);
                const unlocked = isLessonUnlocked(
                  idx,
                  unit,
                  unitUnlocked,
                  stageProgress,
                  freeExplore
                );
                const isActive = activeTarget?.lessonId === lesson.id;
                const isSelected = selectedLessonId === lesson.id;
                const offsetX = WAVE_OFFSETS[idx % WAVE_OFFSETS.length];
                const nextOffsetX =
                  idx + 1 < unit.lessons.length
                    ? WAVE_OFFSETS[(idx + 1) % WAVE_OFFSETS.length]
                    : 0;

                const pct = Math.round((prog.completedCore / prog.totalCore) * 100);
                const radius = 34;
                const circ = 2 * Math.PI * radius;
                const dashOffset = circ - (pct / 100) * circ;

                const nodeStatus = !unlocked
                  ? 'locked'
                  : prog.isLegendary
                    ? 'legendary complete'
                    : prog.isComplete
                      ? 'completed'
                      : 'ready to start';

                return (
                  <div key={lesson.id} id={`path-node-${lesson.id}`} className="flex w-full flex-col items-center">
                    <div
                      className="relative flex flex-col items-center"
                      style={{ transform: `translateX(${offsetX}px)` }}
                    >
                      {isActive && (
                        <div className="mb-1.5 animate-bounce rounded-xl border-2 border-emerald-200 bg-white px-3 py-1 text-[11px] font-black uppercase tracking-wider text-emerald-600 shadow-sm dark:border-emerald-800 dark:bg-slate-800 dark:text-emerald-300">
                          {uiLang === 'bn' ? 'শুরু করুন' : 'Start'}
                        </div>
                      )}

                      <button
                        type="button"
                        aria-label={`${lesson.label}: ${lesson.title} (${nodeStatus})`}
                        aria-expanded={isSelected}
                        onClick={() =>
                          setSelectedLessonId((prev) => (prev === lesson.id ? null : lesson.id))
                        }
                        className="group relative flex h-20 w-20 items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 active:scale-95"
                      >
                        <svg className="absolute inset-0 h-20 w-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                          <circle
                            cx="40"
                            cy="40"
                            r={radius}
                            fill="none"
                            strokeWidth="6"
                            className="stroke-slate-200 dark:stroke-slate-800"
                          />
                          {pct > 0 && (
                            <circle
                              cx="40"
                              cy="40"
                              r={radius}
                              fill="none"
                              strokeWidth="6"
                              strokeLinecap="round"
                              strokeDasharray={circ}
                              strokeDashoffset={dashOffset}
                              className={prog.isLegendary ? 'stroke-amber-400' : 'stroke-emerald-500'}
                            />
                          )}
                        </svg>

                        <span
                          className={`flex h-14 w-14 flex-col items-center justify-center rounded-full border-b-4 text-xs font-black shadow-sm transition ${
                            !unlocked
                              ? 'border-slate-300 bg-slate-200 text-slate-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500'
                              : prog.isLegendary
                                ? 'border-amber-600 bg-amber-400 text-amber-950'
                                : prog.isComplete
                                  ? 'border-emerald-700 bg-emerald-500 text-white'
                                  : `${unit.style.accentBg} border-black/25 text-white ring-4 ${unit.style.accentRing}`
                          }`}
                        >
                          {!unlocked ? (
                            <Lock className="h-5 w-5" />
                          ) : prog.isLegendary ? (
                            <Crown className="h-6 w-6 fill-current" />
                          ) : prog.isComplete ? (
                            <Check className="h-6 w-6 stroke-[3]" />
                          ) : (
                            <Play className="ml-0.5 h-5 w-5 fill-current" />
                          )}
                        </span>
                      </button>

                      <div className="mt-1 max-w-[165px] truncate text-center text-xs font-extrabold text-slate-700 dark:text-slate-200">
                        {lesson.title.split('·')[0].trim()}
                      </div>
                    </div>

                    {/* Floating Lesson Start Card */}
                    {isSelected && (
                      <div className="vp-pop my-2 w-full max-w-sm rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-lg dark:border-slate-700 dark:bg-slate-900">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                                {lesson.label}
                              </span>
                              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                {lesson.wordCount} words
                              </span>
                            </div>

                            <p className="mt-1.5 line-clamp-2 text-[13px] font-bold leading-relaxed text-slate-800 dark:text-slate-100">
                              {lesson.snippetBn}
                            </p>

                            <div className="mt-2 flex flex-wrap items-center gap-1.5">
                              {lesson.title
                                .split('·')
                                .map((w) => w.trim())
                                .filter(Boolean)
                                .slice(0, 3)
                                .map((word) => (
                                  <span
                                    key={word}
                                    className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                  >
                                    {word}
                                  </span>
                                ))}
                              {lesson.wordCount > 3 && (
                                <span className="text-[10px] font-bold text-slate-400">
                                  +{lesson.wordCount - 3} more
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onOpenReadFlow(lesson.id)}
                            title="Read story"
                            aria-label={`Read ${lesson.label} story`}
                            className="shrink-0 rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                          >
                            <BookOpen className="h-4 w-4" />
                          </button>
                        </div>

                        {!unlocked ? (
                          <div className="mt-3 rounded-xl bg-slate-100 p-3 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                            Finish the previous lesson (or use Jump / Free Explore in Profile) to unlock.
                          </div>
                        ) : (
                          <div className="mt-3.5">
                            <button
                              type="button"
                              onClick={() =>
                                onStartUnifiedLesson(
                                  lesson,
                                  prog.isComplete && !prog.isLegendary ? 'legendary' : 'unified'
                                )
                              }
                              className={`flex w-full items-center justify-center gap-2 rounded-xl border-b-4 py-3 text-sm font-black shadow-xs active:translate-y-[2px] ${
                                prog.isComplete && !prog.isLegendary
                                  ? 'border-amber-600 bg-amber-400 text-amber-950'
                                  : 'border-emerald-700 bg-emerald-500 text-white hover:bg-emerald-600'
                              }`}
                            >
                              {prog.isComplete && !prog.isLegendary ? (
                                <>
                                  <Crown className="h-4 w-4" />
                                  <span>Legendary Challenge (+50 XP)</span>
                                </>
                              ) : (
                                <>
                                  <Play className="h-4 w-4 fill-current" />
                                  <span>
                                    {prog.isComplete
                                      ? 'Practice Again (+25 XP)'
                                      : uiLang === 'bn'
                                        ? 'পাঠ শুরু করুন'
                                        : 'Start Lesson'}
                                  </span>
                                </>
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Smooth Dotted SVG Trail */}
                    {idx < unit.lessons.length - 1 && !isSelected && (
                      <svg
                        className="pointer-events-none my-0.5 h-6 w-40 overflow-visible"
                        viewBox="-80 0 160 24"
                        aria-hidden="true"
                      >
                        <path
                          d={`M ${offsetX} 0 C ${offsetX} 12, ${nextOffsetX} 12, ${nextOffsetX} 24`}
                          fill="none"
                          strokeWidth="3"
                          strokeDasharray="5 5"
                          className={
                            prog.isComplete
                              ? 'stroke-emerald-400 dark:stroke-emerald-600'
                              : 'stroke-slate-300 dark:stroke-slate-700'
                          }
                        />
                      </svg>
                    )}
                  </div>
                );
              })}

              {/* Unit Checkpoint Trophy */}
              <div className="mt-4">
                <button
                  type="button"
                  disabled={!unitUnlocked && !freeExplore}
                  onClick={() => onStartUnitBoss(unit)}
                  className={`flex items-center gap-3 rounded-2xl border-b-4 px-5 py-3 text-left shadow-sm transition active:translate-y-[2px] disabled:opacity-45 ${
                    bossPassed
                      ? 'border-amber-600 bg-amber-400 text-amber-950'
                      : 'border-slate-900 bg-slate-800 text-white dark:border-slate-700 dark:bg-slate-700'
                  }`}
                >
                  <Trophy className="h-5 w-5" />
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider">
                      Unit {unit.number} Checkpoint
                    </div>
                    <div className="text-[11px] opacity-85">
                      {bossPassed
                        ? 'Cleared! Practice +40 XP'
                        : 'Boss Test · Unlock Next Unit (+1 Freeze ❄️)'}
                    </div>
                  </div>
                </button>
              </div>
            </div>
          </section>
        );
      })}
    </div>
  );
}
