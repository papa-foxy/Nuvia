'use client';

import React, { useState } from 'react';
import { NuviaBottomSheet } from './NuviaBottomSheet';

export interface ConfirmRequest {
  title: string;
  body: string;
  confirmLabel: string;
  /** Text on the button that changes nothing. */
  cancelLabel?: string;
  /** Throw a message for the user when it fails; the sheet stays open and shows it. */
  onConfirm: () => Promise<void> | void;
}

/** Asks before something is removed, and stays open if it couldn't be. */
export function ConfirmSheet({ request, onClose }: { request: ConfirmRequest | null; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(request);
  if (request && request !== shown) {
    setShown(request);
    setError(null);
  }

  return (
    <NuviaBottomSheet isOpen={!!request} onClose={onClose} title={shown?.title}>
      <p className="text-sm text-fg-soft leading-relaxed">{shown?.body}</p>
      {error && (
        <p role="alert" className="mt-3 p-3.5 rounded-2xl bg-danger/20 text-red-ink text-[13px] font-medium">
          {error}
        </p>
      )}
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onClose}
          className="h-12 rounded-[var(--radius-control)] bg-elevated hover:bg-elevated-2 text-fg font-semibold text-sm cursor-pointer"
        >
          {shown?.cancelLabel || 'Keep it'}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            if (!shown) return;
            setBusy(true);
            setError(null);
            try {
              await shown.onConfirm();
              onClose();
            } catch (err) {
              setError(err instanceof Error ? err.message : 'That didn’t work. Try again.');
            } finally {
              setBusy(false);
            }
          }}
          className="h-12 rounded-[var(--radius-control)] bg-danger/25 hover:bg-danger/35 text-red-ink font-bold text-sm disabled:opacity-60 cursor-pointer"
        >
          {busy ? 'Please wait…' : error ? 'Try again' : shown?.confirmLabel}
        </button>
      </div>
    </NuviaBottomSheet>
  );
}
