import React, { createContext, useContext, useReducer, useEffect, useCallback, useMemo, useState, useRef } from 'react';
import { AppState } from 'react-native';
import { LightSensor } from 'expo-sensors';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { storage } from './storage';
import { processXPGain, getRankForLevel, getStatLevel } from '../utils/leveling';
import { generateDailyQuests, shouldResetQuests, getTodayString } from '../utils/quests';
import { matchedMilestone } from '../components/StreakMilestoneOverlay';
import SoundManager from '../utils/SoundManager';
import { showNavigationAlert } from '../utils/navigationAlerts';
import {
  DEFAULT_THEME_LOWER_LUX,
  DEFAULT_THEME_UPPER_LUX,
  normalizeLuxThresholds,
  clampLowerLux,
  clampUpperLux,
  resolveAutoThemeTarget,
} from '../utils/themeThresholds';
import {
  migrateDatabase,
  migrateHistoryFromMMKV,
  getWorkoutHistory,
  getWorkoutHistoryCount,
  insertWorkoutHistoryEntry,
  getWeightHistory,
  upsertWeightHistoryEntry,
  getMeasurementHistory,
  upsertMeasurementHistoryEntry,
} from '../db';

const STORAGE_KEY = '@solo_leveling_gym';
const BACKUP_KEY  = '@solo_leveling_gym_backup';
const CURRENT_SCHEMA_VERSION = 6;
const HISTORY_PAGE_SIZE = 50;

const LUX_DEBOUNCE_MS = 1000;

/**
 * Migrate persisted state from older schema versions to current.
 * Each numbered block runs exactly once when the user's stored version is behind.
 */
export function migrateState(raw) {
  const state = { ...raw };
  let version = state.schemaVersion || 0;

  // v0 → v1: ensure array fields and settings object exist
  if (version < 1) {
    state.weightHistory      = state.weightHistory      || [];
    state.measurementsHistory = state.measurementsHistory || [];
    state.settings = state.settings || { animationsEnabled: true, bgmEnabled: true, hapticsEnabled: true };
    state.schemaVersion = 1;
    version = 1;
  }

  // v1 → v2: add weightUnit to settings
  if (version < 2) {
    state.settings = {
      ...state.settings,
      weightUnit: state.settings.weightUnit || 'kg',
    };
    state.schemaVersion = 2;
    version = 2;
  }

  // v2 → v3: add notificationsEnabled to settings
  if (version < 3) {
    state.settings = {
      ...state.settings,
      notificationsEnabled: state.settings.notificationsEnabled ?? true,
    };
    state.schemaVersion = 3;
    version = 3;
  }

  // v3 → v4: add geofenceEnabled + gymLocation and shapeMode to settings.
  // Geofence and corners shipped in the same schema bump, so they share one
  // migration block — a second `version < 4` block would be dead code.
  if (version < 4) {
    state.settings = {
      ...state.settings,
      geofenceEnabled: state.settings.geofenceEnabled ?? true,
      shapeMode: state.settings.shapeMode ?? 'rounded',
    };
    state.gymLocation = state.gymLocation ?? null;
    state.schemaVersion = 4;
    version = 4;
  }

  // v4 → v5: add themeMode ('dark' | 'light') to settings.
  if (version < 5) {
    state.settings = {
      ...state.settings,
      themeMode: state.settings.themeMode ?? 'dark',
    };
    state.schemaVersion = 5;
    version = 5;
  }

  // v5 → v6: add configurable auto-theme lux thresholds to settings.
  if (version < 6) {
    const normalizedLux = normalizeLuxThresholds(
      state.settings.themeLowerLux,
      state.settings.themeUpperLux
    );
    state.settings = {
      ...state.settings,
      themeLowerLux: normalizedLux.lower,
      themeUpperLux: normalizedLux.upper,
    };
    state.schemaVersion = 6;
    version = 6;
  }

  return state;
}

const PlayerContext = createContext(null);

const DEFAULT_STATS = {
  STR: 0,
  VIT: 0,
  AGI: 0,
  END: 0,
  INT: 0,
  PER: 0,
};

const initialState = {
  // Player
  playerName: 'Hunter',
  level: 1,
  xp: 0,
  rank: 'E',
  stats: { ...DEFAULT_STATS },
  totalWorkouts: 0,
  currentStreak: 0,
  bestStreak: 0,
  lastWorkoutDate: null,

  // Daily Quests
  dailyQuests: [],
  lastQuestDate: null,

  // Active Workout
  activeWorkout: null,

  // Gym geofencing (set via "Set my gym")
  // { latitude, longitude, radius } or null when unset
  gymLocation: null,

  // History (stored in op-sqlite)
  workoutHistory: [],
  totalWorkoutHistoryCount: 0,
  weightHistory: [],    // [{ date: 'YYYY-MM-DD', weight: number, unit: 'kg' }]
  measurementsHistory: [], // [{ date: 'YYYY-MM-DD', bicep?: number, chest?: number, belly?: number, unit: 'cm' }]

  // UI State
  showLevelUp: false,
  levelUpData: null,
  xpToasts: [],

  // Reward overlays (gated in App.js so they queue behind LevelUp)
  workoutCompletionData: null,   // { xpEarned, duration, setsCompleted, totalSets, exerciseCount, statXPEarned }
  streakMilestoneData:   null,   // { streak, milestone }

  // Settings
  settings: {
    animationsEnabled: true,
    bgmEnabled: true,
    hapticsEnabled: true,
    weightUnit: 'kg',
    notificationsEnabled: true,
    geofenceEnabled: true,
    shapeMode: 'rounded',
    themeMode: 'dark',
    themeLowerLux: DEFAULT_THEME_LOWER_LUX,
    themeUpperLux: DEFAULT_THEME_UPPER_LUX,
  },

  // Schema version
  schemaVersion: CURRENT_SCHEMA_VERSION,

  // Loaded
  isLoaded: false,
};

const ActionTypes = {
  LOAD_STATE: 'LOAD_STATE',
  SET_PLAYER_NAME: 'SET_PLAYER_NAME',
  GAIN_XP: 'GAIN_XP',
  GAIN_STAT_XP: 'GAIN_STAT_XP',
  SET_QUESTS: 'SET_QUESTS',
  COMPLETE_QUEST: 'COMPLETE_QUEST',
  START_WORKOUT: 'START_WORKOUT',
  ADD_EXERCISE_TO_WORKOUT: 'ADD_EXERCISE_TO_WORKOUT',
  REMOVE_EXERCISE_FROM_WORKOUT: 'REMOVE_EXERCISE_FROM_WORKOUT',
  MOVE_EXERCISE_IN_WORKOUT: 'MOVE_EXERCISE_IN_WORKOUT',
  COMPLETE_EXERCISE_SET: 'COMPLETE_EXERCISE_SET',
  SET_EXERCISE_WEIGHT: 'SET_EXERCISE_WEIGHT',
  SET_EXERCISE_CARDIO_PARAMS: 'SET_EXERCISE_CARDIO_PARAMS',
  FINISH_WORKOUT: 'FINISH_WORKOUT',
  CANCEL_WORKOUT: 'CANCEL_WORKOUT',
  DISMISS_LEVEL_UP: 'DISMISS_LEVEL_UP',
  DISMISS_WORKOUT_COMPLETE: 'DISMISS_WORKOUT_COMPLETE',
  DISMISS_STREAK_MILESTONE: 'DISMISS_STREAK_MILESTONE',
  ADD_XP_TOAST: 'ADD_XP_TOAST',
  REMOVE_XP_TOAST: 'REMOVE_XP_TOAST',
  LOG_WEIGHT: 'LOG_WEIGHT',
  LOG_MEASUREMENT: 'LOG_MEASUREMENT',
  SET_SETTING: 'SET_SETTING',
  SET_GYM_LOCATION: 'SET_GYM_LOCATION',
  SET_HISTORY: 'SET_HISTORY',
  APPEND_WORKOUT_HISTORY: 'APPEND_WORKOUT_HISTORY',
};

export { initialState, ActionTypes };

export function buildWorkoutHistoryEntry(workout, weightUnit = 'kg') {
  const now = Date.now();
  let effectiveEndTime = now;

  // If workout has been running > 3 hours, cap the recorded duration
  const THREE_HOURS = 3 * 60 * 60 * 1000;
  if (now - workout.startTime > THREE_HOURS) {
    const isFlexOnly = workout.exercises.every(
      e => e.dungeonId === 'warmup_stretching'
    );
    const maxDuration = isFlexOnly
      ? 10 * 60 * 1000       // 10 minutes for flex
      : 2 * 60 * 60 * 1000;  // 2 hours for everything else
    effectiveEndTime = workout.startTime + maxDuration;
  }

  const today = getTodayString();
  return {
    id: `workout_${now}`,
    date: today,
    startTime: workout.startTime,
    endTime: effectiveEndTime,
    duration: effectiveEndTime - workout.startTime,
    exercises: workout.exercises.map(e => {
      const cardio = (workout.exerciseCardioParams || {})[e.id];
      return {
        id: e.id,
        name: e.name,
        completedSets: (workout.completedSets[e.id] || []).filter(Boolean).length,
        totalSets: e.sets,
        weight: (workout.exerciseWeights || {})[e.id] ?? null,
        weightUnit,
        // Treadmill / cardio params — present only when the exercise
        // uses them, so weight exercises stay clean in history.
        speed:   cardio?.speed   ?? null,
        incline: cardio?.incline ?? null,
        cardio: !!e.cardio,
      };
    }),
    xpEarned: workout.xpEarned,
    statXPEarned: workout.statXPEarned,
  };
}

export function playerReducer(state, action) {
  switch (action.type) {
    case ActionTypes.LOAD_STATE:
      return { ...state, ...action.payload, isLoaded: true };

    case ActionTypes.SET_PLAYER_NAME:
      return { ...state, playerName: action.payload };

    case ActionTypes.GAIN_XP: {
      const result = processXPGain(state.level, state.xp, action.payload.amount);
      return {
        ...state,
        level: result.newLevel,
        xp: result.newXP,
        rank: result.newRank,
        showLevelUp: result.levelsGained > 0,
        levelUpData: result.levelsGained > 0 ? {
          oldLevel: state.level,
          newLevel: result.newLevel,
          oldRank: result.oldRank,
          newRank: result.newRank,
          rankUp: result.rankUp,
        } : state.levelUpData,
      };
    }

    case ActionTypes.GAIN_STAT_XP: {
      const { stat, amount } = action.payload;
      return {
        ...state,
        stats: {
          ...state.stats,
          [stat]: (state.stats[stat] || 0) + amount,
        },
      };
    }

    case ActionTypes.SET_QUESTS:
      return {
        ...state,
        dailyQuests: action.payload.quests,
        lastQuestDate: action.payload.date,
      };

    case ActionTypes.COMPLETE_QUEST: {
      const questId = action.payload;
      const updatedQuests = state.dailyQuests.map(q =>
        q.id === questId ? { ...q, completed: true } : q
      );

      // Check if all non-bonus quests are completed
      const nonBonusQuests = updatedQuests.filter(q => !q.isBonus);
      const allCompleted = nonBonusQuests.every(q => q.completed);

      // Auto-complete bonus quest if all others are done
      const finalQuests = allCompleted
        ? updatedQuests.map(q => q.isBonus ? { ...q, completed: true } : q)
        : updatedQuests;

      return {
        ...state,
        dailyQuests: finalQuests,
      };
    }

    case ActionTypes.START_WORKOUT:
      return {
        ...state,
        activeWorkout: {
          exercises: action.payload.exercises,
          startTime: Date.now(),
          completedSets: {},
          exerciseWeights: {},   // { [exerciseId]: number | null }
          exerciseCardioParams: {}, // { [exerciseId]: { speed: number|null, incline: number|null } }
          xpEarned: 0,
          statXPEarned: {},
        },
      };

    case ActionTypes.SET_EXERCISE_WEIGHT: {
      const { exerciseId, weight } = action.payload;
      const workout = state.activeWorkout;
      if (!workout) return state;
      return {
        ...state,
        activeWorkout: {
          ...workout,
          exerciseWeights: {
            ...workout.exerciseWeights,
            [exerciseId]: weight,
          },
        },
      };
    }

    case ActionTypes.SET_EXERCISE_CARDIO_PARAMS: {
      const { exerciseId, speed, incline } = action.payload;
      const workout = state.activeWorkout;
      if (!workout) return state;
      const prev = (workout.exerciseCardioParams || {})[exerciseId] || {};
      return {
        ...state,
        activeWorkout: {
          ...workout,
          exerciseCardioParams: {
            ...(workout.exerciseCardioParams || {}),
            [exerciseId]: {
              // Allow partial updates (just speed OR just incline) without
              // clobbering the other field.
              speed:   speed   !== undefined ? speed   : (prev.speed   ?? null),
              incline: incline !== undefined ? incline : (prev.incline ?? null),
            },
          },
        },
      };
    }

    case ActionTypes.ADD_EXERCISE_TO_WORKOUT: {
      const workout = state.activeWorkout;
      if (!workout) return state;
      // Prevent duplicates
      if (workout.exercises.some(e => e.id === action.payload.id)) return state;
      return {
        ...state,
        activeWorkout: {
          ...workout,
          exercises: [...workout.exercises, action.payload],
        },
      };
    }

    case ActionTypes.REMOVE_EXERCISE_FROM_WORKOUT: {
      const workout = state.activeWorkout;
      if (!workout) return state;
      return {
        ...state,
        activeWorkout: {
          ...workout,
          exercises: workout.exercises.filter(e => e.id !== action.payload),
        },
      };
    }

    case ActionTypes.MOVE_EXERCISE_IN_WORKOUT: {
      const workout = state.activeWorkout;
      if (!workout) return state;
      const { exerciseId, direction } = action.payload;
      const fromIndex = workout.exercises.findIndex(e => e.id === exerciseId);
      const toIndex = fromIndex + direction;
      if (fromIndex < 0 || toIndex < 0 || toIndex >= workout.exercises.length) return state;
      const exercises = [...workout.exercises];
      const [exercise] = exercises.splice(fromIndex, 1);
      exercises.splice(toIndex, 0, exercise);
      return { ...state, activeWorkout: { ...workout, exercises } };
    }

    case ActionTypes.COMPLETE_EXERCISE_SET: {
      const { exerciseId, setIndex, xp, stat } = action.payload;
      const workout = state.activeWorkout;
      if (!workout) return state;

      const exerciseSets = workout.completedSets[exerciseId] || [];
      exerciseSets[setIndex] = true;

      return {
        ...state,
        activeWorkout: {
          ...workout,
          completedSets: {
            ...workout.completedSets,
            [exerciseId]: [...exerciseSets],
          },
          xpEarned: workout.xpEarned + xp,
          statXPEarned: {
            ...workout.statXPEarned,
            [stat]: (workout.statXPEarned[stat] || 0) + xp,
          },
        },
      };
    }

    case ActionTypes.FINISH_WORKOUT: {
      const workout = state.activeWorkout;
      if (!workout) return state;

      const historyEntry = action.payload?.historyEntry || buildWorkoutHistoryEntry(
        workout,
        state.settings.weightUnit || 'kg',
      );
      const today = historyEntry.date || getTodayString();
      const isConsecutive = state.lastWorkoutDate &&
        isConsecutiveDay(state.lastWorkoutDate, today);

      const newStreak = isConsecutive ? state.currentStreak + 1 :
        (state.lastWorkoutDate === today ? state.currentStreak : 1);

      return {
        ...state,
        activeWorkout: null,
        totalWorkouts: state.totalWorkouts + 1,
        currentStreak: newStreak,
        bestStreak: Math.max(state.bestStreak, newStreak),
        lastWorkoutDate: today,
        workoutHistory: [historyEntry, ...state.workoutHistory],
        totalWorkoutHistoryCount: (state.totalWorkoutHistoryCount || 0) + 1,
        // ── Reward overlays ─────────────────────────────────────────────
        // Surface the just-finished workout so App.js can show a
        // "Dungeon Cleared" celebration. Computed here (not in the thunk)
        // so the values come straight from the reducer's authoritative
        // numbers — no stale-closure risk.
        workoutCompletionData: {
          xpEarned: workout.xpEarned,
          duration: historyEntry.duration,
          setsCompleted: historyEntry.exercises.reduce(
            (sum, e) => sum + (e.completedSets || 0), 0
          ),
          totalSets: historyEntry.exercises.reduce(
            (sum, e) => sum + (e.totalSets || 0), 0
          ),
          exerciseCount: historyEntry.exercises.length,
          statXPEarned: workout.statXPEarned,
        },
        // Only trigger the streak flame if THIS workout pushed the streak
        // onto a milestone day (not on same-day re-finishes).
        streakMilestoneData:
          newStreak !== state.currentStreak && matchedMilestone(newStreak)
            ? { streak: newStreak, milestone: newStreak }
            : state.streakMilestoneData,
      };
    }

    case ActionTypes.CANCEL_WORKOUT:
      return { ...state, activeWorkout: null };

    case ActionTypes.DISMISS_LEVEL_UP:
      return { ...state, showLevelUp: false, levelUpData: null };

    case ActionTypes.DISMISS_WORKOUT_COMPLETE:
      return { ...state, workoutCompletionData: null };

    case ActionTypes.DISMISS_STREAK_MILESTONE:
      return { ...state, streakMilestoneData: null };

    case ActionTypes.ADD_XP_TOAST:
      return {
        ...state,
        xpToasts: [...state.xpToasts, { id: Date.now(), ...action.payload }],
      };

    case ActionTypes.REMOVE_XP_TOAST:
      return {
        ...state,
        xpToasts: state.xpToasts.filter(t => t.id !== action.payload),
      };

    case ActionTypes.LOG_WEIGHT: {
      const { weight, unit, date } = action.payload;
      const newEntry = { weight, unit, date };

      const newHistory = [...(state.weightHistory || [])];
      const existingIdx = newHistory.findIndex(entry => entry.date === date);

      if (existingIdx >= 0) {
        newHistory[existingIdx] = newEntry;
      } else {
        newHistory.push(newEntry);
        newHistory.sort((a, b) => new Date(b.date) - new Date(a.date)); // descending
      }

      return {
        ...state,
        weightHistory: newHistory,
      };
    }

    case ActionTypes.LOG_MEASUREMENT: {
      const { date, bicep, chest, belly, unit } = action.payload;
      const newEntry = { date, unit };
      if (bicep  !== undefined) newEntry.bicep  = bicep;
      if (chest  !== undefined) newEntry.chest  = chest;
      if (belly  !== undefined) newEntry.belly  = belly;

      const newHistory = [...(state.measurementsHistory || [])];
      const idx = newHistory.findIndex(e => e.date === date);
      if (idx >= 0) {
        // Merge into existing entry for the same date
        newHistory[idx] = { ...newHistory[idx], ...newEntry };
      } else {
        newHistory.push(newEntry);
        newHistory.sort((a, b) => new Date(b.date) - new Date(a.date));
      }
      return { ...state, measurementsHistory: newHistory };
    }

    case ActionTypes.SET_SETTING: {
      const { key, value } = action.payload;
      if (key === 'themeLowerLux') {
        const clamped = clampLowerLux(value, state.settings?.themeUpperLux);
        if (clamped === null) return state;
        return {
          ...state,
          settings: {
            ...state.settings,
            themeLowerLux: clamped,
          },
        };
      }
      if (key === 'themeUpperLux') {
        const clamped = clampUpperLux(value, state.settings?.themeLowerLux);
        if (clamped === null) return state;
        return {
          ...state,
          settings: {
            ...state.settings,
            themeUpperLux: clamped,
          },
        };
      }
      return {
        ...state,
        settings: {
          ...state.settings,
          [key]: value,
        },
      };
    }

    case ActionTypes.SET_GYM_LOCATION:
      return { ...state, gymLocation: action.payload };

    case ActionTypes.SET_HISTORY:
      return {
        ...state,
        workoutHistory: action.payload.workoutHistory ?? state.workoutHistory,
        totalWorkoutHistoryCount:
          action.payload.totalWorkoutHistoryCount ?? state.totalWorkoutHistoryCount,
        weightHistory: action.payload.weightHistory ?? state.weightHistory,
        measurementsHistory:
          action.payload.measurementsHistory ?? state.measurementsHistory,
      };

    case ActionTypes.APPEND_WORKOUT_HISTORY: {
      const existingIds = new Set(state.workoutHistory.map(item => item.id));
      const newEntries = (action.payload.entries || []).filter(
        item => !existingIds.has(item.id)
      );
      return {
        ...state,
        workoutHistory: [...state.workoutHistory, ...newEntries],
        totalWorkoutHistoryCount:
          action.payload.totalCount ?? state.totalWorkoutHistoryCount,
      };
    }

    default:
      return state;
  }
}

function isConsecutiveDay(dateStr1, dateStr2) {
  const d1 = new Date(dateStr1);
  const d2 = new Date(dateStr2);
  const diff = Math.abs(d2 - d1);
  return diff <= 86400000 && diff > 0; // within 24h but not same day
}

export function PlayerProvider({ children }) {
  const [state, dispatch] = useReducer(playerReducer, initialState);
  const [isHistoryReady, setIsHistoryReady] = useState(false);

  // Load saved state
  useEffect(() => {
    loadState();
  }, []);

  // Save state on changes (wait until SQLite migration/load finishes so
  // prepareSavePayload() doesn't strip legacy history from MMKV first)
  useEffect(() => {
    if (state.isLoaded && isHistoryReady) {
      saveState(state);
    }
  }, [state, isHistoryReady]);

  // Check for daily quest reset
  useEffect(() => {
    if (state.isLoaded && shouldResetQuests(state.lastQuestDate)) {
      const quests = generateDailyQuests();
      dispatch({
        type: ActionTypes.SET_QUESTS,
        payload: { quests, date: getTodayString() },
      });
    }
  }, [state.isLoaded, state.lastQuestDate]);

  // Check for level ups and play sound
  useEffect(() => {
    if (state.showLevelUp) {
      SoundManager.playLevelUp();
    }
  }, [state.showLevelUp]);

  const loadSQLiteHistory = useCallback(async () => {
    try {
      await migrateDatabase();
      await migrateHistoryFromMMKV();
      const [workoutHistory, totalWorkoutHistoryCount, weightHistory, measurementsHistory] =
        await Promise.all([
          getWorkoutHistory({ limit: HISTORY_PAGE_SIZE, offset: 0 }),
          getWorkoutHistoryCount(),
          getWeightHistory(),
          getMeasurementHistory(),
        ]);
      dispatch({
        type: ActionTypes.SET_HISTORY,
        payload: {
          workoutHistory,
          totalWorkoutHistoryCount,
          weightHistory,
          measurementsHistory,
        },
      });
      setIsHistoryReady(true);
    } catch (e) {
      console.error('Failed to load SQLite history:', e);
    }
  }, []);

  const loadState = () => {
    const applyParsed = (parsed) => {
      const migrated = migrateState(parsed);
      dispatch({ type: ActionTypes.LOAD_STATE, payload: migrated });
      if (migrated.settings?.bgmEnabled === false) SoundManager.pauseBGM();
    };
    try {
      const saved = storage.getString(STORAGE_KEY);
      if (saved) {
        applyParsed(JSON.parse(saved));
      } else {
        dispatch({ type: ActionTypes.LOAD_STATE, payload: {} });
      }
    } catch (e) {
      // Primary corrupted — try backup
      console.warn('Primary state corrupted, trying backup...', e);
      try {
        const backup = storage.getString(BACKUP_KEY);
        if (backup) {
          applyParsed(JSON.parse(backup));
          storage.set(STORAGE_KEY, backup); // restore primary
          loadSQLiteHistory();
          return;
        }
      } catch (backupErr) {
        console.error('Backup also corrupted:', backupErr);
      }
      dispatch({ type: ActionTypes.LOAD_STATE, payload: {} });
    }
    loadSQLiteHistory();
  };

  /** Strips transient UI fields and SQLite-backed history arrays before persisting to MMKV. */
  const prepareSavePayload = (currentState) => {
    const toSave = { ...currentState };
    delete toSave.isLoaded;
    delete toSave.showLevelUp;
    delete toSave.levelUpData;
    delete toSave.xpToasts;
    delete toSave.workoutCompletionData;
    delete toSave.streakMilestoneData;
    delete toSave.workoutHistory;
    delete toSave.totalWorkoutHistoryCount;
    delete toSave.weightHistory;
    delete toSave.measurementsHistory;
    return toSave;
  };

  const saveState = (currentState) => {
    try {
      const json = JSON.stringify(prepareSavePayload(currentState));
      storage.set(STORAGE_KEY, json);
      storage.set(BACKUP_KEY,  json);
    } catch (e) {
      console.error('Failed to save state:', e);
    }
  };

  const gainXP = useCallback((amount) => {
    dispatch({ type: ActionTypes.GAIN_XP, payload: { amount } });
  }, []);

  const gainStatXP = useCallback((stat, amount) => {
    dispatch({ type: ActionTypes.GAIN_STAT_XP, payload: { stat, amount } });
  }, []);

  const completeQuest = useCallback((questId, xpReward, stat) => {
    SoundManager.playQuestComplete();
    dispatch({ type: ActionTypes.COMPLETE_QUEST, payload: questId });
    gainXP(xpReward);
    if (stat && stat !== 'ALL') {
      gainStatXP(stat, Math.floor(xpReward * 0.5));
    }
    // If bonus quest, give XP to all stats
    if (stat === 'ALL') {
      ['STR', 'VIT', 'AGI', 'END', 'INT', 'PER'].forEach(s => {
        gainStatXP(s, 20);
      });
    }

    // If completing this quest auto-completes the bonus (all non-bonus done),
    // award the bonus reward too — otherwise the reducer silently flips the
    // bonus to completed=true and the user never gets its XP.
    const bonus = state.dailyQuests.find(q => q.isBonus);
    if (bonus && !bonus.completed && bonus.id !== questId) {
      const nonBonus = state.dailyQuests.filter(q => !q.isBonus);
      const allDoneAfter = nonBonus.every(q => q.completed || q.id === questId);
      if (allDoneAfter) {
        gainXP(bonus.xpReward);
        ['STR', 'VIT', 'AGI', 'END', 'INT', 'PER'].forEach(s => {
          gainStatXP(s, 20);
        });
      }
    }
  }, [state.dailyQuests, gainXP, gainStatXP]);

  const startWorkout = useCallback((exercises) => {
    const formattedExercises = exercises.map(e => ({
      id: e.id,
      name: e.name,
      stat: e.stat,
      baseXP: e.baseXP,
      sets: e.defaultSets,
      reps: e.defaultReps,
      dungeonId: e.dungeonId,
      cardio: !!e.cardio,
    }));
    SoundManager.playTap();
    dispatch({ type: ActionTypes.START_WORKOUT, payload: { exercises: formattedExercises } });
  }, []);

  const addExerciseToWorkout = useCallback((exercise) => {
    // exercise should already be in the workout-ready format (id, name, stat, baseXP, sets, reps, repRange, muscle, icon)
    const formatted = {
      id: exercise.id,
      name: exercise.name,
      stat: exercise.stat,
      baseXP: exercise.baseXP,
      sets: exercise.defaultSets ?? exercise.sets,
      reps: exercise.defaultReps ?? exercise.reps,
      repRange: exercise.repRange,
      muscle: exercise.muscle,
      icon: exercise.icon,
      dungeonId: exercise.dungeonId,
      cardio: !!exercise.cardio,
    };
    SoundManager.playTap();
    dispatch({ type: ActionTypes.ADD_EXERCISE_TO_WORKOUT, payload: formatted });
  }, []);

  const removeExerciseFromWorkout = useCallback((exerciseId) => {
    SoundManager.playTap();
    dispatch({ type: ActionTypes.REMOVE_EXERCISE_FROM_WORKOUT, payload: exerciseId });
  }, []);

  const moveExerciseInWorkout = useCallback((exerciseId, direction) => {
    dispatch({
      type: ActionTypes.MOVE_EXERCISE_IN_WORKOUT,
      payload: { exerciseId, direction },
    });
  }, []);

  const completeExerciseSet = useCallback((exerciseId, setIndex, xp, stat) => {
    SoundManager.playTap();
    dispatch({
      type: ActionTypes.COMPLETE_EXERCISE_SET,
      payload: { exerciseId, setIndex, xp, stat },
    });
  }, []);

  const setExerciseWeight = useCallback((exerciseId, weight) => {
    dispatch({
      type: ActionTypes.SET_EXERCISE_WEIGHT,
      payload: { exerciseId, weight },
    });
  }, []);

  /**
   * Update treadmill speed / incline for the active workout. Pass `undefined`
   * for whichever field you don't want to overwrite (the reducer preserves it).
   */
  const setExerciseCardioParams = useCallback((exerciseId, { speed, incline } = {}) => {
    dispatch({
      type: ActionTypes.SET_EXERCISE_CARDIO_PARAMS,
      payload: { exerciseId, speed, incline },
    });
  }, []);

  const finishWorkout = useCallback(() => {
    SoundManager.playQuestComplete();
    if (state.activeWorkout) {
      // Apply stat XP gains
      Object.entries(state.activeWorkout.statXPEarned).forEach(([stat, xp]) => {
        gainStatXP(stat, xp);
      });
      // Apply total XP
      gainXP(state.activeWorkout.xpEarned);

      const historyEntry = buildWorkoutHistoryEntry(
        state.activeWorkout,
        state.settings?.weightUnit || 'kg',
      );
      insertWorkoutHistoryEntry(historyEntry).catch((e) => {
        console.error('Failed to save workout session to SQLite:', e);
      });
      dispatch({ type: ActionTypes.FINISH_WORKOUT, payload: { historyEntry } });
      return;
    }
    dispatch({ type: ActionTypes.FINISH_WORKOUT });
  }, [state.activeWorkout, state.settings?.weightUnit, gainXP, gainStatXP]);

  const cancelWorkout = useCallback(() => {
    SoundManager.playTap();
    dispatch({ type: ActionTypes.CANCEL_WORKOUT });
  }, []);

  const dismissLevelUp = useCallback(() => {
    SoundManager.playTap();
    dispatch({ type: ActionTypes.DISMISS_LEVEL_UP });
  }, []);

  const dismissWorkoutComplete = useCallback(() => {
    SoundManager.playTap();
    dispatch({ type: ActionTypes.DISMISS_WORKOUT_COMPLETE });
  }, []);

  const dismissStreakMilestone = useCallback(() => {
    dispatch({ type: ActionTypes.DISMISS_STREAK_MILESTONE });
  }, []);

  const setPlayerName = useCallback((name) => {
    dispatch({ type: ActionTypes.SET_PLAYER_NAME, payload: name });
  }, []);

  const logWeight = useCallback((weight, unit = 'kg', date) => {
    const today = date || getTodayString();
    SoundManager.playLevelUp();
    upsertWeightHistoryEntry({ weight, unit, date: today }).catch((e) => {
      console.error('Failed to save weight entry to SQLite:', e);
    });
    dispatch({
      type: ActionTypes.LOG_WEIGHT,
      payload: { weight, unit, date: today }
    });
  }, []);

  const logMeasurement = useCallback((measurements, unit = 'cm', date) => {
    const today = date || getTodayString();
    SoundManager.playTap();
    upsertMeasurementHistoryEntry({ ...measurements, unit, date: today }).catch((e) => {
      console.error('Failed to save measurement entry to SQLite:', e);
    });
    dispatch({
      type: ActionTypes.LOG_MEASUREMENT,
      payload: { ...measurements, unit, date: today },
    });
  }, []);

  const updateSetting = useCallback((key, value) => {
    dispatch({ type: ActionTypes.SET_SETTING, payload: { key, value } });
    // Handle BGM toggle immediately
    if (key === 'bgmEnabled') {
      if (value) {
        SoundManager.resumeBGM();
      } else {
        SoundManager.pauseBGM();
      }
    }
  }, []);

  /**
   * Persist the gym location for geofencing. Pass `null` to clear it.
   * The geofence region is (re)armed by the effect in app/_layout.tsx, which
   * reacts to `gymLocation` changes — this setter only updates the store.
   */
  const setGymLocation = useCallback((location) => {
    dispatch({ type: ActionTypes.SET_GYM_LOCATION, payload: location });
  }, []);

  const loadingMoreHistoryRef = useRef(false);
  const loadMoreWorkoutHistory = useCallback(async () => {
    if (loadingMoreHistoryRef.current) return;
    if (state.workoutHistory.length >= (state.totalWorkoutHistoryCount || 0)) return;
    loadingMoreHistoryRef.current = true;
    try {
      const [entries, totalCount] = await Promise.all([
        getWorkoutHistory({ limit: HISTORY_PAGE_SIZE, offset: state.workoutHistory.length }),
        getWorkoutHistoryCount(),
      ]);
      dispatch({
        type: ActionTypes.APPEND_WORKOUT_HISTORY,
        payload: { entries, totalCount },
      });
    } catch (e) {
      console.error('Failed to load more workout history:', e);
    } finally {
      loadingMoreHistoryRef.current = false;
    }
  }, [state.workoutHistory.length, state.totalWorkoutHistoryCount]);

  const exportData = useCallback(async () => {
    try {
      const payload = prepareSavePayload(state);
      delete payload.activeWorkout; // don't export in-progress workout
      const [workoutHistory, weightHistory, measurementsHistory] = await Promise.all([
        getWorkoutHistory({ limit: 100000, offset: 0 }),
        getWeightHistory({ limit: 100000, offset: 0 }),
        getMeasurementHistory({ limit: 100000, offset: 0 }),
      ]);
      payload.workoutHistory = workoutHistory;
      payload.weightHistory = weightHistory;
      payload.measurementsHistory = measurementsHistory;
      const json    = JSON.stringify(payload, null, 2);
      const fileUri = FileSystem.documentDirectory + 'solo-leveling-backup.json';
      await FileSystem.writeAsStringAsync(fileUri, json);
      await Sharing.shareAsync(fileUri, { mimeType: 'application/json', dialogTitle: 'Export Hunter Data' });
    } catch (e) {
      console.error('Export failed:', e);
      showNavigationAlert('Export Failed', 'Could not export your data. Please try again.');
    }
  }, [state]);

  const themeMode = state.settings?.themeMode ?? 'dark';
  const { lower: themeLowerLux, upper: themeUpperLux } = normalizeLuxThresholds(
    state.settings?.themeLowerLux,
    state.settings?.themeUpperLux
  );
  const [autoTheme, setAutoTheme] = useState('dark');
  const autoThemeRef = useRef('dark');
  const prevThemeModeRef = useRef(themeMode);
  const luxThresholdsRef = useRef({ lower: themeLowerLux, upper: themeUpperLux });
  const lastLuxRef = useRef(null);
  const pendingTimerRef = useRef(null);
  const pendingTargetRef = useRef(null);

  useEffect(() => {
    autoThemeRef.current = autoTheme;
  }, [autoTheme]);

  // Keep the latest explicit theme when switching into auto mode so the app
  // stays on it until the opposite threshold is hit.
  useEffect(() => {
    if (themeMode === 'auto' && prevThemeModeRef.current !== 'auto') {
      const seed = prevThemeModeRef.current === 'light' ? 'light' : 'dark';
      autoThemeRef.current = seed;
      setAutoTheme(seed);
    }
    prevThemeModeRef.current = themeMode;
  }, [themeMode]);

  const clearPendingThemeSwitch = useCallback(() => {
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
      pendingTargetRef.current = null;
    }
  }, []);

  const evaluateIlluminance = useCallback((illuminance, isActive = () => true) => {
    if (typeof illuminance !== 'number' || !Number.isFinite(illuminance)) return;
    const { lower, upper } = luxThresholdsRef.current;
    const target = resolveAutoThemeTarget(autoThemeRef.current, illuminance, lower, upper);

    if (!target) {
      // Inside hysteresis band — stay on the current theme and cancel any pending switch
      clearPendingThemeSwitch();
      return;
    }

    if (pendingTargetRef.current === target) return;
    clearPendingThemeSwitch();
    pendingTargetRef.current = target;
    pendingTimerRef.current = setTimeout(() => {
      pendingTimerRef.current = null;
      pendingTargetRef.current = null;
      if (isActive()) {
        autoThemeRef.current = target;
        setAutoTheme(target);
      }
    }, LUX_DEBOUNCE_MS);
  }, [clearPendingThemeSwitch]);

  // Keep threshold ref synced and immediately re-evaluate the last sensor reading
  // when thresholds are edited while auto theme is active.
  useEffect(() => {
    luxThresholdsRef.current = { lower: themeLowerLux, upper: themeUpperLux };
    if (themeMode === 'auto' && lastLuxRef.current !== null) {
      evaluateIlluminance(lastLuxRef.current);
    }
  }, [themeLowerLux, themeUpperLux, themeMode, evaluateIlluminance]);

  // Ambient light sensor listener when themeMode === 'auto'
  useEffect(() => {
    if (themeMode !== 'auto') {
      lastLuxRef.current = null;
      clearPendingThemeSwitch();
      return;
    }

    let subscription = null;
    let isMounted = true;

    const startListening = async () => {
      try {
        if (!LightSensor?.isAvailableAsync) return;
        const available = await LightSensor.isAvailableAsync();
        if (!available || !isMounted) return;

        LightSensor.setUpdateInterval(500);
        subscription = LightSensor.addListener(({ illuminance }) => {
          if (typeof illuminance !== 'number' || !Number.isFinite(illuminance)) return;
          lastLuxRef.current = illuminance;
          evaluateIlluminance(illuminance, () => isMounted);
        });
      } catch {
        // Native sensor unavailable — keep current theme
      }
    };

    const stopListening = () => {
      lastLuxRef.current = null;
      clearPendingThemeSwitch();
      if (subscription) {
        subscription.remove();
        subscription = null;
      }
    };

    if (AppState.currentState === 'active') {
      startListening();
    }

    const appStateSub = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        startListening();
      } else {
        stopListening();
      }
    });

    return () => {
      isMounted = false;
      stopListening();
      appStateSub.remove();
    };
  }, [themeMode, clearPendingThemeSwitch, evaluateIlluminance]);

  const resolvedTheme = themeMode === 'auto' ? autoTheme : themeMode;

  const hasMoreWorkoutHistory =
    state.workoutHistory.length < (state.totalWorkoutHistoryCount || 0);

  const value = useMemo(() => ({
    ...state,
    resolvedTheme,
    hasMoreWorkoutHistory,
    loadMoreWorkoutHistory,
    weightHistory: state.weightHistory || [],
    measurementsHistory: state.measurementsHistory || [],
    gainXP,
    gainStatXP,
    completeQuest,
    startWorkout,
    addExerciseToWorkout,
    removeExerciseFromWorkout,
    moveExerciseInWorkout,
    completeExerciseSet,
    setExerciseWeight,
    setExerciseCardioParams,
    finishWorkout,
    cancelWorkout,
    dismissLevelUp,
    dismissWorkoutComplete,
    dismissStreakMilestone,
    setPlayerName,
    logWeight,
    logMeasurement,
    updateSetting,
    setGymLocation,
    exportData,
  }), [state, hasMoreWorkoutHistory, loadMoreWorkoutHistory, gainXP, gainStatXP, completeQuest, startWorkout,
    addExerciseToWorkout, removeExerciseFromWorkout, moveExerciseInWorkout, completeExerciseSet,
    setExerciseWeight, setExerciseCardioParams, finishWorkout, cancelWorkout,
    dismissLevelUp, dismissWorkoutComplete, dismissStreakMilestone, setPlayerName,
    logWeight, logMeasurement, updateSetting, setGymLocation, exportData, resolvedTheme]);

  return (
    <PlayerContext.Provider value={value}>
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error('usePlayer must be used within PlayerProvider');
  return ctx;
}

export default PlayerContext;
