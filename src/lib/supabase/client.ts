import { createBrowserClient } from '@supabase/ssr';

export const isSupabaseConfigured = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(url && anonKey && !url.includes('placeholder') && !anonKey.includes('placeholder'));
};

/** Reads give up after this long, so a dead connection can't leave a screen loading forever. */
const READ_TIMEOUT_MS = 12_000;

const fetchWithTimeout: typeof fetch = async (input, init) => {
  const method = (init?.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return fetch(input, init);
  const controller = new AbortController();
  const abort = () => controller.abort();
  init?.signal?.addEventListener('abort', abort);
  const timer = setTimeout(abort, READ_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    // The library repeats a failed read for 7 seconds, and the phone's copy only shows
    // after that. One repeat is enough, and none when there is no connection at all.
    const repeated = new Headers(init?.headers).has('X-Retry-Count');
    if (repeated || navigator.onLine === false) throw new DOMException('No connection', 'AbortError');
    throw err;
  } finally {
    clearTimeout(timer);
    init?.signal?.removeEventListener('abort', abort);
  }
};

export function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';

  return createBrowserClient(url, anonKey, { global: { fetch: fetchWithTimeout } });
}
