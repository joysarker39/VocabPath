import { useMemo, useState } from 'react';
import { BookOpen, Sparkles, Target, ArrowRight, CheckCircle2, GraduationCap, Compass } from 'lucide-react';
import { buildDistinctOptions } from '../utils/drillBuilder';

const GOALS = [
  { id: 'bcs', emoji: '🏛️', title: 'BCS & Bank Job Prep', bn: 'বিসিএস ও ব্যাংক প্রস্তুতি', desc: 'High-yield exam vocabulary & daily drills' },
  { id: 'ielts', emoji: '🎓', title: 'IELTS / GRE / Higher Study', bn: 'আইইএলটিএস ও জিআরই', desc: 'Academic & nuanced upper-level words' },
  { id: 'general', emoji: '💬', title: 'Fluent Everyday Reading', bn: 'দৈনন্দিন ইংরেজি দক্ষতা', desc: 'Read English news & stories effortlessly' },
];

const PACES = [
  { xp: 30, label: 'Casual', bn: 'হালকা', time: '~3 min / day' },
  { xp: 50, label: 'Regular', bn: 'নিয়মিত', time: '~5 min / day' },
  { xp: 100, label: 'Serious', bn: 'গভীর অনুশীলন', time: '~10 min / day' },
];

export default function OnboardingModal({ uniqueWords = [], initialLang = 'en', onComplete, onSkip }) {
  const [step, setStep] = useState(0); // 0: goal+lang, 1: pace, 2: quick placement
  const [goal, setGoal] = useState('general');
  const [goalXp, setGoalXp] = useState(50);
  const [lang, setLang] = useState(initialLang);

  // Build 4 quick calibration questions across the dataset (early -> advanced)
  const placementItems = useMemo(() => {
    const valid = uniqueWords.filter((w) => w.meaningBn && w.meaningBn.trim());
    if (valid.length < 20) return [];
    const indices = [
      Math.floor(valid.length * 0.08),
      Math.floor(valid.length * 0.35),
      Math.floor(valid.length * 0.65),
      Math.floor(valid.length * 0.88),
    ];
    const meaningsPool = valid.map((w) => w.meaningBn);
    return indices.map((idx, qIdx) => {
      const target = valid[idx];
      return {
        key: `${target.id}-${qIdx}`,
        word: target.word,
        pron: target.pronunciationBn,
        answer: target.meaningBn,
        options: buildDistinctOptions(target.meaningBn, meaningsPool, 4),
      };
    });
  }, [uniqueWords]);

  const [qIdx, setQIdx] = useState(0);
  const [score, setScore] = useState(0);

  const finishPlacement = (finalScore) => {
    const placedTier =
      finalScore >= 4
        ? 'Upper-Intermediate'
        : finalScore >= 3
          ? 'Intermediate'
          : 'Foundation';
    onComplete({ goal, goalXp, lang, placedTier });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to VocabPath"
      className="safe-top safe-bottom fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
    >
      <div className="vp-pop max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header & Progress Dots */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500 text-white">
              <BookOpen className="h-4 w-4" />
            </span>
            <span className="text-sm font-black text-slate-900 dark:text-white">VocabPath</span>
          </div>
          <div className="flex items-center gap-1.5">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={`h-2 rounded-full transition-all ${
                  i === step ? 'w-6 bg-emerald-500' : i < step ? 'w-2 bg-emerald-300' : 'w-2 bg-slate-200 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="text-xs font-bold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            Skip
          </button>
        </div>

        {step === 0 && (
          <div className="mt-5 space-y-4">
            <div>
              <div className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-extrabold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Sparkles className="h-3 w-3" /> বাংলা গল্পে ইংরেজি শব্দভাণ্ডার
              </div>
              <h1 className="mt-2 text-xl font-black tracking-tight text-slate-900 dark:text-white">
                {lang === 'bn' ? 'আপনার শেখার লক্ষ্য কী?' : 'What brings you to VocabPath?'}
              </h1>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {lang === 'bn'
                  ? 'মজার বাংলা গল্পের ভেতরেই ৩,৭০০+ ইংরেজি শব্দ শিখুন, শুনুন ও মনে রাখুন।'
                  : 'Learn 3,700+ English words naturally inside short Bengali stories with audio & smart review.'}
              </p>
            </div>

            {/* UI Language Toggle */}
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
              <span className="text-xs font-extrabold text-slate-600 dark:text-slate-300">
                App Language · ভাষা
              </span>
              <div className="inline-flex rounded-xl bg-white p-0.5 shadow-2xs dark:bg-slate-900">
                {[
                  { id: 'en', label: 'English' },
                  { id: 'bn', label: 'বাংলা' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLang(opt.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-extrabold transition ${
                      lang === opt.id
                        ? 'bg-emerald-500 text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {GOALS.map((g) => {
                const active = goal === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGoal(g.id)}
                    className={`flex w-full items-center gap-3 rounded-2xl border-2 p-3.5 text-left transition ${
                      active
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <span className="text-2xl">{g.emoji}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-black text-slate-900 dark:text-white">
                        {lang === 'bn' ? g.bn : g.title}
                      </div>
                      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {g.desc}
                      </div>
                    </div>
                    {active && <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-500" />}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setStep(1)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 py-3.5 text-sm font-black text-white active:translate-y-[2px]"
            >
              <span>{lang === 'bn' ? 'পরবর্তী' : 'Continue'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}

        {step === 1 && (
          <div className="mt-5 space-y-4">
            <div>
              <div className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                <Target className="h-3 w-3" /> Daily Habit
              </div>
              <h2 className="mt-2 text-xl font-black text-slate-900 dark:text-white">
                {lang === 'bn' ? 'প্রতিদিনের লক্ষ্য ঠিক করুন' : 'Pick your daily learning pace'}
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {lang === 'bn'
                  ? 'ছোট লক্ষ্য ধরে প্রতিদিন অনুশীলন করাই শব্দ মনে রাখার সেরা উপায়।'
                  : 'Small, steady daily sessions build lasting vocabulary. You can change this anytime.'}
              </p>
            </div>

            <div className="space-y-2">
              {PACES.map((p) => {
                const active = goalXp === p.xp;
                return (
                  <button
                    key={p.xp}
                    type="button"
                    onClick={() => setGoalXp(p.xp)}
                    className={`flex w-full items-center justify-between rounded-2xl border-2 px-4 py-3.5 text-left transition ${
                      active
                        ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/40'
                        : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-black text-slate-900 dark:text-white">
                        {lang === 'bn' ? p.bn : p.label} · {p.xp} XP
                      </div>
                      <div className="text-xs font-medium text-slate-500">{p.time}</div>
                    </div>
                    {active && <CheckCircle2 className="h-5 w-5 text-emerald-500" />}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 pt-1">
              {placementItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-700 bg-emerald-500 py-3.5 text-sm font-black text-white active:translate-y-[2px]"
                >
                  <GraduationCap className="h-4 w-4" />
                  <span>
                    {lang === 'bn' ? '৪-শব্দের লেভেল যাচাই (২০ সেকেন্ড)' : 'Quick 4-Word Level Check (20s)'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onComplete({ goal, goalXp, lang, placedTier: 'Foundation' })}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-3 text-xs font-extrabold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Compass className="h-4 w-4 text-emerald-600" />
                <span>{lang === 'bn' ? 'একদম শুরু (Lesson 1) থেকে শুরু করুন' : 'Start Fresh from Lesson 1'}</span>
              </button>
            </div>
          </div>
        )}

        {step === 2 && placementItems[qIdx] && (
          <div className="mt-5 space-y-4">
            <div className="flex items-center justify-between text-xs font-extrabold text-slate-500">
              <span>Quick Placement Check</span>
              <span>
                {qIdx + 1} / {placementItems.length}
              </span>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-center dark:border-slate-800 dark:bg-slate-800/60">
              <div className="text-2xl font-black text-slate-900 dark:text-white">
                {placementItems[qIdx].word}
              </div>
              {placementItems[qIdx].pron && placementItems[qIdx].pron !== '—' && (
                <div className="mt-0.5 text-xs font-semibold text-slate-500">
                  ({placementItems[qIdx].pron})
                </div>
              )}
            </div>

            <div className="grid gap-2">
              {placementItems[qIdx].options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    const correct = opt === placementItems[qIdx].answer;
                    const nextScore = score + (correct ? 1 : 0);
                    if (qIdx + 1 < placementItems.length) {
                      setScore(nextScore);
                      setQIdx((i) => i + 1);
                    } else {
                      finishPlacement(nextScore);
                    }
                  }}
                  className="min-h-[46px] w-full rounded-xl border-2 border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-bold text-slate-800 transition hover:border-emerald-400 hover:bg-emerald-50/40 active:scale-[0.99] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                >
                  {opt}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => onComplete({ goal, goalXp, lang, placedTier: 'Foundation' })}
              className="w-full text-center text-xs font-bold text-slate-400 underline hover:text-slate-600"
            >
              Skip check &amp; start at Foundation
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
