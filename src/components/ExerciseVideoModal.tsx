'use client';

import React, { useState } from 'react';
import { X, ExternalLink, Play, CheckCircle2, AlertCircle } from 'lucide-react';
import { RoutineExercise } from '@/types/routine';
import { PLAYLIST_ID, PLAYLIST_VIDEO_ID } from '@/lib/exercise-catalog';
import { ExerciseThumbnail } from './ExerciseThumbnail';

interface ExerciseVideoModalProps {
  exercise: RoutineExercise | null;
  isOpen: boolean;
  onClose: () => void;
  onCompleteExercise?: (exercise: RoutineExercise) => void;
}

export function ExerciseVideoModal({
  exercise,
  isOpen,
  onClose,
  onCompleteExercise,
}: ExerciseVideoModalProps) {
  const [videoFailed, setVideoFailed] = useState(false);

  if (!isOpen || !exercise) return null;

  const targetVideoId = exercise.youtube_id || PLAYLIST_VIDEO_ID;
  const hasVideo = !!targetVideoId && targetVideoId !== '';
  const embedUrl = hasVideo
    ? `https://www.youtube-nocookie.com/embed/${targetVideoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1`
    : '';
  const youtubeWatchUrl = `https://www.youtube.com/watch?v=${targetVideoId}`;

  return (
    // Same placement as the shared bottom sheet: above the nav, below the status bar.
    <div
      className="fixed inset-x-0 top-0 z-[45] bg-black/40 backdrop-blur-sm flex items-end justify-center animate-fadeIn"
      style={{ bottom: 'calc(var(--bottom-nav-height, 56px) + env(safe-area-inset-bottom, 0px))' }}
    >
      <div className="w-full max-w-lg bg-card border-t border-x border-line/60 rounded-t-[28px] overflow-hidden shadow-2xl animate-slideUp flex flex-col max-h-[var(--sheet-max-h)]">
        {/* Modal Header */}
        <div className="p-5 pb-4 flex items-center gap-3 shrink-0">
          <ExerciseThumbnail exercise={exercise} aspectRatio="1/1" className="w-12 h-12 shrink-0" />
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-bold text-fg leading-snug line-clamp-2">{exercise.name}</h3>
            <p className="text-xs text-muted mt-0.5 tabular-nums">
              {exercise.target_muscle} · {exercise.sets} sets × {exercise.reps}
            </p>
          </div>

          <button type="button" onClick={onClose} aria-label="Close" className="w-10 h-10 rounded-full bg-elevated hover:bg-elevated-2 flex items-center justify-center text-muted hover:text-fg shrink-0 transition-colors cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Video Player or Fallback */}
        {hasVideo && !videoFailed ? (
          <div className="relative w-full aspect-video bg-elevated flex items-center justify-center overflow-hidden shrink-0">
            {/* We use an invisible overlay to detect iframe load failures */}
            <iframe
              key={targetVideoId}
              src={embedUrl}
              title={`${exercise.name} tutorial video`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="w-full h-full border-0"
              onError={() => setVideoFailed(true)}
            />
          </div>
        ) : (
          /* Fallback: show exercise description / instructions when video unavailable */
          <div className="mx-5 p-4 rounded-2xl bg-elevated space-y-3">
            {videoFailed && (
              <div className="flex items-center gap-2 text-orange-ink text-[13px] font-medium">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>This video is unavailable. Here is a short guide instead.</span>
              </div>
            )}
            {!hasVideo && (
              <div className="flex items-center gap-2 text-muted text-[13px]">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>No video linked for this custom exercise.</span>
              </div>
            )}
            <div className="space-y-2">
              <p className="text-sm font-bold text-fg">
                How to perform
              </p>
              <p className="text-sm text-fg-soft leading-relaxed">
                {exercise.notes || `Perform ${exercise.sets} sets of ${exercise.reps} with proper form and controlled movement. Focus on your ${exercise.target_muscle.toLowerCase()} muscles throughout the entire range of motion.`}
              </p>
              {exercise.rest_seconds && (
                <p className="text-xs text-muted">
                  Rest {exercise.rest_seconds}s between sets.
                </p>
              )}
            </div>
          </div>
        )}

        {/* Action Bar & Details */}
        <div className="p-5 space-y-3 overflow-y-auto">
          {exercise.notes && hasVideo && !videoFailed && (
            <p className="text-[13px] text-fg-soft leading-relaxed">
              <span className="font-semibold text-fg">Setup: </span>
              {exercise.notes}
            </p>
          )}

          {/* External YouTube Link (only if video exists) */}
          {hasVideo && (
            <a
              href={youtubeWatchUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 p-3 rounded-2xl bg-elevated hover:bg-elevated-2 transition-colors"
            >
              <span className="w-10 h-10 rounded-xl bg-danger/25 text-red-ink flex items-center justify-center shrink-0" aria-hidden="true">
                <Play className="w-4 h-4 fill-current" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-fg">Open in YouTube</span>
                <span className="block text-xs text-muted">Watch it full screen</span>
              </span>
              <ExternalLink className="w-4 h-4 text-muted shrink-0" />
            </a>
          )}

          {/* Buttons */}
          <div className="pt-1 flex items-center gap-2">
            {onCompleteExercise && (
              <button
                type="button"
                onClick={() => {
                  onCompleteExercise(exercise);
                  onClose();
                }}
                className="flex-1 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Mark done and log</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className={`h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm transition-colors cursor-pointer ${onCompleteExercise ? 'px-6' : 'flex-1'}`}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
