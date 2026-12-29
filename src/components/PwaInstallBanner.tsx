'use client';

import React, { useState, useEffect } from 'react';
import { Download, X, Share } from 'lucide-react';

export function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    // Check if dismissed previously
    if (typeof window !== 'undefined' && sessionStorage.getItem('nuvia_pwa_dismissed') === 'true') {
      return;
    }

    // Check if already installed
    if (window.matchMedia('(display-mode: standalone)').matches) {
      return;
    }

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIosDevice = /iphone|ipad|ipod/.test(userAgent) && !(window as any).MSStream;
    if (isIosDevice) {
      setIsIOS(true);
      setShowBanner(true);
    }

    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowBanner(true);
    };

    window.addEventListener('beforeinstallprompt', handler);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.log('SW registration skipped:', err);
      });
    }

    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const handleDismiss = () => {
    setShowBanner(false);
    if (typeof window !== 'undefined') {
      sessionStorage.setItem('nuvia_pwa_dismissed', 'true');
    }
  };

  const handleInstallClick = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      handleDismiss();
    }
    setDeferredPrompt(null);
  };

  if (!showBanner) return null;

  return (
    <div className="w-full px-4 pt-3 pb-1">
      <div className="bg-card border border-line/60 soft-card rounded-2xl p-3 flex items-center justify-between gap-2 text-fg">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-accent/20 text-green-ink flex items-center justify-center shrink-0">
            {isIOS ? <Share className="w-4 h-4" /> : <Download className="w-4 h-4" />}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight">Install Nuvia App</p>
            <p className="text-xs text-muted leading-snug mt-0.5">
              {isIOS
                ? 'Tap Share, then "Add to Home Screen"'
                : 'Add to your home screen for quick access'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {!isIOS && deferredPrompt && (
            <button
              onClick={handleInstallClick}
              className="h-10 px-4 rounded-[var(--radius-control)] bg-accent hover:bg-accent-hover text-on-accent font-bold text-xs transition active:scale-[0.98] cursor-pointer"
            >
              Install
            </button>
          )}
          <button
            onClick={handleDismiss}
            aria-label="Dismiss"
            className="w-10 h-10 flex items-center justify-center rounded-full text-muted hover:text-fg hover:bg-elevated transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
