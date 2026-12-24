import { useMemo, useRef, useState } from 'react';
import {
  Flame, Shield, Target, Snowflake, Search, Volume2,
  Download, Upload, Unlock, Lock, Bell, BellOff, Moon, Sun,
  Share2, Award, Calendar, Infinity as InfinityIcon, Languages, Smartphone,
} from 'lucide-react';
import { computeDailyQuests, getLearnerRank } from '../utils/progression';
import { addDaysKey } from '../utils/storage';
import { speakWord } from '../utils/speech';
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
            {soundEnabled ? <Bell className="h-3.5 w-3.5 text-emerald-600" /> : <BellOff className="h-3.5 w-3.5" />}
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
