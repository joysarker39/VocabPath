/**
 * Native Android home screen widget bridge for Capacitor.
 * Syncs streak, daily XP, due review count, and a prioritized deck of up to 24 vocabulary cards
 * into Android SharedPreferences so Word Card & Streak widgets work 100% offline.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { isWordDue } from './srs';
import { getMasteryForWord, getReviewForWord, getWordKey, isWordInList } from './wordKey';

const WidgetBridge = registerPlugin('WidgetBridge');

export const MAX_WIDGET_WORDS = 24;

export function isNativeWidgetsSupported() {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

/**
 * Build a compact JSON-serializable snapshot for Android home screen widgets.
 * Priority order for Word Card deck:
 *   1) Due SRS words
 *   2) Weak / difficult words
 *   3) Currently learning words
 *   4) Starter words from early lessons (so Day-1 widgets are immediately useful)
 */
export function buildWidgetSnapshot({
  uniqueWords = [],
  masteryData = {},
  reviewData = {},
  difficultIds = [],
  streak = 0,
  dailyXp = 0,
  dailyGoalXp = 50,
  dueCount = 0,
  learnedCount = 0,
  lastStudyDate = '',
  uiLang = 'en',
  today = '',
}) {
  const validWords = uniqueWords.filter(
    (w) => w && typeof w.word === 'string' && w.word.trim() && typeof w.meaningBn === 'string' && w.meaningBn.trim()
  );

  const dueBucket = [];
  const weakBucket = [];
  const learningBucket = [];
  const starterBucket = [];

  for (const w of validWords) {
    const rev = getReviewForWord(reviewData, w);
    const due = isWordDue(rev, today);
    const weak = isWordInList(difficultIds, w);
    const mastery = getMasteryForWord(masteryData, w);

    const card = {
      key: getWordKey(w),
      word: w.word.trim(),
      meaningBn: w.meaningBn.trim(),
      pronunciationBn: (w.pronunciationBn || '').trim(),
      lessonId: w.lessonId ?? null,
      isDue: due,
      isWeak: weak,
    };

    if (due) dueBucket.push(card);
    else if (weak) weakBucket.push(card);
    else if (mastery === 'learning') learningBucket.push(card);
    else if (starterBucket.length < MAX_WIDGET_WORDS) starterBucket.push(card);
  }

  const words = [...dueBucket, ...weakBucket, ...learningBucket, ...starterBucket].slice(
    0,
    MAX_WIDGET_WORDS
  );

  return {
    streak: Math.max(0, Number(streak) || 0),
    dailyXp: Math.max(0, Number(dailyXp) || 0),
    dailyGoalXp: Math.max(1, Number(dailyGoalXp) || 50),
    dueCount: Math.max(0, Number(dueCount) || 0),
    learnedCount: Math.max(0, Number(learnedCount) || 0),
    lastStudyDate: String(lastStudyDate || ''),
    today: String(today || ''),
    uiLang: uiLang === 'bn' ? 'bn' : 'en',
    words,
    updatedAt: Date.now(),
  };
}

export async function syncAndroidWidgets(snapshot) {
  if (!isNativeWidgetsSupported() || !snapshot) return false;
  try {
    await WidgetBridge.updateSnapshot({ payload: JSON.stringify(snapshot) });
    return true;
  } catch {
    return false;
  }
}

export async function consumePendingWidgetAction() {
  if (!isNativeWidgetsSupported()) return null;
  try {
    const res = await WidgetBridge.consumePendingAction();
    return res?.action || null;
  } catch {
    return null;
  }
}

export async function registerWidgetActionListener(onAction) {
  if (!isNativeWidgetsSupported() || typeof onAction !== 'function') return () => {};
  try {
    const handle = await WidgetBridge.addListener('widgetAction', (event) => {
      if (event?.action) onAction(event.action);
    });
    return () => {
      handle?.remove?.();
    };
  } catch {
    return () => {};
  }
}

/**
 * Ask Android launcher (API 26+) to pin either the 'word' or 'streak' widget to the home screen.
 */
export async function requestPinAndroidWidget(kind = 'word') {
  if (!isNativeWidgetsSupported()) return { supported: false, requested: false };
  try {
    const res = await WidgetBridge.requestPinWidget({ kind });
    return { supported: Boolean(res?.supported), requested: Boolean(res?.requested) };
  } catch {
    return { supported: false, requested: false };
  }
}
