import { useMemo, useRef, useState } from 'react';
import {
  Flame, Zap, Shield, Target, Sparkles, Snowflake, Search, Volume2,
  Download, Upload, Unlock, Lock, Bell, BellOff, Moon, Sun,
} from 'lucide-react';
import { computeDailyQuests, getLearnerRank } from '../utils/progression';
import { speakWord } from '../utils/speech';

export default function ProfileTab({
  allWords,
  masteryData,
  totalXp,
  dailyStats,
  dailyGoalXp,
  setDailyGoalXp,
  streak,
  streakFreezes,
  freeExplore,
  setFreeExplore,
  soundEnabled,
  setSoundEnabled,
  darkMode,
  setDarkMode,
  ttsLang,
  setTtsLang,
  onExportBackup,
  onImportBackup,
  onOpenStory,
}) {
  const [wordQuery, setWordQuery] = useState('');
  const fileRef = useRef(null);

  const rank = useMemo(() => getLearnerRank(totalXp), [totalXp]);
  const quests = useMemo(
    () => computeDailyQuests(dailyStats, dailyGoalXp),
    [dailyStats, dailyGoalXp]
  );

  const learnedCount = useMemo(
    () => allWords.filter((w) => masteryData[w.id] === 'familiar' || masteryData[w.id] === 'mastered').length,
    [allWords, masteryData]
  );

  const searchMatches = useMemo(() => {
    const q = wordQuery.trim().toLowerCase();
    if (!q) return [];
    return allWords
      .filter(
        (w) =>
          w.word.toLowerCase().includes(q) ||
          w.meaningBn.toLowerCase().includes(q) ||
          w.pronunciationBn.toLowerCase().includes(q)
      )
      .slice(0, 25);
  }, [allWords, wordQuery]);

  const exportAnkiCsv = () => {
    const rows = allWords.map((w) => {
      const front = `${w.word}${w.pronunciationBn && w.pronunciationBn !== '—' ? ` (${w.pronunciationBn})` : ''}`;
      const back = `${w.meaningBn}`;
      return `"${front.replace(/"/g, '""')}","${back.replace(/"/g, '""')}"`;
    });
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'vocabulary-trainer-anki.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-lg space-y-4 pb-24">
      {/* Rank & Stats Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-indigo-600 to-purple-600 p-5 text-white shadow-sm">
        <div className="flex items-center justify-between">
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
            <div className="text-[10px] font-semibold text-indigo-100">Words Learned</div>
          </div>
        </div>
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

      {/* Quick Word Dictionary Search */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-2 text-sm font-black">Dictionary Search ({allWords.length} words)</div>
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
            {searchMatches.map((w) => (
              <div key={w.id} className="flex items-center justify-between py-2">
                <button
                  type="button"
                  onClick={() => onOpenStory(w.lessonId)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="text-xs font-black text-slate-900 dark:text-white">{w.word}</div>
                  <div className="truncate text-xs text-slate-500">{w.meaningBn}</div>
                </button>
                <button
                  type="button"
                  onClick={() => speakWord(w.word, ttsLang)}
                  className="p-1.5 text-slate-400 hover:text-emerald-600"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* App Preferences & Data */}
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-sm font-black">App Settings</div>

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

        <div className="flex flex-wrap gap-2 pt-2">
          <button
            type="button"
            onClick={exportAnkiCsv}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-slate-200 py-2 text-xs font-bold dark:border-slate-700"
          >
            <Download className="h-3.5 w-3.5" /> Anki CSV
          </button>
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
