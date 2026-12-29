'use client';

import React, { useState } from 'react';
import {
  Trash2,
  Utensils,
  Camera,
  Sparkles,
  Edit3,
  Calendar,
  CheckCircle2,
  CalendarClock,
} from 'lucide-react';
import { Meal } from '@/types/database';
import { NuviaBottomSheet } from './NuviaBottomSheet';
import { Card } from '@/components/ui';
import { getLocalDateString } from '@/lib/data-service';

function localYesterday(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateString(d);
}

interface MealDetailsModalProps {
  meal: Meal | null;
  isOpen: boolean;
  onClose: () => void;
  onDelete?: (mealId: string) => Promise<void> | void;
  /** Move the meal to another day (YYYY-MM-DD). Resolves when saved; throws on failure. */
  onMove?: (mealId: string, newDate: string) => Promise<void>;
}

export function MealDetailsModal({
  meal,
  isOpen,
  onClose,
  onDelete,
  onMove,
}: MealDetailsModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [moveDate, setMoveDate] = useState('');
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState<string | null>(null);
  // Reset per-open UI when the sheet opens (adjusting state during render on prop change).
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);
  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      setDeleting(false);
      setIsMoveOpen(false);
      setMoveError(null);
    }
  }

  // Keep rendering while closing so the shared sheet can slide out.
  if (!meal) return null;

  const mealDate = new Date(meal.meal_time);
  const formattedDate = mealDate.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const formattedTime = mealDate.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const calories = Number(meal.calories) || 0;
  const protein = Number(meal.protein_g) || 0;
  const carbs = Number(meal.carbs_g) || 0;
  const fat = Number(meal.fat_g) || 0;

  // Calorie calculations from macros: Protein=4, Carbs=4, Fat=9
  const proteinCals = protein * 4;
  const carbsCals = carbs * 4;
  const fatCals = fat * 9;
  const macroCalsSum = proteinCals + carbsCals + fatCals || 1;

  const proteinPct = Math.round((proteinCals / macroCalsSum) * 100);
  const carbsPct = Math.round((carbsCals / macroCalsSum) * 100);
  const fatPct = Math.max(0, 100 - proteinPct - carbsPct);

  const hasMacros = proteinCals + carbsCals + fatCals > 0;
  const macros = [
    { key: 'protein', label: 'Protein', grams: protein, pct: proteinPct, dot: 'bg-protein', tint: 'bg-protein/15' },
    { key: 'carbs', label: 'Carbs', grams: carbs, pct: carbsPct, dot: 'bg-carbs', tint: 'bg-carbs/15' },
    { key: 'fat', label: 'Fat', grams: fat, pct: fatPct, dot: 'bg-fat', tint: 'bg-fat/15' },
  ];

  // Source metadata badge
  const sourceLabel =
    meal.source === 'photo'
      ? 'Photo scan'
      : meal.source === 'text'
      ? 'Described to AI'
      : meal.source === 'routine'
      ? 'Routine plan'
      : 'Manual entry';

  const SourceIcon = meal.source === 'photo' ? Camera : meal.source === 'text' ? Sparkles : Edit3;

  const handleDelete = async () => {
    if (!onDelete) return;
    if (confirm(`Delete "${meal.description || 'this meal'}"?`)) {
      setDeleting(true);
      await onDelete(meal.id);
      setDeleting(false);
      onClose();
    }
  };

  const mealDateStr = getLocalDateString(new Date(meal.meal_time));
  const todayStr = getLocalDateString();
  const yesterdayStr = localYesterday();
  const shortDate = (ds: string) =>
    new Date(ds + 'T00:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

  const handleMove = async (target: string) => {
    if (!onMove || !target || target === mealDateStr) return;
    setMoving(true);
    setMoveError(null);
    try {
      await onMove(meal.id, target);
      setIsMoveOpen(false);
      onClose();
    } catch (e) {
      setMoveError(e instanceof Error ? e.message : 'Could not move this meal.');
    } finally {
      setMoving(false);
    }
  };

  return (
    <NuviaBottomSheet
      isOpen={isOpen}
      onClose={onClose}
      variant="standard"
      ariaLabel="Meal details"
      contentClassName="space-y-4 pb-6 sm:pb-8"
      title={
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-fg tracking-tight leading-snug capitalize truncate">{meal.meal_type}</h3>
          <p className="text-xs text-muted tabular-nums truncate">{formattedTime}</p>
        </div>
      }
      headerAction={
        <>
          {onMove && (
              <button
                type="button"
                onClick={() => {
                  setIsMoveOpen((v) => !v);
                  setMoveDate(mealDateStr === todayStr ? yesterdayStr : todayStr);
                  setMoveError(null);
                }}
                aria-expanded={isMoveOpen}
                className={`h-10 px-3.5 rounded-full flex items-center gap-1.5 text-xs font-bold transition-colors cursor-pointer ${
                  isMoveOpen ? 'bg-accent/20 text-green-ink' : 'bg-elevated hover:bg-elevated-2 text-fg'
                }`}
                title="Move to another day"
              >
                <CalendarClock className="w-4 h-4" />
                Move
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="w-10 h-10 rounded-full bg-elevated hover:bg-danger/20 flex items-center justify-center text-muted hover:text-red-ink transition-colors cursor-pointer disabled:opacity-50"
                title="Delete meal"
                aria-label="Delete meal"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
        </>
      }
    >
          {/* Move to another day: choose a day, then confirm */}
          {onMove && isMoveOpen && (() => {
            const options = [
              { label: 'Yesterday', value: yesterdayStr },
              { label: 'Today', value: todayStr },
            ];
            const isValidTarget = !!moveDate && moveDate !== mealDateStr && moveDate <= todayStr;
            return (
              <section
                aria-label="Move meal to another day"
                className="ios-card p-4 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-full bg-accent/20 text-green-ink flex items-center justify-center shrink-0">
                      <CalendarClock className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-fg">Move to another day</p>
                      <p className="mt-0.5 text-xs text-muted">
                        Now on {shortDate(mealDateStr)} · keeps {formattedTime}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsMoveOpen(false)}
                    className="h-10 px-2 -my-2 -mr-2 text-xs font-semibold text-muted hover:text-fg cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>

                <div role="radiogroup" aria-label="Quick dates" className="grid grid-cols-2 gap-2">
                  {options.map((o) => {
                    const isCurrent = o.value === mealDateStr;
                    const isSelected = !isCurrent && moveDate === o.value;
                    return (
                      <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={isSelected}
                        disabled={isCurrent || moving}
                        onClick={() => setMoveDate(o.value)}
                        className={`relative h-16 px-3 rounded-[var(--radius-control)] border text-left transition-colors cursor-pointer disabled:cursor-default ${
                          isSelected
                            ? 'border-accent bg-accent/20'
                            : isCurrent
                              ? 'border-transparent bg-elevated opacity-60'
                              : 'border-transparent bg-elevated hover:bg-elevated-2'
                        }`}
                      >
                        <span className="block text-sm font-bold text-fg">{o.label}</span>
                        <span className="block mt-0.5 text-[11px] font-semibold text-muted">
                          {isCurrent ? 'Current day' : shortDate(o.value)}
                        </span>
                        {isSelected && (
                          <CheckCircle2 className="absolute top-2.5 right-2.5 w-4 h-4 text-green-ink" aria-hidden />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div>
                  <label htmlFor="move-meal-date" className="block text-xs font-semibold text-muted">
                    Or pick a date
                  </label>
                  <input
                    id="move-meal-date"
                    type="date"
                    value={moveDate}
                    max={todayStr}
                    onChange={(e) => setMoveDate(e.target.value)}
                    className="mt-1.5 w-full h-12 px-3 rounded-[var(--radius-control)] bg-elevated border border-transparent text-sm font-semibold text-fg [color-scheme:inherit] focus:outline-none focus:border-accent"
                  />
                </div>

                <button
                  type="button"
                  disabled={moving || !isValidTarget}
                  onClick={() => handleMove(moveDate)}
                  className="w-full h-12 rounded-[var(--radius-control)] bg-accent text-on-accent text-sm font-bold hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition active:scale-[0.98]"
                >
                  {moving
                    ? 'Moving…'
                    : isValidTarget
                      ? `Move to ${shortDate(moveDate)}`
                      : moveDate > todayStr
                        ? 'Future dates aren’t allowed'
                        : 'Choose a different day'}
                </button>

                {moveError && (
                  <p role="alert" className="text-xs font-semibold text-red-ink">
                    {moveError}
                  </p>
                )}
              </section>
            );
          })()}

          {/* Meal photo, or a plain title card */}
          {meal.image_url ? (
            <div className="relative w-full h-60 rounded-[var(--radius-card)] overflow-hidden bg-elevated">
              <img
                src={meal.image_url}
                alt={meal.description || 'Meal photo'}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
              <div className="absolute top-3 left-3 h-7 px-2.5 rounded-full bg-black/50 backdrop-blur-sm flex items-center gap-1.5 text-[11px] font-semibold text-white">
                <SourceIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{sourceLabel}</span>
              </div>
              <div className="absolute bottom-3.5 left-4 right-4 text-white">
                <h3 className="text-xl font-bold leading-tight line-clamp-3 break-words">
                  {meal.description || 'Logged Meal'}
                </h3>
                <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-white/90">
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{formattedDate}</span>
                </p>
              </div>
            </div>
          ) : (
            <Card className="p-4 flex items-start gap-3">
              <div className="w-12 h-12 shrink-0 rounded-2xl bg-calories/20 flex items-center justify-center text-calories-ink">
                <Utensils className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-bold text-fg leading-tight break-words">
                  {meal.description || 'Logged Meal'}
                </h3>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                    {formattedDate}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <SourceIcon className="w-3.5 h-3.5" aria-hidden="true" />
                    {sourceLabel}
                  </span>
                </div>
              </div>
            </Card>
          )}

          {/* Calories and macros */}
          <Card className="p-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <span className="w-2 h-2 rounded-full bg-calories" aria-hidden="true" />
              Calories
            </p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="text-[34px] leading-none font-extrabold tracking-tight text-fg tabular-nums">
                {calories.toLocaleString()}
              </span>
              <span className="text-sm font-semibold text-muted">kcal</span>
            </p>

            <div className="mt-4 flex h-2 gap-0.5 rounded-full overflow-hidden bg-elevated" aria-hidden="true">
              {hasMacros &&
                macros.map((m) => (
                  <div key={m.key} style={{ width: `${m.pct}%` }} className={`h-full ${m.dot}`} title={`${m.label} ${m.pct}%`} />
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
                    {m.grams}
                    <span className="ml-0.5 text-xs font-semibold text-muted">g</span>
                  </p>
                  {hasMacros && <p className="text-[11px] font-medium text-muted tabular-nums">{m.pct}%</p>}
                </div>
              ))}
            </div>
          </Card>

          {/* Foods and portions */}
          <section className="space-y-2" aria-label="Foods and portions">
            <div className="flex items-baseline justify-between gap-3 px-1">
              <h4 className="text-sm font-bold text-fg">
                Foods and portions <span className="font-semibold text-muted">{meal.items?.length || 1}</span>
              </h4>
              {meal.confidence && (
                <span className="text-xs text-muted shrink-0">
                  <span className="capitalize font-semibold text-fg-soft">{meal.confidence}</span> confidence
                </span>
              )}
            </div>

            <Card as="div" className="divide-y divide-line/60 overflow-hidden">
              {meal.items && meal.items.length > 0 ? (
                meal.items.map((it, idx) => (
                  <div key={it.id || idx} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h5 className="text-sm font-semibold text-fg break-words">{it.name}</h5>
                      <p className="mt-0.5 text-xs text-muted tabular-nums">
                        {it.estimated_quantity
                          ? `${it.estimated_quantity} ${it.estimated_unit || ''}`
                          : 'Portion recorded'}
                        {(it.protein_g !== null || it.carbs_g !== null || it.fat_g !== null) && (
                          <span>
                            {' '}· P {it.protein_g || 0}g · C {it.carbs_g || 0}g · F {it.fat_g || 0}g
                          </span>
                        )}
                      </p>
                    </div>
                    <p className="text-right whitespace-nowrap shrink-0">
                      <span className="text-sm font-bold text-fg tabular-nums">{it.calories || 0}</span>
                      <span className="text-xs text-muted ml-1">kcal</span>
                    </p>
                  </div>
                ))
              ) : (
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h5 className="text-sm font-semibold text-fg break-words">
                      {meal.description || 'Logged Food Item'}
                    </h5>
                    <p className="mt-0.5 text-xs text-muted tabular-nums">
                      {protein}g protein · {carbs}g carbs · {fat}g fat
                    </p>
                  </div>
                  <p className="text-right whitespace-nowrap shrink-0">
                    <span className="text-sm font-bold text-fg tabular-nums">{calories}</span>
                    <span className="text-xs text-muted ml-1">kcal</span>
                  </p>
                </div>
              )}
            </Card>
          </section>

          {/* Nuvia's note on the meal (if available) */}
          {meal.ai_analysis && (
            <section className="rounded-[var(--radius-card)] bg-info/15 p-4">
              <h4 className="text-sm font-bold text-blue-ink flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                Nuvia&apos;s notes
              </h4>
              <p className="mt-1 text-[13px] text-fg-soft leading-relaxed">
                {typeof meal.ai_analysis === 'string'
                  ? meal.ai_analysis
                  : meal.ai_analysis?.notes ||
                    meal.ai_analysis?.summary ||
                    `Balanced ${meal.meal_type} with ${protein}g protein supporting lean muscle preservation and recovery.`}
              </p>
            </section>
          )}
    </NuviaBottomSheet>
  );
}
