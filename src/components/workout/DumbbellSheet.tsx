'use client';

import React, { useState } from 'react';
import { NuviaBottomSheet } from '../NuviaBottomSheet';

const COMMON = [1, 2, 2.5, 3, 4, 5, 6, 7, 7.5, 8, 9, 10, 12, 12.5, 14, 15, 16, 17.5, 18, 20, 22.5, 24, 25, 30];

/** Asks which dumbbells the user owns, so only those weights are suggested. */
export function DumbbellSheet({
  isOpen,
  initial,
  onClose,
  onSave,
}: {
  isOpen: boolean;
  initial: number[];
  onClose: () => void;
  onSave: (weights: number[]) => void;
}) {
  const [picked, setPicked] = useState<number[]>(initial);
  const [other, setOther] = useState('');
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setPicked(initial);
  }

  const options = [...new Set([...COMMON, ...picked])].sort((a, b) => a - b);
  const toggle = (w: number) => setPicked((p) => (p.includes(w) ? p.filter((x) => x !== w) : [...p, w]));
  const otherKg = Number(other.replace(',', '.'));
  const otherOk = otherKg > 0 && otherKg <= 100;

  return (
    <NuviaBottomSheet isOpen={isOpen} onClose={onClose} title="Your dumbbells" subtitle="Tap every weight you have, counting one dumbbell">
      <div className="grid grid-cols-4 gap-2">
        {options.map((w) => {
          const on = picked.includes(w);
          return (
            <button
              key={w}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(w)}
              className={`h-11 rounded-[var(--radius-control)] text-sm font-bold tabular-nums cursor-pointer ${on ? 'bg-accent text-on-accent' : 'bg-elevated text-fg'}`}
            >
              {w} kg
            </button>
          );
        })}
      </div>
      <form
        className="mt-4 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!otherOk) return;
          setPicked((p) => (p.includes(otherKg) ? p : [...p, otherKg]));
          setOther('');
        }}
      >
        <label className="flex-1">
          <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Another weight (kg)</span>
          <input
            type="text"
            inputMode="decimal"
            value={other}
            onChange={(e) => setOther(e.target.value)}
            placeholder="e.g. 11"
            className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base placeholder:text-subtle focus:outline-none focus:border-accent"
          />
        </label>
        <button type="submit" disabled={!otherOk} className="h-12 px-5 rounded-[var(--radius-control)] bg-elevated text-fg font-semibold text-sm disabled:opacity-50 cursor-pointer">
          Add
        </button>
      </form>
      <button
        type="button"
        disabled={picked.length === 0}
        onClick={() => onSave([...picked].sort((a, b) => a - b))}
        className="mt-5 w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm disabled:opacity-50 cursor-pointer"
      >
        Save my dumbbells
      </button>
    </NuviaBottomSheet>
  );
}
