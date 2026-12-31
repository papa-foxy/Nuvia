/**
 * Personal keys for the iPhone widget (server only): "<userId>.<signature>".
 * Like the Health Sync keys nothing is stored, but the two are not
 * interchangeable. A widget key can read the day's calorie and protein numbers
 * and add meals to its own user's account, nothing else.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { signingKey, UUID_RE } from './health-sync-token';

const sign = (userId: string, key: string) => createHmac('sha256', key).update(`widget:v1:${userId}`).digest('base64url');

export function createWidgetKey(userId: string): string | null {
  const key = signingKey();
  return key ? `${userId}.${sign(userId, key)}` : null;
}

/** The user id for a valid `Authorization: Bearer <widget key>`, otherwise null. */
export function userIdFromWidgetKey(request: Request): string | null {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ?? '';
  const secret = signingKey();
  const dot = token.lastIndexOf('.');
  if (!secret || dot <= 0) return null;
  const userId = token.slice(0, dot);
  const given = Buffer.from(token.slice(dot + 1));
  const expected = Buffer.from(sign(userId, secret));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return UUID_RE.test(userId) ? userId : null;
}
