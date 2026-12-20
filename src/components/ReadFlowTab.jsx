import { useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, Clock, Search, Play, CheckCircle2, X } from 'lucide-react';
import { estimateReadMinutes } from '../utils/storyParser';
import { getLessonStageProgress, getThemeStyle } from '../utils/progression';
import InteractiveStoryBody from './InteractiveStoryBody';

export default function ReadFlowTab({
  lessons,
  activeStoryId,
  setActiveStoryId,
  stageProgress,
  masteryData,
  difficultIds,
  onToggleDifficult,
  onSetMastery,
  wordEchoMap,
  ttsLang,
  paperMode,
  setPaperMode,
  fontSize,
  setFontSize,
  inlineGlosses,
  setInlineGlosses,
  onStartStoryLesson,
  dictionary = null,
}) {
  const [query, setQuery] = useState('');
  const [tierFilter, setTierFilter] = useState('All');

  const activeLesson = useMemo(
    () => (activeStoryId ? lessons.find((l) => l.id === activeStoryId) : null),
    [lessons, activeStoryId]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return lessons.filter((l) => {
      if (tierFilter !== 'All' && l.difficulty !== tierFilter) return false;
      if (!q) return true;
      if (l.title.toLowerCase().includes(q) || l.snippetBn.toLowerCase().includes(q)) return true;
      return l.stories.some((s) =>
        s.vocab.some(
          (v) => v.word.toLowerCase().includes(q) || v.meaningBn.toLowerCase().includes(q)
        )
      );
    });
  }, [lessons, query, tierFilter]);

  if (activeLesson) {
    return (
      <div className="mx-auto max-w-lg space-y-4 pb-24">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setActiveStoryId(null)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-extrabold text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>All Stories</span>
          </button>

          <button
            type="button"
            onClick={() => onStartStoryLesson(activeLesson, 'unified')}
            className="inline-flex items-center gap-1.5 rounded-xl border-b-2 border-emerald-700 bg-emerald-500 px-3.5 py-2 text-xs font-black text-white active:translate-y-[1px]"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>Practice This Story</span>
          </button>
        </div>

        <InteractiveStoryBody
          lesson={activeLesson}
          stories={activeLesson.stories}
          selectedVocab={null}
          onSelectVocab={() => {}}
          masteryData={masteryData}
          difficultIds={difficultIds}
          onToggleDifficult={onToggleDifficult}
          onQuickMastered={(id) => onSetMastery(id, 'mastered')}
          wordEchoMap={wordEchoMap}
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
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-24">
      <div className="rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 p-4 text-white shadow-sm">
        <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-white/85">
          <BookOpen className="h-4 w-4" />
          <span>গল্পে গল্পে পড়া</span>
        </div>
        <h1 className="mt-1 text-lg font-black">Stories</h1>
        <p className="mt-0.5 text-xs text-white/90">
          Tap any story to read with inline Bangla meanings and pronunciation.
        </p>
      </div>

      {/* Search + Level Filter */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search story topic, English word, or বাংলা অর্থ..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-9 pr-8 text-xs font-semibold outline-none focus:border-emerald-500 dark:border-slate-800 dark:bg-slate-900"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {['All', 'Foundation', 'Intermediate', 'Upper-Intermediate', 'Mastery'].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTierFilter(t)}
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
      </div>

      {/* Story Feed */}
      <div className="space-y-3">
        {filtered.slice(0, 60).map((lesson) => {
          const style = getThemeStyle(lesson.theme);
          const prog = getLessonStageProgress(lesson.id, stageProgress);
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
                {prog.isComplete && <CheckCircle2 className="mt-0.5 h-3.5 w-3.5" />}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-emerald-600 dark:text-emerald-400">
                    {lesson.theme} · {lesson.difficulty}
                  </span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-400">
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
        })}
        {filtered.length > 60 && (
          <div className="py-2 text-center text-xs font-semibold text-slate-400">
            Showing first 60 of {filtered.length} stories — search or filter to narrow down.
          </div>
        )}
      </div>
    </div>
  );
}
