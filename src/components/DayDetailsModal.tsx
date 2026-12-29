'use client';

import React, { useState, useRef } from 'react';
import {
  X,
  Dumbbell,
  Utensils,
  Flame,
  Heart,
  Zap,
  ChevronDown,
  Plus,
  Calendar,
  Moon,
  Droplets,
} from 'lucide-react';
import { Meal, ExerciseLog, DailySummary } from '@/types/database';
import { WorkoutRoutine } from '@/types/routine';
import { Card, EmptyState } from '@/components/ui';
import { DayMuscleMap } from './workout/DayMuscleMap';
import { ExerciseThumbnail } from './ExerciseThumbnail';

interface DayDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  dateStr: string; // YYYY-MM-DD
  summary: DailySummary | null;
  meals: Meal[];
  exercises: ExerciseLog[];
  routine: WorkoutRoutine | null;
  isToday: boolean;
  onOpenAddMeal?: () => void;
  onOpenAddExercise?: () => void;
}

export function DayDetailsModal({
  isOpen,
  onClose,
  dateStr,
  summary,
  meals,
  exercises,
  routine,
  isToday,
  onOpenAddMeal,
  onOpenAddExercise,
}: DayDetailsModalProps) {
  const [expandedMealId, setExpandedMealId] = useState<string | null>(null);
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [isEntering, setIsEntering] = useState(true);
  const startYRef = React.useRef(0);
  const currentDragYRef = React.useRef(0);
  const scrollRef = React.useRef<HTMLDivElement>(null);

  // Keep ref synchronized with state for event handlers
  currentDragYRef.current = dragY;
  // Ref mirror of isDragging to avoid async state lag causing over-scroll jump
  const isDraggingRef = useRef(false);


  // Lock body scroll while modal is open to prevent background page from scrolling
  React.useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      document.body.style.touchAction = 'none';
    }
    return () => {
      document.body.style.overflow = '';
      document.body.style.touchAction = '';
    };
  }, [isOpen]);

  // Trigger smooth entrance slide-up animation when modal opens
  React.useEffect(() => {
    if (isOpen) {
      setIsEntering(true);
      setIsClosing(false);
      setDragY(0);
      setIsDragging(false);

      const timer = setTimeout(() => {
        setIsEntering(false);
      }, 20);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);


  const triggerClose = () => {
    setIsClosing(true);
    setIsDragging(false);
    setTimeout(() => {
      onClose();
      setIsClosing(false);
      setDragY(0);
    }, 220);
  };

  const handleTouchStart = (e: React.TouchEvent, fromHeader = false) => {
    // Only allow drag-down if content is at top or if initiating from header/handle
    if (!fromHeader && scrollRef.current && scrollRef.current.scrollTop > 5) return;
    startYRef.current = e.touches[0].clientY;
    isDraggingRef.current = true;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent, fromHeader = false) => {
    if (!isDraggingRef.current) return;
    const currentY = e.touches[0].clientY;
    const delta = currentY - startYRef.current;

    if (delta > 0) {
      setDragY(delta);
    } else {
      // Swiping up inside scrollable content — cancel sheet drag, let native scroll work
      if (!fromHeader) {
        isDraggingRef.current = false;
        setIsDragging(false);
        setDragY(0);
      } else {
        setDragY(0);
      }
    }
  };

  const handleTouchEnd = () => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    setIsDragging(false);
    if (currentDragYRef.current > 80) {
      triggerClose();
    } else {
      setDragY(0);
    }
  };


  const handleMouseDown = (e: React.MouseEvent) => {
    startYRef.current = e.clientY;
    setIsDragging(true);
  };

  // Window-level mouse listener for smooth desktop drag-down
  React.useEffect(() => {
    if (!isDragging) return;

    const onMouseMove = (e: MouseEvent) => {
      const delta = e.clientY - startYRef.current;
      if (delta > 0) {
        setDragY(delta);
      } else {
        setDragY(0);
      }
    };

    const onMouseUp = () => {
      isDraggingRef.current = false;
      setIsDragging(false);
      if (currentDragYRef.current > 80) {
        triggerClose();
      } else {
        setDragY(0);
      }
    };


    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isDragging]);

  if (!isOpen) return null;

  // Format date display
  const [y, m, d] = dateStr.split('-').map(Number);
  const dateObj = new Date(y, m - 1, d);
  const formattedDate = dateObj.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const hasExercises = exercises.length > 0;

  return (
    <>
      {/* Backdrop: bounded above bottom navigation */}
      <div
        onClick={triggerClose}
        className={`fixed md:absolute top-0 left-0 right-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity duration-200 cursor-pointer ${
          isClosing ? 'opacity-0' : 'opacity-100'
        }`}
        style={{
          bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))',
        }}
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
          style={{
            transform: isClosing
              ? 'translateY(100%)'
              : isEntering
              ? 'translateY(100%)'
              : `translateY(${dragY}px)`,
            transition: isDragging ? 'none' : 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          className="pointer-events-auto relative z-10 w-full max-w-md bg-card border-t border-x border-b-0 border-line/60 rounded-t-[28px] rounded-b-none max-h-[var(--sheet-max-h)] flex flex-col shadow-2xl overflow-hidden will-change-transform"
        >
        {/* iOS Drag Handle */}
        <div
          onTouchStart={(e) => handleTouchStart(e, true)}
          onTouchMove={(e) => handleTouchMove(e, true)}
          onTouchEnd={handleTouchEnd}
          onMouseDown={handleMouseDown}
          className="flex flex-col items-center justify-center pt-2.5 pb-1 cursor-grab active:cursor-grabbing w-full touch-none select-none"
        >
          <div className="w-10 h-1.5 rounded-full bg-elevated-2" />
        </div>

        {/* Modal Top Header */}
        <div
          onTouchStart={(e) => handleTouchStart(e, true)}
          onTouchMove={(e) => handleTouchMove(e, true)}
          onTouchEnd={handleTouchEnd}
          onMouseDown={handleMouseDown}
          className="flex items-center justify-between px-5 py-2.5 border-b border-line/60 cursor-grab active:cursor-grabbing touch-none select-none"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 shrink-0 rounded-full bg-accent/20 flex items-center justify-center text-green-ink">
              <Calendar className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-fg tracking-tight leading-snug">Day details</h2>
              <p className="text-xs text-muted truncate">{formattedDate}</p>
            </div>
          </div>
          <button
            onClick={triggerClose}
            className="w-10 h-10 shrink-0 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg transition-colors cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div
          ref={scrollRef}
          onTouchStart={(e) => handleTouchStart(e, false)}
          onTouchMove={(e) => handleTouchMove(e, false)}
          onTouchEnd={handleTouchEnd}
          className="flex-1 overflow-y-auto px-5 py-4 pb-6 sm:pb-8 space-y-4 overscroll-contain"
        >
          {/* Status and the day's numbers */}
          <Card className="p-4">
            <div className="flex items-start gap-3">
              <div
                className={`w-11 h-11 shrink-0 rounded-2xl flex items-center justify-center ${
                  hasExercises
                    ? 'bg-activity/20 text-activity-ink'
                    : routine
                    ? 'bg-accent/20 text-green-ink'
                    : 'bg-info/20 text-blue-ink'
                }`}
                aria-hidden="true"
              >
                {hasExercises ? (
                  <Dumbbell className="w-5 h-5" />
                ) : routine ? (
                  <Zap className="w-5 h-5" />
                ) : (
                  <Heart className="w-5 h-5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold text-fg leading-snug break-words">
                  {hasExercises ? 'Workout logged' : routine ? routine.title : 'Rest and recovery day'}
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  {isToday ? 'Today' : formattedDate}
                  {hasExercises && ` · ${exercises.length} ${exercises.length === 1 ? 'exercise' : 'exercises'}`}
                </p>
              </div>
              <span
                className={`shrink-0 h-7 px-2.5 rounded-full text-xs font-bold flex items-center ${
                  hasExercises
                    ? 'bg-success/20 text-activity-ink'
                    : routine
                    ? 'bg-accent/20 text-green-ink'
                    : 'bg-info/20 text-blue-ink'
                }`}
              >
                {hasExercises ? 'Completed' : routine ? 'Scheduled' : 'Rest day'}
              </span>
            </div>

            {/* Quick Metrics */}
            <div className="mt-4 grid grid-cols-3 gap-2">
              {[
                { label: 'Eaten', value: summary?.calories_consumed || 0, unit: 'kcal', dot: 'bg-calories', tint: 'bg-calories/15' },
                { label: 'Burned', value: summary?.calories_burned || 0, unit: 'kcal', dot: 'bg-activity', tint: 'bg-activity/15' },
                { label: 'Protein', value: summary?.protein_consumed || 0, unit: 'g', dot: 'bg-protein', tint: 'bg-protein/15' },
              ].map((s) => (
                <div key={s.label} className={`rounded-2xl p-3 min-w-0 ${s.tint}`}>
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-fg-soft">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${s.dot}`} aria-hidden="true" />
                    {s.label}
                  </p>
                  <p className="mt-1 text-base leading-tight font-extrabold text-fg tabular-nums">
                    {s.value.toLocaleString()}
                    <span className="ml-0.5 text-[11px] font-semibold text-muted">{s.unit}</span>
                  </p>
                </div>
              ))}
            </div>
          </Card>

          {/* SCHEDULED ROUTINE MOVEMENTS (If day has routine prescribed & not completed yet) */}
          {routine && !hasExercises && (
            <Card className="overflow-hidden">
              <div className="p-4 pb-3">
                <h4 className="text-sm font-bold text-fg">Planned workout</h4>
                <p className="mt-0.5 text-xs text-muted">
                  {routine.focus || 'Training'} · {routine.exercises.length} movements
                </p>
                <p className="mt-2 text-[13px] text-fg-soft leading-relaxed">
                  This day is programmed for strength training. Complete your movements with controlled tempo and rest 60–90 seconds between sets.
                </p>
              </div>

              {/* Exercises List */}
              <div className="divide-y divide-line/60 border-t border-line/60">
                {routine.exercises.map((ex, idx) => (
                  <div key={ex.id || idx} className="px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-11 h-11 rounded-xl overflow-hidden bg-elevated shrink-0">
                        <ExerciseThumbnail exercise={ex} aspectRatio="1/1" className="w-full h-full" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-fg truncate">{ex.name}</p>
                        <p className="text-xs text-muted truncate">{ex.target_muscle}</p>
                      </div>
                    </div>
                    <span className="text-[13px] font-bold text-fg tabular-nums shrink-0">
                      {ex.sets} × {ex.reps}
                    </span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          {/* REST DAY GUIDELINE (If no workout routine scheduled & no workout logged) */}
          {!routine && !hasExercises && (
            <section className="rounded-[var(--radius-card)] bg-info/15 p-4">
              <h4 className="text-sm font-bold text-blue-ink">Make the most of a rest day</h4>
              <p className="mt-1 text-[13px] text-fg-soft leading-relaxed">
                No workout routine is scheduled for this day. Muscles rebuild and strengthen during recovery. Prioritize hydration, adequate protein intake, light walking, and 7–8 hours of restorative sleep.
              </p>
              <ul className="mt-3 grid grid-cols-2 gap-2 text-xs font-semibold text-fg">
                {[
                  { icon: Droplets, label: '2.5L+ hydration' },
                  { icon: Flame, label: 'Enough protein' },
                  { icon: Heart, label: 'Light 15m walk' },
                  { icon: Moon, label: '7–8h deep sleep' },
                ].map(({ icon: Icon, label }) => (
                  <li key={label} className="px-3 py-2.5 rounded-2xl bg-card flex items-center gap-2 min-w-0">
                    <Icon className="w-4 h-4 text-blue-ink shrink-0" aria-hidden="true" />
                    <span className="min-w-0">{label}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Muscles worked this day (same anatomy map as the Workout tab) */}
          <DayMuscleMap key={dateStr} exercises={exercises} routine={routine} />

          {/* LOGGED MEALS ON THIS SPECIFIC DAY */}
          <section className="space-y-2" aria-label="Meals">
            <div className="flex items-center justify-between gap-3 px-1">
              <h4 className="text-sm font-bold text-fg">
                Meals <span className="font-semibold text-muted">{meals.length}</span>
              </h4>
              {isToday && onOpenAddMeal && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenAddMeal();
                  }}
                  className="h-10 px-2 -mr-2 text-xs text-green-ink font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Log meal
                </button>
              )}
            </div>

            {meals.length === 0 ? (
              <Card as="div">
                <EmptyState
                  compact
                  icon={Utensils}
                  title="No meals logged"
                  body={isToday ? 'Meals you log today will show up here.' : 'There are no meals for this day.'}
                />
              </Card>
            ) : (
              <Card as="div" className="divide-y divide-line/60 overflow-hidden">
                {meals.map((m) => {
                  const isExpanded = expandedMealId === m.id;

                  return (
                    <div key={m.id}>
                      <div
                        onClick={() => setExpandedMealId(isExpanded ? null : m.id)}
                        className="p-3 flex items-center gap-3 cursor-pointer hover:bg-elevated/40 transition-colors"
                      >
                        {m.image_url ? (
                          <img
                            src={m.image_url}
                            alt={m.description || 'Meal'}
                            className="w-14 h-14 shrink-0 rounded-2xl object-cover"
                          />
                        ) : (
                          <div className="w-14 h-14 shrink-0 rounded-2xl bg-calories/15 flex items-center justify-center text-calories-ink">
                            <Utensils className="w-5 h-5" aria-hidden="true" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold text-muted">
                            <span className="capitalize">{m.meal_type}</span> ·{' '}
                            {new Date(m.meal_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </p>
                          <p className="text-sm font-semibold text-fg truncate">{m.description}</p>
                          <p className="text-xs text-fg-soft tabular-nums">
                            <span className="font-bold text-fg">{(Number(m.calories) || 0).toLocaleString()}</span> kcal
                          </p>
                        </div>

                        <ChevronDown
                          className={`w-5 h-5 shrink-0 text-subtle transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                          aria-hidden="true"
                        />
                      </div>

                      {/* Expanded details */}
                      {isExpanded && (
                        <div className="px-3 pb-3 space-y-2.5">
                          <div className="grid grid-cols-3 gap-2">
                            {[
                              { label: 'Protein', grams: m.protein_g, dot: 'bg-protein', tint: 'bg-protein/15' },
                              { label: 'Carbs', grams: m.carbs_g, dot: 'bg-carbs', tint: 'bg-carbs/15' },
                              { label: 'Fat', grams: m.fat_g, dot: 'bg-fat', tint: 'bg-fat/15' },
                            ].map((x) => (
                              <div key={x.label} className={`rounded-2xl px-3 py-2 min-w-0 ${x.tint}`}>
                                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-fg-soft">
                                  <span className={`w-2 h-2 rounded-full shrink-0 ${x.dot}`} aria-hidden="true" />
                                  {x.label}
                                </p>
                                <p className="text-sm font-bold text-fg tabular-nums">{x.grams}g</p>
                              </div>
                            ))}
                          </div>

                          {m.items && m.items.length > 0 && (
                            <ul className="px-3 py-2.5 rounded-2xl bg-elevated/60 space-y-1.5">
                              {m.items.map((it) => (
                                <li key={it.id} className="flex items-baseline justify-between gap-3 text-xs">
                                  <span className="min-w-0 text-fg-soft break-words">
                                    {it.name} {it.estimated_quantity ? `(${it.estimated_quantity} ${it.estimated_unit || ''})` : ''}
                                  </span>
                                  <span className="shrink-0 font-semibold text-fg tabular-nums">{it.calories} kcal</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </Card>
            )}
          </section>
        </div>
        </div>
      </div>
    </>
  );
}
