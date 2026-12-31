'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ScreenHeader } from './ScreenHeader';
import { Card, EmptyState, ProgressBar, ProgressRing, SectionHeader, SegmentedControl, Skeleton } from './ui';
import { MuscleRecoveryCard } from './workout/MuscleRecoveryCard';
import { ExerciseLibraryView } from './ExerciseLibraryView';
import { DataService, getLocalDateString } from '@/lib/data-service';
import { Meal, ExerciseLog, DailySummary } from '@/types/database';
import { WorkoutRoutine, RoutineExercise } from '@/types/routine';
import {
  AlertCircle,
  Play,
  Plus,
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
import { RoutineDetailView, type RoutineStartMode } from './RoutineDetailView';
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
import { ConfirmSheet, type ConfirmRequest } from './ConfirmSheet';
import { getWaiting, OUTBOX_EVENT } from '@/lib/workout-outbox';
import { clearActiveWorkout, readActiveWorkout, workoutProgress } from '@/lib/workout-session';
import { saveProblem, waitingMessage } from '@/lib/save-messages';
import { NuviaBottomSheet } from './NuviaBottomSheet';

interface ExerciseListViewProps {
  onOpenAddExercise: () => void;
  onOpenAddMeal?: () => void;
  onNavigateTab?: (tab: TabType) => void;
  initialViewMode?: 'today' | 'plans' | 'library' | 'history';
  refreshKey?: number;
  onWorkoutFinished?: () => void;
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
  // A new number opens the routine afresh, even when it is the same one.
  const [routineOpenCount, setRoutineOpenCount] = useState(0);
  const [editingRoutine, setEditingRoutine] = useState<WorkoutRoutine | null>(null);
  const [routineInitialMode, setRoutineInitialMode] = useState<RoutineStartMode>('overview');
  const [isOffline, setIsOffline] = useState(false);
  const [waitingCount, setWaitingCount] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);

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
  const [banner, setBanner] = useState<{ text: string; ok: boolean; retry?: () => void } | null>(null);
  const bannerTimer = useRef<number | undefined>(undefined);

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

    // One failing part must not leave the others loading forever.
    const [routinesData, logsData, fitCtx] = await Promise.allSettled([
      DataService.getWorkoutRoutines(user?.id),
      DataService.getExerciseLogs(user?.id),
      FitnessContextService.getFitnessContext(user?.id),
    ]);

    if (routinesData.status === 'fulfilled') setRoutines(routinesData.value);
    if (logsData.status === 'fulfilled') setExercises(logsData.value);
    if (fitCtx.status === 'fulfilled') setFitnessContext(fitCtx.value);
    for (const r of [routinesData, logsData, fitCtx]) if (r.status === 'rejected') console.error('Workout tab: part not loaded:', r.reason);
    setIsOffline(DataService.isShowingSavedRoutines());
    setLoadingRoutines(false);
    setLoadingLogs(false);
  };

  // Active in-progress workout session detector (for recovery if tab closed/switched)
  const [activeSession, setActiveSession] = useState<{
    routine: WorkoutRoutine;
    completedSetsCount: number;
    totalSetsCount: number;
    /** Day it was last touched, when that wasn't today. */
    fromDay: string | null;
  } | null>(null);

  const checkActiveSession = () => {
    const saved = readActiveWorkout(user?.id);
    if (!saved) {
      setActiveSession(null);
      return;
    }
    const p = workoutProgress(saved);
    const day = new Date(saved.clock.lastActivityAt);
    setActiveSession({
      routine: saved.routine,
      completedSetsCount: p.doneSets,
      totalSetsCount: p.totalSets,
      fromDay:
        getLocalDateString(day) === getLocalDateString()
          ? null
          : day.toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }),
    });
  };

  useEffect(() => {
    loadAll();
    checkActiveSession();
  }, [user?.id, refreshKey]);

  // Activities that still wait to reach the account.
  useEffect(() => {
    const count = () => setWaitingCount(getWaiting(user?.id).length);
    count();
    window.addEventListener(OUTBOX_EVENT, count);
    return () => window.removeEventListener(OUTBOX_EVENT, count);
  }, [user?.id]);

  // Back online: replace the phone's copy with the account's.
  useEffect(() => {
    const reload = () => void loadAll();
    window.addEventListener('online', reload);
    return () => window.removeEventListener('online', reload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleUploadNow = async () => {
    setIsUploading(true);
    try {
      const r = await DataService.uploadWaiting(user?.id);
      if (r.sent > 0) {
        FitnessContextService.invalidateFitnessContext(user?.id);
        await loadAll();
        onWorkoutFinished?.();
      }
      if (r.left > 0) showProblem(`Not uploaded yet. ${waitingMessage(r.reason || 'error')}`);
      else showNotification('Everything is in your account.');
    } finally {
      setIsUploading(false);
    }
  };

  useEffect(() => {
    checkActiveSession();
  }, [selectedRoutine]);

  const openRoutine = (routine: WorkoutRoutine, mode: RoutineStartMode) => {
    setRoutineInitialMode(mode);
    setRoutineOpenCount((n) => n + 1);
    setSelectedRoutine(routine);
  };

  const handleResumeActiveSession = () => {
    if (activeSession) openRoutine(activeSession.routine, 'workout');
  };

  const handleDiscardActiveSession = () => {
    if (!activeSession) return;
    const n = activeSession.completedSetsCount;
    setConfirmRequest({
      title: 'Discard this workout?',
      body: `${n} ticked ${n === 1 ? 'set' : 'sets'} will be thrown away. This can't be undone.`,
      confirmLabel: 'Discard',
      onConfirm: () => {
        clearActiveWorkout(user?.id);
        setActiveSession(null);
      },
    });
  };

  const show = (next: { text: string; ok: boolean; retry?: () => void }) => {
    window.clearTimeout(bannerTimer.current);
    setBanner(next);
    bannerTimer.current = window.setTimeout(() => setBanner(null), next.ok ? 4000 : 12000);
  };
  const showNotification = (text: string) => show({ text, ok: true });
  const showProblem = (text: string, retry?: () => void) => show({ text, ok: false, retry });

  // The three routine editors stay open when this throws, so nothing typed is lost.
  const handleSaveRoutinesFromAi = async (newRoutines: WorkoutRoutine[]) => {
    for (const r of newRoutines) {
      try {
        await DataService.saveWorkoutRoutine(r, user?.id);
      } catch (err) {
        throw new Error(saveProblem(err, `"${r.title}" wasn't saved`));
      }
    }
    await loadAll();
    showNotification(`Added ${newRoutines.length} ${newRoutines.length === 1 ? 'routine' : 'routines'}.`);
  };

  const handleSaveManualRoutine = async (routine: WorkoutRoutine) => {
    try {
      await DataService.saveWorkoutRoutine(routine, user?.id);
    } catch (err) {
      throw new Error(saveProblem(err, 'This routine wasn’t saved'));
    }
    await loadAll();
    showNotification(`Saved "${routine.title}".`);
  };

  const handleDeleteRoutine = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const title = routines.find((r) => r.id === id)?.title || 'this routine';
    setConfirmRequest({
      title: 'Remove this routine?',
      body: `"${title}" will be deleted from your account. Workouts you did with it stay in your history.`,
      confirmLabel: 'Remove',
      onConfirm: async () => {
        try {
          await DataService.deleteWorkoutRoutine(id, user?.id);
        } catch (err) {
          throw new Error(saveProblem(err, 'This routine wasn’t removed'));
        }
        if (selectedRoutine?.id === id) setSelectedRoutine(null);
        await loadAll();
        showNotification('Routine removed.');
      },
    });
  };

  const handleEditRoutine = (routine: WorkoutRoutine, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setEditingRoutine(routine);
  };

  const handleDuplicateRoutine = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      const cloned = await DataService.duplicateWorkoutRoutine(id, user?.id);
      if (!cloned) throw new Error('Routine not found');
      await loadAll();
      showNotification(`Copied as "${cloned.title}".`);
    } catch (err) {
      showProblem(saveProblem(err, 'This routine wasn’t copied'), () => handleDuplicateRoutine(id));
    }
  };

  const handleSaveEditedRoutine = async (updated: WorkoutRoutine) => {
    try {
      await DataService.saveWorkoutRoutine(updated, user?.id);
    } catch (err) {
      throw new Error(saveProblem(err, 'Your changes weren’t saved'));
    }
    if (selectedRoutine?.id === updated.id) {
      setSelectedRoutine(updated);
    }
    await loadAll();
    showNotification(`Updated "${updated.title}".`);
  };

  const handleStartWorkoutDirect = (routine: WorkoutRoutine, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    openRoutine(routine, 'workout');
  };

  const handleOpenRoutineOverview = (routine: WorkoutRoutine) => {
    openRoutine(routine, 'overview');
  };

  const handleCompleteExerciseFromVideo = async (ex: RoutineExercise) => {
    try {
      const saved = await DataService.saveExerciseLog({
        user_id: user?.id || 'demo-user-001',
        exercise_type: `${ex.name} (${ex.sets} sets × ${ex.reps})`,
        duration_minutes: ex.sets * 3,
        intensity: 'moderate',
        calories_burned: ex.sets * 25,
        distance_km: null,
        source: 'manual',
        description: `Completed from routine: ${ex.name}`,
        confidence: 'high',
        ai_analysis: null,
      });
      await loadAll();
      showNotification(saved.status === 'saved' ? `Logged ${ex.name}.` : `${ex.name} is saved on this phone and uploads later.`);
    } catch (err) {
      showProblem(saveProblem(err, `${ex.name} wasn't logged`), () => handleCompleteExerciseFromVideo(ex));
    }
  };

  const handleDeleteExercise = (id: string) => {
    setConfirmRequest({
      title: 'Delete this activity?',
      body: 'It will be removed from your history and today’s totals. This can’t be undone.',
      confirmLabel: 'Delete',
      onConfirm: async () => {
        try {
          await DataService.deleteExerciseLog(id, user?.id);
        } catch (err) {
          throw new Error(saveProblem(err, 'This activity wasn’t deleted'));
        }
        FitnessContextService.invalidateFitnessContext(user?.id);
        await loadAll();
        onWorkoutFinished?.();
        showNotification('Activity deleted.');
      },
    });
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
      // Without an open session it was finished early: show the routine to go on.
      const routine = routines.find((r) => r.id === action.routineId);
      if (activeSession) handleResumeActiveSession();
      else if (routine) handleOpenRoutineOverview(routine);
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
      showNotification('Your week is updated.');
    } catch (e) {
      console.error('Failed to accept adaptive proposal', e);
      showProblem('Your week wasn’t changed.', () => void handleAcceptAdaptiveProposal(proposal, selectedOption).catch(() => {}));
      throw e;
    }
  };

  const handleUndoAdaptation = async (changeId: string) => {
    try {
      await DataService.undoScheduleAdaptation(changeId);
      FitnessContextService.invalidateFitnessContext(user?.id);
      await loadAll();
      showNotification('Change undone.');
    } catch (e) {
      console.error('Failed to undo schedule adaptation', e);
      showProblem('The change wasn’t undone.', () => void handleUndoAdaptation(changeId).catch(() => {}));
      throw e;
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

  const bannerView = banner && (
    <div
      role={banner.ok ? 'status' : 'alert'}
      className={`p-3.5 rounded-2xl text-[13px] font-semibold flex items-center gap-2 animate-fadeIn ${
        banner.ok ? 'bg-success/25 text-activity-ink' : 'bg-danger/20 text-red-ink'
      }`}
    >
      {banner.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
      <span className="min-w-0 flex-1">{banner.text}</span>
      {banner.retry && (
        <button
          type="button"
          onClick={() => {
            const again = banner.retry;
            setBanner(null);
            again?.();
          }}
          className="-my-2 h-10 shrink-0 font-bold underline underline-offset-2 cursor-pointer"
        >
          Try again
        </button>
      )}
    </div>
  );

  // If a routine is active in workout or overview mode
  if (selectedRoutine) {
    return (
      <>
        <RoutineDetailView
          key={routineOpenCount}
          routine={selectedRoutine}
          routines={routines}
          recentLogs={exercises}
          logsLoading={loadingLogs && exercises.length === 0}
          initialMode={routineInitialMode}
          banner={bannerView}
          onOpenUnfinished={openRoutine}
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
        <ConfirmSheet request={confirmRequest} onClose={() => setConfirmRequest(null)} />
      </>
    );
  }

  return (
    <div className="flex-1 flex flex-col pb-28 px-5 pt-4 w-full max-w-md mx-auto space-y-5 animate-fadeIn">
      {/* ── HEADER ──────────────────────────────────────────────────────── */}
      <div className="-mx-5">
        <ScreenHeader
          title="Workout"
          onOpenProfile={() => onNavigateTab?.('profile')}
        />
      </div>

      {/* ── TOAST NOTIFICATION ──────────────────────────────────────────── */}
      {bannerView}

      {/* ── ONLY ON THIS PHONE / NO CONNECTION ──────────────────────────── */}
      {waitingCount > 0 && (
        <Card as="div" className="p-4 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-fg">
              {waitingCount === 1 ? '1 activity isn’t' : `${waitingCount} activities aren’t`} in your account yet
            </p>
            <p className="mt-0.5 text-xs text-muted leading-snug">Safe on this phone. Nuvia uploads by itself when it can.</p>
          </div>
          <button
            type="button"
            onClick={handleUploadNow}
            disabled={isUploading}
            className="h-11 px-4 shrink-0 rounded-[var(--radius-control)] bg-elevated text-fg text-[13px] font-bold disabled:opacity-60 cursor-pointer"
          >
            {isUploading ? 'Uploading…' : 'Upload now'}
          </button>
        </Card>
      )}
      {isOffline && (
        <p role="status" className="text-[13px] text-orange-ink font-medium leading-snug">
          Offline. This is what was saved on your phone; you can still train.
        </p>
      )}

      {/* ── ACTIVE IN-PROGRESS WORKOUT RECOVERY BANNER ────────────────────── */}
      {activeSession && (
        <Card className="p-4 space-y-3.5 animate-fadeIn">
          <div className="flex items-center gap-3">
            <span className="w-6 h-6 shrink-0 flex items-center justify-center text-muted" aria-hidden="true">
              <Clock className="w-5 h-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-fg">
                {activeSession.fromDay ? `Unfinished workout from ${activeSession.fromDay}` : 'Unfinished workout'}
              </p>
              <p className="text-xs text-muted truncate">{cleanActivityTitle(activeSession.routine.title).title}</p>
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
              onClick={() => openRoutine(activeSession.routine, 'finish')}
              className="h-11 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg text-sm font-semibold transition-colors cursor-pointer"
            >
              Finish and save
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
          <button
            type="button"
            onClick={handleDiscardActiveSession}
            className="w-full h-10 -mt-1.5 -mb-2 text-[13px] font-semibold text-red-ink cursor-pointer"
          >
            Discard
          </button>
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

          {/* ── TODAY'S ACTIVITY ──────────────── */}
          <section
            aria-label="Today's activity"
            className="ios-card p-5"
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
                  color="var(--theme-activity)"
                  label="Active minutes today"
                >
                  <span className="text-[11px] font-semibold text-muted leading-none">Goal</span>
                  <span className="mt-1 text-sm font-extrabold text-fg leading-none tabular-nums">{minutesTarget}m</span>
                </ProgressRing>
              )}
            </div>

            <div className="mt-4 pt-3.5 border-t border-line flex items-start gap-2 text-[13px] leading-snug text-fg-soft">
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

                <p className="text-[13px] text-fg-soft leading-relaxed">
                  No heavy training on {tomorrowDayName}. Aim for {goals?.protein_target || 140} g protein, 2.5 L water, a
                  15-minute walk and 7–8 hours of sleep.
                </p>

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
                      <span className="w-6 h-6 shrink-0 flex items-center justify-center text-muted relative" aria-hidden="true">
                        <Activity className="w-5 h-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-fg text-sm leading-snug line-clamp-2">{ex.exercise_type}</p>
                        <p className="text-xs text-muted mt-0.5 tabular-nums">
                          {fmtDuration(Number(ex.duration_minutes))}
                          {ex.distance_km ? ` · ${ex.distance_km} km` : ''} · {timeLabel}
                          {ex.waiting_upload ? ' · on this phone only' : ''}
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
            className="ios-card p-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="flex items-center gap-2 text-sm font-bold text-fg">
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
                ? 'Session done. Eat enough protein and sleep 7–8 hours so your muscles recover.'
                : todayRoutine
                ? `You have "${todayRoutine.title}" planned for today. Do it whenever suits you, or log something else.`
                : 'Rest day. Keep it light and drink enough water.'}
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
                  className="h-11 rounded-[var(--radius-control)] bg-card border border-line hover:bg-elevated text-sm font-bold text-fg flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
                >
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
              <span className="w-6 h-6 shrink-0 flex items-center justify-center text-muted mx-auto" aria-hidden="true">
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
                  className="w-full h-12 rounded-[var(--radius-control)] bg-card border border-line hover:bg-elevated text-fg font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
                >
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
                            <span className="text-xs font-semibold text-activity-ink">
                              Today
                            </span>
                          )}
                          <span className="text-xs text-muted font-semibold">
                            {routine.days.map((d) => (d.length > 4 && !d.includes(' ') ? d.slice(0, 3) : d)).join(', ') || 'Flexible days'}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-fg leading-snug mt-1">{routine.title}</h3>
                        <p className="text-xs text-muted mt-0.5">
                          {routine.exercises.length} {routine.exercises.length === 1 ? 'exercise' : 'exercises'} · {routine.focus || 'Strength'}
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
              { label: 'Active days', value: historyStats.activeDays, dot: 'bg-activity' },
              { label: 'Workouts', value: historyStats.workoutsCount, dot: 'bg-activity' },
              { label: 'kcal burned', value: historyStats.totalKcal.toLocaleString(), dot: 'bg-calories' },
            ].map((s) => (
              <div key={s.label}>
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
                            <span className="w-6 h-6 shrink-0 flex items-center justify-center text-muted" aria-hidden="true">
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
                                <span className="inline-block mt-1 text-xs font-semibold text-orange-ink">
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

      <ConfirmSheet request={confirmRequest} onClose={() => setConfirmRequest(null)} />

      <WeeklyReportModal
        isOpen={isWeeklyReportOpen}
        onClose={() => setIsWeeklyReportOpen(false)}
        report={fitnessContext?.adaptive?.weekly_report}
      />
    </div>
  );
}
