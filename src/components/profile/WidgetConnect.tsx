'use client';

import React, { useState } from 'react';
import { Camera, Check, ChevronRight, Copy } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { createClient, isSupabaseConfigured } from '@/lib/supabase/client';
import { NuviaBottomSheet } from '../NuviaBottomSheet';
import { Step } from './HealthSyncConnect';

const SCRIPTABLE_URL = 'https://apps.apple.com/app/scriptable/id1405459188';

type ScriptState = { status: 'idle' | 'loading' } | { status: 'ready'; script: string } | { status: 'error'; message: string };

/** Profile row + sheet: the iPhone widget that photographs meals and shows the calories left. */
export function WidgetConnect() {
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [state, setState] = useState<ScriptState>({ status: 'idle' });
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);

  const signedIn = !!user?.id && isSupabaseConfigured() && user.id !== 'demo-user-001';

  // Loaded before the button is tapped: iPhone only allows copying straight from a tap.
  const load = async () => {
    setState({ status: 'loading' });
    try {
      const { data } = await createClient().auth.getSession();
      const jwt = data.session?.access_token;
      if (!jwt) throw new Error('Your login has expired. Sign in again.');
      const res = await fetch('/api/widget/script', {
        headers: { Authorization: `Bearer ${jwt}` },
        signal: AbortSignal.timeout(10_000),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.script) throw new Error(json.error || 'Your widget couldn’t be loaded.');
      setState({ status: 'ready', script: json.script });
    } catch (e) {
      const known = e instanceof Error && !['TypeError', 'TimeoutError'].includes(e.name);
      setState({ status: 'error', message: known ? e.message : 'Your widget couldn’t be loaded. Check your connection.' });
    }
  };

  const open = () => {
    setIsOpen(true);
    setCopied(null);
    if (signedIn && state.status !== 'ready') load();
  };

  const copy = async () => {
    if (state.status !== 'ready') return;
    try {
      await navigator.clipboard.writeText(state.script);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-elevated/50 active:bg-elevated transition-colors cursor-pointer"
      >
        <span className="flex items-center gap-3 min-w-0">
          <span className="w-10 h-10 flex items-center justify-center shrink-0 text-muted">
            <Camera className="w-5 h-5" />
          </span>
          <span className="min-w-0">
            <span className="block text-[15px] font-semibold text-fg">iPhone widget</span>
            <span className="block text-xs text-muted truncate">Snap meals from your home screen</span>
          </span>
        </span>
        <ChevronRight className="w-4 h-4 text-subtle shrink-0" />
      </button>

      <NuviaBottomSheet isOpen={isOpen} onClose={() => setIsOpen(false)} title="iPhone widget" contentClassName="space-y-5">
        <p className="text-sm text-fg-soft leading-relaxed">
          Take a photo of your meal without opening Nuvia. The widget logs it and shows the calories you have left. It runs in Scriptable, a free
          app.
        </p>

        {!signedIn ? (
          <p className="rounded-2xl bg-elevated p-3.5 text-[13px] text-fg-soft">Sign in to your Nuvia account to get your widget.</p>
        ) : (
          <ol className="space-y-5">
            <Step n={1} title="Install Scriptable">
              <a
                href={SCRIPTABLE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 h-11 px-4 rounded-[var(--radius-control)] bg-elevated text-fg text-[13px] font-bold inline-flex items-center"
              >
                Open the App Store
              </a>
            </Step>

            <Step n={2} title="Copy your widget">
              {state.status === 'error' ? (
                <div role="alert" className="mt-1 rounded-2xl bg-danger/20 p-3.5 text-[13px] font-medium text-red-ink">
                  <p>{state.message}</p>
                  <button type="button" onClick={load} className="h-10 -mb-2 font-bold cursor-pointer">
                    Try again
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={copy}
                  disabled={state.status !== 'ready'}
                  className="mt-1 h-11 px-4 rounded-[var(--radius-control)] bg-accent text-on-accent text-[13px] font-bold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {copied === 'yes' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  {state.status !== 'ready' ? 'Loading…' : copied === 'yes' ? 'Copied' : 'Copy widget'}
                </button>
              )}
              {copied === 'failed' && state.status === 'ready' && (
                <>
                  <p className="text-red-ink">It wasn&apos;t copied. Select all the text below and copy it.</p>
                  <textarea
                    readOnly
                    aria-label="Your widget"
                    value={state.script}
                    onFocus={(e) => e.currentTarget.select()}
                    className="w-full h-28 rounded-2xl bg-elevated p-3 text-base font-mono text-fg"
                  />
                </>
              )}
              <p>Don&apos;t share it. It has your personal key inside.</p>
            </Step>

            <Step n={3} title="Paste it into Scriptable">
              <p>
                Open Scriptable and tap <b>+</b>. Paste, then tap the title at the top and name it <b>Nuvia</b>. Tap <b>Done</b>.
              </p>
            </Step>

            <Step n={4} title="Try it once">
              <p>
                Tap <b>Nuvia</b> in Scriptable, allow the camera and photograph some food.
              </p>
            </Step>

            <Step n={5} title="Add it to your home screen">
              <p>
                Hold an empty spot on your home screen, then tap <b>Edit</b>, <b>Add Widget</b> and <b>Scriptable</b>. Choose small or medium.
              </p>
              <p>
                Hold the new widget and tap <b>Edit Widget</b>. Set Script to <b>Nuvia</b> and When Interacting to <b>Run Script</b>.
              </p>
              <p>For the lock screen, hold it, tap Customize and add Scriptable the same way.</p>
            </Step>
          </ol>
        )}

        <p className="text-xs text-muted leading-relaxed pb-2">
          iPhone decides when widgets refresh, so a new meal can take a few minutes to show there. Meals it logs appear in Nuvia, where you can
          correct them.
        </p>
      </NuviaBottomSheet>
    </>
  );
}
