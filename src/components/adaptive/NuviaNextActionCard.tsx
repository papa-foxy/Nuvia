'use client';

import React, { useState } from 'react';
import {
  Play,
  ArrowRight,
  Clock,
  Heart,
  RotateCcw,
  AlertCircle,
  Check,
  Footprints,
} from 'lucide-react';
import { Card, ProgressBar } from '@/components/ui';
import { NextTrainingAction, RescheduleProposal, AdaptiveScheduleChange } from '@/types/adaptive-training';
import { DataService, getLocalDateString } from '@/lib/data-service';

interface NuviaNextActionCardProps {
  action: NextTrainingAction;
  userId?: string;
  onStartWorkout?: (routineId: string) => void;
  onResumeWorkout?: (routineId: string) => void;
  onActionClick?: (action: NextTrainingAction) => void;
  onAcceptProposal?: (proposal: RescheduleProposal, selectedOption: any) => Promise<void> | void;
  onUndoProposal?: (changeId: string) => Promise<void> | void;
  onAdaptationApplied?: (message: string) => void;
  onRefresh?: () => void;
}

export function NuviaNextActionCard({
  action,
  userId,
  onStartWorkout,
  onResumeWorkout,
  onActionClick,
  onAcceptProposal,
  onUndoProposal,
  onAdaptationApplied,
  onRefresh,
}: NuviaNextActionCardProps) {
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [undoAdaptationId, setUndoAdaptationId] = useState<string | null>(null);

  const handleApplyReschedule = async (
    proposal: RescheduleProposal,
    targetDate: string,
    actionType: 'move_workout' | 'cancel_workout'
  ) => {
    setLoading(true);
    setProblem(null);
    try {
      if (onAcceptProposal) {
        await onAcceptProposal(proposal, {
          to_date: targetDate,
          action: actionType === 'move_workout' ? 'move' : 'skip',
        });
        setUndoAdaptationId(proposal.id);
      } else {
        const adaptation: AdaptiveScheduleChange = {
          id: `adapt-${Date.now()}`,
          user_id: userId || 'demo-user-001',
          date: targetDate,
          action: actionType,
          routine_id: proposal.routine_id,
          routine_title: proposal.routine_title,
          original_date: proposal.from_date,
          target_date: targetDate,
          reason: `${proposal.routine_title} moved from ${proposal.from_date} to ${targetDate}`,
          status: 'accepted',
          user_confirmed: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };

        await DataService.saveScheduleAdaptation(adaptation, userId);
        setUndoAdaptationId(adaptation.id);
        onAdaptationApplied?.(`Plan adapted: ${proposal.routine_title} moved to ${targetDate}`);
        onRefresh?.();
      }
    } catch (err) {
      console.error('Failed to apply reschedule:', err);
      setProblem('Your week wasn’t changed. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleUndo = async () => {
    if (!undoAdaptationId) return;
    setLoading(true);
    setProblem(null);
    try {
      if (onUndoProposal) {
        await onUndoProposal(undoAdaptationId);
      } else {
        await DataService.undoScheduleAdaptation(undoAdaptationId, userId);
      }
      setUndoAdaptationId(null);
      onAdaptationApplied?.('Schedule adaptation reversed.');
      onRefresh?.();
    } catch (err) {
      console.error('Failed to undo adaptation:', err);
      setProblem('The change wasn’t undone. Try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-2">
      {problem && (
        <p role="alert" className="p-3.5 rounded-2xl bg-danger/20 text-red-ink text-[13px] font-semibold">
          {problem}
        </p>
      )}
      {/* ── UNDO BANNER ─────────────────────────────────────────────────── */}
      {undoAdaptationId && (
        <div className="p-3 pl-4 rounded-2xl bg-elevated flex items-center justify-between gap-2 text-[13px] font-medium text-fg animate-fadeIn">
          <div className="flex items-center gap-2">
            <Check className="w-4 h-4 text-blue-ink" />
            <span>Plan updated successfully.</span>
          </div>
          <button
            type="button"
            onClick={handleUndo}
            disabled={loading}
            className="h-10 px-3.5 rounded-[var(--radius-control)] bg-card text-blue-ink font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Undo</span>
          </button>
        </div>
      )}

      {/* ── CARD CONTENT BY TYPE ────────────────────────────────────────── */}

      {/* 1. START WORKOUT */}
      {action.type === 'start_workout' && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-ink">
              Up now
            </span>
            <span className="text-xs font-semibold text-muted flex items-center gap-1 tabular-nums">
              <Clock className="w-3.5 h-3.5" />
              ~{action.durationMinutes} min
            </span>
          </div>

          <div>
            <h3 className="text-xl font-extrabold text-fg tracking-tight leading-tight">
              {action.routineTitle}
            </h3>
            <p className="text-xs font-semibold text-muted mt-1">
              {action.focus} · {action.exerciseCount} exercises
            </p>
            <p className="text-[13px] text-fg-soft mt-2 leading-relaxed">{action.reason}</p>
          </div>

          <button
            type="button"
            onClick={() => (onActionClick ? onActionClick(action) : onStartWorkout?.(action.routineId))}
            className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm transition-[transform,background-color] active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Start today’s workout</span>
          </button>
        </Card>
      )}

      {/* 2. CONTINUE WORKOUT (In-Progress or Partial) */}
      {action.type === 'continue_workout' && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-ink">
              <Clock className="w-3.5 h-3.5" />
              {action.saved ? 'Partly done' : 'Unfinished'}
            </span>
            <span className="text-xs text-muted font-semibold tabular-nums">
              {action.remainingExercises} {action.remainingExercises === 1 ? 'exercise' : 'exercises'} left
            </span>
          </div>

          <div>
            <h3 className="text-xl font-extrabold text-fg tracking-tight leading-tight">
              {action.saved ? action.routineTitle : `Continue ${action.routineTitle}`}
            </h3>
            <p className="text-[13px] text-fg-soft mt-1.5 leading-relaxed">{action.reason}</p>
          </div>

          <div className="flex items-center gap-3">
            <ProgressBar value={action.percentage} max={100} tone="activity" label="Workout progress" className="!h-2" />
            <span className="text-xs font-bold text-fg tabular-nums">{action.percentage}%</span>
          </div>

          <button
            type="button"
            onClick={() => (onActionClick ? onActionClick(action) : onResumeWorkout?.(action.routineId))}
            className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm transition-[transform,background-color] active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{action.saved ? 'Open routine' : 'Resume workout'}</span>
          </button>
        </Card>
      )}

      {/* 3. RECOVERY DAY */}
      {action.type === 'recovery' && (
        <Card className="p-5 space-y-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-ink">
              <Heart className="w-3.5 h-3.5" />
              Recovery day
            </span>

          <div>
            <h3 className="text-lg font-bold text-fg tracking-tight">Rest and rebuild</h3>
            <p className="text-[13px] text-fg-soft mt-1 leading-relaxed">{action.reason}</p>
          </div>

          {action.suggestedActivities && action.suggestedActivities.length > 0 && (
            <p className="text-[13px] text-muted">Good options: {action.suggestedActivities.join(', ')}</p>
          )}
        </Card>
      )}

      {/* 4. OPTIONAL ACTIVITY / CARDIO */}
      {action.type === 'optional_activity' && (
        <Card className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-activity-ink">
              <Footprints className="w-3.5 h-3.5" />
              Optional movement
            </span>
            <span className="text-xs font-semibold text-muted tabular-nums">
              ~{action.suggestedDurationMinutes} min
            </span>
          </div>

          <div>
            <h3 className="text-lg font-bold text-fg tracking-tight">{action.activityType}</h3>
            <p className="text-[13px] text-fg-soft mt-1 leading-relaxed">{action.reason}</p>
          </div>
        </Card>
      )}

      {/* 5. RESCHEDULE PROPOSAL (MISSED WORKOUT REVIEW) */}
      {action.type === 'reschedule' && (
        <Card className="p-5 space-y-4 animate-fadeIn">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-orange-ink">
              <AlertCircle className="w-3.5 h-3.5" />
              Missed session
            </span>

          <div>
            <h3 className="text-lg font-bold text-fg tracking-tight">
              {action.proposal.routine_title} was missed
            </h3>
            <p className="text-[13px] text-fg-soft mt-1 leading-relaxed">
              {action.proposal.reason} {action.proposal.recovery_analysis}
            </p>
            {action.proposal.conflict_warning && (
              <p className="text-[13px] text-orange-ink mt-2 font-medium flex items-start gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-px" />
                <span>{action.proposal.conflict_warning}</span>
              </p>
            )}
          </div>

          {/* Action options */}
          <div className="space-y-2 pt-1">
            {action.proposal.options.map((opt, i) => (
              <button
                key={i}
                type="button"
                disabled={loading}
                onClick={() => {
                  if (opt.action === 'move' && opt.target_date) {
                    handleApplyReschedule(action.proposal, opt.target_date, 'move_workout');
                  } else if (opt.action === 'skip') {
                    handleApplyReschedule(action.proposal, action.proposal.from_date, 'cancel_workout');
                  }
                }}
                className={`w-full min-h-12 py-2.5 px-4 rounded-[var(--radius-control)] text-sm transition-[transform,background-color] active:scale-[0.98] text-left flex items-center justify-between gap-3 cursor-pointer disabled:opacity-50 ${
                  opt.action === 'move'
                    ? 'bg-accent text-on-accent hover:bg-accent-hover font-bold'
                    : 'bg-elevated hover:bg-elevated-2 text-fg font-semibold'
                }`}
              >
                <span>{opt.label}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
