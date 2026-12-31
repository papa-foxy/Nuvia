'use client';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SHEET_ROOT_ID } from '../NuviaBottomSheet';
import { ProgressBar } from '../ui';
import { formatRange, type RepTarget } from '@/lib/rep-target';
import { keepScreenOn, playSignal, prepareSound } from '@/lib/workout-signals';

const READY_MS = 3000;
const SWITCH_MS = 5000;

export interface HoldResult {
  reps: number;
  left_sec?: number;
  right_sec?: number;
}

type Phase = { name: 'ready' | 'left' | 'switch' | 'right'; startedAt: number };

const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Counts up while a plank or other hold lasts. The time comes from the moment it
 * started, so it is right even if the screen misses a beat.
 */
export function HoldTimer({
  name,
  setNumber,
  target,
  goal,
  onDone,
  onCancel,
}: {
  name: string;
  setNumber: number;
  target: RepTarget;
  /** Seconds to aim for: the top of the range, or a longer suggestion. */
  goal: number;
  onDone: (result: HoldResult) => void;
  onCancel: () => void;
}) {
  const [phase, setPhase] = useState<Phase>(() => ({ name: 'ready', startedAt: Date.now() }));
  const [now, setNow] = useState(() => Date.now());
  const leftRef = useRef(0);
  const lastSecond = useRef(-1);

  const holding = phase.name === 'left' || phase.name === 'right';
  const waitMs = phase.name === 'switch' ? SWITCH_MS : READY_MS;
  const passed = Math.max(0, now - phase.startedAt);
  const seconds = holding ? Math.floor(passed / 1000) : Math.max(1, Math.ceil((waitMs - passed) / 1000));

  useEffect(() => keepScreenOn(), []);

  useEffect(() => {
    lastSecond.current = -1;
    const step = () => {
      const t = Date.now();
      setNow(t);
      const ms = t - phase.startedAt;
      const second = Math.floor(ms / 1000);
      if (second === lastSecond.current) return;
      lastSecond.current = second;
      if (holding) {
        if (second > 0 && (second === target.min || second === goal)) playSignal('mark');
      } else if (ms >= waitMs) {
        playSignal('mark');
        setPhase({ name: phase.name === 'ready' ? 'left' : 'right', startedAt: t });
      } else if (waitMs - ms <= 3100) {
        playSignal('tick');
      }
    };
    step();
    const id = setInterval(step, 100);
    return () => clearInterval(id);
  }, [phase, holding, waitMs, target.min, goal]);

  const stop = () => {
    prepareSound();
    const held = Math.max(1, Math.round((Date.now() - phase.startedAt) / 1000));
    if (phase.name === 'left' && target.perSide) {
      leftRef.current = held;
      setPhase({ name: 'switch', startedAt: Date.now() });
      return;
    }
    if (phase.name === 'right') onDone({ reps: Math.min(leftRef.current, held), left_sec: leftRef.current, right_sec: held });
    else onDone({ reps: held });
  };

  const side = target.perSide ? (phase.name === 'right' || phase.name === 'switch' ? 'Right side' : 'Left side') : null;
  const message = !holding
    ? phase.name === 'switch'
      ? 'Change sides'
      : 'Get into position'
    : seconds >= goal
      ? 'Target reached. Stop when you like.'
      : seconds >= target.min
        ? `Minimum done. ${goal - seconds} sec to the target.`
        : `${target.min - seconds} sec to the minimum`;

  const view = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${name} timer`}
      className="fixed md:absolute inset-0 z-[60] bg-app flex flex-col px-6 text-center animate-fadeIn"
      style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 24px)', paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 24px)' }}
    >
      <p className="text-lg font-bold text-fg">{name}</p>
      <p className="mt-1 text-sm text-muted tabular-nums">
        Set {setNumber} · {formatRange(target)}
        {side ? ` · ${side}` : ''}
      </p>

      <div className="flex-1 flex flex-col items-center justify-center">
        <p
          role="timer"
          className={`text-[104px] leading-none font-extrabold tracking-tight tabular-nums ${holding ? 'text-fg' : 'text-muted'}`}
        >
          {holding ? clockText(seconds) : seconds}
        </p>
        <p aria-live="polite" className="mt-5 text-base font-semibold text-fg-soft tabular-nums">
          {message}
        </p>
        <ProgressBar
          value={holding ? Math.min(seconds, goal) : 0}
          max={goal}
          tone="activity"
          label="Progress to the target"
          className="mt-6 w-full max-w-xs !h-2.5"
        />
      </div>

      <div className="w-full max-w-sm mx-auto space-y-2">
        {holding ? (
          <button
            type="button"
            onClick={stop}
            className="w-full h-16 rounded-2xl bg-accent hover:bg-accent-hover text-on-accent text-lg font-bold active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
          >
            {phase.name === 'left' && target.perSide ? 'Stop left side' : 'Stop and save'}
          </button>
        ) : (
          <div className="h-16" />
        )}
        <button type="button" onClick={onCancel} className="w-full h-12 text-sm font-semibold text-muted hover:text-fg cursor-pointer">
          Cancel
        </button>
      </div>
    </div>
  );

  const root = typeof document !== 'undefined' ? document.getElementById(SHEET_ROOT_ID) : null;
  return root ? createPortal(view, root) : view;
}
