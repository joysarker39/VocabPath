import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Focus,
  BookOpen, Brain, EyeOff, Sparkles, Volume2, Square, Turtle, Check,
} from 'lucide-react';
import {
  parseStorySegments,
  splitStoryParagraphs,
  splitStorySentences,
} from '../utils/storyParser';
import { speakWord, stopSpeaking } from '../utils/speech';
import { getMasteryForWord, getWordKey, isWordInList } from '../utils/wordKey';
import WordPopover from './WordPopover';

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
  masteryData = {},
  difficultIds = [],
  wordNotes = {},
  onSaveNote,
  onToggleDifficult,
  onQuickMastered,
  wordEchoMap,
  wordSentencesMap,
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
  dictionary = null,
}) {
  const [mode, setMode] = useState(readingMode);
  const [revealedKeys, setRevealedKeys] = useState({});
  const [quizPeekedKeys, setQuizPeekedKeys] = useState({});
  const [sentenceFocus, setSentenceFocus] = useState(false);
  const [focusPos, setFocusPos] = useState(() => ({ story: stories?.[0]?.index, idx: 0 }));
  const [inlinePopover, setInlinePopover] = useState(null); // { key, vocab, text, anchorEl }

  // Word-by-word Audio Playlist state
  const [playlistIdx, setPlaylistIdx] = useState(-1);
  const [slowAudio, setSlowAudio] = useState(false);
  const playlistActiveRef = useRef(false);
  const playlistTimerRef = useRef(null);

  const allLessonVocab = useMemo(
    () => (stories || []).flatMap((s) => s.vocab || []),
    [stories]
  );

  // Sync mode when prop updates & reset ephemeral story state on lesson change
  useEffect(() => {
    setMode(readingMode);
  }, [readingMode]);

  useEffect(() => {
    setRevealedKeys({});
    setQuizPeekedKeys({});
    setFocusPos({ story: stories?.[0]?.index, idx: 0 });
    setInlinePopover(null);
    playlistActiveRef.current = false;
    setPlaylistIdx(-1);
    clearTimeout(playlistTimerRef.current);
    stopSpeaking();
  }, [lesson?.id, stories]);

  useEffect(() => {
    return () => {
      playlistActiveRef.current = false;
      clearTimeout(playlistTimerRef.current);
      stopSpeaking();
    };
  }, []);

  const stopPlaylist = () => {
    playlistActiveRef.current = false;
    setPlaylistIdx(-1);
    clearTimeout(playlistTimerRef.current);
    stopSpeaking();
  };

  const playFromIndex = (idx, rate) => {
    if (!playlistActiveRef.current || idx >= allLessonVocab.length) {
      playlistActiveRef.current = false;
      setPlaylistIdx(-1);
      return;
    }
    setPlaylistIdx(idx);
    const wordObj = allLessonVocab[idx];
    speakWord(wordObj.word, ttsLang, rate, {
      onEnd: () => {
        if (!playlistActiveRef.current) return;
        playlistTimerRef.current = setTimeout(() => {
          playFromIndex(idx + 1, rate);
        }, 700);
      },
    });
  };

  const togglePlaylist = () => {
    if (playlistIdx >= 0) {
      stopPlaylist();
      return;
    }
    if (!allLessonVocab.length) return;
    playlistActiveRef.current = true;
    playFromIndex(0, slowAudio ? 0.72 : 0.92);
  };

  // Memoize parsed paragraphs, sentences, and segments per story so tapping words never re-parses the whole lesson
  const parsedStories = useMemo(
    () =>
      (stories || []).map((story) => {
        const paragraphs = splitStoryParagraphs(story.text, 3);
        const allSentences = splitStorySentences(story.text);
        let counter = 0;
        let totalBoldWords = 0;
        const parsedParagraphs = paragraphs.map((sentGroup) =>
          sentGroup.map((sentText) => {
            const sIdx = counter++;
            const segs = parseStorySegments(sentText, story.vocab, dictionary);
            for (const sg of segs) {
              if (sg.type === 'word' && !sg.plain && sg.vocab) totalBoldWords++;
            }
            return { sIdx, segs };
          })
        );
        return { story, allSentences, parsedParagraphs, totalBoldWords };
      }),
    [stories, dictionary]
  );

  const totalQuizTargets = useMemo(
    () => parsedStories.reduce((acc, ps) => acc + ps.totalBoldWords, 0),
    [parsedStories]
  );
  const peekedCount = Object.keys(quizPeekedKeys).length;

  const closePopover = () => {
    setInlinePopover(null);
    onSelectVocab?.(null);
  };

  const handleWordClick = (seg, key, anchorEl) => {
    if (playlistIdx >= 0) stopPlaylist();
    if (mode === 'cloze' && !seg.plain && !revealedKeys[key]) {
      setRevealedKeys((p) => ({ ...p, [key]: true }));
    }
    if (mode === 'hide-meaning' && !seg.plain && seg.vocab) {
      setQuizPeekedKeys((p) => (p[key] ? p : { ...p, [key]: true }));
    }
    const wordToSpeak = seg.vocab?.word || seg.text;
    speakWord(wordToSpeak, ttsLang, slowAudio ? 0.72 : 0.92);
    if (seg.vocab) {
      onSelectVocab?.(seg.vocab);
    }
    setInlinePopover((prev) => {
      if (prev && prev.key === key && prev.anchorEl === anchorEl) {
        onSelectVocab?.(null);
        return null;
      }
      return { key, vocab: seg.vocab || null, text: seg.text, anchorEl };
    });
  };

  const activePlaylistWord = playlistIdx >= 0 ? allLessonVocab[playlistIdx] : null;

  return (
    <div className="space-y-4">
      {/* Comfortable Reading Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {/* Modes */}
        <div className="inline-flex rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[
            { id: 'read', label: 'Read', icon: BookOpen },
            { id: 'cloze', label: 'Recall', icon: Brain },
            { id: 'hide-meaning', label: 'Self-Check', icon: EyeOff },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id);
                setReadingMode?.(id);
                setRevealedKeys({});
                setQuizPeekedKeys({});
                closePopover();
              }}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                mode === id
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
          {setInlineGlosses && mode === 'read' && (
            <button
              type="button"
              onClick={() => setInlineGlosses(!inlineGlosses)}
              title="Show Bangla meaning inline (automatically fades for Mastered words)"
              className={`rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                inlineGlosses
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
              }`}
            >
              {inlineGlosses ? 'অর্থসহ (Auto)' : 'শুধু ইংরেজি'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setSentenceFocus((f) => !f);
              setFocusPos({ story: stories?.[0]?.index, idx: 0 });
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
              {paperMode === 'sepia' ? 'Warm' : 'White'}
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

      {/* Story Vocabulary Audio Playlist Bar */}
      {allLessonVocab.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-sky-200/80 bg-sky-50/80 px-3.5 py-2.5 dark:border-sky-900/50 dark:bg-sky-950/30">
          <button
            type="button"
            onClick={togglePlaylist}
            className="inline-flex items-center gap-2 text-xs font-extrabold text-sky-800 dark:text-sky-200"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-sky-500 text-white shadow-2xs">
              {playlistIdx >= 0 ? <Square className="h-3.5 w-3.5 fill-current" /> : <Volume2 className="h-3.5 w-3.5" />}
            </span>
            {activePlaylistWord ? (
              <span className="truncate">
                <strong>{activePlaylistWord.word}</strong> — {activePlaylistWord.meaningBn}{' '}
                <span className="opacity-70">({playlistIdx + 1}/{allLessonVocab.length})</span>
              </span>
            ) : (
              <span>Listen to all {allLessonVocab.length} story words</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSlowAudio((s) => !s)}
            title="Toggle slow 0.72x pronunciation speed"
            className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-extrabold transition ${
              slowAudio
                ? 'border-sky-400 bg-sky-500 text-white'
                : 'border-sky-200 bg-white text-sky-700 dark:border-sky-800 dark:bg-slate-900 dark:text-sky-300'
            }`}
          >
            <Turtle className="h-3.5 w-3.5" />
            <span>{slowAudio ? '0.7x' : '1x'}</span>
          </button>
        </div>
      )}

      {/* Attached Floating Word Popover */}
      {inlinePopover && (() => {
        const v = inlinePopover.vocab;
        const lookupWord = v?.word || inlinePopover.text || '';
        const wordKey = getWordKey(lookupWord);
        const echoes =
          wordEchoMap && wordKey
            ? (wordEchoMap.get(wordKey) || []).filter((e) => e.lessonId !== lesson.id)
            : [];
        const otherSentences =
          wordSentencesMap && wordKey
            ? (wordSentencesMap.get(wordKey) || []).filter((c) => c.lessonId !== lesson.id)
            : [];
        return (
          <WordPopover
            vocab={v}
            word={inlinePopover.text}
            anchorEl={inlinePopover.anchorEl}
            onClose={closePopover}
            ttsLang={ttsLang}
            masteryLevel={v ? getMasteryForWord(masteryData, v) : undefined}
            isWeak={v ? isWordInList(difficultIds, v) : false}
            onToggleWeak={v && onToggleDifficult ? () => onToggleDifficult(v) : undefined}
            onMarkMastered={v && onQuickMastered ? () => onQuickMastered(v) : undefined}
            note={wordKey ? wordNotes[wordKey] || '' : ''}
            onSaveNote={onSaveNote && wordKey ? (txt) => onSaveNote(wordKey, txt) : undefined}
            echoes={echoes}
            contextSentences={otherSentences}
            onOpenLesson={onOpenEchoLesson}
            showOpenStory={false}
          />
        );
      })()}

      {/* Stories with Breathable 2-3 Sentence Paragraph Chunking */}
      {parsedStories.map(({ story, allSentences, parsedParagraphs }) => {
        const isFocusedStory = focusPos.story === story.index;
        const currentIdx = isFocusedStory ? focusPos.idx : 0;

        return (
          <section
            key={story.index}
            className={`rounded-2xl border p-5 shadow-xs transition-colors sm:p-6 ${PAPER_THEME_CLS[paperMode]}`}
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
                    disabled={!isFocusedStory || currentIdx <= 0}
                    onClick={() =>
                      setFocusPos({ story: story.index, idx: Math.max(0, currentIdx - 1) })
                    }
                    aria-label="Previous sentence"
                    className="rounded-lg border border-black/10 px-2 py-1 text-xs font-bold disabled:opacity-35 dark:border-white/15"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setFocusPos({ story: story.index, idx: currentIdx })}
                    className="text-xs font-bold"
                  >
                    {isFocusedStory
                      ? `Sentence ${currentIdx + 1}/${allSentences.length}`
                      : `Focus Story ${story.index}`}
                  </button>
                  <button
                    type="button"
                    disabled={isFocusedStory && currentIdx >= allSentences.length - 1}
                    onClick={() =>
                      setFocusPos({
                        story: story.index,
                        idx: isFocusedStory ? Math.min(allSentences.length - 1, currentIdx + 1) : 0,
                      })
                    }
                    aria-label="Next sentence"
                    className="rounded-lg border border-black/10 px-2 py-1 text-xs font-bold disabled:opacity-35 dark:border-white/15"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            {mode === 'cloze' && (
              <div className="mb-4 flex items-center justify-between rounded-xl bg-amber-100/80 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 shrink-0" />
                  Recall Mode: guess each English word from the Bangla story, then tap to reveal!
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const all = {};
                    parsedParagraphs.forEach((group) => {
                      group.forEach(({ sIdx, segs }) => {
                        segs.forEach((sg) => {
                          if (sg.type === 'word' && !sg.plain) {
                            all[`${story.index}-${sIdx}-${sg.key}`] = true;
                          }
                        });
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

            {mode === 'hide-meaning' && (
              <div className="mb-4 flex items-center justify-between gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-xs text-indigo-900 dark:bg-indigo-950/50 dark:text-indigo-200">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Check className="h-3.5 w-3.5 shrink-0 text-indigo-600 dark:text-indigo-300" />
                  Self-Check: read without Bangla hints—tap only words you forgot!
                </span>
                <span className="shrink-0 rounded-lg bg-white/80 px-2 py-0.5 text-[11px] font-black text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-200">
                  {Math.max(0, totalQuizTargets - peekedCount)}/{totalQuizTargets} recalled
                </span>
              </div>
            )}

            <div className={`space-y-4 ${FONT_SIZE_CLS[fontSize]}`}>
              {parsedParagraphs.map((sentGroup, pIdx) => (
                <p key={pIdx}>
                  {sentGroup.map(({ sIdx, segs }) => {
                    const isFocused =
                      !sentenceFocus ||
                      (focusPos.story === story.index && sIdx === focusPos.idx);

                    return (
                      <span
                        key={sIdx}
                        onClick={() =>
                          sentenceFocus && setFocusPos({ story: story.index, idx: sIdx })
                        }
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
                          if (seg.plain) {
                            return (
                              <button
                                key={seg.key}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleWordClick(seg, revealKey, e.currentTarget);
                                }}
                                className="rounded px-0.5 underline decoration-dotted decoration-emerald-500 underline-offset-4 hover:bg-emerald-100/60 dark:hover:bg-emerald-900/40"
                              >
                                {seg.text}
                              </button>
                            );
                          }

                          const isHidden = mode === 'cloze' && !revealedKeys[revealKey];
                          const isPlaylistHighlighted =
                            activePlaylistWord &&
                            seg.vocab &&
                            getWordKey(activePlaylistWord) === getWordKey(seg.vocab);
                          const isSelected =
                            (inlinePopover && inlinePopover.key === revealKey) ||
                            (selectedVocab &&
                              seg.vocab &&
                              getWordKey(selectedVocab) === getWordKey(seg.vocab));
                          const lvl = seg.vocab ? getMasteryForWord(masteryData, seg.vocab) : 'new';
                          const isPeeked = Boolean(quizPeekedKeys[revealKey]);

                          // Adaptive Gloss Fading: mastered words automatically show clean without Bangla spoilers!
                          const showGloss =
                            inlineGlosses &&
                            mode === 'read' &&
                            lvl !== 'mastered' &&
                            Boolean(seg.vocab?.meaningBn);

                          return (
                            <button
                              key={seg.key}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleWordClick(seg, revealKey, e.currentTarget);
                              }}
                              className={`mx-0.5 inline-flex items-center rounded-lg px-2 py-0.5 font-bold transition ${
                                isHidden
                                  ? 'border border-dashed border-amber-500 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-200'
                                  : isPlaylistHighlighted
                                    ? 'bg-sky-500 text-white shadow-sm ring-2 ring-sky-300'
                                    : isSelected
                                      ? 'bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-300'
                                      : mode === 'hide-meaning'
                                        ? isPeeked
                                          ? 'bg-amber-100/90 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200'
                                          : 'border-b-2 border-indigo-400/70 bg-indigo-50/70 text-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200'
                                        : lvl === 'mastered'
                                          ? 'bg-emerald-100/80 text-emerald-800 hover:bg-emerald-200/70 dark:bg-emerald-950/70 dark:text-emerald-300'
                                          : lvl === 'familiar'
                                            ? 'bg-sky-100/80 text-sky-800 hover:bg-sky-200/70 dark:bg-sky-950/60 dark:text-sky-300'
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
                                  {showGloss && (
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
