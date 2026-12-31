/**
 * What to do next time for one exercise. How the sets went decides; how the
 * workout felt only adjusts it. One bad day never lowers a weight.
 */
import type { ExerciseLog } from '@/types/database';
import type { LoggedSet, WorkoutFeeling } from '@/types/routine';
import { EXERCISE_CATALOG } from './exercise-catalog';
import { formatAmount, parseRepTarget, type RepTarget } from './rep-target';
import { performancesOf } from './workout-log';

export interface PastSession {
  date: string;
  /** Sets that were ticked. */
  done: LoggedSet[];
  plannedSets: number;
  /** The reps text at the time, when it was saved. */
  target?: string;
  feeling?: WorkoutFeeling;
  pain: boolean;
}

export interface Suggestion {
  kind: 'heavier' | 'lighter' | 'more' | 'same' | 'pain';
  /** Weight for each dumbbell (or the whole weight otherwise). Missing for bodyweight. */
  weightKg?: number;
  /** Reps or seconds to aim for in every set. */
  amount: number;
  headline: string;
  reason: string;
  /** The weight used last time, for "Keep 7.5 kg". */
  lastWeightKg?: number;
  /** False when it only says to repeat what is already filled in. */
  changes: boolean;
}

/** How many dumbbells an exercise uses at once: 0 when it uses none. */
export function dumbbellsUsed(name: string): 0 | 1 | 2 {
  const n = name.toLowerCase();
  const equipment = EXERCISE_CATALOG.find((c) => c.name.toLowerCase() === n)?.equipment.toLowerCase() || '';
  if (!/dumbbell|goblet/.test(n) && !/dumbbell/.test(equipment)) return 0;
  if (/goblet|one[- ]arm|single[- ]arm|crunch|twist|pullover|overhead tricep|concentration|swing/.test(n)) return 1;
  return /dumbbell(?!s)/.test(equipment) ? 1 : 2;
}

const kg = (w: number) => `${Math.round(w * 100) / 100} kg`;

/** "7.5 kg", or "7.5 kg each" when one is held in each hand. */
export const weightLabel = (weight: number, dumbbells: 0 | 1 | 2) => (dumbbells === 2 ? `${kg(weight)} each` : kg(weight));

/** "15 kg total" for two dumbbells, otherwise nothing. */
export const totalLabel = (weight: number | undefined, dumbbells: 0 | 1 | 2) =>
  weight && dumbbells === 2 ? `${kg(weight)} each · ${kg(weight * 2)} total` : null;

/** Past sessions of one exercise, newest first. */
export function exerciseHistory(logs: ExerciseLog[], name: string): PastSession[] {
  const wanted = name.trim().toLowerCase();
  const out: PastSession[] = [];
  for (const log of logs) {
    for (const p of performancesOf(log)) {
      if ((p.name || '').trim().toLowerCase() !== wanted) continue;
      const done = p.sets.filter((s) => s.completed);
      if (done.length === 0 && !p.pain) continue;
      out.push({
        date: log.created_at || '',
        done,
        plannedSets: p.sets.length,
        target: p.target_reps,
        feeling: log.ai_analysis?.feeling,
        pain: Boolean(p.pain),
      });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** Every dumbbell weight the user has logged, lightest first. */
export function loggedDumbbells(logs: ExerciseLog[]): number[] {
  const found = new Set<number>();
  for (const log of logs) {
    for (const p of performancesOf(log)) {
      if (!dumbbellsUsed(p.name || '')) continue;
      for (const s of p.sets) if (s.completed && Number(s.weight_kg) > 0) found.add(Number(s.weight_kg));
    }
  }
  return [...found].sort((a, b) => a - b);
}

/** The weight used for most sets; the heavier one on a tie. */
export function workingWeight(sets: LoggedSet[]): number | undefined {
  const count = new Map<number, number>();
  for (const s of sets) if (Number(s.weight_kg) > 0) count.set(Number(s.weight_kg), (count.get(Number(s.weight_kg)) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
}

type Result = 'top' | 'within' | 'below';

function judge(s: PastSession, fallback: RepTarget): Result {
  const target = s.target ? parseRepTarget(s.target) : fallback;
  if (s.done.length < s.plannedSets) return 'below';
  if (target.open) return 'within';
  if (s.done.every((x) => x.reps >= target.max)) return 'top';
  return s.done.every((x) => x.reps >= target.min) ? 'within' : 'below';
}

function neighbours(weight: number, owned: number[] | null, logged: number[]) {
  const step = weight < 10 ? 1 : weight < 20 ? 2 : 2.5;
  const list = owned?.length ? owned : logged;
  const up = list.filter((w) => w > weight).sort((a, b) => a - b)[0];
  const down = list.filter((w) => w < weight).sort((a, b) => b - a)[0];
  // Only guess a weight while the user hasn't said which ones they own.
  if (owned?.length) return { up, down };
  return { up: up ?? weight + step, down: down ?? (weight - step > 0 ? weight - step : undefined) };
}

export function suggestNext(p: {
  name: string;
  reps: string;
  history: PastSession[];
  /** Dumbbells the user said they own, or null when they haven't been asked. */
  owned: number[] | null;
  /** Dumbbells seen in past workouts. */
  logged?: number[];
}): Suggestion | null {
  const last = p.history[0];
  if (!last) return null;
  const target = parseRepTarget(p.reps);
  const hands = dumbbellsUsed(p.name);
  const timed = target.unit === 'sec';
  const show = (w: number) => weightLabel(w, hands);
  const weight = timed ? undefined : workingWeight(last.done);
  const got = last.done.map((s) => s.reps);
  const lowest = got.length ? Math.min(...got) : target.min;
  const rejected = last.feeling === 'hard' || last.feeling === 'too_hard';
  const result = judge(last, target);
  const did = `Last time: ${got.join(', ')} ${timed ? 'sec' : 'reps'}${weight ? ` at ${show(weight)}` : ''}`;
  const { up, down } = weight
    ? neighbours(weight, hands ? p.owned : null, hands ? p.logged || [] : [])
    : { up: undefined, down: undefined };
  const base = { lastWeightKg: weight, weightKg: weight };

  if (last.pain) {
    if (weight && down) {
      return { ...base, kind: 'pain', weightKg: down, amount: target.min, changes: true, headline: `Go lighter: ${show(down)}`, reason: 'This one hurt last time. Swap it if it still does.' };
    }
    return { ...base, kind: 'pain', amount: target.min, changes: false, headline: 'Take it easy here', reason: 'This one hurt last time. Do fewer, or swap it if it still does.' };
  }

  if (result === 'below') {
    const before = p.history[1];
    const twice =
      before && !before.pain && judge(before, target) === 'below' && workingWeight(before.done) === weight;
    if (weight && twice && down) {
      return { ...base, kind: 'lighter', weightKg: down, amount: target.min, changes: true, headline: `Drop to ${show(down)}`, reason: `${did}. That's two workouts in a row short of the target.` };
    }
    return {
      ...base,
      kind: 'same',
      amount: target.min,
      changes: false,
      headline: weight ? `Stay at ${show(weight)}` : `Aim for ${formatAmount(target.min, target.unit)} again`,
      reason: `${did}. One hard day changes nothing.`,
    };
  }

  // Every rep done but it was a struggle: once more, then move on unless it was too hard again.
  const struggledBefore =
    p.history[1] && judge(p.history[1], target) === 'top' && workingWeight(p.history[1].done) === weight && rejected;
  if (rejected && !(struggledBefore && last.feeling === 'hard' && result === 'top')) {
    if (last.feeling === 'too_hard' || result === 'top') {
      return {
        ...base,
        kind: 'same',
        amount: lowest,
        changes: false,
        headline: weight ? `Stay at ${show(weight)} once more` : `Repeat ${formatAmount(lowest, target.unit)} once more`,
        reason: `${did}. You finished every set, but it felt ${last.feeling === 'hard' ? 'hard' : 'too hard'}.`,
      };
    }
  }

  if (timed) {
    return { ...base, kind: 'more', amount: lowest + 5, changes: true, headline: `Hold for ${lowest + 5} sec`, reason: `${did}. Add 5 seconds.` };
  }

  if (result === 'top') {
    if (weight && up) {
      const big = up / weight > 1.12;
      return {
        ...base,
        kind: 'heavier',
        weightKg: up,
        amount: target.min,
        changes: true,
        headline: `Go up to ${show(up)}`,
        reason: `${did}.${big ? ` It's a big step, so try your first set and go back to ${kg(weight)} if it's too heavy.` : ''}`,
      };
    }
    const more = lowest + (weight ? 1 : 2);
    return {
      ...base,
      kind: 'more',
      amount: more,
      changes: true,
      headline: `Aim for ${formatAmount(more, 'reps')}`,
      reason: weight ? `${did}. That's your heaviest, so add reps.` : `${did}.`,
    };
  }

  return {
    ...base,
    kind: 'more',
    amount: lowest + 1,
    changes: true,
    headline: weight ? `${show(weight)}, aim for ${lowest + 1} reps` : `Aim for ${lowest + 1} reps`,
    reason: `${did}.`,
  };
}

/** "Last" line under an exercise: "7.5 kg each · 12, 12, 12 reps" */
export function lastTimeLabel(last: PastSession | undefined, name: string, reps: string): string | null {
  if (!last || last.done.length === 0) return null;
  const unit = parseRepTarget(last.target || reps).unit;
  const w = unit === 'sec' ? undefined : workingWeight(last.done);
  return `${w ? `${weightLabel(w, dumbbellsUsed(name))} · ` : ''}${last.done.map((s) => s.reps).join(', ')} ${unit}`;
}
