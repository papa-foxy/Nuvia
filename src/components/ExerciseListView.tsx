'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ScreenHeader } from './ScreenHeader';
import { Card, EmptyState, ProgressBar, ProgressRing, SectionHeader, SegmentedControl, Skeleton } from './ui';
import { MuscleRecoveryCard } from './workout/MuscleRecoveryCard';
import { ExerciseLibraryView } from './ExerciseLibraryView';
import { DataService, getLocalDateString } from '@/lib/data-service';
import { Meal, ExerciseLog, DailySummary } from '@/types/database';
import { WorkoutRoutine, RoutineExercise } from '@/types/routine';
import {
  Play,
  Plus,
  Sparkles,
  Dumbbell,
  Trash2,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Activity,
  Flame,
  Clock,
  Calendar,
  Heart,
  Droplets,
  Moon,
  Copy,
  Pencil,
} from 'lucide-react';
import { ExerciseVideoModal } from './ExerciseVideoModal';
import { PasteAiRoutineModal } from './PasteAiRoutineModal';
import { ManualRoutineModal } from './ManualRoutineModal';
import { RoutineDetailView } from './RoutineDetailView';
import { RoutineEditView } from './RoutineEditView';
import { ExerciseThumbnail } from './ExerciseThumbnail';
import { DayDetailsModal } from './DayDetailsModal';
import { ActivityDetailsModal } from './ActivityDetailsModal';
import { TabType } from './Navigation';
import { cleanActivityTitle, getActivityDisplayData } from '@/lib/activity-utils';
import { FitnessContextService } from '@/lib/fitness-context-service';
import { NuviaFitnessContext } from '@/types/fitness-context';
import { NuviaNextActionCard } from './adaptive/NuviaNextActionCard';
import { MissedSessionNotice } from './adaptive/MissedSessionNotice';
import type { RescheduleProposal } from '@/types/adaptive-training';
import { WeeklyAdaptationStrip } from './adaptive/WeeklyAdaptationStrip';
import { WeeklyReportModal } from './adaptive/WeeklyReportModal';
import { NuviaBottomSheet } from './NuviaBottomSheet';

interface ExerciseListViewProps {
  onOpenAddExercise: () => void;
  onOpenAddMeal?: () => void;
  onNavigateTab?: (tab: TabType) => void;
  initialViewMode?: 'today' | 'plans' | 'library' | 'history';
  refreshKey?: number;
  onWorkoutFinished?: () => void;
}

function intensityColor(intensity: string) {
  if (intensity === 'high') return 'var(--theme-danger)';
  if (intensity === 'low') return 'var(--theme-success)';
  return 'var(--theme-warn)';
}

function fmtDuration(mins: number) {
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

export function ExerciseListView({
  onOpenAddExercise,
  onOpenAddMeal,
  onNavigateTab,
  initialViewMode = 'today',
  refreshKey,
  onWorkoutFinished,
}: ExerciseListViewProps) {
  const { user, goals } = useAuth();
  const [viewMode, setViewMode] = useState<'today' | 'plans' | 'library' | 'history'>(initialViewMode);

  // Routines State
  const [routines, setRoutines] = useState<WorkoutRoutine[]>([]);
  const [loadingRoutines, setLoadingRoutines] = useState(true);
  const [selectedRoutine, setSelectedRoutine] = useState<WorkoutRoutine | null>(null);
  const [editingRoutine, setEditingRoutine] = useState<WorkoutRoutine | null>(null);
  const [routineInitialMode, setRoutineInitialMode] = useState<'overview' | 'workout'>('overview');

  // Activity Logs State
  const [exercises, setExercises] = useState<ExerciseLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);

  // Modals
  const [selectedVideoExercise, setSelectedVideoExercise] = useState<RoutineExercise | null>(null);
  const [isAiPasteOpen, setIsAiPasteOpen] = useState(false);
  const [isManualRoutineOpen, setIsManualRoutineOpen] = useState(false);
  const [showRecoverySheet, setShowRecoverySheet] = useState(false);
  const [selectedHistoryLog, setSelectedHistoryLog] = useState<ExerciseLog | null>(null);
  const [isHistoryDetailOpen, setIsHistoryDetailOpen] = useState(false);

  // Feedback banner
  const [successBanner, setSuccessBanner] = useState<string | null>(null);

  // Adaptive Engine State
  const [fitnessContext, setFitnessContext] = useState<NuviaFitnessContext | null>(null);
  const [isWeeklyReportOpen, setIsWeeklyReportOpen] = useState(false);

  // Calendar & History State
  const today = new Date();
  const todayStr = getLocalDateString(today);

  const [selectedMonthOffset, setSelectedMonthOffset] = useState(0);
  const [isDayModalOpen, setIsDayModalOpen] = useState(false);
  const [inspectDateStr, setInspectDateStr] = useState<string>(todayStr);

  const [activityMap, setActivityMap] = useState<
    Record<string, { hasMeal: boolean; hasWorkout: boolean; calories: number; burned: number }>
  >({});
  const [inspectSummary, setInspectSummary] = useState<DailySummary | null>(null);
  const [inspectMeals, setInspectMeals] = useState<Meal[]>([]);
  const [inspectExercises, setInspectExercises] = useState<ExerciseLog[]>([]);

  // Load activity map when entering history mode or on initial load
  useEffect(() => {
    if (viewMode === 'history' && Object.keys(activityMap).length === 0) {
      DataService.getActivityMap(user?.id).then(setActivityMap);
    }
  }, [viewMode, user?.id, activityMap]);

  const handleDayClick = async (dateStr: string) => {
    setInspectDateStr(dateStr);
    setIsDayModalOpen(true);

    const [s, m, e] = await Promise.all([
      DataService.getDailySummary(user?.id, dateStr),
      DataService.getMeals(user?.id, dateStr),
      DataService.getExerciseLogs(user?.id, dateStr),
    ]);
    setInspectSummary(s);
    setInspectMeals(m);
    setInspectExercises(e);
  };

  // Calendar calculations
  const viewedDate = new Date(today.getFullYear(), today.getMonth() + selectedMonthOffset, 1);
  const viewedYear = viewedDate.getFullYear();
  const viewedMonth = viewedDate.getMonth();
  const monthName = viewedDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const firstDayIndex = (new Date(viewedYear, viewedMonth, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(viewedYear, viewedMonth + 1, 0).getDate();

  // Find routine matching inspect day
  const [iY, iM, iD] = inspectDateStr.split('-').map(Number);
  const inspectDateObj = new Date(iY || today.getFullYear(), (iM || 1) - 1, iD || 1);
  const inspectDayName = inspectDateObj.toLocaleDateString('en-US', { weekday: 'long' });
  const inspectRoutine = routines.find((r) =>
    r.days.map((d) => d.toLowerCase()).includes(inspectDayName.toLowerCase())
  );

  // Tomorrow calculations
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const tomorrowDayName = tomorrow.toLocaleDateString('en-US', { weekday: 'long' });
  const todayDayName = today.toLocaleDateString('en-US', { weekday: 'long' });
  const todayFormatted = today.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const todayAct = activityMap[todayStr];
  const todayHasWorkout = exercises.length > 0 || Boolean(todayAct?.hasWorkout);
  const todayRoutine = routines.find((r) =>
    r.days.map((d) => d.toLowerCase()).includes(todayDayName.toLowerCase())
  );
  const tomorrowRoutine = routines.find((r) =>
    r.days.map((d) => d.toLowerCase()).includes(tomorrowDayName.toLowerCase())
  );
  const isTomorrowRest = routines.length > 0 && !tomorrowRoutine;

  // Next scheduled routine within 7 days
  const nextScheduled = useMemo(() => {
    for (let i = 1; i <= 7; i++) {
      const futureDate = new Date(today);
      futureDate.setDate(today.getDate() + i);
      const dayName = futureDate.toLocaleDateString('en-US', { weekday: 'long' });
      const found = routines.find((r) =>
        r.days.map((d) => d.toLowerCase()).includes(dayName.toLowerCase())
      );
      if (found) {
        return {
          routine: found,
          dayName,
          daysAhead: i,
          dateStr: getLocalDateString(futureDate),
          dateFormatted: futureDate.toLocaleDateString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
          }),
        };
      }
    }
    return null;
  }, [routines, today]);

  const loadAll = async () => {
    setLoadingRoutines(true);
    setLoadingLogs(true);

    const [routinesData, logsData, fitCtx] = await Promise.all([
      DataService.getWorkoutRoutines(user?.id),
      DataService.getExerciseLogs(user?.id),
      FitnessContextService.getFitnessContext(user?.id),
    ]);

    setRoutines(routinesData);
    setExercises(logsData);
    setFitnessContext(fitCtx);
    setLoadingRoutines(false);
    setLoadingLogs(false);
  };

  // Active in-progress workout session detector (for recovery if tab closed/switched)
  const [activeSession, setActiveSession] = useState<{
    routineId: string;
    routineTitle: string;
    routine: WorkoutRoutine;
    status: 'active' | 'paused';
    elapsedSeconds: number;
    completedSetsCount: number;
    totalSetsCount: number;
  } | null>(null);

  const checkActiveSession = () => {
    try {
      const raw = localStorage.getItem(`nuvia_active_workout_${user?.id || 'demo'}`);
      if (raw) {
        const saved = JSON.parse(raw);
        const age = Date.now() - (saved.lastSavedAt || 0);
        if (age < 18 * 60 * 60 * 1000 && saved.routine && saved.sessionSets) {
          let totalSets = 0;
          let doneSets = 0;
          Object.values(saved.sessionSets as Record<string, any[]>).forEach((sets) => {
            totalSets += sets.length;
            doneSets += sets.filter((s: any) => s.completed).length;
          });
          setActiveSession({
            routineId: saved.routineId,
            routineTitle: saved.routineTitle || saved.routine.title,
            routine: saved.routine,
            status: saved.status || 'paused',
            elapsedSeconds: saved.elapsedSeconds || 0,
            completedSetsCount: doneSets,
            totalSetsCount: totalSets,
          });
          return;
        }
      }
      setActiveSession(null);
    } catch {
      setActiveSession(null);
    }
  };

  useEffect(() => {
    loadAll();
    checkActiveSession();
  }, [user?.id, refreshKey]);

  useEffect(() => {
    checkActiveSession();
  }, [selectedRoutine]);

  const handleResumeActiveSession = () => {
    if (activeSession) {
      setSelectedRoutine(activeSession.routine);
      setRoutineInitialMode('workout');
    }
  };

  const handleDiscardActiveSession = () => {
    if (confirm('Discard this in-progress workout session?')) {
      try {
        localStorage.removeItem(`nuvia_active_workout_${user?.id || 'demo'}`);
      } catch {
        // ignore
      }
      setActiveSession(null);
    }
  };

  const showNotification = (msg: string) => {
    setSuccessBanner(msg);
    setTimeout(() => setSuccessBanner(null), 4000);
  };

  const handleSaveRoutinesFromAi = async (newRoutines: WorkoutRoutine[]) => {
    for (const r of newRoutines) {
      await DataService.saveWorkoutRoutine(r, user?.id);
    }
    await loadAll();
    showNotification(`Added ${newRoutines.length} routine(s) from AI consultation!`);
  };

  const handleSaveManualRoutine = async (routine: WorkoutRoutine) => {
    await DataService.saveWorkoutRoutine(routine, user?.id);
    await loadAll();
    showNotification(`Saved "${routine.title}"!`);
  };

  const handleDeleteRoutine = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (confirm('Are you sure you want to remove this workout routine?')) {
      await DataService.deleteWorkoutRoutine(id, user?.id);
      if (selectedRoutine?.id === id) {
        setSelectedRoutine(null);
      }
      await loadAll();
      showNotification('Workout routine removed.');
    }
  };

  const handleEditRoutine = (routine: WorkoutRoutine, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingRoutine(routine);
  };

  const handleDuplicateRoutine = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const cloned = await DataService.duplicateWorkoutRoutine(id, user?.id);
    if (cloned) {
      await loadAll();
      showNotification(`Duplicated routine as "${cloned.title}"`);
    }
  };

  const handleSaveEditedRoutine = async (updated: WorkoutRoutine) => {
    await DataService.saveWorkoutRoutine(updated, user?.id);
    if (selectedRoutine?.id === updated.id) {
      setSelectedRoutine(updated);
    }
    await loadAll();
    showNotification(`Updated "${updated.title}"`);
  };

  const handleStartWorkoutDirect = (routine: WorkoutRoutine, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setRoutineInitialMode('workout');
    setSelectedRoutine(routine);
  };

  const handleOpenRoutineOverview = (routine: WorkoutRoutine) => {
    setRoutineInitialMode('overview');
    setSelectedRoutine(routine);
  };

  const handleCompleteExerciseFromVideo = async (ex: RoutineExercise) => {
    await DataService.addExerciseLog({
      user_id: user?.id || 'demo-user-001',
      exercise_type: `${ex.name} (${ex.sets} sets × ${ex.reps})`,
      duration_minutes: ex.sets * 3,
      intensity: 'moderate',
      calories_burned: ex.sets * 25,
      distance_km: null,
      source: 'manual',
      description: `Completed from routine: ${ex.name}`,
      confidence: 'high',
      ai_analysis: { ai_tip: `Great work completing ${ex.name}! Target: ${ex.target_muscle}` },
    });
    await loadAll();
    showNotification(`Logged ${ex.name} (+${ex.sets * 25} kcal)!`);
  };

  const handleDeleteExercise = async (id: string) => {
    if (confirm('Delete this exercise log entry?')) {
      await DataService.deleteExerciseLog(id, user?.id);
      await loadAll();
      showNotification('Exercise log removed.');
    }
  };

  // A missed session is shown as a small note under today's activity.
  const missedProposal: RescheduleProposal | null = (() => {
    const next = fitnessContext?.adaptive?.next_action;
    if (next && next.type === 'reschedule') return next.proposal;
    return fitnessContext?.adaptive?.pending_proposals?.[0] ?? null;
  })();

  const handleNextActionClick = (action: any) => {
    if (action.type === 'start_workout') {
      const routine = routines.find((r) => r.id === action.routineId);
      if (routine) {
        handleStartWorkoutDirect(routine);
      }
    } else if (action.type === 'continue_workout') {
      handleResumeActiveSession();
    } else if (action.type === 'recovery') {
      setShowRecoverySheet(true);
    } else if (action.type === 'optional_activity') {
      onOpenAddExercise();
    }
  };

  const handleAcceptAdaptiveProposal = async (proposal: any, selectedOption: any) => {
    if (!user?.id) return;
    try {
      const targetDate = selectedOption.to_date || proposal.suggested_date || todayStr;
      await DataService.saveScheduleAdaptation({
        user_id: user.id,
        routine_id: proposal.routine_id,
        routine_title: proposal.routine_title,
        date: targetDate,
        original_date: proposal.from_date,
        target_date: targetDate,
        action: selectedOption.action === 'move' ? 'move_workout' : selectedOption.action === 'add_activity' ? 'add_activity' : 'cancel_workout',
        reason: proposal.reason,
        status: 'accepted',
        user_confirmed: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      FitnessContextService.invalidateFitnessContext(user.id);
      await loadAll();
      showNotification('Schedule adapted successfully.');
    } catch (e) {
      console.error('Failed to accept adaptive proposal', e);
    }
  };

  const handleUndoAdaptation = async (changeId: string) => {
    try {
      await DataService.undoScheduleAdaptation(changeId);
      FitnessContextService.invalidateFitnessContext(user?.id);
      await loadAll();
      showNotification('Schedule adaptation undone.');
    } catch (e) {
      console.error('Failed to undo schedule adaptation', e);
    }
  };

  // Filter to today's exercises for the Today view
  const todayExercises = useMemo(() => {
    return exercises.filter(
      (e) => new Date(e.created_at || new Date()).toDateString() === today.toDateString()
    );
  }, [exercises, today]);

  const totalBurned = todayExercises.reduce(
    (sum, e) => sum + (Number(e.calories_burned) || 0),
    0
  );
  const totalMinutes = todayExercises.reduce(
    (sum, e) => sum + (Number(e.duration_minutes) || 0),
    0
  );

  const minutesTarget = Number(goals?.exercise_minutes_target) || 0;

  // History stats
  const historyStats = useMemo(() => {
    let activeDays = 0;
    let totalKcal = 0;
    let workoutsCount = 0;

    Object.values(activityMap).forEach((val) => {
      if (val.hasWorkout || val.burned > 0) {
        activeDays++;
        totalKcal += val.burned || 0;
        if (val.hasWorkout) workoutsCount++;
      }
    });

    return {
      activeDays: Math.max(activeDays, exercises.length > 0 ? 1 : 0),
      workoutsCount: Math.max(workoutsCount, exercises.length),
      totalKcal: Math.max(
        totalKcal,
        exercises.reduce((s, e) => s + (Number(e.calories_burned) || 0), 0)
      ),
    };
  }, [activityMap, exercises]);

  // Group historical exercises by date strictly from timestamp, descending
  const groupedExercises = useMemo(() => {
    const sorted = [...exercises].sort((a, b) => {
      const timeA = new Date(a.created_at || 0).getTime();
      const timeB = new Date(b.created_at || 0).getTime();
      return timeB - timeA;
    });

    const map = new Map<string, ExerciseLog[]>();
    sorted.forEach((ex) => {
      const d = new Date(ex.created_at || new Date());
      const key = d.toLocaleDateString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
      });
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(ex);
    });
    return Array.from(map.entries());
  }, [exercises]);

  // If a routine is active in workout or overview mode
  if (selectedRoutine) {
    return (
      <>
        <RoutineDetailView
          routine={selectedRoutine}
          recentLogs={exercises}
          initialMode={routineInitialMode}
          onBack={() => {
            setSelectedRoutine(null);
            loadAll();
          }}
          onDeleteRoutine={async (id) => {
            await handleDeleteRoutine(id);
          }}
          onEditRoutine={(r) => setEditingRoutine(r)}
          onDuplicateRoutine={(id) => handleDuplicateRoutine(id)}
          onWorkoutFinished={() => {
            loadAll();
            checkActiveSession();
            showNotification('Workout completed & calories calculated! Recorded on homepage.');
            onWorkoutFinished?.();
          }}
          onNavigateHome={() => {
            setSelectedRoutine(null);
            if (onNavigateTab) {
              onNavigateTab('home');
            }
          }}
        />

        {editingRoutine && (
          <RoutineEditView
            routine={editingRoutine}
            isOpen={!!editingRoutine}
            onClose={() => setEditingRoutine(null)}
            onSave={async (updated) => {
              await handleSaveEditedRoutine(updated);
              setEditingRoutine(null);
            }}
          />
        )}
      </>
    );
  }

  return (
    <div className="flex-1 flex flex-col pb-28 px-5 pt-4 w-full max-w-md mx-auto space-y-5 animate-fadeIn">
      {/* ── HEADER ──────────────────────────────────────────────────────── */}
      <div className="-mx-5">
        <ScreenHeader
          eyebrow={todayDayName}
          title="Workout"
          onOpenProfile={() => onNavigateTab?.('profile')}
        />
      </div>

      {/* ── TOAST NOTIFICATION ──────────────────────────────────────────── */}
      {successBanner && (
        <div role="status" className="p-3.5 rounded-2xl bg-success/25 text-activity-ink text-[13px] font-semibold flex items-center gap-2 animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successBanner}</span>
        </div>
      )}

      {/* ── ACTIVE IN-PROGRESS WORKOUT RECOVERY BANNER ────────────────────── */}
      {activeSession && (
        <Card className="p-4 space-y-3.5 animate-fadeIn">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-warn/25 text-orange-ink flex items-center justify-center shrink-0" aria-hidden="true">
              <Clock className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-fg">Workout in progress</p>
              <p className="text-xs text-muted truncate">{activeSession.routineTitle}</p>
            </div>
            <span className="text-xs font-bold text-fg tabular-nums shrink-0">
              {activeSession.completedSetsCount}/{activeSession.totalSetsCount} sets
            </span>
          </div>
          <ProgressBar
            value={activeSession.completedSetsCount}
            max={activeSession.totalSetsCount}
            tone="activity"
            label="Sets completed"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleDiscardActiveSession}
              className="h-11 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg text-sm font-semibold transition-colors cursor-pointer"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleResumeActiveSession}
              className="h-11 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent text-sm font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>Resume</span>
            </button>
          </div>
        </Card>
      )}

      {/* ── COMPACT APPLE SEGMENTED CONTROL ─────────────────────────────── */}
      <SegmentedControl
        ariaLabel="Workout sections"
        value={viewMode}
        onChange={setViewMode}
        options={[
          { value: 'today', label: 'Today' },
          { value: 'plans', label: 'Routines' },
          { value: 'library', label: 'Library' },
          { value: 'history', label: 'History' },
        ]}
      />

      {/* ── EXERCISE LIBRARY ────────────────────────────────────────────── */}
      {viewMode === 'library' && (
        <ExerciseLibraryView />
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ── 1. TODAY VIEW ("What have I done today, and what next?") ────── */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {viewMode === 'today' && (
        <div className="space-y-5">
          {/* ── WEEKLY ADAPTATION STRIP ──────────────────────────────────── */}
          <WeeklyAdaptationStrip
            days={fitnessContext?.adaptive?.weekly_view || []}
            onOpenWeeklyReport={() => setIsWeeklyReportOpen(true)}
          />

          {/* ── TODAY'S ACTIVITY (mint, the activity colour) ──────────────── */}
          <section
            aria-label="Today's activity"
            className="soft-card rounded-[var(--radius-card)] bg-activity-soft p-5"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-fg">Today&apos;s activity</h2>
                <p className="text-xs text-muted mt-0.5">{todayFormatted}</p>
                <div className="mt-4 flex items-end gap-6">
                  <div>
                    <span className="block text-[32px] font-extrabold text-fg tracking-tight leading-none tabular-nums">
                      {totalMinutes}
                      <span className="ml-1 text-sm font-semibold text-muted">min</span>
                    </span>
                    <span className="block text-xs font-medium text-muted mt-1.5">Active time</span>
                  </div>
                  <div>
                    <span className="block text-[32px] font-extrabold text-fg tracking-tight leading-none tabular-nums">
                      {totalBurned.toLocaleString()}
                      <span className="ml-1 text-sm font-semibold text-muted">kcal</span>
                    </span>
                    <span className="block text-xs font-medium text-muted mt-1.5">Burned</span>
                  </div>
                </div>
              </div>
              {minutesTarget > 0 && (
                <ProgressRing
                  value={totalMinutes}
                  max={minutesTarget}
                  size={76}
                  stroke={8}
                  from="var(--theme-activity)"
                  label="Active minutes today"
                >
                  <span className="text-[11px] font-semibold text-muted leading-none">Goal</span>
                  <span className="mt-1 text-sm font-extrabold text-fg leading-none tabular-nums">{minutesTarget}m</span>
                </ProgressRing>
              )}
            </div>

            <div className="mt-4 pt-3.5 border-t border-activity/40 flex items-start gap-2 text-[13px] leading-snug text-fg-soft">
              {todayExercises.length > 0 ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-px text-activity-ink" />
                  <span className="min-w-0">
                    Done: <strong className="font-semibold text-fg">{cleanActivityTitle(todayExercises[todayExercises.length - 1]?.exercise_type).title}</strong>
                  </span>
                </>
              ) : todayRoutine ? (
                <>
                  <Dumbbell className="w-4 h-4 shrink-0 mt-px text-activity-ink" />
                  <span className="min-w-0">
                    Planned: <strong className="font-semibold text-fg">{cleanActivityTitle(todayRoutine.title).title}</strong>
                  </span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 shrink-0 mt-px text-activity-ink" />
                  <span className="min-w-0">Recovery day. No workout scheduled.</span>
                </>
              )}
            </div>
          </section>

          {/* ── MISSED SESSION: a quiet note under today, not the main card ── */}
          {missedProposal && (
            <MissedSessionNotice proposal={missedProposal} onChoose={handleAcceptAdaptiveProposal} />
          )}

          {/* ── NUVIA NEXT ACTION CARD (what to do today) ───────────────── */}
          {fitnessContext?.adaptive?.next_action && fitnessContext.adaptive.next_action.type !== 'reschedule' && (
            <NuviaNextActionCard
              action={fitnessContext.adaptive.next_action}
              onActionClick={handleNextActionClick}
              onAcceptProposal={handleAcceptAdaptiveProposal}
              onUndoProposal={handleUndoAdaptation}
            />
          )}

          {/* ── MUSCLE RECOVERY (body map from logged sets) ──────────────── */}
          {!loadingLogs && <MuscleRecoveryCard logs={exercises} />}

          {/* ── UP NEXT (Action-First) ──────────────────────────────────── */}
          <div className="space-y-3">
            <SectionHeader title="Up next" />

            {tomorrowRoutine ? (
              /* Tomorrow is a workout day */
              <Card className="p-4 space-y-3.5">
                <div className="flex items-center gap-3">
                  <span className="w-14 h-14 rounded-xl bg-elevated overflow-hidden shrink-0 flex items-center justify-center">
                    {tomorrowRoutine.exercises[0] ? (
                      <ExerciseThumbnail
                        exercise={tomorrowRoutine.exercises[0]}
                        aspectRatio="1/1"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Dumbbell className="w-5 h-5 text-muted" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-semibold text-muted">
                      Tomorrow · {tomorrowRoutine.exercises.length} exercises
                    </span>
                    <span className="block text-[15px] font-bold text-fg truncate mt-0.5">
                      {cleanActivityTitle(tomorrowRoutine.title).title}
                    </span>
                    <span className="block text-xs text-muted mt-0.5 truncate">
                      {tomorrowRoutine.focus || 'Strength & Conditioning'}
                    </span>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleStartWorkoutDirect(tomorrowRoutine)}
                  className="w-full h-11 rounded-[var(--radius-control)] bg-accent/20 hover:bg-accent/30 text-green-ink font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Start it today</span>
                </button>
              </Card>
            ) : isTomorrowRest ? (
              /* Tomorrow is an active recovery day */
              <Card className="p-4 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-muted">Tomorrow</p>
                    <h3 className="text-[15px] font-bold text-fg mt-0.5">Recovery day</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowRecoverySheet(true)}
                    className="-my-2 -mr-1 h-10 px-1 text-xs font-semibold text-green-ink flex items-center gap-0.5 shrink-0 cursor-pointer"
                  >
                    <span>Why recovery?</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-[13px] text-muted leading-relaxed">
                  No heavy training on {tomorrowDayName}. Focus on sleep and nutrition.
                </p>

                <ul className="grid grid-cols-2 gap-2 text-xs font-medium text-fg-soft">
                  <li className="flex items-center gap-2 p-2.5 rounded-xl bg-elevated">
                    <Droplets className="w-4 h-4 text-green-ink shrink-0" />
                    <span>2.5 L water</span>
                  </li>
                  <li className="flex items-center gap-2 p-2.5 rounded-xl bg-elevated">
                    <Flame className="w-4 h-4 text-orange-ink shrink-0" />
                    <span>{goals?.protein_target || 140} g protein</span>
                  </li>
                  <li className="flex items-center gap-2 p-2.5 rounded-xl bg-elevated">
                    <Heart className="w-4 h-4 text-red-ink shrink-0" />
                    <span>15 min walk</span>
                  </li>
                  <li className="flex items-center gap-2 p-2.5 rounded-xl bg-elevated">
                    <Moon className="w-4 h-4 text-blue-ink shrink-0" />
                    <span>7–8 h sleep</span>
                  </li>
                </ul>

                {nextScheduled && (
                  <button
                    type="button"
                    onClick={() => handleOpenRoutineOverview(nextScheduled.routine)}
                    className="w-full -mb-1.5 pt-3 pb-1.5 border-t border-line/60 text-[13px] text-muted hover:text-fg flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                  >
                    <span className="min-w-0 truncate">
                      {nextScheduled.dayName}: <strong className="font-semibold text-fg">{cleanActivityTitle(nextScheduled.routine.title).title}</strong>
                    </span>
                    <ChevronRight className="w-4 h-4 text-subtle shrink-0" />
                  </button>
                )}
              </Card>
            ) : (
              /* No routines set up yet */
              <Card>
                <EmptyState
                  compact
                  icon={Calendar}
                  title="No upcoming routine"
                  body="Build a routine or paste one from your coach to see what's next."
                  actionLabel="Go to routines"
                  onAction={() => setViewMode('plans')}
                />
              </Card>
            )}
          </div>

          {/* ── TODAY'S TIMELINE ────────────────────────────────────────── */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-fg">Logged today</h2>
              <button
                type="button"
                onClick={onOpenAddExercise}
                className="-my-2 h-10 text-xs text-green-ink font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Log activity</span>
              </button>
            </div>

            {loadingLogs ? (
              <div className="space-y-2">
                {[1, 2].map((i) => (
                  <Skeleton key={i} className="h-16 !rounded-[var(--radius-card)]" />
                ))}
              </div>
            ) : todayExercises.length === 0 ? (
              <Card>
                <EmptyState
                  compact
                  icon={Activity}
                  title="Nothing logged yet"
                  body="Workouts and activities you log today appear here."
                  actionLabel="Log activity"
                  onAction={onOpenAddExercise}
                />
              </Card>
            ) : (
              <Card className="divide-y divide-line/60 overflow-hidden">
                {todayExercises.map((ex) => {
                  const exDate = new Date(ex.created_at || new Date());
                  const timeLabel = exDate.toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  });

                  return (
                    <div key={ex.id} className="pl-4 pr-2 py-3 flex items-center gap-3">
                      <span className="relative w-10 h-10 rounded-xl bg-activity/25 text-activity-ink flex items-center justify-center shrink-0" aria-hidden="true">
                        <Activity className="w-5 h-5" />
                        <span
                          className="absolute -right-0.5 -bottom-0.5 w-3 h-3 rounded-full border-2 border-card"
                          style={{ backgroundColor: intensityColor(ex.intensity || 'moderate') }}
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-fg text-sm leading-snug line-clamp-2">{ex.exercise_type}</p>
                        <p className="text-xs text-muted mt-0.5 tabular-nums">
                          {fmtDuration(Number(ex.duration_minutes))}
                          {ex.distance_km ? ` · ${ex.distance_km} km` : ''} · {timeLabel}
                        </p>
                      </div>
                      <span className="font-bold text-fg text-sm tabular-nums whitespace-nowrap">
                        ~{ex.calories_burned} <span className="text-xs font-semibold text-muted">kcal</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteExercise(ex.id)}
                        className="w-10 h-10 -ml-2 rounded-full flex items-center justify-center text-subtle hover:text-red-ink transition-colors shrink-0 cursor-pointer"
                        title="Delete"
                        aria-label={`Delete ${ex.exercise_type}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </Card>
            )}
          </div>

          {/* ── NUVIA COACH INSIGHT ──────────────────────────────────────── */}
          <section
            aria-label="Coach insight"
            className="p-4 soft-card rounded-[var(--radius-card)] bg-info-soft"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-bold text-fg">
                <Sparkles className="w-4 h-4 text-blue-ink" />
                Coach insight
              </h2>
              <button
                type="button"
                onClick={() => setShowRecoverySheet(true)}
                className="-my-2 h-10 text-xs font-semibold text-blue-ink flex items-center gap-0.5 cursor-pointer"
              >
                Why?
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <p className="mt-1.5 text-[13px] text-fg-soft leading-relaxed">
              {todayHasWorkout
                ? 'Great effort on your session today. Muscles adapt and rebuild during rest, so eat enough protein and aim for 7–8 hours of quality sleep.'
                : todayRoutine
                ? `You have "${todayRoutine.title}" planned for today. Complete it when your energy is highest, or log any manual activity.`
                : 'Rest and recovery day. Keep activity gentle, focus on mobility, and replenish hydration.'}
            </p>
          </section>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ── 2. PLANS VIEW ("What I intend to do") ───────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {viewMode === 'plans' && (
        <div className="space-y-5">
          <WeeklyAdaptationStrip
            days={fitnessContext?.adaptive?.weekly_view || []}
            onOpenWeeklyReport={() => setIsWeeklyReportOpen(true)}
          />

          <div className="space-y-3">
            <h2 className="text-sm font-bold text-fg">
              Your routines <span className="font-semibold text-muted tabular-nums">{routines.length}</span>
            </h2>
            {routines.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIsAiPasteOpen(true)}
                  className="h-11 rounded-[var(--radius-control)] bg-info/20 hover:bg-info/30 text-sm font-bold text-blue-ink flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Paste from AI</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsManualRoutineOpen(true)}
                  className="h-11 rounded-[var(--radius-control)] bg-accent/20 hover:bg-accent/30 text-sm font-bold text-green-ink flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Build your own</span>
                </button>
              </div>
            )}
          </div>

          {loadingRoutines ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <Skeleton key={i} className="h-40 !rounded-[var(--radius-card)]" />
              ))}
            </div>
          ) : routines.length === 0 ? (
            <Card className="p-6 text-center">
              <span className="w-12 h-12 rounded-full bg-activity/25 text-activity-ink flex items-center justify-center mx-auto" aria-hidden="true">
                <Dumbbell className="w-6 h-6" />
              </span>
              <p className="mt-3 text-[15px] font-bold text-fg">No routines yet</p>
              <p className="text-[13px] text-muted mt-1 max-w-[260px] mx-auto leading-relaxed">
                Build a training split, or paste a routine from your coach or AI chat.
              </p>
              <div className="mt-5 space-y-2">
                <button
                  type="button"
                  onClick={() => setIsManualRoutineOpen(true)}
                  className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Build your own
                </button>
                <button
                  type="button"
                  onClick={() => setIsAiPasteOpen(true)}
                  className="w-full h-12 rounded-[var(--radius-control)] bg-info/20 hover:bg-info/30 text-blue-ink font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  Paste from AI
                </button>
              </div>
            </Card>
          ) : (
            <div className="space-y-3">
              {routines.map((routine) => {
                const isScheduledToday = routine.days.some(
                  (d) => d.toLowerCase() === todayDayName.toLowerCase()
                );

                return (
                  <div
                    key={routine.id}
                    onClick={() => handleOpenRoutineOverview(routine)}
                    className="ios-card p-4 cursor-pointer active:scale-[0.99] transition-transform"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {isScheduledToday && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-activity/30 text-activity-ink">
                              Today
                            </span>
                          )}
                          <span className="text-xs text-muted font-semibold">
                            {routine.days.map((d) => (d.length > 4 && !d.includes(' ') ? d.slice(0, 3) : d)).join(', ') || 'Flexible days'}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-fg leading-snug mt-1">{routine.title}</h3>
                        <p className="text-xs text-muted mt-0.5">
                          {routine.exercises.length} exercises · {routine.focus || 'Strength'}
                        </p>
                      </div>

                      {/* First exercises at a glance */}
                      <div className="flex -space-x-3 shrink-0" aria-hidden="true">
                        {routine.exercises.slice(0, 3).map((ex, idx) => (
                          <div
                            key={idx}
                            className="w-11 h-11 rounded-xl bg-elevated ring-2 ring-card overflow-hidden shrink-0"
                          >
                            <ExerciseThumbnail
                              exercise={ex}
                              aspectRatio="1/1"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Action footer */}
                    <div className="mt-3 pt-3 border-t border-line/60 flex items-center justify-between">
                      <div className="flex items-center -ml-2.5">
                        <button
                          type="button"
                          onClick={(e) => handleEditRoutine(routine, e)}
                          className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:text-fg hover:bg-elevated transition-colors cursor-pointer"
                          title="Edit"
                          aria-label={`Edit ${routine.title}`}
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDuplicateRoutine(routine.id, e)}
                          className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:text-fg hover:bg-elevated transition-colors cursor-pointer"
                          title="Duplicate"
                          aria-label={`Duplicate ${routine.title}`}
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteRoutine(routine.id, e)}
                          className="w-10 h-10 rounded-full flex items-center justify-center text-muted hover:text-red-ink hover:bg-danger/15 transition-colors cursor-pointer"
                          title="Delete"
                          aria-label={`Delete ${routine.title}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => handleStartWorkoutDirect(routine, e)}
                        className={`h-10 px-4 rounded-[var(--radius-control)] font-bold text-sm flex items-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer ${
                          isScheduledToday
                            ? 'bg-accent hover:bg-accent-hover text-on-accent'
                            : 'bg-accent/20 hover:bg-accent/30 text-green-ink'
                        }`}
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Start</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ── 3. HISTORY VIEW ("What I did previously") ───────────────────── */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      {viewMode === 'history' && (
        <div className="space-y-5">
          {/* Monthly Stats Summary */}
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Active days', value: historyStats.activeDays, dot: 'bg-activity', tint: 'bg-activity/20' },
              { label: 'Workouts', value: historyStats.workoutsCount, dot: 'bg-activity', tint: 'bg-activity/20' },
              { label: 'kcal burned', value: historyStats.totalKcal.toLocaleString(), dot: 'bg-calories', tint: 'bg-calories/20' },
            ].map((s) => (
              <div key={s.label} className={`p-3 rounded-2xl ${s.tint}`}>
                <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${s.dot}`} aria-hidden="true" />
                  <span className="truncate">{s.label}</span>
                </span>
                <span className="block mt-1.5 text-xl font-extrabold text-fg tracking-tight leading-none tabular-nums">
                  {s.value}
                </span>
              </div>
            ))}
          </div>

          {/* Minimal Clean Calendar */}
          <Card className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[15px] font-bold text-fg">{monthName}</h2>

              <div className="flex items-center gap-1">
                {selectedMonthOffset !== 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedMonthOffset(0)}
                    className="h-10 px-3 rounded-full text-xs font-bold text-green-ink hover:bg-elevated transition-colors cursor-pointer"
                  >
                    Today
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedMonthOffset((prev) => prev - 1)}
                  className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-fg-soft transition-colors cursor-pointer"
                  aria-label="Previous Month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedMonthOffset((prev) => prev + 1)}
                  className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-fg-soft transition-colors cursor-pointer"
                  aria-label="Next Month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Day of Week Headers */}
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-subtle">
              <span>Mo</span>
              <span>Tu</span>
              <span>We</span>
              <span>Th</span>
              <span>Fr</span>
              <span>Sa</span>
              <span>Su</span>
            </div>

            {/* Monthly Grid */}
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: firstDayIndex }).map((_, i) => (
                <div key={`blank-${i}`} className="h-11" />
              ))}

              {Array.from({ length: daysInMonth }).map((_, i) => {
                const dayNum = i + 1;
                const d = new Date(viewedYear, viewedMonth, dayNum);
                const dateStr = getLocalDateString(d);
                const isToday = dateStr === todayStr;
                const act = activityMap[dateStr];
                const hasWorkout = Boolean(act?.hasWorkout);
                const hasMeal = Boolean(act?.hasMeal);

                return (
                  <button
                    key={dateStr}
                    type="button"
                    onClick={() => handleDayClick(dateStr)}
                    aria-current={isToday ? 'date' : undefined}
                    className={`relative h-11 rounded-xl flex flex-col items-center justify-center text-[13px] tabular-nums transition-colors cursor-pointer ${
                      hasWorkout ? 'bg-activity/30 text-fg font-bold' : 'text-fg-soft hover:bg-elevated'
                    } ${isToday ? 'ring-2 ring-inset ring-accent font-bold text-fg' : ''}`}
                  >
                    <span className="leading-none">{dayNum}</span>
                    <span className="flex gap-0.5 mt-1 h-1.5">
                      {hasWorkout && <span className="w-1.5 h-1.5 rounded-full bg-activity" />}
                      {hasMeal && <span className="w-1.5 h-1.5 rounded-full bg-calories" />}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Simple Legend */}
            <div className="pt-3 border-t border-line/60 flex items-center justify-between gap-3 text-[11px] font-medium text-muted">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-activity" />
                  <span>Workout</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-calories" />
                  <span>Meal</span>
                </span>
              </div>
              <span className="text-subtle">Tap a day for details</span>
            </div>
          </Card>

          {/* Chronological Activity Log */}
          <div className="space-y-3">
            <SectionHeader title="Recent activity" />

            {groupedExercises.length === 0 ? (
              <Card>
                <EmptyState compact icon={Activity} title="No activity yet" body="Finished workouts and logged activities build up here." />
              </Card>
            ) : (
              <div className="space-y-4">
                {groupedExercises.map(([dateTitle, list]) => (
                  <div key={dateTitle} className="space-y-1.5">
                    <h3 className="text-xs font-semibold text-muted px-1">{dateTitle}</h3>
                    <Card className="divide-y divide-line/60 overflow-hidden">
                      {list.map((ex) => {
                        const data = getActivityDisplayData(ex);
                        return (
                          <div
                            key={ex.id}
                            onClick={() => {
                              setSelectedHistoryLog(ex);
                              setIsHistoryDetailOpen(true);
                            }}
                            className="pl-4 pr-2 py-3 flex items-center gap-3 hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer select-none"
                          >
                            <span className="w-10 h-10 rounded-xl bg-activity/25 text-activity-ink flex items-center justify-center shrink-0" aria-hidden="true">
                              <Activity className="w-5 h-5" />
                            </span>
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-fg text-sm leading-snug line-clamp-2">{data.cleanTitle}</p>
                              <p className="text-xs text-muted mt-0.5 tabular-nums">
                                {fmtDuration(Number(ex.duration_minutes))}
                                {ex.distance_km ? ` · ${ex.distance_km} km` : ''}
                                {data.movementsSummary && !data.isPartial ? ` · ${data.movementsSummary}` : ''}
                              </p>
                              {data.equipmentSubtitle && (
                                <p className="text-xs text-subtle mt-0.5 truncate">{data.equipmentSubtitle}</p>
                              )}
                              {data.isPartial && (
                                <span className="inline-block mt-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-warn/25 text-orange-ink">
                                  Partial ({data.movementsSummary || 'incomplete'})
                                </span>
                              )}
                            </div>
                            <span className="font-bold text-fg text-sm tabular-nums whitespace-nowrap">
                              ~{data.caloriesBurned} <span className="text-xs font-semibold text-muted">kcal</span>
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteExercise(ex.id);
                              }}
                              className="w-10 h-10 -ml-2 rounded-full flex items-center justify-center text-subtle hover:text-red-ink transition-colors shrink-0 cursor-pointer"
                              title="Delete record"
                              aria-label={`Delete ${data.cleanTitle}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        );
                      })}
                    </Card>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ── RECOVERY GUIDANCE BOTTOM SHEET ──────────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <NuviaBottomSheet
        isOpen={showRecoverySheet}
        onClose={() => setShowRecoverySheet(false)}
        title="Why recovery matters"
        subtitle="How muscles grow"
        variant="standard"
      >
          <div className="space-y-4">
            <div className="space-y-3 text-sm text-fg-soft leading-relaxed">
              <p>
                Muscles don&apos;t grow during your workouts, they grow <strong className="text-fg">afterward</strong> while recovering. Strength training creates microscopic micro-tears in muscle fibers. Your body repairs and thickens these fibers during rest periods through muscle protein synthesis.
              </p>

              <div className="p-4 rounded-2xl bg-elevated space-y-3">
                <span className="font-bold text-fg block">What helps you recover</span>
                <div className="space-y-2.5 text-[13px] text-muted">
                  <div className="flex items-start gap-2.5">
                    <Droplets className="w-4 h-4 text-green-ink shrink-0 mt-0.5" />
                    <span className="text-fg-soft">
                      <strong className="text-fg">Hydration:</strong> 2.5L+ restores cell volume and transports nutrients.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Flame className="w-4 h-4 text-orange-ink shrink-0 mt-0.5" />
                    <span className="text-fg-soft">
                      <strong className="text-fg">Protein:</strong> Hit your daily macro target to provide amino acid building blocks.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Heart className="w-4 h-4 text-red-ink shrink-0 mt-0.5" />
                    <span className="text-fg-soft">
                      <strong className="text-fg">Active Mobility:</strong> 15-20 min light walking promotes blood flow without fatigue.
                    </span>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Moon className="w-4 h-4 text-blue-ink shrink-0 mt-0.5" />
                    <span className="text-fg-soft">
                      <strong className="text-fg">Deep Sleep:</strong> 7–8 hours triggers growth hormone release.
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <button
              onClick={() => setShowRecoverySheet(false)}
              className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
            >
              Got it
            </button>
          </div>
      </NuviaBottomSheet>

      {/* ══════════════════════════════════════════════════════════════════ */}
      {/* ── MODALS (100% Preserved) ─────────────────────────────────────── */}
      {/* ══════════════════════════════════════════════════════════════════ */}
      <ExerciseVideoModal
        exercise={selectedVideoExercise}
        isOpen={!!selectedVideoExercise}
        onClose={() => setSelectedVideoExercise(null)}
        onCompleteExercise={handleCompleteExerciseFromVideo}
      />

      <PasteAiRoutineModal
        isOpen={isAiPasteOpen}
        onClose={() => setIsAiPasteOpen(false)}
        onRoutinesSaved={handleSaveRoutinesFromAi}
      />

      <ManualRoutineModal
        isOpen={isManualRoutineOpen}
        onClose={() => setIsManualRoutineOpen(false)}
        onRoutineSaved={handleSaveManualRoutine}
      />

      <DayDetailsModal
        isOpen={isDayModalOpen}
        onClose={() => setIsDayModalOpen(false)}
        dateStr={inspectDateStr}
        summary={inspectSummary}
        meals={inspectMeals}
        exercises={inspectExercises}
        routine={inspectRoutine || null}
        isToday={inspectDateStr === todayStr}
        onOpenAddMeal={onOpenAddMeal}
        onOpenAddExercise={onOpenAddExercise}
      />

      <ActivityDetailsModal
        log={selectedHistoryLog}
        isOpen={isHistoryDetailOpen}
        onClose={() => {
          setIsHistoryDetailOpen(false);
          setSelectedHistoryLog(null);
        }}
        onDelete={handleDeleteExercise}
      />

      {editingRoutine && (
        <RoutineEditView
          routine={editingRoutine}
          isOpen={!!editingRoutine}
          onClose={() => setEditingRoutine(null)}
          onSave={async (updated) => {
            await handleSaveEditedRoutine(updated);
            setEditingRoutine(null);
          }}
        />
      )}

      <WeeklyReportModal
        isOpen={isWeeklyReportOpen}
        onClose={() => setIsWeeklyReportOpen(false)}
        report={fitnessContext?.adaptive?.weekly_report}
      />
    </div>
  );
}
