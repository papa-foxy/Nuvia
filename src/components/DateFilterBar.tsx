'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { getLocalDateString } from '@/lib/data-service';
import { NuviaBottomSheet } from './NuviaBottomSheet';

export interface DateFilterBarProps {
  selectedDate: string; // Format: 'YYYY-MM-DD'
  onDateChange: (newDate: string) => void;
  className?: string;
}

export function DateFilterBar({
  selectedDate,
  onDateChange,
  className = '',
}: DateFilterBarProps) {
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const todayStr = getLocalDateString();

  // Split selectedDate safely
  const [selYear, selMonth, selDay] = (selectedDate || todayStr)
    .split('-')
    .map(Number);

  // Month & year being viewed in the calendar modal (0-indexed month)
  const [viewYear, setViewYear] = useState(() => selYear || new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (selMonth ? selMonth - 1 : new Date().getMonth()));

  // Keep viewed month synced whenever the modal opens or selectedDate changes
  useEffect(() => {
    if (selYear && selMonth) {
      setViewYear(selYear);
      setViewMonth(selMonth - 1);
    }
  }, [selectedDate, isCalendarOpen]);

  // Navigate date by +/- N days
  const changeDateBy = (days: number) => {
    const current = new Date(selYear, selMonth - 1, selDay);
    current.setDate(current.getDate() + days);
    onDateChange(getLocalDateString(current));
  };

  // Date label formatted for display
  const selectedDateObj = new Date(selYear, selMonth - 1, selDay);
  const dateLabel = selectedDateObj.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  // Calendar month view computations
  const viewedDate = new Date(viewYear, viewMonth, 1);
  const monthName = viewedDate.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  // Monday as week start (1=Mon ... 0=Sun -> leading blanks: Mon=0, Sun=6)
  const firstDay = new Date(viewYear, viewMonth, 1).getDay();
  const leadingBlanks = firstDay === 0 ? 6 : firstDay - 1;
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    const d = new Date(viewYear, viewMonth, day);
    onDateChange(getLocalDateString(d));
    setIsCalendarOpen(false);
  };

  return (
    <>
      {/* Date Filter Bar Pill */}
      <div
        className={`w-full flex items-center justify-between gap-1 bg-card p-1 rounded-full border border-line/60 soft-card ${className}`}
      >
        {/* Previous Day */}
        <button
          onClick={() => changeDateBy(-1)}
          className="w-10 h-10 shrink-0 flex items-center justify-center text-muted hover:text-fg transition-colors rounded-full hover:bg-elevated active:scale-95 cursor-pointer"
          title="Previous Day"
          aria-label="Previous day"
          type="button"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        {/* Date / Calendar Trigger Button */}
        <button
          onClick={() => setIsCalendarOpen(true)}
          className="flex-1 h-10 flex items-center justify-center gap-2 px-2.5 rounded-full text-sm font-bold text-fg hover:bg-elevated transition-colors cursor-pointer"
          title="Open calendar to pick a date"
          type="button"
        >
          <CalendarIcon className="w-4 h-4 text-green-ink" aria-hidden="true" />
          <span className="whitespace-nowrap tabular-nums">
            {selectedDate === todayStr ? `Today · ${dateLabel}` : dateLabel}
          </span>
        </button>

        {/* Next Day */}
        <button
          onClick={() => changeDateBy(1)}
          className="w-10 h-10 shrink-0 flex items-center justify-center text-muted hover:text-fg transition-colors rounded-full hover:bg-elevated active:scale-95 cursor-pointer"
          title="Next Day"
          aria-label="Next day"
          type="button"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* Calendar Selector: the shared slide-up sheet used across the app */}
      <NuviaBottomSheet
        isOpen={isCalendarOpen}
        onClose={() => setIsCalendarOpen(false)}
        variant="standard"
        ariaLabel="Select date"
        title={
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-accent/20 flex items-center justify-center text-green-ink shrink-0">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-fg tracking-tight">Select date</h3>
              <p className="text-xs text-muted">Choose a day to view its entries</p>
            </div>
          </div>
        }
      >
        <div className="space-y-3 pb-2">
          {/* Month / Year Navigator */}
          <div className="flex items-center justify-between">
            <button
              onClick={handlePrevMonth}
              className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-fg transition-colors cursor-pointer"
              type="button"
              title="Previous Month"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <span className="text-base font-bold text-fg">{monthName}</span>
            <button
              onClick={handleNextMonth}
              className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-fg transition-colors cursor-pointer"
              type="button"
              title="Next Month"
              aria-label="Next month"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Calendar Weekday Headers */}
          <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-muted">
            <span>Mo</span>
            <span>Tu</span>
            <span>We</span>
            <span>Th</span>
            <span>Fr</span>
            <span>Sa</span>
            <span>Su</span>
          </div>

          {/* Calendar Days Grid */}
          <div className="grid grid-cols-7 gap-y-1 justify-items-center">
            {/* Blank offset days */}
            {Array.from({ length: leadingBlanks }).map((_, idx) => (
              <div key={`blank-${idx}`} className="h-10" />
            ))}

            {/* Month Days */}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const dayNum = idx + 1;
              const dObj = new Date(viewYear, viewMonth, dayNum);
              const dStr = getLocalDateString(dObj);
              const isDaySelected = dStr === selectedDate;
              const isDayToday = dStr === todayStr;

              return (
                <button
                  key={dStr}
                  onClick={() => handleSelectDay(dayNum)}
                  type="button"
                  aria-current={isDayToday ? 'date' : undefined}
                  aria-pressed={isDaySelected}
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-sm tabular-nums transition-colors relative cursor-pointer ${
                    isDaySelected
                      ? 'bg-accent text-on-accent font-bold'
                      : isDayToday
                      ? 'bg-accent/20 text-green-ink font-bold'
                      : 'text-fg font-medium hover:bg-elevated'
                  }`}
                >
                  <span>{dayNum}</span>
                </button>
              );
            })}
          </div>
        </div>
      </NuviaBottomSheet>
    </>
  );
}
