'use client';

import React, { useState } from 'react';
import { Sparkles, ArrowRight, Check, X, RotateCcw, AlertCircle } from 'lucide-react';
import { RescheduleProposal, AdaptiveScheduleChange } from '@/types/adaptive-training';
import { DataService } from '@/lib/data-service';

interface IntentProposalCardProps {
  proposal: RescheduleProposal;
  userId?: string;
  onApplied?: (msg: string) => void;
  onDismiss?: () => void;
  onAccept?: (selectedOption: any) => Promise<void> | void;
  onReject?: () => void;
}

export function IntentProposalCard({
  proposal,
  userId,
  onApplied,
  onDismiss,
  onAccept,
  onReject,
}: IntentProposalCardProps) {
  const [loading, setLoading] = useState(false);
  const [appliedAdaptationId, setAppliedAdaptationId] = useState<string | null>(null);

  const handleSelectOption = async (targetDate?: string, actionType: 'move_workout' | 'cancel_workout' = 'move_workout') => {
    setLoading(true);
    try {
      if (onAccept) {
        await onAccept({
          to_date: targetDate || proposal.suggested_date,
          action: actionType === 'move_workout' ? 'move_workout' : 'cancel_workout',
        });
        return;
      }
      const target = targetDate || proposal.suggested_date;
      const adaptation: AdaptiveScheduleChange = {
        id: `intent-adapt-${Date.now()}`,
        user_id: userId || 'demo-user-001',
        date: target,
        action: actionType,
        routine_id: proposal.routine_id,
        routine_title: proposal.routine_title,
        original_date: proposal.from_date,
        target_date: target,
        reason: `${proposal.routine_title}: ${proposal.reason}`,
        status: 'accepted',
        user_confirmed: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      await DataService.saveScheduleAdaptation(adaptation, userId);
      setAppliedAdaptationId(adaptation.id);
      onApplied?.(`Plan adapted: ${proposal.routine_title} set for ${target}`);
    } catch (err) {
      console.error('Failed to save adaptation:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleUndo = async () => {
    if (!appliedAdaptationId) return;
    setLoading(true);
    try {
      await DataService.undoScheduleAdaptation(appliedAdaptationId, userId);
      setAppliedAdaptationId(null);
      onApplied?.('Schedule change undone.');
    } catch (err) {
      console.error('Failed to undo:', err);
    } finally {
      setLoading(false);
    }
  };

  if (appliedAdaptationId) {
    return (
      <div className="p-3 pl-4 rounded-2xl bg-info/20 text-[13px] font-medium text-fg flex items-center justify-between gap-3 animate-fadeIn">
        <div className="flex items-center gap-2">
          <Check className="w-4 h-4 text-blue-ink" />
          <span>Plan updated based on your intent.</span>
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
    );
  }

  return (
    <div className="ios-card p-4 text-[13px] space-y-3 animate-fadeIn">
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full text-xs font-semibold bg-info/20 text-blue-ink">
          <Sparkles className="w-3.5 h-3.5" />
          Suggested plan change
        </span>
        {(onDismiss || onReject) && (
          <button
            type="button"
            onClick={onReject || onDismiss}
            aria-label="Dismiss"
            className="w-10 h-10 -my-2 -mr-2 rounded-full flex items-center justify-center text-muted hover:text-fg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div>
        <p className="font-bold text-fg text-sm">
          {proposal.reason}
        </p>
        <p className="text-muted mt-1 leading-relaxed">
          {proposal.recovery_analysis}
        </p>
        {proposal.conflict_warning && (
          <p className="text-orange-ink mt-1 flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{proposal.conflict_warning}</span>
          </p>
        )}
      </div>

      <div className="space-y-1.5 pt-1">
        {proposal.options.map((opt, i) => (
          <button
            key={i}
            type="button"
            disabled={loading}
            onClick={() => {
              if (opt.action === 'move' && opt.target_date) {
                handleSelectOption(opt.target_date, 'move_workout');
              } else if (opt.action === 'skip') {
                handleSelectOption(proposal.from_date, 'cancel_workout');
              } else {
                onDismiss?.();
              }
            }}
            className={`w-full min-h-11 py-2.5 px-4 rounded-[var(--radius-control)] text-[13px] text-left flex items-center justify-between gap-3 active:scale-[0.98] transition-[transform,background-color] cursor-pointer disabled:opacity-50 ${
              opt.action === 'move'
                ? 'bg-accent text-on-accent hover:bg-accent-hover font-bold'
                : 'bg-elevated hover:bg-elevated-2 text-fg font-semibold'
            }`}
          >
            <span>{opt.label}</span>
            <ArrowRight className="w-4 h-4 shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
}
