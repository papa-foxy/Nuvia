/**
 * "This week's goal": turns the weekly pace the user chose (for example
 * 0.5 kg a week) into something they can complete one day at a time.
 *
 * Pure functions, no I/O.
 *
 * How a day counts:
 *  - Eating at the daily target is worth one seventh of the weekly pace.
 *  - A day over the target still counts for part of it while it stays on the
 *    right side of maintenance, so one big meal never wipes out a week.
 *  - Eating far below the target earns nothing extra, and a day with very
 *    little logged does not count: the app must never reward skipping meals.
 *
 * The result is an estimate from logged food. The weigh-in trend on the
 * Progress screen stays the real measurement.
 */

export type WeekDayState =
  | 'upcoming'
  | 'none' // nothing logged
  | 'low' // past day with too little logged to count
  | 'progress' // today, not at the target range yet
  | 'hit' // in the target range
  | 'over'; // above the target range

export interface WeekDay {
  date: string; // YYYY-MM-DD
  kcal: number;
  state: WeekDayState;
  /** Share of a full day's progress this day earned (0-1). */
  share: number;
  isToday: boolean;
}

export interface WeeklyGoalInput {
  calorieTarget: number;
  /** Planned change in kg/week, always positive; 0 when the goal is to hold steady. */
  paceKg: number;
  /** -1 losing, 1 gaining, 0 holding steady. */
  direction: -1 | 0 | 1;
  intakeByDay: Record<string, number>;
  now?: Date;
}

export interface WeeklyGoal {
  days: WeekDay[]; // Monday to Sunday
  today: WeekDay;
  daysHit: number;
  /** Estimated kg earned so far this week, never more than the weekly pace. */
  earnedKg: number;
  goalKg: number;
  /** What one full day at the target is worth. */
  dayKg: number;
}

const KCAL_PER_KG = 7700;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
const round2 = (n: number) => Math.round(n * 100) / 100;

const toDateString = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Monday of the week `now` is in. */
export function weekStart(now: Date = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
}

export function weekStartString(now: Date = new Date()): string {
  return toDateString(weekStart(now));
}

/** Lowest and highest calories that count as reaching the day's target. */
export function targetRange(calorieTarget: number, direction: -1 | 0 | 1): { min: number; max: number } {
  const [lo, hi] = direction < 0 ? [0.8, 1.05] : direction > 0 ? [0.95, 1.15] : [0.9, 1.1];
  return { min: Math.round(calorieTarget * lo), max: Math.round(calorieTarget * hi) };
}

export function buildWeeklyGoal(input: WeeklyGoalInput): WeeklyGoal {
  const now = input.now ?? new Date();
  const todayStr = toDateString(now);
  const { direction, calorieTarget } = input;
  const goalKg = direction === 0 ? 0 : Math.max(0, input.paceKg);
  const dailyGap = (goalKg * KCAL_PER_KG) / 7;
  const maintenance = calorieTarget - direction * dailyGap;
  const range = targetRange(calorieTarget, direction);
  const start = weekStart(now);

  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = toDateString(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
    const kcal = Math.max(0, Math.round(input.intakeByDay[date] || 0));
    const isToday = date === todayStr;

    let state: WeekDayState;
    if (date > todayStr) state = 'upcoming';
    else if (kcal === 0) state = 'none';
    else if (kcal < range.min) state = isToday ? 'progress' : 'low';
    else if (kcal <= range.max) state = 'hit';
    else state = 'over';

    let share = 0;
    if (state === 'hit' || state === 'over') {
      share = dailyGap > 0 ? clamp01((kcal - maintenance) / (calorieTarget - maintenance)) : state === 'hit' ? 1 : 0;
    }
    return { date, kcal, state, share, isToday };
  });

  const total = days.reduce((n, d) => n + d.share, 0);
  return {
    days,
    today: days.find((d) => d.isToday)!,
    daysHit: days.filter((d) => d.state === 'hit').length,
    earnedKg: round2((total * goalKg) / 7),
    goalKg,
    dayKg: round2(goalKg / 7),
  };
}

/** One short line that tells the user what to do next today. */
export function todayMessage(goal: WeeklyGoal, calorieTarget: number, direction: -1 | 0 | 1): { title: string; body: string } {
  const { today, dayKg } = goal;
  const left = calorieTarget - today.kcal;
  const kcal = (n: number) => `${Math.abs(Math.round(n)).toLocaleString('en-US')} kcal`;
  const worth = dayKg > 0 ? ` and today is worth about ${dayKg} kg` : ' to complete today';

  switch (today.state) {
    case 'hit':
      return {
        title: "Today's goal reached",
        body:
          left > 0
            ? `Nice work. You can still eat ${kcal(left)} and stay on target.`
            : 'Nice work. You are right at your target, so this is a good place to stop.',
      };
    case 'over':
      if (direction > 0) return { title: 'Plenty of fuel today', body: 'You passed your target, so today counts in full.' };
      if (today.share > 0) {
        return {
          title: `${kcal(left)} over, still moving forward`,
          body: 'You are below what your body burns, so today still counts for part of your goal.',
        };
      }
      return { title: 'Tomorrow is a fresh start', body: 'Today went over, and one day does not undo your week. Pick it up at your next meal.' };
    case 'progress':
      return direction > 0
        ? { title: `${kcal(left)} to go today`, body: `Reach ${calorieTarget.toLocaleString('en-US')} kcal${worth}.` }
        : { title: `${kcal(left)} left today`, body: `Finish close to ${calorieTarget.toLocaleString('en-US')} kcal${worth}.` };
    default:
      return { title: 'Log your first meal', body: `Finish close to ${calorieTarget.toLocaleString('en-US')} kcal${worth}.` };
  }
}

/** Date the target weight would be reached at the given pace, or null when it does not apply. */
export function goalDate(
  currentKg: number,
  targetKg: number | null | undefined,
  paceKg: number,
  direction: -1 | 0 | 1,
  now: Date = new Date()
): Date | null {
  if (!targetKg || !(currentKg > 0) || !(paceKg > 0) || direction === 0) return null;
  const toGo = (targetKg - currentKg) * direction;
  if (toGo <= 0) return null;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() + Math.ceil((toGo / paceKg) * 7));
  return d;
}
