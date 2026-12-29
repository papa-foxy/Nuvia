'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Dumbbell, Trophy, Activity } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { DataService } from '@/lib/data-service';
import { NuviaCache, exerciseLogsKey, workoutRoutinesKey } from '@/lib/nuvia-cache';
import type { ExerciseLog } from '@/types/database';
import type { WorkoutRoutine } from '@/types/routine';
import type { StreakData } from '@/types/streak';
import type { TabType } from '@/components/Navigation';
import { ScreenHeader } from '@/components/ScreenHeader';
import { BodyProgressSection } from '@/components/progress/BodyProgressSection';
import {
  Card,
  EmptyState,
  ProgressBar,
  SectionHeader,
  SegmentedControl,
  Skeleton,
} from '@/components/ui';
import {
  formatMinutes,
  formatVolume,
  muscleDistribution,
  personalRecords,
  weeklyBuckets,
  weeklyWorkoutGoal,
} from '@/lib/training-stats';

type Range = '4' | '12' | '26';
type Metric = 'workouts' | 'minutes' | 'volume';

const RANGES: { value: Range; label: string }[] = [
  { value: '4', label: '4 weeks' },
  { value: '12', label: '12 weeks' },
  { value: '26', label: '6 months' },
];

const METRICS: { value: Metric; label: string }[] = [
  { value: 'workouts', label: 'Workouts' },
  { value: 'minutes', label: 'Time' },
  { value: 'volume', label: 'Volume' },
];

/** Top of the value axis: a round number at or above the highest bar. */
function axisTop(metric: Metric, max: number): number {
  if (metric === 'workouts') return Math.max(2, Math.ceil(max / 2) * 2);
  if (metric === 'minutes') return max <= 60 ? 60 : Math.ceil(max / 120) * 120;
  const pow = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  return ([1, 2, 4, 6, 8, 10].find((n) => n * pow >= max) ?? 10) * pow;
}

interface WeekBar {
  label: string;
  value: number;
  highlight: boolean;
  title: string;
}

/** Weekly bars in the activity colour, with a value axis on the right. Empty weeks stay empty. */
function WeeklyBars({
  data,
  metric,
  goal,
  formatValue,
  ariaLabel,
}: {
  data: WeekBar[];
  metric: Metric;
  goal?: number;
  formatValue: (v: number) => string;
  ariaLabel: string;
}) {
  const top = axisTop(metric, Math.max(goal ?? 0, ...data.map((d) => d.value)));
  return (
    <figure aria-label={ariaLabel}>
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <div className="relative h-40">
            {[0, 50, 100].map((p) => (
              <div key={p} className="absolute inset-x-0 border-t border-line/60" style={{ bottom: `${p}%` }} aria-hidden="true" />
            ))}
            <div className="absolute inset-0 flex items-end gap-1">
              {data.map((d) => (
                <div
                  key={d.title}
                  className="flex-1 min-w-0 h-full flex items-end justify-center"
                  title={`${d.title}: ${formatValue(d.value)}`}
                >
                  {d.value > 0 && (
                    <div
                      className={`w-full max-w-[26px] rounded-t-[6px] rounded-b-[2px] ${d.highlight ? 'bg-activity' : 'bg-activity/50'}`}
                      style={{ height: `${Math.max(3, (d.value / top) * 100)}%` }}
                    />
                  )}
                </div>
              ))}
            </div>
            {goal ? (
              <div
                className="absolute inset-x-0 border-t-2 border-dashed border-activity-ink/60 pointer-events-none"
                style={{ bottom: `${(goal / top) * 100}%` }}
                aria-hidden="true"
              >
                <span className="absolute left-0 -top-6 px-1.5 rounded-md bg-card text-[11px] font-semibold text-activity-ink">
                  Goal {formatValue(goal)}
                </span>
              </div>
            ) : null}
          </div>
          <div className="relative h-4 mt-2" aria-hidden="true">
            {data.map((d, i) =>
              d.label ? (
                <span
                  key={d.title}
                  className={`absolute -translate-x-1/2 whitespace-nowrap text-[11px] leading-4 tabular-nums ${
                    d.highlight ? 'font-bold text-fg' : 'font-medium text-muted'
                  }`}
                  style={{ left: `${((i + 0.5) / data.length) * 100}%` }}
                >
                  {d.label}
                </span>
              ) : null,
            )}
          </div>
        </div>
        <div className="relative h-40 w-10 shrink-0 text-[11px] font-medium text-muted tabular-nums" aria-hidden="true">
          {[0, 50, 100].map((p) => (
            <span key={p} className="absolute left-0 translate-y-1/2 leading-none whitespace-nowrap" style={{ bottom: `${p}%` }}>
              {p === 0 ? '0' : formatValue((top * p) / 100)}
            </span>
          ))}
        </div>
      </div>
      <figcaption className="sr-only">{data.map((d) => `${d.title} ${formatValue(d.value)}`).join(', ')}</figcaption>
    </figure>
  );
}

/** Summary tile tinted in its metric's colour. */
function SummaryTile({
  label,
  value,
  unit,
  hint,
  tint,
  dot,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: string;
  tint: string;
  dot: string;
}) {
  return (
    <div className={`soft-card rounded-[var(--radius-card)] p-4 min-h-[108px] flex flex-col ${tint}`}>
      <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
        <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} aria-hidden="true" />
        {label}
      </span>
      <span className="mt-2.5 text-[26px] leading-none font-extrabold tabular-nums tracking-tight text-fg whitespace-nowrap">
        {value}
        {unit && <span className="ml-1 text-xs font-semibold text-muted tracking-normal">{unit}</span>}
      </span>
      {hint && <span className="mt-auto pt-2 text-xs text-muted leading-snug">{hint}</span>}
    </div>
  );
}

export function ProgressView({
  onNavigateTab,
  refreshKey,
}: {
  onNavigateTab: (tab: TabType) => void;
  refreshKey?: number;
}) {
  const { user, profile, goals, refreshProfileAndGoals } = useAuth();
  const userId = user?.id;

  const [logs, setLogs] = useState<ExerciseLog[] | null>(
    () => NuviaCache.get<ExerciseLog[]>(exerciseLogsKey(userId))?.data ?? null,
  );
  const [routines, setRoutines] = useState<WorkoutRoutine[]>(
    () => NuviaCache.get<WorkoutRoutine[]>(workoutRoutinesKey(userId))?.data ?? [],
  );
  const [streak, setStreak] = useState<StreakData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<Range>('12');
  const [metric, setMetric] = useState<Metric>('workouts');

  const [reloadTick, setReloadTick] = useState(0);
  const retry = useCallback(() => setReloadTick((n) => n + 1), []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      DataService.getExerciseLogs(userId),
      DataService.getWorkoutRoutines(userId),
      DataService.getStreakData(userId),
    ])
      .then(([l, r, st]) => {
        if (cancelled) return;
        NuviaCache.set(exerciseLogsKey(userId), l);
        NuviaCache.set(workoutRoutinesKey(userId), r);
        setLogs(l);
        setRoutines(r);
        setStreak(st);
        setError(null);
      })
      .catch((e) => {
        console.error('ProgressView load failed', e);
        if (cancelled) return;
        setError('Could not load your training history.');
        setLogs((prev) => prev ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, refreshKey, reloadTick]);

  const weeks = Number(range);
  const buckets = useMemo(() => weeklyBuckets(logs ?? [], weeks), [logs, weeks]);
  const goal = useMemo(() => weeklyWorkoutGoal(routines), [routines]);
  const prs = useMemo(() => personalRecords(logs ?? []).slice(0, 6), [logs]);
  const muscles = useMemo(() => {
    const since = new Date(`${buckets[0].start}T00:00:00`);
    return muscleDistribution(logs ?? [], since);
  }, [logs, buckets]);

  const totals = useMemo(() => {
    const workouts = buckets.reduce((n, b) => n + b.workouts, 0);
    const minutes = buckets.reduce((n, b) => n + b.minutes, 0);
    const volume = buckets.reduce((n, b) => n + b.volumeKg, 0);
    const goalWeeks = goal ? buckets.filter((b) => !b.isCurrent && b.workouts >= goal).length : 0;
    return { workouts, minutes, volume, goalWeeks, perWeek: workouts / Math.max(1, weeks) };
  }, [buckets, goal, weeks]);

  const labelEvery = weeks <= 4 ? 1 : weeks <= 12 ? 3 : 6;
  const chartData = buckets.map((b, i) => ({
    // Label every Nth week (counted back from the current week) to keep the axis readable.
    label: (buckets.length - 1 - i) % labelEvery === 0 ? (b.isCurrent ? 'Now' : b.label) : '',
    value: metric === 'workouts' ? b.workouts : metric === 'minutes' ? b.minutes : b.volumeKg,
    highlight: b.isCurrent,
    title: `Week of ${b.label}`,
  }));
  const fmt = (v: number) =>
    metric === 'workouts' ? String(Math.round(v)) : metric === 'minutes' ? formatMinutes(v) : formatVolume(v);
  const latest = chartData[chartData.length - 1]?.value ?? 0;
  const avg = chartData.length ? chartData.reduce((n, d) => n + d.value, 0) / chartData.length : 0;

  const loading = logs === null;
  const hasAny = (logs?.length ?? 0) > 0;
  const maxMuscle = muscles[0]?.sets ?? 1;


  return (
    <div className="flex-1 flex flex-col gap-5 pb-6 pt-4 w-full max-w-md mx-auto">
      <ScreenHeader
        eyebrow="Your training over time"
        title="Progress"
        onOpenProfile={() => onNavigateTab('profile')}
      />

      <div className="px-5">
        <SegmentedControl ariaLabel="Time range" options={RANGES} value={range} onChange={setRange} />
      </div>

      {error && (
        <div className="mx-5 rounded-2xl bg-danger/20 pl-4 pr-2 py-1.5 text-[13px] font-semibold text-red-ink flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={retry} className="h-10 px-3 font-bold cursor-pointer">
            Retry
          </button>
        </div>
      )}

      {/* Summary tiles */}
      <section className="px-5 grid grid-cols-2 gap-3" aria-label="Summary">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[108px] !rounded-[var(--radius-card)]" />)
        ) : (
          <>
            <SummaryTile
              label="Workouts"
              value={totals.workouts}
              hint={`${totals.perWeek.toFixed(1)} per week`}
              tint="bg-activity-soft"
              dot="bg-activity"
            />
            <SummaryTile
              label="Training time"
              value={formatMinutes(totals.minutes)}
              hint={`Last ${RANGES.find((r) => r.value === range)!.label}`}
              tint="bg-activity-soft"
              dot="bg-activity"
            />
            <SummaryTile
              label="Volume lifted"
              value={totals.volume > 0 ? formatVolume(totals.volume) : '–'}
              hint={totals.volume > 0 ? 'Weight × reps, done sets' : 'Log weights in a routine'}
              tint="bg-accent-soft"
              dot="bg-accent"
            />
            <SummaryTile
              label="Streak"
              value={streak?.currentStreak ?? 0}
              unit="days"
              hint={streak ? `Best ${streak.longestStreak} days` : undefined}
              tint="bg-warn-soft"
              dot="bg-warn"
            />
          </>
        )}
      </section>

      {/* Trend chart */}
      <Card className="mx-5 p-5">
        <SegmentedControl ariaLabel="Chart metric" options={METRICS} value={metric} onChange={setMetric} />
        <div className="mt-5 flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xs font-semibold text-muted">This week</h2>
            <p className="mt-1 text-[32px] leading-none font-extrabold tabular-nums tracking-tight text-fg">{fmt(latest)}</p>
          </div>
          <p className="text-xs text-muted tabular-nums text-right">
            Average <span className="font-bold text-fg">{metric === 'workouts' ? Number(avg.toFixed(1)) : fmt(avg)}</span> a week
          </p>
        </div>
        <div className="mt-8">
          {loading ? (
            <Skeleton className="h-[184px]" />
          ) : hasAny ? (
            <WeeklyBars
              data={chartData}
              metric={metric}
              goal={metric === 'workouts' ? goal ?? undefined : undefined}
              formatValue={fmt}
              ariaLabel={`${METRICS.find((m) => m.value === metric)!.label} per week`}
            />
          ) : (
            <EmptyState
              compact
              icon={Activity}
              title="No workouts yet"
              body="Finish a workout and your weekly trend appears here."
              actionLabel="Go to Workout"
              onAction={() => onNavigateTab('exercise')}
            />
          )}
        </div>
        {metric === 'workouts' && goal && hasAny && (
          <p className="mt-4 pt-4 border-t border-line/60 text-[13px] leading-relaxed text-muted">
            Goal hit in <span className="font-bold text-fg">{totals.goalWeeks}</span> of the last{' '}
            {weeks - 1} completed weeks. Your goal is the number of days your routines are scheduled.
          </p>
        )}
      </Card>

      {/* Personal records */}
      <section className="px-5 space-y-3" aria-labelledby="prs">
        <SectionHeader title="Personal records" />
        <Card>
          {loading ? (
            <div className="p-4 space-y-3">
              <Skeleton className="h-10" />
              <Skeleton className="h-10" />
            </div>
          ) : prs.length === 0 ? (
            <EmptyState
              compact
              icon={Trophy}
              title="No records yet"
              body="Enter weight and reps for your sets during a routine workout to start tracking your best lifts."
            />
          ) : (
            <ul className="divide-y divide-line/60">
              {prs.map((pr) => (
                <li key={pr.exercise} className="flex items-center gap-3 px-4 py-3">
                  <div className="w-10 h-10 rounded-xl bg-warn/25 flex items-center justify-center text-orange-ink shrink-0">
                    <Trophy className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-fg truncate">{pr.exercise}</p>
                    <p className="text-xs text-muted">
                      {pr.muscle}
                      {pr.date ? ` · ${new Date(pr.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}` : ''}
                    </p>
                  </div>
                  <p className="text-sm font-extrabold tabular-nums text-fg whitespace-nowrap">
                    {pr.weightKg} kg <span className="text-muted font-semibold">× {pr.reps}</span>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      {/* Muscle distribution */}
      <section className="px-5 space-y-3">
        <SectionHeader title="Sets by muscle group" />
        <Card className="p-4">
          {loading ? (
            <Skeleton className="h-24" />
          ) : muscles.length === 0 ? (
            <EmptyState
              compact
              icon={Dumbbell}
              title="No sets logged in this range"
              body="Completed sets from routine workouts are counted per target muscle."
            />
          ) : (
            <ul className="space-y-3">
              {muscles.map((m) => (
                <li key={m.muscle} className="grid grid-cols-[88px_1fr_32px] items-center gap-3">
                  <span className="text-[13px] font-medium text-fg-soft truncate">{m.muscle}</span>
                  <ProgressBar value={m.sets} max={maxMuscle} tone="activity" label={`${m.muscle} sets`} className="!h-2" />
                  <span className="text-xs font-bold tabular-nums text-fg text-right">{m.sets}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </section>

      {/* Weight check-ins and the on-track assessment */}
      <BodyProgressSection
        userId={userId}
        profile={profile}
        goals={goals}
        routines={routines}
        logs={logs}
        onChanged={refreshProfileAndGoals}
      />
    </div>
  );
}
