import { NextRequest, NextResponse } from 'next/server';
import { readActivityScreenshot } from '@/lib/server/activity-screenshot';
import { userIdFromRequest } from '@/lib/server/supabase-admin';

export const maxDuration = 60;

const fail = (error: string, status: number) => NextResponse.json({ success: false, error }, { status });

/** Reads the workouts shown in a screenshot. Nothing is saved, and the image is not stored. */
export async function POST(req: NextRequest) {
  if (!(await userIdFromRequest(req))) return fail('Please sign in again to use screenshots.', 401);

  let body: { image?: unknown; today?: unknown; weightKg?: unknown };
  try {
    body = await req.json();
  } catch {
    return fail('That screenshot could not be read. Try another one.', 400);
  }
  const image = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.image ?? ''));
  if (!image || image[2].length > 5_500_000) return fail('That screenshot could not be read. Try another one.', 400);

  const today = /^\d{4}-\d{2}-\d{2}$/.test(String(body.today)) ? String(body.today) : new Date().toISOString().slice(0, 10);
  const activities = await readActivityScreenshot({
    imageBase64: image[2],
    mimeType: image[1],
    today,
    weightKg: Number(body.weightKg) || 70,
  });
  if (!activities) return fail('Nuvia AI is busy right now. Try again in a minute, or enter the activity yourself.', 503);
  if (activities.length === 0) {
    return fail('No workout with a duration was found in that image. Try a screenshot that shows the activity and its time.', 422);
  }
  return NextResponse.json({ success: true, activities });
}
