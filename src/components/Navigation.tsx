'use client';

import React, { useState } from 'react';
import { House, Dumbbell, Utensils, TrendingUp, Activity, User, Plus, Camera, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { NuviaBottomSheet } from './NuviaBottomSheet';

export type TabType = 'home' | 'meals' | 'exercise' | 'progress' | 'coach' | 'profile' | 'summary' | 'goals';

interface NavigationProps {
  activeTab: TabType;
  setActiveTab: (tab: TabType) => void;
  onOpenAddMeal?: () => void;
  onOpenAddExercise?: () => void;
}

export function TopBar({
  activeTab,
  setActiveTab,
}: {
  activeTab: TabType;
  setActiveTab: (tab: TabType) => void;
}) {
  const { user, profile } = useAuth();
  const avatarUrl = profile?.avatar_url || user?.avatar_url;
  const displayName = profile?.name || user?.full_name || 'U';

  return (
    <header className="sticky top-0 z-40 w-full ios-blur border-b border-fg/[0.08] px-5 py-3 flex items-center justify-between">
      <div 
        className="flex items-center gap-2 cursor-pointer select-none"
        onClick={() => setActiveTab('home')}
      >
        <span className="text-base font-semibold tracking-tight text-fg">
          Nuvia
        </span>
      </div>

      <div className="flex items-center gap-3">
        <button
          onClick={() => setActiveTab('coach')}
          className={`text-xs font-medium px-2.5 py-1 rounded-full transition-colors ${
            activeTab === 'coach'
              ? 'bg-fg text-app font-semibold'
              : 'text-muted hover:text-fg'
          }`}
        >
          Nuvia
        </button>

        <button
          onClick={() => setActiveTab('profile')}
          className="w-8 h-8 rounded-full bg-card border border-fg/[0.15] flex items-center justify-center text-xs font-semibold text-fg hover:border-accent/50 transition-all overflow-hidden shadow-sm"
          title="Profile"
        >
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : displayName ? (
            displayName.charAt(0).toUpperCase()
          ) : (
            <User className="w-3.5 h-3.5 text-muted" />
          )}
        </button>
      </div>
    </header>
  );
}

function NavItem({
  label,
  icon: Icon,
  active,
  onClick,
}: {
  label: string;
  icon: LucideIcon;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`relative flex flex-col items-center justify-center gap-0.5 h-[50px] rounded-[20px] transition-colors duration-200 cursor-pointer active:scale-95 ${
        active ? 'bg-accent/25 text-green-ink' : 'text-muted hover:text-fg'
      }`}
    >
      <Icon className={`w-[22px] h-[22px] ${active ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
      <span className={`text-[10.5px] tracking-tight ${active ? 'font-bold' : 'font-semibold'}`}>{label}</span>
    </button>
  );
}

export function BottomNav({
  activeTab,
  setActiveTab,
  onOpenAddMeal,
  onOpenAddExercise,
}: NavigationProps) {
  const [showLogSheet, setShowLogSheet] = useState(false);

  return (
    <>
      {/* Floating glass bar. The strip around it lets taps through to the content. */}
      <div className="nav-zone absolute bottom-0 left-0 right-0 z-50 h-[calc(var(--bottom-nav-height,74px)+env(safe-area-inset-bottom,0px))] pointer-events-none">
      <nav
        aria-label="Primary"
        className="glass absolute left-3 right-3 bottom-[max(8px,calc(env(safe-area-inset-bottom,0px)-8px))] h-[62px] rounded-[31px] px-1.5 grid grid-cols-5 items-center gap-0.5 pointer-events-auto"
      >
        <NavItem label="Home" icon={House} active={activeTab === 'home'} onClick={() => setActiveTab('home')} />
        <NavItem
          label="Workout"
          icon={Dumbbell}
          active={activeTab === 'exercise'}
          onClick={() => setActiveTab('exercise')}
        />

        {/* Action Center: (+) rotates to (×) while the Log Entry sheet is open */}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setShowLogSheet((prev) => !prev)}
            className={`w-[50px] h-[50px] rounded-full flex items-center justify-center active:scale-90 transition-all duration-300 cursor-pointer ${
              showLogSheet
                ? 'bg-elevated text-fg rotate-45'
                : 'bg-gradient-to-br from-accent to-info text-on-accent rotate-0 shadow-lg shadow-accent/40'
            }`}
            aria-label={showLogSheet ? 'Close log menu' : 'Log meal or activity'}
            aria-expanded={showLogSheet}
          >
            <Plus className="w-6 h-6 stroke-[2.5]" />
          </button>
        </div>

        <NavItem
          label="Nutrition"
          icon={Utensils}
          active={activeTab === 'meals' || activeTab === 'summary'}
          onClick={() => setActiveTab('meals')}
        />
        <NavItem
          label="Progress"
          icon={TrendingUp}
          active={activeTab === 'progress'}
          onClick={() => setActiveTab('progress')}
        />
      </nav>
      </div>

      {/* Unified Compact Log Action Sheet */}
      <NuviaBottomSheet
        isOpen={showLogSheet}
        onClose={() => setShowLogSheet(false)}
        variant="standard"
        title="Add to today"
        subtitle="What would you like to log?"
        maxWidth="max-w-md"
      >
        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => {
              setShowLogSheet(false);
              onOpenAddMeal?.();
            }}
            className="w-full p-4 rounded-[20px] bg-calories/15 text-left transition-transform flex items-center gap-4 cursor-pointer active:scale-[0.98]"
          >
            <div className="w-12 h-12 rounded-2xl bg-calories text-on-accent flex items-center justify-center shrink-0">
              <Camera className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <p className="text-base font-bold text-fg">Log a meal</p>
              <p className="text-[13px] text-fg-soft">Take a photo or type what you ate</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setShowLogSheet(false);
              onOpenAddExercise?.();
            }}
            className="w-full p-4 rounded-[20px] bg-activity/15 text-left transition-transform flex items-center gap-4 cursor-pointer active:scale-[0.98]"
          >
            <div className="w-12 h-12 rounded-2xl bg-activity text-on-accent flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <p className="text-base font-bold text-fg">Log an activity</p>
              <p className="text-[13px] text-fg-soft">Workout, run, walk or sport</p>
            </div>
          </button>
        </div>
      </NuviaBottomSheet>
    </>
  );
}
