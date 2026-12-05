import { useEffect, useState } from 'react';
import {
  Volume2, Star, Check, ChevronLeft, ChevronRight, Focus,
  BookOpen, Brain, EyeOff, Sparkles, X, Repeat,
} from 'lucide-react';
import {
  parseStorySegments,
  splitStoryParagraphs,
  splitStorySentences,
} from '../utils/storyParser';
import { speakWord } from '../utils/speech';

const FONT_SIZE_CLS = {
  sm: 'text-base leading-8',
  md: 'text-lg leading-[2.15rem]',
  lg: 'text-xl leading-[2.5rem]',
};

const PAPER_THEME_CLS = {
  clean: 'bg-white border-slate-200 text-slate-800 dark:bg-slate-900 dark:border-slate-800 dark:text-slate-100',
  sepia: 'bg-[#fbf6ec] border-[#e8dcc5] text-[#2c241b] dark:bg-amber-950/20 dark:border-amber-900/40 dark:text-amber-50',
};

export default function InteractiveStoryBody({
  lesson,
  stories,
  selectedVocab,
  onSelectVocab,
  tappedIds = {},
  masteryData = {},
  difficultIds = [],
  onToggleDifficult,
  onQuickMastered,
  wordEchoMap,
  onOpenEchoLesson,
  ttsLang,
  readingMode = 'read',
  setReadingMode,
  fontSize = 'md',
  setFontSize,
  paperMode = 'sepia',
  setPaperMode,
  inlineGlosses = true,
  setInlineGlosses,
}) {
  const [revealedKeys, setRevealedKeys] = useState({});
  const [sentenceFocus, setSentenceFocus] = useState(false);
  const [activeSentenceIdx, setActiveSentenceIdx] = useState(0);
  const [inlinePopover, setInlinePopover] = useState(null); // { key, vocab, text }

  useEffect(() => {
    setRevealedKeys({});
    setActiveSentenceIdx(0);
    setInlinePopover(null);
  }, [lesson?.id]);

  const handleWordClick = (seg, key) => {
    if (readingMode === 'cloze' && !revealedKeys[key]) {
      setRevealedKeys((p) => ({ ...p, [key]: true }));
    }
    const wordToSpeak = seg.vocab?.word || seg.text;
    speakWord(wordToSpeak, ttsLang);
    if (seg.vocab) {
      onSelectVocab?.(seg.vocab);
      setInlinePopover({ key, vocab: seg.vocab, text: seg.text });
    }
  };

  return (
    <div className="space-y-4">
      {/* Comfortable Reading Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {/* Modes */}
        <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[
            { id: 'read', label: 'Read', icon: BookOpen },
            { id: 'cloze', label: 'Recall', icon: Brain },
            { id: 'hide-meaning', label: 'Quiz View', icon: EyeOff },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setReadingMode?.(id);
                setRevealedKeys({});
                setInlinePopover(null);
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                readingMode === id
                  ? 'bg-white text-emerald-700 shadow-2xs dark:bg-slate-700 dark:text-emerald-200'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Typography & Comfort Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {setInlineGlosses && (
            <button
              type="button"
              onClick={() => setInlineGlosses(!inlineGlosses)}
              title="Show Bangla meaning inline next to English words (Pathdhara ReadFlow)"
              className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                inlineGlosses
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              {inlineGlosses ? 'অর্থসহ' : 'শুধু ইংরেজি'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSentenceFocus((f) => !f);
              setActiveSentenceIdx(0);
            }}
            title="Highlight one sentence at a time"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
              sentenceFocus
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
            }`}
          >
            <Focus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Focus</span>
          </button>

          {setPaperMode && (
            <button
              type="button"
              onClick={() => setPaperMode(paperMode === 'sepia' ? 'clean' : 'sepia')}
              title="Toggle Warm Paper reading background"
              className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                paperMode === 'sepia'
                  ? 'border-amber-300 bg-[#fbf6ec] text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              {paperMode === 'sepia' ? 'Warm Paper' : 'Crisp White'}
            </button>
          )}

          {setFontSize && (
            <div className="inline-flex rounded-lg border border-slate-200 p-0.5 dark:border-slate-700">
              {['sm', 'md', 'lg'].map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setFontSize(sz)}
                  className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold uppercase ${
                    fontSize === sz
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Inline Floating Word Quick-Card (right above the story so eyes stay on text!) */}
      {inlinePopover?.vocab && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 shadow-sm dark:border-emerald-800 dark:bg-emerald-950/60">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-extrabold text-slate-900 dark:text-white">
                {inlinePopover.vocab.word}
              </span>
              {inlinePopover.vocab.pronunciationBn && inlinePopover.vocab.pronunciationBn !== '—' && (
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  ({inlinePopover.vocab.pronunciationBn})
                </span>
              )}
              <span className="text-sm font-bold text-emerald-800 dark:text-emerald-200">
                — {inlinePopover.vocab.meaningBn}
              </span>
            </div>
            {wordEchoMap && (() => {
              const echoes = (wordEchoMap.get(inlinePopover.vocab.word.toLowerCase()) || []).filter(
                (e) => e.lessonId !== lesson.id
              );
              if (!echoes.length) return null;
              return (
                <div className="mt-1 flex flex-wrap items-center gap-1 text-[11px] text-indigo-700 dark:text-indigo-300">
                  <Repeat className="h-3 w-3" />
                  <span>Also in:</span>
                  {echoes.map((e) => (
                    <button
                      key={e.lessonId}
                      type="button"
                      onClick={() => onOpenEchoLesson?.(e.lessonId)}
                      className="rounded bg-white/80 px-1.5 py-0.5 font-bold hover:underline dark:bg-slate-800"
                    >
                      {e.lessonLabel}
                    </button>
                  ))}
                </div>
              );
            })()}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => speakWord(inlinePopover.vocab.word, ttsLang)}
              title="Pronounce"
              className="rounded-lg bg-emerald-600 p-1.5 text-white hover:bg-emerald-700"
            >
              <Volume2 className="h-3.5 w-3.5" />
            </button>
            {onToggleDifficult && (
              <button
                type="button"
                onClick={() => onToggleDifficult(inlinePopover.vocab.id)}
                title="Bookmark Weak ★"
                className={`rounded-lg p-1.5 ${
                  difficultIds.includes(inlinePopover.vocab.id)
                    ? 'bg-amber-100 text-amber-600'
                    : 'bg-white/70 text-slate-500 hover:text-amber-500 dark:bg-slate-800'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    difficultIds.includes(inlinePopover.vocab.id) ? 'fill-current' : ''
                  }`}
                />
              </button>
            )}
            {onQuickMastered && (
              <button
                type="button"
                onClick={() => onQuickMastered(inlinePopover.vocab.id)}
                title="Mark Mastered"
                className={`rounded-lg p-1.5 ${
                  masteryData[inlinePopover.vocab.id] === 'mastered'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white/70 text-slate-500 hover:text-emerald-600 dark:bg-slate-800'
                }`}
              >
                <Check className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setInlinePopover(null)}
              className="rounded-lg p-1 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Stories with Breathable 2-3 Sentence Paragraph Chunking */}
      {stories.map((story) => {
        const paragraphs = splitStoryParagraphs(story.text, 3);
        const allSentences = splitStorySentences(story.text);
        let globalSentenceCounter = 0;

        return (
          <section
            key={story.index}
            className={`rounded-2xl border p-6 shadow-xs transition-colors ${PAPER_THEME_CLS[paperMode]}`}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-extrabold text-white">
                  {lesson.label}
                </span>
                <span className="rounded-full bg-black/5 px-2.5 py-0.5 text-xs font-semibold dark:bg-white/10">
                  {lesson.theme} · {lesson.difficulty}
                </span>
              </div>

              {sentenceFocus && allSentences.length > 1 && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activeSentenceIdx <= 0}
                    onClick={() => setActiveSentenceIdx((i) => Math.max(0, i - 1))}
                    className="rounded-lg border border-black/10 px-2 py-1 text-xs font-bold disabled:opacity-35 dark:border-white/15"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <span className="text-xs font-bold">
                    Sentence {activeSentenceIdx + 1}/{allSentences.length}
                  </span>
                  <button
                    type="button"
                    disabled={activeSentenceIdx >= allSentences.length - 1}
                    onClick={() =>
                      setActiveSentenceIdx((i) => Math.min(allSentences.length - 1, i + 1))
                    }
                    className="rounded-lg border border-black/10 px-2 py-1 text-xs font-bold disabled:opacity-35 dark:border-white/15"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {readingMode === 'cloze' && (
              <div className="mb-4 flex items-center justify-between rounded-xl bg-amber-100/80 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  Recall Mode: guess each highlighted blank from the Bengali story, then tap to reveal!
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const all = {};
                    allSentences.forEach((sent, si) => {
                      parseStorySegments(sent, story.vocab).forEach((sg) => {
                        if (sg.type === 'word') all[`${story.index}-${si}-${sg.key}`] = true;
                      });
                    });
                    setRevealedKeys((p) => ({ ...p, ...all }));
                  }}
                  className="ml-2 shrink-0 font-extrabold underline"
                >
                  Reveal All
                </button>
              </div>
            )}

            <div className={`space-y-4 ${FONT_SIZE_CLS[fontSize]}`}>
              {paragraphs.map((sentGroup, pIdx) => (
                <p key={pIdx}>
                  {sentGroup.map((sentText) => {
                    const sIdx = globalSentenceCounter++;
                    const isFocused = !sentenceFocus || sIdx === activeSentenceIdx;
                    const segs = parseStorySegments(sentText, story.vocab);

                    return (
                      <span
                        key={sIdx}
                        onClick={() => sentenceFocus && setActiveSentenceIdx(sIdx)}
                        className={`mr-1.5 rounded transition-opacity ${
                          sentenceFocus ? 'cursor-pointer' : ''
                        } ${
                          isFocused
                            ? sentenceFocus
                              ? 'bg-amber-200/40 px-1 dark:bg-amber-500/15'
                              : ''
                            : 'opacity-30'
                        }`}
                      >
                        {segs.map((seg) => {
                          if (seg.type === 'text') return <span key={seg.key}>{seg.text}</span>;

                          const revealKey = `${story.index}-${sIdx}-${seg.key}`;
                          const isHidden = readingMode === 'cloze' && !revealedKeys[revealKey];
                          const isSelected =
                            selectedVocab && seg.vocab && selectedVocab.id === seg.vocab.id;
                          const lvl = seg.vocab ? masteryData[seg.vocab.id] || 'new' : 'new';
                          const isTapped = seg.vocab ? tappedIds[seg.vocab.id] : false;

                          return (
                            <button
                              key={seg.key}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleWordClick(seg, revealKey);
                              }}
                              className={`mx-0.5 inline-flex items-center rounded-lg px-2 py-0.5 font-bold transition ${
                                isHidden
                                  ? 'border border-dashed border-amber-500 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-200'
                                  : isSelected
                                    ? 'bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-300'
                                    : lvl === 'mastered' || isTapped
                                      ? 'bg-emerald-100/80 text-emerald-800 hover:bg-emerald-200/70 dark:bg-emerald-950/70 dark:text-emerald-300'
                                      : 'bg-rose-100/85 text-rose-800 hover:bg-rose-200/80 dark:bg-rose-950/60 dark:text-rose-300'
                              }`}
                            >
                              {isHidden ? (
                                <span className="text-sm">
                                  [{seg.vocab?.meaningBn?.split(',')[0] || '???'}]
                                </span>
                              ) : (
                                <span className="inline-flex flex-wrap items-baseline gap-1">
                                  <span>{seg.text}</span>
                                  {inlineGlosses &&
                                    readingMode === 'read' &&
                                    seg.vocab?.meaningBn && (
                                      <span className="text-[0.72em] font-semibold opacity-75">
                                        ({seg.vocab.meaningBn.split(',')[0].trim()})
                                      </span>
                                    )}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </span>
                    );
                  })}
                </p>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
