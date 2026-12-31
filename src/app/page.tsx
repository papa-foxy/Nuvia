'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useAuth } from '@/lib/auth-context';
import { BottomNav, TabType } from '@/components/Navigation';
import { DashboardView } from '@/components/DashboardView';
import { PwaInstallBanner } from '@/components/PwaInstallBanner';
import { MealAnalysisPill } from '@/components/MealAnalysisPill';
import { DataService } from '@/lib/data-service';
import {
  NuviaCache,
  todaySummaryKey,
  todayMealsKey,
  todayActivityKey,
  allMealsKey,
  exerciseLogsKey,
} from '@/lib/nuvia-cache';
import { getLocalDateString } from '@/lib/data-service';
import { Flame } from 'lucide-react';
import { FitnessContextService } from '@/lib/fitness-context-service';
import { useBackgroundSync } from '@/lib/use-background-sync';
import { AiService } from '@/lib/ai-service';
import { NaturalLanguageParseResult } from '@/types/natural-language';

/*
 * Every tab except Home is its own code chunk, so the first launch only
 * downloads and runs Home. The chunks are fetched in the background once Home
 * is on screen (see preloadTabs), so switching tabs stays instant.
 */
const loadMeals = () => import('@/components/MealsListView').then((m) => m.MealsListView);
const loadExercise = () => import('@/components/ExerciseListView').then((m) => m.ExerciseListView);
const loadProgress = () => import('@/components/ProgressView').then((m) => m.ProgressView);
const loadCoach = () => import('@/components/AiCoachView').then((m) => m.AiCoachView);
const loadSummary = () => import('@/components/DailySummaryView').then((m) => m.DailySummaryView);
const loadGoals = () => import('@/components/GoalsView').then((m) => m.GoalsView);
const loadProfile = () => import('@/components/ProfileView').then((m) => m.ProfileView);

// Only needed when signed out / onboarding, or once a log sheet is opened.
const LandingView = dynamic(() => import('@/components/LandingView').then((m) => m.LandingView), { ssr: false });
const OnboardingWizard = dynamic(() => import('@/components/OnboardingWizard').then((m) => m.OnboardingWizard), { ssr: false });
const loadAddMeal = () => import('@/components/AddMealModal').then((m) => m.AddMealModal);
const loadAddExercise = () => import('@/components/AddExerciseModal').then((m) => m.AddExerciseModal);
const AddMealModal = dynamic(() => import('@/components/AddMealModal').then((m) => m.AddMealModal), { ssr: false });
const AddExerciseModal = dynamic(() => import('@/components/AddExerciseModal').then((m) => m.AddExerciseModal), { ssr: false });

const MealsListView = dynamic(() => import('@/components/MealsListView').then((m) => m.MealsListView), { ssr: false });
const ExerciseListView = dynamic(() => import('@/components/ExerciseListView').then((m) => m.ExerciseListView), { ssr: false });
const ProgressView = dynamic(() => import('@/components/ProgressView').then((m) => m.ProgressView), { ssr: false });
const AiCoachView = dynamic(() => import('@/components/AiCoachView').then((m) => m.AiCoachView), { ssr: false });
const DailySummaryView = dynamic(() => import('@/components/DailySummaryView').then((m) => m.DailySummaryView), { ssr: false });
const GoalsView = dynamic(() => import('@/components/GoalsView').then((m) => m.GoalsView), { ssr: false });
const ProfileView = dynamic(() => import('@/components/ProfileView').then((m) => m.ProfileView), { ssr: false });

function preloadTabs() {
  for (const load of [loadAddMeal, loadAddExercise, loadMeals, loadExercise, loadProgress, loadProfile, loadCoach, loadSummary, loadGoals]) {
    load().catch(() => undefined);
  }
}

export default function HomePage() {
  const { user, profile, goals, isLoading, hasCompletedOnboarding, refreshProfileAndGoals } =
    useAuth();

  const [activeTab, setActiveTab] = useState<TabType>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('strava') ? 'profile' : 'home',
  );
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [isAddMealOpen, setIsAddMealOpen] = useState(false);
  const [isAddExerciseOpen, setIsAddExerciseOpen] = useState(false);

  /**
   * refreshKey is incremented after a data mutation so DashboardView knows
   * to bypass its cache and fetch fresh data.
   * Using a separate counter per data type allows targeted invalidation.
   */
  const [prefilledMealPrompt, setPrefilledMealPrompt] = useState<string>('');
  const [prefilledExercisePrompt, setPrefilledExercisePrompt] = useState<string>('');
  const [prefilledMealResult, setPrefilledMealResult] = useState<any | null>(null);
  const [prefilledMealBadge, setPrefilledMealBadge] = useState<string | undefined>(undefined);
  const [prefilledMealNote, setPrefilledMealNote] = useState<string | undefined>(undefined);
  const [prefilledExerciseResult, setPrefilledExerciseResult] = useState<any | null>(null);
  const [prefilledExerciseBadge, setPrefilledExerciseBadge] = useState<string | undefined>(undefined);
  const [prefilledExerciseNote, setPrefilledExerciseNote] = useState<string | undefined>(undefined);
  const [refreshKey, setRefreshKey] = useState(0);

  // Tabs mount the first time they're opened (then stay mounted to keep
  // their state). Before, all eight mounted at launch and each fetched its
  // own history, and the coach called the AI, before Home could settle.
  const [visitedTabs, setVisitedTabs] = useState<ReadonlySet<TabType>>(() => new Set([activeTab]));
  if (!visitedTabs.has(activeTab)) setVisitedTabs(new Set(visitedTabs).add(activeTab));
  const visited = (tab: TabType) => visitedTabs.has(tab);

  // Log sheets mount when first opened (then stay, keeping their state).
  const [mealSheetUsed, setMealSheetUsed] = useState(false);
  const [exerciseSheetUsed, setExerciseSheetUsed] = useState(false);
  if (isAddMealOpen && !mealSheetUsed) setMealSheetUsed(true);
  if (isAddExerciseOpen && !exerciseSheetUsed) setExerciseSheetUsed(true);

  // Upload what is only on this phone, and pick up plan changes made elsewhere.
  useBackgroundSync(
    user?.id,
    () => {
      for (const prefix of ['today-', 'all-meals:', 'exercise-logs:']) NuviaCache.invalidatePrefix(prefix);
      FitnessContextService.invalidateFitnessContext(user?.id);
      setRefreshKey((k) => k + 1);
    },
    refreshProfileAndGoals,
  );

  // Fetch the other tabs' code once the app has settled.
  const appReady = !isLoading && !!user;
  useEffect(() => {
    if (!appReady) return;
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    const id = w.requestIdleCallback ? w.requestIdleCallback(preloadTabs) : window.setTimeout(preloadTabs, 1500);
    return () => {
      if (!w.requestIdleCallback) window.clearTimeout(id);
    };
  }, [appReady]);

  if (isLoading) {
    return (
      <div className="relative min-h-screen bg-app flex flex-col items-center justify-center text-fg overflow-hidden">
        <div className="relative z-10 flex flex-col items-center justify-center">
          <img
            src="/icon.png"
            alt="Nuvia"
            className="w-16 h-16 rounded-[20px] animate-pulse"
          />
          <p className="mt-4 text-sm font-semibold text-muted">
            Nuvia
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LandingView
        onStartOnboarding={() => setShowOnboarding(true)}
        onEnterDashboard={() => setActiveTab('home')}
      />
    );
  }

  if (!hasCompletedOnboarding || showOnboarding) {
    return (
      <OnboardingWizard
        onComplete={() => {
          setShowOnboarding(false);
          setActiveTab('home');
        }}
        onCancel={hasCompletedOnboarding ? () => setShowOnboarding(false) : undefined}
      />
    );
  }

  const handleNaturalLanguageParsed = (result: NaturalLanguageParseResult) => {
    if (result.intent === 'meal' && result.meal_data) {
      setPrefilledMealResult({
        meal_type: result.meal_data.meal_type || 'lunch',
        meal_name: result.meal_data.meal_name,
        foods: result.meal_data.foods.map((f) => ({
          name: f.name,
          estimated_quantity: f.estimated_quantity,
          unit: f.unit,
          calories: f.calories,
          protein_g: f.protein_g,
          carbs_g: f.carbs_g,
          fat_g: f.fat_g,
          confidence: (f.confidence || 'high') as any,
        })),
        total: result.meal_data.total,
        confidence: result.confidence,
        assumptions: result.meal_data.assumptions || [],
        notes: result.meal_data.notes,
      });
      setPrefilledMealBadge(result.context_match?.badge_label || undefined);
      setPrefilledMealNote(result.context_match?.note || undefined);
      setIsAddMealOpen(true);
      return;
    }

    if (result.intent === 'activity' && result.activity_data) {
      setPrefilledExerciseResult({
        exercise_type: result.activity_data.exercise_type,
        duration_minutes: result.activity_data.duration_minutes,
        intensity: result.activity_data.intensity,
        distance_km: result.activity_data.distance_km,
        calories_burned: result.activity_data.calories_burned,
        confidence: result.confidence,
        ai_tip: result.activity_data.ai_tip || 'Keep up the consistent effort!',
      });
      setPrefilledExerciseBadge(result.context_match?.badge_label || undefined);
      setPrefilledExerciseNote(result.context_match?.note || undefined);
      setIsAddExerciseOpen(true);
      return;
    }
  };

  const handleNaturalLanguageInput = async (input: string) => {
    try {
      const nlCtx = await FitnessContextService.getNaturalLanguageLoggingContext(user.id);
      const parsed = await AiService.parseNaturalInput({ text: input, context: nlCtx });
      if (parsed.intent === 'meal' && parsed.meal_data) {
        handleNaturalLanguageParsed(parsed);
        return;
      }
      if (parsed.intent === 'activity' && parsed.activity_data) {
        handleNaturalLanguageParsed(parsed);
        return;
      }
    } catch {
      // Fallback to keyword heuristics if parsing throws
    }

    const text = input.toLowerCase();
    const exerciseKeywords = [
      'run', 'jog', 'walk', 'gym', 'workout', 'cardio',
      'hiit', 'bench', 'lift', 'cycle', 'bike', 'swim', 'badminton',
    ];
    const isExercise = exerciseKeywords.some((k) => text.includes(k));

    if (isExercise) {
      setPrefilledExercisePrompt(input);
      setIsAddExerciseOpen(true);
    } else {
      setPrefilledMealPrompt(input);
      setIsAddMealOpen(true);
    }
  };

  const todayStr = getLocalDateString();

  const handleSaveMeal = async (mealData: any) => {
    await DataService.addMeal(
      {
        user_id: user.id,
        meal_type: mealData.meal_type,
        meal_time: mealData.meal_time || new Date().toISOString(),
        source: mealData.source || 'text',
        image_url: mealData.image_url || null,
        description: mealData.description,
        calories: mealData.calories,
        protein_g: mealData.protein_g,
        carbs_g: mealData.carbs_g,
        fat_g: mealData.fat_g,
        confidence: mealData.confidence || 'medium',
        ai_analysis: mealData.ai_analysis || null,
      },
      mealData.items || []
    );

    // Targeted invalidation — only clear the keys that a meal addition affects
    NuviaCache.invalidate(todaySummaryKey(user.id, todayStr));
    NuviaCache.invalidate(todayMealsKey(user.id, todayStr));
    NuviaCache.invalidate(allMealsKey(user.id));
    FitnessContextService.invalidateFitnessContext(user.id);

    setRefreshKey((k) => k + 1);
    await refreshProfileAndGoals();
  };

  const handleSaveExercise = async (exerciseData: any) => {
    await DataService.addExerciseLog({
      user_id: user.id,
      exercise_type: exerciseData.exercise_type,
      duration_minutes: exerciseData.duration_minutes,
      intensity: exerciseData.intensity,
      distance_km: exerciseData.distance_km,
      calories_burned: exerciseData.calories_burned,
      source: exerciseData.source || 'text',
      description: exerciseData.description,
      confidence: exerciseData.confidence || 'medium',
      ai_analysis: exerciseData.ai_analysis || null,
      created_at: exerciseData.created_at,
    });

    // Targeted invalidation — clear keys that an exercise log affects
    NuviaCache.invalidate(todaySummaryKey(user.id, todayStr));
    NuviaCache.invalidate(todayActivityKey(user.id, todayStr));
    NuviaCache.invalidate(exerciseLogsKey(user.id));
    NuviaCache.invalidatePrefix('today-summary:');
    NuviaCache.invalidatePrefix('today-activity:');
    NuviaCache.invalidatePrefix('exercise-logs:');
    FitnessContextService.invalidateFitnessContext(user.id);

    setRefreshKey((k) => k + 1);
    await refreshProfileAndGoals();
  };

  return (
    <div
      className="app-shell fixed inset-0 w-full bg-app text-fg flex flex-col md:items-center md:justify-center p-0 md:py-6 overflow-hidden"
    >
      {/* Main Mobile App Container */}
      <div
        id="nuvia-app-frame"
        className="w-full max-w-md bg-app md:border md:border-line md:shadow-2xl md:shadow-black/20 flex flex-col relative overflow-hidden md:rounded-[28px] md:h-[92vh] md:max-h-[920px]"
        style={{
          flex: 1,
          height: '100%',
        }}
      >
        {/* Solid strip behind the iOS status bar: scrolled content passes under
            it instead of under the clock and battery. Zero height off iOS. */}
        <div
          aria-hidden="true"
          className="status-strip absolute top-0 left-0 right-0 z-30 bg-app pointer-events-none"
          style={{ height: 'env(safe-area-inset-top, 0px)' }}
        />

        {/* PWA Install Banner */}
        <PwaInstallBanner />

        {/*
          ── TAB CONTENT STRATEGY ─────────────────────────────────────────────
          All tab components are rendered once and kept mounted.
          We toggle visibility with CSS display:none / display:contents
          instead of conditional && rendering.

          This means:
          - React state inside each tab is preserved when you switch away
          - useEffect does NOT re-fire when you return to a tab
          - NuviaCache serves data immediately without a loading flash

          display:contents is used so the child's flex/grid layout is
          not broken by an extra wrapper div.
          ─────────────────────────────────────────────────────────────────────
        */}
        <main
          className="flex-1 flex flex-col overflow-y-auto pb-28 w-full relative"
          style={{
            // Status bar height plus the shared top gap (globals.css --screen-top).
            paddingTop: 'var(--screen-top)',
            overscrollBehaviorY: 'none',
          }}
        >


          <div style={{ display: activeTab === 'home' ? 'contents' : 'none' }}>
              <DashboardView
                onOpenAddMeal={() => setIsAddMealOpen(true)}
                onOpenAddExercise={() => setIsAddExerciseOpen(true)}
                onNavigateTab={setActiveTab}
                onNaturalLanguageInput={handleNaturalLanguageInput}
                onNaturalLanguageParsed={handleNaturalLanguageParsed}
                onWorkoutLogged={() => setRefreshKey((k) => k + 1)}
                refreshKey={refreshKey}
              />
            </div>

            <div style={{ display: activeTab === 'meals' ? 'contents' : 'none' }}>
              {visited('meals') && (
              <MealsListView
                  onOpenAddMeal={() => setIsAddMealOpen(true)}
                  onOpenProfile={() => setActiveTab('profile')}
                  refreshKey={refreshKey}
                  onMealsChanged={() => {
                    NuviaCache.invalidatePrefix('today-');
                    setRefreshKey((k) => k + 1);
                  }}
                />
            )}
            </div>

            <div style={{ display: activeTab === 'exercise' ? 'contents' : 'none' }}>
              {visited('exercise') && (
              <ExerciseListView
                  onOpenAddExercise={() => setIsAddExerciseOpen(true)}
                  onOpenAddMeal={() => setIsAddMealOpen(true)}
                  onNavigateTab={setActiveTab}
                  refreshKey={refreshKey}
                  onWorkoutFinished={() => setRefreshKey((k) => k + 1)}
                />
            )}
            </div>

            <div style={{ display: activeTab === 'progress' ? 'contents' : 'none' }}>
              {visited('progress') && (
              <ProgressView onNavigateTab={setActiveTab} refreshKey={refreshKey} />
            )}
            </div>

            <div style={{ display: activeTab === 'coach' ? 'contents' : 'none' }}>
              {visited('coach') && (
              <AiCoachView />
            )}
            </div>

            <div style={{ display: activeTab === 'summary' ? 'contents' : 'none' }}>
              {visited('summary') && (
              <DailySummaryView refreshKey={refreshKey} />
            )}
            </div>

            <div style={{ display: activeTab === 'goals' ? 'contents' : 'none' }}>
              {visited('goals') && (
              <GoalsView onNavigateTab={setActiveTab} />
            )}
            </div>

            <div style={{ display: activeTab === 'profile' ? 'contents' : 'none' }}>
              {visited('profile') && (
              <ProfileView
                  onReplayOnboarding={() => setShowOnboarding(true)}
                  onOpenAddMeal={() => setIsAddMealOpen(true)}
                  onOpenAddExercise={() => setIsAddExerciseOpen(true)}
                  onNavigateTab={(tab) => setActiveTab(tab as any)}
                />
            )}
            </div>
        </main>

        {/* Background meal-photo analysis status */}
        <MealAnalysisPill hidden={isAddMealOpen} onReview={() => setIsAddMealOpen(true)} />

        {/* Bottom Tab Navigation */}
        <BottomNav
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          onOpenAddMeal={() => setIsAddMealOpen(true)}
          onOpenAddExercise={() => setIsAddExerciseOpen(true)}
        />

        {/* MODALS */}
        {mealSheetUsed && (
          <AddMealModal
            isOpen={isAddMealOpen}
            initialMealPrompt={prefilledMealPrompt}
            initialAnalysisResult={prefilledMealResult}
            initialContextBadge={prefilledMealBadge}
            initialContextNote={prefilledMealNote}
            onClose={() => {
              setIsAddMealOpen(false);
              setPrefilledMealPrompt('');
              setPrefilledMealResult(null);
              setPrefilledMealBadge(undefined);
              setPrefilledMealNote(undefined);
            }}
            onSaveMeal={handleSaveMeal}
          />
        )}

        {exerciseSheetUsed && (
          <AddExerciseModal
            isOpen={isAddExerciseOpen}
            prefilledExercisePrompt={prefilledExercisePrompt}
            initialParsedResult={prefilledExerciseResult}
            initialContextBadge={prefilledExerciseBadge}
            initialContextNote={prefilledExerciseNote}
            onClose={() => {
              setIsAddExerciseOpen(false);
              setPrefilledExercisePrompt('');
              setPrefilledExerciseResult(null);
              setPrefilledExerciseBadge(undefined);
              setPrefilledExerciseNote(undefined);
            }}
            onSaveExercise={handleSaveExercise}
          />
        )}
      </div>
    </div>
  );
}
