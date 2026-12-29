/**
 * Versioned backup serialization & strict runtime validation for VocabPath localStorage state.
 */

const VALID_MASTERY = new Set(['new', 'learning', 'familiar', 'mastered']);

function isPlainObject(val) {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function clampFiniteInt(val, min, max) {
  if (typeof val !== 'number' || !Number.isFinite(val)) return null;
  return Math.min(max, Math.max(min, Math.round(val)));
}

export function buildBackupPayload(state) {
  return {
    schemaVersion: 2,
    app: 'VocabPath',
    exportedAt: new Date().toISOString(),
    masteryData: state.masteryData || {},
    reviewData: state.reviewData || {},
    difficultIds: Array.isArray(state.difficultIds) ? state.difficultIds : [],
    wordNotes: state.wordNotes || {},
    readStoryIds: Array.isArray(state.readStoryIds) ? state.readStoryIds : [],
    stageProgress: state.stageProgress || {},
    unlockedUnitIds: Array.isArray(state.unlockedUnitIds) ? state.unlockedUnitIds : [],
    bossPassedUnitIds: Array.isArray(state.bossPassedUnitIds) ? state.bossPassedUnitIds : [],
    totalXp: state.totalXp || 0,
    dailyGoalXp: state.dailyGoalXp || 50,
    dailyHistory: state.dailyHistory || {},
    hearts: state.hearts ?? 5,
    streak: state.streak || 0,
    streakFreezes: state.streakFreezes ?? 1,
    lastStudyDate: state.lastStudyDate || '',
    blitzBest: state.blitzBest || 0,
    preferences: {
      darkMode: Boolean(state.darkMode),
      ttsLang: state.ttsLang || 'en-US',
      soundEnabled: state.soundEnabled !== false,
      paperMode: state.paperMode || 'sepia',
      fontSize: state.fontSize || 'md',
      inlineGlosses: state.inlineGlosses !== false,
      freeExplore: Boolean(state.freeExplore),
      relaxedMode: Boolean(state.relaxedMode),
      uiLang: state.uiLang || 'en',
      learningGoal: state.learningGoal || 'general',
      reminderEnabled: Boolean(state.reminderEnabled),
      reminderTime: state.reminderTime || '20:00',
    },
  };
}

/**
 * Validate and sanitize a parsed backup JSON object.
 * Throws a human-readable Error if the file is not a valid VocabPath backup.
 */
export function parseAndValidateBackup(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('File is not valid JSON.');
  }

  if (!isPlainObject(parsed)) {
    throw new Error('Backup must be a JSON object.');
  }

  const recognizedKeys = [
    'masteryData',
    'reviewData',
    'stageProgress',
    'totalXp',
    'difficultIds',
    'streak',
  ];
  if (!recognizedKeys.some((k) => k in parsed)) {
    throw new Error('This JSON file does not look like a VocabPath backup.');
  }

  const out = {};

  if (isPlainObject(parsed.masteryData)) {
    const clean = {};
    for (const [k, v] of Object.entries(parsed.masteryData)) {
      if (typeof k === 'string' && VALID_MASTERY.has(v)) clean[k] = v;
    }
    out.masteryData = clean;
  }

  if (isPlainObject(parsed.reviewData)) {
    const clean = {};
    for (const [k, rec] of Object.entries(parsed.reviewData)) {
      if (
        typeof k === 'string' &&
        isPlainObject(rec) &&
        typeof rec.next === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(rec.next)
      ) {
        clean[k] = {
          last: typeof rec.last === 'string' ? rec.last : rec.next,
          next: rec.next,
          interval: clampFiniteInt(rec.interval, 1, 365) ?? 1,
          reps: clampFiniteInt(rec.reps, 0, 10000) ?? 1,
        };
      }
    }
    out.reviewData = clean;
  }

  if (Array.isArray(parsed.difficultIds)) {
    out.difficultIds = parsed.difficultIds.filter((x) => typeof x === 'string' && x.trim());
  }

  if (isPlainObject(parsed.wordNotes)) {
    const clean = {};
    for (const [k, v] of Object.entries(parsed.wordNotes)) {
      if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
        clean[k] = v.trim().slice(0, 240);
      }
    }
    out.wordNotes = clean;
  }

  if (Array.isArray(parsed.readStoryIds)) {
    out.readStoryIds = parsed.readStoryIds.filter((x) => typeof x === 'number' && Number.isFinite(x));
  }

  if (isPlainObject(parsed.stageProgress)) {
    const clean = {};
    for (const [k, rec] of Object.entries(parsed.stageProgress)) {
      if (isPlainObject(rec)) clean[k] = rec;
    }
    out.stageProgress = clean;
  }

  if (Array.isArray(parsed.unlockedUnitIds)) {
    out.unlockedUnitIds = parsed.unlockedUnitIds.filter((x) => typeof x === 'string');
  }

  if (Array.isArray(parsed.bossPassedUnitIds)) {
    out.bossPassedUnitIds = parsed.bossPassedUnitIds.filter((x) => typeof x === 'string');
  }

  if (isPlainObject(parsed.dailyHistory)) {
    const clean = {};
    for (const [k, v] of Object.entries(parsed.dailyHistory)) {
      const xp = clampFiniteInt(v, 0, 100000);
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && xp !== null) clean[k] = xp;
    }
    out.dailyHistory = clean;
  }

  const totalXp = clampFiniteInt(parsed.totalXp, 0, 10000000);
  if (totalXp !== null) out.totalXp = totalXp;

  const dailyGoalXp = clampFiniteInt(parsed.dailyGoalXp, 10, 1000);
  if (dailyGoalXp !== null) out.dailyGoalXp = dailyGoalXp;

  const hearts = clampFiniteInt(parsed.hearts, 0, 5);
  if (hearts !== null) out.hearts = hearts;

  const streak = clampFiniteInt(parsed.streak, 0, 10000);
  if (streak !== null) out.streak = streak;

  const streakFreezes = clampFiniteInt(parsed.streakFreezes, 0, 3);
  if (streakFreezes !== null) out.streakFreezes = streakFreezes;

  const blitzBest = clampFiniteInt(parsed.blitzBest, 0, 500);
  if (blitzBest !== null) out.blitzBest = blitzBest;

  if (typeof parsed.lastStudyDate === 'string') {
    if (parsed.lastStudyDate === '' || /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastStudyDate)) {
      out.lastStudyDate = parsed.lastStudyDate;
    }
  }

  if (isPlainObject(parsed.preferences)) {
    out.preferences = parsed.preferences;
  }

  return out;
}
