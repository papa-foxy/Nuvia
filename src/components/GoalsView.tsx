'use client';

import React, { useState, useMemo } from 'react';
import {
  ChevronRight,
  Info,
  X,
  Check,
  CheckCircle2,
  Activity,
  Target,
  ArrowRight,
  Scale,
  Gauge,
} from 'lucide-react';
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
  paceToDailyKcal,
  dailyKcalToPace,
} from '@/lib/calculator';
import { ActivityLevel, UserGoal, Profile, Goal } from '@/types/database';
import { TabType } from './Navigation';
import { ScreenHeader } from './ScreenHeader';
import { Card, Chip } from './ui';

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

// Daily calorie change comes from the calculator (1 kg of body weight ≈ 7,700 kcal).
const PACE_OPTIONS = [
  { value: 0.25, label: '0.25 kg / week', desc: 'Gentle' },
  { value: 0.5, label: '0.5 kg / week', desc: 'Recommended' },
  { value: 0.75, label: '0.75 kg / week', desc: 'Faster, needs more discipline' },
  { value: 1.0, label: '1.0 kg / week', desc: 'Very fast, hard to keep up' },
].map((o) => ({ ...o, desc: `${o.desc} · about ${paceToDailyKcal(o.value)} kcal a day` }));

const GOAL_LABELS: Record<UserGoal, string> = {
  recomposition: 'Lose fat & build muscle',
  lose_weight: 'Lose weight',
  maintain_weight: 'Maintain weight',
  build_muscle: 'Build muscle',
  gain_weight: 'Gain weight',
};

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
        className="fixed md:absolute top-0 left-0 right-0 z-40 bg-black/40 backdrop-blur-sm transition-opacity animate-fadeIn"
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
          className="pointer-events-auto w-full max-w-md bg-card border-t border-x border-b-0 border-line/60 rounded-t-[28px] rounded-b-none shadow-2xl max-h-[var(--sheet-max-h)] flex flex-col animate-slideUp"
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
    <div className="p-4 rounded-2xl bg-calories/20 flex items-center justify-between gap-3">
      <div>
        <p className="text-xs font-semibold text-muted">{label}</p>
        <p className="mt-1 text-xl font-extrabold text-fg tabular-nums leading-none">
          {calories.toLocaleString()} <span className="text-xs font-semibold text-muted">kcal a day</span>
        </p>
      </div>
      <span className="text-xs font-semibold text-calories-ink tabular-nums text-right">{note}</span>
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
  const usesPace = goalType === 'lose_weight' || goalType === 'gain_weight';

  // What the saved target means against today's maintenance estimate
  const shownAdjustment = calorieTarget - currentCalc.tdee;
  const shownPace = dailyKcalToPace(shownAdjustment);
  // Saved numbers no longer match what the current body details give
  const targetOutOfDate = isSavedTargetOutOfDate(goals, currentCalc);
  const missingDetails = describeMissingFields(calcContext.missing_fields);

  // Sheet / Modal States
  const [showWhySheet, setShowWhySheet] = useState(false);
  const [activeEditor, setActiveEditor] = useState<'goal' | 'target_weight' | 'activity' | 'pace' | null>(null);

  // Edit draft states
  const [draftGoal, setDraftGoal] = useState<UserGoal>(goalType);
  const [draftWeight, setDraftWeight] = useState<number>(targetWeight);
  const [draftActivity, setDraftActivity] = useState<ActivityLevel>(currentActivity);
  const [draftPace, setDraftPace] = useState<number>(currentPace);
  const [saving, setSaving] = useState(false);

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
    const g = overrides?.goal ?? goalType;
    const tw = overrides?.target_weight_kg ?? targetWeight;
    const act = overrides?.activity_level ?? currentActivity;
    const pace = overrides?.weekly_pace_kg ?? currentPace;

    setSaving(true);
    try {
      const prevCal = calorieTarget;

      // Recalculate authoritative targets
      const newCalc = calculateTargets({
        ...calcContext,
        goal: g,
        target_weight_kg: tw,
        activity_level: act,
        weekly_pace_kg: pace,
      });

      // 1. Update profile (goal, target_weight, activity_level). The pace is kept
      //    on the device; it used to overwrite dietary_preference with "pace:x".
      const profileId = user?.id || profile?.id || DataService.getDemoUserId();
      const updatedProfile: Profile = {
        ...(profile || ({} as Profile)),
        id: profileId,
        name: profile?.name || 'User',
        goal: g,
        target_weight_kg: tw,
        activity_level: act,
        dietary_preference: cleanDietaryPreference(profile?.dietary_preference),
      };
      storeWeeklyPace(profileId, pace);
      setPaceVersion((v) => v + 1);
      await DataService.saveProfile(updatedProfile);

      // 2. Update goals table
      const updatedGoals: Goal = {
        ...(goals || ({} as Goal)),
        id: goals?.id || `goal-${Date.now()}`,
        user_id: user?.id || goals?.user_id || DataService.getDemoUserId(),
        calorie_target: newCalc.calorie_target,
        protein_target: newCalc.protein_target,
        carbohydrate_target: newCalc.carbohydrate_target,
        fat_target: newCalc.fat_target,
        exercise_minutes_target: newCalc.exercise_minutes_target,
        target_weight_kg: tw,
      };
      await DataService.saveGoals(updatedGoals);

      // 3. Invalidate Today / Dashboard caches so Today immediately reflects new targets
      NuviaCache.invalidatePrefix('today:');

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
  const shownWeeks =
    !isAtGoal && !goalConflictsWithTarget && shownPace > 0 ? Math.ceil(weightDiff / shownPace) : null;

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
  const barMax = Math.max(maintenance, calorieTarget, 1);
  const macros = [
    { label: 'Protein', grams: proteinTarget, pct: proteinPct, dot: 'bg-protein', tint: 'bg-protein/20' },
    { label: 'Carbs', grams: carbTarget, pct: carbPct, dot: 'bg-carbs', tint: 'bg-carbs/20' },
    { label: 'Fat', grams: fatTarget, pct: fatPct, dot: 'bg-fat', tint: 'bg-fat/25' },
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
          eyebrow="Weight goal & daily targets"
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

      {/* ── MISSING BODY DETAILS: numbers below are only an estimate ─────── */}
      {missingDetails && (
        <div className="p-4 soft-card rounded-[var(--radius-card)] bg-warn-soft flex items-start gap-3">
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
              { label: 'Now', kcal: calorieTarget, p: proteinTarget, c: carbTarget, ft: fatTarget, tint: 'bg-elevated' },
              {
                label: 'Suggested',
                kcal: currentCalc.calorie_target,
                p: currentCalc.protein_target,
                c: currentCalc.carbohydrate_target,
                ft: currentCalc.fat_target,
                tint: 'bg-calories/20',
              },
            ].map((t) => (
              <div key={t.label} className={`p-3.5 rounded-2xl ${t.tint}`}>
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

      {/* ── 1. YOUR GOAL ───────────────────────────────────────────────── */}
      <Card className="p-5 space-y-4">
        <div>
          <p className="text-xs font-semibold text-muted">Your goal</p>
          <h2 className="mt-1 text-2xl font-extrabold text-fg tracking-tight leading-tight">{goalLabel}</h2>
          <p className="text-[13px] text-muted mt-1.5 leading-relaxed">
            {goalType === 'recomposition' && 'A small calorie deficit with high protein, to lose fat while you train.'}
            {goalType === 'lose_weight' && 'A calorie target below your estimated maintenance to support weight loss.'}
            {goalType === 'maintain_weight' && 'A calorie target balanced with your estimated maintenance level.'}
            {goalType === 'build_muscle' && 'A small surplus with enough protein for muscle growth.'}
            {goalType === 'gain_weight' && 'A steady calorie surplus to build healthy body mass.'}
          </p>
        </div>

        {/* Current -> target weight (lavender, the body weight colour) */}
        <div className="p-4 rounded-2xl bg-info/20">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="block text-xs font-semibold text-muted">Now</span>
              <span className="block mt-1 text-[28px] leading-none font-extrabold text-fg tracking-tight tabular-nums">
                {currentWeight}
                <span className="ml-1 text-sm font-semibold text-muted tracking-normal">kg</span>
              </span>
            </div>
            <ArrowRight className="w-5 h-5 text-blue-ink shrink-0" aria-hidden="true" />
            <div className="text-right">
              <span className="block text-xs font-semibold text-muted">Target</span>
              <span className="block mt-1 text-[28px] leading-none font-extrabold text-fg tracking-tight tabular-nums">
                {targetWeight}
                <span className="ml-1 text-sm font-semibold text-muted tracking-normal">kg</span>
              </span>
            </div>
          </div>
          <p className="mt-3.5 pt-3 border-t border-info/40 text-[13px] font-semibold text-blue-ink tabular-nums">
            {isAtGoal ? 'You are at your target weight' : `${weightDiff} kg to ${isLosing ? 'lose' : 'gain'}`}
          </p>
        </div>

        <dl className="text-sm space-y-2.5">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted">Expected pace</dt>
            <dd className="font-semibold text-fg tabular-nums text-right">
              {shownPace > 0
                ? `about ${shownPace} kg a week ${shownAdjustment < 0 ? 'down' : 'up'}`
                : 'Holding steady'}
            </dd>
          </div>
          {shownWeeks != null && (
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-muted">Time to {targetWeight} kg</dt>
              <dd className="font-semibold text-fg tabular-nums text-right">about {shownWeeks} weeks</dd>
            </div>
          )}
        </dl>

        {usesPace && !targetOutOfDate && currentCalc.limited_by !== 'none' && (
          <p className="p-3.5 rounded-2xl bg-warn/20 text-[13px] text-fg-soft leading-relaxed">
            You chose {currentPace} kg / week, but that would need a bigger calorie{' '}
            {goalType === 'lose_weight' ? 'cut' : 'increase'} than Nuvia will suggest
            {currentCalc.limited_by === 'min_calories'
              ? ` (it will not go below ${currentCalc.min_calories.toLocaleString()} kcal a day)`
              : ' (no more than a quarter of your maintenance calories)'}
            , so your pace will be slower.
          </p>
        )}
        {goalConflictsWithTarget && (
          <p className="p-3.5 rounded-2xl bg-warn/20 text-[13px] text-fg-soft leading-relaxed">
            Your goal and your target weight point in different directions. Check your target weight or change your goal.
          </p>
        )}
        <p className="text-xs text-subtle leading-relaxed">
          Estimates only. Real weight change varies from week to week.
        </p>

        {/* ── GOAL TYPE CHIPS ──────────────────────────────────────────── */}
        <div className="pt-4 border-t border-line/60">
          <p className="text-[13px] font-semibold text-fg-soft">Change goal</p>
          <div className="mt-2.5 flex gap-2 overflow-x-auto -mx-5 px-5 pb-1 [scrollbar-width:none]">
            {GOAL_OPTIONS.map((opt) => (
              <Chip
                key={opt.id}
                selected={goalType === opt.id}
                onClick={() => {
                  if (opt.id !== goalType) {
                    setDraftGoal(opt.id);
                    setActiveEditor('goal');
                  }
                }}
              >
                {opt.label}
              </Chip>
            ))}
          </div>
        </div>
      </Card>

      {/* ── 2. DAILY CALORIES: TARGET VS MAINTENANCE ─────────────────────── */}
      <Card className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-1.5 text-xs font-semibold text-muted">
              <span className="w-2 h-2 rounded-full bg-calories" aria-hidden="true" />
              Daily calories
            </h2>
            <p className="mt-2 text-[40px] leading-none font-extrabold text-fg tracking-tight tabular-nums">
              {calorieTarget.toLocaleString()}
              <span className="ml-1.5 text-sm font-semibold text-muted tracking-normal">kcal</span>
            </p>
          </div>
          <span className="h-7 px-2.5 rounded-full bg-calories/25 text-calories-ink text-xs font-semibold tabular-nums inline-flex items-center shrink-0">
            {shownAdjustment === 0 ? 'At maintenance' : signedKcal(shownAdjustment)}
          </span>
        </div>

        <div className="space-y-3">
          {[
            { label: 'Your target', value: calorieTarget, fill: 'bg-calories' },
            { label: 'Maintenance (estimated)', value: maintenance, fill: 'bg-elevated-2' },
          ].map((row) => (
            <div key={row.label}>
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="font-medium text-muted">{row.label}</span>
                <span className="font-bold text-fg tabular-nums">{row.value.toLocaleString()} kcal</span>
              </div>
              <div className="mt-1.5 h-3 rounded-full bg-elevated overflow-hidden" aria-hidden="true">
                <div className={`h-full rounded-full ${row.fill}`} style={{ width: `${(row.value / barMax) * 100}%` }} />
              </div>
            </div>
          ))}
        </div>

        <p className="text-[13px] text-muted leading-relaxed">
          {goalType === 'lose_weight' && (
            <>
              Your target is <span className="text-fg font-medium">below estimated maintenance</span> to support steady, sustainable weight loss.
            </>
          )}
          {goalType === 'recomposition' && (
            <>
              Your target is <span className="text-fg font-medium">slightly below estimated maintenance</span>, with high protein to help keep muscle while you lose fat.
            </>
          )}
          {goalType === 'maintain_weight' && (
            <>
              Your target is <span className="text-fg font-medium">at your estimated maintenance level</span> to keep your weight, energy and muscle steady.
            </>
          )}
          {goalType === 'build_muscle' && (
            <>
              Your target is <span className="text-fg font-medium">above estimated maintenance</span> to give you enough energy to build muscle.
            </>
          )}
          {goalType === 'gain_weight' && (
            <>
              Your target is <span className="text-fg font-medium">in a healthy surplus</span> to support steady weight gain.
            </>
          )}
        </p>

        <button
          type="button"
          onClick={() => setShowWhySheet(true)}
          className="w-full h-11 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Info className="w-4 h-4 text-muted" />
          <span>Why this target?</span>
        </button>
      </Card>

      {/* ── 3. DAILY MACROS ────────────────────────────────────────────── */}
      <Card className="p-5 space-y-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-bold text-fg">Daily macros</h2>
          <span className="text-xs text-muted">Share of calories</span>
        </div>

        {/* Macro Ratio Split Bar */}
        <div className="h-3 w-full flex gap-0.5 rounded-full overflow-hidden">
          {macros.map((m) => (
            <div key={m.label} className={`${m.dot} h-full`} style={{ width: `${m.pct}%` }} title={`${m.label} ${m.pct}%`} />
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2">
          {macros.map((m) => (
            <div key={m.label} className={`rounded-2xl p-3 ${m.tint}`}>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-muted">
                <span className={`w-2 h-2 rounded-full shrink-0 ${m.dot}`} aria-hidden="true" />
                {m.label}
              </span>
              <span className="block mt-2 text-xl leading-none font-extrabold text-fg tabular-nums">
                {m.grams}
                <span className="ml-0.5 text-xs font-semibold text-muted">g</span>
              </span>
              <span className="block mt-1.5 text-xs text-muted tabular-nums">{m.pct}%</span>
            </div>
          ))}
        </div>
      </Card>

      {/* ── 4. YOUR PLAN / GOAL INPUTS (FOCUSED EDITORS) ─────────────────── */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-fg">Your plan</h2>

        <Card className="divide-y divide-line/60 overflow-hidden">
          {[
            {
              key: 'goal',
              label: 'Goal',
              value: goalLabel,
              icon: Target,
              tone: 'bg-calories/25 text-calories-ink',
              onOpen: () => {
                setDraftGoal(goalType);
                setActiveEditor('goal');
              },
            },
            {
              key: 'target_weight',
              label: 'Target weight',
              value: `${targetWeight} kg`,
              icon: Scale,
              tone: 'bg-info/20 text-blue-ink',
              onOpen: () => {
                setDraftWeight(targetWeight);
                setActiveEditor('target_weight');
              },
            },
            {
              key: 'activity',
              label: 'Activity level',
              value: ACTIVITY_LABELS[currentActivity]?.label || 'Not set',
              icon: Activity,
              tone: 'bg-activity/25 text-activity-ink',
              onOpen: () => {
                setDraftActivity(currentActivity);
                setActiveEditor('activity');
              },
            },
            {
              key: 'pace',
              label: 'Weekly pace',
              value: usesPace ? `${currentPace} kg a week` : 'Not used for this goal',
              icon: Gauge,
              tone: 'bg-accent/20 text-green-ink',
              onOpen: () => {
                setDraftPace(currentPace);
                setActiveEditor('pace');
              },
            },
          ].map((row) => (
            <button
              key={row.key}
              type="button"
              onClick={row.onOpen}
              className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer"
            >
              <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${row.tone}`} aria-hidden="true">
                <row.icon className="w-5 h-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-muted">{row.label}</span>
                <span className="block text-[15px] font-semibold text-fg truncate">{row.value}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-subtle shrink-0" />
            </button>
          ))}
        </Card>
      </div>

      {/* ── 5. HOW NUVIA CALCULATES YOUR TARGET ─────────────────────────── */}
      <Card className="p-5 space-y-3.5">
        <h2 className="text-sm font-bold text-fg">How your target is worked out</h2>
        <p className="text-[13px] text-muted leading-relaxed">
          Nuvia estimates it from your age, sex, height and weight with the{' '}
          <strong className="font-semibold text-fg">Mifflin-St Jeor formula</strong>, multiplied by your activity level.
        </p>

        <dl className="text-sm space-y-2.5">
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted">Estimated maintenance</dt>
            <dd className="font-semibold text-fg tabular-nums whitespace-nowrap">{maintenance.toLocaleString()} kcal</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-muted">Goal adjustment</dt>
            <dd className="font-semibold text-fg tabular-nums whitespace-nowrap">{signedKcal(shownAdjustment)}</dd>
          </div>
          <div className="pt-3 border-t border-line/60 flex items-baseline justify-between gap-4">
            <dt className="font-bold text-fg">Daily target</dt>
            <dd className="text-base font-extrabold text-fg tabular-nums whitespace-nowrap">
              {calorieTarget.toLocaleString()} kcal
            </dd>
          </div>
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
              <div key={d.label} className="p-3 rounded-2xl bg-elevated">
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

          <div className="p-4 rounded-2xl bg-calories/20 flex items-center justify-between gap-3">
            <span className="text-sm font-bold text-fg">Your daily target</span>
            <span className="text-lg font-extrabold text-fg tabular-nums whitespace-nowrap">
              {calorieTarget.toLocaleString()} <span className="text-xs font-semibold text-muted">kcal</span>
            </span>
          </div>

          <p className="text-xs text-muted leading-relaxed">
            Your targets update when you change your goal, pace or activity level here, or save new body details in Profile. Calories burned in workouts are not added back, because your activity level already covers them.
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
          <div className="rounded-2xl bg-info/20 px-4 py-6 text-center">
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
          subtitle="How fast your weight should change"
          onClose={() => setActiveEditor(null)}
          footer={editorFooter('Save pace', 'Updating…', () => handleSavePlan({ weekly_pace_kg: draftPace }))}
        >
          <div className="space-y-2">
            {PACE_OPTIONS.map((opt) => (
              <OptionRow
                key={opt.value}
                label={opt.label}
                desc={opt.desc}
                selected={draftPace === opt.value}
                onSelect={() => setDraftPace(opt.value)}
              />
            ))}
          </div>

          <TargetPreview
            label={`Target at ${draftPace} kg a week`}
            calories={previewCalc.calorie_target}
            note={`${signedKcal(previewCalc.adjustment)} a day`}
          />

          {!usesPace && (
            <p className="text-[13px] text-muted leading-relaxed">
              Weekly pace only changes your calories when your goal is Lose weight or Gain weight.
            </p>
          )}
          {usesPace && previewCalc.limited_by !== 'none' && (
            <p className="p-3.5 rounded-2xl bg-warn/20 text-[13px] text-fg-soft leading-relaxed">
              {draftPace} kg / week would need a bigger calorie {goalType === 'lose_weight' ? 'cut' : 'increase'} than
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
