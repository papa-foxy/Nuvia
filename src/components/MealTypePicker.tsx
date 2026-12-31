'use client';

import React from 'react';
import type { MealType } from '@/types/database';

const TYPES: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];

/** Breakfast, lunch, dinner or snack. */
export function MealTypePicker({ value, onChange, labelledBy }: { value: MealType; onChange: (t: MealType) => void; labelledBy: string }) {
  return (
    <div role="group" aria-labelledby={labelledBy} className="grid grid-cols-4 gap-1.5">
      {TYPES.map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={value === t}
          onClick={() => onChange(t)}
          className={`h-10 rounded-full text-xs capitalize transition-colors cursor-pointer ${
            value === t ? 'bg-accent text-on-accent font-bold' : 'bg-elevated text-fg-soft font-semibold hover:bg-elevated-2'
          }`}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
