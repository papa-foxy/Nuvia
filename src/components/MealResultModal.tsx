'use client';

import React, { useState } from 'react';
import { Check, Minus, Plus, Trash2, X, Sparkles } from 'lucide-react';
import { MealAnalysisResult } from '@/lib/ai-service';
import { MealType, EntrySource, ConfidenceLevel } from '@/types/database';
import { Card } from '@/components/ui';

interface MealResultModalProps {
  initialData: MealAnalysisResult;
  imagePreviewUrl?: string | null;
  source: EntrySource;
  contextBadge?: string;
  contextNote?: string;
  onSave: (savedMeal: {
    meal_type: MealType;
    meal_time: string;
    description: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    confidence: ConfidenceLevel;
    items: {
      name: string;
      estimated_quantity: number;
      estimated_unit: string;
      calories: number;
      protein_g: number;
      carbs_g: number;
      fat_g: number;
      confidence: ConfidenceLevel;
    }[];
  }) => Promise<void>;
  onClose: () => void;
  onAddAnother: () => void;
}

export function MealResultModal({
  initialData,
  imagePreviewUrl,
  source,
  contextBadge,
  contextNote,
  onSave,
  onClose,
  onAddAnother,
}: MealResultModalProps) {
  const [mealType, setMealType] = useState<MealType>(initialData.meal_type || 'lunch');
  const [mealName, setMealName] = useState(initialData.meal_name || 'Logged Meal');
  // Set by the AI when it recognised one of the user's usual items.
  const matchedUsual = (initialData.assumptions || []).some((a) => /matched your usual/i.test(a));
  const [foods, setFoods] = useState(initialData.foods || []);
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  // New item draft
  const [newItemName, setNewItemName] = useState('');
  const [newItemCals, setNewItemCals] = useState('');

  // Live recalculations
  const totalCalories = foods.reduce((acc, f) => acc + (Number(f.calories) || 0), 0);
  const totalProtein = foods.reduce((acc, f) => acc + (Number(f.protein_g) || 0), 0);
  const totalCarbs = foods.reduce((acc, f) => acc + (Number(f.carbs_g) || 0), 0);
  const totalFat = foods.reduce((acc, f) => acc + (Number(f.fat_g) || 0), 0);

  const macros = [
    { key: 'protein', label: 'Protein', grams: totalProtein, perGram: 4, dot: 'bg-protein', tint: 'bg-protein/15' },
    { key: 'carbs', label: 'Carbs', grams: totalCarbs, perGram: 4, dot: 'bg-carbs', tint: 'bg-carbs/15' },
    { key: 'fat', label: 'Fat', grams: totalFat, perGram: 9, dot: 'bg-fat', tint: 'bg-fat/15' },
  ];

  const removeItem = (idx: number) => {
    setFoods(foods.filter((_, i) => i !== idx));
  };

  const updateItemQty = (idx: number, delta: number) => {
    setFoods(
      foods.map((f, i) => {
        if (i !== idx) return f;
        const newQty = Math.max(10, (f.estimated_quantity || 100) + delta);
        const ratio = newQty / (f.estimated_quantity || 100);
        return {
          ...f,
          estimated_quantity: newQty,
          calories: Math.round((f.calories || 0) * ratio),
          protein_g: Math.round((f.protein_g || 0) * ratio),
          carbs_g: Math.round((f.carbs_g || 0) * ratio),
          fat_g: Math.round((f.fat_g || 0) * ratio),
        };
      })
    );
  };

  const handleAddNewItem = () => {
    if (!newItemName.trim()) return;
    const cals = Number(newItemCals) || 100;
    setFoods([
      ...foods,
      {
        name: newItemName.trim(),
        estimated_quantity: 100,
        unit: 'g',
        calories: cals,
        protein_g: 5,
        carbs_g: Math.round(cals * 0.1),
        fat_g: Math.round(cals * 0.05),
        confidence: 'medium',
      },
    ]);
    setNewItemName('');
    setNewItemCals('');
  };

  const handleConfirmSave = async () => {
    setSaving(true);
    await onSave({
      meal_type: mealType,
      meal_time: new Date().toISOString(),
      description: mealName,
      calories: totalCalories,
      protein_g: totalProtein,
      carbs_g: totalCarbs,
      fat_g: totalFat,
      confidence: initialData.confidence || 'medium',
      items: foods.map((f) => ({
        name: f.name,
        estimated_quantity: f.estimated_quantity,
        estimated_unit: f.unit,
        calories: f.calories,
        protein_g: f.protein_g,
        carbs_g: f.carbs_g,
        fat_g: f.fat_g,
        confidence: f.confidence,
      })),
    });
    setSaving(false);
    setSavedSuccess(true);
  };

  return (
    <>
      {/* Backdrop: bounded above bottom navigation */}
      <div
        className="fixed md:absolute top-0 left-0 right-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity"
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
          className="pointer-events-auto w-full max-w-md bg-card border-t border-x border-b-0 border-line/60 rounded-t-[28px] rounded-b-none max-h-[var(--sheet-max-h)] flex flex-col overflow-hidden shadow-2xl animate-slideUp"
        >
        {/* Header */}
        <div className="px-5 py-3 border-b border-line/60 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-fg tracking-tight leading-snug capitalize">{mealType}</h3>
            <p className="text-xs text-muted tabular-nums">
              {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · Check it before saving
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

        {/* Content */}
        <div className="p-5 overflow-y-auto overscroll-contain space-y-4">
          {/* Captured Food Photo Preview */}
          {imagePreviewUrl && (
            <div className="relative rounded-[var(--radius-card)] overflow-hidden h-52 bg-elevated">
              <img src={imagePreviewUrl} alt="Analyzed Food" className="w-full h-full object-cover" />
              <div className="absolute top-3 left-3 h-7 px-2.5 rounded-full bg-black/50 backdrop-blur-sm text-[11px] font-semibold text-white flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Photo analyzed</span>
              </div>
            </div>
          )}

          {/* Nuvia Food Memory Context Badge */}
          {contextBadge && (
            <div className="flex items-start gap-2 px-3 py-2.5 rounded-2xl bg-info/15 text-xs text-blue-ink">
              <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
              <p className="min-w-0">
                <span className="font-bold">{contextBadge}</span>
                {contextNote && <span className="text-fg-soft"> · {contextNote}</span>}
              </p>
            </div>
          )}

          {/* Meal Title */}
          <div>
            {matchedUsual && (
              <span className="inline-flex items-center gap-1 mb-2 h-6 px-2.5 rounded-full bg-info/20 text-blue-ink text-[11px] font-bold">
                <Sparkles className="w-3 h-3" aria-hidden="true" />
                Your usual
              </span>
            )}
            <input
              type="text"
              value={mealName}
              onChange={(e) => setMealName(e.target.value)}
              aria-label="Meal name"
              className="w-full min-w-0 bg-transparent text-fg font-extrabold text-2xl tracking-tight border-b-2 border-transparent focus:border-accent focus:outline-none transition-colors"
            />
            <p className="text-xs text-muted mt-1 leading-relaxed">
              Not right? Tap the name to fix it. Nuvia remembers for next time.
            </p>
          </div>

          {/* Calories and macros */}
          <Card className="p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <span className="w-2 h-2 rounded-full bg-calories" aria-hidden="true" />
              Total calories
            </p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="text-[34px] leading-none font-extrabold text-fg tracking-tight tabular-nums">
                {totalCalories.toLocaleString()}
              </span>
              <span className="text-sm font-semibold text-muted">kcal (est.)</span>
            </p>

            <div className="mt-4 flex h-2 gap-0.5 rounded-full overflow-hidden bg-elevated" aria-hidden="true">
              {macros.some((m) => m.grams > 0) &&
                macros.map((m) => (
                  <div key={m.key} className={`h-full ${m.dot}`} style={{ flexGrow: m.grams * m.perGram, flexBasis: 0 }} />
                ))}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2">
              {macros.map((m) => (
                <div key={m.key} className={`rounded-2xl p-3 min-w-0 ${m.tint}`}>
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-fg-soft">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${m.dot}`} aria-hidden="true" />
                    {m.label}
                  </p>
                  <p className="mt-1 text-lg leading-tight font-extrabold text-fg tabular-nums">
                    {Math.round(m.grams * 10) / 10}
                    <span className="ml-0.5 text-xs font-semibold text-muted">g</span>
                  </p>
                </div>
              ))}
            </div>
          </Card>

          {/* Inline Nuvia Contextual Note */}
          <div className="rounded-[var(--radius-card)] bg-info/15 p-4">
            <p className="flex items-center gap-1.5 text-sm font-bold text-blue-ink">
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              How Nuvia estimated this
            </p>
            <p className="mt-1 text-[13px] text-fg-soft leading-relaxed">
              {initialData.assumptions?.[0] || 'Values estimated from portion and ingredient visibility. Review or adjust items before saving.'}
            </p>
          </div>

          {/* Food Items Breakdown */}
          <section className="space-y-2" aria-label="Ingredients">
            <h4 className="px-1 text-sm font-bold text-fg">
              Ingredients <span className="font-semibold text-muted">{foods.length}</span>
            </h4>

            {foods.length > 0 && (
              <Card as="div" className="divide-y divide-line/60 overflow-hidden">
                {foods.map((food, idx) => (
                  <div key={idx} className="pl-4 pr-2 pt-3 pb-2.5">
                    <div className="flex items-baseline justify-between gap-3 pr-2">
                      <p className="min-w-0 text-sm font-semibold text-fg break-words">{food.name}</p>
                      <p className="shrink-0 whitespace-nowrap">
                        <span className="text-sm font-bold text-fg tabular-nums">{food.calories}</span>
                        <span className="ml-1 text-xs text-muted">kcal</span>
                      </p>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <p className="min-w-0 inline-flex items-center gap-1 text-xs font-medium text-muted tabular-nums">
                        <span className="w-1.5 h-1.5 rounded-full bg-protein" aria-hidden="true" />
                        {food.protein_g}g protein
                      </p>
                      <div className="flex items-center shrink-0">
                        <div className="flex items-center rounded-full bg-elevated">
                          <button
                            type="button"
                            onClick={() => updateItemQty(idx, -20)}
                            aria-label={`Less ${food.name}`}
                            className="w-10 h-10 flex items-center justify-center rounded-full text-fg-soft hover:text-fg active:bg-elevated-2 transition-colors cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="min-w-[44px] text-center text-xs font-bold text-fg tabular-nums whitespace-nowrap">
                            {food.estimated_quantity} {food.unit}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateItemQty(idx, 20)}
                            aria-label={`More ${food.name}`}
                            className="w-10 h-10 flex items-center justify-center rounded-full text-fg-soft hover:text-fg active:bg-elevated-2 transition-colors cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          onClick={() => removeItem(idx)}
                          aria-label={`Remove ${food.name}`}
                          className="w-10 h-10 flex items-center justify-center rounded-full text-subtle hover:text-red-ink hover:bg-danger/20 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </Card>
            )}

            {/* Quick Add Row */}
            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="Add an ingredient"
                aria-label="Ingredient name"
                className="flex-1 min-w-0 h-11 px-3.5 bg-elevated border border-transparent rounded-[var(--radius-control)] text-sm text-fg placeholder:text-subtle focus:outline-none focus:border-accent"
              />
              <input
                type="number"
                value={newItemCals}
                onChange={(e) => setNewItemCals(e.target.value)}
                placeholder="kcal"
                aria-label="Ingredient calories"
                className="w-[72px] shrink-0 h-11 px-3 bg-elevated border border-transparent rounded-[var(--radius-control)] text-sm text-fg placeholder:text-subtle focus:outline-none focus:border-accent"
              />
              <button
                onClick={handleAddNewItem}
                className="shrink-0 h-11 px-4 bg-accent/20 hover:bg-accent/30 text-green-ink rounded-[var(--radius-control)] text-sm font-bold transition-colors cursor-pointer"
              >
                Add
              </button>
            </div>
          </section>

          {savedSuccess && (
            <div role="status" className="p-3.5 rounded-2xl bg-success/20 flex items-center gap-2.5">
              <Check className="w-5 h-5 text-activity-ink shrink-0" aria-hidden="true" />
              <span className="text-sm text-activity-ink font-bold">
                Added {totalCalories.toLocaleString()} kcal to today&apos;s calories
              </span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-line/60 flex gap-2 shrink-0">
          {!savedSuccess ? (
            <>
              <button
                onClick={onClose}
                className="h-12 px-5 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm transition active:scale-[0.98] cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmSave}
                disabled={saving}
                className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm transition active:scale-[0.98] disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving…' : 'Save meal'}
              </button>
            </>
          ) : (
            <>
              <button
                onClick={onAddAnother}
                className="flex-1 h-12 rounded-[var(--radius-control)] bg-elevated text-fg font-semibold text-sm hover:bg-elevated-2 transition active:scale-[0.98] cursor-pointer"
              >
                Add another
              </button>
              <button
                onClick={onClose}
                className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent text-on-accent font-bold text-sm hover:bg-accent-hover transition active:scale-[0.98] cursor-pointer"
              >
                Done
              </button>
            </>
          )}
        </div>
        </div>
      </div>
    </>
  );
}
