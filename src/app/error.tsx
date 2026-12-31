'use client'; // Error boundaries must be Client Components

import { useEffect, useState } from 'react';

function hasOpenWorkout(): boolean {
  try {
    return Object.keys(localStorage).some((k) => k.startsWith('nuvia_active_workout_'));
  } catch {
    return false;
  }
}

export default function ErrorScreen({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const [workoutOpen] = useState(() => typeof window !== 'undefined' && hasOpenWorkout());
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="min-h-dvh bg-app flex flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-extrabold text-fg">Nuvia stopped working</h1>
      <p className="mt-2 max-w-xs text-sm text-fg-soft leading-relaxed">
        {workoutOpen
          ? 'Your workout is safe on this phone. Open Nuvia again and it’s waiting in the Workout tab.'
          : 'What you saved is safe. Try again, or reload if it keeps happening.'}
      </p>
      <div className="mt-6 w-full max-w-xs space-y-2">
        <button type="button" onClick={() => retry()} className="w-full h-12 rounded-[var(--radius-control)] bg-accent text-on-accent font-bold text-sm cursor-pointer">
          Try again
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full h-12 rounded-[var(--radius-control)] bg-elevated text-fg font-semibold text-sm cursor-pointer"
        >
          Reload Nuvia
        </button>
      </div>
    </main>
  );
}
