'use client';

import React, { useState } from 'react';
import { Scale } from 'lucide-react';
import { NuviaBottomSheet } from '@/components/NuviaBottomSheet';
import { DataService, getLocalDateString } from '@/lib/data-service';

/** Form for one weigh-in. Saving on a day that already has one replaces it. */
export function CheckinSheet({
  open,
  onClose,
  userId,
  lastWeight,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  userId?: string;
  lastWeight: number | null;
  onSaved: () => Promise<void>;
}) {
  const [date, setDate] = useState(() => getLocalDateString());
  const [weight, setWeight] = useState('');
  const [waist, setWaist] = useState('');
  const [energy, setEnergy] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setDate(getLocalDateString());
      setWeight(lastWeight ? String(lastWeight) : '');
      setWaist('');
      setEnergy(null);
      setNote('');
    }
  }
  const w = Number(weight);
  const valid = w >= 25 && w <= 350;
  const field = 'w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-base text-fg font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent';

  return (
    <NuviaBottomSheet isOpen={open} onClose={onClose} title="Log weight" subtitle="Best: mornings, before eating" variant="standard">
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid || !userId) return;
          setSaving(true);
          try {
            await DataService.saveCheckin({
              user_id: userId,
              date,
              weight_kg: Math.round(w * 10) / 10,
              waist_cm: Number(waist) > 0 ? Math.round(Number(waist) * 10) / 10 : null,
              energy,
              note: note.trim() || null,
            });
            await onSaved();
          } finally {
            setSaving(false);
          }
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Weight</span>
            <span className="relative block">
              <input type="number" inputMode="decimal" step="0.1" min={25} max={350} required value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="e.g. 72.4" className={field} />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted pointer-events-none">kg</span>
            </span>
          </label>
          <label className="block">
            <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Date</span>
            <input type="date" max={getLocalDateString()} value={date} onChange={(e) => setDate(e.target.value)} className={field} />
          </label>
        </div>
        <label className="block">
          <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">
            Waist <span className="font-normal text-subtle">(optional, estimates your body fat)</span>
          </span>
          <span className="relative block">
            <input type="number" inputMode="decimal" step="0.5" min={40} max={250} value={waist} onChange={(e) => setWaist(e.target.value)} placeholder="At the belly button" className={field} />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted pointer-events-none">cm</span>
          </span>
        </label>
        <div>
          <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">
            How do you feel? <span className="font-normal text-subtle">(optional)</span>
          </span>
          <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="How do you feel">
            {['😫', '😕', '😐', '🙂', '💪'].map((emoji, i) => (
              <button
                key={i}
                type="button"
                role="radio"
                aria-checked={energy === i + 1}
                aria-label={['Drained', 'Tired', 'Okay', 'Good', 'Great'][i]}
                onClick={() => setEnergy(energy === i + 1 ? null : i + 1)}
                className={`h-12 rounded-[var(--radius-control)] border text-xl transition-colors cursor-pointer ${energy === i + 1 ? 'border-accent bg-accent/20' : 'border-transparent bg-elevated'}`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">
            Note <span className="font-normal text-subtle">(optional)</span>
          </span>
          <input type="text" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. busy week, slept badly" className={field} />
        </label>
        <button
          type="submit"
          disabled={!valid || saving}
          className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm active:scale-[0.98] transition-[transform,background-color] cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
        >
          <Scale className="w-4 h-4" />
          {saving ? 'Saving…' : 'Save check-in'}
        </button>
      </form>
    </NuviaBottomSheet>
  );
}
