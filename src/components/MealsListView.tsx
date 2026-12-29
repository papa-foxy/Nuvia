'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Trash2, Utensils, Camera, CheckCircle2, X } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { DataService } from '@/lib/data-service';
import { Meal } from '@/types/database';
import { MealDetailsModal } from './MealDetailsModal';
import { DateFilterBar } from './DateFilterBar';
import { NuviaCache, allMealsKey, todaySummaryKey, todayMealsKey } from '@/lib/nuvia-cache';
import { getLocalDateString } from '@/lib/data-service';
import { ScreenHeader } from './ScreenHeader';
import { Card, Chip, EmptyState, Skeleton } from '@/components/ui';

const MEAL_TABS = [
  { value: 'all', label: 'All' },
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'dinner', label: 'Dinner' },
  { value: 'snack', label: 'Snack' },
];

interface MealsListViewProps {
  onOpenAddMeal: () => void;
  refreshKey?: number;
  /** Called after a meal is moved or deleted so other screens (Home) can refresh. */
  onMealsChanged?: () => void;
  /** Opens Profile from the header avatar, like the other tabs. */
  onOpenProfile?: () => void;
}

export function MealsListView({ onOpenAddMeal, refreshKey, onMealsChanged, onOpenProfile }: MealsListViewProps) {
  const { user } = useAuth();
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateString());
  const [meals, setMeals] = useState<Meal[]>([]);
  const [filterType, setFilterType] = useState<string>('all');
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [selectedMeal, setSelectedMeal] = useState<Meal | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [moveNotice, setMoveNotice] = useState<{ date: string; label: string } | null>(null);

  const prevRefreshKey = useRef<number | undefined>(refreshKey);
  const userId = user?.id;
  const todayStr = getLocalDateString();

  const changeDateBy = (days: number) => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const current = new Date(y, m - 1, d);
    current.setDate(current.getDate() + days);
    setSelectedDate(getLocalDateString(current));
  };

  const fetchAndCache = async (date: string, background = false) => {
    const cacheKey = todayMealsKey(userId, date);
    const data = await DataService.getMeals(userId, date);
    NuviaCache.set(cacheKey, data, { staleTime: 90_000, gcTime: 600_000 });
    setMeals(data);
    setIsInitialLoading(false);
  };

  useEffect(() => {
    const forcedRefresh =
      prevRefreshKey.current !== undefined && refreshKey !== prevRefreshKey.current;
    prevRefreshKey.current = refreshKey;

    const cacheKey = todayMealsKey(userId, selectedDate);

    if (forcedRefresh) {
      NuviaCache.invalidate(cacheKey);
      NuviaCache.invalidate(allMealsKey(userId));
      fetchAndCache(selectedDate, false);
      return;
    }

    const cached = NuviaCache.get<Meal[]>(cacheKey);
    if (cached) {
      setMeals(cached.data);
      setIsInitialLoading(false);
      if (cached.isStale) fetchAndCache(selectedDate, true);
    } else {
      setIsInitialLoading(true);
      fetchAndCache(selectedDate, false);
    }
  }, [userId, selectedDate, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDelete = async (mealId: string) => {
    await DataService.deleteMeal(mealId, userId);
    // Invalidate cache so Next visit gets fresh data
    NuviaCache.invalidate(allMealsKey(userId));
    NuviaCache.invalidate(todayMealsKey(userId, selectedDate));
    NuviaCache.invalidate(todaySummaryKey(userId, selectedDate));
    await fetchAndCache(selectedDate, false);
    onMealsChanged?.();
  };

  const handleMove = async (mealId: string, newDate: string) => {
    await DataService.moveMeal(mealId, newDate, userId);
    for (const d of [selectedDate, newDate]) {
      NuviaCache.invalidate(todayMealsKey(userId, d));
      NuviaCache.invalidate(todaySummaryKey(userId, d));
    }
    NuviaCache.invalidate(allMealsKey(userId));
    await fetchAndCache(selectedDate, false);
    const label = new Date(newDate + 'T00:00:00').toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    setMoveNotice({ date: newDate, label });
    onMealsChanged?.();
  };

  const filtered = filterType === 'all' ? meals : meals.filter((m) => m.meal_type === filterType);
  const totalCals = filtered.reduce((sum, m) => sum + (Number(m.calories) || 0), 0);

  // Macro totals of the meals on screen (same filter as the calories above).
  const macros = [
    { key: 'protein', label: 'Protein', grams: filtered.reduce((a, m) => a + (Number(m.protein_g) || 0), 0), perGram: 4, dot: 'bg-protein', tint: 'bg-protein/15' },
    { key: 'carbs', label: 'Carbs', grams: filtered.reduce((a, m) => a + (Number(m.carbs_g) || 0), 0), perGram: 4, dot: 'bg-carbs', tint: 'bg-carbs/15' },
    { key: 'fat', label: 'Fat', grams: filtered.reduce((a, m) => a + (Number(m.fat_g) || 0), 0), perGram: 9, dot: 'bg-fat', tint: 'bg-fat/15' },
  ];
  const hasMacros = macros.some((m) => m.grams > 0);
  const filterLabel = MEAL_TABS.find((t) => t.value === filterType)?.label ?? 'All';

  const dateLabel = new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  return (
    <div className="flex-1 flex flex-col pb-24 px-5 pt-4 w-full max-w-md mx-auto space-y-4">
      {/* Header (same as the other tabs), date picker on its own row */}
      <div className="-mx-5">
        <ScreenHeader eyebrow="Meals & calories" title="Nutrition" onOpenProfile={onOpenProfile} />
      </div>
      <DateFilterBar selectedDate={selectedDate} onDateChange={setSelectedDate} />

      {/* Day header: calories eaten and macros */}
      <Card className="p-4" aria-label="Eaten this day">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <span className="w-2 h-2 rounded-full bg-calories" aria-hidden="true" />
              {filterType === 'all' ? 'Calories eaten' : `${filterLabel} calories`}
            </p>
            {isInitialLoading ? (
              <Skeleton className="mt-2 h-8 w-28" />
            ) : (
              <p className="mt-1 flex items-baseline gap-1.5">
                <span className="text-[34px] leading-none font-extrabold tracking-tight text-fg tabular-nums">
                  {totalCals.toLocaleString()}
                </span>
                <span className="text-sm font-semibold text-muted">kcal</span>
              </p>
            )}
          </div>
          {!isInitialLoading && (
            <span className="shrink-0 h-7 px-2.5 rounded-full bg-calories/20 text-calories-ink text-xs font-bold flex items-center tabular-nums">
              {filtered.length} {filtered.length === 1 ? 'meal' : 'meals'}
            </span>
          )}
        </div>

        {/* Where the calories came from */}
        <div className="mt-4 flex h-2 gap-0.5 rounded-full overflow-hidden bg-elevated" aria-hidden="true">
          {!isInitialLoading &&
            hasMacros &&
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
              {isInitialLoading ? (
                <Skeleton className="mt-1.5 h-5 w-10" />
              ) : (
                <p className="mt-1 text-lg leading-tight font-extrabold text-fg tabular-nums">
                  {Math.round(m.grams)}
                  <span className="ml-0.5 text-xs font-semibold text-muted">g</span>
                </p>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Meal-type filter */}
      <div className="-mx-5 px-5 py-0.5 flex gap-2 overflow-x-auto no-scrollbar" role="group" aria-label="Filter by meal">
        {MEAL_TABS.map((tab) => (
          <Chip key={tab.value} selected={filterType === tab.value} onClick={() => setFilterType(tab.value)}>
            {tab.label}
          </Chip>
        ))}
      </div>

      {/* Meals */}
      {isInitialLoading ? (
        <div className="space-y-3 w-full" aria-hidden="true">
          {[1, 2, 3].map((n) => (
            <Card key={n} as="div" className="p-3 flex gap-3">
              <Skeleton className="w-24 h-24 shrink-0" />
              <div className="flex-1 space-y-2.5 py-1">
                <Skeleton className="h-3 w-20" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-24" />
              </div>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            icon={Utensils}
            title={filterType === 'all' ? 'Nothing logged yet' : `No ${filterType} logged`}
            body={
              filterType === 'all'
                ? `Meals you log for ${dateLabel} will show up here.`
                : `There is no ${filterType} for ${dateLabel}.`
            }
            actionLabel="Log a meal"
            onAction={onOpenAddMeal}
          />
        </Card>
      ) : (
        <div className="space-y-3 w-full">
          {filtered.map((meal) => {
            const mealDate = new Date(meal.meal_time);
            const isToday = mealDate.toDateString() === new Date().toDateString();
            const timeLabel = isToday
              ? mealDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : `${mealDate.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${mealDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

            return (
              <Card
                key={meal.id}
                as="article"
                onClick={() => {
                  setSelectedMeal(meal);
                  setIsDetailsOpen(true);
                }}
                className="p-3 flex gap-3 w-full cursor-pointer transition-transform active:scale-[0.98]"
              >
                {/* Photo */}
                <div className="relative shrink-0 w-24 h-24 rounded-2xl overflow-hidden bg-calories/15">
                  {meal.image_url ? (
                    <img
                      src={meal.image_url}
                      alt={meal.description || 'Meal photo'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-calories-ink">
                      <Utensils className="w-7 h-7" aria-hidden="true" />
                    </div>
                  )}
                  {meal.source === 'photo' && (
                    <span
                      title="AI camera scan"
                      className="absolute bottom-1.5 left-1.5 w-6 h-6 rounded-full bg-black/50 flex items-center justify-center text-white"
                    >
                      <Camera className="w-3 h-3" />
                    </span>
                  )}
                </div>

                <div className="flex-1 min-w-0 flex flex-col">
                  <div className="flex items-start gap-1">
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-semibold text-muted truncate">
                        <span className="capitalize">{meal.meal_type}</span> · {timeLabel}
                      </p>
                      <h3
                        className="mt-0.5 text-[15px] leading-snug font-bold text-fg line-clamp-2 break-words"
                        title={meal.description || undefined}
                      >
                        {meal.description || 'Logged Meal'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm(`Delete "${meal.description || 'this meal'}"?`)) {
                          handleDelete(meal.id);
                        }
                      }}
                      className="-mt-2 -mr-2 w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-subtle hover:text-red-ink hover:bg-danger/20 transition-colors cursor-pointer"
                      title="Delete meal"
                      aria-label={`Delete ${meal.description || 'this meal'}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="mt-auto pt-1.5">
                    <p className="flex items-baseline gap-1">
                      <span className="text-lg leading-none font-extrabold text-fg tabular-nums">{(Number(meal.calories) || 0).toLocaleString()}</span>
                      <span className="text-xs font-semibold text-muted">kcal</span>
                      {meal.items && meal.items.length > 0 && (
                        <span className="ml-auto text-[11px] font-medium text-subtle tabular-nums">
                          {meal.items.length} {meal.items.length === 1 ? 'item' : 'items'}
                        </span>
                      )}
                    </p>
                    <p className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] font-semibold text-muted tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-protein" aria-hidden="true" />P {Math.round(Number(meal.protein_g) || 0)}g
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-carbs" aria-hidden="true" />C {Math.round(Number(meal.carbs_g) || 0)}g
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-1.5 h-1.5 rounded-full bg-fat" aria-hidden="true" />F {Math.round(Number(meal.fat_g) || 0)}g
                      </span>
                    </p>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* DEDICATED MEAL DETAILS SHEET WITH SLIDE-DOWN GESTURE */}
      <MealDetailsModal
        meal={selectedMeal}
        isOpen={isDetailsOpen}
        onClose={() => setIsDetailsOpen(false)}
        onDelete={handleDelete}
        onMove={handleMove}
      />

      {/* Confirmation after moving a meal, with a shortcut to the destination day */}
      {moveNotice && (
        <div
          role="status"
          className="glass fixed left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-2rem)] max-w-sm rounded-[var(--radius-card)] text-fg pl-4 pr-1.5 py-1.5 flex items-center justify-between gap-2 animate-fadeIn"
          style={{ bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px) + 12px)' }}
        >
          <span className="flex items-center gap-2 text-sm font-semibold min-w-0">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-activity-ink" />
            <span className="truncate">Moved to {moveNotice.label}</span>
          </span>
          <span className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => {
                setSelectedDate(moveNotice.date);
                setMoveNotice(null);
              }}
              className="h-10 px-3 rounded-full text-sm font-bold text-green-ink cursor-pointer"
            >
              View
            </button>
            <button
              type="button"
              onClick={() => setMoveNotice(null)}
              aria-label="Dismiss"
              className="h-10 w-10 rounded-full flex items-center justify-center text-muted hover:text-fg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </span>
        </div>
      )}
    </div>
  );
}
