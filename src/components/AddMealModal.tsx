'use client';

import React, { useState, useRef, useEffect } from 'react';
import { Camera, ChevronRight, Image as ImageIcon, RefreshCw, X, AlertCircle, Sparkles } from 'lucide-react';
import { AiService, MealAnalysisResult } from '@/lib/ai-service';
import { MealAnalysisRunner, useMealAnalysis } from '@/lib/meal-analysis-runner';
import { MealType } from '@/types/database';
import { MealResultModal } from './MealResultModal';
import { SegmentedControl } from '@/components/ui';
import { useAuth } from '@/lib/auth-context';
import { FitnessContextService } from '@/lib/fitness-context-service';
import { NaturalLanguageLoggingContext, ContextualSuggestion } from '@/types/natural-language';

interface AddMealModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveMeal: (mealData: any) => Promise<void>;
  initialMealType?: MealType;
  initialMealPrompt?: string;
  initialAnalysisResult?: MealAnalysisResult | null;
  initialContextBadge?: string;
  initialContextNote?: string;
}

// Client-side image compressor for mobile camera photos
function compressImage(fileOrDataUrl: File | string, maxDim = 1280, quality = 0.85): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let width = img.width;
      let height = img.height;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(typeof fileOrDataUrl === 'string' ? fileOrDataUrl : URL.createObjectURL(fileOrDataUrl));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = reject;
    if (typeof fileOrDataUrl === 'string') {
      img.src = fileOrDataUrl;
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        img.src = reader.result as string;
      };
      reader.onerror = reject;
      reader.readAsDataURL(fileOrDataUrl);
    }
  });
}

export function AddMealModal({
  isOpen,
  onClose,
  onSaveMeal,
  initialMealType = 'lunch',
  initialMealPrompt,
  initialAnalysisResult,
  initialContextBadge,
  initialContextNote,
}: AddMealModalProps) {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'photo' | 'text'>(initialMealPrompt ? 'text' : 'photo');
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [description, setDescription] = useState(initialMealPrompt || '');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [analysisResult, setAnalysisResult] = useState<MealAnalysisResult | null>(initialAnalysisResult || null);
  const [contextBadge, setContextBadge] = useState<string | undefined>(initialContextBadge);
  const [contextNote, setContextNote] = useState<string | undefined>(initialContextNote);
  const [nlContext, setNlContext] = useState<NaturalLanguageLoggingContext | null>(null);
  const [suggestions, setSuggestions] = useState<ContextualSuggestion[]>([]);
  // Photo analysis runs in MealAnalysisRunner so it survives closing the sheet or the app.
  const analysis = useMealAnalysis();
  const backgroundBusy = analysis.status === 'analyzing';
  const analyzing = isAnalyzing || backgroundBusy;
  const shownImage = imagePreview ?? (analysis.status !== 'idle' ? analysis.image : null);
  const shownResult = analysisResult ?? (analysis.status === 'done' ? analysis.result ?? null : null);
  const shownError = errorMsg || (analysis.status === 'failed' ? analysis.error || '' : '');
  const resultSource: 'photo' | 'text' = shownImage ? 'photo' : activeTab === 'photo' ? 'photo' : 'text';

  useEffect(() => {
    if (initialAnalysisResult) {
      setAnalysisResult(initialAnalysisResult);
    }
    if (initialMealPrompt) {
      setDescription(initialMealPrompt);
      setActiveTab('text');
    }
    if (initialContextBadge) setContextBadge(initialContextBadge);
    if (initialContextNote) setContextNote(initialContextNote);
  }, [initialAnalysisResult, initialMealPrompt, initialContextBadge, initialContextNote]);

  useEffect(() => {
    if (isOpen) {
      FitnessContextService.getNaturalLanguageLoggingContext(user?.id)
        .then((ctx) => {
          setNlContext(ctx);
          const sug = FitnessContextService.generateContextualSuggestions(ctx);
          setSuggestions(sug.filter((s) => s.type === 'meal'));
        })
        .catch(console.warn);
    }
  }, [isOpen, user?.id]);

  // Hidden file inputs
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsCompressing(true);
    setErrorMsg('');
    MealAnalysisRunner.clear();
    try {
      const compressed = await compressImage(file);
      setImagePreview(compressed);
    } catch (err) {
      const reader = new FileReader();
      reader.onload = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    } finally {
      setIsCompressing(false);
      // Reset input value so user can take photo again if needed
      e.target.value = '';
    }
  };

  const handleAnalyze = async () => {
    setErrorMsg('');
    if (activeTab === 'photo' && !imagePreview && !description.trim()) {
      setErrorMsg('Please take a food picture or enter a meal description.');
      return;
    }
    if (activeTab === 'text' && !description.trim()) {
      setErrorMsg('Please describe what you ate.');
      return;
    }

    setIsAnalyzing(true);
    try {
      if (activeTab === 'text' && !imagePreview) {
        // Use unified contextual parser for rich food memory matching
        const parsed = await AiService.parseNaturalInput({
          text: description.trim(),
          context: nlContext || undefined,
        });

        if (parsed.meal_data) {
          const mappedFoods = parsed.meal_data.foods.map((f) => ({
            name: f.name,
            estimated_quantity: f.estimated_quantity,
            unit: f.unit,
            calories: f.calories,
            protein_g: f.protein_g,
            carbs_g: f.carbs_g,
            fat_g: f.fat_g,
            confidence: (f.confidence || 'high') as any,
          }));

          setAnalysisResult({
            meal_type: parsed.meal_data.meal_type || mealType,
            meal_name: parsed.meal_data.meal_name,
            foods: mappedFoods,
            total: parsed.meal_data.total,
            confidence: parsed.confidence,
            assumptions: parsed.meal_data.assumptions || [],
            notes: parsed.meal_data.notes,
          });

          if (parsed.context_match?.badge_label) {
            setContextBadge(parsed.context_match.badge_label);
            setContextNote(parsed.context_match.note || undefined);
          }
          return;
        }
      }

      MealAnalysisRunner.start({
        image: imagePreview,
        textPrompt: description.trim() || undefined,
        mealType,
      });
    } catch (err: any) {
      setErrorMsg(err.message || "We couldn't analyze this right now. Please try again.");
    } finally {
      setIsAnalyzing(false);
    }
  };

  const resetForm = () => {
    setImagePreview(null);
    setDescription('');
    setAnalysisResult(null);
    setErrorMsg('');
  };

  const handleCloseAll = () => {
    resetForm();
    // Closing while the photo is analyzing keeps it running in the background.
    if (analysis.status !== 'analyzing') MealAnalysisRunner.clear();
    onClose();
  };

  return (
    <>
      {/* Backdrop: bounded above bottom navigation */}
      <div
        className="fixed md:absolute top-0 left-0 right-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity"
        style={{
          bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))',
        }}
        onClick={handleCloseAll}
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
          className="pointer-events-auto w-full max-w-md bg-card border-t border-x border-b-0 border-line/60 rounded-t-[28px] rounded-b-none max-h-[var(--sheet-max-h)] flex flex-col overflow-hidden shadow-2xl animate-slideUp"
        >
          {/* Header */}
          <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-fg tracking-tight leading-snug">Log a meal</h3>
              <p className="text-xs text-muted">Nuvia works out the calories for you</p>
            </div>
            <button
              onClick={handleCloseAll}
              aria-label="Close"
              className="w-10 h-10 shrink-0 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mode Switcher */}
          <div className="px-5 pb-1 shrink-0">
            <SegmentedControl
              ariaLabel="How to log this meal"
              options={[
                { value: 'photo', label: 'Photo' },
                { value: 'text', label: 'Describe it' },
              ]}
              value={activeTab}
              onChange={setActiveTab}
            />
          </div>

          {/* Body */}
          <div className="px-5 py-4 overflow-y-auto overscroll-contain space-y-5">
            {/* Meal Category */}
            <div role="group" aria-labelledby="add-meal-category">
              <p id="add-meal-category" className="text-sm font-bold text-fg mb-2">
                Meal
              </p>
              <div className="grid grid-cols-4 gap-1.5">
                {(['breakfast', 'lunch', 'dinner', 'snack'] as MealType[]).map((t) => (
                  <button
                    key={t}
                    type="button"
                    aria-pressed={mealType === t}
                    onClick={() => setMealType(t)}
                    className={`h-10 rounded-full text-xs capitalize transition-colors cursor-pointer ${
                      mealType === t
                        ? 'bg-accent text-on-accent font-bold'
                        : 'bg-elevated text-fg-soft font-semibold hover:bg-elevated-2'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Photo Mode */}
            {activeTab === 'photo' && (
              <div className="space-y-4">
                {/* Hidden Native File Inputs */}
                {/* 1. Phone Camera Input (triggers native mobile phone camera directly) */}
                <input
                  type="file"
                  ref={cameraInputRef}
                  accept="image/*"
                  capture="environment"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {/* 2. Photo Library Input */}
                <input
                  type="file"
                  ref={libraryInputRef}
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {/* State 1: Photo Preview (When image has been taken or selected) */}
                {shownImage ? (
                  <div className="relative rounded-[var(--radius-card)] overflow-hidden h-60 bg-elevated">
                    <img src={shownImage} alt="Captured Food" className="w-full h-full object-cover" />

                    {/* Progress over the photo while analyzing */}
                    {analyzing && (
                      <div className="absolute inset-0 bg-black/40 pointer-events-none flex flex-col justify-center items-center gap-2 px-4 text-center">
                        <div className="h-10 px-4 rounded-full bg-black/60 backdrop-blur-sm text-sm font-semibold text-white flex items-center gap-2">
                          <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Working out the calories…</span>
                        </div>
                        {backgroundBusy && analysis.mode && (
                          <p className="px-3 py-1.5 rounded-2xl bg-black/60 text-xs font-medium text-white">
                            {analysis.mode === 'server'
                              ? 'You can close Nuvia. We’ll finish in the background.'
                              : 'Keep Nuvia open until this finishes.'}
                          </p>
                        )}
                      </div>
                    )}

                    {!analyzing && (
                      <div className="absolute bottom-3 right-3 flex gap-2">
                        <button
                          type="button"
                          onClick={() => cameraInputRef.current?.click()}
                          className="h-10 px-4 rounded-full bg-black/60 hover:bg-black/75 backdrop-blur-sm text-xs font-semibold text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <Camera className="w-4 h-4" aria-hidden="true" />
                          <span>Retake</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setImagePreview(null);
                            MealAnalysisRunner.clear();
                          }}
                          className="h-10 px-4 rounded-full bg-black/60 hover:bg-black/75 backdrop-blur-sm text-xs font-semibold text-white transition-colors cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  /* State 2: Capture / Select Options */
                  <div className="space-y-2.5">
                    {/* Primary Option: Take Photo with Phone Camera */}
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      className="w-full px-4 py-7 rounded-[var(--radius-card)] bg-accent/15 hover:bg-accent/20 transition flex flex-col items-center text-center active:scale-[0.98] cursor-pointer"
                    >
                      <span className="w-16 h-16 rounded-full bg-accent text-on-accent flex items-center justify-center">
                        <Camera className="w-7 h-7" aria-hidden="true" />
                      </span>
                      <span className="mt-3 text-base font-bold text-fg">Take a photo</span>
                      <span className="mt-0.5 text-xs text-muted">Get the whole plate in the frame</span>
                    </button>

                    {/* Secondary Option: Photo Library */}
                    <button
                      type="button"
                      onClick={() => libraryInputRef.current?.click()}
                      className="w-full text-left p-3 rounded-2xl bg-surface border border-line/60 hover:bg-elevated/60 transition flex items-center gap-3 active:scale-[0.98] cursor-pointer"
                    >
                      <span className="w-11 h-11 rounded-full bg-info/20 text-blue-ink flex items-center justify-center shrink-0">
                        <ImageIcon className="w-5 h-5" aria-hidden="true" />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold text-fg">Choose from library</span>
                        <span className="block text-xs text-muted">Use a photo you already took</span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-subtle shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                )}

                {isCompressing && (
                  <p role="status" className="text-xs font-medium text-green-ink flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Preparing your photo…</span>
                  </p>
                )}

                <div>
                  <label htmlFor="add-meal-notes" className="block text-sm font-bold text-fg mb-2">
                    Notes <span className="font-medium text-muted">(optional)</span>
                  </label>
                  <input
                    id="add-meal-notes"
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g. mostly bone, little gravy eaten"
                    className="w-full h-12 px-3.5 rounded-[var(--radius-control)] bg-elevated border border-transparent text-sm text-fg placeholder:text-subtle focus:outline-none focus:border-accent"
                  />
                </div>
              </div>
            )}

            {/* Text Mode */}
            {activeTab === 'text' && (
              <div className="space-y-3">
                <div>
                  <label htmlFor="add-meal-text" className="block text-sm font-bold text-fg mb-2">
                    What did you eat?
                  </label>
                  <textarea
                    id="add-meal-text"
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="e.g. 2 eggs with toast, chicken rice, or a protein shake"
                    className="w-full p-3.5 rounded-2xl bg-elevated border border-transparent text-sm text-fg leading-relaxed placeholder:text-subtle focus:outline-none focus:border-accent resize-none"
                  />
                </div>

                {suggestions.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {suggestions.map((preset, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setDescription(preset.text)}
                        className="min-h-10 max-w-full px-3.5 py-2 rounded-2xl bg-surface hover:bg-elevated/60 text-xs font-semibold text-fg-soft border border-line transition-colors flex items-center gap-2 text-left cursor-pointer"
                      >
                        {preset.badge && (
                          <span className="shrink-0 text-[11px] px-2 py-0.5 rounded-full bg-info/20 text-blue-ink font-bold">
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

            {shownError && (
              <p role="alert" className="px-3.5 py-3 rounded-2xl bg-danger/20 text-[13px] font-medium text-red-ink flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span className="min-w-0 break-words">{shownError}</span>
              </p>
            )}
          </div>

          {/* Bottom Action */}
          <div className="px-5 py-3.5 border-t border-line/60 shrink-0">
            <button
              onClick={handleAnalyze}
              disabled={analyzing || isCompressing || (activeTab === 'photo' && !shownImage && !description.trim())}
              className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm transition active:scale-[0.98] flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              {analyzing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Calculating…</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                  <span>Calculate calories</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {shownResult && (
        <MealResultModal
          initialData={shownResult}
          imagePreviewUrl={shownImage}
          source={resultSource}
          contextBadge={contextBadge}
          contextNote={contextNote}
          onSave={async (mealData) => {
            await onSaveMeal({
              ...mealData,
              // The AI saw the full photo; the meal keeps a smaller copy so lists load fast.
              image_url: shownImage ? await compressImage(shownImage, 640, 0.75).catch(() => shownImage) : null,
              source: resultSource,
              ai_analysis: shownResult,
            });
            // Saved: keep showing it here, but don't offer it again on the next launch.
            if (analysis.status === 'done') {
              setAnalysisResult(shownResult);
              setImagePreview(shownImage);
              MealAnalysisRunner.clear();
            }
          }}
          onClose={() => {
            setAnalysisResult(null);
            MealAnalysisRunner.clear();
            handleCloseAll();
          }}
          onAddAnother={() => {
            resetForm();
            MealAnalysisRunner.clear();
          }}
        />
      )}
    </>
  );
}
