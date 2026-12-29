'use client';

import React, { useState } from 'react';
import {
  Sliders,
  Shield,
  LogOut,
  ChevronRight,
  Lock,
  SunMoon,
} from 'lucide-react';
import { useTheme, ThemePreference } from '@/lib/theme';
import { NuviaBottomSheet } from '../NuviaBottomSheet';

const THEME_OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

interface ProfileSettingsSectionProps {
  onSignOut: () => void;
}

export function ProfileSettingsSection({
  onSignOut,
}: ProfileSettingsSectionProps) {
  const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
  const { preference, setTheme } = useTheme();

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-bold text-fg">Settings</h2>

      <div className="ios-card divide-y divide-line/60 overflow-hidden">
        {/* Appearance */}
        <div className="px-4 py-3 space-y-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-info/20 text-blue-ink">
              <SunMoon className="w-5 h-5" />
            </span>
            <span className="text-[15px] font-semibold text-fg">Appearance</span>
          </div>
          <div role="radiogroup" aria-label="Appearance" className="grid grid-cols-3 p-1 rounded-[var(--radius-control)] bg-elevated">
            {THEME_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={preference === opt.value}
                onClick={() => setTheme(opt.value)}
                className={`h-9 rounded-[10px] text-[13px] font-semibold transition-colors cursor-pointer ${
                  preference === opt.value ? 'bg-card text-fg shadow-sm' : 'text-muted hover:text-fg'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Units */}
        <div className="px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-accent/20 text-green-ink">
              <Sliders className="w-5 h-5" />
            </span>
            <span className="text-[15px] font-semibold text-fg">Units</span>
          </div>
          <span className="text-[13px] text-muted">kg, cm, kcal</span>
        </div>

        {/* Privacy & Stored Data */}
        <button type="button" onClick={() => setIsPrivacyModalOpen(true)} className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer">
          <span className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-success/25 text-activity-ink">
              <Shield className="w-5 h-5" />
            </span>
            <span className="text-[15px] font-semibold text-fg">Privacy and data</span>
          </span>
          <ChevronRight className="w-4 h-4 text-subtle shrink-0" />
        </button>

        {/* Sign Out (Red Destructive Row) */}
        <button type="button" onClick={onSignOut} className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer">
          <span className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-danger/25 text-red-ink">
              <LogOut className="w-5 h-5" />
            </span>
            <span className="text-[15px] font-semibold text-red-ink">Sign out</span>
          </span>
        </button>
      </div>

      {/* PRIVACY & DATA SHEET */}
      <NuviaBottomSheet
        isOpen={isPrivacyModalOpen}
        onClose={() => setIsPrivacyModalOpen(false)}
        variant="standard"
        ariaLabel="Privacy and data storage"
        contentClassName="space-y-4"
        title={
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-success/25 text-activity-ink">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-fg leading-snug">Privacy and data</h3>
              <p className="text-xs text-muted">How your health records are handled</p>
            </div>
          </div>
        }
      >
        <div className="space-y-3 text-sm text-fg-soft leading-relaxed">
          <p>
            <strong className="text-fg">Offline-First Architecture:</strong> Nuvia caches your daily nutrition, weight, and workout logs directly on your device. This guarantees instant tab navigation and seamless offline functionality.
          </p>
          <p>
            <strong className="text-fg">Encrypted Cloud Sync:</strong> When signed in, records sync securely to your private Supabase database protected with strict Row Level Security (RLS). Only your authenticated session can access your logs.
          </p>
          <p>
            <strong className="text-fg">AI Safety:</strong> Nuvia does not sell or share your biometric data. AI models only process anonymous context when you explicitly request a meal breakdown or workout recommendation.
          </p>
        </div>

        <div>
          <button
            type="button"
            onClick={() => setIsPrivacyModalOpen(false)}
            className="w-full h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </NuviaBottomSheet>
    </div>
  );
}
