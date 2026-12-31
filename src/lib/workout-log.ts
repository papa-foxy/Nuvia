/** Reads facts from saved activities, whichever version of Nuvia saved them. */
import type { ExerciseLog } from '@/types/database';
import type { ExercisePerformance } from '@/types/routine';
import { countProgress } from './workout-session';

/** The user's local calendar day an activity belongs to (YYYY-MM-DD). */
export function logDay(log: ExerciseLog): string {
  const d = log.created_at ? new Date(log.created_at) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The account stores routines as "manual", so the routine id is what identifies one. */
export const isRoutineLog = (log: ExerciseLog) => log.source === 'routine' || Boolean(log.ai_analysis?.routine_id);

export function performancesOf(log: ExerciseLog): ExercisePerformance[] {
  const p = log.ai_analysis?.actual_performance;
  return Array.isArray(p) ? (p as ExercisePerformance[]).filter((x) => Array.isArray(x?.sets)) : [];
}

export interface WorkoutCompletion {
  doneExercises: number;
  totalExercises: number;
  doneSets?: number;
  totalSets?: number;
  isPartial: boolean;
}

/** How much of a routine was done. Counted from the sets when they were saved. */
export function workoutCompletion(log: ExerciseLog): WorkoutCompletion | null {
  const perf = performancesOf(log);
  if (perf.length > 0) {
    const c = countProgress(perf.map((p) => p.sets));
    return { ...c, isPartial: c.doneExercises < c.totalExercises };
  }
  const done = Number(log.ai_analysis?.executed_count);
  const total = Number(log.ai_analysis?.total_exercises);
  if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0) return null;
  return { doneExercises: done, totalExercises: total, isPartial: done < total };
}
