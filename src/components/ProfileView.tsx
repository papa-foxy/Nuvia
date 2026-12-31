'use client';

import React, { useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { ChevronRight, Target, TrendingUp } from 'lucide-react';

import { ProfileHeader } from './profile/ProfileHeader';
import { AboutYouSection } from './profile/AboutYouSection';
import { AIPersonalizationSection } from './profile/AIPersonalizationSection';
import { ProfileSettingsSection } from './profile/ProfileSettingsSection';
import { HealthSyncConnect } from './profile/HealthSyncConnect';
import { StravaConnect } from './profile/StravaConnect';
import { WidgetConnect } from './profile/WidgetConnect';

interface ProfileViewProps {
  onReplayOnboarding: () => void;
  onNavigateTab?: (tab: string) => void;
  onOpenAddMeal?: () => void;
  onOpenAddExercise?: () => void;
}

export function ProfileView({
  onReplayOnboarding,
  onNavigateTab,
}: ProfileViewProps) {
  const { user, profile, signOut, refreshProfileAndGoals, isLoading } = useAuth();

  const [isAboutYouEditing, setIsAboutYouEditing] = useState(false);

  // SKELETON LOADING STATE
  if (isLoading && !profile && !user) {
    return (
      <div className="flex-1 flex flex-col pb-24 px-5 pt-6 w-full max-w-md mx-auto space-y-5 animate-pulse" aria-label="Loading profile">
        {/* Header Skeleton */}
        <div className="flex flex-col items-center text-center space-y-3 pt-2">
          <div className="w-24 h-24 rounded-full bg-elevated" />
          <div className="w-32 h-5 rounded-lg bg-elevated" />
          <div className="w-44 h-3 rounded-lg bg-elevated" />
          <div className="w-28 h-10 rounded-full bg-elevated mt-1" />
        </div>

        {/* Links Skeleton */}
        <div className="ios-card h-32" />

        {/* About You Skeleton */}
        <div className="ios-card h-56" />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col pb-24 px-5 pt-4 w-full max-w-md mx-auto space-y-6">
      {/* 1. PROFILE HEADER (Personal, Apple-inspired) */}
      <ProfileHeader
        user={user}
        profile={profile}
        onEditProfile={() => setIsAboutYouEditing(true)}
      />

      {/* Goals, targets and history each have their own screen; link to them
          instead of repeating them here. */}
      <nav aria-label="Goals and progress" className="ios-card divide-y divide-line/60 overflow-hidden">
        {[
          { label: 'Goals & daily targets', hint: 'Weight goal, calories and macros', icon: Target, tone: 'text-muted', tab: 'goals' },
          { label: 'Progress & history', hint: 'Workouts, records, body weight', icon: TrendingUp, tone: 'text-muted', tab: 'progress' },
        ].map((row) => (
          <button
            key={row.tab}
            type="button"
            onClick={() => onNavigateTab?.(row.tab)}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-3 min-w-0">
              <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${row.tone}`}>
                <row.icon className="w-5 h-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-semibold text-fg">{row.label}</span>
                <span className="block text-xs text-muted truncate">{row.hint}</span>
              </span>
            </span>
            <ChevronRight className="w-4 h-4 text-subtle shrink-0" />
          </button>
        ))}
      </nav>

      {/* Connections: activity apps */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold text-fg">Connected apps</h2>
        <section aria-label="Connected apps" className="ios-card divide-y divide-line/60 overflow-hidden">
          <WidgetConnect />
          <HealthSyncConnect />
          <StravaConnect />
        </section>
      </div>

      {/* 6. ABOUT YOU (Stored profile parameters with inline editor) */}
      <AboutYouSection
        profile={profile}
        onProfileUpdated={refreshProfileAndGoals}
        onReplayOnboarding={onReplayOnboarding}
        isEditing={isAboutYouEditing}
        onOpenEdit={() => setIsAboutYouEditing(true)}
        onCloseEdit={() => setIsAboutYouEditing(false)}
      />

      {/* 7. AI PERSONALIZATION & USER CONTROL */}
      <AIPersonalizationSection
        userId={user?.id}
        profile={profile}
      />

      {/* 8. SETTINGS & ACCOUNT SESSION */}
      <ProfileSettingsSection
        onSignOut={signOut}
      />

      {/* Footer Branding */}
      <p className="text-center text-[11px] text-subtle pt-2 pb-1">
        Nuvia
      </p>
    </div>
  );
}
