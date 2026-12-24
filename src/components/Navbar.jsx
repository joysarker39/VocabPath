import { Map, BookOpen, Dumbbell, User, Flame, Zap, Heart, Infinity as InfinityIcon } from 'lucide-react';

const TABS = [
  { id: 'path', label: 'Path', bn: 'পাঠ', icon: Map },
  { id: 'readflow', label: 'Stories', bn: 'গল্প', icon: BookOpen },
  { id: 'practice', label: 'Practice', bn: 'অনুশীলন', icon: Dumbbell },
  { id: 'profile', label: 'Profile', bn: 'প্রোফাইল', icon: User },
];

export function TopHud({
  streak,
  totalXp,
  hearts,
  maxHearts = 5,
  relaxedMode = false,
  nextHeartMinutes = null,
  dailyXp,
  dailyGoalXp,
  onTapHearts,
  onTapXp,
}) {
  const goalPct = Math.min(100, Math.round((dailyXp / Math.max(1, dailyGoalXp)) * 100));

  return (
    <header className="safe-top sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95">
      <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-2xs">
            <BookOpen className="h-4 w-4" />
          </span>
          <span className="text-sm font-black tracking-tight text-slate-900 dark:text-white">
            VocabPath
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Streak */}
          <div
            title={`${streak} day streak`}
            className="flex items-center gap-1 text-sm font-black text-orange-500"
          >
            <Flame className="h-5 w-5 fill-current" />
            <span>{streak}</span>
          </div>

          {/* XP + Daily Goal mini bar */}
          <button
            type="button"
            onClick={onTapXp}
            title={`Today: ${dailyXp}/${dailyGoalXp} XP (${goalPct}%)`}
            aria-label={`Total XP ${totalXp}, today ${dailyXp} of ${dailyGoalXp}`}
            className="flex flex-col items-end rounded-xl bg-amber-50 px-2.5 py-1 text-xs font-black text-amber-600 dark:bg-amber-950/60 dark:text-amber-300"
          >
            <span className="flex items-center gap-1 leading-none">
              <Zap className="h-3.5 w-3.5 fill-current" />
              <span>{totalXp}</span>
            </span>
            <span className="mt-1 h-1 w-10 overflow-hidden rounded-full bg-amber-200/80 dark:bg-amber-900">
              <span
                className="block h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${goalPct}%` }}
              />
            </span>
          </button>

          {/* Hearts / Relaxed Mode */}
          <button
            type="button"
            onClick={onTapHearts}
            title={
              relaxedMode
                ? 'Relaxed Mode: Unlimited Hearts'
                : hearts < maxHearts
                  ? `Next heart in ~${nextHeartMinutes || 30}m · Tap to refill`
                  : 'Hearts full'
            }
            aria-label={relaxedMode ? 'Unlimited hearts' : `${hearts} of ${maxHearts} hearts`}
            className="flex items-center gap-1 text-sm font-black text-rose-500"
          >
            <Heart className="h-5 w-5 fill-current" />
            {relaxedMode ? (
              <InfinityIcon className="h-4 w-4" />
            ) : (
              <span className="flex items-baseline gap-0.5">
                <span>{hearts}/{maxHearts}</span>
                {nextHeartMinutes && (
                  <span className="text-[10px] font-bold text-rose-400">+{nextHeartMinutes}m</span>
                )}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}

export function BottomNav({ activeTab, setActiveTab, dueCount, weakCount, uiLang = 'en' }) {
  const badgeCount = dueCount > 0 ? dueCount : weakCount;

  return (
    <nav
      aria-label="Primary navigation"
      className="safe-bottom fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95"
    >
      <div className="mx-auto grid max-w-lg grid-cols-4 px-2 py-1.5">
        {TABS.map(({ id, label, bn, icon: Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              aria-current={active ? 'page' : undefined}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 transition active:scale-95 ${
                active
                  ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400'
                  : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <div className="relative">
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.5]' : ''}`} />
                {id === 'practice' && badgeCount > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-black text-white">
                    {badgeCount > 99 ? '99+' : badgeCount}
                  </span>
                )}
              </div>
              <span className="text-[11px] font-extrabold">{uiLang === 'bn' ? bn : label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
