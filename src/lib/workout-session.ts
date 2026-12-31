/**
 * One workout from start to finish: its clocks, its sets, and the copy kept on
 * the phone while it is running.
 *
 * The clocks store moments in time instead of counting ticks, so they are still
 * right after the phone was locked or the app was closed.
 */
import type { ExerciseLog } from '@/types/database';
import type { ExercisePerformance, LoggedSet, RoutineExercise, WorkoutFeeling, WorkoutRoutine } from '@/types/routine';
import { parseRepTarget } from './rep-target';
import { calculateWorkoutCalories } from './calorie-calculator';

/* ── Clock ──────────────────────────────────────────────────────────────── */

export interface WorkoutClock {
  status: 'idle' | 'active' | 'paused';
  /** Time already counted before `since`. */
  workedMs: number;
  /** When the current running stretch began. */
  since: number | null;
  /** When the rest ends, while the workout is running. */
  restEndsAt: number | null;
  /** Rest still left, while the workout is paused. */
  restLeftMs: number | null;
  /** Last time something was started, ticked or changed. */
  lastActivityAt: number;
}

/** With nothing touched for this long, the workout was forgotten, not running. */
export const FORGOTTEN_AFTER_MS = 60 * 60_000;

export const newClock = (now: number): WorkoutClock => ({
  status: 'idle',
  workedMs: 0,
  since: null,
  restEndsAt: null,
  restLeftMs: null,
  lastActivityAt: now,
});

export const elapsedMs = (c: WorkoutClock, now: number) =>
  c.workedMs + (c.status === 'active' && c.since !== null ? Math.max(0, now - c.since) : 0);

export const restLeft = (c: WorkoutClock, now: number): number =>
  Math.max(0, c.status === 'active' ? (c.restEndsAt ?? 0) - now : c.restLeftMs ?? 0);

/** Starts a new workout or continues a paused one. Rest carries on where it stopped. */
export function resumeClock(c: WorkoutClock, now: number): WorkoutClock {
  if (c.status === 'active') return c;
  return {
    ...c,
    status: 'active',
    since: now,
    restEndsAt: c.restLeftMs ? now + c.restLeftMs : null,
    restLeftMs: null,
    lastActivityAt: now,
  };
}

/** Stops the workout clock and the rest clock together. */
export function pauseClock(c: WorkoutClock, now: number): WorkoutClock {
  if (c.status !== 'active') return c;
  return {
    ...c,
    status: 'paused',
    workedMs: elapsedMs(c, now),
    since: null,
    restLeftMs: restLeft(c, now) || null,
    restEndsAt: null,
  };
}

/** Begins a rest. Doing a set means the workout is on, so a paused clock runs again. */
export function startRest(c: WorkoutClock, seconds: number, now: number): WorkoutClock {
  const on = resumeClock(c, now);
  return { ...on, restEndsAt: seconds > 0 ? now + seconds * 1000 : null, lastActivityAt: now };
}

export function adjustRest(c: WorkoutClock, deltaSeconds: number, now: number): WorkoutClock {
  const left = Math.max(0, restLeft(c, now) + deltaSeconds * 1000);
  return c.status === 'active' ? { ...c, restEndsAt: left ? now + left : null } : { ...c, restLeftMs: left || null };
}

export const skipRest = (c: WorkoutClock): WorkoutClock => ({ ...c, restEndsAt: null, restLeftMs: null });

/** Stops a clock that was left running for over an hour, back at the last thing that was logged. */
export function stopIfForgotten(c: WorkoutClock, now: number): WorkoutClock {
  if (c.status !== 'active' || now - c.lastActivityAt <= FORGOTTEN_AFTER_MS) return c;
  return skipRest(pauseClock(c, Math.max(c.since ?? c.lastActivityAt, c.lastActivityAt)));
}

/* ── Sets ───────────────────────────────────────────────────────────────── */

export type SessionSets = Record<string, LoggedSet[]>;

export function plannedSets(ex: RoutineExercise): LoggedSet[] {
  const target = parseRepTarget(ex.reps);
  return Array.from({ length: Math.max(1, Number(ex.sets) || 3) }, (_, i) => ({
    set_number: i + 1,
    reps: target.min,
    weight_kg: ex.target_weight_kg || undefined,
    completed: false,
  }));
}

/** Sets for every exercise in the routine, keeping what was already logged. */
export function setsForRoutine(routine: WorkoutRoutine, existing: SessionSets = {}): SessionSets {
  return Object.fromEntries(routine.exercises.map((ex) => [ex.id, existing[ex.id] ?? plannedSets(ex)]));
}

export interface SetProgress {
  doneSets: number;
  totalSets: number;
  /** Exercises with at least half of their sets done. */
  doneExercises: number;
  totalExercises: number;
}

export const isExerciseDone = (sets: { completed?: boolean }[]) =>
  sets.length > 0 && sets.filter((s) => s.completed).length * 2 >= sets.length;

export function countProgress(perExercise: { completed?: boolean }[][]): SetProgress {
  return {
    doneSets: perExercise.reduce((n, sets) => n + sets.filter((s) => s.completed).length, 0),
    totalSets: perExercise.reduce((n, sets) => n + sets.length, 0),
    doneExercises: perExercise.filter(isExerciseDone).length,
    totalExercises: perExercise.length,
  };
}

/* ── The copy on the phone ──────────────────────────────────────────────── */

export interface ActiveWorkout {
  /** Id of the log this becomes. Fixed at the start, so saving twice can't make two. */
  logId: string;
  routine: WorkoutRoutine;
  sets: SessionSets;
  clock: WorkoutClock;
  /** Minutes chosen by hand in the review, instead of the clock's. */
  minutes: number | null;
  /** Suggestions already answered, by exercise id. */
  answered: Record<string, 'used' | 'kept'>;
  savedAt: number;
}

const activeKey = (userId?: string) => `nuvia_active_workout_${userId || 'demo'}`;

/** A v4 UUID, also where crypto.randomUUID is missing (plain http on a local network). */
export function newLogId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function newWorkout(routine: WorkoutRoutine, now: number): ActiveWorkout {
  return { logId: newLogId(), routine, sets: setsForRoutine(routine), clock: newClock(now), minutes: null, answered: {}, savedAt: now };
}

/** Reads a stored workout, including one saved by an earlier version of Nuvia. */
export function parseActiveWorkout(raw: string | null, now: number): ActiveWorkout | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw);
    if (!s?.routine?.exercises) return null;
    if (s.clock && s.sets) {
      return { ...s, answered: s.answered || {}, minutes: s.minutes ?? null, clock: stopIfForgotten(s.clock, now) };
    }
    if (!s.sessionSets) return null;
    const last = Number(s.lastSavedAt) || now;
    const worked = (Number(s.elapsedSeconds) || 0) * 1000;
    const running = s.status === 'active';
    return {
      logId: newLogId(),
      routine: s.routine,
      sets: setsForRoutine(s.routine, s.sessionSets),
      clock: stopIfForgotten(
        { ...newClock(last), status: running ? 'active' : 'paused', workedMs: worked, since: running ? last : null },
        now,
      ),
      minutes: s.hasManuallyAdjusted ? Number(s.durationMinutes) || null : null,
      answered: {},
      savedAt: last,
    };
  } catch {
    return null;
  }
}

export function readActiveWorkout(userId?: string, now = Date.now()): ActiveWorkout | null {
  try {
    return parseActiveWorkout(localStorage.getItem(activeKey(userId)), now);
  } catch {
    return null;
  }
}

/** False when the phone refused to store it (storage full or blocked). */
export function writeActiveWorkout(userId: string | undefined, workout: ActiveWorkout): boolean {
  try {
    localStorage.setItem(activeKey(userId), JSON.stringify({ ...workout, savedAt: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function clearActiveWorkout(userId?: string) {
  try {
    localStorage.removeItem(activeKey(userId));
  } catch {
    /* storage unavailable */
  }
}

/* ── Finishing ──────────────────────────────────────────────────────────── */

export const workoutProgress = (w: ActiveWorkout) => countProgress(w.routine.exercises.map((ex) => w.sets[ex.id] || []));

export const workoutMinutes = (w: ActiveWorkout, now: number) =>
  w.minutes ?? Math.max(1, Math.round(elapsedMs(w.clock, now) / 60_000));

/** Nothing done burns nothing. */
export function workoutCalories(w: ActiveWorkout, userWeightKg: number | null | undefined, now: number): number {
  const p = workoutProgress(w);
  if (p.doneSets === 0) return 0;
  return calculateWorkoutCalories({
    userWeightKg: Number(userWeightKg) || 70,
    durationMinutes: workoutMinutes(w, now),
    focus: w.routine.focus,
    executedExercisesCount: Math.max(1, p.doneExercises),
    totalSetsExecuted: p.doneSets,
  });
}

/** When it was finished: now, or when it was last touched if it is saved much later. */
export const finishedAt = (w: ActiveWorkout, now: number) =>
  now - w.clock.lastActivityAt > FORGOTTEN_AFTER_MS ? w.clock.lastActivityAt : now;

export interface CheckIn {
  feeling: WorkoutFeeling | null;
  /** Exercise ids that hurt; null when the question was skipped. */
  pain: string[] | null;
}

/** The same saved workout, with how it felt. */
export function addCheckIn(log: ExerciseLog, checkIn: CheckIn): ExerciseLog {
  const { feeling, pain } = checkIn;
  return {
    ...log,
    ai_analysis: {
      ...log.ai_analysis,
      actual_performance: (log.ai_analysis?.actual_performance || []).map((perf: ExercisePerformance) =>
        pain?.includes(perf.exercise_id) ? { ...perf, pain: true } : perf,
      ),
      ...(feeling ? { feeling } : {}),
      ...(pain ? { pain: pain.length > 0 } : {}),
    },
  };
}

export function buildWorkoutLog(p: {
  workout: ActiveWorkout;
  userId: string;
  title: string;
  userWeightKg?: number | null;
  checkIn: CheckIn;
  now: number;
}): ExerciseLog {
  const { workout: w, checkIn, now } = p;
  const progress = workoutProgress(w);
  const minutes = workoutMinutes(w, now);
  const calories = workoutCalories(w, p.userWeightKg, now);
  const performance: ExercisePerformance[] = w.routine.exercises.map((ex) => ({
    exercise_id: ex.id,
    name: ex.name,
    target_muscle: ex.target_muscle,
    sets: w.sets[ex.id] || [],
    target_reps: ex.reps,
    unit: parseRepTarget(ex.reps).unit,
    ...(checkIn.pain?.includes(ex.id) ? { pain: true } : {}),
  }));
  const names = w.routine.exercises.filter((ex) => (w.sets[ex.id] || []).some((s) => s.completed)).map((ex) => ex.name);
  return {
    id: w.logId,
    user_id: p.userId,
    exercise_type: p.title,
    duration_minutes: minutes,
    intensity: 'moderate',
    distance_km: null,
    calories_burned: calories,
    source: 'routine',
    description: `Completed ${progress.doneSets}/${progress.totalSets} sets (${progress.doneExercises}/${progress.totalExercises} exercises) in ${minutes} mins: ${names.join(', ') || p.title}`,
    confidence: 'high',
    ai_analysis: {
      routine_id: w.routine.id,
      routine_title: w.routine.title,
      executed_count: progress.doneExercises,
      total_exercises: progress.totalExercises,
      completed_sets: progress.doneSets,
      total_sets: progress.totalSets,
      calories,
      user_adjusted_duration: w.minutes !== null,
      actual_performance: performance,
      ...(checkIn.feeling ? { feeling: checkIn.feeling } : {}),
      ...(checkIn.pain ? { pain: checkIn.pain.length > 0 } : {}),
    },
    created_at: new Date(finishedAt(w, now)).toISOString(),
  };
}
