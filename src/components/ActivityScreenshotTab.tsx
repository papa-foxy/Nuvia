'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ImagePlus } from 'lucide-react';
import { AiService } from '@/lib/ai-service';
import { DataService, getLocalDateString } from '@/lib/data-service';
import { compressImage } from '@/lib/image';
import { activityStartIso, findLoggedMatch, recalculate, type ScreenshotActivity } from '@/lib/activity-screenshot';
import type { ExerciseLog } from '@/types/database';

/** An activity as shown in the form. Numbers stay text while they are typed. */
interface Row {
  id: number;
  activity: ScreenshotActivity;
  minutes: string;
  km: string;
  kcal: string;
  selected: boolean;
}

const FIELD =
  'w-full min-w-0 h-11 px-3 rounded-[var(--radius-control)] bg-card border border-line text-base font-semibold text-fg tabular-nums appearance-none placeholder:text-subtle placeholder:font-normal focus:outline-none focus:border-accent';

const toRow = (activity: ScreenshotActivity, id: number, selected: boolean): Row => ({
  id,
  activity,
  minutes: String(activity.duration_minutes),
  km: activity.distance_km ? String(activity.distance_km) : '',
  kcal: String(activity.calories_burned),
  selected,
});

const isReady = (r: Row) => {
  const minutes = Number(r.minutes);
  return minutes >= 1 && minutes <= 1440 && Number(r.kcal) >= 0 && r.kcal !== '' && Number(r.km) >= 0 && r.activity.exercise_type.trim() !== '' && r.activity.date !== '';
};

/** Reads a screenshot of an activity (Strava, Apple Fitness, a watch…), then lets the user check and save it. */
export function ActivityScreenshotTab({
  userId,
  weightKg,
  onSaveExercise,
  onDone,
}: {
  userId: string | undefined;
  weightKg: number;
  onSaveExercise: (exerciseData: Record<string, unknown>) => Promise<void>;
  onDone: () => void;
}) {
  const [image, setImage] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [logs, setLogs] = useState<ExerciseLog[]>([]);
  const [saving, setSaving] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // Goes up with each picture and on close, so a late answer for an old one is ignored.
  const readId = useRef(0);

  useEffect(
    () => () => {
      readId.current++;
    },
    [],
  );

  const read = async (dataUrl: string) => {
    const id = ++readId.current;
    setError('');
    setRows([]);
    setReading(true);
    try {
      const [activities, existing] = await Promise.all([
        AiService.readActivityScreenshot({ image: dataUrl, today: getLocalDateString(), weightKg }),
        DataService.getExerciseLogs(userId).catch(() => [] as ExerciseLog[]),
      ]);
      if (id !== readId.current) return;
      setLogs(existing);
      setRows(activities.map((a, i) => toRow(a, i, !findLoggedMatch(a, existing))));
    } catch (e) {
      if (id === readId.current) setError(e instanceof Error ? e.message : 'Nuvia could not read the screenshot. Try again.');
    } finally {
      if (id === readId.current) setReading(false);
    }
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    let dataUrl: string;
    try {
      // Larger than meal photos: the numbers in a screenshot are small.
      dataUrl = await compressImage(file, 1800, 0.88);
    } catch {
      setError('That picture could not be opened. Try another one.');
      return;
    }
    setImage(dataUrl);
    await read(dataUrl);
  };

  const edit = (id: number, change: Partial<Row>, activity?: Partial<ScreenshotActivity>) =>
    setRows((all) =>
      all.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...change };
        const updated = recalculate(
          {
            ...r.activity,
            ...activity,
            duration_minutes: Math.round(Number(next.minutes)) || 0,
            distance_km: Number(next.km) || null,
          },
          weightKg,
        );
        return { ...next, activity: updated, kcal: change.kcal === undefined && updated.calories_estimated ? String(updated.calories_burned) : next.kcal };
      }),
    );

  const chosen = rows.filter((r) => r.selected);
  const canSave = chosen.length > 0 && chosen.every(isReady);

  const save = async () => {
    setSaving(true);
    setError('');
    const today = getLocalDateString();
    try {
      for (const r of chosen) {
        const a = r.activity;
        const type = a.exercise_type.trim();
        await onSaveExercise({
          exercise_type: type,
          duration_minutes: a.duration_minutes,
          intensity: a.intensity,
          distance_km: a.distance_km,
          calories_burned: Math.round(Number(r.kcal)),
          source: 'text',
          description: `${type} (${a.duration_minutes}m)${a.source_app ? ` from ${a.source_app}` : ''}`,
          confidence: a.calories_estimated ? 'medium' : 'high',
          ai_analysis: {
            import_source: 'screenshot',
            source_app: a.source_app,
            calories_estimated: a.calories_estimated,
          },
          created_at: activityStartIso(a, today),
        });
        // Saved ones leave the list, so trying again after an error never logs them twice.
        setRows((all) => all.filter((x) => x.id !== r.id));
      }
      onDone();
    } catch {
      setError('Not everything was saved. What is left is still here, so try again.');
      setSaving(false);
    }
  };

  const several = rows.length > 1;

  return (
    <>
      <div className="px-5 py-4 overflow-y-auto overscroll-contain space-y-4">
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-label="Activity screenshot"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            void choose(file);
          }}
        />

        {!image ? (
          <div className="py-2">
            <p className="text-[15px] font-bold text-fg">Add a screenshot of your activity</p>
            <p className="mt-1 text-[13px] text-muted leading-relaxed">
              Strava, adidas Running, Apple Fitness, Garmin, a watch or a gym machine all work. Make sure the time shows. Distance, calories and
              date are read too.
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local data URL, nothing to optimise */}
            <img src={image} alt="Your screenshot" className="w-14 h-20 shrink-0 rounded-xl object-cover object-top border border-line" />
            <div className="min-w-0 flex-1" aria-live="polite">
              <p className="text-[15px] font-bold text-fg">
                {reading ? 'Reading your screenshot…' : rows.length ? (several ? `${rows.length} activities found` : 'Check the details') : 'Nothing to log yet'}
              </p>
              {!reading && rows.length > 0 && <p className="mt-0.5 text-[13px] text-muted">Fix anything that was read wrong, then save.</p>}
              {!reading && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => fileInput.current?.click()}
                  className="-mb-2 py-2 text-[13px] font-semibold text-green-ink cursor-pointer disabled:opacity-50"
                >
                  Choose another
                </button>
              )}
            </div>
          </div>
        )}

        {error && (
          <p role="alert" className="px-3.5 py-3 rounded-2xl bg-danger/20 text-[13px] font-medium text-red-ink flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span className="min-w-0 break-words">{error}</span>
          </p>
        )}

        {rows.map((r, i) => {
          const a = r.activity;
          const logged = a.date ? findLoggedMatch(a, logs) : null;
          const name = several ? `Activity ${i + 1}` : 'Activity';
          return (
            <section key={r.id} aria-label={name} className="rounded-[var(--radius-card)] bg-elevated p-4 space-y-3">
              {logged && (
                <p className="text-[13px] font-medium text-orange-ink">
                  Looks already logged: {logged.exercise_type || 'activity'}, {logged.duration_minutes} min on the same day.
                </p>
              )}
              {(several || logged) && (
                <label className="flex items-center gap-3 min-h-6 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={r.selected}
                    disabled={saving}
                    onChange={(e) => setRows((all) => all.map((x) => (x.id === r.id ? { ...x, selected: e.target.checked } : x)))}
                    className="w-5 h-5 shrink-0 accent-[var(--theme-accent)]"
                  />
                  <span className="text-sm font-bold text-fg">{several ? `Save activity ${i + 1}` : 'Save it anyway'}</span>
                </label>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block min-w-0">
                  <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Activity</span>
                  <input type="text" maxLength={60} value={a.exercise_type} onChange={(e) => edit(r.id, {}, { exercise_type: e.target.value })} className={FIELD} />
                </label>
                <label className="block min-w-0">
                  <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Date</span>
                  <input
                    type="date"
                    max={getLocalDateString()}
                    value={a.date}
                    onChange={(e) => edit(r.id, {}, { date: e.target.value, date_found: true })}
                    className={FIELD}
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <label className="block min-w-0">
                  <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Minutes</span>
                  <input type="number" inputMode="numeric" min={1} max={1440} value={r.minutes} onChange={(e) => edit(r.id, { minutes: e.target.value })} className={FIELD} />
                </label>
                <label className="block min-w-0">
                  <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Km</span>
                  <input type="number" inputMode="decimal" min={0} step="0.01" value={r.km} placeholder="None" onChange={(e) => edit(r.id, { km: e.target.value })} className={FIELD} />
                </label>
                <label className="block min-w-0">
                  <span className="block text-[13px] font-semibold text-fg-soft mb-1.5">Calories</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    value={r.kcal}
                    onChange={(e) => edit(r.id, { kcal: e.target.value }, { calories_estimated: false, calories_burned: Number(e.target.value) || 0 })}
                    className={FIELD}
                  />
                </label>
              </div>
              {(a.calories_estimated || !a.date_found) && (
                <p className="text-[13px] text-muted leading-relaxed">
                  {[
                    a.calories_estimated && 'No calories in the screenshot, so this is an estimate from your weight.',
                    !a.date_found && 'No date found, so it is set to today.',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                </p>
              )}
            </section>
          );
        })}
      </div>

      <div className="px-5 py-3.5 border-t border-line/60 shrink-0">
        {rows.length > 0 ? (
          <button
            type="button"
            onClick={save}
            disabled={!canSave || saving}
            className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm transition active:scale-[0.98] cursor-pointer"
          >
            {saving ? 'Saving…' : chosen.length > 1 ? `Save ${chosen.length} activities` : 'Save activity'}
          </button>
        ) : image && error && !reading ? (
          <button
            type="button"
            onClick={() => read(image)}
            className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-sm transition active:scale-[0.98] cursor-pointer"
          >
            Try again
          </button>
        ) : (
          <button
            type="button"
            disabled={reading}
            onClick={() => fileInput.current?.click()}
            className="w-full h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm transition active:scale-[0.98] cursor-pointer flex items-center justify-center gap-2"
          >
            {!reading && <ImagePlus className="w-4 h-4" aria-hidden="true" />}
            {reading ? 'Reading…' : 'Choose screenshot'}
          </button>
        )}
      </div>
    </>
  );
}
