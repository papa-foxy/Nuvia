import { after, NextRequest, NextResponse } from 'next/server';
import { UUID_RE } from '@/lib/health-sync-token';
import { analyzeMeal } from '@/lib/server/meal-analysis';
import { loadPersonalContext } from '@/lib/server/meal-personalization-request';
import { supabaseAdmin } from '@/lib/server/supabase-admin';
import { localDay, readOffset, saveWidgetMeal } from '@/lib/server/widget';
import { userIdFromWidgetKey } from '@/lib/widget-key';

/** Gemini can take a while on big photos; after() runs within this limit. */
export const maxDuration = 60;

const STALE_MS = 2 * 60_000;
const WEEK_MS = 7 * 86_400_000;
const BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

/**
 * POST { id, image, thumb, takenAt, tz } — a meal photo from the widget. Answers
 * right away; the photo is analysed and logged after that, so the phone can be
 * put away. Sending the same id again is safe: it only starts over if it failed.
 */
export async function POST(request: NextRequest) {
  const userId = userIdFromWidgetKey(request);
  if (!userId) return NextResponse.json({ error: 'This widget is not connected.' }, { status: 401 });
  const db = supabaseAdmin();
  if (!db || !process.env.GEMINI_API_KEY) return NextResponse.json({ error: 'Not available' }, { status: 503 });

  const body = await request.json().catch(() => null);
  const { id, image, thumb } = (body ?? {}) as Record<string, unknown>;
  if (typeof id !== 'string' || !UUID_RE.test(id) || typeof image !== 'string' || !BASE64_RE.test(image)) {
    return NextResponse.json({ error: 'The photo didn’t arrive in one piece.' }, { status: 400 });
  }
  const offsetMinutes = readOffset(body.tz);
  const sentTime = Date.parse(String(body.takenAt));
  const now = Date.now();
  const takenAt = new Date(sentTime <= now && sentTime > now - WEEK_MS ? sentTime : now);

  const [meal, job] = await Promise.all([
    db.from('meals').select('id').eq('id', id).maybeSingle(),
    db.from('meal_analysis_jobs').select('user_id, status, updated_at').eq('id', id).maybeSingle(),
  ]);
  if (meal.error || job.error) return NextResponse.json({ error: 'Try again later' }, { status: 502 });
  if (job.data && job.data.user_id !== userId) return NextResponse.json({ error: 'Not found' }, { status: 404 });
  const running = job.data?.status === 'pending' && now - new Date(job.data.updated_at).getTime() < STALE_MS;
  if (running || job.data?.status === 'done' || meal.data) return NextResponse.json({ ok: true });

  const { error } = await db
    .from('meal_analysis_jobs')
    .upsert({ id, user_id: userId, status: 'pending', result: null, error: null, updated_at: new Date().toISOString() });
  if (error) {
    console.error('[widget] could not start the photo:', error.message);
    return NextResponse.json({ error: 'Try again later' }, { status: 502 });
  }

  after(async () => {
    let update: Record<string, unknown>;
    try {
      const day = localDay(takenAt, offsetMinutes);
      const personalContext = await loadPersonalContext(db, userId, {
        localTimeLabel: day.label,
        timeZoneOffsetMinutes: offsetMinutes,
      });
      const result = await analyzeMeal({ imageBase64: image, mimeType: 'image/jpeg', mealType: day.mealType, personalContext });
      const saved = await saveWidgetMeal(db, {
        id,
        userId,
        takenAt,
        offsetMinutes,
        thumb: typeof thumb === 'string' && BASE64_RE.test(thumb) ? `data:image/jpeg;base64,${thumb}` : null,
        result,
      });
      update = { status: 'done', result: saved };
    } catch (err) {
      console.warn('[widget] photo failed:', err);
      update = { status: 'failed', error: err instanceof Error && err.message ? err.message : 'It couldn’t be saved.' };
    }
    await db.from('meal_analysis_jobs').update({ ...update, updated_at: new Date().toISOString() }).eq('id', id);
  });

  return NextResponse.json({ ok: true });
}
