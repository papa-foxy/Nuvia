'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  Check,
  RefreshCw,
  Pencil,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
} from 'lucide-react';
import { Profile, ActivityLevel, UserGoal, Goal } from '@/types/database';
import { DataService } from '@/lib/data-service';
import {
  calculateTargets,
  getUserCalculationContext,
  calculateAge,
  cleanDietaryPreference,
  describeMissingFields,
  ACTIVITY_LABELS,
} from '@/lib/calculator';
import { NuviaBottomSheet } from '../NuviaBottomSheet';
import { FitnessContextService } from '@/lib/fitness-context-service';
import { saveProblem } from '@/lib/save-messages';
import { PhysiqueIllustration } from '../physique/PhysiqueIllustration';

interface AboutYouSectionProps {
  profile: Profile | null;
  onProfileUpdated: () => void;
  onReplayOnboarding: () => void;
  isEditing?: boolean;
  onOpenEdit?: () => void;
  onCloseEdit?: () => void;
}

export function AboutYouSection({
  profile,
  onProfileUpdated,
  onReplayOnboarding,
  isEditing: isEditingProp,
  onOpenEdit,
  onCloseEdit,
}: AboutYouSectionProps) {
  const [internalIsEditing, setInternalIsEditing] = useState(false);
  const isEditing = isEditingProp !== undefined ? isEditingProp : internalIsEditing;

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Editable Form State
  const [name, setName] = useState(profile?.name || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || '');
  // Body details start empty when the profile has none, so nothing is invented.
  const [sex, setSex] = useState<'male' | 'female' | ''>(profile?.sex || '');
  const [dob, setDob] = useState(profile?.date_of_birth?.slice(0, 10) || '');
  const [heightCm, setHeightCm] = useState(String(profile?.height_cm || ''));
  const [weightKg, setWeightKg] = useState(String(profile?.weight_kg || ''));
  const [activityLevel, setActivityLevel] = useState<ActivityLevel | ''>(
    profile?.activity_level || ''
  );
  const [goal, setGoal] = useState<UserGoal | ''>(profile?.goal || '');
  const [dietaryPreference, setDietaryPreference] = useState(
    cleanDietaryPreference(profile?.dietary_preference) || 'Halal / Balanced'
  );
  const [syncTargets, setSyncTargets] = useState(true);

  // Stored visual physique preferences
  const initialFp = useMemo(() => FitnessContextService.getStoredPreferences(profile?.id), [profile?.id]);
  const [currentPhysique, setCurrentPhysique] = useState(initialFp.current_physique || 'soft_low_muscle');
  const [desiredPhysique, setDesiredPhysique] = useState(initialFp.desired_physique || 'athletic');
  const [adaptivePlanMode, setAdaptivePlanMode] = useState<'ask_first' | 'auto_adjust'>(
    initialFp.adaptive_plan_mode || 'ask_first'
  );

  // Synchronize edit form when profile updates
  useEffect(() => {
    setName(profile?.name || '');
    setAvatarUrl(profile?.avatar_url || '');
    setSex(profile?.sex || '');
    setDob(profile?.date_of_birth?.slice(0, 10) || '');
    setHeightCm(String(profile?.height_cm || ''));
    setWeightKg(String(profile?.weight_kg || ''));
    setActivityLevel(profile?.activity_level || '');
    setGoal(profile?.goal || '');
    setDietaryPreference(cleanDietaryPreference(profile?.dietary_preference) || 'Halal / Balanced');
    const fp = FitnessContextService.getStoredPreferences(profile?.id);
    setCurrentPhysique(fp.current_physique || 'soft_low_muscle');
    setDesiredPhysique(fp.desired_physique || 'athletic');
    setAdaptivePlanMode(fp.adaptive_plan_mode || 'ask_first');
  }, [profile]);

  const savedAge = useMemo(() => calculateAge(profile?.date_of_birth), [profile?.date_of_birth]);

  // Live preview: the same calculation every other screen uses, fed with the form values.
  const previewContext = useMemo(
    () =>
      getUserCalculationContext({
        ...(profile || ({} as Profile)),
        date_of_birth: dob || null,
        sex: sex || null,
        height_cm: Number(heightCm) || null,
        weight_kg: Number(weightKg) || null,
        activity_level: activityLevel || null,
        goal: goal || null,
      }),
    [profile, dob, sex, heightCm, weightKg, activityLevel, goal]
  );
  const calculatedPreview = useMemo(() => calculateTargets(previewContext), [previewContext]);
  const previewMissing = describeMissingFields(previewContext.missing_fields);

  const openEditModal = () => {
    setName(profile?.name || '');
    setAvatarUrl(profile?.avatar_url || '');
    setSex(profile?.sex || '');
    setDob(profile?.date_of_birth?.slice(0, 10) || '');
    setHeightCm(String(profile?.height_cm || ''));
    setWeightKg(String(profile?.weight_kg || ''));
    setActivityLevel(profile?.activity_level || '');
    setGoal(profile?.goal || '');
    setDietaryPreference(cleanDietaryPreference(profile?.dietary_preference) || 'Halal / Balanced');
    const fp = FitnessContextService.getStoredPreferences(profile?.id);
    setAdaptivePlanMode(fp.adaptive_plan_mode || 'ask_first');
    setSyncTargets(true);
    setInternalIsEditing(true);
    onOpenEdit?.();
  };

  const closeEditModal = () => {
    setInternalIsEditing(false);
    onCloseEdit?.();
  };

  /**
   * Deterministic, one-way recalculation of nutrition & fitness targets.
   * Pure calculation -> compare -> persist if changed -> update local cache -> display result.
   * Never calls edit triggers and never creates infinite loops.
   */
  const handleRecalculate = async () => {
    if (isRecalculating) return;
    setIsRecalculating(true);
    setStatusBanner(null);

    try {
      // 1. Fetch existing goals (keeps the saved target weight)
      const currentGoal = await DataService.getGoals(profile?.id);

      // 2. Same calculation as every other screen, from the saved profile and pace
      const liveProfile = profile?.id ? await DataService.getProfile(profile.id) : profile;
      const ctx = getUserCalculationContext(liveProfile ?? profile, currentGoal);
      if (ctx.missing_fields.length > 0) {
        setStatusBanner({
          type: 'error',
          message: `Add your ${describeMissingFields(ctx.missing_fields)} first (tap Edit), then recalculate.`,
        });
        return;
      }
      const calculated = calculateTargets(ctx);

      // 3. Only the targets change; the target weight stays as it is
      await DataService.updateGoals(profile?.id || DataService.getDemoUserId(), {
        calorie_target: calculated.calorie_target,
        protein_target: calculated.protein_target,
        carbohydrate_target: calculated.carbohydrate_target,
        fat_target: calculated.fat_target,
        exercise_minutes_target: calculated.exercise_minutes_target,
      });

      // 4. Update parent cached state and views
      await onProfileUpdated();

      setStatusBanner({
        type: 'success',
        message: `Calorie target recalculated to ${calculated.calorie_target.toLocaleString()} kcal/day (${calculated.protein_target}g P · ${calculated.carbohydrate_target}g C · ${calculated.fat_target}g F)`,
      });

      setTimeout(() => {
        setStatusBanner(null);
      }, 5000);
    } catch (err) {
      console.error('Failed to recalculate targets:', err);
      setStatusBanner({
        type: 'error',
        message: "Couldn't update your calorie targets. Please try again.",
      });
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveError(null);

    try {
      const profileId = profile?.id || DataService.getDemoUserId();
      const form: Partial<Profile> = {
        name: name.trim() || profile?.name || null,
        avatar_url: avatarUrl.trim() || profile?.avatar_url || null,
        date_of_birth: dob || profile?.date_of_birth || null,
        sex: sex || profile?.sex || null,
        height_cm: Number(heightCm) || profile?.height_cm || null,
        weight_kg: Number(weightKg) || profile?.weight_kg || null,
        activity_level: activityLevel || profile?.activity_level || null,
        goal: goal || profile?.goal || null,
        dietary_preference: cleanDietaryPreference(dietaryPreference),
      };
      // Send only the fields that were edited here. The rest of this phone's copy
      // may be older than what the account has.
      const before: Partial<Profile> = { ...profile, dietary_preference: cleanDietaryPreference(profile?.dietary_preference) };
      const changes = Object.fromEntries(
        Object.entries(form).filter(([k, v]) => String(v ?? '') !== String(before[k as keyof Profile] ?? '')),
      ) as Partial<Profile>;
      if (Object.keys(changes).length > 0) await DataService.updateProfile(profileId, changes);

      // Save updated visual physique preferences
      FitnessContextService.saveStoredPreferences(
        {
          current_physique: currentPhysique as any,
          desired_physique: desiredPhysique as any,
          current_physique_label:
            currentPhysique === 'lean'
              ? 'Lean'
              : currentPhysique === 'average'
              ? 'Average'
              : currentPhysique === 'higher_body_fat'
              ? 'Higher body fat'
              : currentPhysique === 'muscular_some_fat'
              ? 'Muscular'
              : 'Soft',
          desired_look:
            desiredPhysique === 'lean'
              ? 'Lean'
              : desiredPhysique === 'athletic'
              ? 'Athletic'
              : desiredPhysique === 'lean_muscular'
              ? 'Lean + Muscular'
              : desiredPhysique === 'muscular'
              ? 'Muscular'
              : desiredPhysique === 'strong_powerful'
              ? 'Strong'
              : 'General Fitness',
          adaptive_plan_mode: adaptivePlanMode,
        },
        profile?.id
      );

      // Update targets if requested (never from incomplete details)
      const affectsTargets = ['date_of_birth', 'sex', 'height_cm', 'weight_kg', 'activity_level', 'goal'].some((k) => k in changes);
      if (syncTargets && affectsTargets) {
        const live = getUserCalculationContext(await DataService.getProfile(profileId), await DataService.getGoals(profileId));
        if (live.missing_fields.length === 0) {
          const next = calculateTargets(live);
          await DataService.updateGoals(profileId, {
            calorie_target: next.calorie_target,
            protein_target: next.protein_target,
            carbohydrate_target: next.carbohydrate_target,
            fat_target: next.fat_target,
            exercise_minutes_target: next.exercise_minutes_target,
          });
        }
      }

      await onProfileUpdated();
      closeEditModal();
    } catch (err) {
      console.error('Error updating profile:', err);
      setSaveError(saveProblem(err, 'Your changes weren’t saved'));
    } finally {
      setSaving(false);
    }
  };

  const formatActivity = (level?: string | null) => {
    switch (level) {
      case 'sedentary':
        return 'Sedentary';
      case 'lightly_active':
        return 'Lightly active';
      case 'moderately_active':
        return 'Moderately active';
      case 'very_active':
        return 'Very active';
      case 'extremely_active':
        return 'Extremely active';
      default:
        return 'Not set';
    }
  };

  const formatGoal = (g?: string | null) => {
    switch (g) {
      case 'recomposition':
        return 'Lose fat & build muscle';
      case 'lose_weight':
        return 'Lose weight';
      case 'maintain_weight':
        return 'Maintain weight';
      case 'gain_weight':
        return 'Gain weight';
      case 'build_muscle':
        return 'Build muscle';
      default:
        return 'Not set';
    }
  };

  return (
    <section className="space-y-3" aria-label="About you">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-fg">About you</h2>
        <button
          type="button"
          onClick={openEditModal}
          className="-my-2 h-10 text-xs font-bold text-green-ink flex items-center gap-1 cursor-pointer"
          title="Edit profile measurements"
        >
          <Pencil className="w-3.5 h-3.5" />
          <span>Edit</span>
        </button>
      </div>

      {/* Recalculation / Status Banner */}
      {statusBanner && (
        <div
          role="status"
          className={`p-3.5 rounded-2xl text-[13px] font-medium flex items-start gap-2 ${
            statusBanner.type === 'success' ? 'bg-success/25 text-activity-ink' : 'bg-danger/20 text-red-ink'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span className="leading-snug">{statusBanner.message}</span>
        </div>
      )}

      <div className="ios-card p-4 space-y-4">
        {/* Body details */}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {[
            { label: 'Height', value: profile?.height_cm ? `${profile.height_cm} cm` : 'Not set' },
            { label: 'Weight', value: profile?.weight_kg ? `${profile.weight_kg} kg` : 'Not set' },
            { label: 'Age', value: savedAge != null ? `${savedAge} years` : 'Not set' },
            { label: 'Sex', value: profile?.sex || 'Not set' },
          ].map((d) => (
            <div key={d.label}>
              <dt className="text-[11px] font-semibold text-muted">{d.label}</dt>
              <dd className="mt-0.5 text-[15px] font-bold text-fg tabular-nums first-letter:uppercase">{d.value}</dd>
            </div>
          ))}
        </dl>

        <dl className="divide-y divide-line/60 text-sm">
          {[
            { label: 'Activity', value: formatActivity(profile?.activity_level) },
            { label: 'Goal', value: formatGoal(profile?.goal) },
            { label: 'Diet', value: cleanDietaryPreference(profile?.dietary_preference) || 'Halal / Balanced' },
          ].map((d) => (
            <div key={d.label} className="py-3 first:pt-0 last:pb-0 flex items-baseline justify-between gap-4">
              <dt className="text-muted shrink-0">{d.label}</dt>
              <dd className="font-semibold text-fg text-right min-w-0 truncate">{d.value}</dd>
            </div>
          ))}
        </dl>

        {/* Recalculate CTA */}
        <button
          type="button"
          disabled={isRecalculating}
          onClick={handleRecalculate}
          className="w-full h-11 rounded-[var(--radius-control)] bg-accent/20 hover:bg-accent/30 text-green-ink text-sm font-bold disabled:opacity-50 flex items-center justify-center gap-2 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
          title="Recalculate calorie & macro targets from current measurements"
        >
          <RefreshCw className={`w-4 h-4 ${isRecalculating ? 'animate-spin' : ''}`} />
          <span>{isRecalculating ? 'Recalculating…' : 'Recalculate my targets'}</span>
        </button>
      </div>

      {/* Qualitative Fitness Context & Transformation Direction */}
      {(() => {
        const fp = FitnessContextService.getStoredPreferences(profile?.id);
        const currentType = fp.current_physique || 'soft_low_muscle';
        const desiredType = fp.desired_physique || 'athletic';
        return (
          <div className="ios-card p-4 space-y-4">
            <h3 className="text-sm font-bold text-fg">Where you&apos;re heading</h3>

            <div className="flex items-center justify-around">
              <div className="flex flex-col items-center min-w-0">
                <div className="w-20 h-28 rounded-2xl bg-elevated p-1.5 flex items-center justify-center">
                  <PhysiqueIllustration sex={profile?.sex || 'male'} type={currentType} className="w-full h-full" />
                </div>
                <span className="text-xs text-muted mt-2">Now</span>
                <span className="text-[13px] font-semibold text-fg text-center truncate max-w-[110px]">
                  {fp.current_physique_label || 'Soft'}
                </span>
              </div>

              <ArrowRight className="w-5 h-5 text-subtle shrink-0" aria-hidden="true" />

              <div className="flex flex-col items-center min-w-0">
                <div className="w-20 h-28 rounded-2xl bg-elevated p-1.5 flex items-center justify-center">
                  <PhysiqueIllustration sex={profile?.sex || 'male'} type={desiredType} className="w-full h-full" selected />
                </div>
                <span className="text-xs text-muted mt-2">Goal</span>
                <span className="text-[13px] font-semibold text-fg text-center truncate max-w-[110px]">
                  {fp.desired_look || 'Athletic'}
                </span>
              </div>
            </div>

            <dl className="divide-y divide-line/60 text-sm">
              <div className="py-3 pt-0 flex items-baseline justify-between gap-4">
                <dt className="text-muted shrink-0">Equipment</dt>
                <dd className="font-semibold text-fg text-right first-letter:uppercase">
                  {(fp.constraints.available_equipment || ['dumbbells', 'bodyweight']).slice(0, 3).join(', ').replace(/_/g, ' ')}
                </dd>
              </div>

              <div className="py-3 pb-0 flex items-baseline justify-between gap-4">
                <dt className="text-muted shrink-0">Plan changes</dt>
                <dd className="font-semibold text-fg text-right">
                  {fp.adaptive_plan_mode === 'auto_adjust' ? 'Small ones happen automatically' : 'Ask me first'}
                </dd>
              </div>
            </dl>

            {/* Recalibrate / Replay Onboarding Button */}
            <button
              type="button"
              onClick={onReplayOnboarding}
              className="w-full h-11 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-sm font-semibold text-fg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Go through setup again</span>
            </button>
          </div>
        );
      })()}

      {/* QUICK INLINE EDIT MODAL (Powered by NuviaBottomSheet) */}
      <NuviaBottomSheet
        isOpen={isEditing}
        onClose={closeEditModal}
        title="Edit profile"
        subtitle="Your targets are worked out from these details"
      >
        <form onSubmit={handleSave} className="space-y-4 text-[13px]">
          {/* Name */}
          <div>
            <label className="block text-[13px] font-semibold text-fg-soft mb-1.5">Name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
              placeholder="Your Name"
            />
          </div>

          {/* Profile Photo / Avatar URL */}
          <div>
            <label className="block text-[13px] font-semibold text-fg-soft mb-1.5">Photo link</label>
            <input
              type="url"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
              placeholder="https://lh3.googleusercontent.com/... or image link"
            />
          </div>

          {/* Sex, birth date, height and weight */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[13px] font-semibold text-fg-soft mb-1.5">Sex</label>
              <select
                value={sex}
                onChange={(e) => setSex(e.target.value as 'male' | 'female' | '')}
                required
                className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
              >
                <option value="" disabled className="bg-card">Select</option>
                <option value="male" className="bg-card">Male</option>
                <option value="female" className="bg-card">Female</option>
              </select>
            </div>

            {/* Date of birth (age changes your calorie estimate) */}
            <div>
              <label className="block text-[13px] font-semibold text-fg-soft mb-1.5">Date of birth</label>
              <input
                type="date"
                required
                max={new Date().toISOString().slice(0, 10)}
                value={dob}
                onChange={(e) => setDob(e.target.value)}
                className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-fg-soft mb-1.5">Height (cm)</label>
              <input
                type="number"
                min={100}
                max={250}
                required
                placeholder="e.g. 170"
                value={heightCm}
                onChange={(e) => setHeightCm(e.target.value)}
                className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-[13px] font-semibold text-fg-soft mb-1.5">Weight (kg)</label>
              <input
                type="number"
                step="0.1"
                min={25}
                max={350}
                required
                placeholder="e.g. 70"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
              />
            </div>
          </div>

          {/* Activity Level */}
          <div>
            <label className="block text-[13px] font-semibold text-fg-soft mb-1.5">Activity level</label>
            <select
              value={activityLevel}
              onChange={(e) => setActivityLevel(e.target.value as ActivityLevel)}
              required
              className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
            >
              <option value="" disabled className="bg-card">Select</option>
              {(Object.keys(ACTIVITY_LABELS) as ActivityLevel[]).map((level) => (
                <option key={level} value={level} className="bg-card">
                  {ACTIVITY_LABELS[level].label} ({ACTIVITY_LABELS[level].desc})
                </option>
              ))}
            </select>
            <p className="text-xs text-muted mt-1.5 leading-relaxed">
              Not sure? Pick the lower option. A level that is too high makes your calorie target too high.
            </p>
          </div>

          {/* Goal */}
          <div>
            <label className="block text-[13px] font-semibold text-fg-soft mb-1.5">Main goal</label>
            <select
              value={goal}
              onChange={(e) => setGoal(e.target.value as UserGoal)}
              required
              className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
            >
              <option value="" disabled className="bg-card">Select</option>
              <option value="recomposition" className="bg-card">Lose Fat &amp; Build Muscle (Recomposition)</option>
              <option value="lose_weight" className="bg-card">Lose Weight</option>
              <option value="build_muscle" className="bg-card">Build Muscle</option>
              <option value="maintain_weight" className="bg-card">Maintain Weight</option>
              <option value="gain_weight" className="bg-card">Gain Weight</option>
            </select>
          </div>

          {/* Dietary Preference */}
          <div>
            <label className="block text-[13px] font-semibold text-fg-soft mb-1.5">Diet and restrictions</label>
            <input
              type="text"
              value={dietaryPreference}
              onChange={(e) => setDietaryPreference(e.target.value)}
              className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
              placeholder="e.g. Halal, High-Protein, Low-Carb, Peanut Allergy"
            />
          </div>

          {/* Starting & Target Physique Visual Selector */}
          <div className="space-y-3 pt-4 border-t border-line/60">
            <p className="text-sm font-bold text-fg">Your body, now and next</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Now</span>
                <select
                  value={currentPhysique}
                  onChange={(e) => setCurrentPhysique(e.target.value as any)}
                  className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
                >
                  <option value="lean" className="bg-card">Lean</option>
                  <option value="average" className="bg-card">Average</option>
                  <option value="soft_low_muscle" className="bg-card">Soft</option>
                  <option value="higher_body_fat" className="bg-card">Higher body fat</option>
                  <option value="muscular_some_fat" className="bg-card">Muscular</option>
                  <option value="not_sure" className="bg-card">Not sure</option>
                </select>
              </div>

              <div>
                <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Goal</span>
                <select
                  value={desiredPhysique}
                  onChange={(e) => setDesiredPhysique(e.target.value as any)}
                  className="w-full h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base font-semibold placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent"
                >
                  <option value="lean" className="bg-card">Lean</option>
                  <option value="athletic" className="bg-card">Athletic</option>
                  <option value="lean_muscular" className="bg-card">Lean + Muscular</option>
                  <option value="muscular" className="bg-card">Muscular</option>
                  <option value="strong_powerful" className="bg-card">Strong</option>
                  <option value="general_fitness" className="bg-card">General Fitness</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-around">
              <div className="w-20 h-28 rounded-2xl bg-elevated p-1.5 flex items-center justify-center">
                <PhysiqueIllustration sex={sex || 'male'} type={currentPhysique} className="w-full h-full" />
              </div>
              <ArrowRight className="w-5 h-5 text-subtle" aria-hidden="true" />
              <div className="w-20 h-28 rounded-2xl bg-elevated p-1.5 flex items-center justify-center">
                <PhysiqueIllustration sex={sex || 'male'} type={desiredPhysique} className="w-full h-full" selected />
              </div>
            </div>
          </div>

          {/* Adaptive Training Plan Strategy */}
          <div className="space-y-3 pt-4 border-t border-line/60">
            <p className="text-sm font-bold text-fg">When a workout is missed</p>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setAdaptivePlanMode('ask_first')}
                className={`w-full p-4 rounded-2xl border text-left flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                  adaptivePlanMode === 'ask_first'
                    ? 'bg-accent/15 border-accent'
                    : 'bg-elevated border-transparent'
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-fg">Ask me before changing my plan</p>
                  <p className="text-xs text-muted mt-1 leading-relaxed">
                    Recommended. Nuvia suggests a day and you decide.
                  </p>
                </div>
                {adaptivePlanMode === 'ask_first' && (
                  <CheckCircle2 className="w-5 h-5 text-green-ink shrink-0" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setAdaptivePlanMode('auto_adjust')}
                className={`w-full p-4 rounded-2xl border text-left flex items-start justify-between gap-3 transition-colors cursor-pointer ${
                  adaptivePlanMode === 'auto_adjust'
                    ? 'bg-accent/15 border-accent'
                    : 'bg-elevated border-transparent'
                }`}
              >
                <div>
                  <p className="text-sm font-semibold text-fg">Make small schedule changes for me</p>
                  <p className="text-xs text-muted mt-1 leading-relaxed">
                    Missed workouts move automatically. You can undo it.
                  </p>
                </div>
                {adaptivePlanMode === 'auto_adjust' && (
                  <CheckCircle2 className="w-5 h-5 text-green-ink shrink-0" />
                )}
              </button>
            </div>
          </div>

          {/* Scientific Live Calculation Preview */}
          <div className="p-4 rounded-2xl bg-elevated space-y-3">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-sm font-bold text-fg">{previewMissing ? 'Rough estimate' : 'Your new targets'}</h3>
              <span className="text-[11px] text-muted">Mifflin-St Jeor</span>
            </div>

            {previewMissing && (
              <p className="text-[13px] text-orange-ink leading-relaxed">
                Add your {previewMissing} above to get your real targets. Until then these numbers are only a rough guess and will not be saved as your targets.
              </p>
            )}
            {!previewMissing && calculatedPreview.limited_by !== 'none' && (
              <p className="text-[13px] text-muted leading-relaxed">
                Your chosen pace of {calculatedPreview.weekly_pace_kg} kg / week needs a bigger calorie change than Nuvia will suggest, so this target gives about {calculatedPreview.expected_pace_kg} kg / week.
              </p>
            )}

            <div>
              <p className="text-[28px] leading-none font-extrabold text-fg tabular-nums tracking-tight">
                {calculatedPreview.calorie_target.toLocaleString()}
                <span className="ml-1 text-xs font-semibold text-muted tracking-normal">kcal a day</span>
              </p>
              <p className="mt-1.5 text-xs text-muted tabular-nums">
                At rest {calculatedPreview.bmr.toLocaleString()} · maintenance {calculatedPreview.tdee.toLocaleString()}
              </p>
            </div>

            {/* Macros */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Protein', value: calculatedPreview.protein_target, dot: 'bg-protein' },
                { label: 'Carbs', value: calculatedPreview.carbohydrate_target, dot: 'bg-carbs' },
                { label: 'Fat', value: calculatedPreview.fat_target, dot: 'bg-fat' },
              ].map((m) => (
                <div key={m.label}>
                  <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted">
                    <span className={`w-2 h-2 rounded-full ${m.dot}`} aria-hidden="true" />
                    {m.label}
                  </span>
                  <span className="block mt-1 text-[15px] font-extrabold text-fg tabular-nums">{m.value} g</span>
                </div>
              ))}
            </div>

            {/* Auto Sync Checkbox */}
            <label className="flex items-center gap-3 min-h-10 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={syncTargets}
                onChange={(e) => setSyncTargets(e.target.checked)}
                className="w-5 h-5 shrink-0 accent-accent rounded cursor-pointer"
              />
              <span className="text-[13px] text-fg-soft font-medium leading-snug">
                Use these as my daily targets
              </span>
            </label>
          </div>

          {/* Actions */}
          {saveError && (
            <p role="alert" className="p-3.5 rounded-2xl bg-danger/20 text-red-ink text-[13px] font-medium">
              {saveError}
            </p>
          )}

          <div className="pt-2 flex gap-2">
            <button
              type="button"
              onClick={closeEditModal}
              className="flex-1 h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Saving…' : saveError ? 'Try again' : 'Save changes'}</span>
            </button>
          </div>
        </form>
      </NuviaBottomSheet>
    </section>
  );
}
