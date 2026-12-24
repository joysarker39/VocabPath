import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, Clock, Search, Play, CheckCircle2, X, Check } from 'lucide-react';
import { estimateReadMinutes } from '../utils/storyParser';
import { getLessonStageProgress, getThemeStyle, THEME_CONFIG } from '../utils/progression';
import InteractiveStoryBody from './InteractiveStoryBody';

export default function ReadFlowTab({
  lessons,
  activeStoryId,
  setActiveStoryId,
  stageProgress,
  readStoryIds = [],
  onMarkStoryRead,
  masteryData,
  difficultIds,
  wordNotes = {},
  onSaveNote,
  onToggleDifficult,
  onSetMastery,
  wordEchoMap,
  wordSentencesMap,
  ttsLang,
  paperMode,
  setPaperMode,
  fontSize,
  setFontSize,
  inlineGlosses,
  setInlineGlosses,
  onStartStoryLesson,
  dictionary = null,
  uiLang = 'en',
}) {
  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState('All');
  const [themeFilter, setThemeFilter] = useState('All');
  const [storyLimit, setStoryLimit] = useState(40);
  const [selectedVocab, setSelectedVocab] = useState(null);

  const activeLesson = useMemo(
    () => (activeStoryId ? lessons.find((l) => l.id === activeStoryId) : null),
    [lessons, activeStoryId]
  );

  // Scroll to top cleanly whenever opening or switching stories
  useEffect(() => {
    setSelectedVocab(null);
    if (activeStoryId) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [activeStoryId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lessons.filter((l) => {
      if (tierFilter !== 'All' && l.difficulty !== tierFilter) return false;
      if (themeFilter !== 'All' && l.theme !== themeFilter) return false;
      if (!q) return true;
      if (
        (l.title || '').toLowerCase().includes(q) ||
        (l.snippetBn || '').toLowerCase().includes(q) ||
        (l.theme || '').toLowerCase().includes(q) ||
        (l.label || '').toLowerCase().includes(q) ||
        String(l.lessonNumber || '').includes(q)
      ) {
        return true;
      }
      return l.stories.some((s) =>
        s.vocab.some(
          (v) => v.word.toLowerCase().includes(q) || (v.meaningBn || '').toLowerCase().includes(q)
        )
      );
    });
  }, [lessons, query, tierFilter, themeFilter]);

  if (activeLesson) {
    const isRead =
      readStoryIds.includes(activeLesson.id) ||
      getLessonStageProgress(activeLesson.id, stageProgress).isComplete;

    return (
      <div className="mx-auto max-w-lg space-y-4 pb-24">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setActiveStoryId(null)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{uiLang === 'bn' ? 'সব গল্প' : 'All Stories'}</span>
          </button>

          <button
            type="button"
            onClick={() => onStartStoryLesson(activeLesson, 'unified')}
            className="inline-flex items-center gap-1.5 rounded-xl border-b-2 border-emerald-700 bg-emerald-500 px-3.5 py-2 text-xs font-black text-white active:translate-y-[1px]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>{uiLang === 'bn' ? 'অনুশীলন করুন' : 'Practice This Story'}</span>
          </button>
        </div>

        <InteractiveStoryBody
          lesson={activeLesson}
          stories={activeLesson.stories}
          selectedVocab={selectedVocab}
          onSelectVocab={setSelectedVocab}
          masteryData={masteryData}
          difficultIds={difficultIds}
          wordNotes={wordNotes}
          onSaveNote={onSaveNote}
          onToggleDifficult={onToggleDifficult}
          onQuickMastered={(w) => onSetMastery(w, 'mastered')}
          wordEchoMap={wordEchoMap}
          wordSentencesMap={wordSentencesMap}
          onOpenEchoLesson={(id) => setActiveStoryId(id)}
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

        {/* Reward reading stories in ReadFlow */}
        {onMarkStoryRead && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div>
              <div className="text-xs font-black text-slate-900 dark:text-white">
                {isRead ? 'Story Read ✓' : 'Finished reading this story?'}
              </div>
              <div className="text-[11px] font-semibold text-slate-500">
                {isRead
                  ? 'Try Practice This Story to lock these words into long-term memory.'
                  : 'Mark it read to earn +5 XP & track your reading progress.'}
              </div>
            </div>
            {!isRead && (
              <button
                type="button"
                onClick={() => onMarkStoryRead(activeLesson.id)}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border-b-2 border-emerald-700 bg-emerald-500 px-3.5 py-2 text-xs font-black text-white active:translate-y-[1px]"
              >
                <Check className="h-3.5 w-3.5" />
                <span>Read (+5 XP)</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  const visibleStories = filtered.slice(0, storyLimit);

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-24">
      <div className="rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 p-4 text-white shadow-sm">
        <div className="flex items-center justify-between gap-2 text-xs font-extrabold uppercase tracking-wider text-white/85">
          <span className="flex items-center gap-1.5">
            <BookOpen className="h-4 w-4" />
            <span>গল্পে গল্পে পড়া</span>
          </span>
          <span className="rounded-lg bg-white/20 px-2 py-0.5 text-[10px]">
            {readStoryIds.length}/{lessons.length} read
          </span>
        </div>
        <h1 className="mt-1 text-lg font-black">{uiLang === 'bn' ? 'গল্পের ভান্ডার' : 'Stories'}</h1>
        <p className="mt-0.5 text-xs text-white/90">
          Tap any story to read with adaptive Bangla meanings, audio playlist, and notes.
        </p>
      </div>

      {/* Search + Difficulty + Theme Filters */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setStoryLimit(40);
            }}
            placeholder="Search topic (Nature, Law...), Lesson #, English word, or বাংলা..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-9 pr-8 text-xs font-semibold outline-none focus:border-emerald-500 dark:border-slate-800 dark:bg-slate-900"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery('');
                setStoryLimit(40);
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Difficulty Tier Filter */}
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
          {['All', 'Foundation', 'Intermediate', 'Upper-Intermediate', 'Mastery'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTierFilter(t);
                setStoryLimit(40);
              }}
              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-extrabold transition ${
                tierFilter === t
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-white text-slate-600 dark:bg-slate-900 dark:text-slate-300'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Theme Filter Chips */}
        <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
          {['All', ...THEME_CONFIG.map((t) => t.theme)].map((th) => (
            <button
              key={th}
              type="button"
              onClick={() => {
                setThemeFilter(th);
                setStoryLimit(40);
              }}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                themeFilter === th
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:border-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-200'
                  : 'border-slate-200 bg-white text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400'
              }`}
            >
              {th === 'All' ? 'All Topics' : th}
            </button>
          ))}
        </div>
      </div>

      {/* Story Feed */}
      <div className="space-y-3">
        {visibleStories.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900">
            No stories matched your filter. Try clearing the search or choosing another topic.
          </div>
        ) : (
          visibleStories.map((lesson) => {
            const style = getThemeStyle(lesson.theme);
            const prog = getLessonStageProgress(lesson.id, stageProgress);
            const isRead = prog.isComplete || readStoryIds.includes(lesson.id);
            const mins = estimateReadMinutes(lesson.stories);

            return (
              <button
                key={lesson.id}
                type="button"
                onClick={() => setActiveStoryId(lesson.id)}
                className="flex w-full items-stretch gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-2xs transition active:scale-[0.99] dark:border-slate-800 dark:bg-slate-900"
              >
                <div
                  className={`flex w-12 shrink-0 flex-col items-center justify-center rounded-xl bg-gradient-to-b ${style.gradient} text-white`}
                >
                  <span className="text-xs font-black">{lesson.lessonNumber}</span>
                  {isRead && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5" />}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400">
                      {lesson.theme} · {lesson.difficulty}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] font-semibold text-slate-400">
                      <Clock className="h-3 w-3" /> {mins}m
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-sm font-black text-slate-900 dark:text-white">
                    {lesson.title.split('·').map((w) => w.trim()).filter(Boolean).join(', ')}
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-slate-500 dark:text-slate-400">
                    {lesson.snippetBn}
                  </p>
                </div>
              </button>
            );
          })
        )}

        {filtered.length > storyLimit && (
          <button
            type="button"
            onClick={() => setStoryLimit((n) => n + 40)}
            className="w-full rounded-2xl border border-slate-200 bg-white py-3 text-xs font-extrabold text-slate-700 shadow-2xs hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            Show more stories ({filtered.length - storyLimit} remaining)
          </button>
        )}
      </div>
    </div>
  );
}
