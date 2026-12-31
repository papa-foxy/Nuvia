'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Timer,
  ArrowLeft,
  Play,
  Pause,
  CheckCircle2,
  Flame,
  Trash2,
  Minus,
  Plus,
  Pencil,
  Copy,
  RefreshCw,
  Info,
  Check,
  History,
} from 'lucide-react';
import type { LoggedSet, RoutineExercise, WorkoutRoutine } from '@/types/routine';
import type { ExerciseLog } from '@/types/database';
import { ExerciseVideoModal } from './ExerciseVideoModal';
import { ExerciseReplaceModal } from './ExerciseReplaceModal';
import { ExerciseThumbnail } from './ExerciseThumbnail';
import { ConfirmSheet } from './ConfirmSheet';
import { NuviaBottomSheet } from './NuviaBottomSheet';
import { RoutineMuscleStrip } from './workout/RoutineMuscleStrip';
import { HoldTimer } from './workout/HoldTimer';
import { FinishWorkoutSheet } from './workout/FinishWorkoutSheet';
import { DumbbellSheet } from './workout/DumbbellSheet';
import { SuggestionCard } from './workout/SuggestionCard';
import { useWorkoutSession } from './workout/useWorkoutSession';
import { Card, ProgressBar, Skeleton } from './ui';
import { useAuth } from '@/lib/auth-context';
import { cleanActivityTitle } from '@/lib/activity-utils';
import { FitnessContextService } from '@/lib/fitness-context-service';
import { NuviaCache } from '@/lib/nuvia-cache';
import { formatAmount, parseRepTarget } from '@/lib/rep-target';
import { prepareSound } from '@/lib/workout-signals';
import { performancesOf } from '@/lib/workout-log';
import { clearActiveWorkout, readActiveWorkout, workoutCalories, workoutProgress } from '@/lib/workout-session';
import {
  dumbbellsUsed,
  exerciseHistory,
  lastTimeLabel,
  loggedDumbbells,
  suggestNext,
  totalLabel,
  weightLabel,
  workingWeight,
  type Suggestion,
} from '@/lib/weight-suggestion';

export type RoutineStartMode = 'overview' | 'workout' | 'finish';

interface RoutineDetailViewProps {
  routine: WorkoutRoutine;
  /** Every routine, to say what comes next. */
  routines?: WorkoutRoutine[];
  onBack: () => void;
  onDeleteRoutine: (id: string) => void;
  onEditRoutine?: (routine: WorkoutRoutine) => void;
  onDuplicateRoutine?: (routineId: string) => void;
  onWorkoutFinished?: () => void;
  onNavigateHome?: () => void;
  /** Opens another unfinished workout: to continue it, or to finish and save it. */
  onOpenUnfinished?: (routine: WorkoutRoutine, mode: 'workout' | 'finish') => void;
  initialMode?: RoutineStartMode;
  /** The user's activities: past weights, totals and muscle recovery come from these. */
  recentLogs?: ExerciseLog[];
  logsLoading?: boolean;
  /** Message from the page around it (saved, removed, failed). */
  banner?: React.ReactNode;
}

const askedKey = (userId?: string) => `nuvia_dumbbells_asked_${userId || 'demo'}`;

const formatTimer = (seconds: number): string =>
  `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

const shortName = (name: string) => name.replace(/\s*\(.*?\)\s*/g, ' ').trim();

export function RoutineDetailView({
  routine,
  routines = [],
  onBack,
  onDeleteRoutine,
  onEditRoutine,
  onDuplicateRoutine,
  onWorkoutFinished,
  onNavigateHome,
  onOpenUnfinished,
  initialMode = 'overview',
  recentLogs = [],
  logsLoading = false,
  banner,
}: RoutineDetailViewProps) {
  const { user, profile, signOut } = useAuth();
  const userId = user?.id;
  const [openedAt] = useState(() => Date.now());

  // Another workout that was never finished. It is never overwritten without asking.
  const [unfinished, setUnfinished] = useState(() => {
    const saved = readActiveWorkout(userId);
    return saved && saved.routine.id !== routine.id ? saved : null;
  });
  const [askUnfinished, setAskUnfinished] = useState(initialMode === 'workout' && !!unfinished);

  const session = useWorkoutSession(routine, userId, initialMode);
  const { workout, status, started, elapsedSeconds, restSeconds } = session;
  const currentRoutine = workout.routine;

  const [viewMode, setViewMode] = useState<'overview' | 'workout'>(
    started && initialMode !== 'overview' ? 'workout' : 'overview',
  );
  const [finishing, setFinishing] = useState(initialMode === 'finish' && started);
  // Whether to run the clock again when the user goes back from the review.
  const resumeAfterReview = useRef(initialMode === 'finish');
  const [discarding, setDiscarding] = useState(false);
  const [selectedVideoExercise, setSelectedVideoExercise] = useState<RoutineExercise | null>(null);
  const [replacingExercise, setReplacingExercise] = useState<RoutineExercise | null>(null);
  const [hold, setHold] = useState<{ exercise: RoutineExercise; index: number; goal: number } | null>(null);

  // Dumbbells: asked once, and always changeable from the overview.
  const [owned, setOwned] = useState<number[] | null>(
    () => FitnessContextService.getStoredPreferences(userId).owned_dumbbells_kg ?? null,
  );
  const [dumbbellsOpen, setDumbbellsOpen] = useState(false);
  const [dumbbellsAsked, setDumbbellsAsked] = useState(() => {
    try {
      return localStorage.getItem(askedKey(userId)) === '1';
    } catch {
      return true;
    }
  });
  const usedDumbbells = useMemo(() => loggedDumbbells(recentLogs), [recentLogs]);
  const hasDumbbells = currentRoutine.exercises.some((ex) => dumbbellsUsed(ex.name) > 0);
  const stopAsking = () => {
    setDumbbellsAsked(true);
    try {
      localStorage.setItem(askedKey(userId), '1');
    } catch {
      /* asked again next time */
    }
  };

  // What happened last time, and what that means for today.
  const past = useMemo(
    () => new Map(currentRoutine.exercises.map((ex) => [ex.id, exerciseHistory(recentLogs, ex.name)])),
    [currentRoutine.exercises, recentLogs],
  );
  const suggestions = useMemo(
    () =>
      new Map<string, Suggestion | null>(
        currentRoutine.exercises.map((ex) => [
          ex.id,
          suggestNext({ name: ex.name, reps: ex.reps, history: past.get(ex.id) || [], owned, logged: usedDumbbells }),
        ]),
      ),
    [currentRoutine.exercises, past, owned, usedDumbbells],
  );

  // Totals for this routine, from the same logs.
  const stats = useMemo(() => {
    const title = cleanActivityTitle(currentRoutine.title).title.toLowerCase();
    const mine = recentLogs.filter(
      (l) => l.ai_analysis?.routine_id === currentRoutine.id || (l.exercise_type || '').toLowerCase() === title,
    );
    return {
      count: mine.length,
      last: mine[0]?.created_at ?? null,
      minutes: mine.reduce((n, l) => n + (Number(l.duration_minutes) || 0), 0),
      kcal: mine.reduce((n, l) => n + (Number(l.calories_burned) || 0), 0),
    };
  }, [recentLogs, currentRoutine.id, currentRoutine.title]);

  // Start each exercise at the weight used last time. Done once per exercise, so clearing it sticks.
  const prefilled = useRef(new Set<string>());
  const { editSets } = session;
  useEffect(() => {
    if (logsLoading) return;
    for (const ex of currentRoutine.exercises) {
      if (prefilled.current.has(ex.id)) continue;
      prefilled.current.add(ex.id);
      const weight = workingWeight(past.get(ex.id)?.[0]?.done || []);
      if (!weight) continue;
      editSets(ex.id, (sets) =>
        sets.some((s) => s.weight_kg || s.completed) ? sets : sets.map((s) => ({ ...s, weight_kg: weight })),
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [logsLoading, past]);

  const defaultEstMinutes = Math.max(10, currentRoutine.exercises.length * 3);
  const progress = workoutProgress(workout);
  const completedSetsCount = progress.doneSets;
  const totalSetsCount = progress.totalSets;
  const progressPercent = totalSetsCount > 0 ? Math.round((completedSetsCount / totalSetsCount) * 100) : 0;
  const currentCaloriesBurned = workoutCalories(workout, profile?.weight_kg, session.now);

  const handleStartWorkout = () => {
    if (unfinished && !started) {
      setAskUnfinished(true);
      return;
    }
    setViewMode('workout');
    if (!started) session.resume();
  };

  const openFinish = () => {
    resumeAfterReview.current = status === 'active';
    session.pause();
    setFinishing(true);
  };

  const discard = () => {
    session.reset();
    setFinishing(false);
    setViewMode('overview');
  };

  const handleStored = () => {
    session.end();
    for (const prefix of ['today-', 'exercise-logs:']) NuviaCache.invalidatePrefix(prefix);
    FitnessContextService.invalidateFitnessContext(userId);
    onWorkoutFinished?.();
  };

  const changeAmount = (exId: string, index: number, delta: number) =>
    session.editSets(exId, (sets) =>
      sets.map((s, i) => (i === index ? { ...s, reps: Math.max(1, s.reps + delta), left_sec: undefined, right_sec: undefined } : s)),
    );

  const changeWeight = (exId: string, index: number, weight: number | undefined) =>
    session.editSets(exId, (sets) => sets.map((s, i) => (i === index ? { ...s, weight_kg: weight } : s)));

  const addSet = (exId: string, amount: number) =>
    session.editSets(exId, (sets) => {
      const last = sets[sets.length - 1];
      return [...sets, { set_number: sets.length + 1, reps: last?.reps ?? amount, weight_kg: last?.weight_kg, completed: false }];
    });

  const removeLastSet = (exId: string) => session.editSets(exId, (sets) => (sets.length > 1 ? sets.slice(0, -1) : sets));

  const applySuggestion = (exId: string, s: Suggestion) =>
    session.answer(exId, 'used', (sets: LoggedSet[]) =>
      sets.map((x) => (x.completed ? x : { ...x, reps: s.amount, weight_kg: s.weightKg ?? x.weight_kg })),
    );

  const startHold = (exercise: RoutineExercise, index: number) => {
    prepareSound();
    session.skipRest();
    session.resume();
    const s = suggestions.get(exercise.id);
    const goal = workout.answered[exercise.id] === 'used' && s ? s.amount : parseRepTarget(exercise.reps).max;
    setHold({ exercise, index, goal });
  };

  const dumbbellQuestion = hasDumbbells && !owned && !dumbbellsAsked && !logsLoading && (
    <Card className="p-4">
      <h2 className="text-sm font-bold text-fg">Which dumbbells do you have?</h2>
      <p className="mt-0.5 text-[13px] text-fg-soft leading-snug">Nuvia then only suggests weights you own.</p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" onClick={stopAsking} className="h-11 rounded-[var(--radius-control)] bg-elevated text-fg text-[13px] font-semibold cursor-pointer">
          Not now
        </button>
        <button type="button" onClick={() => setDumbbellsOpen(true)} className="h-11 rounded-[var(--radius-control)] bg-accent text-on-accent text-[13px] font-bold cursor-pointer">
          Choose
        </button>
      </div>
    </Card>
  );

  const sheets = (
    <>
      <DumbbellSheet
        isOpen={dumbbellsOpen}
        initial={owned ?? usedDumbbells}
        onClose={() => setDumbbellsOpen(false)}
        onSave={(weights) => {
          FitnessContextService.saveStoredPreferences({ owned_dumbbells_kg: weights }, userId);
          setOwned(weights);
          stopAsking();
          setDumbbellsOpen(false);
        }}
      />

      <ExerciseVideoModal
        exercise={selectedVideoExercise}
        isOpen={!!selectedVideoExercise}
        onClose={() => setSelectedVideoExercise(null)}
      />

      <ConfirmSheet
        request={
          discarding
            ? {
                title: 'Discard this workout?',
                body: `${completedSetsCount} ticked ${completedSetsCount === 1 ? 'set' : 'sets'} will be thrown away. This can't be undone.`,
                confirmLabel: 'Discard',
                cancelLabel: 'Keep it',
                onConfirm: discard,
              }
            : null
        }
        onClose={() => setDiscarding(false)}
      />

      {/* Another workout is still open: decide what happens to it first */}
      <NuviaBottomSheet isOpen={askUnfinished && !!unfinished} onClose={() => setAskUnfinished(false)} title="You have an unfinished workout">
        {unfinished && (
          <>
            <p className="text-sm text-fg-soft leading-relaxed tabular-nums">
              <strong className="text-fg">{cleanActivityTitle(unfinished.routine.title).title}</strong> has {workoutProgress(unfinished).doneSets} of{' '}
              {workoutProgress(unfinished).totalSets} sets done. What should happen to it?
            </p>
            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => onOpenUnfinished?.(unfinished.routine, 'workout')}
                className="w-full h-12 rounded-[var(--radius-control)] bg-accent text-on-accent font-bold text-sm cursor-pointer"
              >
                Resume it
              </button>
              <button
                type="button"
                onClick={() => onOpenUnfinished?.(unfinished.routine, 'finish')}
                className="w-full h-12 rounded-[var(--radius-control)] bg-elevated text-fg font-semibold text-sm cursor-pointer"
              >
                Finish and save it
              </button>
              <button
                type="button"
                onClick={() => {
                  clearActiveWorkout(userId);
                  setUnfinished(null);
                  setAskUnfinished(false);
                  setViewMode('workout');
                  session.resume();
                }}
                className="w-full h-12 rounded-[var(--radius-control)] bg-elevated text-red-ink font-semibold text-sm cursor-pointer"
              >
                Discard it and start {shortName(cleanActivityTitle(currentRoutine.title).title)}
              </button>
            </div>
          </>
        )}
      </NuviaBottomSheet>
    </>
  );

  // Recovery warning calculation
  const routineFocusLower = (currentRoutine.focus || '').toLowerCase();
  const recentMuscles = useMemo(() => {
    const since = openedAt - 48 * 60 * 60 * 1000;
    return recentLogs
      .filter((l) => new Date(l.created_at || 0).getTime() > since)
      .flatMap((l) => performancesOf(l).filter((p) => p.target_muscle && p.sets.some((x) => x.completed)))
      .map((p) => p.target_muscle.toLowerCase());
  }, [recentLogs, openedAt]);
  const hasRecentlyTrained = recentMuscles.some(
    (m) => routineFocusLower.includes(m) || currentRoutine.exercises.some((e) => e.target_muscle.toLowerCase() === m)
  );

  // =========================================================================
  // 1. ROUTINE OVERVIEW MODE (Apple-inspired summary, real stats & Start CTA)
  // =========================================================================
  if (viewMode === 'overview') {
    return (
      <div className="flex-1 flex flex-col pb-28 px-5 pt-3 w-full max-w-md mx-auto space-y-5 animate-fadeIn">
        {/* Navigation & Action Bar */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button type="button" onClick={onBack} className="h-10 pl-2.5 pr-3.5 rounded-full bg-card border border-line/60 flex items-center gap-1.5 text-[13px] font-semibold text-fg-soft hover:text-fg transition-colors cursor-pointer">
            <ArrowLeft className="w-4 h-4" />
            <span>Routines</span>
          </button>

          <div className="flex items-center gap-2">
            {onEditRoutine && (
              <button
                type="button"
                onClick={() => onEditRoutine(currentRoutine)}
                className="w-10 h-10 rounded-full bg-card border border-line/60 flex items-center justify-center text-muted transition-colors cursor-pointer hover:text-fg"
                title="Edit Routine"
                aria-label="Edit routine"
              >
                <Pencil className="w-4 h-4" />
              </button>
            )}

            {onDuplicateRoutine && (
              <button
                type="button"
                onClick={() => onDuplicateRoutine(currentRoutine.id)}
                className="w-10 h-10 rounded-full bg-card border border-line/60 flex items-center justify-center text-muted transition-colors cursor-pointer hover:text-fg"
                title="Duplicate Routine"
                aria-label="Duplicate routine"
              >
                <Copy className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onDeleteRoutine(currentRoutine.id)}
              className="w-10 h-10 rounded-full bg-card border border-line/60 flex items-center justify-center text-muted transition-colors cursor-pointer hover:text-red-ink"
              title="Delete Routine"
              aria-label="Delete routine"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {banner}

        {/* Title, focus and training days */}
        <div>
          <span className="inline-flex items-center text-activity-ink text-xs font-semibold">
            {currentRoutine.focus || 'Workout'}
          </span>

          <h1 className="mt-2.5 text-[28px] font-extrabold tracking-tight text-fg leading-tight">
            {currentRoutine.title}
          </h1>
          <p className="mt-1 text-sm text-muted tabular-nums">
            {currentRoutine.exercises.length} {currentRoutine.exercises.length === 1 ? 'exercise' : 'exercises'} · about {defaultEstMinutes} min
          </p>

          {currentRoutine.description && (
            <p className="mt-2 text-sm text-fg-soft leading-relaxed">{currentRoutine.description}</p>
          )}

          {currentRoutine.days.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Scheduled days">
              {currentRoutine.days.map((day) => (
                <span key={day} className="inline-flex items-center text-fg-soft text-xs font-semibold">
                  {day}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Recovery Awareness Guidance (Phase 11) */}
        {hasRecentlyTrained && (
          <div className="p-3.5 rounded-2xl bg-warn/20 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-orange-ink shrink-0 mt-0.5" />
            <p className="text-[13px] text-fg-soft leading-relaxed">
              You trained some of these muscles recently. You can still train today; go a little lighter if you need to.
            </p>
          </div>
        )}

        {/* Primary action */}
        <button
          type="button"
          onClick={handleStartWorkout}
          className="w-full h-13 rounded-2xl bg-accent hover:bg-accent-hover active:scale-[0.98] text-on-accent font-bold text-[15px] transition-[transform,background-color] flex items-center justify-center gap-2 cursor-pointer"
        >
          <Play className="w-5 h-5 fill-current" />
          <span className="tabular-nums">
            {started ? `Resume workout · ${completedSetsCount} of ${totalSetsCount} sets` : 'Start workout'}
          </span>
        </button>

        {dumbbellQuestion}

        {/* Real Lifetime Performance Statistics (Phase 3) */}
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-fg">Your history</h2>
            {stats.last && (
              <span className="text-xs text-muted tabular-nums">
                Last done{' '}
                {new Date(stats.last).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
            )}
          </div>

          {logsLoading ? (
            <div className="grid grid-cols-3 gap-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : stats.count > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Workouts', value: String(stats.count), dot: 'bg-activity' },
                {
                  label: 'Time',
                  value:
                    stats.minutes >= 60
                      ? `${Math.floor(stats.minutes / 60)}h ${stats.minutes % 60}m`
                      : `${stats.minutes}m`,
                  dot: 'bg-activity',
                },
                { label: 'kcal', value: String(Math.round(stats.kcal)), dot: 'bg-calories' },
              ].map((s) => (
                <div key={s.label}>
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${s.dot}`} aria-hidden="true" />
                    {s.label}
                  </p>
                  <p className="mt-1.5 text-base font-extrabold text-fg tabular-nums leading-none whitespace-nowrap">{s.value}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-muted leading-relaxed">
              No sessions yet. Finish this workout once and your totals and last weights show up here.
            </p>
          )}
        </Card>

        {/* Muscles trained, with current recovery */}
        <RoutineMuscleStrip exercises={currentRoutine.exercises} logs={recentLogs} />

        {/* Exercise Preview List */}
        <section className="space-y-3" aria-label="Exercises">
          <h2 className="text-sm font-bold text-fg">
            Exercises <span className="font-semibold text-muted tabular-nums">{currentRoutine.exercises.length}</span>
          </h2>

          <Card className="divide-y divide-line/60 overflow-hidden">
            {currentRoutine.exercises.map((ex, idx) => (
              <div
                key={ex.id || idx}
                onClick={() => setSelectedVideoExercise(ex)}
                className="p-3 flex items-center gap-3 hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer"
              >
                <ExerciseThumbnail exercise={ex} aspectRatio="1/1" className="w-14 h-14" />

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-fg leading-snug line-clamp-2">{ex.name}</p>
                  <p className="mt-0.5 text-xs text-muted tabular-nums">
                    <span className="font-semibold text-fg-soft">
                      {ex.sets} × {ex.reps}
                    </span>
                    {ex.target_weight_kg ? ` · ${ex.target_weight_kg} kg` : ''} · {ex.target_muscle}
                  </p>

                  <LastTime label={lastTimeLabel(past.get(ex.id)?.[0], ex.name, ex.reps)} />
                </div>

                <span
                  className="w-6 h-6 shrink-0 flex items-center justify-center text-muted"
                  aria-hidden="true"
                >
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                </span>
              </div>
            ))}
          </Card>
        </section>

        {hasDumbbells && owned && (
          <button
            type="button"
            onClick={() => setDumbbellsOpen(true)}
            className="w-full min-h-11 flex items-center justify-between gap-3 text-[13px] text-muted text-left cursor-pointer"
          >
            <span className="min-w-0 truncate tabular-nums">Your dumbbells: {owned.join(', ')} kg</span>
            <span className="shrink-0 font-bold text-green-ink">Change</span>
          </button>
        )}

        {sheets}
      </div>
    );
  }

  // =========================================================================
  // 2. ACTIVE WORKOUT PLAYER MODE (Timer, Set-by-Set Tracking & Replacement)
  // =========================================================================
  return (
    <div className="flex-1 flex flex-col pb-28 px-5 pt-3 w-full max-w-md mx-auto space-y-4 animate-fadeIn">
      {/* Active Workout Header */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <button type="button" onClick={() => (session.isOver() ? onBack() : setViewMode('overview'))} className="h-10 pl-2.5 pr-3.5 rounded-full bg-card border border-line/60 flex items-center gap-1.5 text-[13px] font-semibold text-fg-soft hover:text-fg transition-colors cursor-pointer">
          <ArrowLeft className="w-4 h-4" />
          <span>Overview</span>
        </button>
        <span className="min-w-0 truncate text-[13px] font-semibold text-muted">{currentRoutine.title}</span>
      </div>

      {/* Live Controller Card */}
      <Card className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-xs font-semibold text-muted">
              <span
                className={`w-2.5 h-2.5 rounded-full ${
                  status === 'active' ? 'bg-success animate-pulse' : status === 'paused' ? 'bg-warn' : 'bg-elevated-2'
                }`}
              />
              {status === 'active' ? 'In progress' : status === 'paused' ? 'Paused' : 'Ready'}
            </p>
            <p className="mt-2 text-[44px] leading-none font-extrabold tracking-tight text-fg tabular-nums">
              {formatTimer(elapsedSeconds)}
            </p>
          </div>

          <div className="text-right">
            <p className="flex items-center justify-end gap-1.5 text-[11px] font-semibold text-muted">
              <Flame className="w-3.5 h-3.5 text-muted" />
              Burned
            </p>
            <p className="mt-1.5 text-lg leading-none font-extrabold text-fg tabular-nums">
              {currentCaloriesBurned} <span className="text-xs font-semibold text-muted">kcal</span>
            </p>
          </div>
        </div>

        {/* Sets done */}
        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-muted">Sets done</span>
            <span className="font-bold text-fg tabular-nums">
              {completedSetsCount} of {totalSetsCount}
            </span>
          </div>
          <ProgressBar value={progressPercent} max={100} tone="activity" label="Sets done" className="mt-2 !h-2" />
        </div>

        {/* Play/Pause/Finish Buttons */}
        <div className="flex gap-2">
          {status === 'active' ? (
            <>
              <button type="button" onClick={session.pause} className="flex-1 h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color] cursor-pointer">
                <Pause className="w-4 h-4 fill-current" />
                <span>Pause</span>
              </button>

              <button
                type="button"
                onClick={openFinish}
                className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Finish</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={openFinish}
                className="flex-1 h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Finish</span>
              </button>

              <button type="button" onClick={session.resume} className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color] cursor-pointer">
                <Play className="w-4 h-4 fill-current" />
                <span>Resume</span>
              </button>
            </>
          )}
        </div>

        {status === 'paused' && (
          <button
            type="button"
            onClick={() => setDiscarding(true)}
            className="w-full h-10 -mb-2 rounded-[var(--radius-control)] text-[13px] font-semibold text-red-ink hover:bg-danger/15 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Discard this session</span>
          </button>
        )}
      </Card>

      {session.notStored && (
        <p role="alert" className="p-3.5 rounded-2xl bg-warn/25 text-orange-ink text-[13px] font-medium leading-relaxed">
          This phone has no room to keep your workout while it&apos;s closed. Leave Nuvia open until you finish.
        </p>
      )}

      {dumbbellQuestion}

      {/* Exercises with Set-by-Set Logging (Phase 4) */}
      <div className="space-y-3 pt-1">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-bold text-fg">Exercises</h2>
          <span className="text-xs text-muted">Tick a set to start the rest timer</span>
        </div>

        {currentRoutine.exercises.map((ex, exIdx) => {
          const sets = workout.sets[ex.id] || [];
          const target = parseRepTarget(ex.reps);
          const timed = target.unit === 'sec';
          const hands = dumbbellsUsed(ex.name);
          const previous = past.get(ex.id)?.[0]?.done;
          const suggestion = suggestions.get(ex.id);
          const total = totalLabel(workingWeight(sets), hands);
          const allSetsDone = sets.length > 0 && sets.every((s) => s.completed);
          const doneCount = sets.filter((s) => s.completed).length;
          const nextSetIdx = sets.findIndex((s) => !s.completed);
          const restSec = ex.rest_seconds ?? 90;

          return (
            <div
              key={ex.id || exIdx}
              className="ios-card p-4 space-y-3"
            >
              {/* Exercise Header */}
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedVideoExercise(ex)}
                  aria-label={`Watch how to do ${ex.name}`}
                  className="relative shrink-0 cursor-pointer"
                >
                  <ExerciseThumbnail exercise={ex} aspectRatio="1/1" className="w-14 h-14" />
                  <span className="absolute -right-1 -bottom-1 w-6 h-6 rounded-full bg-card text-green-ink flex items-center justify-center">
                    <Play className="w-3 h-3 fill-current ml-px" />
                  </span>
                </button>

                <div className="min-w-0 flex-1">
                  <h3 className="text-[15px] font-bold text-fg leading-snug">{ex.name}</h3>
                  <p className="mt-0.5 text-xs text-muted tabular-nums">
                    {ex.sets} × {ex.reps} · {ex.target_muscle}
                  </p>

                  <LastTime label={lastTimeLabel(past.get(ex.id)?.[0], ex.name, ex.reps)} />
                </div>

                {/* Replace Exercise Button (Phase 5) */}
                <button
                  type="button"
                  onClick={() => setReplacingExercise(ex)}
                  className="w-10 h-10 -mt-1 -mr-1 rounded-full bg-elevated hover:bg-elevated-2 text-muted hover:text-fg flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  title="Replace with alternative movement"
                  aria-label={`Replace ${ex.name}`}
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs font-semibold tabular-nums">
                <span
                  className={`h-7 px-2.5 rounded-full inline-flex items-center gap-1.5 ${
                    allSetsDone ? 'bg-success/25 text-activity-ink' : 'bg-elevated text-fg-soft'
                  }`}
                >
                  {allSetsDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  {doneCount} of {sets.length} sets
                </span>
                <span className="text-muted flex items-center gap-1">
                  <Timer className="w-3.5 h-3.5" />
                  {formatTimer(restSec)} rest
                </span>
              </div>

              {suggestion && !workout.answered[ex.id] && doneCount === 0 && (
                <SuggestionCard
                  suggestion={suggestion}
                  onUse={() => applySuggestion(ex.id, suggestion)}
                  onKeep={() => session.answer(ex.id, 'kept')}
                />
              )}

              {/* Set-by-Set Table (Phase 4) */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-[46px_minmax(0,1fr)_64px_44px] gap-2 px-2 text-[11px] text-muted font-semibold">
                  <span>Set</span>
                  <span className="text-center">{timed ? 'Seconds' : 'Reps'}</span>
                  <span className="text-center whitespace-nowrap">{timed ? '' : hands === 2 ? 'kg each' : 'kg'}</span>
                  <span className="text-center">Done</span>
                </div>

                {sets.map((set, sIdx) => (
                  <div
                    key={sIdx}
                    className={`grid grid-cols-[46px_minmax(0,1fr)_64px_44px] gap-2 items-center px-2 py-2 rounded-2xl transition-colors ${
                      set.completed
                        ? 'bg-success/20'
                        : sIdx === nextSetIdx
                          ? 'bg-accent/15 ring-1 ring-inset ring-accent/60'
                          : 'bg-elevated/60'
                    }`}
                  >
                    <span className="flex flex-col items-start leading-tight">
                      <span
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold tabular-nums ${
                          set.completed
                            ? 'bg-success text-on-accent'
                            : sIdx === nextSetIdx
                              ? 'bg-accent text-on-accent'
                              : 'bg-elevated-2 text-fg-soft'
                        }`}
                      >
                        {set.set_number}
                      </span>
                      {(() => {
                        const prev = previous?.[sIdx];
                        if (!prev) return null;
                        return (
                          <span
                            className="mt-0.5 text-[11px] font-medium text-muted tabular-nums whitespace-nowrap"
                            title="Last session"
                          >
                            {timed ? `${prev.reps} sec` : prev.weight_kg ? `${prev.weight_kg}×${prev.reps}` : `×${prev.reps}`}
                          </span>
                        );
                      })()}
                    </span>

                    {/* Reps stepper */}
                    <div className="flex items-center justify-center gap-0.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => changeAmount(ex.id, sIdx, timed && !set.completed ? -5 : -1)}
                        aria-label={`${timed ? 'Fewer seconds' : 'One rep less'} for set ${set.set_number}`}
                        className="w-9 min-w-0 h-10 rounded-[12px] bg-card text-fg flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-bold tabular-nums text-fg text-[15px] min-w-7 text-center shrink-0">
                        {set.reps}
                      </span>
                      <button
                        type="button"
                        onClick={() => changeAmount(ex.id, sIdx, timed && !set.completed ? 5 : 1)}
                        aria-label={`${timed ? 'More seconds' : 'One rep more'} for set ${set.set_number}`}
                        className="w-9 min-w-0 h-10 rounded-[12px] bg-card text-fg flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Weight, or the timer again for a hold */}
                    {timed ? (
                      set.completed ? (
                        <button
                          type="button"
                          onClick={() => startHold(ex, sIdx)}
                          aria-label={`Do set ${set.set_number} again with the timer`}
                          className="h-10 text-[13px] font-semibold text-green-ink cursor-pointer"
                        >
                          Redo
                        </button>
                      ) : (
                        <span />
                      )
                    ) : (
                      <input
                        type="number"
                        min={0}
                        step={0.5}
                        value={set.weight_kg ?? ''}
                        placeholder="–"
                        onChange={(e) => changeWeight(ex.id, sIdx, e.target.value ? Number(e.target.value) : undefined)}
                        inputMode="decimal"
                        aria-label={`Weight for set ${set.set_number} in kilograms${hands === 2 ? ', one dumbbell' : ''}`}
                        className="w-full h-10 px-1 text-center tabular-nums text-[15px] font-bold rounded-[12px] bg-card border border-line/60 text-fg placeholder:text-subtle focus:outline-none focus:border-accent"
                      />
                    )}

                    {/* Completion Toggle */}
                    <button
                      type="button"
                      onClick={() => (set.completed ? session.uncompleteSet(ex.id, sIdx) : session.completeSet(ex.id, sIdx, restSec))}
                      aria-label={`${set.completed ? 'Unmark' : 'Complete'} set ${set.set_number}`}
                      aria-pressed={set.completed}
                      className={`w-11 h-11 rounded-[var(--radius-control)] flex items-center justify-center transition-[transform,background-color] cursor-pointer active:scale-95 ${
                        set.completed ? 'bg-success text-on-accent' : 'bg-card border border-line/60 text-subtle'
                      }`}
                    >
                      <Check className="w-5 h-5 stroke-[3]" />
                    </button>
                  </div>
                ))}

                {total && <p className="px-2 pt-1 text-xs text-muted tabular-nums">{total}</p>}

                {/* Log the next set in one tap; a hold starts its timer instead */}
                {nextSetIdx >= 0 && (
                  <button
                    type="button"
                    onClick={() => (timed ? startHold(ex, nextSetIdx) : session.completeSet(ex.id, nextSetIdx, restSec))}
                    className="mt-3 w-full h-12 px-3 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent text-sm font-bold tabular-nums flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
                  >
                    {timed ? <Timer className="w-4 h-4" /> : <Check className="w-4 h-4 stroke-[3]" />}
                    <span className="truncate">
                      {timed
                        ? `Start ${shortName(ex.name).toLowerCase()} · set ${sets[nextSetIdx].set_number}`
                        : `Log set ${sets[nextSetIdx].set_number} · ${formatAmount(sets[nextSetIdx].reps, 'reps')}${
                            sets[nextSetIdx].weight_kg ? ` × ${weightLabel(sets[nextSetIdx].weight_kg, hands)}` : ''
                          }`}
                    </span>
                  </button>
                )}
              </div>

              {/* Add / Remove Set Row */}
              <div className="flex items-center justify-between -my-1.5">
                <button
                  type="button"
                  onClick={() => addSet(ex.id, target.min)}
                  className="h-10 text-[13px] font-semibold text-green-ink flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add set</span>
                </button>

                {sets.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeLastSet(ex.id)}
                    className="h-10 text-[13px] font-medium text-muted hover:text-red-ink transition-colors cursor-pointer"
                  >
                    Remove last set
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Docked rest timer: stays above the bottom bar while you scroll (auto-starts when a set is ticked) */}
      {session.notice && (
        <p
          role="status"
          className="sticky z-30 floating rounded-2xl px-4 py-3 text-center text-sm font-semibold text-fg animate-fadeIn"
          style={{ bottom: `calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px) + ${restSeconds > 0 ? 100 : 12}px)` }}
        >
          {session.notice}
        </p>
      )}
      {restSeconds > 0 && !hold && (
        <div
          role="timer"
          aria-label="Rest timer"
          className="sticky z-30 floating rounded-[26px] p-3 pl-5 flex items-center justify-between gap-3 animate-fadeIn"
          style={{ bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px) + 12px)' }}
        >
          <div>
            <p className="text-xs font-semibold text-fg-soft">{status === 'paused' ? 'Rest paused' : 'Rest'}</p>
            <p className="mt-0.5 text-[28px] leading-none font-extrabold tabular-nums text-fg">
              {formatTimer(restSeconds)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => session.adjustRest(-15)}
              className="h-11 min-w-[48px] px-2.5 rounded-[var(--radius-control)] bg-card text-fg text-sm font-bold tabular-nums cursor-pointer"
            >
              −15
            </button>
            <button
              type="button"
              onClick={() => session.adjustRest(15)}
              className="h-11 min-w-[48px] px-2.5 rounded-[var(--radius-control)] bg-card text-fg text-sm font-bold tabular-nums cursor-pointer"
            >
              +15
            </button>
            <button
              type="button"
              onClick={session.skipRest}
              className="h-11 px-4 rounded-[var(--radius-control)] bg-accent text-on-accent text-sm font-bold hover:bg-accent-hover cursor-pointer"
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {hold && (
        <HoldTimer
          key={`${hold.exercise.id}-${hold.index}`}
          name={shortName(hold.exercise.name)}
          setNumber={hold.index + 1}
          target={parseRepTarget(hold.exercise.reps)}
          goal={hold.goal}
          onDone={(result) => {
            session.completeSet(hold.exercise.id, hold.index, hold.exercise.rest_seconds ?? 90, result);
            setHold(null);
          }}
          onCancel={() => setHold(null)}
        />
      )}

      <FinishWorkoutSheet
        isOpen={finishing}
        workout={workout}
        now={session.now}
        userId={userId || 'demo-user-001'}
        userWeightKg={profile?.weight_kg}
        routines={routines}
        logs={recentLogs}
        ownedDumbbells={owned}
        loggedDumbbells={usedDumbbells}
        onKeepTraining={() => {
          setFinishing(false);
          if (resumeAfterReview.current) session.resume();
        }}
        onDiscard={discard}
        onMinutes={session.setMinutes}
        onStored={handleStored}
        onSignIn={signOut}
        onLeave={(to) => {
          setFinishing(false);
          if (to === 'today' && onNavigateHome) onNavigateHome();
          else onBack();
        }}
      />

      {sheets}

      {/* Skip / Replace Modal (Phase 5) */}
      <ExerciseReplaceModal
        exercise={replacingExercise}
        isOpen={!!replacingExercise}
        onClose={() => setReplacingExercise(null)}
        onReplace={session.replaceExercise}
      />
    </div>
  );
}

function LastTime({ label }: { label: string | null }) {
  if (!label) return null;
  return (
    <p className="text-xs text-subtle mt-0.5 flex items-center gap-1 tabular-nums">
      <History className="w-3 h-3 shrink-0" />
      <span className="truncate">Last: {label}</span>
    </p>
  );
}
