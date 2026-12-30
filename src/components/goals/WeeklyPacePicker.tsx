'use client';

import React from 'react';
import { Minus, Plus } from 'lucide-react';
import {
  MAX_WEEKLY_PACE_KG,
  MIN_WEEKLY_PACE_KG,
  WEEKLY_PACE_OPTIONS,
  WEEKLY_PACE_STEP_KG,
} from '@/lib/calculator';

/** "14 May", with the year only when it is not this year. */
export function formatReachDate(d: Date): string {
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
}

function paceHint(pace: number, gaining: boolean): string {
  if (gaining) {
    return pace <= 0.35 ? 'Slow and lean. Most of it can be muscle if you train.' : 'Faster, but more of what you gain will be fat.';
  }
  if (pace < 0.4) return 'Gentle. The easiest pace to keep up.';
  if (pace < 0.65) return 'Steady. A good pace for most people.';
  if (pace < 0.9) return 'Fast. Needs careful eating and regular training.';
  return 'Very fast. Hard to keep up, and easier to lose muscle.';
}

/** Lets the user decide how many kilograms a week they want to lose or gain. */
export function WeeklyPacePicker({
  value,
  onChange,
  gaining = false,
}: {
  value: number;
  onChange: (pace: number) => void;
  gaining?: boolean;
}) {
  const step = (by: number) => {
    const next = Math.round((value + by) * 100) / 100;
    onChange(Math.min(MAX_WEEKLY_PACE_KG, Math.max(MIN_WEEKLY_PACE_KG, next)));
  };
  const stepButton =
    'w-12 h-12 rounded-[var(--radius-control)] border border-line bg-card text-fg flex items-center justify-center shrink-0 active:bg-elevated disabled:opacity-40 transition-colors cursor-pointer';

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => step(-WEEKLY_PACE_STEP_KG)} disabled={value <= MIN_WEEKLY_PACE_KG} aria-label="Slower" className={stepButton}>
          <Minus className="w-5 h-5" />
        </button>
        <p className="text-[40px] leading-none font-bold text-fg tabular-nums tracking-tight whitespace-nowrap" aria-live="polite">
          {value}
          <span className="ml-1.5 text-sm font-semibold text-muted tracking-normal">kg a week</span>
        </p>
        <button type="button" onClick={() => step(WEEKLY_PACE_STEP_KG)} disabled={value >= MAX_WEEKLY_PACE_KG} aria-label="Faster" className={stepButton}>
          <Plus className="w-5 h-5" />
        </button>
      </div>

      <div className="mt-4 grid grid-cols-4 gap-2" role="group" aria-label="Common choices">
        {WEEKLY_PACE_OPTIONS.map((pace) => (
          <button
            key={pace}
            type="button"
            onClick={() => onChange(pace)}
            aria-pressed={value === pace}
            className={`h-11 rounded-[var(--radius-control)] border text-sm font-semibold tabular-nums transition-colors cursor-pointer ${
              value === pace ? 'border-accent bg-accent text-on-accent' : 'border-line bg-card text-fg-soft'
            }`}
          >
            {pace} kg
          </button>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-muted leading-relaxed">{paceHint(value, gaining)}</p>
    </div>
  );
}
