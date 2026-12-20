import { useEffect, useMemo, useState } from 'react';
import dataset from './data/lessons.json';
import { TopHud, BottomNav } from './components/Navbar';
import LearningPath from './components/LearningPath';
import LessonRunner from './components/LessonRunner';
import ReadFlowTab from './components/ReadFlowTab';
import PracticeTab from './components/PracticeTab';
import ProfileTab from './components/ProfileTab';
import { useLocalStorage, todayKey, addDaysKey } from './utils/storage';
import { applySrsRating, isWordDue } from './utils/srs';
import {
  CORE_STAGES,
  LEGENDARY_STAGE,
  buildUnits,
  buildWordEchoMap,
} from './utils/progression';
import { buildWordDictionary } from './utils/storyParser';
import { buildPracticePool, PRACTICE_QUIZ_MODES } from './utils/practicePool';

const MAX_HEARTS = 5;

export default function App() {
  const lessons = dataset.lessons || [];
  const uniqueLessons = useMemo(() => lessons.filter((l) => !l.duplicateOf), [lessons]);
  const units = useMemo(() => buildUnits(lessons, 8), [lessons]);
  const wordEchoMap = useMemo(() => buildWordEchoMap(lessons), [lessons]);

  const [activeTab, setActiveTab] = useState('path'); // 'path' | 'readflow' | 'practice' | 'profile'
  const [activeReadFlowId, setActiveReadFlowId] = useState(null);

  // Preferences
  const [darkMode, setDarkMode] = useLocalStorage('vt_darkMode', false);
  const [ttsLang, setTtsLang] = useLocalStorage('vt_ttsLang', 'en-US');
  const [soundEnabled, setSoundEnabled] = useLocalStorage('vt_soundEnabled', true);
  const [paperMode, setPaperMode] = useLocalStorage('vt_paperMode', 'sepia');
  const [fontSize, setFontSize] = useLocalStorage('vt_fontSize', 'md');
  const [inlineGlosses, setInlineGlosses] = useLocalStorage('vt_inlineGlosses', true);

  // SRS & Word Vault
  const [masteryData, setMasteryData] = useLocalStorage('vt_masteryData', {});
  const [reviewData, setReviewData] = useLocalStorage('vt_reviewData', {});
  const [difficultIds, setDifficultIds] = useLocalStorage('vt_difficultIds', []);

  // Duolingo Progression & Hearts
  const [stageProgress, setStageProgress] = useLocalStorage('vt_stageProgress', {});
  const [unlockedUnitIds, setUnlockedUnitIds] = useLocalStorage('vt_unlockedUnitIds', []);
  const [bossPassedUnitIds, setBossPassedUnitIds] = useLocalStorage('vt_bossPassedUnitIds', []);
  const [freeExplore, setFreeExplore] = useLocalStorage('vt_freeExplore', false);
  const [hearts, setHearts] = useLocalStorage('vt_hearts', MAX_HEARTS);
  const [totalXp, setTotalXp] = useLocalStorage('vt_totalXp', 0);
  const [dailyGoalXp, setDailyGoalXp] = useLocalStorage('vt_dailyGoalXp', 50);
  const [dailyStatsRaw, setDailyStatsRaw] = useLocalStorage('vt_dailyStats', {
    date: todayKey(),
    xp: 0,
    stages: 0,
    bestCombo: 0,
  });
  const [streak, setStreak] = useLocalStorage('vt_streak', 0);
  const [streakFreezes, setStreakFreezes] = useLocalStorage('vt_streakFreezes', 1);
  const [lastStudyDate, setLastStudyDate] = useLocalStorage('vt_lastStudyDate', '');

  const [activeSession, setActiveSession] = useState(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', Boolean(darkMode));
  }, [darkMode]);

  const today = todayKey();
  const dailyStats =
    dailyStatsRaw?.date === today
      ? dailyStatsRaw
      : { date: today, xp: 0, stages: 0, bestCombo: 0 };

  const allWords = useMemo(
    () => uniqueLessons.flatMap((l) => l.stories.flatMap((s) => s.vocab)),
    [uniqueLessons]
  );

  const wordDictionary = useMemo(() => buildWordDictionary(allWords), [allWords]);

  const storyMap = useMemo(() => {
    const map = new Map();
    for (const l of uniqueLessons) {
      for (const s of l.stories) {
        map.set(`${l.id}-${s.index}`, s.text);
      }
    }
    return map;
  }, [uniqueLessons]);

  const dueCount = useMemo(
    () => allWords.filter((w) => isWordDue(reviewData[w.id])).length,
    [allWords, reviewData]
  );

  const displayStreak = useMemo(() => {
    if (!lastStudyDate) return 0;
    const yesterday = addDaysKey(-1);
    const twoDaysAgo = addDaysKey(-2);
    if (lastStudyDate === today || lastStudyDate === yesterday) return streak;
    if (lastStudyDate === twoDaysAgo && streakFreezes > 0) return streak;
    return 0;
  }, [lastStudyDate, streak, streakFreezes, today]);

  const touchStreak = () => {
    const t = todayKey();
    if (lastStudyDate === t) return;
    const yesterday = addDaysKey(-1);
    const twoDaysAgo = addDaysKey(-2);
    if (lastStudyDate === yesterday) {
      setStreak((prev) => prev + 1);
    } else if (lastStudyDate === twoDaysAgo && streakFreezes > 0) {
      setStreakFreezes((f) => Math.max(0, f - 1));
      setStreak((prev) => prev + 1);
    } else {
      setStreak(1);
    }
    setLastStudyDate(t);
  };

  const awardSessionXp = ({ xp, bestCombo = 0, countStage = true }) => {
    touchStreak();
    setTotalXp((p) => p + xp);
    const t = todayKey();
    setDailyStatsRaw((prev) => {
      const base = prev?.date === t ? prev : { date: t, xp: 0, stages: 0, bestCombo: 0 };
      return {
        date: t,
        xp: base.xp + xp,
        stages: base.stages + (countStage ? 1 : 0),
        bestCombo: Math.max(base.bestCombo || 0, bestCombo),
      };
    });
  };

  const handleSetMastery = (wordId, level) => {
    touchStreak();
    setMasteryData((prev) => ({ ...prev, [wordId]: level }));
    setReviewData((prev) => ({
      ...prev,
      [wordId]: {
        last: todayKey(),
        next: addDaysKey(level === 'mastered' ? 14 : level === 'familiar' ? 6 : 1),
        interval: level === 'mastered' ? 14 : level === 'familiar' ? 6 : 1,
        reps: (prev[wordId]?.reps || 0) + 1,
      },
    }));
  };

  const handleRateWord = (wordId, rating) => {
    touchStreak();
    const result = applySrsRating(masteryData[wordId] || 'new', reviewData[wordId], rating);
    setMasteryData((prev) => ({ ...prev, [wordId]: result.level }));
    setReviewData((prev) => ({ ...prev, [wordId]: result.review }));
    if (rating === 'again') {
      setDifficultIds((prev) => (prev.includes(wordId) ? prev : [...prev, wordId]));
    }
  };

  const handleToggleDifficult = (wordId) => {
    setDifficultIds((prev) =>
      prev.includes(wordId) ? prev.filter((id) => id !== wordId) : [...prev, wordId]
    );
  };

  const startUnifiedLesson = (lesson, mode = 'unified') => {
    if (hearts <= 0 && mode === 'unified') {
      startRefillHearts();
      return;
    }
    setActiveSession({
      sessionKey: `unified-${lesson.id}-${Date.now()}`,
      kind: mode === 'legendary' ? 'legendary' : 'unified',
      lesson,
      title: lesson.label,
      xpReward: mode === 'legendary' ? LEGENDARY_STAGE.xp : 25,
    });
  };

  const startUnitBoss = (unit) => {
    setActiveSession({
      sessionKey: `boss-${unit.id}-${Date.now()}`,
      kind: 'boss',
      unit,
      title: `Unit ${unit.number} Boss · ${unit.title}`,
      xpReward: 40,
    });
  };

  const startUnitJump = (unit) => {
    setActiveSession({
      sessionKey: `jump-${unit.id}-${Date.now()}`,
      kind: 'jump',
      unit,
      title: `Jump Test · Unlock Unit ${unit.number}`,
      xpReward: 35,
    });
  };

  const startRefillHearts = () => {
    setActiveSession({
      sessionKey: `refill-${Date.now()}`,
      kind: 'refill',
      title: 'Practice to Restore a Heart',
      words: buildPracticePool({ allWords, masteryData, reviewData, difficultIds, size: 10 }),
      xpReward: 15,
    });
  };

  const startPracticeQuiz = (modeId, size = 10) => {
    const mode = PRACTICE_QUIZ_MODES[modeId] || PRACTICE_QUIZ_MODES.mixed;
    setActiveSession({
      sessionKey: `practice-${mode.id}-${Date.now()}`,
      kind: 'practice',
      title: mode.title,
      drillTypes: mode.types,
      words: buildPracticePool({ allWords, masteryData, reviewData, difficultIds, size }),
      xpReward: 10 + size,
    });
  };

  const handleCompleteActiveSession = (result) => {
    if (!activeSession) return;
    awardSessionXp({
      xp: result.xp,
      bestCombo: result.bestCombo || 0,
      countStage: result.passed && !['refill', 'practice'].includes(activeSession.kind),
    });

    if (result.passed) {
      if (activeSession.kind === 'unified' && activeSession.lesson) {
        const lid = activeSession.lesson.id;
        const allDone = {};
        CORE_STAGES.forEach((s) => {
          allDone[s.id] = true;
        });
        setStageProgress((prev) => ({
          ...prev,
          [lid]: { ...(prev[lid] || {}), ...allDone },
        }));

        // Register all words from this completed story into the Session Word Vault & SRS schedule
        const lessonWords = activeSession.lesson.stories.flatMap((s) => s.vocab);
        setMasteryData((prev) => {
          const next = { ...prev };
          lessonWords.forEach((w) => {
            if (!next[w.id] || next[w.id] === 'new') next[w.id] = 'learning';
          });
          return next;
        });
        setReviewData((prev) => {
          const next = { ...prev };
          const t = todayKey();
          const tomorrow = addDaysKey(1);
          lessonWords.forEach((w) => {
            if (!next[w.id]) {
              next[w.id] = { last: t, next: tomorrow, interval: 1, reps: 1 };
            }
          });
          return next;
        });
      } else if (activeSession.kind === 'legendary' && activeSession.lesson) {
        const lid = activeSession.lesson.id;
        setStageProgress((prev) => ({
          ...prev,
          [lid]: { ...(prev[lid] || {}), legendary: true },
        }));
      } else if (activeSession.kind === 'boss' && activeSession.unit) {
        const uid = activeSession.unit.id;
        const unitIdx = units.findIndex((u) => u.id === uid);
        const nextUnit = units[unitIdx + 1];
        if (!bossPassedUnitIds.includes(uid)) {
          setBossPassedUnitIds((prev) => [...prev, uid]);
          setStreakFreezes((f) => Math.min(3, f + 1));
        }
        if (nextUnit && !unlockedUnitIds.includes(nextUnit.id)) {
          setUnlockedUnitIds((prev) => [...prev, nextUnit.id]);
        }
      } else if (activeSession.kind === 'jump' && activeSession.unit) {
        const targetIdx = units.findIndex((u) => u.id === activeSession.unit.id);
        const toUnlock = units.slice(0, targetIdx + 1).map((u) => u.id);
        setUnlockedUnitIds((prev) => Array.from(new Set([...prev, ...toUnlock])));
      }
    }

    setActiveSession(null);
  };

  const openStoryInReadFlow = (lessonId) => {
    setActiveReadFlowId(lessonId);
    setActiveTab('readflow');
  };

  const handleExportBackup = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      masteryData,
      reviewData,
      difficultIds,
      stageProgress,
      unlockedUnitIds,
      bossPassedUnitIds,
      totalXp,
      hearts,
      streak,
      streakFreezes,
      lastStudyDate,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vocabpath-backup-${todayKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (file) => {
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed.masteryData) setMasteryData(parsed.masteryData);
      if (parsed.reviewData) setReviewData(parsed.reviewData);
      if (Array.isArray(parsed.difficultIds)) setDifficultIds(parsed.difficultIds);
      if (parsed.stageProgress) setStageProgress(parsed.stageProgress);
      if (Array.isArray(parsed.unlockedUnitIds)) setUnlockedUnitIds(parsed.unlockedUnitIds);
      if (Array.isArray(parsed.bossPassedUnitIds)) setBossPassedUnitIds(parsed.bossPassedUnitIds);
      if (typeof parsed.totalXp === 'number') setTotalXp(parsed.totalXp);
      if (typeof parsed.hearts === 'number') setHearts(parsed.hearts);
      if (typeof parsed.streak === 'number') setStreak(parsed.streak);
      if (typeof parsed.streakFreezes === 'number') setStreakFreezes(parsed.streakFreezes);
      if (parsed.lastStudyDate) setLastStudyDate(parsed.lastStudyDate);
    } catch (err) {
      console.error('Invalid backup file:', err);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <TopHud
        streak={displayStreak}
        totalXp={totalXp}
        hearts={hearts}
        maxHearts={MAX_HEARTS}
        dailyXp={dailyStats.xp}
        dailyGoalXp={dailyGoalXp}
        onTapHearts={() => (hearts < MAX_HEARTS ? startRefillHearts() : setActiveTab('practice'))}
        onTapXp={() => setActiveTab('profile')}
      />

      <main className="px-3 pt-4 sm:px-4">
        {activeTab === 'path' && (
          <LearningPath
            units={units}
            stageProgress={stageProgress}
            unlockedUnitIds={unlockedUnitIds}
            bossPassedUnitIds={bossPassedUnitIds}
            freeExplore={freeExplore}
            onStartUnifiedLesson={startUnifiedLesson}
            onStartUnitBoss={startUnitBoss}
            onStartUnitJump={startUnitJump}
            onOpenReadFlow={openStoryInReadFlow}
          />
        )}

        {activeTab === 'readflow' && (
          <ReadFlowTab
            lessons={uniqueLessons}
            activeStoryId={activeReadFlowId}
            setActiveStoryId={setActiveReadFlowId}
            stageProgress={stageProgress}
            masteryData={masteryData}
            difficultIds={difficultIds}
            onToggleDifficult={handleToggleDifficult}
            onSetMastery={handleSetMastery}
            wordEchoMap={wordEchoMap}
            ttsLang={ttsLang}
            paperMode={paperMode}
            setPaperMode={setPaperMode}
            fontSize={fontSize}
            setFontSize={setFontSize}
            inlineGlosses={inlineGlosses}
            setInlineGlosses={setInlineGlosses}
            onStartStoryLesson={startUnifiedLesson}
            dictionary={wordDictionary}
          />
        )}

        {activeTab === 'practice' && (
          <PracticeTab
            allWords={allWords}
            storyMap={storyMap}
            masteryData={masteryData}
            reviewData={reviewData}
            difficultIds={difficultIds}
            hearts={hearts}
            maxHearts={MAX_HEARTS}
            onToggleDifficult={handleToggleDifficult}
            onStartRefillHearts={startRefillHearts}
            onStartPracticeQuiz={startPracticeQuiz}
            onOpenStory={openStoryInReadFlow}
            onRateWord={handleRateWord}
            ttsLang={ttsLang}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileTab
            allWords={allWords}
            masteryData={masteryData}
            totalXp={totalXp}
            dailyStats={dailyStats}
            dailyGoalXp={dailyGoalXp}
            setDailyGoalXp={setDailyGoalXp}
            streak={displayStreak}
            streakFreezes={streakFreezes}
            freeExplore={freeExplore}
            setFreeExplore={setFreeExplore}
            soundEnabled={soundEnabled}
            setSoundEnabled={setSoundEnabled}
            darkMode={darkMode}
            setDarkMode={setDarkMode}
            ttsLang={ttsLang}
            setTtsLang={setTtsLang}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onOpenStory={openStoryInReadFlow}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        dueCount={dueCount}
        weakCount={difficultIds.length}
      />

      {activeSession && (
        <LessonRunner
          key={activeSession.sessionKey}
          session={activeSession}
          allWords={allWords}
          storyMap={storyMap}
          wordEchoMap={wordEchoMap}
          masteryData={masteryData}
          difficultIds={difficultIds}
          onToggleDifficult={handleToggleDifficult}
          onSetMastery={handleSetMastery}
          hearts={hearts}
          onLoseHeart={() => setHearts((h) => Math.max(0, h - 1))}
          onRefillHeart={() => setHearts((h) => Math.min(MAX_HEARTS, h + 1))}
          onSwitchToRefill={(earnedXp) => {
            if (earnedXp > 0) awardSessionXp({ xp: earnedXp, countStage: false });
            startRefillHearts();
          }}
          ttsLang={ttsLang}
          soundEnabled={soundEnabled}
          paperMode={paperMode}
          setPaperMode={setPaperMode}
          fontSize={fontSize}
          setFontSize={setFontSize}
          inlineGlosses={inlineGlosses}
          setInlineGlosses={setInlineGlosses}
          onRateWord={handleRateWord}
          onCompleteSession={handleCompleteActiveSession}
          onClose={() => setActiveSession(null)}
          dictionary={wordDictionary}
        />
      )}
    </div>
  );
}
