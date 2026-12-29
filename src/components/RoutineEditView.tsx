'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Dumbbell,
  Search,
  Check,
  Sparkles,
  ArrowLeft,
} from 'lucide-react';
import { WorkoutRoutine, RoutineExercise } from '@/types/routine';
import { EXERCISE_CATALOG, searchExercises } from '@/lib/exercise-catalog';
import { ExerciseThumbnail } from './ExerciseThumbnail';

interface RoutineEditViewProps {
  routine: WorkoutRoutine;
  isOpen: boolean;
  onClose: () => void;
  onSave: (updatedRoutine: WorkoutRoutine) => Promise<void> | void;
}

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const CATEGORIES = ['All', 'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Abs', 'Legs', 'Full Body'];

export function RoutineEditView({
  routine,
  isOpen,
  onClose,
  onSave,
}: RoutineEditViewProps) {
  const [title, setTitle] = useState(routine.title);
  const [description, setDescription] = useState(routine.description || '');
  const [focus, setFocus] = useState(routine.focus || 'Full Body');
  const [selectedDays, setSelectedDays] = useState<string[]>(routine.days || ['Monday']);
  const [exercises, setExercises] = useState<RoutineExercise[]>(routine.exercises || []);

  // Exercise picker state
  const [showPicker, setShowPicker] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (isOpen) {
      setTitle(routine.title);
      setDescription(routine.description || '');
      setFocus(routine.focus || 'Full Body');
      setSelectedDays(routine.days || ['Monday']);
      setExercises(routine.exercises || []);
      setErrorMsg('');
      setShowPicker(false);
    }
  }, [isOpen, routine]);

  if (!isOpen) return null;

  const toggleDay = (day: string) => {
    if (selectedDays.includes(day)) {
      if (selectedDays.length > 1) {
        setSelectedDays(selectedDays.filter((d) => d !== day));
      }
    } else {
      setSelectedDays([...selectedDays, day]);
    }
  };

  const handleMoveUp = (index: number) => {
    if (index === 0) return;
    const next = [...exercises];
    const temp = next[index];
    next[index] = next[index - 1];
    next[index - 1] = temp;
    setExercises(next);
  };

  const handleMoveDown = (index: number) => {
    if (index === exercises.length - 1) return;
    const next = [...exercises];
    const temp = next[index];
    next[index] = next[index + 1];
    next[index + 1] = temp;
    setExercises(next);
  };

  const handleRemoveExercise = (id: string) => {
    setExercises(exercises.filter((e) => e.id !== id));
  };

  const handleUpdateExercise = (id: string, field: keyof RoutineExercise, val: any) => {
    setExercises(
      exercises.map((e) => {
        if (e.id !== id) return e;
        return { ...e, [field]: val };
      })
    );
  };

  const handleAddFromCatalog = (catEx: typeof EXERCISE_CATALOG[0]) => {
    const newEx: RoutineExercise = {
      id: `ex-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      catalog_id: catEx.id,
      name: catEx.name,
      target_muscle: catEx.target_muscle,
      sets: catEx.default_sets || 3,
      reps: catEx.default_reps || '10-12',
      rest_seconds: 90,
      notes: catEx.equipment || '',
      thumbnail_url: catEx.thumbnail_url,
      youtube_id: catEx.youtube_id,
      youtube_url: `https://www.youtube.com/watch?v=${catEx.youtube_id}`,
    };
    setExercises([...exercises, newEx]);
    setShowPicker(false);
    setSearchQuery('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Please provide a routine name.');
      return;
    }
    if (exercises.length === 0) {
      setErrorMsg('Please include at least one exercise.');
      return;
    }
    if (selectedDays.length === 0) {
      setErrorMsg('Please select at least one training day.');
      return;
    }

    setSaving(true);
    try {
      const updated: WorkoutRoutine = {
        ...routine,
        title: title.trim(),
        description: description.trim() || undefined,
        focus: focus.trim() || 'Workout',
        days: selectedDays,
        exercises,
        updated_at: new Date().toISOString(),
      };
      await onSave(updated);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save routine changes.');
    } finally {
      setSaving(false);
    }
  };

  const filteredCatalog = searchExercises(searchQuery, activeCategory);

  return (
    <>
      {/* Backdrop: bounded above bottom navigation */}
      <div
        className="fixed md:absolute top-0 left-0 right-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity animate-fadeIn"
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
          className="pointer-events-auto w-full max-w-lg bg-card border-t border-x border-b-0 border-line/60 rounded-t-[28px] rounded-b-none p-5 shadow-2xl animate-slideUp max-h-[var(--sheet-max-h)] flex flex-col"
        >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-2 shrink-0">
          <div>
            <h3 className="text-lg font-bold text-fg tracking-tight">Edit routine</h3>
            <p className="text-xs text-muted">Schedule, exercises and targets</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg shrink-0 transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="mt-2 p-3 rounded-2xl bg-danger/20 text-red-ink text-[13px] font-medium" role="alert">
            {errorMsg}
          </div>
        )}

        {/* Scrollable Form Body */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto space-y-5 pt-3 -mx-5 px-5">
          {/* Routine Name & Focus */}
          <label className="block">
            <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Routine name</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Upper Body Hypertrophy"
              className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
              required
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block min-w-0">
              <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Muscle focus</span>
              <select
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
              >
                {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                  <option key={c} value={c} className="bg-card">
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="block min-w-0">
              <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">
                Note <span className="font-normal text-subtle">(optional)</span>
              </span>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. at home"
                className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
              />
            </label>
          </div>

          {/* Training Days Selector */}
          <div>
            <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Training days</span>
            <div className="grid grid-cols-7 gap-1.5">
              {DAYS_OF_WEEK.map((day) => {
                const isSelected = selectedDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    aria-pressed={isSelected}
                    className={`h-11 rounded-[12px] text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected ? 'bg-accent text-on-accent' : 'bg-elevated text-fg-soft hover:text-fg'
                    }`}
                  >
                    {day.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Exercises Header & List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-fg">
                Exercises <span className="font-semibold text-muted tabular-nums">{exercises.length}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowPicker(true)}
                className="h-10 px-3.5 rounded-full bg-accent/20 text-green-ink text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add exercise</span>
              </button>
            </div>

            {exercises.length === 0 ? (
              <div className="p-6 rounded-2xl bg-elevated text-center">
                <Dumbbell className="w-6 h-6 text-muted mx-auto" />
                <p className="mt-2 text-sm font-semibold text-fg">No exercises yet</p>
                <p className="text-xs text-muted mt-0.5">Add a few from the library to get started.</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {exercises.map((ex, idx) => (
                  <div key={ex.id || idx} className="p-3 rounded-2xl bg-elevated space-y-3">
                    {/* Top Row: Name, reorder, remove */}
                    <div className="flex items-center gap-3">
                      <ExerciseThumbnail exercise={ex} aspectRatio="1/1" className="w-12 h-12" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-fg leading-snug line-clamp-2">{ex.name}</p>
                        <span className="text-xs text-muted">{ex.target_muscle}</span>
                      </div>

                      <div className="flex items-center shrink-0 -mr-1.5">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveUp(idx)}
                          className="w-8 h-10 rounded-lg disabled:opacity-30 flex items-center justify-center text-muted hover:text-fg cursor-pointer"
                          title="Move Up"
                          aria-label={`Move ${ex.name} up`}
                        >
                          <ChevronUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === exercises.length - 1}
                          onClick={() => handleMoveDown(idx)}
                          className="w-8 h-10 rounded-lg disabled:opacity-30 flex items-center justify-center text-muted hover:text-fg cursor-pointer"
                          title="Move Down"
                          aria-label={`Move ${ex.name} down`}
                        >
                          <ChevronDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveExercise(ex.id)}
                          className="w-9 h-10 rounded-lg text-muted hover:text-red-ink flex items-center justify-center transition-colors cursor-pointer"
                          title="Remove Exercise"
                          aria-label={`Remove ${ex.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Target Configuration: Sets, Reps, Rest, Weight */}
                    <div className="grid grid-cols-4 gap-2">
                      <label className="block min-w-0">
                        <span className="block text-[11px] font-semibold text-muted mb-1">Sets</span>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={ex.sets}
                          onChange={(e) => handleUpdateExercise(ex.id, 'sets', Number(e.target.value) || 1)}
                          className="w-full h-11 px-1 rounded-[12px] bg-card border border-line/60 text-fg text-base font-semibold text-center tabular-nums placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
                        />
                      </label>

                      <label className="block min-w-0">
                        <span className="block text-[11px] font-semibold text-muted mb-1">Reps</span>
                        <input
                          type="text"
                          value={ex.reps}
                          onChange={(e) => handleUpdateExercise(ex.id, 'reps', e.target.value)}
                          placeholder="10-12"
                          className="w-full h-11 px-1 rounded-[12px] bg-card border border-line/60 text-fg text-base font-semibold text-center tabular-nums placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
                        />
                      </label>

                      <label className="block min-w-0">
                        <span className="block text-[11px] font-semibold text-muted mb-1">Rest (s)</span>
                        <input
                          type="number"
                          min={0}
                          max={600}
                          step={15}
                          value={ex.rest_seconds ?? 90}
                          onChange={(e) => handleUpdateExercise(ex.id, 'rest_seconds', Number(e.target.value) || 0)}
                          className="w-full h-11 px-1 rounded-[12px] bg-card border border-line/60 text-fg text-base font-semibold text-center tabular-nums placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
                        />
                      </label>

                      <label className="block min-w-0">
                        <span className="block text-[11px] font-semibold text-muted mb-1">Weight kg</span>
                        <input
                          type="number"
                          min={0}
                          step={0.5}
                          value={ex.target_weight_kg || ''}
                          placeholder="–"
                          onChange={(e) => handleUpdateExercise(ex.id, 'target_weight_kg', e.target.value ? Number(e.target.value) : undefined)}
                          className="w-full h-11 px-1 rounded-[12px] bg-card border border-line/60 text-fg text-base font-semibold text-center tabular-nums placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="sticky bottom-0 -mx-5 px-5 pt-3 bg-card border-t border-line/60 flex gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || exercises.length === 0}
              className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Saving…' : 'Save changes'}</span>
            </button>
          </div>
        </form>

        {/* ============================================================ */}
        {/* EXERCISE CATALOG PICKER OVERLAY                              */}
        {/* ============================================================ */}
        {showPicker && (
          <div className="fixed inset-0 z-60 bg-card rounded-t-[28px] p-5 flex flex-col gap-3 overflow-hidden animate-fadeIn">
            <div className="flex items-center gap-3 shrink-0">
              <button type="button" onClick={() => setShowPicker(false)} aria-label="Back to routine" className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg shrink-0 transition-colors cursor-pointer">
                <ArrowLeft className="w-4 h-4" />
              </button>
              <h4 className="text-lg font-bold text-fg tracking-tight">Add exercise</h4>
            </div>

            {/* Search Bar */}
            <div className="relative shrink-0">
              <Search className="w-4 h-4 text-subtle absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search exercises"
                aria-label="Search exercises"
                className="w-full h-12 pl-11 pr-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base placeholder:text-subtle focus:outline-none focus:border-accent"
              />
            </div>

            {/* Category Pills */}
            <div className="flex gap-2 overflow-x-auto -mx-5 px-5 shrink-0 [scrollbar-width:none]">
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

            {/* Exercise Catalog Results */}
            <div className="flex-1 min-h-0 overflow-y-auto -mx-2.5 divide-y divide-line/60">
              {filteredCatalog.length === 0 ? (
                <p className="text-center text-sm text-muted py-10">No exercises match. Try another word or group.</p>
              ) : (
                filteredCatalog.map((ex) => (
                  <button key={ex.id} type="button" onClick={() => handleAddFromCatalog(ex)} className="w-full p-2.5 flex items-center gap-3 text-left hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer">
                    <span className="w-14 h-14 rounded-xl overflow-hidden bg-elevated shrink-0">
                      <img src={ex.thumbnail_url} alt={ex.name} className="w-full h-full object-cover" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold text-fg leading-snug line-clamp-2">{ex.name}</span>
                      <span className="block text-xs text-muted mt-0.5">{ex.target_muscle}</span>
                    </span>
                    <span className="w-9 h-9 rounded-full bg-accent/20 text-green-ink flex items-center justify-center shrink-0" aria-hidden="true">
                      <Plus className="w-4 h-4" />
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
    </>
  );
}
