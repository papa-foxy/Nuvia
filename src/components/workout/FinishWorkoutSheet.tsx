'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Smartphone } from 'lucide-react';
import type { ExerciseLog } from '@/types/database';
import type { WorkoutFeeling, WorkoutRoutine } from '@/types/routine';
import { NuviaBottomSheet } from '../NuviaBottomSheet';
import { Card } from '../ui';
import { cleanActivityTitle } from '@/lib/activity-utils';
import { DataService, type SaveLogResult } from '@/lib/data-service';
import { addCheckIn, buildWorkoutLog, workoutCalories, workoutMinutes, workoutProgress, type ActiveWorkout } from '@/lib/workout-session';
import { exerciseHistory, suggestNext } from '@/lib/weight-suggestion';
import { waitingMessage } from '@/lib/save-messages';

const FEELINGS: { value: WorkoutFeeling; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'good', label: 'Good' },
  { value: 'hard', label: 'Hard' },
  { value: 'too_hard', label: 'Too hard' },
];

const primary =
  'w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm active:scale-[0.98] transition-[transform,background-color] disabled:opacity-60 cursor-pointer';
const secondary =
  'w-full h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm transition-colors disabled:opacity-60 cursor-pointer';
const choice = (on: boolean) =>
  `h-11 px-2 rounded-[var(--radius-control)] text-[13px] font-bold cursor-pointer ${on ? 'bg-accent text-on-accent' : 'bg-elevated text-fg'}`;

/** The next planned routine after today. */
function nextPlanned(routines: WorkoutRoutine[]): string | null {
  for (let i = 1; i <= 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const day = d.toLocaleDateString('en-US', { weekday: 'long' });
    const r = routines.find((x) => (x.days || []).some((n) => n.toLowerCase() === day.toLowerCase()));
    if (r) return `${i === 1 ? 'Tomorrow' : day}, ${cleanActivityTitle(r.title).title}`;
  }
  return null;
}

function Figures({ minutes, sets, kcal }: { minutes: number; sets: string; kcal: number }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {[
        { label: 'Sets', value: sets, unit: '', dot: 'bg-activity' },
        { label: 'Time', value: String(minutes), unit: 'min', dot: 'bg-activity' },
        { label: 'Burned', value: String(kcal), unit: 'kcal', dot: 'bg-calories' },
      ].map((f) => (
        <div key={f.label}>
          <p className="flex items-center gap-1.5 text-xs font-semibold text-muted">
            <span className={`w-2 h-2 rounded-full ${f.dot}`} aria-hidden="true" />
            {f.label}
          </p>
          <p className="mt-1.5 text-xl font-extrabold text-fg tabular-nums leading-none whitespace-nowrap">
            {f.value} {f.unit && <span className="text-xs font-semibold text-muted">{f.unit}</span>}
          </p>
        </div>
      ))}
    </div>
  );
}

/**
 * Everything after "Finish": the check for skipped sets, the review, the save,
 * then how the whole session felt, and what to do next time.
 */
export function FinishWorkoutSheet({
  isOpen,
  workout,
  now,
  userId,
  userWeightKg,
  routines,
  logs,
  ownedDumbbells,
  loggedDumbbells,
  onKeepTraining,
  onDiscard,
  onMinutes,
  onStored,
  onSignIn,
  onLeave,
}: {
  isOpen: boolean;
  workout: ActiveWorkout;
  now: number;
  userId: string;
  userWeightKg?: number | null;
  routines: WorkoutRoutine[];
  logs: ExerciseLog[];
  ownedDumbbells: number[] | null;
  loggedDumbbells: number[];
  onKeepTraining: () => void;
  onDiscard: () => void;
  onMinutes: (minutes: number) => void;
  /** The workout is safe (in the account, or waiting on the phone), so the session can end. */
  onStored: () => void;
  onSignIn: () => void;
  onLeave: (to: 'today' | 'routines') => void;
}) {
  const [finishAnyway, setFinishAnyway] = useState(false);
  const [feeling, setFeeling] = useState<WorkoutFeeling | null>(null);
  const [hurts, setHurts] = useState<boolean | null>(null);
  const [painIn, setPainIn] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<SaveLogResult | null>(null);
  const [asked, setAsked] = useState(false);

  const progress = workoutProgress(workout);
  const minutes = workoutMinutes(workout, now);
  const kcal = workoutCalories(workout, userWeightKg, now);
  const setsLeft = progress.totalSets - progress.doneSets;
  const trained = workout.routine.exercises.filter((ex) => (workout.sets[ex.id] || []).some((s) => s.completed));

  // The feeling is about the whole session, so it is asked once that is over and saved.
  const step = result ? (asked ? 'result' : 'checkin') : progress.doneSets === 0 ? 'empty' : setsLeft > 0 && !finishAnyway ? 'partial' : 'review';

  const save = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const log =
        result?.log ??
        buildWorkoutLog({
          workout,
          userId,
          title: cleanActivityTitle(workout.routine.title).title,
          userWeightKg,
          checkIn: { feeling: null, pain: null },
          now: Date.now(),
        });
      const saved = await DataService.saveExerciseLog({ ...log, waiting_upload: undefined });
      setResult(saved);
      onStored();
    } catch (err) {
      console.error('Workout not stored:', err);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  // "Yes" to pain needs the exercise, or the next weights can't take it into account.
  const answered = hurts === true ? painIn.length > 0 : feeling !== null || hurts === false;

  const skipAnswer = () => {
    setFailed(false);
    setAsked(true);
  };

  /** Adds the answer to the workout that was just saved. */
  const saveAnswer = async () => {
    if (!result) return;
    setBusy(true);
    setFailed(false);
    try {
      const log = addCheckIn(result.log, { feeling, pain: hurts === null ? null : hurts ? painIn : [] });
      setResult(await DataService.saveExerciseLog({ ...log, waiting_upload: undefined }));
      setAsked(true);
      onStored();
    } catch (err) {
      console.error('Answer not stored:', err);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const nextTime = useMemo(() => {
    if (!result) return [];
    const all = [result.log, ...logs.filter((l) => l.id !== result.log.id)];
    return result.log.ai_analysis.actual_performance
      .map((p: { name: string; target_reps: string }) => ({
        name: p.name,
        tip: suggestNext({ name: p.name, reps: p.target_reps, history: exerciseHistory(all, p.name), owned: ownedDumbbells, logged: loggedDumbbells }),
      }))
      .filter((x: { tip: unknown }) => x.tip) as { name: string; tip: NonNullable<ReturnType<typeof suggestNext>> }[];
  }, [result, logs, ownedDumbbells, loggedDumbbells]);

  const close = () => {
    if (busy) return;
    if (result) onLeave('routines');
    else {
      setFinishAnyway(false);
      setFailed(false);
      onKeepTraining();
    }
  };

  const titles = {
    empty: 'No sets done yet',
    partial: `${setsLeft} ${setsLeft === 1 ? 'set' : 'sets'} left`,
    review: 'Review your workout',
    checkin: 'How did it feel?',
    result: result?.status === 'saved' ? 'Workout saved' : 'Saved on this phone',
  };
  const next = nextPlanned(routines);

  return (
    <NuviaBottomSheet isOpen={isOpen} onClose={close} title={titles[step]} closeOnBackdropClick={step !== 'review' && step !== 'checkin'}>
      {step === 'empty' && (
        <div className="space-y-5">
          <p className="text-sm text-fg-soft leading-relaxed">Tick a set once you&apos;ve done it. With nothing ticked there is nothing to save.</p>
          <div className="space-y-2">
            <button type="button" onClick={close} className={primary}>
              Keep training
            </button>
            <button type="button" onClick={onDiscard} className={`${secondary} !text-red-ink`}>
              Discard workout
            </button>
          </div>
        </div>
      )}

      {step === 'partial' && (
        <div className="space-y-5">
          <p className="text-sm text-fg-soft leading-relaxed tabular-nums">
            You&apos;ve done {progress.doneSets} of {progress.totalSets} sets. You can stop here; what you did still counts.
          </p>
          <div className="space-y-2">
            <button type="button" onClick={close} className={primary}>
              Keep training
            </button>
            <button type="button" onClick={() => setFinishAnyway(true)} className={secondary}>
              Finish anyway
            </button>
          </div>
        </div>
      )}

      {step === 'review' && (
        <div className="space-y-6">
          <div>
            <Figures minutes={minutes} sets={`${progress.doneSets}/${progress.totalSets}`} kcal={kcal} />
            <div className="mt-4 pl-3.5 pr-1.5 py-1.5 rounded-2xl bg-elevated flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-fg-soft">Correct the time</span>
              <div className="flex items-center gap-1.5">
                {[-5, 5].map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onMinutes(Math.max(1, Math.min(300, minutes + d)))}
                    aria-label={d < 0 ? '5 minutes less' : '5 minutes more'}
                    className="h-10 px-4 rounded-[12px] bg-card text-fg text-xs font-bold tabular-nums cursor-pointer active:scale-95 transition-transform"
                  >
                    {d < 0 ? '−5' : '+5'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {failed && (
            <p role="alert" className="p-3.5 rounded-2xl bg-danger/20 text-red-ink text-[13px] font-medium leading-relaxed">
              Not saved. This phone has no room left and your account couldn&apos;t be reached. Your workout is still open here. Try again.
            </p>
          )}

          <div className="space-y-2">
            <button type="button" onClick={save} disabled={busy} className={primary}>
              {busy ? 'Saving…' : failed ? 'Try again' : 'Save workout'}
            </button>
            <button type="button" onClick={close} disabled={busy} className={secondary}>
              Back to workout
            </button>
          </div>
        </div>
      )}

      {step === 'checkin' && result && (
        <div className="space-y-6">
          <p className={`flex items-center gap-2 text-[13px] font-semibold ${result.status === 'saved' ? 'text-activity-ink' : 'text-orange-ink'}`}>
            {result.status === 'saved' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Smartphone className="w-4 h-4 shrink-0" />}
            {result.status === 'saved' ? 'Workout saved' : 'Workout saved on this phone'}
          </p>

          <fieldset>
            <legend className="text-sm text-fg-soft">For the whole session. Nuvia uses it for your next weights.</legend>
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              {FEELINGS.map((f) => (
                <button
                  key={f.value}
                  type="button"
                  aria-pressed={feeling === f.value}
                  onClick={() => setFeeling(feeling === f.value ? null : f.value)}
                  className={choice(feeling === f.value)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-bold text-fg">Any pain?</legend>
            <div className="mt-2.5 grid grid-cols-2 gap-1.5">
              <button type="button" aria-pressed={hurts === false} onClick={() => setHurts(hurts === false ? null : false)} className={choice(hurts === false)}>
                No
              </button>
              <button type="button" aria-pressed={hurts === true} onClick={() => setHurts(hurts === true ? null : true)} className={choice(hurts === true)}>
                Yes
              </button>
            </div>
            {hurts && (
              <div className="mt-3">
                <p className="text-[13px] text-fg-soft">Which exercise?</p>
                <div className="mt-2 space-y-1.5">
                  {trained.map((ex) => {
                    const on = painIn.includes(ex.id);
                    return (
                      <button
                        key={ex.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setPainIn(on ? painIn.filter((x) => x !== ex.id) : [...painIn, ex.id])}
                        className={`w-full min-h-11 px-4 py-2 rounded-[var(--radius-control)] text-left text-[13px] font-semibold cursor-pointer ${on ? 'bg-accent text-on-accent' : 'bg-elevated text-fg'}`}
                      >
                        {ex.name}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-muted leading-relaxed">If it&apos;s sharp or doesn&apos;t go away, stop that exercise and see a doctor.</p>
              </div>
            )}
          </fieldset>

          {failed && (
            <p role="alert" className="p-3.5 rounded-2xl bg-danger/20 text-red-ink text-[13px] font-medium leading-relaxed">
              Your workout is saved, but this answer isn&apos;t. Try again, or skip it.
            </p>
          )}

          <div className="space-y-2">
            <button type="button" onClick={saveAnswer} disabled={busy || !answered} className={primary}>
              {busy ? 'Saving…' : failed ? 'Try again' : 'Done'}
            </button>
            <button type="button" onClick={skipAnswer} disabled={busy} className={secondary}>
              Skip
            </button>
          </div>
        </div>
      )}

      {step === 'result' && result && (
        <div className="space-y-5" aria-live="polite">
          <div className={`flex items-start gap-2.5 text-sm leading-relaxed ${result.status === 'saved' ? 'text-activity-ink' : 'text-orange-ink'}`}>
            {result.status === 'saved' ? <CheckCircle2 className="w-5 h-5 shrink-0" /> : <Smartphone className="w-5 h-5 shrink-0" />}
            <p className="font-medium">{result.status === 'saved' ? 'It’s in your account.' : waitingMessage(result.reason)}</p>
          </div>

          <Figures
            minutes={result.log.duration_minutes}
            sets={`${result.log.ai_analysis.completed_sets}/${result.log.ai_analysis.total_sets}`}
            kcal={Number(result.log.calories_burned) || 0}
          />

          {nextTime.length > 0 && (
            <div>
              <h4 className="text-sm font-bold text-fg">Next time</h4>
              <Card as="div" className="mt-2 divide-y divide-line">
                {nextTime.map((x) => (
                  <div key={x.name} className="px-4 py-3 flex items-baseline justify-between gap-3 text-[13px]">
                    <span className="min-w-0 truncate text-fg-soft">{x.name}</span>
                    <span className="shrink-0 max-w-[60%] text-right font-bold text-fg tabular-nums">{x.tip.headline}</span>
                  </div>
                ))}
              </Card>
            </div>
          )}

          {next && <p className="text-[13px] text-muted">Next workout: {next}</p>}

          <div className="space-y-2">
            {result.status === 'waiting' && (
              <button type="button" onClick={result.reason === 'signin' ? onSignIn : save} disabled={busy} className={primary}>
                {result.reason === 'signin' ? 'Sign in' : busy ? 'Uploading…' : 'Try again now'}
              </button>
            )}
            <button type="button" onClick={() => onLeave('today')} disabled={busy} className={result.status === 'saved' ? primary : secondary}>
              See today
            </button>
            <button type="button" onClick={() => onLeave('routines')} disabled={busy} className={secondary}>
              Back to routines
            </button>
          </div>
        </div>
      )}
    </NuviaBottomSheet>
  );
}
