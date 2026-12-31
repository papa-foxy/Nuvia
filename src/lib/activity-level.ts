/**
 * Checks the activity level the user chose against the workouts they log.
 * One level too high adds about 300 kcal a day to the plan, which is enough to
 * hide a whole week's fat loss, so this matters more than any other input.
 */
import type { ActivityLevel } from '@/types/database';

const DAY_MS = 86_400_000;
const WINDOW_WEEKS = 6;
/** Shorter entries do not count as a workout day. */
const MIN_MINUTES = 15;

export interface ActivityEvidence {
  /** Average days a week with a workout, one decimal. */
  workoutDaysPerWeek: number;
  weeks: number;
  level: ActivityLevel;
}

/** Null when there is too little logging to say anything (a new user, or someone who does not log workouts). */
export function activityFromWorkouts(
  logs: { created_at?: string; duration_minutes: number | null }[],
  now: Date = new Date(),
): ActivityEvidence | null {
  const times = logs
    .filter((l) => l.created_at && Number(l.duration_minutes) >= MIN_MINUTES)
    .map((l) => new Date(l.created_at!).getTime())
    .filter((t) => t <= now.getTime());
  if (times.length === 0) return null;

  const daysLogging = (now.getTime() - Math.min(...times)) / DAY_MS;
  if (daysLogging < 21) return null;
  const weeks = Math.min(WINDOW_WEEKS, daysLogging / 7);
  const since = now.getTime() - weeks * 7 * DAY_MS;
  const days = new Set(times.filter((t) => t >= since).map((t) => new Date(t).toDateString())).size;
  if (days < 3) return null;

  const perWeek = days / weeks;
  const level: ActivityLevel =
    perWeek < 0.75 ? 'sedentary' : perWeek < 2.5 ? 'lightly_active' : perWeek < 5.5 ? 'moderately_active' : 'very_active';
  return { workoutDaysPerWeek: Math.round(perWeek * 10) / 10, weeks: Math.round(weeks), level };
}
