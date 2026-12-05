/**
 * Difficulty-tiered + Thematic Unit builder, stage progression, XP, and cross-lesson echo helpers.
 * Never exposes internal PDF codes (VT-XXX); uses clean curriculum labels ("Lesson 1", etc.).
 */

export const CORE_STAGES = [
  { id: 'story', label: 'Story Immersion', shortLabel: 'Read', xp: 15, desc: 'Read the Bengali story & tap words' },
  { id: 'match', label: 'Word Match', shortLabel: 'Match', xp: 20, desc: 'Match English words to Bangla meanings' },
  { id: 'cloze', label: 'Story Cloze', shortLabel: 'Cloze', xp: 25, desc: 'Fill missing English words in story sentences' },
  { id: 'spell', label: 'Listen & Spell', shortLabel: 'Spell', xp: 30, desc: 'Hear audio + Bangla hint and type the word' },
];

export const LEGENDARY_STAGE = {
  id: 'legendary',
  label: 'Gold Crown',
  shortLabel: 'Crown',
  xp: 50,
  hearts: 3,
  desc: '3-Heart timed/mixed mastery challenge',
};

export const DIFFICULTY_TIERS = [
  { id: 'Foundation', title: 'Section 1 · Foundation', subtitle: 'Everyday & high-frequency vocabulary' },
  { id: 'Intermediate', title: 'Section 2 · Intermediate', subtitle: 'Academic, news & descriptive vocabulary' },
  { id: 'Upper-Intermediate', title: 'Section 3 · Upper-Intermediate', subtitle: 'Nuanced expression & analytical terms' },
  { id: 'Mastery', title: 'Section 4 · Mastery', subtitle: 'Advanced GRE & literary vocabulary' },
];

export const THEME_CONFIG = [
  {
    theme: 'Everyday Stories',
    badge: 'Everyday',
    gradient: 'from-teal-600 to-emerald-600',
    accentBg: 'bg-teal-600',
    accentRing: 'ring-teal-200 dark:ring-teal-900',
  },
  {
    theme: 'Nature & Climate',
    badge: 'Earth & Wildlife',
    gradient: 'from-emerald-600 to-green-600',
    accentBg: 'bg-emerald-600',
    accentRing: 'ring-emerald-200 dark:ring-emerald-900',
  },
  {
    theme: 'Society & Daily Life',
    badge: 'People & Life',
    gradient: 'from-sky-600 to-cyan-600',
    accentBg: 'bg-sky-600',
    accentRing: 'ring-sky-200 dark:ring-sky-900',
  },
  {
    theme: 'Culture & Sports',
    badge: 'Culture',
    gradient: 'from-amber-600 to-orange-500',
    accentBg: 'bg-amber-500',
    accentRing: 'ring-amber-200 dark:ring-amber-900',
  },
  {
    theme: 'Health & Medicine',
    badge: 'Wellness',
    gradient: 'from-rose-600 to-pink-600',
    accentBg: 'bg-rose-600',
    accentRing: 'ring-rose-200 dark:ring-rose-900',
  },
  {
    theme: 'Politics & Economy',
    badge: 'World & Markets',
    gradient: 'from-indigo-600 to-blue-600',
    accentBg: 'bg-indigo-600',
    accentRing: 'ring-indigo-200 dark:ring-indigo-900',
  },
  {
    theme: 'Law & Justice',
    badge: 'Order & Rights',
    gradient: 'from-purple-600 to-fuchsia-600',
    accentBg: 'bg-purple-600',
    accentRing: 'ring-purple-200 dark:ring-purple-900',
  },
  {
    theme: 'Science & Tech',
    badge: 'Innovation',
    gradient: 'from-cyan-600 to-blue-600',
    accentBg: 'bg-cyan-600',
    accentRing: 'ring-cyan-200 dark:ring-cyan-900',
  },
  {
    theme: 'History & Geopolitics',
    badge: 'Civilizations',
    gradient: 'from-orange-600 to-red-600',
    accentBg: 'bg-orange-600',
    accentRing: 'ring-orange-200 dark:ring-orange-900',
  },
];

export function getThemeStyle(theme) {
  return THEME_CONFIG.find((t) => t.theme === theme) || THEME_CONFIG[0];
}

/**
 * Group non-duplicate lessons into Difficulty Tiers (Foundation -> Mastery),
 * then by Thematic Units (~7-9 lessons per unit) ordered easiest-first within each unit.
 */
export function buildUnits(lessons, targetPerUnit = 8) {
  const uniqueLessons = lessons
    .filter((l) => !l.duplicateOf)
    .sort((a, b) => (b.easeScore || 3) - (a.easeScore || 3) || a.id - b.id);

  const units = [];
  let unitNum = 1;

  for (const tier of DIFFICULTY_TIERS) {
    const tierLessons = uniqueLessons.filter((l) => (l.difficulty || 'Intermediate') === tier.id);
    if (tierLessons.length === 0) continue;

    // Group inside tier by theme, keeping order of easiest average theme first
    const byTheme = new Map();
    for (const cfg of THEME_CONFIG) byTheme.set(cfg.theme, []);
    for (const l of tierLessons) {
      const bucket = byTheme.get(l.theme) || byTheme.get('Everyday Stories');
      bucket.push(l);
    }

    // Order themes by their easiest lesson's easeScore descending
    const orderedThemes = THEME_CONFIG
      .map((cfg) => ({ cfg, items: byTheme.get(cfg.theme) || [] }))
      .filter((g) => g.items.length > 0)
      .sort((a, b) => (b.items[0]?.easeScore || 0) - (a.items[0]?.easeScore || 0));

    for (const { cfg, items } of orderedThemes) {
      const numParts = Math.max(1, Math.round(items.length / targetPerUnit));
      const chunkSize = Math.ceil(items.length / numParts);

      for (let i = 0; i < items.length; i += chunkSize) {
        const slice = items.slice(i, i + chunkSize);
        const partIdx = Math.floor(i / chunkSize) + 1;
        units.push({
          id: `unit-${unitNum}`,
          number: unitNum,
          tier: tier.id,
          tierTitle: tier.title,
          tierSubtitle: tier.subtitle,
          theme: cfg.theme,
          title: numParts > 1 ? `${cfg.theme} · Part ${partIdx}` : cfg.theme,
          badge: cfg.badge,
          style: cfg,
          lessons: slice,
        });
        unitNum++;
      }
    }
  }

  return units;
}

export function getLessonStageProgress(lessonId, stageProgress = {}) {
  const rec = stageProgress[lessonId] || {};
  const completedCore = CORE_STAGES.filter((s) => Boolean(rec[s.id])).length;
  const isComplete = completedCore === CORE_STAGES.length;
  const isLegendary = Boolean(rec.legendary);
  const nextStage =
    CORE_STAGES.find((s) => !rec[s.id]) || (isLegendary ? null : LEGENDARY_STAGE);

  return {
    record: rec,
    completedCore,
    totalCore: CORE_STAGES.length,
    isComplete,
    isLegendary,
    nextStage,
  };
}

export function isUnitUnlocked(unitIndex, units, stageProgress, unlockedUnitIds, freeExplore) {
  if (freeExplore || unitIndex === 0) return true;
  const unit = units[unitIndex];
  if (!unit) return false;
  if (unlockedUnitIds.includes(unit.id)) return true;

  const prevUnit = units[unitIndex - 1];
  if (!prevUnit) return true;
  return prevUnit.lessons.every((l) => getLessonStageProgress(l.id, stageProgress).isComplete);
}

export function isLessonUnlocked(lessonIdxInUnit, unit, unitUnlocked, stageProgress, freeExplore) {
  if (freeExplore) return true;
  if (!unitUnlocked) return false;
  if (lessonIdxInUnit === 0) return true;
  const prevLesson = unit.lessons[lessonIdxInUnit - 1];
  return prevLesson ? getLessonStageProgress(prevLesson.id, stageProgress).isComplete : true;
}

export function findActivePathTarget(units, stageProgress, unlockedUnitIds, freeExplore) {
  for (let ui = 0; ui < units.length; ui++) {
    const unit = units[ui];
    const uUnlocked = isUnitUnlocked(ui, units, stageProgress, unlockedUnitIds, freeExplore);
    if (!uUnlocked) continue;
    for (let li = 0; li < unit.lessons.length; li++) {
      const lesson = unit.lessons[li];
      const prog = getLessonStageProgress(lesson.id, stageProgress);
      if (!prog.isComplete) {
        return { unitId: unit.id, lessonId: lesson.id, stageId: prog.nextStage?.id || 'story' };
      }
    }
  }
  const lastUnit = units[units.length - 1];
  const lastLesson = lastUnit?.lessons[lastUnit.lessons.length - 1];
  return lastLesson
    ? { unitId: lastUnit.id, lessonId: lastLesson.id, stageId: 'legendary' }
    : null;
}

/**
 * Map lowercase word -> list of { lessonId, lessonLabel, title } for Echo badges.
 */
export function buildWordEchoMap(lessons) {
  const map = new Map();
  for (const l of lessons) {
    if (l.duplicateOf) continue;
    for (const s of l.stories) {
      for (const v of s.vocab) {
        const key = v.word.trim().toLowerCase();
        if (!key) continue;
        if (!map.has(key)) map.set(key, []);
        const list = map.get(key);
        if (!list.some((item) => item.lessonId === l.id)) {
          list.push({
            lessonId: l.id,
            lessonLabel: l.label || `Lesson ${l.lessonNumber || l.id}`,
            title: l.title,
          });
        }
      }
    }
  }
  return map;
}

export function computeDailyQuests(dailyStats, dailyGoalXp) {
  const xp = dailyStats?.xp || 0;
  const stages = dailyStats?.stages || 0;
  const bestCombo = dailyStats?.bestCombo || 0;

  return [
    {
      id: 'quest-xp',
      title: `Earn ${dailyGoalXp} XP today`,
      current: Math.min(xp, dailyGoalXp),
      target: dailyGoalXp,
      done: xp >= dailyGoalXp,
    },
    {
      id: 'quest-stages',
      title: 'Complete 2 lesson stages',
      current: Math.min(stages, 2),
      target: 2,
      done: stages >= 2,
    },
    {
      id: 'quest-combo',
      title: 'Reach a 5-answer combo',
      current: Math.min(bestCombo, 5),
      target: 5,
      done: bestCombo >= 5,
    },
  ];
}

export function getLearnerRank(totalXp) {
  if (totalXp >= 3000) return { title: 'Grandmaster', tier: 'Diamond' };
  if (totalXp >= 1500) return { title: 'Lexicon Architect', tier: 'Emerald' };
  if (totalXp >= 600) return { title: 'Story Scholar', tier: 'Gold' };
  if (totalXp >= 200) return { title: 'Word Explorer', tier: 'Silver' };
  return { title: 'Apprentice', tier: 'Bronze' };
}
