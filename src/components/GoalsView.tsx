'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  ChevronRight,
  Info,
  X,
  Check,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { activityFromWorkouts, type ActivityEvidence } from '@/lib/activity-level';
import { useAuth } from '@/lib/auth-context';
import { DataService } from '@/lib/data-service';
import { NuviaCache } from '@/lib/nuvia-cache';
import {
  calculateTargets,
  getUserCalculationContext,
  ACTIVITY_LABELS,
  CalculationResult,
  getStoredWeeklyPace,
  storeWeeklyPace,
  cleanDietaryPreference,
  describeMissingFields,
  isSavedTargetOutOfDate,
  goalUsesPace,
  getActivePlan,
} from '@/lib/calculator';
import { goalDate } from '@/lib/weekly-goal';
import { ActivityLevel, UserGoal, Profile, Goal } from '@/types/database';
import { WeeklyPacePicker, formatReachDate } from './goals/WeeklyPacePicker';
import { TabType } from './Navigation';
import { ScreenHeader } from './ScreenHeader';
import { Card } from './ui';

interface GoalsViewProps {
  onNavigateTab?: (tab: TabType) => void;
}

const GOAL_OPTIONS: { id: UserGoal; label: string; desc: string }[] = [
  { id: 'recomposition', label: 'Lose fat & build muscle', desc: 'Body recomposition: high protein to lose fat while building muscle' },
  { id: 'lose_weight', label: 'Lose weight', desc: 'Calorie deficit to burn fat steadily' },
  { id: 'build_muscle', label: 'Build muscle', desc: 'Lean surplus with elevated protein' },
  { id: 'maintain_weight', label: 'Maintain', desc: 'Sustain current weight & stay energized' },
  { id: 'gain_weight', label: 'Gain weight', desc: 'Calorie surplus for healthy weight gain' },
];

const GOAL_LABELS: Record<UserGoal, string> = {
  recomposition: 'Lose fat & build muscle',
  lose_weight: 'Lose weight',
  maintain_weight: 'Maintain weight',
  build_muscle: 'Build muscle',
  gain_weight: 'Gain weight',
};

const keptActivityKey = (uid: string | undefined) => `nuvia_kept_activity_${uid || 'demo'}`;

const signedKcal = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toLocaleString()} kcal`;

/** Bottom sheet for the editors: same placement as the shared sheet, above the nav. */
function GoalSheet({
  title,
  subtitle,
  onClose,
  footer,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <div
        className="fixed md:absolute top-0 left-0 right-0 z-40 bg-black/40 transition-opacity animate-fadeIn"
        style={{ bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))' }}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="fixed md:absolute left-0 right-0 z-45 flex items-end justify-center p-0 pointer-events-none"
        style={{ bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))' }}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto w-full max-w-md bg-card border-t border-x border-b-0 border-line/60 rounded-t-[20px] rounded-b-none max-h-[var(--sheet-max-h)] flex flex-col animate-slideUp"
        >
          <div className="flex items-start justify-between gap-3 px-5 pt-5 pb-3 shrink-0">
            <div className="min-w-0">
              <h3 className="text-lg font-bold text-fg tracking-tight leading-snug">{title}</h3>
              {subtitle && <p className="text-xs text-muted mt-0.5">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg shrink-0 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 pb-4 space-y-4">{children}</div>
          <div className="px-5 pt-3 pb-5 border-t border-line/60 shrink-0 flex gap-2">{footer}</div>
        </div>
      </div>
    </>
  );
}

/** One selectable row in an editor sheet. */
function OptionRow({
  label,
  desc,
  selected,
  onSelect,
}: {
  label: string;
  desc: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`w-full px-4 py-3 rounded-2xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
        selected ? 'bg-accent/15 border-accent' : 'bg-elevated border-transparent'
      }`}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-fg">{label}</span>
        <span className="block text-xs text-muted mt-0.5 leading-relaxed">{desc}</span>
      </span>
      <span
        aria-hidden="true"
        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
          selected ? 'bg-accent text-on-accent' : 'border-2 border-elevated-2'
        }`}
      >
        {selected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
      </span>
    </button>
  );
}

/** What the open editor would change the calorie target to. */
function TargetPreview({ label, calories, note }: { label: string; calories: number; note: string }) {
  return (
    <div className="p-4 rounded-2xl bg-elevated flex items-center justify-between gap-3">
      <div>
        <p className="text-xs font-semibold text-muted">{label}</p>
        <p className="mt-1 text-xl font-extrabold text-fg tabular-nums leading-none">
          {calories.toLocaleString()} <span className="text-xs font-semibold text-muted">kcal a day</span>
        </p>
      </div>
      <span className="text-xs font-semibold text-fg-soft tabular-nums text-right">{note}</span>
    </div>
  );
}

export function GoalsView({ onNavigateTab }: GoalsViewProps) {
  const { user, profile, goals, refreshProfileAndGoals } = useAuth();

  // Weekly pace the user chose (kept on this device; default 0.5)
  const [paceVersion, setPaceVersion] = useState(0);
  const currentPace = useMemo(
    () => getStoredWeeklyPace(profile),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile, paceVersion]
  );

  // Current authoritative calculation
  const calcContext = useMemo(
    () => getUserCalculationContext(profile, goals, currentPace),
    [profile, goals, currentPace]
  );
  const currentCalc: CalculationResult = useMemo(
    () => calculateTargets(calcContext),
    [calcContext]
  );

  // Active goal targets (prefer goals row, fall back to authoritative calculation)
  const calorieTarget = goals?.calorie_target || currentCalc.calorie_target;
  const proteinTarget = goals?.protein_target || currentCalc.protein_target;
  const carbTarget = goals?.carbohydrate_target || currentCalc.carbohydrate_target;
  const fatTarget = goals?.fat_target || currentCalc.fat_target;
  const currentWeight = calcContext.weight_kg;
  // No target weight saved yet -> treat it as "stay at current weight" instead of inventing one
  const targetWeight = calcContext.target_weight_kg || currentWeight;
  const goalType = calcContext.goal;
  const currentActivity = calcContext.activity_level;
  const usesPace = goalUsesPace(goalType);

  // What the saved target means against today's maintenance estimate
  const shownAdjustment = calorieTarget - currentCalc.tdee;
  const plan = getActivePlan(goals, currentCalc, calcContext.calorie_adjustment_kcal);
  const shownPace = plan.paceKg;
  // Saved numbers no longer match what the current body details give
  const targetOutOfDate = isSavedTargetOutOfDate(goals, currentCalc);
  const missingDetails = describeMissingFields(calcContext.missing_fields);

  // Sheet / Modal States
  const [showWhySheet, setShowWhySheet] = useState(false);
  const [activeEditor, setActiveEditor] = useState<'goal' | 'target_weight' | 'activity' | 'pace' | null>(null);

  // Does the chosen activity level match the workouts actually logged?
  const [evidence, setEvidence] = useState<ActivityEvidence | null>(null);
  const [keptLevel, setKeptLevel] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    DataService.getExerciseLogs(user?.id)
      .then((logs) => {
        if (cancelled) return;
        setEvidence(activityFromWorkouts(logs));
        setKeptLevel(localStorage.getItem(keptActivityKey(user?.id)));
      })
      .catch((e) => console.warn('[Goals] workout check failed:', e));
    return () => {
      cancelled = true;
    };
  }, [user?.id]);
  const activityMismatch =
    evidence && evidence.level !== currentActivity && keptLevel !== `${currentActivity}>${evidence.level}` ? evidence : null;
  const matchedCalc = activityMismatch ? calculateTargets({ ...calcContext, activity_level: activityMismatch.level }) : null;

  // Edit draft states
  const [draftGoal, setDraftGoal] = useState<UserGoal>(goalType);
  const [draftWeight, setDraftWeight] = useState<number>(targetWeight);
  const [draftActivity, setDraftActivity] = useState<ActivityLevel>(currentActivity);
  const [draftPace, setDraftPace] = useState<number>(currentPace);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  // Recalculation notification banner
  const [recalcNotice, setRecalcNotice] = useState<{
    prevCal: number;
    newCal: number;
  } | null>(null);

  // Live preview for goal selector or editor modal
  // Only the editor that is open contributes its draft; everything else stays as saved.
  const previewCalc = useMemo(() => {
    return calculateTargets({
      ...calcContext,
      goal: activeEditor === 'goal' ? draftGoal : calcContext.goal,
      target_weight_kg: activeEditor === 'target_weight' ? draftWeight : calcContext.target_weight_kg,
      activity_level: activeEditor === 'activity' ? draftActivity : calcContext.activity_level,
      weekly_pace_kg: activeEditor === 'pace' ? draftPace : calcContext.weekly_pace_kg,
    });
  }, [calcContext, activeEditor, draftGoal, draftWeight, draftActivity, draftPace]);

  // Commit updated configuration
  const handleSavePlan = async (overrides?: {
    goal?: UserGoal;
    target_weight_kg?: number;
    activity_level?: ActivityLevel;
    weekly_pace_kg?: number;
  }) => {
    // Anything not being changed keeps its saved value (never a leftover draft
    // from an editor the user opened and cancelled).
    const pace = overrides?.weekly_pace_kg ?? currentPace;

    setSaving(true);
    setSaveError(false);
    try {
      const prevCal = calorieTarget;
      const profileId = user?.id || profile?.id || DataService.getDemoUserId();

      // Start from what the account has now. This screen may have been open since
      // before the plan was changed somewhere else.
      const [liveProfile, liveGoals] = await Promise.all([DataService.getProfile(profileId), DataService.getGoals(profileId)]);
      const live = getUserCalculationContext(liveProfile ?? profile, liveGoals ?? goals, currentPace);

      // Recalculate authoritative targets
      const newCalc = calculateTargets({
        ...live,
        ...overrides,
        weekly_pace_kg: pace,
      });

      // 1. Only what was changed goes to the profile. The pace is kept on the device.
      const { goal, target_weight_kg, activity_level } = overrides || {};
      const changes = Object.fromEntries(
        Object.entries({ goal, target_weight_kg, activity_level }).filter(([, v]) => v !== undefined),
      ) as Partial<Profile>;
      // Throws when it wasn't stored, so the goal and the calories can never disagree.
      if (Object.keys(changes).length > 0) {
        const stored = await DataService.updateProfile(profileId, changes);
        if (goal && stored.goal !== goal) throw new Error('The plan was not stored');
      }
      storeWeeklyPace(profileId, pace);
      setPaceVersion((v) => v + 1);

      // 2. The targets that follow from it
      await DataService.updateGoals(profileId, {
        calorie_target: newCalc.calorie_target,
        protein_target: newCalc.protein_target,
        carbohydrate_target: newCalc.carbohydrate_target,
        fat_target: newCalc.fat_target,
        exercise_minutes_target: newCalc.exercise_minutes_target,
        ...(target_weight_kg !== undefined ? { target_weight_kg } : {}),
      });

      // 3. Invalidate Today / Dashboard caches so Today immediately reflects new targets
      NuviaCache.invalidatePrefix('today-');

      // 4. Refresh global AuthContext
      await refreshProfileAndGoals();

      // 5. Trigger notification banner if calories changed
      if (prevCal !== newCalc.calorie_target) {
        setRecalcNotice({
          prevCal,
          newCal: newCalc.calorie_target,
        });
      }

      setActiveEditor(null);
    } catch (err) {
      console.error('Failed to update goal settings:', err);
      setActiveEditor(null);
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  };

  // Weight Progress calculations
  const weightDiff = Math.round(Math.abs(currentWeight - targetWeight) * 10) / 10;
  const isLosing = targetWeight < currentWeight;
  const isGaining = targetWeight > currentWeight;
  const isAtGoal = currentWeight === targetWeight;
  // Goal and target weight point in opposite directions (e.g. "lose weight" with a higher target)
  const goalConflictsWithTarget =
    (shownAdjustment < 0 && isGaining) || (shownAdjustment > 0 && isLosing);
  // Time to goal uses the same pace the calorie target delivers
  const reachDate = goalConflictsWithTarget ? null : goalDate(currentWeight, targetWeight, plan.paceKg, plan.direction);
  const previewReachDate = goalDate(
    currentWeight,
    targetWeight,
    previewCalc.expected_pace_kg,
    previewCalc.adjustment < 0 ? -1 : previewCalc.adjustment > 0 ? 1 : 0
  );

  // Macro calorie percentages
  const proteinCals = proteinTarget * 4;
  const carbCals = carbTarget * 4;
  const fatCals = fatTarget * 9;
  const totalMacroCals = proteinCals + carbCals + fatCals || calorieTarget;
  const proteinPct = Math.round((proteinCals / totalMacroCals) * 100);
  const carbPct = Math.round((carbCals / totalMacroCals) * 100);
  const fatPct = Math.round((fatCals / totalMacroCals) * 100);

  // Goal name formatted
  const goalLabel = GOAL_LABELS[goalType] || 'Maintain weight';

  const maintenance = currentCalc.tdee;
  const macros = [
    { label: 'Protein', grams: proteinTarget, pct: proteinPct, dot: 'bg-protein' },
    { label: 'Carbs', grams: carbTarget, pct: carbPct, dot: 'bg-carbs' },
    { label: 'Fat', grams: fatTarget, pct: fatPct, dot: 'bg-fat' },
  ];

  const editorFooter = (saveLabel: string, savingLabel: string, onSave: () => void) => (
    <>
      <button type="button" onClick={() => setActiveEditor(null)} className="flex-1 h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm transition-colors cursor-pointer">
        Cancel
      </button>
      <button type="button" onClick={onSave} disabled={saving} className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer">
        {saving ? savingLabel : saveLabel}
      </button>
    </>
  );

  return (
    <div className="flex-1 flex flex-col pb-28 px-5 pt-4 w-full max-w-md mx-auto space-y-5 animate-fadeIn">
      {/* ── TOP HEADER ─────────────────────────────────────────────────── */}
      <div className="-mx-5">
        <ScreenHeader
          title="Goals"
          onOpenProfile={onNavigateTab ? () => onNavigateTab('profile') : undefined}
        />
      </div>

      {/* ── RECALCULATION NOTIFICATION BANNER ───────────────────────────── */}
      {recalcNotice && (
        <div role="status" className="p-4 pr-2 rounded-2xl bg-success/25 flex items-start gap-3 animate-fadeIn">
          <CheckCircle2 className="w-5 h-5 text-activity-ink shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-fg">Calorie target updated</p>
            <p className="text-[13px] text-fg-soft mt-0.5 tabular-nums">
              {recalcNotice.prevCal.toLocaleString()} → {recalcNotice.newCal.toLocaleString()} kcal, on every screen.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setRecalcNotice(null)}
            aria-label="Dismiss"
            className="w-10 h-10 -mt-2 rounded-full flex items-center justify-center text-muted hover:text-fg shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {saveError && (
        <p role="alert" className="p-4 rounded-2xl bg-danger/20 text-[13px] font-medium text-red-ink leading-relaxed">
          Nuvia could not save that change, so your plan is still the same. Check your connection and try again.
        </p>
      )}

      {/* ── MISSING BODY DETAILS: numbers below are only an estimate ─────── */}
      {missingDetails && (
        <div className="p-4 rounded-[var(--radius-card)] bg-warn-soft flex items-start gap-3">
          <Info className="w-5 h-5 text-orange-ink shrink-0" />
          <div>
            <p className="text-sm font-bold text-fg">These numbers are a rough estimate</p>
            <p className="text-[13px] text-fg-soft mt-0.5 leading-relaxed">
              Add your {missingDetails} in Profile so Nuvia can work out your real targets.
            </p>
          </div>
        </div>
      )}

      {/* ── SAVED TARGET NO LONGER MATCHES CURRENT BODY DETAILS ──────────── */}
      {targetOutOfDate && !missingDetails && (
        <Card className="p-4 space-y-3.5">
          <div>
            <h2 className="text-[15px] font-bold text-fg">Your targets can be updated</h2>
            <p className="text-[13px] text-muted mt-0.5 leading-relaxed">With your current details, Nuvia suggests new numbers.</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'Now', kcal: calorieTarget, p: proteinTarget, c: carbTarget, ft: fatTarget },
              {
                label: 'Suggested',
                kcal: currentCalc.calorie_target,
                p: currentCalc.protein_target,
                c: currentCalc.carbohydrate_target,
                ft: currentCalc.fat_target,
              },
            ].map((t) => (
              <div key={t.label}>
                <p className="text-xs font-semibold text-muted">{t.label}</p>
                <p className="mt-1 text-lg font-extrabold text-fg tabular-nums leading-tight">
                  {t.kcal.toLocaleString()} <span className="text-xs font-semibold text-muted">kcal</span>
                </p>
                <ul className="mt-2 space-y-0.5 text-xs text-fg-soft tabular-nums">
                  <li>{t.p} g protein</li>
                  <li>{t.c} g carbs</li>
                  <li>{t.ft} g fat</li>
                </ul>
              </div>
            ))}
          </div>
          <button type="button" onClick={() => handleSavePlan({})} disabled={saving} className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer">
            {saving ? 'Updating…' : 'Use the new targets'}
          </button>
        </Card>
      )}

      {/* ── ACTIVITY LEVEL DOES NOT MATCH THE LOGGED WORKOUTS ────────────── */}
      {activityMismatch && matchedCalc && !missingDetails && (
        <Card className="p-4 space-y-3.5">
          <div>
            <h2 className="text-[15px] font-bold text-fg">Your activity level looks too {matchedCalc.tdee < currentCalc.tdee ? 'high' : 'low'}</h2>
            <p className="text-[13px] text-muted mt-1 leading-relaxed">
              It is set to {ACTIVITY_LABELS[currentActivity].label}, but you logged about {activityMismatch.workoutDaysPerWeek} workout{' '}
              {activityMismatch.workoutDaysPerWeek === 1 ? 'day' : 'days'} a week over the last {activityMismatch.weeks} weeks.{' '}
              {ACTIVITY_LABELS[activityMismatch.level].label} fits better and changes your target to{' '}
              <span className="font-bold text-fg tabular-nums">{matchedCalc.calorie_target.toLocaleString()} kcal</span>. Keep it if your job keeps you
              moving or you train without logging.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                const next = `${currentActivity}>${activityMismatch.level}`;
                try {
                  localStorage.setItem(keptActivityKey(user?.id), next);
                } catch {
                  /* storage unavailable */
                }
                setKeptLevel(next);
              }}
              className="h-12 px-5 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm transition-colors cursor-pointer"
            >
              Keep mine
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSavePlan({ activity_level: activityMismatch.level })}
              className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
            >
              {saving ? 'Updating…' : `Use ${ACTIVITY_LABELS[activityMismatch.level].label}`}
            </button>
          </div>
        </Card>
      )}

      {/* ── 1. YOUR PLAN: the goal, where it leads, and everything that can be changed ── */}
      <Card className="overflow-hidden">
        <div className="p-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[28px] leading-none font-bold text-fg tabular-nums tracking-tight">
              {currentWeight}
              <span className="ml-1 text-sm font-semibold text-muted tracking-normal">kg now</span>
            </p>
            <ArrowRight className="w-5 h-5 text-subtle shrink-0 self-center" aria-hidden="true" />
            <p className="text-[28px] leading-none font-bold text-fg tabular-nums tracking-tight">
              {targetWeight}
              <span className="ml-1 text-sm font-semibold text-muted tracking-normal">kg goal</span>
            </p>
          </div>
          <p className="mt-3 text-sm text-fg-soft leading-relaxed">
            {isAtGoal
              ? 'You are at your target weight.'
              : reachDate
              ? `${weightDiff} kg to ${isLosing ? 'lose' : 'gain'}. At ${plan.paceKg} kg a week you get there around ${formatReachDate(reachDate)}.`
              : `${weightDiff} kg to ${isLosing ? 'lose' : 'gain'}.`}
          </p>
          {goalConflictsWithTarget && (
            <p className="mt-3 text-[13px] text-orange-ink leading-relaxed">
              Your goal and your target weight point in different directions. Change one of them below.
            </p>
          )}
          {usesPace && !targetOutOfDate && currentCalc.limited_by !== 'none' && (
            <p className="mt-3 text-[13px] text-orange-ink leading-relaxed">
              You chose {currentPace} kg a week. That needs a bigger calorie{' '}
              {goalType === 'gain_weight' ? 'increase' : 'cut'} than Nuvia will suggest
              {currentCalc.limited_by === 'min_calories'
                ? ` (never below ${currentCalc.min_calories.toLocaleString()} kcal a day)`
                : ' (never more than a quarter of your maintenance)'}
              , so expect about {plan.paceKg} kg.
            </p>
          )}
        </div>

        <div className="border-t border-line divide-y divide-line">
          {[
            {
              key: 'pace',
              label: 'Weekly pace',
              value: usesPace ? `${currentPace} kg a week` : 'Not used for this goal',
              onOpen: () => {
                setDraftPace(currentPace);
                setActiveEditor('pace');
              },
            },
            {
              key: 'goal',
              label: 'Goal',
              value: goalLabel,
              onOpen: () => {
                setDraftGoal(goalType);
                setActiveEditor('goal');
              },
            },
            {
              key: 'target_weight',
              label: 'Target weight',
              value: `${targetWeight} kg`,
              onOpen: () => {
                setDraftWeight(targetWeight);
                setActiveEditor('target_weight');
              },
            },
            {
              key: 'activity',
              label: 'Activity level',
              value: ACTIVITY_LABELS[currentActivity]?.label || 'Not set',
              onOpen: () => {
                setDraftActivity(currentActivity);
                setActiveEditor('activity');
              },
            },
          ].map((row) => (
            <button
              key={row.key}
              type="button"
              onClick={row.onOpen}
              className="w-full min-h-[52px] px-5 py-3 flex items-center gap-3 text-left hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer"
            >
              <span className="shrink-0 text-sm text-muted">{row.label}</span>
              <span className="min-w-0 flex-1 text-right text-sm font-semibold text-fg">{row.value}</span>
              <ChevronRight className="w-4 h-4 text-subtle shrink-0" aria-hidden="true" />
            </button>
          ))}
        </div>
      </Card>

      {/* ── 2. DAILY TARGETS ───────────────────────────────────────────── */}
      <Card as="section" aria-label="Daily targets" className="p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-fg">Daily targets</h2>
          <button
            type="button"
            onClick={() => setShowWhySheet(true)}
            className="-my-3 py-3 text-xs font-semibold text-green-ink cursor-pointer"
          >
            How it is worked out
          </button>
        </div>

        <p className="mt-4 text-[40px] leading-none font-bold text-fg tracking-tight tabular-nums">
          {calorieTarget.toLocaleString()}
          <span className="ml-1.5 text-sm font-semibold text-muted tracking-normal">kcal</span>
        </p>
        <p className="mt-2 text-[13px] text-muted tabular-nums">
          {shownAdjustment === 0
            ? `The same as your maintenance.`
            : `${Math.abs(shownAdjustment).toLocaleString()} kcal ${shownAdjustment < 0 ? 'below' : 'above'} your maintenance of ${maintenance.toLocaleString()} kcal.`}
        </p>

        <div className="mt-5 h-2 w-full flex gap-0.5 rounded-full overflow-hidden" aria-hidden="true">
          {macros.map((m) => (
            <div key={m.label} className={`${m.dot} h-full`} style={{ width: `${m.pct}%` }} />
          ))}
        </div>
        <dl className="mt-3 grid grid-cols-3">
          {macros.map((m) => (
            <div key={m.label}>
              <dt className="flex items-center gap-1.5 text-xs text-muted">
                <span className={`w-2 h-2 rounded-full shrink-0 ${m.dot}`} aria-hidden="true" />
                {m.label}
              </dt>
              <dd className="mt-1 text-lg leading-tight font-bold text-fg tabular-nums">
                {m.grams}
                <span className="text-xs font-semibold text-muted"> g · {m.pct}%</span>
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      {/* ── BOTTOM SHEET: "WHY THIS TARGET?" ────────────────────────────── */}
      {showWhySheet && (
        <GoalSheet
          title={`Why is my target ${calorieTarget.toLocaleString()} kcal?`}
          subtitle="Step by step, from your profile"
          onClose={() => setShowWhySheet(false)}
          footer={
            <button type="button" onClick={() => setShowWhySheet(false)} className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer">
              Got it
            </button>
          }
        >
          {/* Profile inputs used */}
          <div className="grid grid-cols-2 gap-2">
            {[
              {
                label: 'Sex and age',
                value: `${profile?.sex || 'Sex not set'}, ${
                  calcContext.missing_fields.includes('date_of_birth') ? 'age not set' : `${calcContext.age} yrs`
                }`,
              },
              { label: 'Height and weight', value: `${calcContext.height_cm} cm, ${currentWeight} kg` },
              { label: 'Activity level', value: ACTIVITY_LABELS[currentActivity]?.label || 'Not set' },
              { label: 'Goal and pace', value: `${goalLabel}${usesPace ? ` (${currentPace} kg/wk)` : ''}` },
            ].map((d) => (
              <div key={d.label}>
                <span className="block text-[11px] font-semibold text-muted">{d.label}</span>
                <span className="block mt-0.5 text-[13px] font-semibold text-fg leading-snug first-letter:uppercase">{d.value}</span>
              </div>
            ))}
          </div>

          {/* Step-by-step Math */}
          <ol className="space-y-4">
            {[
              {
                title: 'Energy at rest (BMR)',
                value: `${currentCalc.bmr.toLocaleString()} kcal`,
                body: 'What your body uses at complete rest.',
              },
              {
                title: 'Maintenance (TDEE)',
                value: `${currentCalc.tdee.toLocaleString()} kcal`,
                body: `BMR × activity. Eating this much keeps you at ${currentWeight} kg.`,
              },
              {
                title: 'Goal adjustment',
                value: signedKcal(shownAdjustment),
                body:
                  shownAdjustment < 0
                    ? `Eating ${Math.abs(shownAdjustment)} kcal below maintenance each day works out to about ${shownPace} kg lost per week (1 kg of body weight is roughly 7,700 kcal).`
                    : shownAdjustment > 0
                    ? `Eating ${shownAdjustment} kcal above maintenance each day works out to about ${shownPace} kg gained per week (1 kg of body weight is roughly 7,700 kcal).`
                    : 'Your target matches your maintenance calories.',
              },
            ].map((step, idx) => (
              <li key={step.title} className="flex gap-3">
                <span className="w-7 h-7 rounded-full bg-calories/25 text-calories-ink text-xs font-bold flex items-center justify-center shrink-0" aria-hidden="true">
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm font-semibold text-fg">
                    <span>{step.title}</span>
                    <span className="tabular-nums whitespace-nowrap">{step.value}</span>
                  </div>
                  <p className="text-[13px] text-muted mt-0.5 leading-relaxed">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>

          <div className="p-4 rounded-2xl bg-elevated flex items-center justify-between gap-3">
            <span className="text-sm font-bold text-fg">Your daily target</span>
            <span className="text-lg font-extrabold text-fg tabular-nums whitespace-nowrap">
              {calorieTarget.toLocaleString()} <span className="text-xs font-semibold text-muted">kcal</span>
            </span>
          </div>

          <p className="text-xs text-muted leading-relaxed">
            Your targets update when you change your goal, pace or activity level here, or save new body details in Profile. Calories burned in workouts are not added back, because your activity level already covers them. The formula is usually within about 10%. Weigh in every week and log every meal, and Nuvia corrects it from your real results.
          </p>
        </GoalSheet>
      )}

      {/* ── FOCUSED PLAN ROW EDITORS ────────────────────────────────────── */}

      {/* 1. Goal Editor */}
      {activeEditor === 'goal' && (
        <GoalSheet
          title="Choose your goal"
          onClose={() => setActiveEditor(null)}
          footer={editorFooter('Save goal', 'Updating…', () => handleSavePlan({ goal: draftGoal }))}
        >
          <div className="space-y-2">
            {GOAL_OPTIONS.map((opt) => (
              <OptionRow
                key={opt.id}
                label={opt.label}
                desc={opt.desc}
                selected={draftGoal === opt.id}
                onSelect={() => setDraftGoal(opt.id)}
              />
            ))}
          </div>

          <TargetPreview
            label="New target"
            calories={previewCalc.calorie_target}
            note={
              previewCalc.adjustment < 0
                ? `${signedKcal(previewCalc.adjustment)} deficit`
                : previewCalc.adjustment > 0
                ? `${signedKcal(previewCalc.adjustment)} surplus`
                : 'Maintenance'
            }
          />
        </GoalSheet>
      )}

      {/* 2. Target Weight Editor */}
      {activeEditor === 'target_weight' && (
        <GoalSheet
          title="Target weight"
          subtitle={`You weigh ${currentWeight} kg now`}
          onClose={() => setActiveEditor(null)}
          footer={editorFooter('Save target', 'Saving…', () => handleSavePlan({ target_weight_kg: draftWeight }))}
        >
          <div className="py-4 text-center">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setDraftWeight((prev) => Math.max(30, Math.round((prev - 0.5) * 10) / 10))}
                aria-label="Half a kilogram less"
                className="w-14 h-14 rounded-full bg-card text-fg font-semibold text-2xl flex items-center justify-center active:scale-95 transition-transform cursor-pointer shrink-0"
              >
                −
              </button>
              <p className="text-[44px] leading-none font-extrabold text-fg tracking-tight tabular-nums whitespace-nowrap" aria-live="polite">
                {draftWeight}
                <span className="ml-1 text-base font-semibold text-muted tracking-normal">kg</span>
              </p>
              <button
                type="button"
                onClick={() => setDraftWeight((prev) => Math.min(250, Math.round((prev + 0.5) * 10) / 10))}
                aria-label="Half a kilogram more"
                className="w-14 h-14 rounded-full bg-card text-fg font-semibold text-2xl flex items-center justify-center active:scale-95 transition-transform cursor-pointer shrink-0"
              >
                +
              </button>
            </div>
            <p className="mt-4 text-[13px] font-medium text-blue-ink tabular-nums">
              {Math.round(Math.abs(currentWeight - draftWeight) * 10) / 10} kg from your current weight
            </p>
          </div>
        </GoalSheet>
      )}

      {/* 3. Activity Level Editor */}
      {activeEditor === 'activity' && (
        <GoalSheet
          title="Activity level"
          subtitle="Not sure? Pick the lower option"
          onClose={() => setActiveEditor(null)}
          footer={editorFooter('Save activity', 'Updating…', () => handleSavePlan({ activity_level: draftActivity }))}
        >
          <div className="space-y-2">
            {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((level) => (
              <OptionRow
                key={level}
                label={ACTIVITY_LABELS[level].label}
                desc={ACTIVITY_LABELS[level].desc}
                selected={draftActivity === level}
                onSelect={() => setDraftActivity(level)}
              />
            ))}
          </div>

          <p className="text-xs text-muted leading-relaxed">
            Choosing a level that is too high makes your calorie target too high.
          </p>
        </GoalSheet>
      )}

      {/* 4. Goal Pace Editor */}
      {activeEditor === 'pace' && (
        <GoalSheet
          title="Weekly pace"
          subtitle={goalType === 'gain_weight' ? 'How much you want to gain each week' : 'How much you want to lose each week'}
          onClose={() => setActiveEditor(null)}
          footer={editorFooter('Save pace', 'Updating…', () => handleSavePlan({ weekly_pace_kg: draftPace }))}
        >
          <WeeklyPacePicker value={draftPace} onChange={setDraftPace} gaining={goalType === 'gain_weight'} />

          <TargetPreview
            label={`Your target at ${draftPace} kg a week`}
            calories={previewCalc.calorie_target}
            note={
              previewReachDate
                ? `${targetWeight} kg around ${formatReachDate(previewReachDate)}`
                : `${signedKcal(previewCalc.adjustment)} a day`
            }
          />

          {!usesPace && (
            <p className="text-[13px] text-muted leading-relaxed">
              Weekly pace changes your calories when your goal is to lose fat, lose weight or gain weight. Your goal now is {goalLabel.toLowerCase()}.
            </p>
          )}
          {usesPace && previewCalc.limited_by !== 'none' && (
            <p className="text-[13px] text-orange-ink leading-relaxed">
              {draftPace} kg / week would need a bigger calorie {goalType === 'gain_weight' ? 'increase' : 'cut'} than
              Nuvia will suggest
              {previewCalc.limited_by === 'min_calories'
                ? ` (it will not go below ${previewCalc.min_calories.toLocaleString()} kcal a day)`
                : ' (no more than a quarter of your maintenance calories)'}
              . At this target, expect about {previewCalc.expected_pace_kg} kg / week.
            </p>
          )}
        </GoalSheet>
      )}
    </div>
  );
}
