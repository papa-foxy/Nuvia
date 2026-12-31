/**
 * Activities waiting to reach the account. Each one is stored on the phone
 * before anything is sent, and only leaves this list once the account has it.
 */
import type { ExerciseLog } from '@/types/database';

export type WaitReason = 'offline' | 'timeout' | 'signin' | 'error';

export interface WaitingLog {
  log: ExerciseLog;
  /** A send was cut off, so the account may have it already. */
  maybeSent?: boolean;
}

/** Fired when the list changes, so open screens can refresh. */
export const OUTBOX_EVENT = 'nuvia:outbox-changed';
const key = (userId: string) => `nuvia_outbox_${userId}`;

export function getWaiting(userId?: string): WaitingLog[] {
  if (!userId || typeof localStorage === 'undefined') return [];
  try {
    const list = JSON.parse(localStorage.getItem(key(userId)) || '[]');
    return Array.isArray(list) ? list.filter((w) => w?.log?.id) : [];
  } catch {
    return [];
  }
}

/** Throws when the phone can't store it. */
function put(userId: string, list: WaitingLog[]) {
  if (list.length > 0) localStorage.setItem(key(userId), JSON.stringify(list));
  else localStorage.removeItem(key(userId));
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(OUTBOX_EVENT));
}

export function addWaiting(log: ExerciseLog) {
  const list = getWaiting(log.user_id);
  const before = list.find((w) => w.log.id === log.id);
  put(log.user_id, [...list.filter((w) => w.log.id !== log.id), { log, maybeSent: before?.maybeSent }]);
}

export function markMaybeSent(userId: string, id: string) {
  put(userId, getWaiting(userId).map((w) => (w.log.id === id ? { ...w, maybeSent: true } : w)));
}

export function removeWaiting(userId: string, ids: string[]) {
  const list = getWaiting(userId);
  const kept = list.filter((w) => !ids.includes(w.log.id));
  if (kept.length !== list.length) put(userId, kept);
}

/** Why a send failed, from a Supabase error, an HTTP status or a thrown error. */
export function waitReason(err: unknown, status?: number): WaitReason {
  const e = (err || {}) as { message?: string; code?: string; name?: string };
  if (e.message === 'timeout' || e.name === 'AbortError' || e.name === 'TimeoutError') return 'timeout';
  if (status === 401 || status === 403 || e.code === '42501' || e.code === 'PGRST301' || /jwt|not signed in/i.test(e.message || '')) return 'signin';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  if (!status && /fetch|network|load failed|connection/i.test(e.message || '')) return 'offline';
  return 'error';
}

/** The same activity with the same answers: the feeling is added after the workout was saved. */
const sameVersion = (a: ExerciseLog, b: ExerciseLog) =>
  a.id === b.id && a.ai_analysis?.feeling === b.ai_analysis?.feeling && a.ai_analysis?.pain === b.ai_analysis?.pain;

/** Forgets what the account has. A waiting copy with a newer answer stays. */
export function removeArrived(userId: string, arrived: ExerciseLog[]) {
  const ids = getWaiting(userId).filter((w) => arrived.some((l) => sameVersion(l, w.log))).map((w) => w.log.id);
  if (ids.length > 0) removeWaiting(userId, ids);
}

/** Adds waiting activities to the ones from the account, newest first, without repeats. */
export function mergeWaiting(remote: ExerciseLog[], waiting: WaitingLog[]): ExerciseLog[] {
  const extra = waiting.filter((w) => !remote.some((r) => sameVersion(r, w.log))).map((w) => ({ ...w.log, waiting_upload: true }));
  if (extra.length === 0) return remote;
  const newer = new Set(extra.map((l) => l.id));
  return [...extra, ...remote.filter((r) => !newer.has(r.id))].sort((a, b) => +new Date(b.created_at || 0) - +new Date(a.created_at || 0));
}

/**
 * Sends everything that waits, oldest first. Stops at the first connection or
 * sign-in problem (the rest would fail too) but steps over a rejected one.
 */
export async function sendWaiting(
  userId: string,
  send: (log: ExerciseLog) => Promise<void>,
): Promise<{ sent: ExerciseLog[]; left: number; reason?: WaitReason }> {
  const sent: ExerciseLog[] = [];
  let reason: WaitReason | undefined;
  for (const w of getWaiting(userId)) {
    try {
      await send(w.log);
      sent.push(w.log);
      removeArrived(userId, [w.log]);
    } catch (err) {
      reason = (err as { reason?: WaitReason }).reason ?? waitReason(err);
      if (reason === 'timeout') markMaybeSent(userId, w.log.id);
      if (reason !== 'error') break;
    }
  }
  return { sent, left: getWaiting(userId).length, reason };
}
