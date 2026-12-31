'use client';

import React, { useState, useEffect } from 'react';
import { X, Plus, Trash2, Dumbbell, Search } from 'lucide-react';
import { WorkoutRoutine, RoutineExercise } from '@/types/routine';
import { CustomExercise } from '@/types/database';
import { EXERCISE_CATALOG, searchExercises, matchExercise, extractYoutubeId } from '@/lib/exercise-catalog';
import { DataService } from '@/lib/data-service';
import { useAuth } from '@/lib/auth-context';
import { ExerciseThumbnail } from './ExerciseThumbnail';
import { getFallbackSvg } from '@/lib/exercise-media';

interface ManualRoutineModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Throws a message for the user when it couldn't be saved. */
  onRoutineSaved: (routine: WorkoutRoutine) => Promise<void> | void;
}

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const CATEGORIES = ['All', 'Chest', 'Back', 'Shoulders', 'Biceps', 'Triceps', 'Abs', 'Legs', 'Full Body'];

/** Convert a CustomExercise into a RoutineExercise to add to a routine */
function customToRoutineExercise(custom: CustomExercise): RoutineExercise {
  const fallbackThumb = custom.thumbnail_url || getFallbackSvg({ name: custom.name, primary_muscles: custom.primary_muscles });
  return {
    id: `ex-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    catalog_id: undefined,
    name: custom.name,
    target_muscle: custom.primary_muscles?.[0] || 'Full Body',
    sets: 3,
    reps: '10-12',
    rest_seconds: 90,
    notes: custom.equipment || '',
    thumbnail_url: fallbackThumb,
    youtube_id: custom.youtube_id || '',
    youtube_url: custom.youtube_id ? `https://www.youtube.com/watch?v=${custom.youtube_id}` : '',
  };
}

export function ManualRoutineModal({
  isOpen,
  onClose,
  onRoutineSaved,
}: ManualRoutineModalProps) {
  const { user } = useAuth();
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  // Kept between tries, so trying again can't make a second routine.
  const [routineId, setRoutineId] = useState(() => `routine-${Date.now()}`);
  const [selectedDays, setSelectedDays] = useState<string[]>(['Monday']);
  const [focus, setFocus] = useState('Full Body');
  const [exercises, setExercises] = useState<RoutineExercise[]>([]);

  // Exercise Picker State
  const [showPicker, setShowPicker] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');

  // Custom exercises for this user
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([]);

  // Create-custom mini-form
  const [showCreateCustom, setShowCreateCustom] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customMuscle, setCustomMuscle] = useState('');
  const [customEquipment, setCustomEquipment] = useState('');

  useEffect(() => {
    if (isOpen) {
      DataService.getCustomExercises(user?.id).then(setCustomExercises);
    }
  }, [isOpen, user?.id]);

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

  const handleSelectFromCatalog = (catEx: typeof EXERCISE_CATALOG[0]) => {
    const newEx: RoutineExercise = {
      id: `ex-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      catalog_id: catEx.id,
      name: catEx.name,
      target_muscle: catEx.target_muscle,
      sets: catEx.default_sets,
      reps: catEx.default_reps,
      rest_seconds: 90,
      notes: catEx.equipment,
      thumbnail_url: catEx.thumbnail_url,
      youtube_id: catEx.youtube_id,
      youtube_url: `https://www.youtube.com/watch?v=${catEx.youtube_id}`,
    };
    setExercises([...exercises, newEx]);
    setShowPicker(false);
    setSearchQuery('');
    setActiveCategory('All');
  };

  const handleSelectCustomExercise = (custom: CustomExercise) => {
    setExercises([...exercises, customToRoutineExercise(custom)]);
    setShowPicker(false);
    setSearchQuery('');
  };

  /** Creates a new user-owned custom exercise and immediately adds it to the routine */
  const handleCreateAndAddCustom = async () => {
    if (!customName.trim()) return;

    const saved = await DataService.saveCustomExercise({
      user_id: user?.id || 'demo-user-001',
      name: customName.trim(),
      primary_muscles: customMuscle ? [customMuscle] : undefined,
      equipment: customEquipment || undefined,
    });

    setCustomExercises((prev) => [saved, ...prev]);
    setExercises([...exercises, customToRoutineExercise(saved)]);

    // Reset form
    setCustomName('');
    setCustomMuscle('');
    setCustomEquipment('');
    setShowCreateCustom(false);
    setShowPicker(false);
    setSearchQuery('');
  };

  const handleRemoveExercise = (id: string) => {
    setExercises(exercises.filter((e) => e.id !== id));
  };

  const handleUpdateExercise = (id: string, field: keyof RoutineExercise, val: any) => {
    setExercises(
      exercises.map((e) => {
        if (e.id !== id) return e;
        if (field === 'youtube_url') {
          const ytId = extractYoutubeId(val);
          return { ...e, youtube_url: val, youtube_id: ytId };
        }
        return { ...e, [field]: val };
      })
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || exercises.length === 0 || saving) return;

    const routine: WorkoutRoutine = {
      id: routineId,
      user_id: user?.id || 'demo-user-001',
      title: title.trim(),
      days: selectedDays,
      focus,
      exercises,
      created_at: new Date().toISOString(),
    };

    setSaving(true);
    setSaveError('');
    try {
      await onRoutineSaved(routine);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'This routine wasn’t saved. Try again.');
      return;
    } finally {
      setSaving(false);
    }
    // Reset form
    setRoutineId(`routine-${Date.now()}`);
    setTitle('');
    setSelectedDays(['Monday']);
    setFocus('Full Body');
    setExercises([]);
    onClose();
  };

  // Catalog search results
  const filteredCatalog = searchExercises(searchQuery, activeCategory);
  // Custom exercise search
  const filteredCustom = customExercises.filter((c) =>
    !searchQuery.trim() || c.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <>
    {/* Same placement as the shared bottom sheet: above the nav, below the status bar. */}
    <div
      className="fixed inset-x-0 top-0 z-[45] bg-black/40 flex items-end justify-center animate-fadeIn"
      style={{ bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))' }}
    >
      <div className="w-full max-w-lg bg-card border-t border-x border-line/60 rounded-t-[20px] p-5 animate-slideUp max-h-[var(--sheet-max-h)] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-2 shrink-0">
          <div>
            <h3 className="text-lg font-bold text-fg tracking-tight">New routine</h3>
            <p className="text-xs text-muted">Pick your days and exercises</p>
          </div>

          <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg shrink-0 transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSave} className="flex-1 overflow-y-auto pt-3 space-y-5 -mx-5 px-5">
          {/* Title Input */}
          <label className="block">
            <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Routine name</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Leg Day"
              className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
            />
          </label>

          {/* Days selector */}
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

          {/* Focus Selector */}
          <label className="block">
            <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Focus</span>
            <select
              value={focus}
              onChange={(e) => setFocus(e.target.value)}
              className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
            >
              <option value="Upper Body">Upper Body</option>
              <option value="Abs &amp; Core">Abs &amp; Core</option>
              <option value="Lower Body / Legs">Lower Body / Legs</option>
              <option value="Push (Chest &amp; Shoulders)">Push (Chest &amp; Shoulders)</option>
              <option value="Pull (Back &amp; Biceps)">Pull (Back &amp; Biceps)</option>
              <option value="Full Body">Full Body</option>
              <option value="Cardio &amp; HIIT">Cardio &amp; HIIT</option>
            </select>
          </label>

          {/* Exercises Section */}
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
              <div
                onClick={() => setShowPicker(true)}
                className="p-6 rounded-2xl bg-elevated text-center cursor-pointer"
              >
                <Dumbbell className="w-6 h-6 text-muted mx-auto" />
                <p className="mt-2 text-sm font-semibold text-fg">No exercises yet</p>
                <p className="text-xs text-muted mt-0.5">
                  Tap to choose from the library or create your own.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {exercises.map((ex) => (
                  <div key={ex.id} className="p-3 rounded-2xl bg-elevated space-y-3">
                    <div className="flex items-center gap-3">
                      <ExerciseThumbnail exercise={ex} aspectRatio="1/1" className="w-12 h-12" quality="mq" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-fg leading-snug line-clamp-2">{ex.name}</p>
                        <span className="text-xs text-muted">{ex.target_muscle}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveExercise(ex.id)}
                        aria-label={`Remove ${ex.name}`}
                        className="w-10 h-10 -mr-1 rounded-full flex items-center justify-center text-muted hover:text-red-ink transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Sets / Reps / Rest */}
                    <div className="grid grid-cols-3 gap-2">
                      <label className="block min-w-0">
                        <span className="block text-[11px] font-semibold text-muted mb-1">Sets</span>
                        <input
                          type="number"
                          min={1}
                          max={20}
                          value={ex.sets}
                          onChange={(e) =>
                            handleUpdateExercise(ex.id, 'sets', parseInt(e.target.value, 10) || 1)
                          }
                          className="w-full h-11 px-1 rounded-[12px] bg-card border border-line/60 text-fg text-base font-semibold text-center tabular-nums placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
                        />
                      </label>
                      <label className="block min-w-0">
                        <span className="block text-[11px] font-semibold text-muted mb-1">Reps or time</span>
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
                          onChange={(e) =>
                            handleUpdateExercise(
                              ex.id,
                              'rest_seconds',
                              parseInt(e.target.value, 10) || 0
                            )
                          }
                          className="w-full h-11 px-1 rounded-[12px] bg-card border border-line/60 text-fg text-base font-semibold text-center tabular-nums placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="sticky bottom-0 -mx-5 px-5 pt-3 bg-card border-t border-line/60">
            {saveError && (
              <p role="alert" className="mb-3 p-3.5 rounded-2xl bg-danger/20 text-red-ink text-[13px] font-medium">
                {saveError}
              </p>
            )}
            <button
              type="submit"
              disabled={!title.trim() || exercises.length === 0 || saving}
              className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
            >
              {saving ? 'Saving…' : saveError ? 'Try again' : 'Save routine'}
            </button>
          </div>
        </form>
      </div>
    </div>

    {/* ── Exercise Picker Drawer ── */}
    {showPicker && (
      <div
        className="fixed inset-x-0 top-0 z-[46] bg-black/40 flex items-end justify-center animate-fadeIn"
        style={{ bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="w-full max-w-lg bg-card border-t border-x border-line/60 rounded-t-[20px] p-5 max-h-[var(--sheet-max-h)] flex flex-col animate-slideUp">
          <div className="flex items-center justify-between gap-3 shrink-0">
            <h4 className="text-lg font-bold text-fg tracking-tight">Add exercise</h4>
            <button
              type="button"
              onClick={() => { setShowPicker(false); setShowCreateCustom(false); }}
              aria-label="Close"
              className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg shrink-0 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Search */}
          <div className="py-3 space-y-3 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 text-subtle absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search exercises"
                aria-label="Search exercises"
                className="w-full h-12 pl-11 pr-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base placeholder:text-subtle focus:outline-none focus:border-accent"
                autoFocus
              />
            </div>

            {/* Category Chips */}
            <div className="flex items-center gap-2 overflow-x-auto -mx-5 px-5 [scrollbar-width:none]">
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
          </div>

          {/* Exercise Results */}
          <div className="flex-1 overflow-y-auto space-y-1">
            {/* User's custom exercises */}
            {filteredCustom.length > 0 && (
              <div>
                <p className="text-sm font-bold text-fg px-2 py-2">
                  Your exercises
                </p>
                {filteredCustom.map((custom) => (
                  <div
                    key={custom.id}
                    onClick={() => handleSelectCustomExercise(custom)}
                    className="flex items-center justify-between gap-3 cursor-pointer group hover:bg-elevated/50 rounded-xl px-2 py-2.5 transition-colors"
                  >
                    <div className="flex items-center gap-3 overflow-hidden">
                      <ExerciseThumbnail
                        exercise={{
                          name: custom.name,
                          target_muscle: custom.primary_muscles?.[0] || 'Full Body',
                          primary_muscles: custom.primary_muscles,
                          equipment: custom.equipment,
                          thumbnail_url: custom.thumbnail_url,
                          youtube_id: custom.youtube_id,
                        }}
                        aspectRatio="1/1"
                        className="w-14 h-14"
                        rounded="rounded-xl"
                        quality="mq"
                      />
                      <div className="truncate">
                        <p className="text-sm font-semibold text-fg truncate">
                          {custom.name}
                        </p>
                        <p className="text-xs text-muted mt-0.5 truncate">
                          {custom.primary_muscles?.[0] || 'Custom'} · {custom.equipment || 'No equipment specified'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="h-9 px-3.5 rounded-full bg-accent/20 text-green-ink text-xs font-bold shrink-0 cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Global catalog */}
            {filteredCatalog.length > 0 && (
              <div>
                {filteredCustom.length > 0 && (
                  <p className="text-sm font-bold text-fg px-2 pt-4 pb-2">
                    Library
                  </p>
                )}
                <div className="divide-y divide-line/60">
                  {filteredCatalog.map((catEx) => (
                    <div
                      key={catEx.id}
                      onClick={() => handleSelectFromCatalog(catEx)}
                      className="px-2 py-2.5 flex items-center justify-between gap-3 cursor-pointer group hover:bg-elevated/50 transition-colors"
                    >
                      <div className="flex items-center gap-3 overflow-hidden">
                        <ExerciseThumbnail
                          exercise={catEx}
                          aspectRatio="1/1"
                          className="w-14 h-14"
                          rounded="rounded-xl"
                          quality="mq"
                        />
                        <div className="truncate">
                          <p className="text-sm font-semibold text-fg truncate">
                            {catEx.name}
                          </p>
                          <p className="text-xs text-muted mt-0.5 truncate">
                            {catEx.target_muscle} · {catEx.equipment}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        className="h-9 px-3.5 rounded-full bg-accent/20 text-green-ink text-xs font-bold shrink-0 cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Create Custom Exercise */}
            {!showCreateCustom ? (
              <div className="pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreateCustom(true)}
                  className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-sm font-semibold text-left text-fg cursor-pointer flex items-center justify-between transition-colors"
                >
                  <span>
                    {searchQuery.trim()
                      ? `Create custom "${searchQuery}"`
                      : 'Create a custom exercise'}
                  </span>
                  <Plus className="w-4 h-4 text-green-ink shrink-0" />
                </button>
              </div>
            ) : (
              <div className="mt-3 p-4 space-y-2.5 rounded-2xl bg-elevated">
                <p className="text-sm font-bold text-fg">New exercise</p>
                <input
                  type="text"
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  placeholder="Exercise name *"
                  className="w-full h-11 px-3.5 text-base rounded-[12px] bg-card border border-line/60 text-fg placeholder:text-subtle focus:outline-none focus:border-accent"
                  autoFocus
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={customMuscle}
                    onChange={(e) => setCustomMuscle(e.target.value)}
                    placeholder="Primary muscle"
                    className="w-full min-w-0 h-11 px-3.5 text-base rounded-[12px] bg-card border border-line/60 text-fg placeholder:text-subtle focus:outline-none focus:border-accent"
                  />
                  <input
                    type="text"
                    value={customEquipment}
                    onChange={(e) => setCustomEquipment(e.target.value)}
                    placeholder="Equipment"
                    className="w-full min-w-0 h-11 px-3.5 text-base rounded-[12px] bg-card border border-line/60 text-fg placeholder:text-subtle focus:outline-none focus:border-accent"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCreateAndAddCustom}
                    disabled={!customName.trim()}
                    className="flex-1 h-11 rounded-[12px] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent text-sm font-bold cursor-pointer"
                  >
                    Create and add
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreateCustom(false)}
                    className="h-11 px-4 rounded-[12px] bg-card text-fg text-sm font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                <p className="text-xs text-muted">
                  Only you can see this exercise.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    )}
    </>
  );
}
