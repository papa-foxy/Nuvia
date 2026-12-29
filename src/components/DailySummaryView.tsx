'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Flame, Sparkles, Utensils } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { DataService, getLocalDateString } from '@/lib/data-service';
import { DailySummary, Meal, ExerciseLog } from '@/types/database';
import { MacroDonutChart } from './MacroDonutChart';
import { DateFilterBar } from './DateFilterBar';
import { ScreenHeader } from './ScreenHeader';
import { DayItemsSummary } from './summary/DayItemsSummary';
import { Card, ProgressBar } from '@/components/ui';
import {
  NuviaCache,
  todaySummaryKey,
  todayMealsKey,
  todayActivityKey,
} from '@/lib/nuvia-cache';

export function DailySummaryView({ refreshKey }: { refreshKey?: number } = {}) {
  const { user, goals } = useAuth();
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateString());
  const [summary, setSummary] = useState<DailySummary | null>(null);
  const [meals, setMeals] = useState<Meal[]>([]);
  const [exercises, setExercises] = useState<ExerciseLog[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState(true);

  const prevRefreshKey = useRef<number | undefined>(refreshKey);
  const userId = user?.id;

  const fetchAndCache = useCallback(
    async (date: string, background = false) => {
      const [s, m, e] = await Promise.all([
        DataService.getDailySummary(userId, date),
        DataService.getMeals(userId, date),
        DataService.getExerciseLogs(userId, date),
      ]);
      const opts = { staleTime: 90_000, gcTime: 600_000 };
      NuviaCache.set(todaySummaryKey(userId, date), s, opts);
      NuviaCache.set(todayMealsKey(userId, date), m, opts);
      NuviaCache.set(todayActivityKey(userId, date), e, opts);
      setSummary(s);
      setMeals(m);
      setExercises(e);
      setIsInitialLoading(false);
    },
    [userId]
  );

  useEffect(() => {
    const forcedRefresh =
      prevRefreshKey.current !== undefined && refreshKey !== prevRefreshKey.current;
    prevRefreshKey.current = refreshKey;

    if (forcedRefresh) {
      NuviaCache.invalidate(todaySummaryKey(userId, selectedDate));
      NuviaCache.invalidate(todayMealsKey(userId, selectedDate));
      NuviaCache.invalidate(todayActivityKey(userId, selectedDate));
      fetchAndCache(selectedDate, false);
      return;
    }

    const cachedSummary  = NuviaCache.get<DailySummary | null>(todaySummaryKey(userId, selectedDate));
    const cachedMeals    = NuviaCache.get<Meal[]>(todayMealsKey(userId, selectedDate));
    const cachedActivity = NuviaCache.get<ExerciseLog[]>(todayActivityKey(userId, selectedDate));

    if (cachedSummary && cachedMeals && cachedActivity) {
      setSummary(cachedSummary.data);
      setMeals(cachedMeals.data);
      setExercises(cachedActivity.data);
      setIsInitialLoading(false);
      if (cachedSummary.isStale || cachedMeals.isStale || cachedActivity.isStale) {
        fetchAndCache(selectedDate, true);
      }
    } else {
      setIsInitialLoading(true);
      fetchAndCache(selectedDate, false);
    }
  }, [userId, selectedDate, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeDateBy = (days: number) => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const current = new Date(y, m - 1, d);
    current.setDate(current.getDate() + days);
    setSelectedDate(getLocalDateString(current));
  };

  const calorieTarget = goals?.calorie_target || 2200;
  const proteinTarget = goals?.protein_target || 150;
  const carbsTarget = goals?.carbohydrate_target || 250;
  const fatTarget = goals?.fat_target || 70;

  const caloriesConsumed = summary?.calories_consumed || 0;
  const caloriesBurned = summary?.calories_burned || 0;
  const proteinConsumed = summary?.protein_consumed || 0;
  const carbsConsumed = summary?.carbohydrate_consumed || 0;
  const fatConsumed = summary?.fat_consumed || 0;

  const dateLabel = new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="flex-1 flex flex-col pb-20 px-5 pt-4 w-full max-w-md mx-auto space-y-4">
      <div className="-mx-5">
        <ScreenHeader eyebrow="Your day at a glance" title="Summary" />
      </div>
      <DateFilterBar selectedDate={selectedDate} onDateChange={setSelectedDate} />

      {/* Primary Metrics (Calories Intake & Burned) */}
      <div className="grid grid-cols-2 gap-3">
        <Card as="div" className="p-4 flex flex-col min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 shrink-0 rounded-full bg-calories/20 text-calories-ink flex items-center justify-center" aria-hidden="true">
              <Utensils className="w-4 h-4" />
            </span>
            <p className="text-sm font-bold text-fg">Eaten</p>
          </div>
          <p className="mt-3 flex items-baseline gap-1">
            <span className="text-[28px] leading-none font-extrabold text-fg tracking-tight tabular-nums">
              {caloriesConsumed.toLocaleString()}
            </span>
            <span className="text-xs font-semibold text-muted">kcal</span>
          </p>
          <ProgressBar value={caloriesConsumed} max={calorieTarget} tone="calories" label="Calories eaten" className="mt-3" />
          <p className="mt-2 text-xs text-muted tabular-nums">of {calorieTarget.toLocaleString()} kcal goal</p>
        </Card>

        <Card as="div" className="p-4 flex flex-col min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 shrink-0 rounded-full bg-activity/25 text-activity-ink flex items-center justify-center" aria-hidden="true">
              <Flame className="w-4 h-4" />
            </span>
            <p className="text-sm font-bold text-fg">Burned</p>
          </div>
          <p className="mt-3 flex items-baseline gap-1">
            <span className="text-[28px] leading-none font-extrabold text-fg tracking-tight tabular-nums">
              {caloriesBurned.toLocaleString()}
            </span>
            <span className="text-xs font-semibold text-muted">kcal</span>
          </p>
          <ProgressBar
            value={summary?.exercise_minutes || 0}
            max={goals?.exercise_minutes_target || 45}
            tone="activity"
            label="Active minutes"
            className="mt-3"
          />
          <p className="mt-2 text-xs text-muted tabular-nums">
            {summary?.exercise_minutes || 0} of {goals?.exercise_minutes_target || 45} min active
          </p>
        </Card>
      </div>

      {/* Calorie split, macros against target, and goal rings */}
      <MacroDonutChart
        calories={caloriesConsumed}
        calorieTarget={calorieTarget}
        protein={proteinConsumed}
        proteinTarget={proteinTarget}
        carbs={carbsConsumed}
        carbsTarget={carbsTarget}
        fat={fatConsumed}
        fatTarget={fatTarget}
        exerciseMinutes={summary?.exercise_minutes || 0}
        exerciseTarget={goals?.exercise_minutes_target || 45}
      />

      {/* Nuvia Daily Summary Note */}
      <Card className="p-4 flex items-start gap-3">
        <span className="w-9 h-9 shrink-0 rounded-full bg-info/20 text-blue-ink flex items-center justify-center" aria-hidden="true">
          <Sparkles className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-fg">Nuvia day summary</p>
          <p className="mt-1 text-[13px] text-fg-soft leading-relaxed">
            {caloriesConsumed <= calorieTarget && proteinConsumed >= proteinTarget * 0.85
              ? "You maintained your calorie deficit and reached your protein threshold. Consistent execution today."
              : `Logged ${caloriesConsumed.toLocaleString()} kcal and ${proteinConsumed}g protein. Prioritize hitting protein earlier tomorrow.`}
          </p>
        </div>
      </Card>

      {/* What was eaten (by meal, with every item) and activity */}
      <div className="pt-2">
        <DayItemsSummary meals={meals} exercises={exercises} />
      </div>
    </div>
  );
}
