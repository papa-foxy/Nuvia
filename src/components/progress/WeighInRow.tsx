'use client';

import React, { useEffect, useState } from 'react';
import { CHECKINS_CHANGED_EVENT, DataService, getLocalDateString } from '@/lib/data-service';
import { FitnessContextService } from '@/lib/fitness-context-service';
import { weighInStatus } from '@/lib/weight-coach';
import type { BodyCheckin } from '@/types/database';
import { CheckinSheet } from './CheckinSheet';

/** The latest weight, how it moved since the week before, and a button to log this week's. */
export function WeighInRow({
  userId,
  refreshKey,
  onSaved,
}: {
  userId: string | undefined;
  refreshKey?: number;
  onSaved?: () => Promise<void> | void;
}) {
  const [checkins, setCheckins] = useState<BodyCheckin[] | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      DataService.getCheckins(userId).then((c) => {
        if (!cancelled) setCheckins(c);
      });
    void load();
    window.addEventListener(CHECKINS_CHANGED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(CHECKINS_CHANGED_EVENT, load);
    };
  }, [userId, refreshKey]);

  if (!checkins) return <div className="h-11" aria-hidden="true" />;

  const { latest, daysSince, due, change } = weighInStatus(checkins, getLocalDateString());
  const when = daysSince === 0 ? 'today' : daysSince === 1 ? 'yesterday' : `${daysSince} days ago`;
  const moved = !change
    ? null
    : `${change.kg === 0 ? 'No change' : `${change.kg < 0 ? 'Down' : 'Up'} ${Math.abs(change.kg)} kg`} ${
        change.weeks > 1 ? `in ${change.weeks} weeks` : 'since last week'
      }`;

  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[15px] font-bold text-fg tabular-nums">
          {latest ? `${latest.weight_kg} kg` : 'Log your weight each week'}
        </p>
        {moved && <p className="mt-0.5 text-[13px] text-fg-soft tabular-nums">{moved}</p>}
        <p className="mt-0.5 text-[13px] text-muted leading-snug">
          {!latest
            ? 'Your coach uses it to see if the plan is working.'
            : due
            ? `Last weighed ${when}, time to weigh in`
            : `Weighed ${when}`}
        </p>
      </div>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`shrink-0 h-11 px-4 rounded-[var(--radius-control)] text-sm font-bold active:scale-[0.98] transition cursor-pointer ${
          due ? 'bg-accent hover:bg-accent-hover text-on-accent' : 'bg-elevated hover:bg-elevated-2 text-fg'
        }`}
      >
        Log weight
      </button>
      <CheckinSheet
        open={open}
        onClose={() => setOpen(false)}
        userId={userId}
        lastWeight={latest?.weight_kg ?? null}
        onSaved={async () => {
          FitnessContextService.invalidateFitnessContext(userId);
          setOpen(false);
          await onSaved?.();
        }}
      />
    </div>
  );
}
