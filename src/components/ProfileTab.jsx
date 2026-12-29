import { useMemo, useRef, useState } from 'react';
import {
  Flame, Shield, Target, Snowflake, Search, Volume2, VolumeX,
  Download, Upload, Unlock, Lock, Bell, BellOff, BellRing, Moon, Sun,
  Share2, Award, Calendar, CalendarPlus, Clock, LayoutGrid, Infinity as InfinityIcon, Languages, Smartphone,
} from 'lucide-react';
import { computeDailyQuests, getLearnerRank } from '../utils/progression';
import { addDaysKey } from '../utils/storage';
import { speakWord } from '../utils/speech';
import { formatReminderTimeLabel } from '../utils/notifications';
import { ANDROID_APK_DOWNLOAD_URL, ANDROID_RELEASES_URL } from '../utils/appLinks';
import { getMasteryForWord, getWordKey, isWordInList } from '../utils/wordKey';
import WordPopover from './WordPopover';

function drawProgressCardPng({ rank, totalXp, streak, learnedCount, completedLessonsCount }) {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Branded emerald-indigo gradient background
  const grad = ctx.createLinearGradient(0, 0, 1080, 600);
  grad.addColorStop(0, '#065f46');
  grad.addColorStop(0.55, '#0f766e');
  grad.addColorStop(1, '#3730a3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1080, 600);

  // Subtle decorative circles
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.beginPath();
  ctx.arc(930, 110, 180, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(140, 520, 150, 0, Math.PI * 2);
  ctx.fill();

  // Header
  ctx.fillStyle = '#a7f3d0';
  ctx.font = 'bold 26px Inter, system-ui, sans-serif';
  ctx.fillText('VOCABPATH · বাংলা গল্পে ইংরেজি', 68, 92);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 54px Inter, system-ui, sans-serif';
  ctx.fillText(`${rank.title} (${rank.tier} League)`, 68, 166);

  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.font = '600 26px Inter, system-ui, sans-serif';
  ctx.fillText('Building lasting English vocabulary through Bengali stories', 68, 214);

  // 4 Stat Cards
  const stats = [
    { label: 'WORDS LEARNED', value: String(learnedCount), accent: '#34d399' },
    { label: 'DAY STREAK', value: `${streak} 🔥`, accent: '#fb923c' },
    { label: 'TOTAL XP', value: `${totalXp} XP`, accent: '#fbbf24' },
    { label: 'STORIES DONE', value: String(completedLessonsCount), accent: '#38bdf8' },
  ];

  stats.forEach((s, idx) => {
    const x = 68 + idx * 242;
    const y = 278;
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.beginPath();
    ctx.roundRect(x, y, 222, 180, 24);
    ctx.fill();

    ctx.fillStyle = s.accent;
    ctx.font = '900 44px Inter, system-ui, sans-serif';
    ctx.fillText(s.value, x + 22, y + 92);

    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = 'bold 17px Inter, system-ui, sans-serif';
    ctx.fillText(s.label, x + 22, y + 138);
  });

  // Footer
  ctx.fillStyle = 'rgba(255,255,255,0.68)';
  ctx.font = '600 22px Inter, system-ui, sans-serif';
  ctx.fillText('Keep learning daily · VocabPath PWA', 68, 540);

  return canvas;
}

export default function ProfileTab({
  allWords,
  masteryData,
  difficultIds = [],
  wordNotes = {},
  wordEchoMap,
  wordSentencesMap,
  onToggleDifficult,
  onSetMastery,
  onSaveNote,
  totalXp,
  dailyStats,
  dailyHistory = {},
  today,
  dailyGoalXp,
  setDailyGoalXp,
  streak,
  streakFreezes,
  badges = [],
  completedLessonsCount = 0,
  totalLessonsCount = 0,
  freeExplore,
  setFreeExplore,
  relaxedMode = false,
  setRelaxedMode,
  uiLang = 'en',
  setUiLang,
  soundEnabled,
  setSoundEnabled,
  darkMode,
  setDarkMode,
  ttsLang,
  setTtsLang,
  installAvailable = false,
  onInstallPwa,
  onExportBackup,
  onImportBackup,
  onOpenStory,
  nativeNotificationsSupported = false,
  nativeWidgetsSupported = false,
  reminderEnabled = false,
  reminderTime = '20:00',
  setReminderTime,
  reminderPermission = 'unsupported',
  onToggleReminder,
  onTestReminder,
  onDownloadCalendarReminder,
  onPinWidget,
}) {
  const [wordQuery, setWordQuery] = useState('');
  const [popover, setPopover] = useState(null); // { vocab, anchorEl }
  const [sharing, setSharing] = useState(false);
  const fileRef = useRef(null);

  const rank = useMemo(() => getLearnerRank(totalXp), [totalXp]);
  const quests = useMemo(
    () => computeDailyQuests(dailyStats, dailyGoalXp),
    [dailyStats, dailyGoalXp]
  );

  const learnedCount = useMemo(
    () =>
      allWords.filter((w) => {
        const lvl = getMasteryForWord(masteryData, w);
        return lvl === 'familiar' || lvl === 'mastered';
      }).length,
    [allWords, masteryData]
  );

  // Build last 28 days activity heatmap cells
  const heatmapDays = useMemo(() => {
    const out = [];
    for (let offset = -27; offset <= 0; offset++) {
      const key = addDaysKey(offset);
      const xp = dailyHistory?.[key] || (key === today ? dailyStats?.xp || 0 : 0);
      out.push({ key, xp, isToday: offset === 0 });
    }
    return out;
  }, [dailyHistory, dailyStats?.xp, today]);

  const activeDays28 = useMemo(
    () => heatmapDays.filter((d) => d.xp > 0).length,
    [heatmapDays]
  );

  const searchMatches = useMemo(() => {
    const q = wordQuery.trim().toLowerCase();
    if (!q) return [];
    return allWords
      .filter(
        (w) =>
          w.word.toLowerCase().includes(q) ||
          (w.meaningBn || '').toLowerCase().includes(q) ||
          (w.pronunciationBn || '').toLowerCase().includes(q)
      )
      .slice(0, 25);
  }, [allWords, wordQuery]);

  const handleShareCard = async () => {
    setSharing(true);
    try {
      const canvas = drawProgressCardPng({
        rank,
        totalXp,
        streak,
        learnedCount,
        completedLessonsCount,
      });
      if (!canvas) return;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) return;

      const file = new File([blob], `vocabpath-progress-${today}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] }) && navigator.share) {
        await navigator.share({
          title: 'My VocabPath Progress',
          text: `I've learned ${learnedCount} English words through Bangla stories on VocabPath (${streak}-day streak, ${totalXp} XP)!`,
          files: [file],
        });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `vocabpath-progress-${today}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      }
    } catch {
      // user cancelled Web Share dialog
    } finally {
      setSharing(false);
    }
  };

  const earnedBadgesCount = badges.filter((b) => b.earned).length;

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-24">
      {/* Rank & Stats Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-indigo-600 to-purple-600 p-5 text-white shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20">
              <Shield className="h-6 w-6" />
            </span>
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-indigo-100">
                {rank.tier} League
              </div>
              <h1 className="text-xl font-black">{rank.title}</h1>
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-black">{totalXp}</div>
            <div className="text-[11px] font-bold text-indigo-100">Total XP</div>
          </div>
        </div>

        {/* League XP Progress Bar */}
        {rank.nextXp && (
          <div className="mt-3.5">
            <div className="mb-1 flex justify-between text-[10px] font-bold text-indigo-100">
              <span>Next League</span>
              <span>
                {totalXp} / {rank.nextXp} XP
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-amber-300 transition-all"
                style={{ width: `${rank.progressPct}%` }}
              />
            </div>
          </div>
        )}

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-white/15 p-2.5 text-center">
            <div className="flex items-center justify-center gap-1 text-base font-black">
              <Flame className="h-4 w-4 text-orange-300" /> {streak}
            </div>
            <div className="text-[10px] font-semibold text-indigo-100">Day Streak</div>
          </div>
          <div className="rounded-xl bg-white/15 p-2.5 text-center">
            <div className="flex items-center justify-center gap-1 text-base font-black">
              <Snowflake className="h-4 w-4 text-sky-200" /> {streakFreezes}
            </div>
            <div className="text-[10px] font-semibold text-indigo-100">Freezes</div>
          </div>
          <div className="rounded-xl bg-white/15 p-2.5 text-center">
            <div className="text-base font-black">{learnedCount}</div>
            <div className="text-[10px] font-semibold text-indigo-100">Unique Words</div>
          </div>
        </div>

        <button
          type="button"
          disabled={sharing}
          onClick={handleShareCard}
          className="mt-3.5 flex w-full items-center justify-center gap-1.5 rounded-xl bg-white/20 py-2 text-xs font-extrabold text-white backdrop-blur-xs transition hover:bg-white/25 active:scale-[0.99]"
        >
          <Share2 className="h-3.5 w-3.5" />
          <span>{sharing ? 'Generating card…' : 'Share Progress Card'}</span>
        </button>
      </section>

      {/* Daily Goal & Quests */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-black">
            <Target className="h-4 w-4 text-emerald-600" />
            <span>Today&apos;s Goal &amp; Quests</span>
          </div>
          <select
            value={dailyGoalXp}
            onChange={(e) => setDailyGoalXp(Number(e.target.value))}
            aria-label="Daily XP Goal"
            className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-bold dark:border-slate-700 dark:bg-slate-800"
          >
            <option value={30}>30 XP</option>
            <option value={50}>50 XP</option>
            <option value={100}>100 XP</option>
          </select>
        </div>

        <div className="mt-3 space-y-2.5">
          {quests.map((q) => {
            const pct = Math.round((q.current / q.target) * 100);
            return (
              <div key={q.id} className="space-y-1">
                <div className="flex justify-between text-xs font-bold">
                  <span className={q.done ? 'text-emerald-600 line-through' : ''}>{q.title}</span>
                  <span className="text-slate-400">
                    {q.current}/{q.target}
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full ${q.done ? 'bg-emerald-500' : 'bg-amber-400'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 28-Day Study Activity Heatmap */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-black">
            <Calendar className="h-4 w-4 text-emerald-600" />
            <span>Last 28 Days Activity</span>
          </div>
          <span className="text-[11px] font-bold text-slate-500">
            {activeDays28}/28 active · {completedLessonsCount}/{totalLessonsCount} lessons
          </span>
        </div>

        <div className="mt-3 grid grid-cols-14 gap-1.5">
          {heatmapDays.map((day) => {
            const intensity =
              day.xp >= dailyGoalXp
                ? 'bg-emerald-500'
                : day.xp >= Math.round(dailyGoalXp * 0.4)
                  ? 'bg-emerald-400/80'
                  : day.xp > 0
                    ? 'bg-emerald-200 dark:bg-emerald-900'
                    : 'bg-slate-100 dark:bg-slate-800';
            return (
              <div
                key={day.key}
                title={`${day.key}: ${day.xp} XP`}
                className={`aspect-square rounded-md transition ${intensity} ${
                  day.isToday ? 'ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900' : ''
                }`}
              />
            );
          })}
        </div>
      </section>

      {/* Achievement Badges */}
      {badges.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-black">
              <Award className="h-4 w-4 text-amber-500" />
              <span>Milestones</span>
            </div>
            <span className="text-[11px] font-bold text-slate-500">
              {earnedBadgesCount}/{badges.length} unlocked
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {badges.map((b) => (
              <div
                key={b.id}
                title={`${b.title}: ${b.desc}`}
                className={`flex items-center gap-2 rounded-xl border p-2.5 text-left transition sm:flex-col sm:p-2 sm:text-center ${
                  b.earned
                    ? 'border-amber-200 bg-amber-50/70 dark:border-amber-900/60 dark:bg-amber-950/30'
                    : 'border-slate-100 bg-slate-50 opacity-50 grayscale dark:border-slate-800 dark:bg-slate-800/40'
                }`}
              >
                <span className="text-xl">{b.emoji}</span>
                <div className="min-w-0">
                  <div className="text-[11px] font-extrabold leading-tight text-slate-800 dark:text-slate-100">
                    {b.title}
                  </div>
                  <div className="mt-0.5 text-[10px] font-medium leading-tight text-slate-500 dark:text-slate-400">
                    {b.desc}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Quick Word Dictionary Search (Deduplicated unique words + Full Popover actions) */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-2 text-sm font-black">
          Dictionary Search ({allWords.length.toLocaleString()} unique words)
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={wordQuery}
            onChange={(e) => setWordQuery(e.target.value)}
            placeholder="Look up any English word or বাংলা অর্থ..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-xs font-semibold outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-800"
          />
        </div>
        {searchMatches.length > 0 && (
          <div className="mt-2 max-h-60 divide-y divide-slate-100 overflow-y-auto dark:divide-slate-800">
            {searchMatches.map((w) => {
              const key = getWordKey(w);
              return (
                <div key={key} className="flex items-center justify-between py-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      const anchorEl = e.currentTarget;
                      speakWord(w.word, ttsLang);
                      setPopover((prev) =>
                        prev?.vocab && getWordKey(prev.vocab) === key && prev?.anchorEl === anchorEl
                          ? null
                          : { vocab: w, anchorEl }
                      );
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="text-xs font-black text-slate-900 dark:text-white">{w.word}</div>
                    <div className="truncate text-xs text-slate-500">{w.meaningBn}</div>
                  </button>
                  <button
                    type="button"
                    aria-label={`Pronounce ${w.word}`}
                    onClick={() => speakWord(w.word, ttsLang)}
                    className="p-1.5 text-slate-400 hover:text-emerald-600"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        {popover && (() => {
          const k = getWordKey(popover.vocab);
          const echoes = (wordEchoMap?.get(k) || []).filter((e) => e.lessonId !== popover.vocab.lessonId);
          const sentences = wordSentencesMap?.get(k) || [];
          return (
            <WordPopover
              vocab={popover.vocab}
              anchorEl={popover.anchorEl}
              onClose={() => setPopover(null)}
              ttsLang={ttsLang}
              masteryLevel={getMasteryForWord(masteryData, popover.vocab)}
              isWeak={isWordInList(difficultIds, popover.vocab)}
              onToggleWeak={onToggleDifficult ? () => onToggleDifficult(popover.vocab) : undefined}
              onMarkMastered={onSetMastery ? () => onSetMastery(popover.vocab, 'mastered') : undefined}
              note={wordNotes[k] || ''}
              onSaveNote={onSaveNote ? (txt) => onSaveNote(k, txt) : undefined}
              echoes={echoes}
              contextSentences={sentences.slice(0, 2)}
              showOpenStory
              onOpenLesson={onOpenStory}
            />
          );
        })()}
      </section>

      {/* Daily Study Reminders & Home Screen Widgets */}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-black">
            <BellRing className="h-4 w-4 text-emerald-600" />
            <span>{uiLang === 'bn' ? 'দৈনিক রিমাইন্ডার' : 'Daily Study Reminders'}</span>
          </div>
          {nativeNotificationsSupported && (
            <button
              type="button"
              onClick={onToggleReminder}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${
                reminderEnabled
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {reminderEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
              <span>{reminderEnabled ? (uiLang === 'bn' ? 'চালু' : 'ON') : uiLang === 'bn' ? 'বন্ধ' : 'OFF'}</span>
            </button>
          )}
        </div>

        <p className="text-[11px] font-medium leading-relaxed text-slate-500 dark:text-slate-400">
          {nativeNotificationsSupported
            ? uiLang === 'bn'
              ? 'অফলাইনেও কাজ করে। আজ পড়া শেষ হলে অপ্রয়োজনীয় নোটিফিকেশন পাঠাবে না।'
              : 'Works 100% offline. Automatically skips days when you have already studied.'
            : uiLang === 'bn'
              ? 'আপনার ফোনের ক্যালেন্ডারে দৈনিক অনুশীলনের রিমাইন্ডার যোগ করুন।'
              : 'Add a recurring daily reminder to your phone calendar for zero-miss practice.'}
        </p>

        {/* Reminder Time Selector + Quick Presets */}
        <div className="space-y-2 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="vp-reminder-time"
              className="flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200"
            >
              <Clock className="h-3.5 w-3.5 text-emerald-600" />
              <span>{uiLang === 'bn' ? 'রিমাইন্ডার সময়' : 'Reminder Time'}</span>
            </label>
            <input
              id="vp-reminder-time"
              type="time"
              value={reminderTime}
              onChange={(e) => setReminderTime?.(e.target.value || '20:00')}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-extrabold text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { time: '08:00', label: '8:00 AM' },
              { time: '14:00', label: '2:00 PM' },
              { time: '20:00', label: '8:00 PM' },
              { time: '21:30', label: '9:30 PM' },
            ].map((preset) => (
              <button
                key={preset.time}
                type="button"
                onClick={() => setReminderTime?.(preset.time)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                  reminderTime === preset.time
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {nativeNotificationsSupported ? (
          <div className="space-y-2">
            {reminderPermission === 'denied' && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                {uiLang === 'bn'
                  ? 'Android Settings → Apps → VocabPath → Notifications থেকে অনুমতি চালু করুন।'
                  : 'Notifications are blocked. Enable them in Android Settings → Apps → VocabPath.'}
              </div>
            )}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {reminderEnabled
                  ? uiLang === 'bn'
                    ? `প্রতিদিন ${formatReminderTimeLabel(reminderTime)}-এ সক্রিয়`
                    : `Scheduled daily at ${formatReminderTimeLabel(reminderTime)}`
                  : uiLang === 'bn'
                    ? 'রিমাইন্ডার বর্তমানে বন্ধ আছে'
                    : 'Reminders are currently off'}
              </span>
              <button
                type="button"
                onClick={onTestReminder}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-extrabold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {uiLang === 'bn' ? 'টেস্ট পাঠান' : 'Send Test'}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={onDownloadCalendarReminder}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-black text-white transition hover:bg-emerald-700 active:scale-[0.99]"
          >
            <CalendarPlus className="h-3.5 w-3.5" />
            <span>
              {uiLang === 'bn'
                ? `ক্যালেন্ডারে যোগ করুন (${formatReminderTimeLabel(reminderTime)})`
                : `Add Daily Calendar Reminder (${formatReminderTimeLabel(reminderTime)})`}
            </span>
          </button>
        )}

        {/* Native Android Home Screen Widgets */}
        {nativeWidgetsSupported && (
          <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs font-black text-slate-800 dark:text-slate-100">
              <LayoutGrid className="h-4 w-4 text-indigo-500" />
              <span>{uiLang === 'bn' ? 'হোম স্ক্রিন উইজেট' : 'Home Screen Widgets'}</span>
            </div>
            <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {uiLang === 'bn'
                ? 'ফোনের হোম স্ক্রিন থেকেই প্রতিদিন নতুন শব্দ ও স্ট্রিক দেখুন।'
                : 'See due words and your daily streak directly on your Android home screen.'}
            </p>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onPinWidget?.('word')}
                className="flex flex-col items-start rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5 text-left transition hover:bg-emerald-50 active:scale-[0.99] dark:border-emerald-900/60 dark:bg-emerald-950/30"
              >
                <span className="text-xs font-black text-emerald-800 dark:text-emerald-200">
                  {uiLang === 'bn' ? '+ শব্দ কার্ড' : '+ Word Card'}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-300/80">
                  4×2 · English + বাংলা
                </span>
              </button>
              <button
                type="button"
                onClick={() => onPinWidget?.('streak')}
                className="flex flex-col items-start rounded-xl border border-indigo-200 bg-indigo-50/70 p-2.5 text-left transition hover:bg-indigo-50 active:scale-[0.99] dark:border-indigo-900/60 dark:bg-indigo-950/30"
              >
                <span className="text-xs font-black text-indigo-800 dark:text-indigo-200">
                  {uiLang === 'bn' ? '+ স্ট্রিক ও XP' : '+ Streak & Goal'}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold text-indigo-700/80 dark:text-indigo-300/80">
                  4×1 · 🔥 XP + Due
                </span>
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Android App Download Card (Web visitors only) */}
      {!nativeNotificationsSupported && (
        <section className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50 p-4 dark:border-emerald-900/60 dark:from-emerald-950/50 dark:to-slate-900">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-xs">
              <Smartphone className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-black text-slate-900 dark:text-white">
                {uiLang === 'bn' ? 'VocabPath অ্যান্ড্রয়েড অ্যাপ' : 'VocabPath for Android'}
              </div>
              <p className="mt-0.5 text-[11px] font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                {uiLang === 'bn'
                  ? 'অফলাইন দৈনিক রিমাইন্ডার, হোম স্ক্রিন শব্দ ও স্ট্রিক উইজেট এবং অফলাইন উচ্চারণ সহ।'
                  : 'Get offline daily reminders, Word Card & Streak home screen widgets, and native offline pronunciation.'}
              </p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <a
              href={ANDROID_APK_DOWNLOAD_URL}
              rel="noopener noreferrer"
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-black text-white shadow-xs transition hover:bg-emerald-700 active:scale-[0.99]"
            >
              <Download className="h-4 w-4" />
              <span>{uiLang === 'bn' ? 'অ্যান্ড্রয়েড APK ডাউনলোড করুন' : 'Download Android APK'}</span>
            </a>
            <a
              href={ANDROID_RELEASES_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl border border-emerald-200 bg-white px-3 py-2.5 text-[11px] font-extrabold text-emerald-700 transition hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
            >
              {uiLang === 'bn' ? 'বিস্তারিত' : 'Release'}
            </a>
          </div>
        </section>
      )}

      {/* App Preferences & Data */}
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-sm font-black">App Settings</div>

        <div className="flex items-center justify-between py-1.5 text-xs font-bold">
          <span>Interface Language · ভাষা</span>
          <button
            type="button"
            onClick={() => setUiLang?.(uiLang === 'en' ? 'bn' : 'en')}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 font-extrabold dark:bg-slate-800"
          >
            <Languages className="h-3.5 w-3.5 text-emerald-600" />
            <span>{uiLang === 'bn' ? 'বাংলা' : 'English'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between py-1.5 text-xs font-bold">
          <span>Heart System</span>
          <button
            type="button"
            onClick={() => setRelaxedMode?.((r) => !r)}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-extrabold ${
              relaxedMode
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            <InfinityIcon className="h-3.5 w-3.5" />
            <span>{relaxedMode ? 'Relaxed (Unlimited)' : 'Classic (5 Hearts)'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between py-1.5 text-xs font-bold">
          <span>Path Unlock Mode</span>
          <button
            type="button"
            onClick={() => setFreeExplore((f) => !f)}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-extrabold ${
              freeExplore
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            {freeExplore ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            <span>{freeExplore ? 'All Unlocked' : 'Guided Path'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between py-1.5 text-xs font-bold">
          <span>Pronunciation Accent</span>
          <button
            type="button"
            onClick={() => setTtsLang(ttsLang === 'en-US' ? 'en-GB' : 'en-US')}
            className="rounded-xl bg-slate-100 px-3 py-1.5 font-extrabold dark:bg-slate-800"
          >
            {ttsLang === 'en-US' ? 'American (US)' : 'British (UK)'}
          </button>
        </div>

        <div className="flex items-center justify-between py-1.5 text-xs font-bold">
          <span>Sound Effects</span>
          <button
            type="button"
            onClick={() => setSoundEnabled((s) => !s)}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 font-extrabold dark:bg-slate-800"
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5 text-emerald-600" /> : <VolumeX className="h-3.5 w-3.5" />}
            <span>{soundEnabled ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        <div className="flex items-center justify-between py-1.5 text-xs font-bold">
          <span>Theme</span>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 font-extrabold dark:bg-slate-800"
          >
            {darkMode ? <Sun className="h-3.5 w-3.5 text-amber-400" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{darkMode ? 'Dark' : 'Light'}</span>
          </button>
        </div>

        {installAvailable && onInstallPwa && (
          <button
            type="button"
            onClick={onInstallPwa}
            className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-black text-white"
          >
            <Smartphone className="h-4 w-4" />
            <span>Install VocabPath for Offline Study</span>
          </button>
        )}

        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 py-2 text-xs font-bold dark:border-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> Backup
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 py-2 text-xs font-bold dark:border-slate-700"
          >
            <Upload className="h-3.5 w-3.5" /> Restore
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onImportBackup(f);
              e.target.value = '';
            }}
          />
        </div>
      </section>
    </div>
  );
}
