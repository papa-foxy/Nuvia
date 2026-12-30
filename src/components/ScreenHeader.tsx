'use client';

import React from 'react';
import { Flame, User } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

/**
 * Top-of-screen header: large title, optional line under it, streak pill and the
 * avatar button that opens Profile (Profile is not a bottom-nav tab).
 */
export function ScreenHeader({
  subtitle,
  title,
  streak,
  onOpenProfile,
  trailing,
}: {
  subtitle?: string;
  title: string;
  streak?: number | null;
  onOpenProfile?: () => void;
  trailing?: React.ReactNode;
}) {
  const { user, profile } = useAuth();
  const avatarUrl = profile?.avatar_url || user?.avatar_url;
  const initial = (profile?.name || user?.full_name || '').trim().charAt(0).toUpperCase();

  return (
    <header className="px-5 pt-2 pb-1 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-tight font-extrabold tracking-tight text-fg truncate">{title}</h1>
        {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
      </div>
      <div className="flex items-center gap-3 shrink-0">
        {trailing}
        {typeof streak === 'number' && streak > 0 && (
          <span
            className="inline-flex items-center gap-1 text-sm font-bold text-fg tabular-nums"
            title={`${streak}-day streak`}
          >
            <Flame className="w-4 h-4 text-orange-ink" aria-hidden="true" />
            {streak}
          </span>
        )}
        {onOpenProfile && (
          <button
            type="button"
            onClick={onOpenProfile}
            aria-label="Open profile"
            className="w-11 h-11 rounded-full bg-card border border-line/60 flex items-center justify-center overflow-hidden text-sm font-extrabold text-fg hover:border-fg/30 transition-colors cursor-pointer"
          >
            {avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={avatarUrl} alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
            ) : initial ? (
              initial
            ) : (
              <User className="w-4 h-4 text-muted" />
            )}
          </button>
        )}
      </div>
    </header>
  );
}
