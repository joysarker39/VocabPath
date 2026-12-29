import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, BookOpen, Download, Smartphone, X } from 'lucide-react';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style as StatusBarStyle } from '@capacitor/status-bar';
import { TopHud, BottomNav } from './components/Navbar';
import LearningPath from './components/LearningPath';
import LessonRunner from './components/LessonRunner';
import ReadFlowTab from './components/ReadFlowTab';
import PracticeTab from './components/PracticeTab';
import ProfileTab from './components/ProfileTab';
import OnboardingModal from './components/OnboardingModal';
import { useLocalStorage, todayKey, addDaysKey, diffDaysKey } from './utils/storage';
import { applySrsRating, isWordDue } from './utils/srs';
import {
  CORE_STAGES,
  LEGENDARY_STAGE,
  buildUnits,
  buildWordEchoMap,
  computeBadges,
  getLessonStageProgress,
} from './utils/progression';
import { buildWordDictionary, extractContextSentence } from './utils/storyParser';
import { buildPracticePool, PRACTICE_QUIZ_MODES } from './utils/practicePool';
import {
  buildUniqueWordList,
  getMasteryForWord,
  getReviewForWord,
  getWordKey,
  migrateLegacyWordStorage,
} from './utils/wordKey';
import { buildBackupPayload, parseAndValidateBackup } from './utils/backup';
import { stopSpeaking } from './utils/speech';
import { ANDROID_APK_DOWNLOAD_URL } from './utils/appLinks';
import {
  buildCalendarReminderIcs,
  formatReminderTimeLabel,
  getReminderPermissionState,
  isNativeNotificationsSupported,
  registerNotificationTapListener,
  requestReminderPermission,
  sendTestReminder,
  syncStudyReminders,
} from './utils/notifications';
import {
  buildWidgetSnapshot,
  consumePendingWidgetAction,
  isNativeWidgetsSupported,
  registerWidgetActionListener,
  requestPinAndroidWidget,
  syncAndroidWidgets,
} from './utils/widgetBridge';

const MAX_HEARTS = 5;
const HEART_REGEN_MS = 30 * 60 * 1000; // +1 heart every 30 minutes

export default function App() {
  // Dynamically load the 2.2 MB curriculum JSON chunk so initial shell paint is instant
  const [dataset, setDataset] = useState(null);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    let active = true;
    import('./data/lessons.json')
      .then((mod) => {
        if (active) setDataset(mod.default || mod);
      })
      .catch((err) => {
        if (active) setLoadError(err?.message || 'Failed to load lessons');
      });
    return () => {
      active = false;
    };
  }, []);

  const lessons = useMemo(() => dataset?.lessons || [], [dataset]);
  const uniqueLessons = useMemo(() => lessons.filter((l) => !l.duplicateOf), [lessons]);
  const units = useMemo(() => buildUnits(lessons, 8), [lessons]);
  const wordEchoMap = useMemo(() => buildWordEchoMap(lessons), [lessons]);

  const [activeTab, setActiveTab] = useState('path'); // 'path' | 'readflow' | 'practice' | 'profile'
  const [activeReadFlowId, setActiveReadFlowId] = useState(null);
  const [practiceLaunchRequest, setPracticeLaunchRequest] = useState(null);

  // Live date key that updates automatically across midnight / tab focus
  const [today, setToday] = useState(() => todayKey());

  // Preferences
  const [darkMode, setDarkMode] = useLocalStorage('vt_darkMode', false);
  const [ttsLang, setTtsLang] = useLocalStorage('vt_ttsLang', 'en-US');
  const [soundEnabled, setSoundEnabled] = useLocalStorage('vt_soundEnabled', true);
  const [paperMode, setPaperMode] = useLocalStorage('vt_paperMode', 'sepia');
  const [fontSize, setFontSize] = useLocalStorage('vt_fontSize', 'md');
  const [inlineGlosses, setInlineGlosses] = useLocalStorage('vt_inlineGlosses', true);
  const [uiLang, setUiLang] = useLocalStorage('vt_uiLang', 'en'); // 'en' | 'bn'
  const [relaxedMode, setRelaxedMode] = useLocalStorage('vt_relaxedMode', false);
  const [onboarded, setOnboarded] = useLocalStorage('vt_onboarded', false);
  const [learningGoal, setLearningGoal] = useLocalStorage('vt_learningGoal', 'general');
  const [reminderEnabled, setReminderEnabled] = useLocalStorage('vt_reminderEnabled', false);
  const [reminderTime, setReminderTime] = useLocalStorage('vt_reminderTime', '20:00');
  const [reminderNudgeDismissed, setReminderNudgeDismissed] = useLocalStorage(
    'vt_reminderNudgeDismissed',
    false
  );
  const [reminderPermission, setReminderPermission] = useState(() =>
    isNativeNotificationsSupported() ? 'prompt' : 'unsupported'
  );

  // SRS, Word Vault & Personal Notes (canonical word-keyed)
  const [masteryData, setMasteryData] = useLocalStorage('vt_masteryData', {});
  const [reviewData, setReviewData] = useLocalStorage('vt_reviewData', {});
  const [difficultIds, setDifficultIds] = useLocalStorage('vt_difficultIds', []);
  const [wordNotes, setWordNotes] = useLocalStorage('vt_wordNotes', {});
  const [readStoryIds, setReadStoryIds] = useLocalStorage('vt_readStoryIds', []);

  // Progression, Hearts & Activity History
  const [stageProgress, setStageProgress] = useLocalStorage('vt_stageProgress', {});
  const [unlockedUnitIds, setUnlockedUnitIds] = useLocalStorage('vt_unlockedUnitIds', []);
  const [bossPassedUnitIds, setBossPassedUnitIds] = useLocalStorage('vt_bossPassedUnitIds', []);
  const [freeExplore, setFreeExplore] = useLocalStorage('vt_freeExplore', false);
  const [hearts, setHearts] = useLocalStorage('vt_hearts', MAX_HEARTS);
  const [lastHeartLostAt, setLastHeartLostAt] = useLocalStorage('vt_lastHeartLostAt', null);
  const [totalXp, setTotalXp] = useLocalStorage('vt_totalXp', 0);
  const [dailyGoalXp, setDailyGoalXp] = useLocalStorage('vt_dailyGoalXp', 50);
  const [dailyStatsRaw, setDailyStatsRaw] = useLocalStorage('vt_dailyStats', {
    date: todayKey(),
    xp: 0,
    stages: 0,
    bestCombo: 0,
  });
  const [dailyHistory, setDailyHistory] = useLocalStorage('vt_dailyHistory', {});
  const [streak, setStreak] = useLocalStorage('vt_streak', 0);
  const [streakFreezes, setStreakFreezes] = useLocalStorage('vt_streakFreezes', 1);
  const [lastStudyDate, setLastStudyDate] = useLocalStorage('vt_lastStudyDate', '');
  const [blitzBest, setBlitzBest] = useLocalStorage('vt_blitzBest', 0);

  const [activeSession, setActiveSession] = useState(null);
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const lastTouchedDateRef = useRef(lastStudyDate);
  const migratedRef = useRef(false);

  // PWA Install Prompt & Web Android APK Banner
  const [deferredInstall, setDeferredInstall] = useState(null);
  const [installDismissed, setInstallDismissed] = useLocalStorage('vt_installDismissed', false);
  const [apkBannerDismissed, setApkBannerDismissed] = useLocalStorage(
    'vt_apkBannerDismissed',
    false
  );

  const showToast = useCallback((message, tone = 'info') => {
    clearTimeout(toastTimerRef.current);
    setToast({ message, tone, id: Date.now() });
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => () => clearTimeout(toastTimerRef.current), []);

  useEffect(() => {
    lastTouchedDateRef.current = lastStudyDate;
  }, [lastStudyDate]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', Boolean(darkMode));
    if (Capacitor.isNativePlatform()) {
      SystemBars.setStyle({
        style: darkMode ? SystemBarsStyle.Dark : SystemBarsStyle.Light,
      }).catch(() => {});
      StatusBar.setStyle({
        style: darkMode ? StatusBarStyle.Dark : StatusBarStyle.Light,
      }).catch(() => {});
      StatusBar.setBackgroundColor({
        color: darkMode ? '#0f172a' : '#ffffff',
      }).catch(() => {});
    }
  }, [darkMode]);

  // Listen for PWA beforeinstallprompt
  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredInstall(e);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  // Midnight rollover + automatic heart regeneration tick
  const [nowTs, setNowTs] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => {
      const k = todayKey();
      setToday((prev) => (prev === k ? prev : k));
      setNowTs(Date.now());
    };
    const id = setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  // Regenerate +1 heart every 30 minutes when below MAX_HEARTS
  useEffect(() => {
    if (hearts >= MAX_HEARTS) {
      if (lastHeartLostAt !== null) setLastHeartLostAt(null);
      return;
    }
    if (!lastHeartLostAt) {
      setLastHeartLostAt(nowTs);
      return;
    }
    const elapsed = nowTs - lastHeartLostAt;
    if (elapsed >= HEART_REGEN_MS) {
      const gained = Math.floor(elapsed / HEART_REGEN_MS);
      const nextHearts = Math.min(MAX_HEARTS, hearts + gained);
      setHearts(nextHearts);
      setLastHeartLostAt(nextHearts >= MAX_HEARTS ? null : lastHeartLostAt + gained * HEART_REGEN_MS);
    }
  }, [hearts, lastHeartLostAt, nowTs, setHearts, setLastHeartLostAt]);

  const nextHeartMinutes = useMemo(() => {
    if (relaxedMode || hearts >= MAX_HEARTS || !lastHeartLostAt) return null;
    const remMs = Math.max(0, HEART_REGEN_MS - (nowTs - lastHeartLostAt));
    return Math.max(1, Math.ceil(remMs / 60000));
  }, [relaxedMode, hearts, lastHeartLostAt, nowTs]);

  const allWords = useMemo(
    () => uniqueLessons.flatMap((l) => l.stories.flatMap((s) => s.vocab)),
    [uniqueLessons]
  );

  const uniqueWords = useMemo(() => buildUniqueWordList(allWords), [allWords]);
  const wordDictionary = useMemo(() => buildWordDictionary(uniqueWords), [uniqueWords]);

  // One-time seamless migration of legacy per-lesson IDs (L239-s1-w4) -> canonical word keys
  useEffect(() => {
    if (migratedRef.current || allWords.length === 0) return;
    migratedRef.current = true;
    const result = migrateLegacyWordStorage({
      masteryData,
      reviewData,
      difficultIds,
      allWords,
    });
    if (result.migrated) {
      setMasteryData(result.masteryData);
      setReviewData(result.reviewData);
      setDifficultIds(result.difficultIds);
    }
  }, [allWords, masteryData, reviewData, difficultIds, setMasteryData, setReviewData, setDifficultIds]);

  const storyMap = useMemo(() => {
    const map = new Map();
    for (const l of uniqueLessons) {
      for (const s of l.stories) {
        map.set(`${l.id}-${s.index}`, s.text);
      }
    }
    return map;
  }, [uniqueLessons]);

  const wordSentencesMap = useMemo(() => {
    const map = new Map();
    for (const l of uniqueLessons) {
      for (const s of l.stories) {
        for (const v of s.vocab) {
          const key = getWordKey(v);
          if (!key) continue;
          const sent = extractContextSentence(s.text, v.word);
          if (!sent) continue;
          if (!map.has(key)) map.set(key, []);
          const list = map.get(key);
          if (!list.some((item) => item.lessonId === l.id)) {
            list.push({
              lessonId: l.id,
              lessonLabel: l.label || `Lesson ${l.lessonNumber || l.id}`,
              sentence: sent.replace(/\*\*/g, ''),
            });
          }
        }
      }
    }
    return map;
  }, [uniqueLessons]);

  const dailyStats =
    dailyStatsRaw?.date === today
      ? dailyStatsRaw
      : { date: today, xp: 0, stages: 0, bestCombo: 0 };

  // Deduplicated due count that matches PracticeTab's Due Reviews deck 1:1 and updates at midnight
  const dueCount = useMemo(
    () => uniqueWords.filter((w) => isWordDue(getReviewForWord(reviewData, w), today)).length,
    [uniqueWords, reviewData, today]
  );

  // Multi-day streak protection: holding up to 3 freezes protects up to 3 consecutive missed days
  const displayStreak = useMemo(() => {
    if (!lastStudyDate) return 0;
    const gap = diffDaysKey(lastStudyDate, today);
    if (gap <= 1) return streak;
    const missedDays = gap - 1;
    if (missedDays <= streakFreezes) return streak;
    return 0;
  }, [lastStudyDate, streak, streakFreezes, today]);

  const touchStreak = useCallback(() => {
    const t = todayKey();
    if (lastTouchedDateRef.current === t) return;
    const prevDate = lastTouchedDateRef.current;
    lastTouchedDateRef.current = t;

    const gap = diffDaysKey(prevDate, t);
    if (!prevDate || gap < 0) {
      setStreak(1);
    } else if (gap === 1) {
      setStreak((prev) => prev + 1);
    } else if (gap > 1 && gap - 1 <= streakFreezes) {
      const freezesNeeded = gap - 1;
      setStreakFreezes((f) => Math.max(0, f - freezesNeeded));
      setStreak((prev) => prev + 1);
      showToast(
        freezesNeeded === 1
          ? '❄️ Streak Freeze saved your streak!'
          : `❄️ ${freezesNeeded} Streak Freezes saved your streak!`,
        'info'
      );
    } else {
      setStreak(1);
    }
    setLastStudyDate(t);
  }, [streakFreezes, setStreak, setStreakFreezes, setLastStudyDate, showToast]);

  const awardSessionXp = useCallback(
    ({ xp, bestCombo = 0, countStage = true }) => {
      if (xp <= 0 && !countStage) return;
      touchStreak();
      const t = todayKey();
      setTotalXp((p) => p + xp);
      setDailyStatsRaw((prev) => {
        const base = prev?.date === t ? prev : { date: t, xp: 0, stages: 0, bestCombo: 0 };
        return {
          date: t,
          xp: base.xp + xp,
          stages: base.stages + (countStage ? 1 : 0),
          bestCombo: Math.max(base.bestCombo || 0, bestCombo),
        };
      });
      if (xp > 0) {
        setDailyHistory((prev) => ({
          ...(prev || {}),
          [t]: (prev?.[t] || 0) + xp,
        }));
      }
    },
    [touchStreak, setTotalXp, setDailyStatsRaw, setDailyHistory]
  );

  const masteryRef = useRef(masteryData);
  const reviewRef = useRef(reviewData);
  useEffect(() => {
    masteryRef.current = masteryData;
  }, [masteryData]);
  useEffect(() => {
    reviewRef.current = reviewData;
  }, [reviewData]);

  const handleSetMastery = useCallback(
    (wordOrObj, level) => {
      const key = getWordKey(wordOrObj);
      if (!key) return;
      const current = masteryRef.current?.[key] || 'new';
      // Clicking "Mastered" again toggles cleanly back to 'learning'
      const target = level === 'mastered' && current === 'mastered' ? 'learning' : level;
      const interval = target === 'mastered' ? 14 : target === 'familiar' ? 6 : 1;
      const nextRev = {
        last: todayKey(),
        next: addDaysKey(interval),
        interval,
        reps: (reviewRef.current?.[key]?.reps || 0) + 1,
      };
      masteryRef.current = { ...(masteryRef.current || {}), [key]: target };
      reviewRef.current = { ...(reviewRef.current || {}), [key]: nextRev };
      setMasteryData((prev) => ({ ...prev, [key]: target }));
      setReviewData((prev) => ({ ...prev, [key]: nextRev }));
    },
    [setMasteryData, setReviewData]
  );

  const handleRateWord = useCallback(
    (wordOrObj, rating) => {
      const key = getWordKey(wordOrObj);
      if (!key) return;
      touchStreak();
      const curLvl = masteryRef.current?.[key] || 'new';
      const curRev = reviewRef.current?.[key] || null;
      const res = applySrsRating(curLvl, curRev, rating);
      masteryRef.current = { ...(masteryRef.current || {}), [key]: res.level };
      reviewRef.current = { ...(reviewRef.current || {}), [key]: res.review };
      setMasteryData((prev) => ({ ...prev, [key]: res.level }));
      setReviewData((prev) => ({ ...prev, [key]: res.review }));
      if (rating === 'again') {
        setDifficultIds((prev) => (prev.includes(key) ? prev : [...prev, key]));
      }
    },
    [touchStreak, setMasteryData, setReviewData, setDifficultIds]
  );

  const handleToggleDifficult = useCallback(
    (wordOrObj) => {
      const key = getWordKey(wordOrObj);
      if (!key) return;
      setDifficultIds((prev) =>
        prev.includes(key) ? prev.filter((id) => id !== key) : [...prev, key]
      );
    },
    [setDifficultIds]
  );

  const handleSaveWordNote = useCallback(
    (wordOrObj, noteText) => {
      const key = getWordKey(wordOrObj);
      if (!key) return;
      const trimmed = String(noteText || '').trim().slice(0, 240);
      setWordNotes((prev) => {
        const next = { ...(prev || {}) };
        if (trimmed) next[key] = trimmed;
        else delete next[key];
        return next;
      });
    },
    [setWordNotes]
  );

  const handleMarkStoryRead = useCallback(
    (lessonId) => {
      if (!lessonId || readStoryIds.includes(lessonId)) return;
      setReadStoryIds((prev) => (prev.includes(lessonId) ? prev : [...prev, lessonId]));
      awardSessionXp({ xp: 5, countStage: false });
      showToast('📖 Story marked as read! +5 XP', 'success');
    },
    [readStoryIds, setReadStoryIds, awardSessionXp, showToast]
  );

  const handleRecordBlitzScore = useCallback(
    (matches) => {
      const xp = Math.max(5, Math.min(40, matches * 2));
      awardSessionXp({ xp, bestCombo: matches, countStage: matches >= 5 });
      if (matches > blitzBest) {
        setBlitzBest(matches);
        showToast(`⚡ New Blitz Record: ${matches} matches! +${xp} XP`, 'success');
      } else {
        showToast(`⚡ Blitz complete! +${xp} XP`, 'success');
      }
    },
    [awardSessionXp, blitzBest, setBlitzBest, showToast]
  );

  const handleLoseHeart = useCallback(() => {
    if (relaxedMode) return;
    setHearts((h) => {
      const next = Math.max(0, h - 1);
      if (h >= MAX_HEARTS && next < MAX_HEARTS) {
        setLastHeartLostAt(Date.now());
      }
      return next;
    });
  }, [relaxedMode, setHearts, setLastHeartLostAt]);

  const startRefillHearts = useCallback(() => {
    setActiveSession({
      sessionKey: `refill-${Date.now()}`,
      kind: 'refill',
      title: 'Practice to Restore a Heart',
      words: buildPracticePool({
        allWords: uniqueWords,
        masteryData,
        reviewData,
        difficultIds,
        size: 10,
        today,
      }),
      xpReward: 15,
    });
  }, [uniqueWords, masteryData, reviewData, difficultIds, today]);

  const startUnifiedLesson = useCallback(
    (lesson, mode = 'unified') => {
      if (!relaxedMode && hearts <= 0 && mode === 'unified') {
        showToast('Out of hearts! Finish a quick 10-word practice to earn +1 ❤️', 'warn');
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
    },
    [relaxedMode, hearts, showToast, startRefillHearts]
  );

  const startUnitBoss = useCallback((unit) => {
    setActiveSession({
      sessionKey: `boss-${unit.id}-${Date.now()}`,
      kind: 'boss',
      unit,
      title: `Unit ${unit.number} Boss · ${unit.title}`,
      xpReward: 40,
    });
  }, []);

  const startUnitJump = useCallback((unit) => {
    setActiveSession({
      sessionKey: `jump-${unit.id}-${Date.now()}`,
      kind: 'jump',
      unit,
      title: `Jump Test · Unlock Unit ${unit.number}`,
      xpReward: 35,
    });
  }, []);

  const startPracticeQuiz = useCallback(
    (modeId, size = 10) => {
      const mode = PRACTICE_QUIZ_MODES[modeId] || PRACTICE_QUIZ_MODES.mixed;
      setActiveSession({
        sessionKey: `practice-${mode.id}-${Date.now()}`,
        kind: 'practice',
        title: mode.title,
        drillTypes: mode.types,
        words: buildPracticePool({
          allWords: uniqueWords,
          masteryData,
          reviewData,
          difficultIds,
          size,
          today,
        }),
        xpReward: 10 + size,
      });
    },
    [uniqueWords, masteryData, reviewData, difficultIds, today]
  );

  const handleCompleteActiveSession = (result) => {
    if (!activeSession) return;
    awardSessionXp({
      xp: result.xp,
      bestCombo: result.bestCombo || 0,
      countStage: result.passed && !['refill', 'practice'].includes(activeSession.kind),
    });

    if (result.passed) {
      if (activeSession.kind === 'refill') {
        setHearts((h) => {
          const next = Math.min(MAX_HEARTS, h + 1);
          if (next >= MAX_HEARTS) setLastHeartLostAt(null);
          return next;
        });
      } else if (activeSession.kind === 'unified' && activeSession.lesson) {
        const lid = activeSession.lesson.id;
        const allDone = {};
        CORE_STAGES.forEach((s) => {
          allDone[s.id] = true;
        });
        setStageProgress((prev) => ({
          ...prev,
          [lid]: { ...(prev[lid] || {}), ...allDone },
        }));
        setReadStoryIds((prev) => (prev.includes(lid) ? prev : [...prev, lid]));

        // Register all canonical words from this completed story into the Word Vault & SRS schedule
        const lessonWords = activeSession.lesson.stories.flatMap((s) => s.vocab);
        setMasteryData((prev) => {
          const next = { ...prev };
          lessonWords.forEach((w) => {
            const key = getWordKey(w);
            if (key && (!next[key] || next[key] === 'new')) next[key] = 'learning';
          });
          return next;
        });
        setReviewData((prev) => {
          const next = { ...prev };
          const t = todayKey();
          const tomorrow = addDaysKey(1);
          lessonWords.forEach((w) => {
            const key = getWordKey(w);
            if (key && !next[key]) {
              next[key] = { last: t, next: tomorrow, interval: 1, reps: 1 };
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
          showToast('🏆 Unit cleared! Earned +1 Streak Freeze ❄️', 'success');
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
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleSelectTab = (tab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleQuickStartDueReview = () => {
    setPracticeLaunchRequest({ mode: 'due', ts: Date.now() });
    setActiveTab('practice');
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const handleCompleteOnboarding = ({ goal, goalXp, lang, placedTier }) => {
    setLearningGoal(goal);
    setDailyGoalXp(goalXp);
    setUiLang(lang);
    setOnboarded(true);

    if (placedTier && placedTier !== 'Foundation' && units.length > 0) {
      const firstTierUnitIdx = units.findIndex((u) => u.tier === placedTier);
      if (firstTierUnitIdx > 0) {
        const toUnlock = units.slice(0, firstTierUnitIdx + 1).map((u) => u.id);
        setUnlockedUnitIds((prev) => Array.from(new Set([...prev, ...toUnlock])));
        showToast(`🎯 Placed in ${placedTier}! Earlier units unlocked.`, 'success');
        return;
      }
    }
    showToast('Welcome to VocabPath! Start Lesson 1 whenever you are ready.', 'success');
  };

  const handleExportBackup = () => {
    const payload = buildBackupPayload({
      masteryData,
      reviewData,
      difficultIds,
      wordNotes,
      readStoryIds,
      stageProgress,
      unlockedUnitIds,
      bossPassedUnitIds,
      totalXp,
      dailyGoalXp,
      dailyHistory,
      hearts,
      streak,
      streakFreezes,
      lastStudyDate,
      blitzBest,
      darkMode,
      ttsLang,
      soundEnabled,
      paperMode,
      fontSize,
      inlineGlosses,
      freeExplore,
      relaxedMode,
      uiLang,
      learningGoal,
      reminderEnabled,
      reminderTime,
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vocabpath-backup-${todayKey()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Delay revoking blob URL so iOS Safari / mobile browsers finish reading the download
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast('Backup downloaded successfully!', 'success');
  };

  const handleImportBackup = async (file) => {
    try {
      const rawText = await file.text();
      const validated = parseAndValidateBackup(rawText);

      // Migrate v1 legacy ID backups seamlessly into canonical word keys
      const migrated = migrateLegacyWordStorage({
        masteryData: validated.masteryData ?? masteryData,
        reviewData: validated.reviewData ?? reviewData,
        difficultIds: validated.difficultIds ?? difficultIds,
        allWords,
      });

      if (validated.masteryData) setMasteryData(migrated.masteryData);
      if (validated.reviewData) setReviewData(migrated.reviewData);
      if (validated.difficultIds) setDifficultIds(migrated.difficultIds);
      if (validated.wordNotes) setWordNotes(validated.wordNotes);
      if (validated.readStoryIds) setReadStoryIds(validated.readStoryIds);
      if (validated.stageProgress) setStageProgress(validated.stageProgress);
      if (validated.unlockedUnitIds) setUnlockedUnitIds(validated.unlockedUnitIds);
      if (validated.bossPassedUnitIds) setBossPassedUnitIds(validated.bossPassedUnitIds);
      if (validated.dailyHistory) setDailyHistory(validated.dailyHistory);
      if (typeof validated.totalXp === 'number') setTotalXp(validated.totalXp);
      if (typeof validated.dailyGoalXp === 'number') setDailyGoalXp(validated.dailyGoalXp);
      if (typeof validated.hearts === 'number') setHearts(validated.hearts);
      if (typeof validated.streak === 'number') setStreak(validated.streak);
      if (typeof validated.streakFreezes === 'number') setStreakFreezes(validated.streakFreezes);
      if (typeof validated.blitzBest === 'number') setBlitzBest(validated.blitzBest);
      if (typeof validated.lastStudyDate === 'string') setLastStudyDate(validated.lastStudyDate);

      if (validated.preferences) {
        const p = validated.preferences;
        if (typeof p.darkMode === 'boolean') setDarkMode(p.darkMode);
        if (p.ttsLang === 'en-US' || p.ttsLang === 'en-GB') setTtsLang(p.ttsLang);
        if (typeof p.soundEnabled === 'boolean') setSoundEnabled(p.soundEnabled);
        if (p.paperMode === 'sepia' || p.paperMode === 'clean') setPaperMode(p.paperMode);
        if (['sm', 'md', 'lg'].includes(p.fontSize)) setFontSize(p.fontSize);
        if (typeof p.inlineGlosses === 'boolean') setInlineGlosses(p.inlineGlosses);
        if (typeof p.freeExplore === 'boolean') setFreeExplore(p.freeExplore);
        if (typeof p.relaxedMode === 'boolean') setRelaxedMode(p.relaxedMode);
        if (p.uiLang === 'en' || p.uiLang === 'bn') setUiLang(p.uiLang);
        if (typeof p.reminderEnabled === 'boolean') setReminderEnabled(p.reminderEnabled);
        if (typeof p.reminderTime === 'string' && /^\d{1,2}:\d{2}$/.test(p.reminderTime)) {
          setReminderTime(p.reminderTime);
        }
      }

      setOnboarded(true);
      showToast('Backup restored successfully!', 'success');
    } catch (err) {
      showToast(err?.message || 'Could not restore backup file.', 'error');
    }
  };

  const handleTriggerInstallPwa = async () => {
    if (!deferredInstall) return;
    try {
      deferredInstall.prompt();
      const choice = await deferredInstall.userChoice;
      if (choice?.outcome === 'accepted') {
        setDeferredInstall(null);
        showToast('VocabPath installed for offline study!', 'success');
      }
    } catch {
      // ignore cancelled prompt
    }
  };

  const completedLessonsCount = useMemo(
    () =>
      uniqueLessons.filter((l) => getLessonStageProgress(l.id, stageProgress).isComplete).length,
    [uniqueLessons, stageProgress]
  );

  const learnedUniqueCount = useMemo(
    () =>
      uniqueWords.filter((w) => {
        const lvl = getMasteryForWord(masteryData, w);
        return lvl === 'familiar' || lvl === 'mastered';
      }).length,
    [uniqueWords, masteryData]
  );

  const badges = useMemo(
    () =>
      computeBadges({
        streak: displayStreak,
        learnedCount: learnedUniqueCount,
        completedLessons: completedLessonsCount,
        completedUnits: bossPassedUnitIds.length,
        readStoriesCount: readStoryIds.length,
        blitzBest,
      }),
    [displayStreak, learnedUniqueCount, completedLessonsCount, bossPassedUnitIds.length, readStoryIds.length, blitzBest]
  );

  const handleToggleReminder = useCallback(async () => {
    if (!isNativeNotificationsSupported()) return;
    if (reminderEnabled) {
      setReminderEnabled(false);
      showToast(
        uiLang === 'bn' ? 'দৈনিক রিমাইন্ডার বন্ধ করা হয়েছে।' : 'Daily study reminders turned off.',
        'info'
      );
      return;
    }
    const perm = await requestReminderPermission();
    setReminderPermission(perm);
    if (perm === 'granted') {
      setReminderEnabled(true);
      setReminderNudgeDismissed(true);
      const label = formatReminderTimeLabel(reminderTime);
      showToast(
        uiLang === 'bn'
          ? `🔔 প্রতিদিন ${label}-এ রিমাইন্ডার সেট হয়েছে!`
          : `🔔 Daily reminder set for ${label}!`,
        'success'
      );
    } else {
      showToast(
        uiLang === 'bn'
          ? 'ফোনের Settings থেকে VocabPath-এর Notification চালু করুন।'
          : 'Notification permission denied. Enable it in Android App Settings.',
        'warn'
      );
    }
  }, [
    reminderEnabled,
    reminderTime,
    uiLang,
    setReminderEnabled,
    setReminderNudgeDismissed,
    showToast,
  ]);

  const handleTestReminder = useCallback(async () => {
    const res = await sendTestReminder({
      uiLang,
      streak: displayStreak,
      dueCount,
    });
    if (res.ok) {
      setReminderPermission('granted');
      showToast(
        uiLang === 'bn' ? '🔔 টেস্ট নোটিফিকেশন পাঠানো হয়েছে!' : '🔔 Test notification sent!',
        'success'
      );
    } else if (res.reason === 'denied') {
      setReminderPermission('denied');
      showToast(
        uiLang === 'bn'
          ? 'নোটিফিকেশন অনুমতি দেওয়া হয়নি।'
          : 'Notification permission is required to send reminders.',
        'warn'
      );
    } else {
      showToast('Could not send test notification.', 'error');
    }
  }, [uiLang, displayStreak, dueCount, showToast]);

  const handleDownloadCalendarReminder = useCallback(() => {
    const ics = buildCalendarReminderIcs({ time: reminderTime, uiLang });
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vocabpath-daily-reminder.ics';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(
      uiLang === 'bn'
        ? '📅 ক্যালেন্ডার রিমাইন্ডার ডাউনলোড হয়েছে!'
        : `📅 Calendar reminder (${formatReminderTimeLabel(reminderTime)}) downloaded!`,
      'success'
    );
  }, [reminderTime, uiLang, showToast]);

  const handlePinWidget = useCallback(
    async (kind) => {
      const res = await requestPinAndroidWidget(kind);
      if (res.requested) {
        showToast(
          uiLang === 'bn'
            ? 'হোম স্ক্রিনে উইজেট যোগ করার অনুরোধ পাঠানো হয়েছে!'
            : 'Follow the prompt to place the widget on your home screen!',
          'success'
        );
      } else {
        showToast(
          uiLang === 'bn'
            ? 'হোম স্ক্রিনে লং-প্রেস করে Widgets → VocabPath থেকে উইজেট যোগ করুন।'
            : 'Long-press your home screen → Widgets → VocabPath to add it.',
          'info'
        );
      }
    },
    [uiLang, showToast]
  );

  // Route taps from Android notifications or home screen widgets straight to the right view
  const handleExternalTarget = useCallback((target) => {
    setActiveSession(null);
    if (target === 'due') {
      setPracticeLaunchRequest({ mode: 'due', ts: Date.now() });
      setActiveTab('practice');
    } else if (target === 'practice') {
      setActiveTab('practice');
    } else if (target === 'readflow') {
      setActiveTab('readflow');
    } else {
      setActiveTab('path');
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  // Android hardware back button handling (closes session/story before minimizing)
  const navStateRef = useRef({ activeSession, activeTab, activeReadFlowId });
  useEffect(() => {
    navStateRef.current = { activeSession, activeTab, activeReadFlowId };
  }, [activeSession, activeTab, activeReadFlowId]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let active = true;
    let backHandle = null;
    let stateHandle = null;

    CapApp.addListener('backButton', () => {
      const state = navStateRef.current;
      if (state.activeSession) {
        stopSpeaking();
        setActiveSession(null);
      } else if (state.activeTab === 'readflow' && state.activeReadFlowId !== null) {
        setActiveReadFlowId(null);
      } else if (state.activeTab !== 'path') {
        setActiveTab('path');
        window.scrollTo({ top: 0, behavior: 'instant' });
      } else {
        CapApp.minimizeApp().catch(() => {});
      }
    })
      .then((h) => {
        if (active) backHandle = h;
        else h?.remove?.();
      })
      .catch(() => {});

    CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        getReminderPermissionState()
          .then((p) => {
            if (active) setReminderPermission(p);
          })
          .catch(() => {});
      }
    })
      .then((h) => {
        if (active) stateHandle = h;
        else h?.remove?.();
      })
      .catch(() => {});

    return () => {
      active = false;
      backHandle?.remove?.();
      stateHandle?.remove?.();
    };
  }, []);

  // Register notification & widget tap listeners and check cold-start widget launch action
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let active = true;
    let cleanupNotif = () => {};
    let cleanupWidget = () => {};

    getReminderPermissionState()
      .then((p) => {
        if (active) setReminderPermission(p);
      })
      .catch(() => {});

    registerNotificationTapListener(handleExternalTarget).then((fn) => {
      if (active) cleanupNotif = fn;
      else fn();
    });

    registerWidgetActionListener(handleExternalTarget).then((fn) => {
      if (active) cleanupWidget = fn;
      else fn();
    });

    consumePendingWidgetAction().then((action) => {
      if (active && action) handleExternalTarget(action);
    });

    return () => {
      active = false;
      cleanupNotif();
      cleanupWidget();
    };
  }, [handleExternalTarget]);

  // Debounced sync of offline Android daily study reminders
  useEffect(() => {
    if (!isNativeNotificationsSupported()) return undefined;
    const timer = setTimeout(() => {
      syncStudyReminders({
        enabled: reminderEnabled,
        time: reminderTime,
        uiLang,
        streak: displayStreak,
        dueCount,
        dailyXp: dailyStats.xp,
        dailyGoalXp,
        lastStudyDate,
      }).catch(() => {});
    }, 450);
    return () => clearTimeout(timer);
  }, [
    reminderEnabled,
    reminderTime,
    reminderPermission,
    uiLang,
    displayStreak,
    dueCount,
    dailyStats.xp,
    dailyGoalXp,
    lastStudyDate,
  ]);

  // Debounced sync of learner stats + prioritized word deck into Android home screen widgets
  const widgetSnapshot = useMemo(() => {
    if (!isNativeWidgetsSupported() || uniqueWords.length === 0) return null;
    return buildWidgetSnapshot({
      uniqueWords,
      masteryData,
      reviewData,
      difficultIds,
      streak: displayStreak,
      dailyXp: dailyStats.xp,
      dailyGoalXp,
      dueCount,
      learnedCount: learnedUniqueCount,
      lastStudyDate,
      uiLang,
      today,
    });
  }, [
    uniqueWords,
    masteryData,
    reviewData,
    difficultIds,
    displayStreak,
    dailyStats.xp,
    dailyGoalXp,
    dueCount,
    learnedUniqueCount,
    lastStudyDate,
    uiLang,
    today,
  ]);

  useEffect(() => {
    if (!widgetSnapshot) return undefined;
    const timer = setTimeout(() => {
      syncAndroidWidgets(widgetSnapshot).catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [widgetSnapshot]);

  const showOnboarding =
    Boolean(dataset) && !onboarded && totalXp === 0 && completedLessonsCount === 0;

  if (loadError) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-slate-100 p-6 text-center dark:bg-slate-950">
        <div className="max-w-sm rounded-3xl border border-rose-200 bg-white p-6 shadow-sm dark:border-rose-900 dark:bg-slate-900">
          <h1 className="text-lg font-black text-slate-900 dark:text-white">Could not load lessons</h1>
          <p className="mt-2 text-xs text-slate-500">{loadError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-white"
          >
            Reload App
          </button>
        </div>
      </div>
    );
  }

  if (!dataset) {
    return (
      <div className="flex min-h-[100dvh] flex-col items-center justify-center bg-slate-100 p-6 text-center dark:bg-slate-950">
        <div className="flex h-14 w-14 animate-pulse items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-md">
          <BookOpen className="h-7 w-7" />
        </div>
        <div className="mt-4 text-base font-black tracking-tight text-slate-900 dark:text-white">
          VocabPath
        </div>
        <div className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
          Loading Bangla stories &amp; vocabulary…
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <TopHud
        streak={displayStreak}
        totalXp={totalXp}
        hearts={hearts}
        maxHearts={MAX_HEARTS}
        relaxedMode={relaxedMode}
        nextHeartMinutes={nextHeartMinutes}
        dailyXp={dailyStats.xp}
        dailyGoalXp={dailyGoalXp}
        onTapHearts={() =>
          !relaxedMode && hearts < MAX_HEARTS ? startRefillHearts() : handleSelectTab('practice')
        }
        onTapXp={() => handleSelectTab('profile')}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-16 z-[90] w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2"
        >
          <div
            className={`vp-pop pointer-events-auto flex items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 text-xs font-extrabold shadow-lg ${
              toast.tone === 'error'
                ? 'border-rose-300 bg-rose-600 text-white'
                : toast.tone === 'warn'
                  ? 'border-amber-300 bg-amber-500 text-amber-950'
                  : toast.tone === 'success'
                    ? 'border-emerald-300 bg-emerald-600 text-white'
                    : 'border-slate-700 bg-slate-900 text-white'
            }`}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="rounded-md p-0.5 opacity-80 hover:opacity-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Direct Android APK Download Banner (Web only, hidden inside native Android app) */}
      {!Capacitor.isNativePlatform() && !apkBannerDismissed && !activeSession && !showOnboarding && (
        <div className="mx-auto max-w-lg px-3 pt-3 sm:px-4">
          <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/50">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <Smartphone className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-black text-emerald-950 dark:text-emerald-100">
                  {uiLang === 'bn' ? 'VocabPath অ্যান্ড্রয়েড অ্যাপ' : 'VocabPath Android App'}
                </div>
                <div className="truncate text-[11px] font-semibold text-emerald-800/80 dark:text-emerald-300/80">
                  {uiLang === 'bn'
                    ? 'অফলাইন রিমাইন্ডার, উইজেট ও অডিও'
                    : 'Offline reminders, widgets & audio'}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <a
                href={ANDROID_APK_DOWNLOAD_URL}
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-black text-white shadow-2xs transition hover:bg-emerald-700 active:scale-95"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{uiLang === 'bn' ? 'APK ডাউনলোড' : 'Get APK'}</span>
              </a>
              <button
                type="button"
                onClick={() => setApkBannerDismissed(true)}
                aria-label="Dismiss Android app banner"
                className="rounded-lg p-1 text-emerald-700/70 hover:text-emerald-900 dark:text-emerald-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Subtle Offline PWA Install Nudge after first lesson (only when APK banner is dismissed) */}
      {deferredInstall &&
        apkBannerDismissed &&
        !installDismissed &&
        completedLessonsCount >= 1 &&
        !activeSession && (
          <div className="mx-auto max-w-lg px-3 pt-3 sm:px-4">
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 dark:border-emerald-900/60 dark:bg-emerald-950/50">
              <div className="min-w-0 text-xs font-bold text-emerald-900 dark:text-emerald-100">
                Install VocabPath for instant offline study!
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleTriggerInstallPwa}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-[11px] font-black text-white"
                >
                  <Download className="h-3 w-3" /> Install
                </button>
                <button
                  type="button"
                  onClick={() => setInstallDismissed(true)}
                  aria-label="Dismiss install banner"
                  className="rounded-lg p-1 text-emerald-700/70 hover:text-emerald-900 dark:text-emerald-300"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

      {/* Subtle Android Daily Reminder Nudge after first lesson */}
      {isNativeNotificationsSupported() &&
        !reminderEnabled &&
        !reminderNudgeDismissed &&
        completedLessonsCount >= 1 &&
        !activeSession && (
          <div className="mx-auto max-w-lg px-3 pt-3 sm:px-4">
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 dark:border-indigo-900/60 dark:bg-indigo-950/50">
              <div className="min-w-0 text-xs font-bold text-indigo-950 dark:text-indigo-100">
                {uiLang === 'bn'
                  ? 'প্রতিদিন স্ট্রিক ও শব্দ রিভিউ রিমাইন্ডার চালু করবেন?'
                  : 'Turn on daily streak & review reminders?'}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleToggleReminder}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-1.5 text-[11px] font-black text-white"
                >
                  <BellRing className="h-3 w-3" /> {uiLang === 'bn' ? 'চালু' : 'Enable'}
                </button>
                <button
                  type="button"
                  onClick={() => setReminderNudgeDismissed(true)}
                  aria-label="Dismiss reminder banner"
                  className="rounded-lg p-1 text-indigo-700/70 hover:text-indigo-900 dark:text-indigo-300"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

      <main className="px-3 pt-4 sm:px-4">
        {activeTab === 'path' && (
          <LearningPath
            units={units}
            stageProgress={stageProgress}
            unlockedUnitIds={unlockedUnitIds}
            bossPassedUnitIds={bossPassedUnitIds}
            freeExplore={freeExplore}
            dueCount={dueCount}
            uiLang={uiLang}
            onQuickStartDueReview={handleQuickStartDueReview}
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
            readStoryIds={readStoryIds}
            onMarkStoryRead={handleMarkStoryRead}
            masteryData={masteryData}
            difficultIds={difficultIds}
            wordNotes={wordNotes}
            onSaveNote={handleSaveWordNote}
            onToggleDifficult={handleToggleDifficult}
            onSetMastery={handleSetMastery}
            wordEchoMap={wordEchoMap}
            wordSentencesMap={wordSentencesMap}
            ttsLang={ttsLang}
            paperMode={paperMode}
            setPaperMode={setPaperMode}
            fontSize={fontSize}
            setFontSize={setFontSize}
            inlineGlosses={inlineGlosses}
            setInlineGlosses={setInlineGlosses}
            onStartStoryLesson={startUnifiedLesson}
            dictionary={wordDictionary}
            uiLang={uiLang}
          />
        )}

        {activeTab === 'practice' && (
          <PracticeTab
            allWords={uniqueWords}
            storyMap={storyMap}
            wordEchoMap={wordEchoMap}
            wordSentencesMap={wordSentencesMap}
            masteryData={masteryData}
            reviewData={reviewData}
            difficultIds={difficultIds}
            wordNotes={wordNotes}
            onSaveNote={handleSaveWordNote}
            onSetMastery={handleSetMastery}
            hearts={hearts}
            maxHearts={MAX_HEARTS}
            relaxedMode={relaxedMode}
            nextHeartMinutes={nextHeartMinutes}
            today={today}
            soundEnabled={soundEnabled}
            blitzBest={blitzBest}
            onRecordBlitzScore={handleRecordBlitzScore}
            onAwardFlashcardXp={(xp, cardsCount) =>
              awardSessionXp({ xp, countStage: cardsCount >= 5 })
            }
            onToggleDifficult={handleToggleDifficult}
            onStartRefillHearts={startRefillHearts}
            onStartPracticeQuiz={startPracticeQuiz}
            onOpenStory={openStoryInReadFlow}
            onRateWord={handleRateWord}
            launchRequest={practiceLaunchRequest}
            onConsumeLaunchRequest={() => setPracticeLaunchRequest(null)}
            ttsLang={ttsLang}
            uiLang={uiLang}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileTab
            allWords={uniqueWords}
            masteryData={masteryData}
            difficultIds={difficultIds}
            wordNotes={wordNotes}
            wordEchoMap={wordEchoMap}
            wordSentencesMap={wordSentencesMap}
            onToggleDifficult={handleToggleDifficult}
            onSetMastery={handleSetMastery}
            onSaveNote={handleSaveWordNote}
            totalXp={totalXp}
            dailyStats={dailyStats}
            dailyHistory={dailyHistory}
            today={today}
            dailyGoalXp={dailyGoalXp}
            setDailyGoalXp={setDailyGoalXp}
            streak={displayStreak}
            streakFreezes={streakFreezes}
            badges={badges}
            completedLessonsCount={completedLessonsCount}
            totalLessonsCount={uniqueLessons.length}
            freeExplore={freeExplore}
            setFreeExplore={setFreeExplore}
            relaxedMode={relaxedMode}
            setRelaxedMode={setRelaxedMode}
            uiLang={uiLang}
            setUiLang={setUiLang}
            soundEnabled={soundEnabled}
            setSoundEnabled={setSoundEnabled}
            darkMode={darkMode}
            setDarkMode={setDarkMode}
            ttsLang={ttsLang}
            setTtsLang={setTtsLang}
            installAvailable={Boolean(deferredInstall)}
            onInstallPwa={handleTriggerInstallPwa}
            onExportBackup={handleExportBackup}
            onImportBackup={handleImportBackup}
            onOpenStory={openStoryInReadFlow}
            nativeNotificationsSupported={isNativeNotificationsSupported()}
            nativeWidgetsSupported={isNativeWidgetsSupported()}
            reminderEnabled={reminderEnabled}
            reminderTime={reminderTime}
            setReminderTime={setReminderTime}
            reminderPermission={reminderPermission}
            onToggleReminder={handleToggleReminder}
            onTestReminder={handleTestReminder}
            onDownloadCalendarReminder={handleDownloadCalendarReminder}
            onPinWidget={handlePinWidget}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        setActiveTab={handleSelectTab}
        dueCount={dueCount}
        weakCount={difficultIds.length}
        uiLang={uiLang}
      />

      {showOnboarding && (
        <OnboardingModal
          uniqueWords={uniqueWords}
          initialLang={uiLang}
          onComplete={handleCompleteOnboarding}
          onSkip={() => setOnboarded(true)}
        />
      )}

      {activeSession && (
        <LessonRunner
          key={activeSession.sessionKey}
          session={activeSession}
          allWords={uniqueWords}
          storyMap={storyMap}
          wordEchoMap={wordEchoMap}
          wordSentencesMap={wordSentencesMap}
          masteryData={masteryData}
          difficultIds={difficultIds}
          wordNotes={wordNotes}
          onSaveNote={handleSaveWordNote}
          onToggleDifficult={handleToggleDifficult}
          onSetMastery={handleSetMastery}
          hearts={hearts}
          relaxedMode={relaxedMode}
          onLoseHeart={handleLoseHeart}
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
