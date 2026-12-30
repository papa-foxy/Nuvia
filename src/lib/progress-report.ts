/** Builds the "am I on track?" report from the user's saved data. */
import { calculateTargets, getCalorieCorrection, getUserCalculationContext } from './calculator';
import { assessProgress, type ProgressCheckin, type ProgressReport } from './progress-tracker';
import { weeklyWorkoutGoal } from './training-stats';
import type { ExerciseLog, Goal, Profile } from '@/types/database';
import type { WorkoutRoutine } from '@/types/routine';

export function buildProgressReport(params: {
  userId?: string;
  profile: Profile | null;
  goals: Goal | null;
  checkins: ProgressCheckin[];
  intakeByDay: Record<string, number>;
  logs: ExerciseLog[];
  routines: WorkoutRoutine[];
}): ProgressReport {
  const { userId, profile, goals, checkins, intakeByDay, logs, routines } = params;
  const calc = calculateTargets(getUserCalculationContext(profile, goals));
  const now = new Date();
  const since = now.getTime() - 14 * 86_400_000;
  const sign = calc.adjustment - getCalorieCorrection(userId) < 0 ? -1 : 1;
  return assessProgress({
    checkins,
    goal: profile?.goal || 'maintain_weight',
    targetWeightKg: Number(goals?.target_weight_kg) || Number(profile?.target_weight_kg) || null,
    calorieTarget: Number(goals?.calorie_target) || calc.calorie_target,
    formulaTdee: calc.tdee,
    expectedKgPerWeek: calc.expected_pace_kg ? sign * calc.expected_pace_kg : 0,
    minCalories: calc.min_calories,
    intakeByDay,
    workoutsLast14Days: logs.filter((l) => l.created_at && new Date(l.created_at).getTime() >= since).length,
    plannedWorkoutsPerWeek: weeklyWorkoutGoal(routines),
    now,
  });
}
