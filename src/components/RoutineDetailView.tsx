'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  Timer,
  ArrowLeft,
  Play,
  Pause,
  CheckCircle2,
  Flame,
  Trash2,
  Award,
  Minus,
  Plus,
  Pencil,
  Copy,
  RefreshCw,
  Info,
  Check,
  History,
} from 'lucide-react';
import { WorkoutRoutine, RoutineExercise, LoggedSet, ExercisePerformance, RoutineWorkoutStats } from '@/types/routine';
import { ExerciseVideoModal } from './ExerciseVideoModal';
import { ExerciseReplaceModal } from './ExerciseReplaceModal';
import { calculateWorkoutCalories } from '@/lib/calorie-calculator';
import { DataService, getLocalDateString } from '@/lib/data-service';
import { useAuth } from '@/lib/auth-context';
import { ExerciseThumbnail } from './ExerciseThumbnail';
import { RoutineMuscleStrip } from './workout/RoutineMuscleStrip';
import type { ExerciseLog } from '@/types/database';
import { Card, ProgressBar, Skeleton } from './ui';
import { cleanActivityTitle } from '@/lib/activity-utils';
import {
  NuviaCache,
  todaySummaryKey,
  todayActivityKey,
  exerciseLogsKey,
} from '@/lib/nuvia-cache';

interface RoutineDetailViewProps {
  routine: WorkoutRoutine;
  onBack: () => void;
  onDeleteRoutine: (id: string) => void;
  onEditRoutine?: (routine: WorkoutRoutine) => void;
  onDuplicateRoutine?: (routineId: string) => void;
  onWorkoutFinished?: () => void;
  onNavigateHome?: () => void;
  initialMode?: 'overview' | 'workout';
  /** Recent exercise logs, for the muscle recovery strip. */
  recentLogs?: ExerciseLog[];
}

type WorkoutStatus = 'idle' | 'active' | 'paused' | 'finished';

function parseTargetReps(repsStr: string): number {
  const match = repsStr.match(/\d+/);
  return match ? parseInt(match[0], 10) : 10;
}

export function RoutineDetailView({
  routine: initialRoutine,
  onBack,
  onDeleteRoutine,
  onEditRoutine,
  onDuplicateRoutine,
  onWorkoutFinished,
  onNavigateHome,
  initialMode = 'overview',
  recentLogs = [],
}: RoutineDetailViewProps) {
  const { user, profile, refreshProfileAndGoals } = useAuth();

  // Active routine (can be updated if exercises are replaced in session)
  const [currentRoutine, setCurrentRoutine] = useState<WorkoutRoutine>(initialRoutine);
  useEffect(() => {
    setCurrentRoutine(initialRoutine);
  }, [initialRoutine]);

  // View mode: 'overview' (Apple-inspired summary & stats) vs 'workout' (live session player)
  const [viewMode, setViewMode] = useState<'overview' | 'workout'>(initialMode);

  // Lifetime stats from actual previous logs
  const [stats, setStats] = useState<RoutineWorkoutStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(true);

  // Recovery awareness: muscles trained in last 48h
  const [recentMuscles, setRecentMuscles] = useState<string[]>([]);

  // Progressive overload history: exercise name -> last session string
  const [exerciseHistoryMap, setExerciseHistoryMap] = useState<Record<string, string>>({});
  // Last session's completed sets per exercise (by lower-cased name), shown beside each set row.
  const [previousSetsMap, setPreviousSetsMap] = useState<Record<string, LoggedSet[]>>({});

  // Active workout session state
  const [status, setStatus] = useState<WorkoutStatus>('idle');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  // Set-by-set tracking state: exerciseId -> LoggedSet[]
  const [sessionSets, setSessionSets] = useState<Record<string, LoggedSet[]>>({});

  // Rest countdown timer state
  const [restSecondsRemaining, setRestSecondsRemaining] = useState<number | null>(null);
  const [isRestTimerActive, setIsRestTimerActive] = useState(false);
  const restTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Duration in minutes
  const defaultEstMinutes = Math.max(10, currentRoutine.exercises.length * 3);
  const [durationMinutes, setDurationMinutes] = useState<number>(defaultEstMinutes);
  const [hasManuallyAdjusted, setHasManuallyAdjusted] = useState<boolean>(false);

  // Modals
  const [selectedVideoExercise, setSelectedVideoExercise] = useState<RoutineExercise | null>(null);
  const [replacingExercise, setReplacingExercise] = useState<RoutineExercise | null>(null);
  const [showCompletionModal, setShowCompletionModal] = useState(false);

  // Stopwatch timer ref
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  // Guard against double-save (e.g. rapid taps on Finish)
  const isSavingRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);

  const ACTIVE_STORAGE_KEY = `nuvia_active_workout_${user?.id || 'demo'}`;

  // Initialize or restore active workout session
  useEffect(() => {
    let restored = false;
    try {
      const savedRaw = localStorage.getItem(ACTIVE_STORAGE_KEY);
      if (savedRaw) {
        const saved = JSON.parse(savedRaw);
        const age = Date.now() - (saved.lastSavedAt || 0);
        const isFresh = age < 18 * 60 * 60 * 1000; // within 18h
        if (isFresh && saved.routineId === currentRoutine.id && saved.sessionSets) {
          setSessionSets(saved.sessionSets);
          if (typeof saved.durationMinutes === 'number') setDurationMinutes(saved.durationMinutes);
          if (typeof saved.hasManuallyAdjusted === 'boolean') setHasManuallyAdjusted(saved.hasManuallyAdjusted);

          const timePassed = Math.floor(age / 1000);
          if (saved.status === 'active') {
            // Add background time elapsed (capped at 1 hour to prevent runaway timer if left open)
            setElapsedSeconds((saved.elapsedSeconds || 0) + Math.min(Math.max(0, timePassed), 3600));
            setStatus('active');
            setViewMode('workout');
          } else if (saved.status === 'paused') {
            setElapsedSeconds(saved.elapsedSeconds || 0);
            setStatus('paused');
            setViewMode('workout');
          }
          restored = true;
        }
      }
    } catch (e) {
      console.warn('Could not restore active session from localStorage:', e);
    }

    if (!restored) {
      const initialSetsMap: Record<string, LoggedSet[]> = {};
      currentRoutine.exercises.forEach((ex) => {
        const targetReps = parseTargetReps(ex.reps);
        const setCount = Math.max(1, ex.sets || 3);
        initialSetsMap[ex.id] = Array.from({ length: setCount }, (_, i) => ({
          set_number: i + 1,
          reps: targetReps,
          weight_kg: ex.target_weight_kg || undefined,
          completed: false,
        }));
      });
      setSessionSets(initialSetsMap);
    }
  }, [currentRoutine.id, user?.id, ACTIVE_STORAGE_KEY]);

  // Continuous autosave of active workout state to localStorage
  useEffect(() => {
    if (status === 'active' || status === 'paused') {
      try {
        localStorage.setItem(
          ACTIVE_STORAGE_KEY,
          JSON.stringify({
            routineId: currentRoutine.id,
            routineTitle: currentRoutine.title,
            routine: currentRoutine,
            sessionSets,
            elapsedSeconds,
            durationMinutes,
            hasManuallyAdjusted,
            status,
            lastSavedAt: Date.now(),
          })
        );
      } catch (err) {
        console.warn('Failed to autosave active workout:', err);
      }
    }
  }, [status, sessionSets, elapsedSeconds, durationMinutes, hasManuallyAdjusted, currentRoutine, ACTIVE_STORAGE_KEY]);

  // Flush active workout state on visibilitychange (tab switch) or beforeunload (window close)
  useEffect(() => {
    const handleFlush = () => {
      if (status === 'active' || status === 'paused') {
        try {
          localStorage.setItem(
            ACTIVE_STORAGE_KEY,
            JSON.stringify({
              routineId: currentRoutine.id,
              routineTitle: currentRoutine.title,
              routine: currentRoutine,
              sessionSets,
              elapsedSeconds,
              durationMinutes,
              hasManuallyAdjusted,
              status,
              lastSavedAt: Date.now(),
            })
          );
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('beforeunload', handleFlush);
    document.addEventListener('visibilitychange', handleFlush);
    return () => {
      window.removeEventListener('beforeunload', handleFlush);
      document.removeEventListener('visibilitychange', handleFlush);
    };
  }, [status, currentRoutine, sessionSets, elapsedSeconds, durationMinutes, hasManuallyAdjusted, ACTIVE_STORAGE_KEY]);

  // Load real routine stats, recovery info, and progressive overload history
  useEffect(() => {
    let isMounted = true;

    async function loadData() {
      setLoadingStats(true);
      try {
        const [statsData, recentMuscleData] = await Promise.all([
          DataService.getRoutineWorkoutStats(currentRoutine.id, currentRoutine.title, user?.id),
          DataService.getRecentMuscleTrainingHistory(user?.id),
        ]);

        if (!isMounted) return;
        setStats(statsData);
        setRecentMuscles(recentMuscleData.map((m) => m.muscle.toLowerCase()));

        // Fetch previous performance for each exercise
        const historyMap: Record<string, string> = {};
        const previousMap: Record<string, LoggedSet[]> = {};
        for (const ex of currentRoutine.exercises) {
          const prev = await DataService.getExercisePerformanceHistory(ex.name, user?.id);
          if (prev && prev.sets.length > 0) {
            const completedSets = prev.sets.filter((s) => s.completed);
            const repSummary = completedSets.map((s) => s.reps).join(', ');
            const weightPrefix = prev.sets[0]?.weight_kg ? `${prev.sets[0].weight_kg}kg · ` : '';
            historyMap[ex.name.toLowerCase()] = `${weightPrefix}${repSummary} reps`;
            previousMap[ex.name.toLowerCase()] = completedSets;

            // Pre-fill working weight from previous session if sets are unassigned
            if (prev.sets[0]?.weight_kg) {
              const lastWeight = prev.sets[0].weight_kg;
              setSessionSets((prevSets) => {
                const currentSets = prevSets[ex.id];
                if (!currentSets) return prevSets;
                const needsPrefill = currentSets.every((s) => !s.weight_kg);
                if (!needsPrefill) return prevSets;
                return {
                  ...prevSets,
                  [ex.id]: currentSets.map((s) => ({ ...s, weight_kg: lastWeight })),
                };
              });
            }
          }
        }
        if (isMounted) {
          setExerciseHistoryMap(historyMap);
          setPreviousSetsMap(previousMap);
        }
      } catch (err) {
        console.warn('Failed to load routine stats:', err);
      } finally {
        if (isMounted) setLoadingStats(false);
      }
    }

    loadData();
    return () => {
      isMounted = false;
    };
  }, [currentRoutine.id, currentRoutine.title, user?.id]);

  // Stopwatch timer interval
  useEffect(() => {
    if (status === 'active') {
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => {
          const next = prev + 1;
          if (!hasManuallyAdjusted && next >= 60) {
            setDurationMinutes(Math.max(1, Math.round(next / 60)));
          }
          return next;
        });
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [status, hasManuallyAdjusted]);

  // Rest countdown timer interval
  useEffect(() => {
    if (isRestTimerActive && restSecondsRemaining !== null && restSecondsRemaining > 0) {
      restTimerRef.current = setInterval(() => {
        setRestSecondsRemaining((prev) => {
          if (prev === null || prev <= 1) {
            setIsRestTimerActive(false);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (restTimerRef.current) {
        clearInterval(restTimerRef.current);
        restTimerRef.current = null;
      }
    }

    return () => {
      if (restTimerRef.current) clearInterval(restTimerRef.current);
    };
  }, [isRestTimerActive, restSecondsRemaining]);

  // Set-level management
  const handleToggleSetComplete = (exId: string, setIndex: number, restSeconds: number = 90) => {
    setSessionSets((prev) => {
      const sets = prev[exId] ? [...prev[exId]] : [];
      if (sets[setIndex]) {
        const nextComplete = !sets[setIndex].completed;
        sets[setIndex] = { ...sets[setIndex], completed: nextComplete };

        // If completing a set and workout is active, start rest timer!
        if (nextComplete && (status === 'active' || status === 'paused')) {
          setRestSecondsRemaining(restSeconds);
          setIsRestTimerActive(true);
        }
      }
      return { ...prev, [exId]: sets };
    });
  };

  const handleUpdateSetReps = (exId: string, setIndex: number, delta: number) => {
    setSessionSets((prev) => {
      const sets = prev[exId] ? [...prev[exId]] : [];
      if (sets[setIndex]) {
        const newReps = Math.max(1, sets[setIndex].reps + delta);
        sets[setIndex] = { ...sets[setIndex], reps: newReps };
      }
      return { ...prev, [exId]: sets };
    });
  };

  const handleUpdateSetWeight = (exId: string, setIndex: number, weight: number | undefined) => {
    setSessionSets((prev) => {
      const sets = prev[exId] ? [...prev[exId]] : [];
      if (sets[setIndex]) {
        sets[setIndex] = { ...sets[setIndex], weight_kg: weight };
      }
      return { ...prev, [exId]: sets };
    });
  };

  const handleAddSet = (exId: string, targetReps: number = 10) => {
    setSessionSets((prev) => {
      const sets = prev[exId] ? [...prev[exId]] : [];
      const newSetNumber = sets.length + 1;
      const lastSet = sets[sets.length - 1];
      const newSet: LoggedSet = {
        set_number: newSetNumber,
        reps: lastSet ? lastSet.reps : targetReps,
        weight_kg: lastSet?.weight_kg,
        completed: false,
      };
      return { ...prev, [exId]: [...sets, newSet] };
    });
  };

  const handleRemoveSet = (exId: string, setIndex: number) => {
    setSessionSets((prev) => {
      const sets = prev[exId] ? [...prev[exId]] : [];
      if (sets.length <= 1) return prev; // keep at least 1 set
      const filtered = sets.filter((_, i) => i !== setIndex).map((s, idx) => ({ ...s, set_number: idx + 1 }));
      return { ...prev, [exId]: filtered };
    });
  };

  // Skip & Replace Exercise in session
  const handleReplaceExercise = (originalExId: string, replacement: RoutineExercise) => {
    setCurrentRoutine((prev) => ({
      ...prev,
      exercises: prev.exercises.map((e) => (e.id === originalExId ? replacement : e)),
    }));

    // Transfer sets to new exercise id
    setSessionSets((prev) => {
      const existingSets = prev[originalExId] || [];
      const next = { ...prev };
      delete next[originalExId];
      next[replacement.id] = existingSets;
      return next;
    });
  };

  const handleAdjustDuration = (delta: number) => {
    setHasManuallyAdjusted(true);
    setDurationMinutes((prev) => Math.max(1, Math.min(180, prev + delta)));
  };

  const formatTimer = (seconds: number): string => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const handleStartWorkout = () => {
    setViewMode('workout');
    setStatus('active');
  };

  const handlePauseWorkout = () => {
    setStatus('paused');
  };

  const handleResumeWorkout = () => {
    setStatus('active');
  };

  // Execution calculations
  let totalSetsCount = 0;
  let completedSetsCount = 0;
  let completedExercisesCount = 0;

  currentRoutine.exercises.forEach((ex) => {
    const sets = sessionSets[ex.id] || [];
    totalSetsCount += sets.length;
    const finishedSets = sets.filter((s) => s.completed).length;
    completedSetsCount += finishedSets;
    if (sets.length > 0 && finishedSets === sets.length) {
      completedExercisesCount++;
    }
  });

  const progressPercent = totalSetsCount > 0 ? Math.round((completedSetsCount / totalSetsCount) * 100) : 0;

  // Dynamic live calories burned calculation
  const userWeight = profile?.weight_kg || 70;
  const currentCaloriesBurned = calculateWorkoutCalories({
    userWeightKg: userWeight,
    durationMinutes: durationMinutes,
    focus: currentRoutine.focus,
    executedExercisesCount: Math.max(1, completedExercisesCount),
    totalSetsExecuted: Math.max(currentRoutine.exercises.length * 2, completedSetsCount),
  });

  // Finish Workout: save session snapshot without modifying base routine definition
  const handleSaveAndConfirm = async (navigateHome: boolean) => {
    // ── Duplicate-save guard ────────────────────────────────────────────
    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);

    // Construct actual set-by-set performance
    const actualPerformance: ExercisePerformance[] = currentRoutine.exercises.map((ex) => {
      const logged = sessionSets[ex.id] || [];
      return {
        exercise_id: ex.id,
        name: ex.name,
        target_muscle: ex.target_muscle,
        sets: logged,
      };
    });

    const completedNames = currentRoutine.exercises
      .filter((ex) => (sessionSets[ex.id] || []).some((s) => s.completed))
      .map((ex) => ex.name)
      .join(', ');

    // Log workout session to database with exact sets, duration, and calories
    await DataService.addExerciseLog({
      user_id: user?.id || 'demo-user-001',
      exercise_type: cleanActivityTitle(currentRoutine.title).title,
      duration_minutes: durationMinutes,
      intensity: 'moderate',
      calories_burned: currentCaloriesBurned,
      distance_km: null,
      source: 'routine',
      description: `Completed ${completedSetsCount}/${totalSetsCount} sets (${completedExercisesCount}/${currentRoutine.exercises.length} exercises) in ${durationMinutes} mins: ${completedNames || currentRoutine.title}`,
      confidence: 'high',
      ai_analysis: {
        routine_id: currentRoutine.id,
        routine_title: currentRoutine.title,
        executed_count: completedExercisesCount,
        total_exercises: currentRoutine.exercises.length,
        calories: currentCaloriesBurned,
        user_adjusted_duration: hasManuallyAdjusted,
        actual_performance: actualPerformance,
      },
    });

    // Clear in-progress workout snapshot
    try {
      localStorage.removeItem(ACTIVE_STORAGE_KEY);
    } catch {
      // ignore
    }

    // Invalidate caches so other tabs/screens immediately see newly recorded exercises & calories
    const uid = user?.id || 'demo-user-001';
    const dateStr = getLocalDateString(new Date());
    NuviaCache.invalidate(todaySummaryKey(uid, dateStr));
    NuviaCache.invalidate(todayActivityKey(uid, dateStr));
    NuviaCache.invalidate(exerciseLogsKey(uid));
    NuviaCache.invalidatePrefix('today-summary:');
    NuviaCache.invalidatePrefix('today-activity:');
    NuviaCache.invalidatePrefix('exercise-logs:');

    await refreshProfileAndGoals();
    setShowCompletionModal(false);
    setIsSaving(false);
    isSavingRef.current = false;
    onWorkoutFinished?.();

    if (navigateHome && onNavigateHome) {
      onNavigateHome();
    } else {
      onBack();
    }
  };

  const handleDiscardWorkout = () => {
    if (confirm('Discard this in-progress workout session? Tracked progress for this session will be reset.')) {
      try {
        localStorage.removeItem(ACTIVE_STORAGE_KEY);
      } catch {
        // ignore
      }
      setStatus('idle');
      setElapsedSeconds(0);
      setViewMode('overview');
      const initialSetsMap: Record<string, LoggedSet[]> = {};
      currentRoutine.exercises.forEach((ex) => {
        const targetReps = parseTargetReps(ex.reps);
        const setCount = Math.max(1, ex.sets || 3);
        initialSetsMap[ex.id] = Array.from({ length: setCount }, (_, i) => ({
          set_number: i + 1,
          reps: targetReps,
          weight_kg: ex.target_weight_kg || undefined,
          completed: false,
        }));
      });
      setSessionSets(initialSetsMap);
    }
  };


  // Recovery warning calculation
  const routineFocusLower = (currentRoutine.focus || '').toLowerCase();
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

        {/* Title, focus and training days */}
        <div>
          <span className="inline-flex items-center h-7 px-3 rounded-full bg-activity/25 text-activity-ink text-xs font-semibold">
            {currentRoutine.focus || 'Workout'}
          </span>

          <h1 className="mt-2.5 text-[28px] font-extrabold tracking-tight text-fg leading-tight">
            {currentRoutine.title}
          </h1>
          <p className="mt-1 text-sm text-muted tabular-nums">
            {currentRoutine.exercises.length} exercises · about {defaultEstMinutes} min
          </p>

          {currentRoutine.description && (
            <p className="mt-2 text-sm text-fg-soft leading-relaxed">{currentRoutine.description}</p>
          )}

          {currentRoutine.days.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="Scheduled days">
              {currentRoutine.days.map((day) => (
                <span key={day} className="h-7 inline-flex items-center px-3 rounded-full bg-elevated text-fg-soft text-xs font-semibold">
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
          <span>Start workout</span>
        </button>

        {/* Real Lifetime Performance Statistics (Phase 3) */}
        <Card className="p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-fg">Your history</h2>
            {stats?.lastCompletedDate && (
              <span className="text-xs text-muted tabular-nums">
                Last done{' '}
                {new Date(stats.lastCompletedDate).toLocaleDateString('en-US', {
                  month: 'short',
                  day: 'numeric',
                })}
              </span>
            )}
          </div>

          {loadingStats ? (
            <div className="grid grid-cols-3 gap-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          ) : stats && stats.completedCount > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Workouts', value: String(stats.completedCount), dot: 'bg-activity', tint: 'bg-activity/20' },
                {
                  label: 'Time',
                  value:
                    stats.totalDurationMinutes >= 60
                      ? `${Math.floor(stats.totalDurationMinutes / 60)}h ${stats.totalDurationMinutes % 60}m`
                      : `${stats.totalDurationMinutes}m`,
                  dot: 'bg-activity',
                  tint: 'bg-activity/20',
                },
                { label: 'kcal', value: String(stats.totalCaloriesBurned), dot: 'bg-calories', tint: 'bg-calories/20' },
              ].map((s) => (
                <div key={s.label} className={`rounded-2xl p-3 ${s.tint}`}>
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

                  {/* Progressive Overload Insight Badge (Phase 10) */}
                  {exerciseHistoryMap[ex.name.toLowerCase()] && (
                    <p className="text-xs text-subtle mt-0.5 flex items-center gap-1">
                      <History className="w-3 h-3 shrink-0" />
                      <span className="truncate">Last: {exerciseHistoryMap[ex.name.toLowerCase()]}</span>
                    </p>
                  )}
                </div>

                <span
                  className="w-9 h-9 rounded-full bg-accent/20 text-green-ink flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                </span>
              </div>
            ))}
          </Card>
        </section>

        {/* Video Modal */}
        <ExerciseVideoModal
          exercise={selectedVideoExercise}
          isOpen={!!selectedVideoExercise}
          onClose={() => setSelectedVideoExercise(null)}
        />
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
        <button type="button" onClick={() => setViewMode('overview')} className="h-10 pl-2.5 pr-3.5 rounded-full bg-card border border-line/60 flex items-center gap-1.5 text-[13px] font-semibold text-fg-soft hover:text-fg transition-colors cursor-pointer">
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

          <div className="rounded-2xl bg-calories/20 px-3.5 py-3 text-right">
            <p className="flex items-center justify-end gap-1.5 text-[11px] font-semibold text-muted">
              <Flame className="w-3.5 h-3.5 text-calories-ink" />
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

        {/* Adjustable Duration Controls */}
        <div className="pl-3.5 pr-1.5 py-1.5 rounded-2xl bg-elevated flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-muted">Duration</span>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={() => handleAdjustDuration(-5)} aria-label="5 minutes less" className="h-10 px-3 rounded-[12px] bg-card text-fg text-xs font-bold tabular-nums cursor-pointer active:scale-95 transition-transform">
              −5
            </button>
            <span className="min-w-[60px] text-center text-sm font-bold text-fg tabular-nums">{durationMinutes} min</span>
            <button type="button" onClick={() => handleAdjustDuration(5)} aria-label="5 minutes more" className="h-10 px-3 rounded-[12px] bg-card text-fg text-xs font-bold tabular-nums cursor-pointer active:scale-95 transition-transform">
              +5
            </button>
          </div>
        </div>

        {/* Play/Pause/Finish Buttons */}
        <div className="flex gap-2">
          {status === 'active' ? (
            <>
              <button type="button" onClick={handlePauseWorkout} className="flex-1 h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color] cursor-pointer">
                <Pause className="w-4 h-4 fill-current" />
                <span>Pause</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setStatus('finished');
                  setShowCompletionModal(true);
                }}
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
                onClick={() => {
                  setStatus('finished');
                  setShowCompletionModal(true);
                }}
                className="flex-1 h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Finish early</span>
              </button>

              <button type="button" onClick={handleResumeWorkout} className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color] cursor-pointer">
                <Play className="w-4 h-4 fill-current" />
                <span>Resume</span>
              </button>
            </>
          )}
        </div>

        {status === 'paused' && (
          <button
            type="button"
            onClick={handleDiscardWorkout}
            className="w-full h-10 -mb-2 rounded-[var(--radius-control)] text-[13px] font-semibold text-red-ink hover:bg-danger/15 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            <span>Discard this session</span>
          </button>
        )}
      </Card>

      {/* Exercises with Set-by-Set Logging (Phase 4) */}
      <div className="space-y-3 pt-1">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-bold text-fg">Exercises</h2>
          <span className="text-xs text-muted">Tick a set to start the rest timer</span>
        </div>

        {currentRoutine.exercises.map((ex, exIdx) => {
          const sets = sessionSets[ex.id] || [];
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
                  <span className="absolute -right-1 -bottom-1 w-6 h-6 rounded-full bg-card text-green-ink flex items-center justify-center soft-card">
                    <Play className="w-3 h-3 fill-current ml-px" />
                  </span>
                </button>

                <div className="min-w-0 flex-1">
                  <h3 className="text-[15px] font-bold text-fg leading-snug">{ex.name}</h3>
                  <p className="mt-0.5 text-xs text-muted tabular-nums">
                    {ex.sets} × {ex.reps} · {ex.target_muscle}
                  </p>

                  {/* Progressive Overload Badge */}
                  {exerciseHistoryMap[ex.name.toLowerCase()] && (
                    <p className="text-xs text-subtle mt-0.5 flex items-center gap-1">
                      <History className="w-3 h-3 shrink-0" />
                      <span className="truncate">Last: {exerciseHistoryMap[ex.name.toLowerCase()]}</span>
                    </p>
                  )}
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

              {/* Set-by-Set Table (Phase 4) */}
              <div className="space-y-1.5">
                <div className="grid grid-cols-[46px_minmax(0,1fr)_64px_44px] gap-2 px-2 text-[11px] text-muted font-semibold">
                  <span>Set</span>
                  <span className="text-center">Reps</span>
                  <span className="text-center">kg</span>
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
                        const prev = previousSetsMap[ex.name.toLowerCase()]?.[sIdx];
                        if (!prev) return null;
                        return (
                          <span
                            className="mt-0.5 text-[11px] font-medium text-muted tabular-nums whitespace-nowrap"
                            title="Last session"
                          >
                            {prev.weight_kg ? `${prev.weight_kg}×${prev.reps}` : `×${prev.reps}`}
                          </span>
                        );
                      })()}
                    </span>

                    {/* Reps stepper */}
                    <div className="flex items-center justify-center gap-0.5 min-w-0">
                      <button
                        type="button"
                        onClick={() => handleUpdateSetReps(ex.id, sIdx, -1)}
                        aria-label={`One rep less for set ${set.set_number}`}
                        className="w-9 min-w-0 h-10 rounded-[12px] bg-card text-fg flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="font-bold tabular-nums text-fg text-[15px] w-7 text-center shrink-0">
                        {set.reps}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateSetReps(ex.id, sIdx, 1)}
                        aria-label={`One rep more for set ${set.set_number}`}
                        className="w-9 min-w-0 h-10 rounded-[12px] bg-card text-fg flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Weight input */}
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={set.weight_kg ?? ''}
                      placeholder="–"
                      onChange={(e) =>
                        handleUpdateSetWeight(
                          ex.id,
                          sIdx,
                          e.target.value ? Number(e.target.value) : undefined
                        )
                      }
                      inputMode="decimal"
                      aria-label={`Weight for set ${set.set_number} in kilograms`}
                      className="w-full h-10 px-1 text-center tabular-nums text-[15px] font-bold rounded-[12px] bg-card border border-line/60 text-fg placeholder:text-subtle focus:outline-none focus:border-accent"
                    />

                    {/* Completion Toggle */}
                    <button
                      type="button"
                      onClick={() => handleToggleSetComplete(ex.id, sIdx, ex.rest_seconds ?? 90)}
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

                {/* Log the next set in one tap */}
                {nextSetIdx >= 0 ? (
                  <button
                    type="button"
                    onClick={() => handleToggleSetComplete(ex.id, nextSetIdx, restSec)}
                    className="mt-3 w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent text-sm font-bold tabular-nums flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
                  >
                    <Check className="w-4 h-4 stroke-[3]" />
                    <span>
                      Log set {sets[nextSetIdx].set_number} · {sets[nextSetIdx].reps} reps
                      {sets[nextSetIdx].weight_kg ? ` × ${sets[nextSetIdx].weight_kg} kg` : ''}
                    </span>
                  </button>
                ) : null}
              </div>

              {/* Add / Remove Set Row */}
              <div className="flex items-center justify-between -my-1.5">
                <button
                  type="button"
                  onClick={() => handleAddSet(ex.id, parseTargetReps(ex.reps))}
                  className="h-10 text-[13px] font-semibold text-green-ink flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add set</span>
                </button>

                {sets.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveSet(ex.id, sets.length - 1)}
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
      {isRestTimerActive && restSecondsRemaining !== null && restSecondsRemaining > 0 && (
        <div
          role="timer"
          aria-label="Rest timer"
          className="sticky z-30 glass rounded-[26px] p-3 pl-5 flex items-center justify-between gap-3 animate-fadeIn"
          style={{ bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px) + 12px)' }}
        >
          <div>
            <p className="text-xs font-semibold text-fg-soft">Rest</p>
            <p className="mt-0.5 text-[28px] leading-none font-extrabold tabular-nums text-fg">
              {formatTimer(restSecondsRemaining)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRestSecondsRemaining((prev) => Math.max(1, (prev ?? 0) - 15))}
              className="h-11 min-w-[48px] px-2.5 rounded-[var(--radius-control)] bg-card text-fg text-sm font-bold tabular-nums cursor-pointer"
            >
              −15
            </button>
            <button
              type="button"
              onClick={() => setRestSecondsRemaining((prev) => (prev ?? 0) + 15)}
              className="h-11 min-w-[48px] px-2.5 rounded-[var(--radius-control)] bg-card text-fg text-sm font-bold tabular-nums cursor-pointer"
            >
              +15
            </button>
            <button
              type="button"
              onClick={() => {
                setIsRestTimerActive(false);
                setRestSecondsRemaining(0);
              }}
              className="h-11 px-4 rounded-[var(--radius-control)] bg-accent text-on-accent text-sm font-bold hover:bg-accent-hover cursor-pointer"
            >
              Skip
            </button>
          </div>
        </div>
      )}

      {/* Completion Dialog */}
      {showCompletionModal && (
        <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-5 animate-fadeIn">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Workout complete"
            className="w-full max-w-sm bg-card border border-line/60 rounded-[28px] p-6 soft-card text-center"
          >
            <div className="w-16 h-16 rounded-full bg-success/30 text-activity-ink flex items-center justify-center mx-auto">
              <Award className="w-8 h-8" />
            </div>

            <h3 className="mt-4 text-xl font-extrabold tracking-tight text-fg">Workout complete</h3>
            <p className="text-sm text-muted mt-1">
              {completedSetsCount} sets across {completedExercisesCount} exercises
            </p>

            <div className="mt-5 grid grid-cols-2 gap-2 text-left">
              <div className="p-3.5 rounded-2xl bg-activity/20">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                  <span className="w-2 h-2 rounded-full bg-activity" aria-hidden="true" />
                  Duration
                </p>
                <p className="mt-1.5 text-xl font-extrabold text-fg tabular-nums leading-none">
                  {durationMinutes} <span className="text-xs font-semibold text-muted">min</span>
                </p>
              </div>
              <div className="p-3.5 rounded-2xl bg-calories/20">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                  <span className="w-2 h-2 rounded-full bg-calories" aria-hidden="true" />
                  Burned
                </p>
                <p className="mt-1.5 text-xl font-extrabold text-fg tabular-nums leading-none">
                  {currentCaloriesBurned} <span className="text-xs font-semibold text-muted">kcal</span>
                </p>
              </div>
            </div>

            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => handleSaveAndConfirm(true)}
                disabled={isSaving}
                className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed text-on-accent font-bold text-sm active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
              >
                {isSaving ? 'Saving…' : 'Save and see today'}
              </button>

              <button
                type="button"
                onClick={() => handleSaveAndConfirm(false)}
                disabled={isSaving}
                className="w-full h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 disabled:opacity-60 disabled:cursor-not-allowed text-fg font-semibold text-sm transition-colors cursor-pointer"
              >
                {isSaving ? 'Saving…' : 'Save and go to routines'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Video Modal */}
      <ExerciseVideoModal
        exercise={selectedVideoExercise}
        isOpen={!!selectedVideoExercise}
        onClose={() => setSelectedVideoExercise(null)}
      />

      {/* Skip / Replace Modal (Phase 5) */}
      <ExerciseReplaceModal
        exercise={replacingExercise}
        isOpen={!!replacingExercise}
        onClose={() => setReplacingExercise(null)}
        onReplace={handleReplaceExercise}
      />
    </div>
  );
}
