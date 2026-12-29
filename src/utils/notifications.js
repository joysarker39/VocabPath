/**
 * Smart offline study reminders for Capacitor Android (@capacitor/local-notifications)
 * plus a zero-backend .ics calendar reminder helper for web PWA learners.
 */
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { todayKey } from './storage';

export const STUDY_CHANNEL_ID = 'vocabpath-daily-study';
export const DAILY_REMINDER_BASE_ID = 4100;
export const DAILY_REMINDER_SLOTS = 8; // 7 personalized upcoming days + 1 repeating fallback
export const TEST_REMINDER_ID = 4199;

export function isNativeNotificationsSupported() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Parse an HH:MM 24h time string safely, defaulting to 20:00 (8:00 PM). */
export function parseReminderTime(timeStr = '20:00') {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || '').trim());
  if (!match) return { hour: 20, minute: 0 };
  const hour = Math.min(23, Math.max(0, Number(match[1])));
  const minute = Math.min(59, Math.max(0, Number(match[2])));
  return { hour, minute };
}

/** Format an HH:MM string for human display (e.g. "8:00 PM"). */
export function formatReminderTimeLabel(timeStr = '20:00') {
  const { hour, minute } = parseReminderTime(timeStr);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

function toBengaliDigits(num) {
  const digits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(num).replace(/\d/g, (d) => digits[Number(d)]);
}

/**
 * Generate varied, learner-friendly notification copy in Bangla or English.
 */
export function buildReminderCopy({
  dayOffset = 0,
  uiLang = 'en',
  streak = 0,
  dueCount = 0,
  dailyXp = 0,
  dailyGoalXp = 50,
}) {
  const isBn = uiLang === 'bn';
  const isToday = dayOffset === 0;
  const remainingXp = Math.max(0, dailyGoalXp - dailyXp);

  if (isToday && streak > 0) {
    if (dueCount > 0) {
      return isBn
        ? {
            title: `🔥 ${toBengaliDigits(streak)} দিনের স্ট্রিক বাঁচান!`,
            body: `আজ ${toBengaliDigits(dueCount)}টি শব্দ রিভিউ বাকি আছে — ২ মিনিটেই শেষ করুন।`,
            target: 'due',
          }
        : {
            title: `🔥 Protect your ${streak}-day streak!`,
            body: `${dueCount} ${dueCount === 1 ? 'word is' : 'words are'} due for review — take 2 minutes to lock them in.`,
            target: 'due',
          };
    }
    return isBn
      ? {
          title: `🔥 ${toBengaliDigits(streak)} দিনের স্ট্রিক চালু রাখুন`,
          body:
            remainingXp > 0
              ? `আজকের লক্ষ্য পূরণে আর ${toBengaliDigits(remainingXp)} XP বাকি। একটা ছোট্ট গল্প পড়ুন!`
              : 'একটি দ্রুত গল্প বা কুইজ দিয়ে আজকের অনুশীলন সম্পন্ন করুন।',
          target: 'path',
        }
      : {
          title: `🔥 Keep your ${streak}-day streak alive`,
          body:
            remainingXp > 0
              ? `${remainingXp} XP left for today's goal. Read a quick story in VocabPath!`
              : 'Complete a quick story or drill in VocabPath today.',
          target: 'path',
        };
  }

  if (dayOffset === 1 && dueCount > 0) {
    return isBn
      ? {
          title: '🧠 আজকের শব্দ রিভিউ প্রস্তুত',
          body: `VocabPath-এ ${toBengaliDigits(dueCount)}+ শব্দ আপনার রিভিউয়ের অপেক্ষায় আছে।`,
          target: 'due',
        }
      : {
          title: '🧠 Your spaced-repetition review is ready',
          body: `Quick 3-minute VocabPath review keeps your words sharp.`,
          target: 'due',
        };
  }

  const enPool = [
    {
      title: '📖 Time for a 3-minute story',
      body: 'Learn new English words naturally inside a short Bengali story.',
      target: 'path',
    },
    {
      title: '⚡ Quick vocabulary boost',
      body: 'A 2-minute drill or flashcard review keeps words in long-term memory.',
      target: 'due',
    },
    {
      title: '🌱 Build your daily English habit',
      body: 'Even 5 minutes a day adds up to hundreds of words this month.',
      target: 'path',
    },
  ];

  const bnPool = [
    {
      title: '📖 ৩ মিনিটের গল্পে ইংরেজি শিখুন',
      body: 'আজকের বাংলা গল্পের সাথে নতুন কিছু ইংরেজি শব্দ ঝালিয়ে নিন।',
      target: 'path',
    },
    {
      title: '⚡ দ্রুত শব্দ অনুশীলনের সময়',
      body: '২ মিনিটের রিভিউ আপনার শেখা শব্দগুলো স্থায়ীভাবে মনে রাখতে সাহায্য করবে।',
      target: 'due',
    },
    {
      title: '🌱 প্রতিদিনের ইংরেজি অভ্যাস গড়ুন',
      body: 'দিনে মাত্র ৫ মিনিট অনুশীলনেই শব্দভাণ্ডার অনেক সমৃদ্ধ হয়।',
      target: 'path',
    },
  ];

  const pool = isBn ? bnPool : enPool;
  return pool[Math.abs(dayOffset) % pool.length];
}

/**
 * Pure schedule builder:
 * - Skips today if the learner already studied today (earned XP today or lastStudyDate === today)
 *   OR if today's chosen reminder time has already passed.
 * - Schedules 6 personalized upcoming one-shot reminders + 1 daily repeating fallback on the final slot
 *   so reminders stay smart when active AND never stop if the learner is away for a week+.
 */
export function buildReminderSchedule({
  enabled = false,
  time = '20:00',
  uiLang = 'en',
  streak = 0,
  dueCount = 0,
  dailyXp = 0,
  dailyGoalXp = 50,
  lastStudyDate = '',
  now = new Date(),
}) {
  if (!enabled) return [];

  const { hour, minute } = parseReminderTime(time);
  const todayStr = todayKey(now);
  const studiedToday = lastStudyDate === todayStr || dailyXp >= dailyGoalXp;

  const todayTarget = new Date(now);
  todayTarget.setHours(hour, minute, 0, 0);

  // If studied today OR today's slot is already in the past (within 60s buffer), start tomorrow
  const startDayOffset = studiedToday || todayTarget.getTime() <= now.getTime() + 60_000 ? 1 : 0;

  const items = [];
  for (let slot = 0; slot < DAILY_REMINDER_SLOTS; slot++) {
    const dayOffset = startDayOffset + slot;
    const at = new Date(now);
    at.setDate(at.getDate() + dayOffset);
    at.setHours(hour, minute, 0, 0);

    const copy = buildReminderCopy({
      dayOffset,
      uiLang,
      streak: studiedToday ? streak : streak,
      dueCount,
      dailyXp: dayOffset === 0 ? dailyXp : 0,
      dailyGoalXp,
    });

    const isFallbackRepeater = slot === DAILY_REMINDER_SLOTS - 1;
    items.push({
      id: DAILY_REMINDER_BASE_ID + slot,
      title: copy.title,
      body: copy.body,
      at,
      repeating: isFallbackRepeater,
      extra: {
        target: copy.target,
        kind: 'daily-reminder',
      },
    });
  }

  return items;
}

let channelReady = false;

export async function ensureReminderChannel() {
  if (!isNativeNotificationsSupported() || channelReady) return;
  try {
    await LocalNotifications.createChannel({
      id: STUDY_CHANNEL_ID,
      name: 'Daily Study Reminders',
      description: 'Streak protection and spaced-repetition review reminders',
      importance: 4, // IMPORTANCE_HIGH
      visibility: 1, // VISIBILITY_PUBLIC
      vibration: true,
    });
    channelReady = true;
  } catch {
    // ignore channel errors on unsupported platforms
  }
}

export async function getReminderPermissionState() {
  if (!isNativeNotificationsSupported()) return 'unsupported';
  try {
    const res = await LocalNotifications.checkPermissions();
    return res?.display || 'prompt';
  } catch {
    return 'prompt';
  }
}

export async function requestReminderPermission() {
  if (!isNativeNotificationsSupported()) return 'unsupported';
  try {
    const current = await LocalNotifications.checkPermissions();
    if (current?.display === 'granted') return 'granted';
    const next = await LocalNotifications.requestPermissions();
    return next?.display || 'denied';
  } catch {
    return 'denied';
  }
}

export async function cancelScheduledReminders() {
  if (!isNativeNotificationsSupported()) return;
  const ids = [];
  for (let i = 0; i < DAILY_REMINDER_SLOTS; i++) {
    ids.push({ id: DAILY_REMINDER_BASE_ID + i });
  }
  try {
    await LocalNotifications.cancel({ notifications: ids });
  } catch {
    // ignore if none pending
  }
}

/**
 * Sync local Android reminders with current learner state.
 * Never opens Android's Exact Alarm settings screen (`isExactNotification: false`).
 */
export async function syncStudyReminders(params) {
  if (!isNativeNotificationsSupported()) return { scheduled: 0 };

  await cancelScheduledReminders();
  if (!params?.enabled) return { scheduled: 0 };

  const perm = await getReminderPermissionState();
  if (perm !== 'granted') return { scheduled: 0, permission: perm };

  await ensureReminderChannel();

  const plan = buildReminderSchedule(params);
  if (plan.length === 0) return { scheduled: 0 };

  const notifications = plan.map((item) => ({
    id: item.id,
    title: item.title,
    body: item.body,
    channelId: STUDY_CHANNEL_ID,
    smallIcon: 'ic_stat_vocabpath',
    iconColor: '#10b981',
    autoCancel: true,
    isExactNotification: false,
    extra: item.extra,
    schedule: item.repeating
      ? {
          at: item.at,
          every: 'day',
          allowWhileIdle: true,
        }
      : {
          at: item.at,
          allowWhileIdle: true,
        },
  }));

  try {
    await LocalNotifications.schedule({ notifications });
    return { scheduled: notifications.length, permission: 'granted' };
  } catch {
    return { scheduled: 0, permission: 'error' };
  }
}

/** Deliver an immediate test notification on Android so learners can verify reminders work. */
export async function sendTestReminder({ uiLang = 'en', streak = 0, dueCount = 0 } = {}) {
  if (!isNativeNotificationsSupported()) return { ok: false, reason: 'unsupported' };

  const perm = await requestReminderPermission();
  if (perm !== 'granted') return { ok: false, reason: 'denied' };

  await ensureReminderChannel();
  const copy = buildReminderCopy({ dayOffset: 0, uiLang, streak, dueCount });

  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_REMINDER_ID,
          title: copy.title,
          body: copy.body,
          channelId: STUDY_CHANNEL_ID,
          smallIcon: 'ic_stat_vocabpath',
          iconColor: '#10b981',
          autoCancel: true,
          isExactNotification: false,
          extra: { target: copy.target, kind: 'test-reminder' },
        },
      ],
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/** Listen for notification taps and route the learner to Due Reviews or Learning Path. */
export async function registerNotificationTapListener(onNavigate) {
  if (!isNativeNotificationsSupported() || typeof onNavigate !== 'function') return () => {};
  try {
    const handle = await LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      const target = event?.notification?.extra?.target || 'due';
      onNavigate(target);
    });
    return () => {
      handle?.remove?.();
    };
  } catch {
    return () => {};
  }
}

/**
 * Zero-backend recurring daily Calendar reminder (.ics) for web/iOS PWA learners.
 */
export function buildCalendarReminderIcs({ time = '20:00', uiLang = 'en', now = new Date() } = {}) {
  const { hour, minute } = parseReminderTime(time);
  const start = new Date(now);
  start.setHours(hour, minute, 0, 0);
  if (start.getTime() <= now.getTime()) {
    start.setDate(start.getDate() + 1);
  }
  const end = new Date(start.getTime() + 10 * 60 * 1000);

  const fmtLocal = (d) =>
    `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}00`;

  const summary =
    uiLang === 'bn' ? 'VocabPath — দৈনিক ইংরেজি অনুশীলন' : 'VocabPath — Daily English Study';
  const description =
    uiLang === 'bn'
      ? '৫ মিনিট গল্প পড়ুন ও নতুন শব্দ রিভিউ করুন।'
      : '5 minutes of Bengali stories & spaced-repetition English review.';

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//VocabPath//Study Reminder//EN',
    'BEGIN:VEVENT',
    `UID:vocabpath-daily-reminder@vocabpath.app`,
    `DTSTART:${fmtLocal(start)}`,
    `DTEND:${fmtLocal(end)}`,
    'RRULE:FREQ=DAILY',
    `SUMMARY:${summary}`,
    `DESCRIPTION:${description}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT0M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${summary}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}
