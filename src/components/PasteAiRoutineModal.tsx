'use client';

import React, { useState } from 'react';
import {
  X,
  Wand2,
  Check,
  ArrowRight,
  Play,
  AlertCircle,
  Pencil,
  ChevronUp,
  ChevronDown,
  Trash2,
  Search,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import { WorkoutRoutine, RoutineExercise } from '@/types/routine';
import { useAuth } from '@/lib/auth-context';
import { ExerciseThumbnail } from './ExerciseThumbnail';
import { EXERCISE_CATALOG, searchExercises } from '@/lib/exercise-catalog';
import { NuviaBottomSheet } from './NuviaBottomSheet';

interface PasteAiRoutineModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Throws a message for the user when they couldn't be saved. */
  onRoutinesSaved: (routines: WorkoutRoutine[]) => Promise<void> | void;
  triggerRef?: React.RefObject<HTMLElement | null>;
}

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const SAMPLE_AI_ROUTINE = `Monday & Wednesday - Upper Body (Push-up Board + Dumbbells)
• Push-ups (Blue/Chest position) - 4x10-12
• Push-ups (Yellow/Back position) - 4x10-12
• Dumbbell shoulder press - 3x10-12
• Push-ups (Red/Shoulder position) - 3x10-12
• Dumbbell bicep curls - 3x12
• Push-ups (Green/Triceps position) - 3x12
• Dumbbell lateral raises - 3x15

Tuesday & Friday - Abs (done first)
• Hanging knee raises or lying leg raises - 4x12-15
• Weighted crunches (hold dumbbell) - 4x15
• Russian twists (with dumbbell) - 4x15 per side
• Bicycle crunches - 3x20
• Plank - 3x40-60 sec
• Side plank - 3x25-35 sec per side
• Mountain climbers - 3x20 per side`;

export function PasteAiRoutineModal({
  isOpen,
  onClose,
  onRoutinesSaved,
  triggerRef,
}: PasteAiRoutineModalProps) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [parsedPreview, setParsedPreview] = useState<WorkoutRoutine[] | null>(null);
  const [unmatchedExercises, setUnmatchedExercises] = useState<string[]>([]);

  // Replacement picker for a specific routine & exercise
  const [editingExerciseTarget, setEditingExerciseTarget] = useState<{
    routineIndex: number;
    exerciseId: string;
  } | null>(null);
  const [catalogSearch, setCatalogSearch] = useState('');

  if (!isOpen) return null;

  const handlePasteSample = () => {
    setText(SAMPLE_AI_ROUTINE);
    setErrorMsg('');
    setParsedPreview(null);
  };

  const handleClear = () => {
    setText('');
    setErrorMsg('');
    setParsedPreview(null);
  };

  const handleParse = async () => {
    if (!text.trim()) {
      setErrorMsg('Please paste your exercise routine text first.');
      return;
    }

    setLoading(true);
    setErrorMsg('');

    try {
      const res = await fetch('/api/ai/parse-routine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          userId: user?.id,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to parse routine.');
      }

      setParsedPreview(json.routines);
      setUnmatchedExercises(json.unmatched_exercises || []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Error analyzing routine. Please check format.');
    } finally {
      setLoading(false);
    }
  };

  // Review & Correction Handlers
  const handleToggleDay = (rIdx: number, day: string) => {
    if (!parsedPreview) return;
    const next = [...parsedPreview];
    const routine = { ...next[rIdx] };
    const currentDays = routine.days.filter((d) => d !== 'Any Day');

    if (currentDays.includes(day)) {
      routine.days = currentDays.filter((d) => d !== day);
    } else {
      routine.days = [...currentDays, day];
    }
    next[rIdx] = routine;
    setParsedPreview(next);
  };

  const handleUpdateExerciseSets = (rIdx: number, exId: string, delta: number) => {
    if (!parsedPreview) return;
    const next = [...parsedPreview];
    const routine = { ...next[rIdx] };
    routine.exercises = routine.exercises.map((e) =>
      e.id === exId ? { ...e, sets: Math.max(1, (Number(e.sets) || 3) + delta) } : e
    );
    next[rIdx] = routine;
    setParsedPreview(next);
  };

  const handleUpdateExerciseReps = (rIdx: number, exId: string, reps: string) => {
    if (!parsedPreview) return;
    const next = [...parsedPreview];
    const routine = { ...next[rIdx] };
    routine.exercises = routine.exercises.map((e) =>
      e.id === exId ? { ...e, reps } : e
    );
    next[rIdx] = routine;
    setParsedPreview(next);
  };

  const handleMoveExercise = (rIdx: number, eIdx: number, direction: 'up' | 'down') => {
    if (!parsedPreview) return;
    const next = [...parsedPreview];
    const routine = { ...next[rIdx] };
    const list = [...routine.exercises];
    const targetIdx = direction === 'up' ? eIdx - 1 : eIdx + 1;

    if (targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(eIdx, 1);
    list.splice(targetIdx, 0, moved);

    routine.exercises = list.map((e, idx) => ({ ...e, order_in_routine: idx }));
    next[rIdx] = routine;
    setParsedPreview(next);
  };

  const handleRemoveExercise = (rIdx: number, exId: string) => {
    if (!parsedPreview) return;
    const next = [...parsedPreview];
    const routine = { ...next[rIdx] };
    routine.exercises = routine.exercises.filter((e) => e.id !== exId);
    next[rIdx] = routine;
    setParsedPreview(next);
  };

  const handleReplaceExerciseWithCatalog = (catEx: typeof EXERCISE_CATALOG[0]) => {
    if (!parsedPreview || !editingExerciseTarget) return;
    const { routineIndex, exerciseId } = editingExerciseTarget;

    const next = [...parsedPreview];
    const routine = { ...next[routineIndex] };

    routine.exercises = routine.exercises.map((e) => {
      if (e.id !== exerciseId) return e;
      return {
        ...e,
        catalog_id: catEx.id,
        name: catEx.name,
        target_muscle: catEx.target_muscle,
        thumbnail_url: catEx.thumbnail_url,
        youtube_id: catEx.youtube_id,
        youtube_url: `https://www.youtube.com/watch?v=${catEx.youtube_id}`,
      };
    });

    next[routineIndex] = routine;
    setParsedPreview(next);
    setEditingExerciseTarget(null);
    setCatalogSearch('');
  };

  const handleConfirmSave = async () => {
    if (!parsedPreview || parsedPreview.length === 0 || loading) return;

    // Ensure all routines have at least one day and current user ID
    const validated = parsedPreview.map((r) => ({
      ...r,
      user_id: user?.id || r.user_id || 'demo-user-001',
      days: r.days && r.days.length > 0 && !r.days.includes('Any Day') ? r.days : ['Monday', 'Wednesday', 'Friday'],
    }));

    setLoading(true);
    setErrorMsg('');
    try {
      await onRoutinesSaved(validated);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'These routines weren’t saved. Try again.');
      return;
    } finally {
      setLoading(false);
    }
    onClose();
    setText('');
    setParsedPreview(null);
    setUnmatchedExercises([]);
  };

  const catalogSearchResults = searchExercises(catalogSearch, 'All');

  return (
    <NuviaBottomSheet
      isOpen={isOpen}
      onClose={onClose}
      triggerRef={triggerRef}
      variant="full"
      ariaLabel="Import routine from AI"
      title={
        <h3 className="text-lg font-bold text-fg tracking-tight flex items-center gap-2">
          Import from AI
        </h3>
      }
      subtitle={
        parsedPreview
          ? 'Check everything before you save'
          : 'Paste a routine from ChatGPT, Claude or your coach'
      }
    >
      <div className="space-y-4">
        {errorMsg && (
          <div className="p-3.5 rounded-2xl bg-danger/20 text-red-ink text-[13px] font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {!parsedPreview ? (
          /* STEP 1: Paste Raw AI Text */
          <>
            <div>
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="ai-routine-text" className="text-[13px] font-semibold text-fg-soft">
                  Routine text
                </label>
                <div className="flex items-center gap-4">
                  {text.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={handleClear}
                      className="h-10 text-[13px] text-muted hover:text-red-ink flex items-center gap-1 font-semibold transition-colors cursor-pointer"
                      title="Clear textarea"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Clear</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handlePasteSample}
                    className="h-10 text-[13px] text-blue-ink flex items-center gap-1 font-semibold cursor-pointer"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>Use example</span>
                  </button>
                </div>
              </div>

              <textarea
                id="ai-routine-text"
                rows={9}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="Paste your workout split here...&#10;&#10;Tap 'Use example' above to see the recommended format."
                className="mt-1 w-full p-4 text-base rounded-2xl bg-elevated border border-transparent text-fg placeholder:text-subtle focus:outline-none focus:border-accent leading-relaxed resize-none"
              />
            </div>

            <div className="p-4 rounded-2xl bg-elevated space-y-2.5 text-[13px] text-fg-soft leading-snug">
              <p className="text-sm font-bold text-fg">What Nuvia does with it</p>
              {[
                'Finds each routine, its days and its exercises',
                'Matches exercises to the library, with photos and videos',
                'Lets you change sets, reps and days before saving',
              ].map((line) => (
                <p key={line} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-blue-ink shrink-0 mt-px" />
                  {line}
                </p>
              ))}
            </div>

            <button
              type="button"
              disabled={loading || !text.trim()}
              onClick={handleParse}
              className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-on-accent border-t-transparent rounded-full animate-spin" />
                  <span>Building your routine…</span>
                </>
              ) : (
                <>
                  <span>Read my routine</span>
                </>
              )}
            </button>
          </>
        ) : (
          /* STEP 2: Interactive Review & Verification Screen */
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-fg flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-activity-ink" />
                <span>
                  {parsedPreview.length} {parsedPreview.length === 1 ? 'routine' : 'routines'} found
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setParsedPreview(null);
                  setUnmatchedExercises([]);
                }}
                className="h-10 text-[13px] font-semibold text-green-ink cursor-pointer"
              >
                Edit text
              </button>
            </div>

            {unmatchedExercises.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-warn/20 text-[13px] text-fg-soft flex items-start gap-2.5 leading-relaxed">
                <AlertCircle className="w-4 h-4 text-orange-ink shrink-0 mt-0.5" />
                <p>
                  <strong className="font-semibold text-fg">
                    {unmatchedExercises.length} {unmatchedExercises.length === 1 ? 'exercise needs' : 'exercises need'} a check.
                  </strong>{' '}
                  Tap the pencil to pick the exact match from the library.
                </p>
              </div>
            )}

            {/* List of routines to review */}
            <div className="space-y-4">
              {parsedPreview.map((routine, rIdx) => {
                const hasDays = routine.days.some((d) => d !== 'Any Day');

                return (
                  <div
                    key={routine.id || rIdx}
                    className="p-4 rounded-[var(--radius-card)] bg-card border border-line/60 space-y-4"
                  >
                    {/* Title & Focus */}
                    <div>
                      <h4 className="text-base font-bold text-fg leading-snug">{routine.title}</h4>
                      <span className="text-xs text-muted font-medium">{routine.focus}</span>
                    </div>

                    {/* Training Day Toggle Pills */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[13px] font-semibold text-fg-soft">Training days</span>
                        {!hasDays && (
                          <span className="text-xs text-orange-ink font-semibold">Pick at least 1</span>
                        )}
                      </div>

                      <div className="grid grid-cols-7 gap-1">
                        {DAYS_OF_WEEK.map((day) => {
                          const isSelected = routine.days.includes(day);
                          return (
                            <button
                              key={day}
                              type="button"
                              onClick={() => handleToggleDay(rIdx, day)}
                              aria-pressed={isSelected}
                              className={`h-10 rounded-[12px] text-xs font-semibold transition-colors cursor-pointer ${
                                isSelected ? 'bg-accent text-on-accent' : 'bg-elevated text-fg-soft hover:text-fg'
                              }`}
                            >
                              {day.slice(0, 3)}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Exercises in Routine */}
                    <div>
                      <span className="text-[13px] font-semibold text-fg-soft">
                        {routine.exercises.length} exercises
                      </span>

                      <div className="mt-1.5 space-y-2">
                        {routine.exercises.map((ex, eIdx) => {
                          const isExact = Boolean(ex.catalog_id);

                          return (
                            <div key={ex.id || eIdx} className="p-3 rounded-2xl bg-elevated space-y-2.5">
                              <div className="flex items-center gap-3">
                                <ExerciseThumbnail exercise={ex} aspectRatio="1/1" className="w-11 h-11" />

                                <div className="min-w-0 flex-1">
                                  <p className="font-semibold text-fg text-sm leading-snug line-clamp-2">{ex.name}</p>
                                  <p className={`text-xs mt-0.5 ${isExact ? 'text-muted' : 'text-orange-ink font-semibold'}`}>
                                    {isExact ? ex.target_muscle : 'Check this match'}
                                  </p>
                                </div>

                                {/* Order steppers */}
                                <div className="flex shrink-0 -mr-1">
                                  <button
                                    type="button"
                                    disabled={eIdx === 0}
                                    onClick={() => handleMoveExercise(rIdx, eIdx, 'up')}
                                    aria-label={`Move ${ex.name} up`}
                                    className="w-8 h-10 disabled:opacity-30 flex items-center justify-center text-muted hover:text-fg cursor-pointer"
                                  >
                                    <ChevronUp className="w-4 h-4" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={eIdx === routine.exercises.length - 1}
                                    onClick={() => handleMoveExercise(rIdx, eIdx, 'down')}
                                    aria-label={`Move ${ex.name} down`}
                                    className="w-8 h-10 disabled:opacity-30 flex items-center justify-center text-muted hover:text-fg cursor-pointer"
                                  >
                                    <ChevronDown className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>

                              {/* Sets & Reps quick inline controls */}
                              <div className="flex items-center gap-2">
                                <div className="flex items-center bg-card rounded-[12px]">
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateExerciseSets(rIdx, ex.id, -1)}
                                    aria-label="One set less"
                                    className="w-9 h-10 flex items-center justify-center text-muted hover:text-fg cursor-pointer"
                                  >
                                    −
                                  </button>
                                  <span className="text-xs font-bold text-fg tabular-nums whitespace-nowrap">{ex.sets} sets</span>
                                  <button
                                    type="button"
                                    onClick={() => handleUpdateExerciseSets(rIdx, ex.id, 1)}
                                    aria-label="One set more"
                                    className="w-9 h-10 flex items-center justify-center text-muted hover:text-fg cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>

                                <input
                                  type="text"
                                  value={ex.reps}
                                  onChange={(e) => handleUpdateExerciseReps(rIdx, ex.id, e.target.value)}
                                  aria-label={`Reps for ${ex.name}`}
                                  className="min-w-0 flex-1 h-10 px-1 bg-card text-center text-sm font-semibold text-fg rounded-[12px] border border-transparent focus:outline-none focus:border-accent"
                                />

                                {/* Replace from catalog */}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingExerciseTarget({ routineIndex: rIdx, exerciseId: ex.id })
                                  }
                                  className={`w-9 h-10 rounded-[12px] flex items-center justify-center shrink-0 cursor-pointer ${
                                    isExact ? 'text-muted hover:text-fg' : 'bg-warn/30 text-orange-ink'
                                  }`}
                                  title="Swap with catalog match"
                                  aria-label={`Swap ${ex.name}`}
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleRemoveExercise(rIdx, ex.id)}
                                  className="w-9 h-10 -mr-1 rounded-[12px] flex items-center justify-center shrink-0 text-muted hover:text-red-ink cursor-pointer"
                                  title="Remove movement"
                                  aria-label={`Remove ${ex.name}`}
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Confirm & Save Actions */}
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setParsedPreview(null)} className="h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm transition-colors cursor-pointer px-5">
                Back
              </button>

              <button type="button" onClick={handleConfirmSave} disabled={loading} className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer">
                <Check className="w-4 h-4 stroke-[2.5]" />
                <span>{loading ? 'Saving…' : 'Save to my routines'}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* MODAL OVERLAY: Swap uncertain AI exercise with catalog match */}
      {editingExerciseTarget && (
        <div className="fixed inset-0 z-60 bg-card p-5 flex flex-col gap-3 animate-fadeIn">
          <div className="flex items-center justify-between gap-3 shrink-0">
            <h4 className="text-lg font-bold text-fg tracking-tight">Pick the right exercise</h4>
            <button type="button" onClick={() => setEditingExerciseTarget(null)} aria-label="Close" className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg shrink-0 transition-colors cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="relative shrink-0">
            <Search className="w-4 h-4 text-subtle absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={catalogSearch}
              onChange={(e) => setCatalogSearch(e.target.value)}
              placeholder="Search exercises"
              aria-label="Search exercises"
              className="w-full h-12 pl-11 pr-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base placeholder:text-subtle focus:outline-none focus:border-accent"
            />
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto -mx-2.5 divide-y divide-line/60">
            {catalogSearchResults.map((catEx) => (
              <button
                key={catEx.id}
                type="button"
                onClick={() => handleReplaceExerciseWithCatalog(catEx)}
                className="w-full p-2.5 flex items-center gap-3 text-left hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer"
              >
                <span className="w-14 h-14 rounded-xl overflow-hidden bg-elevated shrink-0">
                  <img src={catEx.thumbnail_url} alt={catEx.name} className="w-full h-full object-cover" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-fg leading-snug line-clamp-2">{catEx.name}</span>
                  <span className="block text-xs text-muted mt-0.5">{catEx.target_muscle}</span>
                </span>
                <span className="w-6 h-6 shrink-0 flex items-center justify-center text-muted" aria-hidden="true">
                  <Check className="w-4 h-4" />
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </NuviaBottomSheet>
  );
}
