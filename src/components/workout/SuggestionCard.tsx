'use client';

import React from 'react';
import type { Suggestion } from '@/lib/weight-suggestion';

/** What to do differently this time, with the choice left to the user. */
export function SuggestionCard({ suggestion: s, onUse, onKeep }: { suggestion: Suggestion; onUse: () => void; onKeep: () => void }) {
  return (
    <div className="p-3.5 rounded-2xl bg-elevated">
      <p className="text-sm font-bold text-fg">{s.headline}</p>
      <p className="mt-0.5 text-[13px] text-fg-soft leading-snug">{s.reason}</p>
      {s.changes && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onKeep} className="h-11 rounded-[var(--radius-control)] bg-card text-fg text-[13px] font-semibold cursor-pointer">
            {s.lastWeightKg && s.weightKg !== s.lastWeightKg ? 'Keep my weight' : 'Keep the plan'}
          </button>
          <button type="button" onClick={onUse} className="h-11 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent text-[13px] font-bold cursor-pointer">
            Use it
          </button>
        </div>
      )}
    </div>
  );
}
