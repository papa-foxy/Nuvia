'use client';

import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  Bike,
  Dumbbell,
  Feather,
  Flame,
  Flower2,
  Footprints,
  Timer,
  Waves,
  X,
  type LucideIcon,
} from 'lucide-react';
import { AiService, ExerciseAnalysisResult } from '@/lib/ai-service';
import { useAuth } from '@/lib/auth-context';
import { IntensityLevel, EntrySource } from '@/types/database';
import { FitnessContextService } from '@/lib/fitness-context-service';
import {
  NaturalLanguageLoggingContext,
  ContextualSuggestion,
} from '@/types/natural-language';

import { SegmentedControl } from '@/components/ui';
import { ActivityScreenshotTab } from './ActivityScreenshotTab';

const ACTIVITIES: { type: string; icon: LucideIcon }[] = [
  { type: 'Running', icon: Timer },
  { type: 'Strength Training', icon: Dumbbell },
  { type: 'Cycling', icon: Bike },
  { type: 'Walking', icon: Footprints },
  { type: 'HIIT', icon: Flame },
  { type: 'Badminton', icon: Feather },
  { type: 'Swimming', icon: Waves },
  { type: 'Yoga', icon: Flower2 },
];

interface AddExerciseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveExercise: (exerciseData: any) => Promise<void>;
  prefilledExercisePrompt?: string;
  initialParsedResult?: ExerciseAnalysisResult | null;
  initialContextBadge?: string;
  initialContextNote?: string;
}

export function AddExerciseModal({
  isOpen,
  onClose,
  onSaveExercise,
  prefilledExercisePrompt,
  initialParsedResult,
  initialContextBadge,
  initialContextNote,
}: AddExerciseModalProps) {
  const { user, profile } = useAuth();
  const [activeTab, setActiveTab] = useState<'manual' | 'ai' | 'screenshot'>(
    prefilledExercisePrompt || initialParsedResult ? 'ai' : 'manual'
  );

  // Manual mode state
  const [exerciseType, setExerciseType] = useState('Running');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [intensity, setIntensity] = useState<IntensityLevel>('moderate');
  const [distanceKm, setDistanceKm] = useState('');

  // AI Prompt state
  const [textPrompt, setTextPrompt] = useState(prefilledExercisePrompt || '');

  // Result state
  const [isParsing, setIsParsing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [parsedResult, setParsedResult] = useState<ExerciseAnalysisResult | null>(
    initialParsedResult || null
  );
  const [contextBadge, setContextBadge] = useState<string | undefined>(initialContextBadge);
  const [contextNote, setContextNote] = useState<string | undefined>(initialContextNote);
  const [nlContext, setNlContext] = useState<NaturalLanguageLoggingContext | null>(null);
  const [suggestions, setSuggestions] = useState<ContextualSuggestion[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initialParsedResult) {
      setParsedResult(initialParsedResult);
      setActiveTab('ai');
    }
    if (prefilledExercisePrompt) {
      setTextPrompt(prefilledExercisePrompt);
      setActiveTab('ai');
    }
    if (initialContextBadge) setContextBadge(initialContextBadge);
    if (initialContextNote) setContextNote(initialContextNote);
  }, [initialParsedResult, prefilledExercisePrompt, initialContextBadge, initialContextNote]);

  useEffect(() => {
    if (isOpen) {
      FitnessContextService.getNaturalLanguageLoggingContext(user?.id)
        .then((ctx) => {
          setNlContext(ctx);
          const sug = FitnessContextService.generateContextualSuggestions(ctx);
          setSuggestions(
            sug.filter((s) => s.type === 'activity' || s.type === 'workout')
          );
        })
        .catch(console.warn);
    }
  }, [isOpen, user?.id]);

  // Restore draft when modal opens
  useEffect(() => {
    if (isOpen) {
      try {
        const raw = localStorage.getItem('nuvia_exercise_modal_draft');
        if (raw) {
          const draft = JSON.parse(raw);
          if (draft.activeTab) setActiveTab(draft.activeTab);
          if (draft.textPrompt) setTextPrompt(draft.textPrompt);
          if (draft.exerciseType) setExerciseType(draft.exerciseType);
          if (draft.durationMinutes) setDurationMinutes(draft.durationMinutes);
          if (draft.intensity) setIntensity(draft.intensity);
          if (draft.distanceKm) setDistanceKm(draft.distanceKm);
        }
      } catch {
        // ignore
      }
    }
  }, [isOpen]);

  // Persist draft to localStorage on edit
  useEffect(() => {
    if (isOpen) {
      try {
        localStorage.setItem(
          'nuvia_exercise_modal_draft',
          JSON.stringify({
            activeTab,
            textPrompt,
            exerciseType,
            durationMinutes,
            intensity,
            distanceKm,
          })
        );
      } catch {
        // ignore
      }
    }
  }, [isOpen, activeTab, textPrompt, exerciseType, durationMinutes, intensity, distanceKm]);

  if (!isOpen) return null;

  const handleParse = async () => {
    setErrorMsg('');
    setIsParsing(true);

    try {
      if (activeTab === 'ai') {
        const parsed = await AiService.parseNaturalInput({
          text: textPrompt.trim(),
          context: nlContext || undefined,
        });

        if (parsed.activity_data) {
          setParsedResult({
            exercise_type: parsed.activity_data.exercise_type,
            duration_minutes: parsed.activity_data.duration_minutes,
            intensity: parsed.activity_data.intensity,
            distance_km: parsed.activity_data.distance_km,
            calories_burned: parsed.activity_data.calories_burned,
            confidence: parsed.confidence,
            ai_tip: parsed.activity_data.ai_tip || 'Consistent training fuels steady progress.',
          });
          if (parsed.context_match?.badge_label) {
            setContextBadge(parsed.context_match.badge_label);
            setContextNote(parsed.context_match.note || undefined);
          }
          return;
        }
      }

      const res = await AiService.parseExercise({
        textPrompt: activeTab === 'ai' ? textPrompt.trim() : undefined,
        userWeightKg: profile?.weight_kg || 70,
        manualData:
          activeTab === 'manual'
            ? {
                exercise_type: exerciseType,
                duration_minutes: Number(durationMinutes) || 30,
                intensity,
                distance_km: distanceKm ? Number(distanceKm) : null,
              }
            : undefined,
      });

      setParsedResult(res);
    } catch (err: any) {
      setErrorMsg(err.message || "We couldn't analyze this exercise right now.");
    } finally {
      setIsParsing(false);
    }
  };

  const handleSaveToLog = async () => {
    if (!parsedResult) return;
    setSaving(true);
    await onSaveExercise({
      exercise_type: parsedResult.exercise_type,
      duration_minutes: parsedResult.duration_minutes,
      intensity: parsedResult.intensity,
      distance_km: parsedResult.distance_km,
      calories_burned: parsedResult.calories_burned,
      source: (activeTab === 'ai' ? 'text' : 'manual') as EntrySource,
      description: textPrompt || `${parsedResult.exercise_type} (${parsedResult.duration_minutes}m)`,
      confidence: parsedResult.confidence,
      ai_analysis: parsedResult,
    });
    setSaving(false);
    try {
      localStorage.removeItem('nuvia_exercise_modal_draft');
    } catch {
      // ignore
    }
    setTextPrompt('');
    setParsedResult(null);
    onClose();
  };

  return (
    <>
      {/* Backdrop: bounded above bottom navigation */}
      <div
        className="fixed md:absolute top-0 left-0 right-0 z-40 bg-black/40 transition-opacity"
        style={{
          bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))',
        }}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Sheet / Modal Container: sits above backdrop (z-45) directly on top of nav */}
      <div
        className="fixed md:absolute left-0 right-0 z-45 flex items-end justify-center p-0 pointer-events-none"
        style={{
          bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))',
        }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto w-full max-w-md bg-card border-t border-x border-b-0 border-line/60 rounded-t-[20px] rounded-b-none max-h-[var(--sheet-max-h)] flex flex-col overflow-hidden animate-slideUp"
        >
        {/* Header */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-fg tracking-tight leading-snug">Log activity</h3>
            <p className="text-xs text-muted">
              {activeTab === 'screenshot' ? 'Nuvia reads the details for you' : 'Nuvia estimates the calories burned'}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 shrink-0 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pb-1 shrink-0">
          <SegmentedControl
            ariaLabel="How to log this activity"
            options={[
              { value: 'manual', label: 'Pick activity' },
              { value: 'ai', label: 'Describe it' },
              { value: 'screenshot', label: 'Screenshot' },
            ]}
            value={activeTab}
            onChange={(tab) => {
              setActiveTab(tab);
              setParsedResult(null);
              setErrorMsg('');
            }}
          />
        </div>

        {activeTab === 'screenshot' ? (
          <ActivityScreenshotTab
            userId={user?.id}
            weightKg={Number(profile?.weight_kg) || 70}
            onSaveExercise={onSaveExercise}
            onDone={onClose}
          />
        ) : (
        <>
        {/* Content */}
        <div className="px-5 py-4 overflow-y-auto overscroll-contain space-y-5">
          {activeTab === 'manual' && (
            <div className="space-y-5">
              <div role="group" aria-labelledby="add-exercise-type">
                <p id="add-exercise-type" className="text-sm font-bold text-fg mb-2">
                  Activity
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {ACTIVITIES.map(({ type, icon: Icon }) => {
                    const active = exerciseType === type;
                    return (
                      <button
                        key={type}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setExerciseType(type)}
                        className={`min-h-[52px] p-2 rounded-2xl text-[13px] leading-tight text-left border transition-colors flex items-center gap-2.5 cursor-pointer ${
                          active
                            ? 'bg-activity/20 border-activity text-fg font-bold'
                            : 'bg-surface border-line/60 text-fg-soft font-semibold hover:bg-elevated/60'
                        }`}
                      >
                        <span
                          className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${
                            active ? 'bg-activity text-on-accent' : 'bg-elevated text-muted'
                          }`}
                          aria-hidden="true"
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <span className="min-w-0">{type}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label htmlFor="add-exercise-duration" className="block text-sm font-bold text-fg mb-2">
                    Minutes
                  </label>
                  <input
                    id="add-exercise-duration"
                    type="number"
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    placeholder="30"
                    className="w-full h-12 px-3.5 rounded-[var(--radius-control)] bg-elevated border border-transparent text-base font-semibold text-fg tabular-nums placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
                  />
                </div>

                <div className="min-w-0">
                  <label htmlFor="add-exercise-distance" className="block text-sm font-bold text-fg mb-2">
                    Distance <span className="font-medium text-muted">(km)</span>
                  </label>
                  <input
                    id="add-exercise-distance"
                    type="number"
                    step="0.1"
                    value={distanceKm}
                    onChange={(e) => setDistanceKm(e.target.value)}
                    placeholder="Optional"
                    className="w-full h-12 px-3.5 rounded-[var(--radius-control)] bg-elevated border border-transparent text-base font-semibold text-fg tabular-nums placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <p className="text-sm font-bold text-fg mb-2">Intensity</p>
                <SegmentedControl
                  ariaLabel="Intensity"
                  options={[
                    { value: 'low' as IntensityLevel, label: 'Low' },
                    { value: 'moderate' as IntensityLevel, label: 'Moderate' },
                    { value: 'high' as IntensityLevel, label: 'High' },
                  ]}
                  value={intensity}
                  onChange={setIntensity}
                />
              </div>
            </div>
          )}

          {activeTab === 'ai' && (
            <div className="space-y-3">
              <div>
                <label htmlFor="add-exercise-text" className="block text-sm font-bold text-fg mb-2">
                  What did you do?
                </label>
                <textarea
                  id="add-exercise-text"
                  rows={4}
                  value={textPrompt}
                  onChange={(e) => setTextPrompt(e.target.value)}
                  placeholder="e.g. ran 5 km in 30 minutes, or did my usual Saturday walk"
                  className="w-full p-3.5 rounded-2xl bg-elevated border border-transparent text-sm text-fg leading-relaxed placeholder:text-subtle focus:outline-none focus:border-accent resize-none"
                />
              </div>

              {suggestions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((preset, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setTextPrompt(preset.text)}
                      className="min-h-10 max-w-full px-3.5 py-2 rounded-2xl bg-surface hover:bg-elevated/60 text-xs font-semibold text-fg-soft border border-line transition-colors flex items-center gap-2 text-left cursor-pointer"
                    >
                      {preset.badge && (
                        <span className="shrink-0 text-xs text-blue-ink font-semibold">
                          {preset.badge}
                        </span>
                      )}
                      <span className="min-w-0 break-words">{preset.label}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <p role="alert" className="px-3.5 py-3 rounded-2xl bg-danger/20 text-[13px] font-medium text-red-ink flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="min-w-0 break-words">{errorMsg}</span>
            </p>
          )}

          {/* Parsed result */}
          {parsedResult && (
            <div className="rounded-[var(--radius-card)] bg-elevated p-4 space-y-3">
              {contextBadge && (
                <p className="flex items-start gap-1.5 text-xs text-blue-ink">
                  <span className="min-w-0">
                    <span className="font-bold">{contextBadge}</span>
                    {contextNote && <span className="text-fg-soft"> · {contextNote}</span>}
                  </span>
                </p>
              )}
              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <h4 className="text-base font-bold text-fg break-words">{parsedResult.exercise_type}</h4>
                  <p className="mt-0.5 text-xs text-fg-soft tabular-nums">
                    {parsedResult.duration_minutes} min
                    {parsedResult.distance_km ? ` · ${parsedResult.distance_km} km` : ''} ·{' '}
                    <span className="capitalize">{parsedResult.intensity}</span>
                  </p>
                </div>
                <p className="shrink-0 whitespace-nowrap">
                  <span className="text-[28px] leading-none font-extrabold tracking-tight text-fg tabular-nums">
                    ~{parsedResult.calories_burned}
                  </span>
                  <span className="text-xs font-semibold text-fg-soft ml-1">kcal</span>
                </p>
              </div>

              {parsedResult.ai_tip && (
                <p className="text-[13px] text-fg-soft leading-relaxed pt-3 border-t border-activity/40">
                  <span className="font-bold text-fg">Nuvia: </span>
                  {parsedResult.ai_tip}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-line/60 shrink-0">
          {!parsedResult ? (
            <button
              onClick={handleParse}
              disabled={isParsing}
              className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm transition active:scale-[0.98] cursor-pointer"
            >
              {isParsing ? 'Calculating…' : 'Calculate calories burned'}
            </button>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={() => setParsedResult(null)}
                className="h-12 px-5 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm transition active:scale-[0.98] cursor-pointer"
              >
                Edit
              </button>
              <button
                onClick={handleSaveToLog}
                disabled={saving}
                className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-60 text-on-accent font-bold text-sm transition active:scale-[0.98] cursor-pointer"
              >
                {saving ? 'Saving…' : 'Save activity'}
              </button>
            </div>
          )}
        </div>
        </>
        )}
        </div>
      </div>
    </>
  );
}
