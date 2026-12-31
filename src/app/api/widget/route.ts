import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/server/supabase-admin';
import { readOffset, widgetDay } from '@/lib/server/widget';
import { UUID_RE } from '@/lib/health-sync-token';
import { userIdFromWidgetKey } from '@/lib/widget-key';

/** A job still "pending" after this long died with its function. */
const STALE_MS = 2 * 60_000;

/**
 * GET ?tz=<minutes east of UTC>&photo=<id> — today's numbers for the widget and,
 * with a photo id, how far that photo is.
 */
export async function GET(request: NextRequest) {
  const userId = userIdFromWidgetKey(request);
  if (!userId) return NextResponse.json({ error: 'This widget is not connected.' }, { status: 401 });
  const db = supabaseAdmin();
  if (!db) return NextResponse.json({ error: 'Not available' }, { status: 503 });

  const params = request.nextUrl.searchParams;
  const photoId = params.get('photo');
  try {
    const [day, job] = await Promise.all([
      widgetDay(db, userId, readOffset(params.get('tz'))),
      photoId && UUID_RE.test(photoId)
        ? db.from('meal_analysis_jobs').select('status, result, error, updated_at').eq('id', photoId).eq('user_id', userId).maybeSingle()
        : null,
    ]);
    if (job?.error) throw job.error;
    let photo: Record<string, unknown> | null = null;
    if (job) {
      const row = job.data;
      const died = row?.status === 'pending' && Date.now() - new Date(row.updated_at).getTime() > STALE_MS;
      photo = !row
        ? { status: 'unknown' }
        : died
          ? { status: 'failed', error: 'It took too long.' }
          : { status: row.status, error: row.error, meal: row.status === 'done' ? row.result : null };
    }
    return NextResponse.json({ day, photo }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[widget] could not read the day:', err);
    return NextResponse.json({ error: 'Try again later' }, { status: 502 });
  }
}
