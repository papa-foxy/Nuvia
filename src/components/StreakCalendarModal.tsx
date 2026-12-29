'use client';

import React, { useState } from 'react';
import {
  X,
  Flame,
  Trophy,
  Zap,
  Shield,
  Target,
  Award,
  Star,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Plus,
} from 'lucide-react';
import { StreakData, MilestoneBadge } from '@/types/streak';
import { getLocalDateString } from '@/lib/data-service';
import { Card, EmptyState, ProgressBar, SegmentedControl } from '@/components/ui';

interface StreakCalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
  streakData: StreakData | null;
  onLogActivity?: () => void;
}

export function StreakCalendarModal({
  isOpen,
  onClose,
  streakData,
  onLogActivity,
}: StreakCalendarModalProps) {
  const [selectedMonthOffset, setSelectedMonthOffset] = useState(0);
  const [selectedDateStr, setSelectedDateStr] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'calendar' | 'badges'>('calendar');

  if (!isOpen) return null;

  const currentStreak = streakData?.currentStreak || 0;
  const longestStreak = streakData?.longestStreak || 0;
  const totalActiveDays = streakData?.totalActiveDays || 0;
  const monthlyConsistencyPct = streakData?.monthlyConsistencyPct || 0;
  const activeDatesSet = new Set(streakData?.activeDates || []);

  const now = new Date();
  const todayStr = getLocalDateString(now);

  // Compute viewed month
  const viewedDate = new Date(now.getFullYear(), now.getMonth() + selectedMonthOffset, 1);
  const viewedYear = viewedDate.getFullYear();
  const viewedMonth = viewedDate.getMonth(); // 0-indexed

  const monthName = viewedDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  // Month days computation (Monday as start of week)
  const firstDayOfMonth = new Date(viewedYear, viewedMonth, 1).getDay(); // 0 = Sun
  const leadingBlanks = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;
  const daysInMonth = new Date(viewedYear, viewedMonth + 1, 0).getDate();

  const calendarDays: Array<{
    dayNumber: number;
    dateStr: string;
    isToday: boolean;
    isActive: boolean;
    isFuture: boolean;
  }> = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dayDate = new Date(viewedYear, viewedMonth, d);
    const dateStr = getLocalDateString(dayDate);
    const isToday = dateStr === todayStr;
    const isFuture = dayDate.getTime() > new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime();
    const isActive = activeDatesSet.has(dateStr);

    calendarDays.push({
      dayNumber: d,
      dateStr,
      isToday,
      isActive,
      isFuture,
    });
  }

  const renderBadgeIcon = (iconName: MilestoneBadge['icon'], unlocked: boolean) => {
    const className = `w-6 h-6 ${unlocked ? 'text-orange-ink' : 'text-subtle'}`;
    switch (iconName) {
      case 'flame':
        return <Flame className={className} />;
      case 'trophy':
        return <Trophy className={className} />;
      case 'shield':
        return <Shield className={className} />;
      case 'zap':
        return <Zap className={className} />;
      case 'target':
        return <Target className={className} />;
      case 'award':
        return <Award className={className} />;
      case 'star':
      default:
        return <Star className={className} />;
    }
  };

  const getStreakMotivation = (streak: number) => {
    if (streak === 0) return 'Log today’s meal or workout to start your streak!';
    if (streak === 1) return 'Great first step! Consistency turns into habit.';
    if (streak <= 3) return 'Solid momentum! You are building a consistent routine.';
    if (streak <= 6) return 'You are on fire! Discipline is taking over.';
    return 'Unstoppable consistency! True champion habit.';
  };

  const isTodayLogged = activeDatesSet.has(todayStr);

  return (
    <>
      {/* Backdrop: bounded above bottom navigation */}
      <div
        className="fixed md:absolute top-0 left-0 right-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity"
        style={{
          bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))',
        }}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sheet Container: sits above backdrop (z-45) directly on top of nav */}
      <div
        className="fixed md:absolute left-0 right-0 z-45 flex items-end justify-center p-0 pointer-events-none"
        style={{
          bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto relative w-full max-w-md bg-card border-t border-x border-b-0 border-line/60 rounded-t-[28px] rounded-b-none max-h-[var(--sheet-max-h)] flex flex-col overflow-hidden shadow-2xl z-10 animate-slideUp"
        >
        {/* Grab Handle */}
        <div className="flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1.5 rounded-full bg-elevated-2" />
        </div>

        {/* Modal Top Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-2.5 border-b border-line/60 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-fg tracking-tight leading-snug">Activity and streaks</h2>
            <p className="text-xs text-muted">How consistent you&apos;ve been</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 shrink-0 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Modal Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-4 pb-6 space-y-4">
          {/* Current streak */}
          <section className="rounded-[var(--radius-card)] bg-warn/25 p-4" aria-label="Current streak">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 shrink-0 rounded-full bg-warn flex items-center justify-center text-on-accent" aria-hidden="true">
                <Flame className="w-8 h-8" />
              </div>
              <div className="min-w-0">
                <p className="flex items-baseline gap-1.5">
                  <span className="text-[40px] leading-none font-extrabold tracking-tight text-fg tabular-nums">
                    {currentStreak}
                  </span>
                  <span className="text-base font-bold text-fg">
                    {currentStreak === 1 ? 'day active' : 'day streak'}
                  </span>
                </p>
                <p className="mt-1.5 text-[13px] text-fg-soft leading-snug">{getStreakMotivation(currentStreak)}</p>
              </div>
            </div>

            {/* Quick action if today is not logged */}
            {!isTodayLogged && onLogActivity && (
              <div className="mt-4 flex items-center justify-between gap-3">
                <span className="min-w-0 text-[13px] text-orange-ink font-semibold">Nothing logged today yet</span>
                <button
                  onClick={() => {
                    onClose();
                    onLogActivity();
                  }}
                  className="shrink-0 h-10 pl-3 pr-4 rounded-full bg-accent hover:bg-accent-hover text-on-accent font-bold text-xs flex items-center gap-1 transition active:scale-[0.98] cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Log today
                </button>
              </div>
            )}
          </section>

          {/* Stats */}
          <div className="grid grid-cols-4 gap-2">
            {[
              { label: 'Current', value: `${currentStreak}d` },
              { label: 'Longest', value: `${longestStreak}d` },
              { label: 'Total', value: `${totalActiveDays}d` },
              { label: 'Month', value: `${monthlyConsistencyPct}%` },
            ].map((s) => (
              <div key={s.label} className="bg-elevated rounded-2xl px-2 py-3 text-center min-w-0">
                <span className="block text-lg leading-tight font-extrabold text-fg tabular-nums">{s.value}</span>
                <span className="block mt-0.5 text-[11px] font-semibold text-muted">{s.label}</span>
              </div>
            ))}
          </div>

          {/* Calendar vs badges */}
          <SegmentedControl
            ariaLabel="Streak view"
            options={[
              { value: 'calendar', label: 'Calendar' },
              { value: 'badges', label: 'Badges' },
            ]}
            value={activeTab}
            onChange={setActiveTab}
          />

          {/* TAB 1: CALENDAR HEATMAP */}
          {activeTab === 'calendar' && (
            <Card className="p-4 space-y-3" aria-label="Activity calendar">
              {/* Month Navigation */}
              <div className="flex items-center justify-between gap-2">
                <span className="text-base font-bold text-fg">{monthName}</span>
                <div className="flex items-center gap-1 -mr-1.5">
                  <button
                    onClick={() => setSelectedMonthOffset(0)}
                    disabled={selectedMonthOffset === 0}
                    className="h-10 px-2.5 rounded-full text-xs font-bold text-green-ink disabled:text-subtle disabled:opacity-60 transition-colors cursor-pointer disabled:cursor-default"
                  >
                    Today
                  </button>
                  <button
                    onClick={() => setSelectedMonthOffset((prev) => prev - 1)}
                    aria-label="Previous month"
                    className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-fg transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    onClick={() => setSelectedMonthOffset((prev) => prev + 1)}
                    disabled={selectedMonthOffset >= 0}
                    aria-label="Next month"
                    className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 disabled:hover:bg-elevated disabled:opacity-40 flex items-center justify-center text-fg transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Day Headers */}
              <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-muted">
                <span>Mo</span>
                <span>Tu</span>
                <span>We</span>
                <span>Th</span>
                <span>Fr</span>
                <span>Sa</span>
                <span>Su</span>
              </div>

              {/* Calendar Grid */}
              <div className="grid grid-cols-7 gap-1">
                {/* Leading empty spaces */}
                {Array.from({ length: leadingBlanks }).map((_, i) => (
                  <div key={`blank-${i}`} className="h-10" />
                ))}

                {/* Day cells */}
                {calendarDays.map((d) => {
                  const isSelected = selectedDateStr === d.dateStr;

                  return (
                    <button
                      key={d.dateStr}
                      onClick={() => setSelectedDateStr(d.dateStr)}
                      disabled={d.isFuture}
                      aria-pressed={isSelected}
                      aria-current={d.isToday ? 'date' : undefined}
                      aria-label={`${d.dateStr}${d.isActive ? ', active' : ''}`}
                      className={`h-10 rounded-xl flex items-center justify-center text-[13px] tabular-nums transition-colors ${
                        d.isFuture
                          ? 'text-subtle opacity-40 cursor-not-allowed'
                          : d.isActive
                          ? 'bg-warn/40 text-fg font-bold cursor-pointer'
                          : d.isToday
                          ? 'border border-accent text-fg font-bold cursor-pointer'
                          : 'text-muted font-medium hover:bg-elevated cursor-pointer'
                      } ${isSelected ? 'ring-2 ring-accent' : ''}`}
                    >
                      {d.dayNumber}
                    </button>
                  );
                })}
              </div>

              {/* Legend & Selected Day Info */}
              <div className="pt-3 border-t border-line/60 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted">
                <div className="flex items-center gap-3">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-warn/40" aria-hidden="true" />
                    Active
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded border border-accent" aria-hidden="true" />
                    Today
                  </span>
                </div>
                {selectedDateStr && (
                  <span className="text-fg font-semibold">
                    {activeDatesSet.has(selectedDateStr) ? 'Activity logged' : 'No records'}
                  </span>
                )}
              </div>
            </Card>
          )}

          {/* TAB 2: MILESTONES & BADGES */}
          {activeTab === 'badges' &&
            ((streakData?.badges || []).length === 0 ? (
              <Card as="div">
                <EmptyState compact icon={Trophy} title="No badges yet" body="Keep logging and your badges will show up here." />
              </Card>
            ) : (
              <Card as="div" className="divide-y divide-line/60 overflow-hidden">
                {(streakData?.badges || []).map((b) => (
                  <div key={b.id} className="p-4 flex items-center gap-3">
                    <div
                      className={`w-12 h-12 rounded-full flex items-center justify-center shrink-0 ${
                        b.unlocked ? 'bg-warn/40' : 'bg-elevated'
                      }`}
                      aria-hidden="true"
                    >
                      {renderBadgeIcon(b.icon, b.unlocked)}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className={`min-w-0 text-sm font-bold truncate ${b.unlocked ? 'text-fg' : 'text-fg-soft'}`}>
                          {b.title}
                        </h4>
                        {b.unlocked ? (
                          <span className="shrink-0 inline-flex items-center gap-1 h-6 px-2 rounded-full bg-success/20 text-activity-ink text-[11px] font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Unlocked
                          </span>
                        ) : (
                          <span className="shrink-0 text-xs font-semibold text-muted tabular-nums">
                            {b.progress} / {b.maxProgress}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted leading-snug line-clamp-2">{b.description}</p>

                      {/* Progress Bar (if not unlocked) */}
                      {!b.unlocked && (
                        <ProgressBar value={b.progress} max={b.maxProgress} tone="warn" label={b.title} className="mt-2" />
                      )}
                    </div>
                  </div>
                ))}
              </Card>
            ))}
        </div>
        </div>
      </div>
    </>
  );
}
