'use client';

import React, { useState } from 'react';
import {
  Clock,
  Flame,
  Dumbbell,
  CheckCircle2,
  AlertCircle,
  Trash2,
  Calendar,
  Sparkles,
} from 'lucide-react';
import { ExerciseLog } from '@/types/database';
import { NuviaBottomSheet } from './NuviaBottomSheet';
import { Card } from '@/components/ui';
import { getActivityDisplayData } from '@/lib/activity-utils';

interface ActivityDetailsModalProps {
  log: ExerciseLog | null;
  isOpen: boolean;
  onClose: () => void;
  onDelete?: (id: string) => Promise<void> | void;
}

export function ActivityDetailsModal({
  log,
  isOpen,
  onClose,
  onDelete,
}: ActivityDetailsModalProps) {
  const [deleting, setDeleting] = useState(false);

  if (!isOpen || !log) return null;

  const data = getActivityDisplayData(log);
  const actualPerformance = log.ai_analysis?.actual_performance as Array<{
    exercise_id: string;
    name: string;
    target_muscle?: string;
    sets?: Array<{ set_number: number; reps: number | string; weight_kg?: number; completed: boolean }>;
  }> | undefined;

  const handleDelete = async () => {
    if (!onDelete) return;
    if (confirm(`Delete activity entry "${data.cleanTitle}"?`)) {
      setDeleting(true);
      await onDelete(log.id);
      setDeleting(false);
      onClose();
    }
  };

  const headerAction = onDelete ? (
    <button
      type="button"
      onClick={handleDelete}
      disabled={deleting}
      className="w-10 h-10 rounded-full bg-elevated hover:bg-danger/20 flex items-center justify-center text-muted hover:text-red-ink transition-colors cursor-pointer disabled:opacity-50"
      title="Delete activity record"
      aria-label="Delete activity"
    >
      <Trash2 className="w-4 h-4" />
    </button>
  ) : undefined;

  return (
    <NuviaBottomSheet
      isOpen={isOpen}
      onClose={onClose}
      headerAction={headerAction}
      title={
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
          <span
            className={`h-7 px-3 rounded-full text-xs font-bold flex items-center ${
              data.isPartial ? 'bg-warn/25 text-orange-ink' : 'bg-success/20 text-activity-ink'
            }`}
          >
            {data.statusLabel}
          </span>
          <span className="text-xs font-medium text-muted">{data.sourceLabel}</span>
        </div>
      }
    >
      <div className="space-y-4 pb-2">
        {/* Title and date */}
        <div>
          <h2 className="text-2xl font-extrabold text-fg tracking-tight leading-tight break-words">{data.cleanTitle}</h2>
          {data.equipmentSubtitle && (
            <p className="mt-1.5 text-[13px] font-semibold text-activity-ink flex items-center gap-1.5">
              <Dumbbell className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{data.equipmentSubtitle}</span>
            </p>
          )}
          <p className="mt-1.5 text-xs text-muted flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
              {data.fullDate}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              {data.timeStr}
            </span>
          </p>
        </div>

        {/* Primary metrics */}
        <div className="grid grid-cols-2 gap-2">
          <div className="p-3.5 rounded-2xl bg-activity/15 min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-fg-soft">
              <Flame className="w-4 h-4 text-activity-ink" aria-hidden="true" />
              Burned
            </p>
            <p className="mt-1.5 text-2xl leading-none font-extrabold tracking-tight text-fg tabular-nums">
              ~{data.caloriesBurned}
              <span className="ml-1 text-xs font-semibold tracking-normal text-muted">kcal</span>
            </p>
          </div>

          <div className="p-3.5 rounded-2xl bg-elevated min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-fg-soft">
              <Clock className="w-4 h-4 text-muted" aria-hidden="true" />
              Duration
            </p>
            <p className="mt-1.5 text-2xl leading-none font-extrabold tracking-tight text-fg tabular-nums">
              {data.durationMinutes}
              <span className="ml-1 text-xs font-semibold tracking-normal text-muted">min</span>
            </p>
          </div>

          {data.movementsSummary && (
            <div className="col-span-2 p-3.5 rounded-2xl bg-elevated flex items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-fg-soft">
                <Dumbbell className="w-4 h-4 text-muted" aria-hidden="true" />
                Completed
              </p>
              <p className="text-sm font-bold text-fg tabular-nums text-right">{data.movementsSummary}</p>
            </div>
          )}
        </div>

        {/* Partial Workout Alert (if applicable) */}
        {data.isPartial && (
          <div className="p-3.5 rounded-2xl bg-warn/25 text-orange-ink text-[13px] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="leading-relaxed">
              This was logged as a partial session ({data.movementsSummary || 'some exercises skipped'}). The recorded calorie burn reflects what was actually executed.
            </p>
          </div>
        )}

        {/* Set-by-Set Movement Execution Breakdown */}
        {actualPerformance && actualPerformance.length > 0 ? (
          <section className="space-y-2" aria-label="Logged movements">
            <h3 className="text-sm font-bold text-fg px-1">
              Movements <span className="font-semibold text-muted">{actualPerformance.length}</span>
            </h3>
            <Card as="div" className="divide-y divide-line/60 overflow-hidden">
              {actualPerformance.map((item, idx) => {
                const completedSets = (item.sets || []).filter((s) => s.completed);
                const isItemCompleted = completedSets.length > 0;

                return (
                  <div key={item.exercise_id || idx} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {isItemCompleted ? (
                          <CheckCircle2 className="w-5 h-5 text-activity-ink shrink-0" aria-hidden="true" />
                        ) : (
                          <div className="w-5 h-5 rounded-full border-2 border-line shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-fg leading-snug break-words">{item.name}</p>
                          {item.target_muscle && <p className="text-xs text-muted">{item.target_muscle}</p>}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-semibold text-fg-soft tabular-nums">
                        {completedSets.length} / {(item.sets || []).length} sets
                      </span>
                    </div>

                    {/* Set Pills */}
                    {item.sets && item.sets.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5 pl-[30px]">
                        {item.sets.map((s, sIdx) => (
                          <span
                            key={sIdx}
                            className={`text-[11px] font-semibold px-2.5 py-1 rounded-full tabular-nums ${
                              s.completed ? 'bg-activity/20 text-activity-ink' : 'bg-elevated text-muted'
                            }`}
                          >
                            Set {s.set_number || sIdx + 1}: {s.reps} reps
                            {s.weight_kg ? ` · ${s.weight_kg}kg` : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </Card>
          </section>
        ) : log.description ? (
          <section className="space-y-2" aria-label="Session notes">
            <h3 className="text-sm font-bold text-fg px-1">Session notes</h3>
            <Card as="div" className="p-4 text-[13px] text-fg-soft leading-relaxed break-words">
              {log.description}
            </Card>
          </section>
        ) : null}

        {/* AI Tip / Feedback if present */}
        {log.ai_analysis?.ai_tip && (
          <div className="p-4 rounded-[var(--radius-card)] bg-info/15 flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-blue-ink" aria-hidden="true" />
            <p className="text-[13px] text-fg-soft leading-relaxed">{log.ai_analysis.ai_tip}</p>
          </div>
        )}
      </div>
    </NuviaBottomSheet>
  );
}
