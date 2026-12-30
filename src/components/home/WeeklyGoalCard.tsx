'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { DataService } from '@/lib/data-service';
import { buildWeeklyGoal, goalDate, todayMessage, weekStartString, type WeekDay } from '@/lib/weekly-goal';
import type { ActivePlan } from '@/lib/calculator';
import { Card, ProgressBar } from '../ui';
import { WeighInRow } from '../progress/WeighInRow';
import { formatReachDate } from '../goals/WeeklyPacePicker';

const DAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const dayLabel = (d: WeekDay) => {
  const name = new Date(`${d.date}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' });
  const state = {
    upcoming: 'not here yet',
    none: 'nothing logged',
    low: 'too little logged to count',
    progress: 'in progress',
    hit: 'on target',
    over: d.share > 0 ? 'over target, counts in part' : 'over target',
  }[d.state];
  return `${name}: ${state}`;
};

/** The weekly pace the user chose, filled in one day at a time. */
export function WeeklyGoalCard({
  userId,
  todayKcal,
  plan,
  chosenPaceKg,
  currentKg,
  targetKg,
  refreshKey,
  onOpenGoals,
  onWeightLogged,
}: {
  userId: string | undefined;
  /** Calories eaten today, from the same source as the calorie ring. */
  todayKcal: number;
  plan: ActivePlan;
  /** The pace the updated plan would have, used when the saved target is out of date. */
  chosenPaceKg: number;
  currentKg: number | null;
  targetKg: number | null;
  refreshKey?: number;
  onOpenGoals: () => void;
  onWeightLogged?: () => Promise<void> | void;
}) {
  const [intake, setIntake] = useState<Record<string, number>>({});

  useEffect(() => {
    let cancelled = false;
    DataService.getDailyIntake(userId, weekStartString())
      .then((byDay) => {
        if (!cancelled) setIntake(byDay);
      })
      .catch((e) => console.warn('[Home] weekly intake load failed:', e));
    return () => {
      cancelled = true;
    };
  }, [userId, refreshKey]);

  const goal = useMemo(() => {
    const base = { calorieTarget: plan.calorieTarget, paceKg: plan.paceKg, direction: plan.direction };
    const today = buildWeeklyGoal({ ...base, intakeByDay: {} }).today.date;
    return buildWeeklyGoal({ ...base, intakeByDay: { ...intake, [today]: todayKcal } });
  }, [plan, intake, todayKcal]);

  const message = todayMessage(goal, plan.calorieTarget, plan.direction);
  const reach = currentKg ? goalDate(currentKg, targetKg, plan.paceKg, plan.direction) : null;
  const verb = plan.direction < 0 ? 'lose' : 'gain';
  const paceChanged = plan.outOfDate && Math.abs(chosenPaceKg - plan.paceKg) >= 0.05;

  return (
    <Card as="section" aria-label="This week's goal" className="p-5">
      <button type="button" onClick={onOpenGoals} className="-my-2 py-2 w-full flex items-center justify-between gap-3 text-left cursor-pointer">
        <h2 className="text-sm font-bold text-fg">
          {plan.direction === 0 ? 'Days on target this week' : `This week: ${verb} ${plan.paceKg} kg`}
        </h2>
        <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-muted">
          Change
          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </button>

      <div className="mt-3 flex items-baseline justify-between gap-3">
        <p className="text-[28px] leading-none font-bold text-fg tabular-nums tracking-tight">
          {plan.direction === 0 ? goal.daysHit : goal.earnedKg}
          <span className="ml-1 text-sm font-semibold text-muted tracking-normal">
            {plan.direction === 0 ? 'of 7 days' : `of ${goal.goalKg} kg`}
          </span>
        </p>
        {plan.direction !== 0 && (
          <p className="text-xs text-muted tabular-nums">
            {goal.daysHit} {goal.daysHit === 1 ? 'day' : 'days'} on target
          </p>
        )}
      </div>

      <ProgressBar
        value={plan.direction === 0 ? goal.daysHit : goal.earnedKg * 100}
        max={plan.direction === 0 ? 7 : goal.goalKg * 100}
        tone="activity"
        label="Weekly goal progress"
        className="mt-3 !h-2"
      />

      <ol className="mt-4 grid grid-cols-7">
        {goal.days.map((d, i) => (
          <li key={d.date} aria-label={dayLabel(d)} className="flex flex-col items-center gap-1.5">
            <span aria-hidden="true" className={`text-[11px] ${d.isToday ? 'font-bold text-fg' : 'text-muted'}`}>
              {DAY_LETTERS[i]}
            </span>
            <span
              aria-hidden="true"
              className={`w-7 h-7 rounded-full flex items-center justify-center ${
                d.state === 'hit'
                  ? 'bg-activity text-on-accent'
                  : d.state === 'over' && d.share > 0
                  ? 'border-2 border-activity'
                  : d.state === 'over'
                  ? 'border-2 border-calories'
                  : d.isToday
                  ? 'border-2 border-fg'
                  : d.state === 'upcoming'
                  ? 'border border-line'
                  : 'bg-elevated'
              }`}
            >
              {d.state === 'hit' && <Check className="w-4 h-4 stroke-[3]" />}
            </span>
          </li>
        ))}
      </ol>

      <div className="mt-4 pt-4 border-t border-line" aria-live="polite">
        <p className="text-[15px] font-bold text-fg">{message.title}</p>
        <p className="mt-0.5 text-[13px] text-muted leading-relaxed">
          {message.body}
          {reach && targetKg ? ` Keep this pace and you reach ${targetKg} kg around ${formatReachDate(reach)}.` : ''}
        </p>
        {paceChanged && (
          <button type="button" onClick={onOpenGoals} className="mt-1 -mb-2 py-2 text-[13px] font-semibold text-green-ink text-left cursor-pointer">
            Your target can be updated to {chosenPaceKg} kg a week
          </button>
        )}
      </div>

      <div className="mt-4 pt-4 border-t border-line">
        <WeighInRow userId={userId} refreshKey={refreshKey} onSaved={onWeightLogged} />
      </div>
    </Card>
  );
}
