'use client';

import React, { useState } from 'react';
import { ArrowRight, Check, X } from 'lucide-react';
import { SectionHeader } from '@/components/ui';
import { WeeklyDayPlan } from '@/types/adaptive-training';

interface WeeklyAdaptationStripProps {
  days?: WeeklyDayPlan[];
  weekPlan?: WeeklyDayPlan[];
  onSelectDay?: (day: WeeklyDayPlan) => void;
  onOpenWeeklyReport?: () => void;
}

export function WeeklyAdaptationStrip({
  days,
  weekPlan,
  onSelectDay,
  onOpenWeeklyReport,
}: WeeklyAdaptationStripProps) {
  const effectiveDays = weekPlan || days || [];
  const [activeDay, setActiveDay] = useState<WeeklyDayPlan | null>(null);

  const handleDayTap = (day: WeeklyDayPlan) => {
    setActiveDay((prev) => (prev?.date === day.date ? null : day));
    onSelectDay?.(day);
  };

  const getStatusIcon = (status: WeeklyDayPlan['statusBadge']) => {
    switch (status) {
      case 'completed':
        return (
          <span className="w-5 h-5 rounded-full bg-success text-on-accent flex items-center justify-center">
            <Check className="w-3 h-3 stroke-[3]" />
          </span>
        );
      case 'partial':
        return <span className="w-2.5 h-2.5 rounded-full bg-warn" />;
      case 'missed':
        return (
          <span className="w-5 h-5 rounded-full bg-danger/25 text-red-ink flex items-center justify-center">
            <X className="w-3 h-3 stroke-[3]" />
          </span>
        );
      case 'adapted':
        return (
          <span className="w-5 h-5 rounded-full bg-info/25 text-blue-ink flex items-center justify-center">
            <ArrowRight className="w-3 h-3 stroke-[3]" />
          </span>
        );
      case 'planned':
        return <span className="w-2.5 h-2.5 rounded-full border-2 border-accent" />;
      case 'rest':
      default:
        return <span className="w-1.5 h-1.5 rounded-full bg-elevated-2" />;
    }
  };

  // Nothing to show until the week has loaded: no empty card.
  if (effectiveDays.length === 0) return null;

  return (
    <section className="space-y-3" aria-label="This week">
      <SectionHeader
        title="This week"
        action={onOpenWeeklyReport ? 'Weekly report' : undefined}
        onAction={onOpenWeeklyReport}
      />

      {/* ── 7-DAY PILL STRIP ────────────────────────────────────────────── */}
      <div className="ios-card p-2">
        <div className="grid grid-cols-7 gap-1">
          {effectiveDays.map((day) => {
            const isSelected = activeDay?.date === day.date;
            return (
              <button
                key={day.date}
                type="button"
                onClick={() => handleDayTap(day)}
                aria-pressed={isSelected}
                aria-label={`${day.dayName}, ${day.statusBadge}`}
                className={`min-w-0 flex flex-col items-center pt-2.5 pb-2 rounded-2xl transition-colors cursor-pointer ${
                  day.isToday ? 'bg-accent/20' : isSelected ? 'bg-elevated' : 'hover:bg-elevated/60'
                } ${isSelected ? 'ring-2 ring-inset ring-accent' : ''}`}
              >
                <span className={`text-[11px] font-semibold ${day.isToday ? 'text-green-ink' : 'text-muted'}`}>
                  {day.dayShort}
                </span>

                <span className="text-sm font-bold text-fg mt-0.5 tabular-nums">
                  {parseInt(day.date.split('-')[2], 10)}
                </span>

                <span className="mt-1.5 h-5 flex items-center justify-center">{getStatusIcon(day.statusBadge)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── SELECTED DAY DETAIL INSET ────────────────────────────────────── */}
      {activeDay && (
        <div className="p-4 rounded-2xl bg-card border border-line/60 animate-fadeIn space-y-1.5" role="status">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-bold text-fg">
              {activeDay.dayName}
              <span className="ml-1.5 text-xs text-muted font-medium tabular-nums">{activeDay.date}</span>
            </span>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold capitalize ${
                activeDay.statusBadge === 'completed'
                  ? 'bg-success/25 text-activity-ink'
                  : activeDay.statusBadge === 'partial'
                  ? 'bg-warn/25 text-orange-ink'
                  : activeDay.statusBadge === 'adapted'
                  ? 'bg-info/20 text-blue-ink'
                  : activeDay.statusBadge === 'missed'
                  ? 'bg-danger/20 text-red-ink'
                  : activeDay.statusBadge === 'planned'
                  ? 'bg-accent/20 text-green-ink'
                  : 'bg-elevated text-fg-soft'
              }`}
            >
              {activeDay.statusBadge}
            </span>
          </div>

          <p className="text-[13px] text-muted leading-relaxed">
            {activeDay.displayText}
            {activeDay.adaptationReason && ` · ${activeDay.adaptationReason}`}
          </p>
        </div>
      )}
    </section>
  );
}
