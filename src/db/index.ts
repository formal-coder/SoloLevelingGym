import { open, type Transaction } from '@op-engineering/op-sqlite';
import { storage } from '../store/storage';
import { EXERCISES } from '../data/exercises';
import {
  markMigrationAttempted,
  markMigrationSucceeded,
  markMigrationFailed,
} from './migrationStatus';

const DB_NAME = 'sololevelinggym.db';
const STORAGE_KEY = '@solo_leveling_gym';
const BACKUP_KEY = '@solo_leveling_gym_backup';
const MIGRATION_FLAG_KEY = '@solo_leveling_gym_history_migrated_to_sql_v2';

export { getMigrationStatus } from './migrationStatus';

export const db = open({
  name: DB_NAME,
});

export type WorkoutExerciseEntry = {
  id: string;
  name: string;
  completedSets: number;
  totalSets: number;
  weight: number | null;
  weightUnit: string;
  speed?: number | null;
  incline?: number | null;
  cardio?: boolean;
};

export type WorkoutHistoryEntry = {
  id: string;
  date: string;
  startTime: number;
  endTime: number | null;
  duration: number;
  xpEarned: number;
  statXPEarned: Record<string, number>;
  exercises: WorkoutExerciseEntry[];
};

export type WeightHistoryEntry = {
  date: string;
  weight: number;
  unit: string;
};

export type MeasurementHistoryEntry = {
  date: string;
  unit: string;
  bicep?: number;
  chest?: number;
  belly?: number;
};

export type WorkoutSession = {
  id: string;
  startedAt: number;
  completedAt: number | null;
  durationSeconds: number;
  totalXP: number;
  exercisesJson: string;
};

export type WeightEntry = {
  id: string;
  recordedAt: number;
  weightKg: number;
  notes: string | null;
};

let dbInitPromise: Promise<void> | null = null;
let migrationPromise: Promise<boolean> | null = null;

function getRows(result: { rows?: unknown[] } | null | undefined): Record<string, unknown>[] {
  if (!result || !Array.isArray(result.rows)) return [];
  return result.rows as Record<string, unknown>[];
}

async function ensureColumns(
  table: string,
  requiredColumns: Array<{ name: string; definition: string }>,
): Promise<void> {
  const info = await db.execute(`PRAGMA table_info(${table});`);
  const existing = new Set(getRows(info).map((row) => String(row.name)));

  for (const col of requiredColumns) {
    if (!existing.has(col.name)) {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN ${col.name} ${col.definition};`);
    }
  }
}

export async function migrateDatabase(): Promise<void> {
  if (dbInitPromise) return dbInitPromise;

  dbInitPromise = (async () => {
    await db.execute(`
      CREATE TABLE IF NOT EXISTS workout_sessions (
        id TEXT PRIMARY KEY NOT NULL,
        date TEXT NOT NULL DEFAULT '',
        started_at INTEGER NOT NULL,
        completed_at INTEGER,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        xp_earned INTEGER NOT NULL DEFAULT 0,
        total_xp INTEGER NOT NULL DEFAULT 0,
        stat_xp_json TEXT NOT NULL DEFAULT '{}',
        exercises_json TEXT NOT NULL DEFAULT '[]'
      );
    `);

    await ensureColumns('workout_sessions', [
      { name: 'date', definition: "TEXT NOT NULL DEFAULT ''" },
      { name: 'duration_ms', definition: 'INTEGER NOT NULL DEFAULT 0' },
      { name: 'xp_earned', definition: 'INTEGER NOT NULL DEFAULT 0' },
      { name: 'stat_xp_json', definition: "TEXT NOT NULL DEFAULT '{}'" },
    ]);

    await db.execute(`
      CREATE INDEX IF NOT EXISTS idx_workout_sessions_started_at
      ON workout_sessions(started_at DESC);
    `);

    await db.execute(`
      CREATE INDEX IF NOT EXISTS idx_workout_sessions_date
      ON workout_sessions(date DESC);
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS weight_entries (
        id TEXT PRIMARY KEY NOT NULL,
        date TEXT NOT NULL DEFAULT '',
        recorded_at INTEGER NOT NULL,
        weight REAL NOT NULL DEFAULT 0,
        weight_kg REAL NOT NULL DEFAULT 0,
        unit TEXT NOT NULL DEFAULT 'kg',
        notes TEXT
      );
    `);

    await ensureColumns('weight_entries', [
      { name: 'date', definition: "TEXT NOT NULL DEFAULT ''" },
      { name: 'weight', definition: 'REAL NOT NULL DEFAULT 0' },
      { name: 'unit', definition: "TEXT NOT NULL DEFAULT 'kg'" },
    ]);

    await db.execute(`
      CREATE INDEX IF NOT EXISTS idx_weight_entries_recorded_at
      ON weight_entries(recorded_at DESC);
    `);

    await db.execute(`
      CREATE INDEX IF NOT EXISTS idx_weight_entries_date
      ON weight_entries(date DESC);
    `);

    await db.execute(`
      CREATE TABLE IF NOT EXISTS measurement_entries (
        date TEXT PRIMARY KEY NOT NULL,
        recorded_at INTEGER NOT NULL,
        bicep REAL,
        chest REAL,
        belly REAL,
        unit TEXT NOT NULL DEFAULT 'cm'
      );
    `);

    await db.execute(`
      CREATE INDEX IF NOT EXISTS idx_measurement_entries_date
      ON measurement_entries(date DESC);
    `);

    await repairLegacyWorkoutSessions();
  })().catch((e) => {
    dbInitPromise = null;
    throw e;
  });

  return dbInitPromise;
}

type LegacyWeightEntry = {
  date?: string;
  weight?: number;
  unit?: string;
};

type LegacyMeasurementEntry = {
  date?: string;
  bicep?: number;
  chest?: number;
  belly?: number;
  unit?: string;
};

type LegacyWorkoutEntry = {
  id?: string;
  date?: string;
  startTime?: number;
  endTime?: number;
  duration?: number;
  startedAt?: string | number;
  completedAt?: string | number;
  durationSeconds?: number;
  xpEarned?: number;
  totalXP?: number;
  statXPEarned?: Record<string, number>;
  exercises?: unknown[];
};

function parseISODateToTimestamp(dateString: string | undefined): number {
  if (!dateString) return Date.now();
  const parsed = Date.parse(dateString);
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

function formatDateFromTimestamp(ts: number): string {
  try {
    return new Date(ts).toISOString().split('T')[0];
  } catch {
    return '';
  }
}

function kgFromWeight(weight: number, unit?: string): number {
  if (Number.isNaN(weight)) return 0;
  return unit === 'lb' ? weight * 0.45359237 : weight;
}

function stripHistoryFromMMKVKey(key: string): void {
  const raw = storage.getString(key);
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      'workoutHistory' in parsed ||
      'weightHistory' in parsed ||
      'measurementsHistory' in parsed
    ) {
      delete parsed.workoutHistory;
      delete parsed.weightHistory;
      delete parsed.measurementsHistory;
      storage.set(key, JSON.stringify(parsed));
    }
  } catch {
    // Ignore malformed backup
  }
}

async function insertWorkoutInTx(tx: Transaction, entry: LegacyWorkoutEntry): Promise<void> {
  const startTime =
    typeof entry.startTime === 'number'
      ? entry.startTime
      : typeof entry.startedAt === 'number'
        ? entry.startedAt
        : parseISODateToTimestamp(typeof entry.startedAt === 'string' ? entry.startedAt : entry.date);

  const endTime =
    typeof entry.endTime === 'number'
      ? entry.endTime
      : typeof entry.completedAt === 'number'
        ? entry.completedAt
        : typeof entry.completedAt === 'string'
          ? parseISODateToTimestamp(entry.completedAt)
          : null;

  const durationMs =
    typeof entry.duration === 'number'
      ? entry.duration
      : typeof entry.durationSeconds === 'number'
        ? entry.durationSeconds * 1000
        : endTime != null
          ? Math.max(0, endTime - startTime)
          : 0;

  const xpEarned =
    typeof entry.xpEarned === 'number'
      ? entry.xpEarned
      : typeof entry.totalXP === 'number'
        ? entry.totalXP
        : 0;

  const date = entry.date || formatDateFromTimestamp(startTime);
  const id = entry.id || `workout_${startTime}`;
  const statXpJson = JSON.stringify(entry.statXPEarned || {});
  const exercisesJson = JSON.stringify(Array.isArray(entry.exercises) ? entry.exercises : []);

  await tx.execute(
    `
      INSERT OR REPLACE INTO workout_sessions (
        id, date, started_at, completed_at, duration_ms, duration_seconds,
        xp_earned, total_xp, stat_xp_json, exercises_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      id,
      date,
      startTime,
      endTime,
      durationMs,
      Math.round(durationMs / 1000),
      xpEarned,
      xpEarned,
      statXpJson,
      exercisesJson,
    ],
  );
}

async function insertWeightInTx(tx: Transaction, entry: LegacyWeightEntry): Promise<void> {
  const date = entry.date || formatDateFromTimestamp(Date.now());
  const weight = Number(entry.weight ?? 0);
  if (Number.isNaN(weight)) return;
  const unit = entry.unit === 'lb' ? 'lb' : 'kg';
  const recordedAt = parseISODateToTimestamp(date);

  await tx.execute(
    `
      INSERT OR REPLACE INTO weight_entries (id, date, recorded_at, weight, weight_kg, unit, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    [date, date, recordedAt, weight, kgFromWeight(weight, unit), unit, null],
  );
}

async function insertMeasurementInTx(tx: Transaction, entry: LegacyMeasurementEntry): Promise<void> {
  const date = entry.date || formatDateFromTimestamp(Date.now());
  const recordedAt = parseISODateToTimestamp(date);
  const unit = entry.unit === 'in' ? 'in' : 'cm';

  await tx.execute(
    `
      INSERT OR REPLACE INTO measurement_entries (date, recorded_at, bicep, chest, belly, unit)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
    [
      date,
      recordedAt,
      entry.bicep ?? null,
      entry.chest ?? null,
      entry.belly ?? null,
      unit,
    ],
  );
}

export async function migrateHistoryFromMMKV(): Promise<boolean> {
  if (migrationPromise) return migrationPromise;

  migrationPromise = (async () => {
    await migrateDatabase();

    const saved = storage.getString(STORAGE_KEY);
    if (!saved) {
      if (!storage.getBoolean(MIGRATION_FLAG_KEY)) {
        markMigrationSucceeded(0, 0, 0);
        storage.set(MIGRATION_FLAG_KEY, true);
      }
      return false;
    }

    let state: Record<string, unknown>;
    try {
      state = JSON.parse(saved);
    } catch (e) {
      console.warn('Failed to parse existing MMKV state for migration', e);
      markMigrationFailed(e);
      storage.set(MIGRATION_FLAG_KEY, true);
      return false;
    }

    const weightHistory = Array.isArray(state.weightHistory)
      ? (state.weightHistory as LegacyWeightEntry[])
      : [];
    const workoutHistory = Array.isArray(state.workoutHistory)
      ? (state.workoutHistory as LegacyWorkoutEntry[])
      : [];
    const measurementsHistory = Array.isArray(state.measurementsHistory)
      ? (state.measurementsHistory as LegacyMeasurementEntry[])
      : [];

    const hasLegacyArrays =
      weightHistory.length > 0 || workoutHistory.length > 0 || measurementsHistory.length > 0;

    if (storage.getBoolean(MIGRATION_FLAG_KEY) && !hasLegacyArrays) {
      return false;
    }

    markMigrationAttempted();

    if (!hasLegacyArrays) {
      stripHistoryFromMMKVKey(STORAGE_KEY);
      stripHistoryFromMMKVKey(BACKUP_KEY);
      markMigrationSucceeded(0, 0, 0);
      storage.set(MIGRATION_FLAG_KEY, true);
      return false;
    }

    try {
      await db.transaction(async (tx) => {
        for (const entry of weightHistory) {
          await insertWeightInTx(tx, entry);
        }
        for (const entry of measurementsHistory) {
          await insertMeasurementInTx(tx, entry);
        }
        for (const entry of workoutHistory) {
          await insertWorkoutInTx(tx, entry);
        }
      });

      stripHistoryFromMMKVKey(STORAGE_KEY);
      stripHistoryFromMMKVKey(BACKUP_KEY);
      markMigrationSucceeded(
        weightHistory.length,
        workoutHistory.length,
        measurementsHistory.length,
      );
      storage.set(MIGRATION_FLAG_KEY, true);
      return true;
    } catch (e) {
      markMigrationFailed(e);
      console.error('History migration failed', e);
      throw e;
    }
  })().finally(() => {
    migrationPromise = null;
  });

  return migrationPromise;
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const EXERCISE_META_MAP = new Map<string, { baseXP: number; stat: string }>(
  (EXERCISES as Array<{ id: string; baseXP: number; stat: string }>).map((e) => [
    e.id,
    { baseXP: e.baseXP, stat: e.stat },
  ]),
);

/**
 * Repairs rows created by the initial op-sqlite migration, which read
 * `totalXP` / `durationSeconds` / `startedAt` / `completedAt` instead of
 * `xpEarned` / `duration` (ms) / `startTime` / `endTime`.
 */
async function repairLegacyWorkoutSessions(): Promise<void> {
  const result = await db.execute(`
    SELECT id, date, started_at, completed_at, duration_ms, duration_seconds,
           xp_earned, total_xp, stat_xp_json, exercises_json
    FROM workout_sessions
    WHERE (duration_ms = 0 AND duration_seconds > 10800)
       OR (duration_ms = 0 AND date = '' AND completed_at IS NULL AND duration_seconds > 0)
       OR (xp_earned = 0 AND total_xp = 0 AND exercises_json != '[]');
  `);

  const rows = getRows(result);
  if (rows.length === 0) return;

  await db.transaction(async (tx) => {
    for (const row of rows) {
      const id = String(row.id);
      const rawDurationMs = Number(row.duration_ms || 0);
      const rawDurationSec = Number(row.duration_seconds || 0);
      const rawStartedAt = Number(row.started_at || 0);
      const rawCompletedAt = row.completed_at == null ? null : Number(row.completed_at);
      const rawDate = row.date ? String(row.date) : '';

      const isMsInSecondsCol =
        rawDurationMs === 0 &&
        (rawDurationSec > 10800 ||
          (rawDate === '' && rawCompletedAt == null && rawDurationSec > 0));

      const fixedDurationMs = isMsInSecondsCol
        ? rawDurationSec
        : rawDurationMs > 0
          ? rawDurationMs
          : rawDurationSec * 1000;
      const fixedDurationSec = Math.round(fixedDurationMs / 1000);

      let fixedStartTime = rawStartedAt;
      let fixedEndTime = rawCompletedAt;
      if (fixedEndTime == null) {
        const idMatch = /^workout_(\d+)$/.exec(id);
        if (idMatch) {
          fixedEndTime = Number(idMatch[1]);
          fixedStartTime = fixedDurationMs > 0 ? fixedEndTime - fixedDurationMs : fixedEndTime;
        } else if (fixedDurationMs > 0 && fixedStartTime > 0) {
          fixedEndTime = fixedStartTime + fixedDurationMs;
        }
      }

      const fixedDate = rawDate || formatDateFromTimestamp(rawStartedAt || fixedStartTime || Date.now());

      let fixedXp =
        Number(row.xp_earned || 0) > 0
          ? Number(row.xp_earned)
          : Number(row.total_xp || 0);
      let fixedStatXpJson =
        typeof row.stat_xp_json === 'string' && row.stat_xp_json && row.stat_xp_json !== '{}'
          ? row.stat_xp_json
          : '{}';

      if (fixedXp === 0) {
        const exercises = safeParseJson<WorkoutExerciseEntry[]>(row.exercises_json, []);
        let recalcXP = 0;
        const recalcStats: Record<string, number> = {};
        for (const ex of exercises) {
          const meta = EXERCISE_META_MAP.get(ex.id);
          const sets = Number(ex.completedSets || 0);
          if (meta && sets > 0) {
            const earned = sets * meta.baseXP;
            recalcXP += earned;
            recalcStats[meta.stat] = (recalcStats[meta.stat] || 0) + earned;
          }
        }
        if (recalcXP > 0) {
          fixedXp = recalcXP;
          fixedStatXpJson = JSON.stringify(recalcStats);
        }
      }

      const changed =
        fixedDate !== rawDate ||
        fixedStartTime !== rawStartedAt ||
        fixedEndTime !== rawCompletedAt ||
        fixedDurationMs !== rawDurationMs ||
        fixedDurationSec !== rawDurationSec ||
        fixedXp !== Number(row.xp_earned || 0) ||
        fixedXp !== Number(row.total_xp || 0) ||
        fixedStatXpJson !== String(row.stat_xp_json || '{}');

      if (!changed) continue;

      await tx.execute(
        `
          UPDATE workout_sessions
          SET date = ?,
              started_at = ?,
              completed_at = ?,
              duration_ms = ?,
              duration_seconds = ?,
              xp_earned = ?,
              total_xp = ?,
              stat_xp_json = ?
          WHERE id = ?;
        `,
        [
          fixedDate,
          fixedStartTime,
          fixedEndTime,
          fixedDurationMs,
          fixedDurationSec,
          fixedXp,
          fixedXp,
          fixedStatXpJson,
          id,
        ],
      );
    }
  });
}

export async function insertWorkoutHistoryEntry(entry: WorkoutHistoryEntry): Promise<void> {
  await migrateDatabase();
  const durationMs = typeof entry.duration === 'number' ? entry.duration : 0;
  const xpEarned = typeof entry.xpEarned === 'number' ? entry.xpEarned : 0;

  await db.execute(
    `
      INSERT OR REPLACE INTO workout_sessions (
        id, date, started_at, completed_at, duration_ms, duration_seconds,
        xp_earned, total_xp, stat_xp_json, exercises_json
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
    [
      entry.id,
      entry.date,
      entry.startTime,
      entry.endTime,
      durationMs,
      Math.round(durationMs / 1000),
      xpEarned,
      xpEarned,
      JSON.stringify(entry.statXPEarned || {}),
      JSON.stringify(Array.isArray(entry.exercises) ? entry.exercises : []),
    ],
  );
}

export async function getWorkoutHistory(
  options: { limit?: number; offset?: number } = {},
): Promise<WorkoutHistoryEntry[]> {
  await migrateDatabase();
  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;

  const result = await db.execute(
    `
      SELECT id, date, started_at, completed_at, duration_ms, duration_seconds,
             xp_earned, total_xp, stat_xp_json, exercises_json
      FROM workout_sessions
      ORDER BY started_at DESC
      LIMIT ? OFFSET ?
    `,
    [limit, offset],
  );

  return getRows(result).map((row) => {
    const startTime = Number(row.started_at || 0);
    const durationMs =
      row.duration_ms != null && Number(row.duration_ms) > 0
        ? Number(row.duration_ms)
        : Number(row.duration_seconds || 0) * 1000;
    const xpEarned =
      row.xp_earned != null && Number(row.xp_earned) > 0
        ? Number(row.xp_earned)
        : Number(row.total_xp || 0);

    return {
      id: String(row.id),
      date: row.date ? String(row.date) : formatDateFromTimestamp(startTime),
      startTime,
      endTime: row.completed_at == null ? null : Number(row.completed_at),
      duration: durationMs,
      xpEarned,
      statXPEarned: safeParseJson<Record<string, number>>(row.stat_xp_json, {}),
      exercises: safeParseJson<WorkoutExerciseEntry[]>(row.exercises_json, []),
    };
  });
}

export async function getWorkoutHistoryCount(): Promise<number> {
  await migrateDatabase();
  const result = await db.execute('SELECT COUNT(*) AS count FROM workout_sessions;');
  const rows = getRows(result);
  return rows.length > 0 ? Number(rows[0].count || 0) : 0;
}

/** Fetch only the recent sessions needed by the history charts, independent of list pagination. */
export async function getRecentWorkoutHistory(days = 14): Promise<WorkoutHistoryEntry[]> {
  await migrateDatabase();
  const startDate = new Date();
  startDate.setHours(0, 0, 0, 0);
  startDate.setDate(startDate.getDate() - Math.max(0, days - 1));
  const date = formatDateFromTimestamp(startDate.getTime());
  const result = await db.execute(
    `SELECT id, date, started_at, completed_at, duration_ms, duration_seconds,
            xp_earned, total_xp, stat_xp_json, exercises_json
     FROM workout_sessions
     WHERE date >= ?
     ORDER BY date DESC, started_at DESC`,
    [date],
  );
  return getRows(result).map((row) => {
    const startTime = Number(row.started_at || 0);
    const durationMs = Number(row.duration_ms || 0) > 0
      ? Number(row.duration_ms)
      : Number(row.duration_seconds || 0) * 1000;
    const xpEarned = Number(row.xp_earned || 0) > 0
      ? Number(row.xp_earned)
      : Number(row.total_xp || 0);
    return {
      id: String(row.id),
      date: row.date ? String(row.date) : formatDateFromTimestamp(startTime),
      startTime,
      endTime: row.completed_at == null ? null : Number(row.completed_at),
      duration: durationMs,
      xpEarned,
      statXPEarned: safeParseJson<Record<string, number>>(row.stat_xp_json, {}),
      exercises: safeParseJson<WorkoutExerciseEntry[]>(row.exercises_json, []),
    };
  });
}

export async function upsertWeightHistoryEntry(entry: WeightHistoryEntry): Promise<void> {
  await migrateDatabase();
  const recordedAt = parseISODateToTimestamp(entry.date);
  const unit = entry.unit === 'lb' ? 'lb' : 'kg';

  await db.execute(
    `
      INSERT OR REPLACE INTO weight_entries (id, date, recorded_at, weight, weight_kg, unit, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    [
      entry.date,
      entry.date,
      recordedAt,
      entry.weight,
      kgFromWeight(entry.weight, unit),
      unit,
      null,
    ],
  );
}

export async function getWeightHistory(
  options: { limit?: number; offset?: number } = {},
): Promise<WeightHistoryEntry[]> {
  await migrateDatabase();
  const limit = options.limit ?? 500;
  const offset = options.offset ?? 0;

  const result = await db.execute(
    `
      SELECT id, date, recorded_at, weight, weight_kg, unit
      FROM weight_entries
      ORDER BY date DESC, recorded_at DESC
      LIMIT ? OFFSET ?
    `,
    [limit, offset],
  );

  return getRows(result).map((row) => {
    const unit = row.unit ? String(row.unit) : 'kg';
    const weight =
      row.weight != null && Number(row.weight) > 0
        ? Number(row.weight)
        : Number(row.weight_kg || 0);
    const date = row.date
      ? String(row.date)
      : formatDateFromTimestamp(Number(row.recorded_at || Date.now()));

    return { date, weight, unit };
  });
}

export async function upsertMeasurementHistoryEntry(
  entry: MeasurementHistoryEntry,
): Promise<void> {
  await migrateDatabase();
  const existingRes = await db.execute(
    'SELECT bicep, chest, belly, unit FROM measurement_entries WHERE date = ? LIMIT 1;',
    [entry.date],
  );
  const existing = getRows(existingRes)[0];

  const bicep = entry.bicep !== undefined ? entry.bicep : (existing?.bicep as number | null) ?? null;
  const chest = entry.chest !== undefined ? entry.chest : (existing?.chest as number | null) ?? null;
  const belly = entry.belly !== undefined ? entry.belly : (existing?.belly as number | null) ?? null;
  const unit = entry.unit || (existing?.unit as string) || 'cm';
  const recordedAt = parseISODateToTimestamp(entry.date);

  await db.execute(
    `
      INSERT OR REPLACE INTO measurement_entries (date, recorded_at, bicep, chest, belly, unit)
      VALUES (?, ?, ?, ?, ?, ?)
    `,
    [entry.date, recordedAt, bicep, chest, belly, unit],
  );
}

export async function getMeasurementHistory(
  options: { limit?: number; offset?: number } = {},
): Promise<MeasurementHistoryEntry[]> {
  await migrateDatabase();
  const limit = options.limit ?? 500;
  const offset = options.offset ?? 0;

  const result = await db.execute(
    `
      SELECT date, bicep, chest, belly, unit
      FROM measurement_entries
      ORDER BY date DESC
      LIMIT ? OFFSET ?
    `,
    [limit, offset],
  );

  return getRows(result).map((row) => {
    const out: MeasurementHistoryEntry = {
      date: String(row.date),
      unit: row.unit ? String(row.unit) : 'cm',
    };
    if (row.bicep != null) out.bicep = Number(row.bicep);
    if (row.chest != null) out.chest = Number(row.chest);
    if (row.belly != null) out.belly = Number(row.belly);
    return out;
  });
}

export async function clearAllHistory(): Promise<void> {
  await migrateDatabase();
  await db.transaction(async (tx) => {
    await tx.execute('DELETE FROM workout_sessions;');
    await tx.execute('DELETE FROM weight_entries;');
    await tx.execute('DELETE FROM measurement_entries;');
  });
}

export async function replaceAllHistory(data: {
  workoutHistory?: LegacyWorkoutEntry[];
  weightHistory?: LegacyWeightEntry[];
  measurementsHistory?: LegacyMeasurementEntry[];
}): Promise<void> {
  await migrateDatabase();
  const workouts = Array.isArray(data.workoutHistory) ? data.workoutHistory : [];
  const weights = Array.isArray(data.weightHistory) ? data.weightHistory : [];
  const measurements = Array.isArray(data.measurementsHistory) ? data.measurementsHistory : [];

  await db.transaction(async (tx) => {
    await tx.execute('DELETE FROM workout_sessions;');
    await tx.execute('DELETE FROM weight_entries;');
    await tx.execute('DELETE FROM measurement_entries;');

    for (const w of weights) {
      await insertWeightInTx(tx, w);
    }
    for (const m of measurements) {
      await insertMeasurementInTx(tx, m);
    }
    for (const s of workouts) {
      await insertWorkoutInTx(tx, s);
    }
  });
}

// Legacy compatibility helpers
export function insertWorkoutSession(session: WorkoutSession): Promise<void> {
  return db
    .execute(
      `
        INSERT OR REPLACE INTO workout_sessions (
          id, date, started_at, completed_at, duration_ms, duration_seconds,
          xp_earned, total_xp, stat_xp_json, exercises_json
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        session.id,
        formatDateFromTimestamp(session.startedAt),
        session.startedAt,
        session.completedAt,
        session.durationSeconds * 1000,
        session.durationSeconds,
        session.totalXP,
        session.totalXP,
        '{}',
        session.exercisesJson,
      ],
    )
    .then(() => undefined);
}

export async function getWorkoutSessions(
  options: { limit?: number; offset?: number } = {},
): Promise<WorkoutSession[]> {
  await migrateDatabase();
  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;

  const result = await db.execute(
    `
      SELECT id, started_at, completed_at, duration_seconds, total_xp, exercises_json
      FROM workout_sessions
      ORDER BY started_at DESC
      LIMIT ? OFFSET ?
    `,
    [limit, offset],
  );

  return getRows(result).map((row) => ({
    id: String(row.id),
    startedAt: Number(row.started_at),
    completedAt: row.completed_at == null ? null : Number(row.completed_at),
    durationSeconds: Number(row.duration_seconds),
    totalXP: Number(row.total_xp),
    exercisesJson: String(row.exercises_json),
  }));
}

export function insertWeightEntry(entry: WeightEntry): Promise<void> {
  return db
    .execute(
      `
        INSERT OR REPLACE INTO weight_entries (id, date, recorded_at, weight, weight_kg, unit, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `,
      [
        entry.id,
        formatDateFromTimestamp(entry.recordedAt),
        entry.recordedAt,
        entry.weightKg,
        entry.weightKg,
        'kg',
        entry.notes,
      ],
    )
    .then(() => undefined);
}

export async function getWeightEntries(
  options: { limit?: number; offset?: number } = {},
): Promise<WeightEntry[]> {
  await migrateDatabase();
  const limit = options.limit ?? 100;
  const offset = options.offset ?? 0;

  const result = await db.execute(
    `
      SELECT id, recorded_at, weight_kg, notes
      FROM weight_entries
      ORDER BY recorded_at DESC
      LIMIT ? OFFSET ?
    `,
    [limit, offset],
  );

  return getRows(result).map((row) => ({
    id: String(row.id),
    recordedAt: Number(row.recorded_at),
    weightKg: Number(row.weight_kg),
    notes: row.notes == null ? null : String(row.notes),
  }));
}

export function deleteWeightEntry(id: string): Promise<void> {
  return db.execute('DELETE FROM weight_entries WHERE id = ?', [id]).then(() => undefined);
}

export function deleteWorkoutSession(id: string): Promise<void> {
  return db.execute('DELETE FROM workout_sessions WHERE id = ?', [id]).then(() => undefined);
}
