'use client';

import { useEffect, useRef } from 'react';
import { DataService } from './data-service';

const RETRY_MS = 60_000;
/** Coming back after this long, the plan may have been changed somewhere else. */
const REFRESH_AFTER_MS = 5 * 60_000;

/**
 * Uploads activities that are only on this phone: when Nuvia opens, when it is
 * back on screen, when the connection returns, and every minute until it worked.
 * Also reloads the profile and targets after a longer absence.
 */
export function useBackgroundSync(userId: string | undefined, onUploaded: () => void, onReturn: () => Promise<void>) {
  const latest = useRef({ onUploaded, onReturn });
  useEffect(() => {
    latest.current = { onUploaded, onReturn };
  });

  useEffect(() => {
    if (!userId) return;
    let hiddenAt: number | null = null;
    const upload = async () => {
      if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
      const { sent } = await DataService.uploadWaiting(userId).catch(() => ({ sent: 0 }));
      if (sent > 0) latest.current.onUploaded();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      void upload();
      if (hiddenAt && Date.now() - hiddenAt > REFRESH_AFTER_MS) {
        latest.current.onReturn().catch((err) => console.warn('Could not refresh the plan:', err));
      }
      hiddenAt = null;
    };
    void upload();
    const id = setInterval(upload, RETRY_MS);
    window.addEventListener('online', upload);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(id);
      window.removeEventListener('online', upload);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [userId]);
}
