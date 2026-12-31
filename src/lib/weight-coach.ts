/**
 * Weekly weigh-ins: whether one is due, how the weight moved week by week, and
 * the short summary the AI coach reads. Pure functions, no I/O.
 */
import type { ProgressReport } from './progress-tracker';

export interface WeighIn {
  date: string; // YYYY-MM-DD
  weight_kg: number;
  energy?: number | null;
  note?: string | null;
}

const DAY_MS = 86_400_000;
const dayNumber = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / DAY_MS);
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Monday of the week a date falls in. */
function mondayOf(date: string): string {
  const n = dayNumber(date);
  const weekday = (((n + 3) % 7) + 7) % 7; // 1 Jan 1970 was a Thursday; 0 = Monday
  return new Date((n - weekday) * DAY_MS).toISOString().slice(0, 10);
}

/** The last weigh-in of each week, oldest first. */
export function weeklyWeights(checkins: WeighIn[], weeks = 8): { week: string; date: string; weight_kg: number }[] {
  const byWeek = new Map<string, WeighIn>();
  for (const c of [...checkins].sort((a, b) => a.date.localeCompare(b.date))) byWeek.set(mondayOf(c.date), c);
  return [...byWeek.entries()].slice(-weeks).map(([week, c]) => ({ week, date: c.date, weight_kg: c.weight_kg }));
}

export interface WeighInStatus {
  latest: WeighIn | null;
  daysSince: number | null;
  /** No weigh-in yet, or the last one is a week old. */
  due: boolean;
  /** Change from the previous week's weigh-in, and how many weeks apart they are. */
  change: { kg: number; weeks: number } | null;
}

export function weighInStatus(checkins: WeighIn[], today: string): WeighInStatus {
  const weeks = weeklyWeights(checkins, 2);
  const last = weeks[weeks.length - 1];
  if (!last) return { latest: null, daysSince: null, due: true, change: null };
  const latest = checkins.find((c) => c.date === last.date) ?? null;
  const daysSince = Math.max(0, dayNumber(today) - dayNumber(last.date));
  const previous = weeks.length === 2 ? weeks[0] : null;
  return {
    latest,
    daysSince,
    due: daysSince >= 7,
    change: previous
      ? {
          kg: round1(last.weight_kg - previous.weight_kg),
          weeks: Math.round((dayNumber(last.week) - dayNumber(previous.week)) / 7),
        }
      : null,
  };
}

/** What the coach needs to know about the user's weight. The first line stands on its own. */
export function weightContextForCoach(params: {
  checkins: WeighIn[];
  report: ProgressReport;
  targetKg: number | null;
  today: string;
  bodyFat?: { latest: number; change: number | null } | null;
}): string | null {
  const { checkins, report, targetKg, today } = params;
  const { latest, daysSince } = weighInStatus(checkins, today);
  if (!latest) return null;
  const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`;
  const lines = [
    report.summary,
    `Assessment: ${report.status === 'not_enough_data' ? 'not enough weigh-ins yet to judge the trend' : report.headline}.`,
    `Latest weigh-in: ${latest.weight_kg} kg on ${latest.date} (${daysSince === 0 ? 'today' : `${daysSince} days ago`}). Smoothed trend: ${report.trendWeightKg} kg.${targetKg ? ` Goal weight: ${targetKg} kg.` : ''}`,
    `Last weigh-in of each week (kg): ${weeklyWeights(checkins).map((w) => `${w.date}: ${w.weight_kg}`).join(', ')}.`,
    `Planned change: ${signed(report.expectedKgPerWeek)} kg a week.${report.actualKgPerWeek !== null ? ` Actual: ${signed(report.actualKgPerWeek)} kg a week.` : ''}`,
  ];
  if (report.projectedGoalDate && report.weeksToGoal) lines.push(`Goal weight at the current pace: around ${report.projectedGoalDate}.`);
  if (params.bodyFat) {
    lines.push(`Body fat, estimated from waist: about ${params.bodyFat.latest}%${params.bodyFat.change !== null ? ` (${signed(params.bodyFat.change)} points since the first measurement)` : ''}. It can be several points off, so discuss the change, not the number.`);
  }
  if (latest.energy) lines.push(`Energy at the last weigh-in: ${latest.energy} out of 5.`);
  const advice = report.recommendations.filter((r) => r.kind !== 'weigh_in').map((r) => r.title);
  if (advice.length) lines.push(`Nuvia's own suggestions: ${advice.join('; ')}.`);
  return lines.join('\n');
}
