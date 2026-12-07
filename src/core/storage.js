// Client-side localStorage persistence for Japa progress, daily rounds, streaks, and preferences.
// Zero telemetry, zero external network requests.

const STORAGE_KEY = 'sacredspace_ar_sadhana_v1';

const DEFAULT_STATE = {
  currentBead: 0, // 0..107 physical index; 0 before first mantra, or tracks current bead
  mantrasInRound: 0, // 0..108
  direction: 1, // 1 = forward (0->107), -1 = reverse (107->0) after Sumeru inversion
  todayRounds: 0,
  targetRounds: 16,
  lifetimeMantras: 0,
  lifetimeRounds: 0,
  streakDays: 0,
  lastActiveDate: null, // YYYY-MM-DD in local time
  tanpuraEnabled: false,
  soundEnabled: true,
};

export function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getPreviousDateKey(date = new Date()) {
  const prev = new Date(date.getTime());
  prev.setDate(prev.getDate() - 1);
  return getLocalDateKey(prev);
}

export function loadSadhanaState(storage = typeof localStorage !== 'undefined' ? localStorage : null, now = new Date()) {
  const state = { ...DEFAULT_STATE };
  if (!storage) return state;

  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      Object.assign(state, parsed);
    }
  } catch {
    // Ignore corrupted storage and reset cleanly
  }

  const today = getLocalDateKey(now);
  const yesterday = getPreviousDateKey(now);

  if (state.lastActiveDate && state.lastActiveDate !== today) {
    // New day: reset todayRounds, check streak continuity
    state.todayRounds = 0;
    if (state.lastActiveDate !== yesterday && state.streakDays > 0) {
      state.streakDays = 0;
    }
  }

  return state;
}

export function saveSadhanaState(state, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage quota or private browsing restriction
  }
}

function updateDailyActivity(state, now = new Date()) {
  const today = getLocalDateKey(now);
  const yesterday = getPreviousDateKey(now);

  if (state.lastActiveDate === today) {
    if (state.streakDays === 0) state.streakDays = 1;
    return;
  }

  state.todayRounds = 0;
  if (state.lastActiveDate === yesterday) {
    state.streakDays = (state.streakDays || 0) + 1;
  } else {
    state.streakDays = 1;
  }
  state.lastActiveDate = today;
}

export function recordMantraInState(state, now = new Date()) {
  updateDailyActivity(state, now);
  state.lifetimeMantras += 1;
}

export function recordRoundCompleteInState(state, now = new Date()) {
  updateDailyActivity(state, now);
  state.todayRounds += 1;
  state.lifetimeRounds += 1;
}
