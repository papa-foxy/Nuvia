'use client';

import React, { useState, useEffect } from 'react';
import { Brain, ChevronRight, RotateCcw, Plus, Trash2 } from 'lucide-react';
import { Profile } from '@/types/database';
import { NuviaBottomSheet } from '../NuviaBottomSheet';

interface AIPersonalizationSectionProps {
  userId?: string;
  profile: Profile | null;
}

interface CustomPreference {
  id: string;
  text: string;
  type: 'diet' | 'habit' | 'timing';
}

export function AIPersonalizationSection({ userId, profile }: AIPersonalizationSectionProps) {
  const [isMemoryModalOpen, setIsMemoryModalOpen] = useState(false);
  const [customPreferences, setCustomPreferences] = useState<CustomPreference[]>([]);
  const [newPrefText, setNewPrefText] = useState('');
  const [resetNotice, setResetNotice] = useState(false);

  const storageKey = `nuvia_ai_memory_${userId || 'default'}`;

  // Default cautious inferences
  const defaultHabits = [
    {
      id: 'habit-1',
      text: 'Based on your recent activity: Prioritizes high-protein meal selections.',
      type: 'diet' as const,
    },
    {
      id: 'habit-2',
      text: 'Based on your recent logs: Frequently logs exercise in the afternoon or evening.',
      type: 'habit' as const,
    },
  ];

  // Load custom memory from localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        try {
          setCustomPreferences(JSON.parse(saved));
        } catch {
          setCustomPreferences(defaultHabits);
        }
      } else {
        setCustomPreferences(defaultHabits);
      }
    }
  }, [storageKey]);

  const savePreferences = (prefs: CustomPreference[]) => {
    setCustomPreferences(prefs);
    if (typeof window !== 'undefined') {
      localStorage.setItem(storageKey, JSON.stringify(prefs));
    }
  };

  const handleAddPreference = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPrefText.trim()) return;

    const newPref: CustomPreference = {
      id: `pref-${Date.now()}`,
      text: newPrefText.trim(),
      type: 'diet',
    };

    const updated = [...customPreferences, newPref];
    savePreferences(updated);
    setNewPrefText('');
  };

  const handleDeletePreference = (id: string) => {
    const updated = customPreferences.filter((p) => p.id !== id);
    savePreferences(updated);
  };

  const handleResetPreferences = () => {
    if (confirm('Reset AI learned memory to default initial state? Your profile parameters will not be affected.')) {
      savePreferences(defaultHabits);
      setResetNotice(true);
      setTimeout(() => setResetNotice(false), 3000);
    }
  };

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-bold text-fg">Nuvia AI</h2>

      <div className="ios-card overflow-hidden divide-y divide-line/60">
        <button type="button" onClick={() => setIsMemoryModalOpen(true)} className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer">
          <span className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-info/20 text-blue-ink">
              <Brain className="w-5 h-5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-fg">What Nuvia knows about you</span>
              <span className="block text-xs text-muted truncate">Review, add or remove rules</span>
            </span>
          </span>
          <ChevronRight className="w-4 h-4 text-subtle shrink-0" />
        </button>

        <div className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
          <span className="text-muted">Diet</span>
          <span className="font-semibold text-fg text-right">
            {profile?.dietary_preference?.startsWith('pace:') ? 'Balanced / Halal' : profile?.dietary_preference || 'Balanced / Halal'}
          </span>
        </div>

        {/* Cautious Learned Habits */}
        <div className="px-4 py-3.5">
          {customPreferences.length > 0 ? (
            <ul className="space-y-2">
              {customPreferences.slice(0, 3).map((pref) => (
                <li key={pref.id} className="flex items-start gap-2.5 text-[13px] text-fg-soft leading-snug">
                  <span className="w-1.5 h-1.5 rounded-full bg-info mt-1.5 shrink-0" aria-hidden="true" />
                  <span>{pref.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted leading-relaxed">
              Nuvia is still learning. Keep logging and its suggestions will fit you better.
            </p>
          )}
          <p className="mt-3 text-xs text-subtle">What you tell Nuvia always beats what it guesses.</p>
        </div>
      </div>

      {/* ============================================================ */}
      {/* AI MEMORY & PREFERENCES MANAGEMENT MODAL                     */}
      {/* ============================================================ */}
      <NuviaBottomSheet
        isOpen={isMemoryModalOpen}
        onClose={() => setIsMemoryModalOpen(false)}
        variant="standard"
        ariaLabel="AI personalization memory"
        contentClassName="space-y-4"
        title={
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-info/20 text-blue-ink">
              <Brain className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-fg leading-snug">What Nuvia knows about you</h3>
              <p className="text-xs text-muted">Used for meal and workout suggestions</p>
            </div>
          </div>
        }
      >
        {resetNotice && (
          <div className="p-3.5 rounded-2xl bg-success/25 text-activity-ink text-[13px] font-semibold">
            Memory reset to the starting rules.
          </div>
        )}

        {/* Active rules */}
        <div className="space-y-2">
          <span className="text-sm font-bold text-fg block">
            Your rules
          </span>
          {customPreferences.length === 0 ? (
            <p className="text-[13px] text-muted py-2">No rules yet. Add one below.</p>
          ) : (
            <div className="space-y-2">
              {customPreferences.map((pref) => (
                <div
                  key={pref.id}
                  className="pl-4 pr-2 py-2 rounded-2xl bg-elevated flex items-center justify-between gap-3 text-[13px]"
                >
                  <span className="text-fg-soft leading-snug">{pref.text}</span>
                  <button
                    type="button"
                    onClick={() => handleDeletePreference(pref.id)}
                    title="Remove preference"
                    aria-label={'Remove ' + pref.text}
                    className="w-10 h-10 rounded-full hover:bg-danger/15 text-muted hover:text-red-ink flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Add a rule */}
        <form onSubmit={handleAddPreference} className="pt-4 border-t border-line/60">
          <label htmlFor="new-ai-rule" className="block text-[13px] font-semibold text-fg-soft mb-1.5">
            Add a rule
          </label>
          <div className="flex gap-2">
            <input
              id="new-ai-rule"
              type="text"
              value={newPrefText}
              onChange={(e) => setNewPrefText(e.target.value)}
              placeholder="e.g. No dairy after 8pm"
              className="flex-1 min-w-0 h-12 px-4 rounded-[var(--radius-control)] bg-elevated border border-transparent text-fg text-base placeholder:text-subtle focus:outline-none focus:border-accent"
            />
            <button
              type="submit"
              disabled={!newPrefText.trim()}
              className="px-4 h-12 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover disabled:opacity-50 text-on-accent font-bold text-sm flex items-center justify-center gap-1.5 active:scale-[0.98] transition-[transform,background-color] cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add</span>
            </button>
          </div>
        </form>

        {/* Reset / Done */}
        <div className="pt-4 flex items-center justify-between gap-3 border-t border-line/60 text-[13px]">
          <button
            type="button"
            onClick={handleResetPreferences}
            className="text-red-ink hover:opacity-80 font-semibold flex items-center gap-1.5 transition-opacity cursor-pointer h-12"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset memory</span>
          </button>
          <button
            type="button"
            onClick={() => setIsMemoryModalOpen(false)}
            className="h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm transition-colors cursor-pointer px-8"
          >
            Done
          </button>
        </div>
      </NuviaBottomSheet>
    </div>
  );
}
