'use client';

import React, { useState } from 'react';
import { ShieldCheck, Pencil } from 'lucide-react';
import { Profile } from '@/types/database';

interface ProfileHeaderProps {
  user: {
    id?: string;
    email?: string;
    avatar_url?: string | null;
    full_name?: string | null;
  } | null;
  profile: Profile | null;
  onEditProfile: () => void;
}

export function ProfileHeader({ user, profile, onEditProfile }: ProfileHeaderProps) {
  const [imgError, setImgError] = useState(false);

  const avatarUrl = profile?.avatar_url || user?.avatar_url;
  const displayName = profile?.name || user?.full_name || user?.email?.split('@')[0] || 'Member';
  const email = user?.email || 'Nuvia Member';
  const isGoogle = Boolean(avatarUrl && !imgError);

  return (
    <div className="flex flex-col items-center text-center pt-2 pb-1">
      <div className="mb-3.5">
        <div className="w-24 h-24 rounded-full p-1 bg-card soft-card">
          {avatarUrl && !imgError ? (
            <img
              src={avatarUrl}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full rounded-full object-cover bg-elevated"
            />
          ) : (
            <div className="w-full h-full rounded-full bg-accent/25 flex items-center justify-center text-green-ink font-bold text-4xl">
              {displayName.charAt(0).toUpperCase()}
            </div>
          )}
        </div>
      </div>

      {/* Name and Verification Badge */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <h1 className="text-[26px] leading-tight font-extrabold tracking-tight text-fg">
          {displayName}
        </h1>
        {isGoogle && (
          <span
            title="Google Verified Account"
            className="inline-flex items-center gap-1 h-6 px-2 rounded-full text-[11px] font-semibold bg-success/25 text-activity-ink"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Verified</span>
          </span>
        )}
      </div>

      {/* Email */}
      <p className="text-[13px] text-muted mt-1 max-w-full truncate">
        {email}
      </p>

      {/* Subtle Edit Action Pill */}
      <div className="mt-3">
        <button
          type="button"
          onClick={onEditProfile}
          className="h-10 px-4 rounded-full bg-accent/20 hover:bg-accent/30 active:scale-[0.98] text-[13px] font-bold text-green-ink transition-[transform,background-color] flex items-center gap-1.5 cursor-pointer"
        >
          <Pencil className="w-3.5 h-3.5" />
          <span>Edit profile</span>
        </button>
      </div>
    </div>
  );
}
