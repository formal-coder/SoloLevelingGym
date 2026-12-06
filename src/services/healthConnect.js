import { Platform } from 'react-native';
import {
  getSdkStatus,
  initialize,
  requestPermission,
  getGrantedPermissions,
  readRecords,
  aggregateRecord,
  SdkAvailabilityStatus,
} from 'react-native-health-connect';

// ─── Constants & Configurations ───────────────────────────────────────────────

export const DEFAULT_DAILY_STEP_TARGET = 10000;

export const HC_PERMISSIONS = [
  { accessType: 'read', recordType: 'Steps' },
  { accessType: 'read', recordType: 'HeartRate' },
  { accessType: 'read', recordType: 'SleepSession' },
  { accessType: 'read', recordType: 'ExerciseSession' },
  { accessType: 'read', recordType: 'ActiveCaloriesBurned' },
  { accessType: 'read', recordType: 'TotalCaloriesBurned' },
];

export const EXERCISE_TYPE_NAMES = {
  0: 'Workout',
  1: 'Back Extension',
  2: 'Badminton',
  3: 'Barbell Shoulder Press',
  4: 'Baseball',
  5: 'Basketball',
  6: 'Bench Press',
  7: 'Bench Sit Up',
  8: 'Biking',
  9: 'Biking Stationary',
  10: 'Boot Camp',
  11: 'Boxing',
  12: 'Burpee',
  13: 'Calisthenics',
  14: 'Cricket',
  15: 'Cross Country Skiing',
  16: 'Dancing',
  17: 'Deadlift',
  18: 'Elliptical',
  19: 'Exercise Class',
  20: 'Fencing',
  21: 'Football',
  22: 'Australian Football',
  23: 'Forward Twist',
  24: 'Frisbee',
  25: 'Golf',
  26: 'Guided Breathing',
  27: 'Gymnastics',
  28: 'Handball',
  29: 'HIIT',
  30: 'Hiking',
  31: 'Ice Hockey',
  32: 'Ice Skating',
  33: 'Jumping Jack',
  34: 'Jump Rope',
  35: 'Lat Pulldown',
  36: 'Lunge',
  37: 'Martial Arts',
  38: 'Paddling',
  39: 'Paragliding',
  40: 'Pilates',
  41: 'Plank',
  42: 'Racquetball',
  43: 'Rock Climbing',
  44: 'Roller Hockey',
  45: 'Rowing',
  46: 'Rowing Machine',
  47: 'Running',
  48: 'Treadmill Running',
  49: 'Rugby',
  50: 'Sailing',
  51: 'Scuba Diving',
  52: 'Skating',
  53: 'Skiing',
  54: 'Snowboarding',
  55: 'Snowshoeing',
  56: 'Soccer',
  57: 'Squash',
  58: 'Squat',
  59: 'Stair Climbing',
  60: 'Stair Machine',
  61: 'Strength Training',
  62: 'Stretching',
  63: 'Surfing',
  64: 'Open Water Swimming',
  65: 'Pool Swimming',
  66: 'Table Tennis',
  67: 'Tennis',
  68: 'Upper Twist',
  69: 'Volleyball',
  70: 'Walking',
  71: 'Water Polo',
  72: 'Weightlifting',
  73: 'Wheelchair',
  74: 'Yoga',
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function todayTimeRange() {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  return {
    timeRangeFilter: {
      operator: 'between',
      startTime: startOfDay.toISOString(),
      endTime: endOfDay.toISOString(),
    },
  };
}

/** Last N days midnight → end of today */
function daysAgoTimeRange(days = 7) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1), 0, 0, 0, 0);
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  return {
    timeRangeFilter: {
      operator: 'between',
      startTime: start.toISOString(),
      endTime: endOfDay.toISOString(),
    },
  };
}

/** Yesterday noon → end of today, to include overnight sleep while excluding yesterday morning */
function sleepTimeRange() {
  const now = new Date();
  const yesterdayNoon = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 12, 0, 0, 0);
  const endOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  return {
    timeRangeFilter: {
      operator: 'between',
      startTime: yesterdayNoon.toISOString(),
      endTime: endOfDay.toISOString(),
    },
  };
}

/** Paginate through all records in a time range so recent records are never truncated. */
async function readAllRecords(recordType, range, maxPages = 10) {
  const all = [];
  let pageToken = undefined;
  for (let page = 0; page < maxPages; page++) {
    const res = await readRecords(recordType, {
      ...range,
      pageSize: 1000,
      ...(pageToken ? { pageToken } : {}),
    });
    if (res?.records?.length) {
      all.push(...res.records);
    }
    if (!res?.pageToken) break;
    pageToken = res.pageToken;
  }
  return all;
}

function getLatestRecordTime(records) {
  if (!records || records.length === 0) return null;
  let latestMs = 0;
  let latestIso = null;
  for (const r of records) {
    const candidate = r.endTime || r.time || r.startTime || r.metadata?.lastModifiedTime;
    if (!candidate) continue;
    const ms = new Date(candidate).getTime();
    if (!isNaN(ms) && ms >= latestMs) {
      latestMs = ms;
      latestIso = candidate;
    }
  }
  return latestIso;
}

export function formatTime(isoString) {
  if (!isoString) return '';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '';
    let hours = d.getHours();
    const minutes = d.getMinutes().toString().padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${hours}:${minutes} ${ampm}`;
  } catch {
    return '';
  }
}

export function formatTimeAgo(isoString) {
  if (!isoString) return null;
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return null;
    const diffMs = Math.max(0, Date.now() - d.getTime());
    const diffSec = Math.round(diffMs / 1000);
    const diffMin = Math.round(diffSec / 60);
    const diffHours = Math.round(diffMin / 60);

    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin} min ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    return formatTime(isoString);
  } catch {
    return null;
  }
}

export function formatDurationHoursMinutes(minutes) {
  if (minutes == null || isNaN(minutes) || minutes < 0) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

export function formatExerciseTypeName(exerciseType, title) {
  if (title && typeof title === 'string' && title.trim()) return title.trim();
  if (typeof exerciseType === 'number' && EXERCISE_TYPE_NAMES[exerciseType]) {
    return EXERCISE_TYPE_NAMES[exerciseType];
  }
  if (typeof exerciseType === 'string') {
    return exerciseType
      .toLowerCase()
      .replace(/_/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  }
  return 'Workout';
}

// ─── Public API ───────────────────────────────────────────────────────────────

export async function initializeHealthConnect() {
  if (Platform.OS !== 'android') return false;
  try {
    const status = await getSdkStatus();
    if (status === SdkAvailabilityStatus.SDK_AVAILABLE) {
      await initialize();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function getHealthConnectStatus() {
  if (Platform.OS !== 'android') return SdkAvailabilityStatus.SDK_UNAVAILABLE;
  try {
    return await getSdkStatus();
  } catch {
    return SdkAvailabilityStatus.SDK_UNAVAILABLE;
  }
}

export async function getHealthPermissions() {
  try {
    return await getGrantedPermissions();
  } catch {
    return [];
  }
}

export async function requestHealthPermissions() {
  try {
    return await requestPermission(HC_PERMISSIONS);
  } catch {
    return [];
  }
}

/**
 * Today's total step count and latest recorded timestamp.
 * Returns { count: number|null, lastUpdated: string|null }.
 */
export async function getTodaySteps() {
  try {
    const range = todayTimeRange();
    const aggregate = await aggregateRecord({
      recordType: 'Steps',
      ...range,
    });
    let count = aggregate?.COUNT_TOTAL ?? null;
    let lastUpdated = null;
    let recordCount = 0;
    try {
      const records = await readAllRecords('Steps', range);
      if (records.length > 0) {
        recordCount = records.length;
        lastUpdated = getLatestRecordTime(records);
        if (count == null) {
          count = records.reduce((sum, r) => sum + (r.count ?? 0), 0);
        }
      }
    } catch {
      // ignore
    }
    return { count, lastUpdated, recordCount };
  } catch {
    return { count: null, lastUpdated: null, recordCount: 0 };
  }
}

/**
 * Today's heart-rate samples.
 * Returns { latest, min, max, avg, minTime, maxTime, latestTime, count, lastUpdated, recentSamples }.
 */
export async function getTodayHeartRate() {
  try {
    const records = await readAllRecords('HeartRate', todayTimeRange());
    if (!records || records.length === 0) {
      return { latest: null, min: null, max: null, avg: null, minTime: null, maxTime: null, latestTime: null, lastUpdated: null, count: 0, recentSamples: [] };
    }
    const allSamples = records.flatMap(r => r.samples ?? []);
    if (allSamples.length === 0) {
      return { latest: null, min: null, max: null, avg: null, minTime: null, maxTime: null, latestTime: null, lastUpdated: null, count: 0, recentSamples: [] };
    }
    allSamples.sort((a, b) => new Date(a.time).getTime() - new Date(b.time).getTime());
    const validSamples = allSamples.filter(s => typeof s.beatsPerMinute === 'number' && !isNaN(s.beatsPerMinute));
    if (validSamples.length === 0) {
      return { latest: null, min: null, max: null, avg: null, minTime: null, maxTime: null, latestTime: null, lastUpdated: null, count: 0, recentSamples: [] };
    }
    const latestSample = validSamples[validSamples.length - 1];
    let minSample = validSamples[0];
    let maxSample = validSamples[0];
    let sum = 0;
    for (const s of validSamples) {
      if (s.beatsPerMinute < minSample.beatsPerMinute) minSample = s;
      if (s.beatsPerMinute > maxSample.beatsPerMinute) maxSample = s;
      sum += s.beatsPerMinute;
    }
    const avg = Math.round(sum / validSamples.length);
    const lastUpdated = latestSample.time || getLatestRecordTime(records);
    const recentSamples = validSamples
      .slice(-6)
      .reverse()
      .map(s => ({ bpm: s.beatsPerMinute, time: s.time }));
    return {
      latest: latestSample.beatsPerMinute,
      latestTime: latestSample.time,
      min: minSample.beatsPerMinute,
      minTime: minSample.time,
      max: maxSample.beatsPerMinute,
      maxTime: maxSample.time,
      avg,
      count: validSamples.length,
      lastUpdated,
      recentSamples,
    };
  } catch {
    return { latest: null, min: null, max: null, avg: null, minTime: null, maxTime: null, latestTime: null, lastUpdated: null, count: 0, recentSamples: [] };
  }
}

/**
 * Sleep sessions (yesterday midnight → now).
 * Returns { totalMinutes: number|null, sessionsCount: number, startTime: string|null, endTime: string|null, lastUpdated: string|null, stages: object|null }.
 */
export async function getTodaySleep() {
  try {
    const rawRecords = await readAllRecords('SleepSession', sleepTimeRange());
    const now = new Date();
    const startOfTodayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
    const records = rawRecords.filter(
      s => s.endTime && new Date(s.endTime).getTime() >= startOfTodayMs
    );
    if (records.length === 0) {
      return { totalMinutes: null, sessionsCount: 0, startTime: null, endTime: null, lastUpdated: null, stages: null };
    }
    records.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
    let totalMinutes = 0;
    for (const session of records) {
      if (session.startTime && session.endTime) {
        const start = new Date(session.startTime).getTime();
        const end = new Date(session.endTime).getTime();
        if (end > start) {
          totalMinutes += Math.round((end - start) / (1000 * 60));
        }
      }
    }
    const first = records[0];
    const last = records[records.length - 1];
    const lastUpdated = last.endTime || last.metadata?.lastModifiedTime || null;

    let stagesSummary = null;
    const allStages = records.flatMap(r => r.stages ?? []);
    if (allStages.length > 0) {
      let awakeMin = 0;
      let lightMin = 0;
      let deepMin = 0;
      let remMin = 0;
      for (const st of allStages) {
        if (st.startTime && st.endTime) {
          const start = new Date(st.startTime).getTime();
          const end = new Date(st.endTime).getTime();
          const dur = Math.max(0, Math.round((end - start) / (1000 * 60)));
          if (st.stage === 1 || st.stage === 3) awakeMin += dur;
          else if (st.stage === 4) lightMin += dur;
          else if (st.stage === 5) deepMin += dur;
          else if (st.stage === 6) remMin += dur;
        }
      }
      if (awakeMin + lightMin + deepMin + remMin > 0) {
        stagesSummary = { awakeMin, lightMin, deepMin, remMin };
      }
    }

    return {
      totalMinutes,
      sessionsCount: records.length,
      startTime: first.startTime,
      endTime: last.endTime,
      lastUpdated,
      stages: stagesSummary,
    };
  } catch {
    return { totalMinutes: null, sessionsCount: 0, startTime: null, endTime: null, lastUpdated: null, stages: null };
  }
}

/**
 * Exercise sessions today.
 * Returns { totalMinutes: number, sessionsCount: number, hasRecords: boolean, lastUpdated: string|null, latest: object|null }.
 */
export async function getTodayExercise() {
  try {
    const records = await readAllRecords('ExerciseSession', todayTimeRange());
    if (!records || records.length === 0) {
      return { totalMinutes: 0, sessionsCount: 0, latest: null, sessions: [], hasRecords: false, lastUpdated: null };
    }
    records.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
    let totalMinutes = 0;
    const sessions = [];
    for (const session of records) {
      if (session.startTime && session.endTime) {
        const start = new Date(session.startTime).getTime();
        const end = new Date(session.endTime).getTime();
        const dur = end > start ? Math.round((end - start) / (1000 * 60)) : 0;
        totalMinutes += dur;
        sessions.push({
          name: formatExerciseTypeName(session.exerciseType, session.title),
          startTime: session.startTime,
          endTime: session.endTime,
          durationMinutes: dur,
          notes: session.notes || null,
        });
      }
    }
    const latestRecord = records[records.length - 1];
    const latest = sessions[sessions.length - 1] || null;

    return {
      totalMinutes,
      sessionsCount: records.length,
      hasRecords: true,
      lastUpdated: latestRecord.endTime || latestRecord.metadata?.lastModifiedTime || null,
      latest,
      sessions: sessions.slice().reverse(),
    };
  } catch {
    return { totalMinutes: 0, sessionsCount: 0, latest: null, sessions: [], hasRecords: false, lastUpdated: null };
  }
}

/**
 * Active energy burned today (falls back to TotalCaloriesBurned when ActiveCaloriesBurned is empty, e.g. Samsung Health).
 * Returns { calories: number|null, lastUpdated: string|null, recordCount: number, isTotalFallback: boolean }.
 */
export async function getTodayActiveCalories() {
  const range = todayTimeRange();
  try {
    let calories = null;
    let lastUpdated = null;
    let recordCount = 0;

    try {
      const aggregate = await aggregateRecord({
        recordType: 'ActiveCaloriesBurned',
        ...range,
      });
      const raw = aggregate?.ACTIVE_CALORIES_TOTAL;
      calories = raw == null ? null : (typeof raw === 'object' ? (raw.inKilocalories ?? null) : raw);
    } catch {
      // ignore
    }

    try {
      const records = await readAllRecords('ActiveCaloriesBurned', range);
      if (records.length > 0) {
        recordCount = records.length;
        lastUpdated = getLatestRecordTime(records);
        if (calories == null || calories === 0) {
          const summed = records.reduce((sum, r) => sum + (r.energy?.inKilocalories ?? 0), 0);
          if (summed > 0) calories = summed;
        }
      }
    } catch {
      // ignore
    }

    if (calories != null && calories > 0) {
      return { calories, lastUpdated, recordCount, isTotalFallback: false };
    }

    // Fallback to TotalCaloriesBurned (Samsung Health frequently syncs total rather than active)
    try {
      const totalAgg = await aggregateRecord({
        recordType: 'TotalCaloriesBurned',
        ...range,
      });
      const rawTotal = totalAgg?.ENERGY_TOTAL;
      let totalCal = rawTotal == null ? null : (typeof rawTotal === 'object' ? (rawTotal.inKilocalories ?? null) : rawTotal);
      const totalRecords = await readAllRecords('TotalCaloriesBurned', range);
      if (totalRecords.length > 0) {
        recordCount = totalRecords.length;
        lastUpdated = getLatestRecordTime(totalRecords);
        if (totalCal == null || totalCal === 0) {
          totalCal = totalRecords.reduce((sum, r) => sum + (r.energy?.inKilocalories ?? 0), 0);
        }
      }
      if (totalCal != null && totalCal > 0) {
        return { calories: totalCal, lastUpdated, recordCount, isTotalFallback: true };
      }
    } catch {
      // TotalCaloriesBurned permission not granted or unavailable
    }

    return { calories, lastUpdated, recordCount, isTotalFallback: false };
  } catch {
    return { calories: null, lastUpdated: null, recordCount: 0, isTotalFallback: false };
  }
}

/**
 * 7-day summary across Steps, Sleep, Exercise, and Active Calories.
 */
export async function getWeeklyHealthSummary() {
  const range = daysAgoTimeRange(7);
  const summary = {
    avgSteps: null,
    totalSteps: null,
    avgSleepMinutes: null,
    exerciseMinutes: 0,
    exerciseCount: 0,
    avgCalories: null,
  };

  try {
    const stepsAgg = await aggregateRecord({ recordType: 'Steps', ...range });
    if (stepsAgg?.COUNT_TOTAL != null) {
      summary.totalSteps = stepsAgg.COUNT_TOTAL;
      summary.avgSteps = Math.round(stepsAgg.COUNT_TOTAL / 7);
    }
  } catch {
    // ignore
  }

  try {
    const { records } = await readRecords('SleepSession', range);
    if (records && records.length > 0) {
      let totalMin = 0;
      for (const s of records) {
        if (s.startTime && s.endTime) {
          const dur = new Date(s.endTime).getTime() - new Date(s.startTime).getTime();
          if (dur > 0) totalMin += Math.round(dur / 60000);
        }
      }
      if (totalMin > 0) {
        summary.avgSleepMinutes = Math.round(totalMin / 7);
      }
    }
  } catch {
    // ignore
  }

  try {
    const { records } = await readRecords('ExerciseSession', range);
    if (records && records.length > 0) {
      summary.exerciseCount = records.length;
      let totalMin = 0;
      for (const ex of records) {
        if (ex.startTime && ex.endTime) {
          const dur = new Date(ex.endTime).getTime() - new Date(ex.startTime).getTime();
          if (dur > 0) totalMin += Math.round(dur / 60000);
        }
      }
      summary.exerciseMinutes = totalMin;
    }
  } catch {
    // ignore
  }

  try {
    const calAgg = await aggregateRecord({ recordType: 'ActiveCaloriesBurned', ...range });
    const raw = calAgg?.ACTIVE_CALORIES_TOTAL;
    const totalCal = raw == null ? null : (typeof raw === 'object' ? (raw.inKilocalories ?? null) : raw);
    if (totalCal != null) {
      summary.avgCalories = Math.round(totalCal / 7);
    }
  } catch {
    // ignore
  }

  return summary;
}
