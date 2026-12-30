'use client';

import React from 'react';
import { Activity, CheckCircle2, Dumbbell, Heart } from 'lucide-react';
import { WeeklyTrainingReport } from '@/types/adaptive-training';
import { NuviaBottomSheet } from '../NuviaBottomSheet';

interface WeeklyReportModalProps {
  report?: WeeklyTrainingReport | null;
  isOpen: boolean;
  onClose: () => void;
}

export function WeeklyReportModal({ report, isOpen, onClose }: WeeklyReportModalProps) {
  if (!isOpen || !report) return null;

  return (
    <NuviaBottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title="Your training week"
      subtitle="Consistency, volume and schedule changes"
      maxWidth="max-w-md"
    >
      <div className="space-y-4 pb-2">
        {/* ── STATS GRID ─────────────────────────────────────────────────── */}
        <div className="grid grid-cols-2 gap-2">
          <div className="px-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <span className="w-2 h-2 rounded-full bg-activity" aria-hidden="true" />
              Consistency
            </span>
            <span className="text-2xl font-extrabold text-fg mt-2 block leading-none tabular-nums">
              {report.consistencyRate.split(' ')[0]}
            </span>
            <span className="text-xs text-muted block mt-1.5">planned sessions done</span>
          </div>

          <div className="px-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <span className="w-2 h-2 rounded-full bg-calories" aria-hidden="true" />
              Active time
            </span>
            <span className="text-2xl font-extrabold text-fg mt-2 block leading-none tabular-nums">
              {report.totalMinutes}
              <span className="ml-0.5 text-sm font-semibold text-muted">min</span>
            </span>
            <span className="text-xs text-muted block mt-1.5 tabular-nums">
              {report.totalCalories.toLocaleString()} kcal burned
            </span>
          </div>
        </div>

        {/* ── BREAKDOWN LIST ─────────────────────────────────────────────── */}
        <ul className="rounded-2xl bg-card border border-line/60 divide-y divide-line/60 text-sm">
          {[
            { icon: CheckCircle2, tone: 'text-muted', label: 'Completed sessions', value: report.completedWorkouts, show: true },
            { icon: Dumbbell, tone: 'text-muted', label: 'Partial sessions', value: report.partialWorkouts, show: report.partialWorkouts > 0 },
            { icon: Activity, tone: 'text-muted', label: 'Extra activities', value: report.extraActivities, show: report.extraActivities > 0 },
            { icon: Heart, tone: 'text-muted', label: 'Recovery days', value: report.recoveryDays, show: true },
          ]
            .filter((row) => row.show)
            .map((row) => (
              <li key={row.label} className="flex items-center gap-3 px-3.5 py-3">
                <span className={`flex items-center justify-center shrink-0 ${row.tone}`} aria-hidden="true">
                  <row.icon className="w-4 h-4" />
                </span>
                <span className="flex-1 min-w-0 font-medium text-fg-soft">{row.label}</span>
                <span className="font-bold text-fg tabular-nums">{row.value}</span>
              </li>
            ))}
        </ul>

        {/* ── ADAPTATIONS LOG ────────────────────────────────────────────── */}
        {report.adaptationsSummary && report.adaptationsSummary.length > 0 && (
          <div className="px-1 space-y-1.5">
            <span className="font-bold text-fg text-sm block">
              Schedule changes ({report.adaptationsSummary.length})
            </span>
            {report.adaptationsSummary.map((item, idx) => (
              <p key={idx} className="text-fg-soft text-[13px] leading-relaxed flex items-start gap-1.5">
                <span className="text-blue-ink">•</span>
                <span>{item}</span>
              </p>
            ))}
          </div>
        )}

        {/* ── NEUTRAL COACH NOTE ────────────────────────────────────────── */}
        <div className="px-1 text-[13px] text-fg-soft leading-relaxed space-y-1">
          <span className="font-bold text-fg text-sm block">Coach note</span>
          <p>
            {report.completedWorkouts >= report.plannedWorkouts
              ? 'You did every session you planned this week.'
              : 'Sessions you moved or missed are already counted in next week’s plan.'}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
        >
          Done
        </button>
      </div>
    </NuviaBottomSheet>
  );
}
