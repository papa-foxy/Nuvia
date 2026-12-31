'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LoggedSet, WorkoutRoutine } from '@/types/routine';
import {
  adjustRest,
  clearActiveWorkout,
  elapsedMs,
  newWorkout,
  pauseClock,
  readActiveWorkout,
  restLeft,
  resumeClock,
  setsForRoutine,
  skipRest,
  startRest,
  stopIfForgotten,
  writeActiveWorkout,
  type ActiveWorkout,
  type SessionSets,
} from '@/lib/workout-session';
import { keepScreenOn, playSignal, prepareSound } from '@/lib/workout-signals';

/**
 * The running workout for one routine. Every change is written to the phone at
 * once, so closing the app or a crash loses nothing.
 */
export function useWorkoutSession(routine: WorkoutRoutine, userId: string | undefined, mode: 'overview' | 'workout' | 'finish') {
  const [workout, setWorkout] = useState<ActiveWorkout>(() => {
    const now = Date.now();
    const saved = readActiveWorkout(userId, now);
    if (saved && saved.routine.id === routine.id) return mode === 'finish' ? { ...saved, clock: pauseClock(saved.clock, now) } : saved;
    const fresh = newWorkout(routine, now);
    return mode === 'workout' && !saved ? { ...fresh, clock: resumeClock(fresh.clock, now) } : fresh;
  });
  const [now, setNow] = useState(() => Date.now());
  const [notStored, setNotStored] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const { clock } = workout;
  const started = clock.status !== 'idle';
  const running = clock.status === 'active';

  // Editing the routine updates it here too, keeping the sets already logged.
  const [seenRoutine, setSeenRoutine] = useState(routine);
  if (routine !== seenRoutine) {
    setSeenRoutine(routine);
    setWorkout((w) => ({ ...w, routine, sets: setsForRoutine(routine, w.sets) }));
  }

  const update = useCallback((change: (w: ActiveWorkout, now: number) => ActiveWorkout) => {
    const t = Date.now();
    setNow(t);
    setWorkout((w) => change(w, t));
  }, []);

  // Written on every change, and only once it has begun.
  const over = useRef(false);
  useEffect(() => {
    if (!started || over.current) return;
    setNotStored(!writeActiveWorkout(userId, workout));
  }, [started, workout, userId]);

  // Redraws the clocks. They are worked out from the time, so a missed tick doesn't matter.
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      setWorkout((w) => {
        const next = stopIfForgotten(w.clock, t);
        return next === w.clock ? w : { ...w, clock: next };
      });
    };
    const id = setInterval(tick, 500);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [running]);

  const restMs = restLeft(clock, now);
  const resting = running && restMs > 0;

  // Sound when the rest ends, unless it ended long ago while the phone was locked.
  const restEndsAt = running ? clock.restEndsAt : null;
  useEffect(() => {
    if (restEndsAt === null) return;
    const wait = restEndsAt - Date.now();
    if (wait <= 0) return;
    const id = setTimeout(() => {
      if (Date.now() - restEndsAt < 3000) playSignal('end');
    }, wait);
    return () => clearTimeout(id);
  }, [restEndsAt]);

  // The rest sound needs the app awake.
  useEffect(() => (resting ? keepScreenOn() : undefined), [resting]);

  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(id);
  }, [notice]);

  const editSets = (exId: string, change: (sets: LoggedSet[]) => LoggedSet[]) =>
    update((w, t) => ({
      ...w,
      sets: { ...w.sets, [exId]: change(w.sets[exId] || []) },
      clock: { ...w.clock, lastActivityAt: t },
    }));

  const resume = () => {
    prepareSound();
    update((w, t) => ({ ...w, clock: resumeClock(w.clock, t) }));
  };

  return {
    workout,
    status: clock.status,
    started,
    elapsedSeconds: Math.floor(elapsedMs(clock, now) / 1000),
    /** Counted up, so it shows 1 until the moment it ends. */
    restSeconds: Math.ceil(restMs / 1000),
    now,
    notice,
    notStored,
    editSets,
    resume,
    pause: () => update((w, t) => ({ ...w, clock: pauseClock(w.clock, t) })),
    adjustRest: (seconds: number) => update((w, t) => ({ ...w, clock: adjustRest(w.clock, seconds, t) })),
    skipRest: () => update((w) => ({ ...w, clock: skipRest(w.clock) })),
    setMinutes: (minutes: number) => update((w) => ({ ...w, minutes })),
    answer: (exId: string, choice: 'used' | 'kept', sets?: (s: LoggedSet[]) => LoggedSet[]) =>
      update((w, t) => ({
        ...w,
        answered: { ...w.answered, [exId]: choice },
        sets: sets ? { ...w.sets, [exId]: sets(w.sets[exId] || []) } : w.sets,
        clock: { ...w.clock, lastActivityAt: t },
      })),
    replaceExercise: (oldId: string, next: WorkoutRoutine['exercises'][number]) =>
      update((w, t) => {
        const { [oldId]: old, ...rest } = w.sets;
        const sets: SessionSets = { ...rest, [next.id]: (old || []).map((s) => (s.completed ? s : { ...s, weight_kg: undefined })) };
        return {
          ...w,
          sets,
          routine: { ...w.routine, exercises: w.routine.exercises.map((e) => (e.id === oldId ? next : e)) },
          clock: { ...w.clock, lastActivityAt: t },
        };
      }),
    /** Ticks a set. Doing one means the workout is on, so a paused clock runs again. */
    completeSet: (exId: string, index: number, restSeconds: number, values?: Partial<LoggedSet>) => {
      prepareSound();
      if (clock.status === 'paused') setNotice('Workout resumed');
      update((w, t) => ({
        ...w,
        sets: { ...w.sets, [exId]: (w.sets[exId] || []).map((s, i) => (i === index ? { ...s, ...values, completed: true } : s)) },
        clock: startRest(w.clock, restSeconds, t),
      }));
    },
    uncompleteSet: (exId: string, index: number) =>
      editSets(exId, (sets) => sets.map((s, i) => (i === index ? { ...s, completed: false } : s))),
    /** Ends the session on this phone, once it is saved elsewhere or thrown away. */
    end: () => {
      over.current = true;
      clearActiveWorkout(userId);
    },
    /** Already saved: there is nothing to go back to. */
    isOver: () => over.current,
    reset: () => {
      clearActiveWorkout(userId);
      setWorkout(newWorkout(routine, Date.now()));
    },
  };
}
