'use client';

import React, { useState } from 'react';
import { X, Search } from 'lucide-react';
import { RoutineExercise } from '@/types/routine';
import { EXERCISE_CATALOG, searchExercises } from '@/lib/exercise-catalog';
import { FitnessContextService } from '@/lib/fitness-context-service';

interface ExerciseReplaceModalProps {
  exercise: RoutineExercise | null;
  isOpen: boolean;
  onClose: () => void;
  onReplace: (originalExId: string, replacement: RoutineExercise) => void;
}

const CATEGORIES = ['All', 'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Abs', 'Legs', 'Full Body'];

export function ExerciseReplaceModal({ exercise, isOpen, ...rest }: ExerciseReplaceModalProps) {
  // Mounted only while open, so the search starts at this exercise's muscle each time.
  return isOpen && exercise ? <ReplaceSheet exercise={exercise} {...rest} /> : null;
}

function ReplaceSheet({
  exercise,
  onClose,
  onReplace,
}: Pick<ExerciseReplaceModalProps, 'onClose' | 'onReplace'> & { exercise: RoutineExercise }) {

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState(
    CATEGORIES.includes(exercise.target_muscle) ? exercise.target_muscle : 'All'
  );
  const [onlyMyEquipment, setOnlyMyEquipment] = useState(true);

  const storedPrefs = FitnessContextService.getStoredPreferences();
  const userEquipList = (storedPrefs.constraints.available_equipment || ['dumbbells', 'push_up_board', 'bodyweight']).map(
    (e) => e.toLowerCase().replace(/_/g, ' ')
  );

  const isEquipmentCompatible = (itemEquipment?: string): boolean => {
    if (!itemEquipment) return true;
    const eqLower = itemEquipment.toLowerCase();
    if (eqLower.includes('bodyweight') || eqLower.includes('none') || eqLower.includes('mat')) return true;
    return userEquipList.some((ue) => eqLower.includes(ue) || (ue.includes('dumbbell') && eqLower.includes('dumbbell')));
  };

  const rawFiltered = searchExercises(searchQuery, activeCategory).filter(
    (c) => c.name.toLowerCase() !== exercise.name.toLowerCase()
  );

  const filteredCatalog = onlyMyEquipment
    ? rawFiltered.filter((c) => isEquipmentCompatible(c.equipment))
    : rawFiltered;

  const handleSelectReplacement = (catEx: typeof EXERCISE_CATALOG[0]) => {
    const replacement: RoutineExercise = {
      ...exercise,
      id: `ex-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      catalog_id: catEx.id,
      name: catEx.name,
      target_muscle: catEx.target_muscle,
      // Preserve existing sets & reps from the planned routine!
      sets: exercise.sets,
      reps: exercise.reps,
      rest_seconds: exercise.rest_seconds ?? 90,
      thumbnail_url: catEx.thumbnail_url,
      youtube_id: catEx.youtube_id,
      youtube_url: `https://www.youtube.com/watch?v=${catEx.youtube_id}`,
      notes: catEx.equipment ? `${catEx.equipment} (Replaced from ${exercise.name})` : `Replaced from ${exercise.name}`,
    };

    onReplace(exercise.id, replacement);
    onClose();
  };

  return (
    <>
      {/* Backdrop: bounded above bottom navigation */}
      <div
        className="fixed md:absolute top-0 left-0 right-0 z-40 bg-black/40 transition-opacity animate-fadeIn"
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
          className="pointer-events-auto w-full max-w-md bg-card border-t border-x border-b-0 border-line/60 rounded-t-[20px] rounded-b-none p-5 animate-slideUp max-h-[var(--sheet-max-h)] flex flex-col"
        >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-fg tracking-tight">Replace exercise</h3>
            <p className="text-xs text-muted truncate">
              Instead of <span className="font-semibold text-fg-soft">{exercise.name}</span> · {exercise.target_muscle}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg shrink-0 transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        <div className="relative mt-4 shrink-0">
          <Search className="w-4 h-4 text-subtle absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={activeCategory === 'All' ? 'Search exercises' : `Search ${activeCategory.toLowerCase()} exercises`}
            aria-label="Search exercises"
            className="w-full h-12 pl-11 pr-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base placeholder:text-subtle focus:outline-none focus:border-accent"
          />
        </div>

        {/* Category Pills */}
        <div className="flex gap-2 overflow-x-auto -mx-5 px-5 py-3 shrink-0 [scrollbar-width:none]">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              aria-pressed={activeCategory === cat}
              className={`shrink-0 h-9 px-3.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeCategory === cat ? 'bg-accent text-on-accent' : 'bg-elevated text-fg-soft hover:text-fg'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Equipment Constraint Toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={onlyMyEquipment}
          onClick={() => setOnlyMyEquipment((prev) => !prev)}
          className="flex items-center justify-between gap-3 px-3.5 h-12 rounded-2xl bg-elevated shrink-0 text-[13px] font-semibold text-fg cursor-pointer"
        >
          <span>Only my home equipment</span>
          <span
            aria-hidden="true"
            className={`w-11 h-6.5 p-0.5 rounded-full flex transition-colors ${onlyMyEquipment ? 'bg-accent justify-end' : 'bg-elevated-2 justify-start'}`}
          >
            <span className="h-full aspect-square rounded-full bg-card shadow-sm" />
          </span>
        </button>

        {/* Alternatives List */}
        <div className="flex-1 overflow-y-auto mt-2 -mx-2.5 divide-y divide-line/60">
          {filteredCatalog.length === 0 ? (
            <p className="text-center py-10 text-sm text-muted">No alternatives here. Try another muscle group.</p>
          ) : (
            filteredCatalog.map((catEx) => (
              <button
                key={catEx.id}
                type="button"
                onClick={() => handleSelectReplacement(catEx)}
                className="w-full p-2.5 flex items-center gap-3 text-left hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer"
              >
                <span className="w-14 h-14 rounded-xl overflow-hidden bg-elevated shrink-0">
                  <img src={catEx.thumbnail_url} alt={catEx.name} className="w-full h-full object-cover" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-fg leading-snug line-clamp-2">{catEx.name}</span>
                  <span className="block text-xs text-muted mt-0.5 truncate">
                    {catEx.target_muscle}
                    {catEx.equipment ? ` · ${catEx.equipment}` : ''}
                  </span>
                </span>
                <span className="text-green-ink text-xs font-semibold inline-flex items-center shrink-0">
                  Swap
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
    </>
  );
}
