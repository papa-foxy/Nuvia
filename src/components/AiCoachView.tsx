'use client';

import React, { useState, useEffect } from 'react';
import { Beef, Dumbbell, Lightbulb, Scale, Send, Utensils } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { CHECKINS_CHANGED_EVENT, DataService, getLocalDateString } from '@/lib/data-service';
import { AiService, CoachAdviceResult } from '@/lib/ai-service';
import { FitnessContextService } from '@/lib/fitness-context-service';
import { IntentProposalCard } from '@/components/adaptive/IntentProposalCard';
import { RescheduleProposal, AdaptiveScheduleChange } from '@/types/adaptive-training';
import { bodyFatProgress } from '@/lib/body-fat';
import { buildProgressReport } from '@/lib/progress-report';
import { weightContextForCoach } from '@/lib/weight-coach';
import type { Meal } from '@/types/database';
import { WeighInRow } from './progress/WeighInRow';
import { ScreenHeader } from './ScreenHeader';
import { Card, EmptyState, Skeleton } from '@/components/ui';

const CATEGORY_STYLE = {
  Nutrition: { icon: Utensils, tone: 'text-muted' },
  Protein: { icon: Beef, tone: 'text-muted' },
  Exercise: { icon: Dumbbell, tone: 'text-muted' },
  Weight: { icon: Scale, tone: 'text-muted' },
};
const OTHER_CATEGORY = { icon: Lightbulb, tone: 'text-muted' };

/** Weekly weigh-ins and trend for the coach, or null when none are logged. */
async function loadWeightContext(userId: string | undefined, meals: Meal[]): Promise<string | null> {
  try {
    const checkins = await DataService.getCheckins(userId);
    if (checkins.length === 0) return null;
    const [profile, goals, logs, routines] = await Promise.all([
      DataService.getProfile(userId),
      DataService.getGoals(userId),
      DataService.getExerciseLogs(userId),
      DataService.getWorkoutRoutines(userId),
    ]);
    const intakeByDay: Record<string, number> = {};
    for (const m of meals) {
      const d = getLocalDateString(new Date(m.meal_time));
      intakeByDay[d] = (intakeByDay[d] || 0) + (Number(m.calories) || 0);
    }
    return weightContextForCoach({
      checkins,
      report: buildProgressReport({ userId, profile, goals, checkins, intakeByDay, logs, routines }),
      targetKg: Number(goals?.target_weight_kg) || Number(profile?.target_weight_kg) || null,
      today: getLocalDateString(),
      bodyFat: bodyFatProgress(checkins, profile?.sex, profile?.height_cm),
    });
  } catch (e) {
    console.warn('[Coach] weight progress load failed:', e);
    return null;
  }
}

export function AiCoachView() {
  const { user, profile, goals, refreshProfileAndGoals } = useAuth();
  // Goes up when a weight is logged on any screen, so today's advice is redone with it.
  const [weighInCount, setWeighInCount] = useState(0);
  useEffect(() => {
    const bump = () => setWeighInCount((n) => n + 1);
    window.addEventListener(CHECKINS_CHANGED_EVENT, bump);
    return () => window.removeEventListener(CHECKINS_CHANGED_EVENT, bump);
  }, []);
  const [advice, setAdvice] = useState<CoachAdviceResult | null>(null);
  const [loadingAdvice, setLoadingAdvice] = useState(true);

  // Clean query interface
  const [query, setQuery] = useState('');
  const [answering, setAnswering] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [activeProposal, setActiveProposal] = useState<RescheduleProposal | null>(null);
  const [lastAdaptedChange, setLastAdaptedChange] = useState<AdaptiveScheduleChange | null>(null);

  useEffect(() => {
    async function loadInsights() {
      // Load any existing stored recommendations first for instant display.
      // Advice already generated today is reused: asking the AI on every
      // launch used up the free daily AI limit that photo analysis needs.
      try {
        const [storedRecs, checkins] = await Promise.all([
          DataService.getRecommendations(user?.id),
          DataService.getCheckins(user?.id),
        ]);
        const newestCheckin = checkins.reduce((t, c) => Math.max(t, Date.parse(c.created_at || '') || 0), 0);
        if (storedRecs && storedRecs.length > 0 && storedRecs[0].recommendation) {
          try {
            const parsed = JSON.parse(storedRecs[0].recommendation);
            if (parsed.headline && Array.isArray(parsed.priorities)) {
              setAdvice(parsed);
              const writtenAt = Date.parse(storedRecs[0].created_at || '') || Infinity;
              if (weighInCount === 0 && storedRecs[0].date === getLocalDateString() && writtenAt >= newestCheckin) {
                setLoadingAdvice(false);
                return;
              }
            }
          } catch {
            // Recommendation was raw text
          }
        }
      } catch {
        // Continue
      }

      setLoadingAdvice(true);
      try {
        const [summary, meals, fitnessCtx] = await Promise.all([
          DataService.getDailySummary(user?.id),
          DataService.getMeals(user?.id),
          FitnessContextService.getFitnessContext(user?.id),
        ]);

        const res = await AiService.getCoachAdvice({
          todaySummary: summary,
          goals,
          profile,
          recentMeals: meals,
          fitnessContext: fitnessCtx,
          weightContext: await loadWeightContext(user?.id, meals),
        });
        if (res.advice) {
          setAdvice(res.advice);
          if (user?.id) {
            await DataService.addRecommendation({
              user_id: user.id,
              date: getLocalDateString(),
              recommendation: JSON.stringify(res.advice),
              priority: 1,
            });
          }
        }
      } catch {
        // Fallback handled gracefully
      } finally {
        setLoadingAdvice(false);
      }
    }

    loadInsights();
    // Once per user: profile/goals arriving again (e.g. a background refresh)
    // must not trigger another AI request. Logging a weight does.
  }, [user?.id, weighInCount]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAsk = async (e?: React.FormEvent, customQuery?: string) => {
    if (e) e.preventDefault();
    const q = customQuery || query.trim();
    if (!q || answering) return;

    setAnswering(true);
    setAnswer(null);
    setActiveProposal(null);

    try {
      const [summary, meals, fitnessCtx] = await Promise.all([
        DataService.getDailySummary(user?.id),
        DataService.getMeals(user?.id),
        FitnessContextService.getFitnessContext(user?.id),
      ]);

      const res = await AiService.getCoachAdvice({
        todaySummary: summary,
        goals,
        profile,
        recentMeals: meals,
        chatMessage: q,
        fitnessContext: fitnessCtx,
        weightContext: await loadWeightContext(user?.id, meals),
      });

      setAnswer(res.reply?.replace(/\*\*/g, '') || "You're making steady progress today! Keep staying consistent with your protein and movement.");
      if (res.proposal) {
        setActiveProposal(res.proposal);
      }
    } catch {
      setAnswer("Nuvia is briefly catching up. Prioritize hitting your remaining protein target and stay hydrated!");
    } finally {
      setAnswering(false);
    }
  };

  const handleAcceptProposal = async (selectedOption: any) => {
    if (!user?.id || !activeProposal) return;
    try {
      const targetDate = selectedOption.to_date || activeProposal.suggested_date || new Date().toISOString().split('T')[0];
      const change = await DataService.saveScheduleAdaptation({
        user_id: user.id,
        routine_id: activeProposal.routine_id,
        routine_title: activeProposal.routine_title,
        date: targetDate,
        original_date: activeProposal.from_date,
        target_date: targetDate,
        action: selectedOption.action === 'move' ? 'move_workout' : selectedOption.action === 'add_activity' ? 'add_activity' : 'cancel_workout',
        reason: activeProposal.reason,
        status: 'accepted',
        user_confirmed: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      setLastAdaptedChange(change);
      setActiveProposal(null);
      FitnessContextService.invalidateFitnessContext(user.id);
    } catch (e) {
      console.error('Failed to accept proposal', e);
    }
  };

  const handleUndo = async () => {
    if (!lastAdaptedChange) return;
    try {
      await DataService.undoScheduleAdaptation(lastAdaptedChange.id);
      setLastAdaptedChange(null);
      FitnessContextService.invalidateFitnessContext(user?.id);
    } catch (e) {
      console.error('Failed to undo proposal', e);
    }
  };

  return (
    <div className="flex-1 flex flex-col pb-20 px-5 pt-4 w-full max-w-md mx-auto space-y-6">
      <div className="-mx-5">
        <ScreenHeader title="Coach" />
      </div>

      {/* Weekly weigh-in: what the coach judges progress by */}
      <Card as="section" aria-label="Weekly weight" className="p-4">
        <WeighInRow
          userId={user?.id}
          onSaved={refreshProfileAndGoals}
        />
      </Card>

      {/* Today's insights */}
      <section className="space-y-2.5" aria-labelledby="coach-today">
        <h2 id="coach-today" className="px-1 text-sm font-bold text-fg">
          Today
        </h2>

        {loadingAdvice ? (
          <Card as="div" className="p-4 space-y-5" aria-busy="true">
            {[1, 2, 3].map((n) => (
              <div key={n} className="flex gap-3">
                <Skeleton className="w-10 h-10 shrink-0" />
                <div className="flex-1 space-y-2 py-0.5">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-3 w-full" />
                </div>
              </div>
            ))}
          </Card>
        ) : advice?.priorities?.length ? (
          <Card as="div" className="divide-y divide-line/60 overflow-hidden">
            {advice.priorities.map((item, idx) => {
              const { icon: Icon, tone } = CATEGORY_STYLE[item.category] ?? OTHER_CATEGORY;
              return (
                <div key={idx} className="p-4 flex items-start gap-3">
                  <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${tone}`} aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="text-sm font-bold text-fg">{item.category}</h3>
                      <span className="shrink-0 text-[11px] font-medium text-subtle">Priority {item.priority}</span>
                    </div>
                    <p className="mt-1 text-[13px] text-fg-soft leading-relaxed break-words">{item.message}</p>
                  </div>
                </div>
              );
            })}
          </Card>
        ) : (
          <Card as="div">
            <EmptyState
              compact
              icon={Lightbulb}
              title="No analysis yet"
              body="Log a meal or a workout, or ask Nuvia a question below."
            />
          </Card>
        )}
      </section>

      {/* Ask Nuvia */}
      <section className="space-y-3" aria-labelledby="coach-ask">
        <h2 id="coach-ask" className="px-1 text-sm font-bold text-fg">
          Ask Nuvia
        </h2>

        <form
          onSubmit={(e) => handleAsk(e)}
          className="flex items-center gap-2 p-1.5 pl-4 rounded-[var(--radius-control)] bg-card border border-line focus-within:border-accent transition-colors"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Calories, dinner ideas, training…"
            aria-label="Ask Nuvia a question"
            className="flex-1 min-w-0 h-11 bg-transparent text-sm text-fg placeholder:text-subtle focus:outline-none"
          />
          <button
            type="submit"
            disabled={!query.trim() || answering}
            aria-label="Send"
            className="w-11 h-11 shrink-0 rounded-[10px] bg-accent hover:bg-accent-hover disabled:bg-elevated disabled:text-subtle text-on-accent flex items-center justify-center transition active:scale-[0.98] cursor-pointer disabled:cursor-default"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>

        {/* Quick Suggestion Pills */}
        <div className="-mx-5 px-5 flex gap-2 overflow-x-auto no-scrollbar">
          {[
            'Is my weight on track?',
            'I want to run today',
            'What workout should I do today?',
            'I missed yesterday’s workout',
            'I only have 30 minutes today',
            'How should I progress my squats?',
          ].map((prompt, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setQuery(prompt);
                handleAsk(undefined, prompt);
              }}
              className="shrink-0 h-10 px-4 whitespace-nowrap rounded-full border border-line bg-card hover:bg-elevated text-xs font-semibold text-fg-soft transition-colors cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Nuvia Response */}
        {answering && (
          <Card as="div" role="status" className="p-4 flex items-center gap-3 text-[13px] text-muted">
            Looking at your training plan and recovery…
          </Card>
        )}

        {answer && !answering && (
          <Card as="div" className="p-4 space-y-4">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-fg">Nuvia</p>
                <p className="mt-1 text-sm text-fg-soft leading-relaxed break-words">{answer}</p>
              </div>
            </div>

            {activeProposal && (
              <div className="pt-4 border-t border-line/60">
                <IntentProposalCard
                  proposal={activeProposal}
                  onAccept={handleAcceptProposal}
                  onReject={() => setActiveProposal(null)}
                />
              </div>
            )}

            {lastAdaptedChange && !activeProposal && (
              <div className="pt-2 border-t border-line/60 flex items-center justify-between gap-3 text-xs text-muted">
                <span className="min-w-0">
                  Plan adjusted ({lastAdaptedChange.routine_title || 'Workout'} {lastAdaptedChange.action}).
                </span>
                <button
                  onClick={handleUndo}
                  className="shrink-0 h-10 px-3 -mr-3 text-xs font-bold text-green-ink cursor-pointer"
                >
                  Undo
                </button>
              </div>
            )}
          </Card>
        )}
      </section>
    </div>
  );
}
