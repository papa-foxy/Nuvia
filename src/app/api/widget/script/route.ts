import { NextRequest, NextResponse } from 'next/server';
import { userIdFromRequest } from '@/lib/server/supabase-admin';
import { createWidgetKey } from '@/lib/widget-key';
import { buildWidgetScript } from '@/lib/widget-script';

/** The signed-in user's own widget, ready to paste into Scriptable. */
export async function GET(request: NextRequest) {
  const userId = await userIdFromRequest(request);
  if (!userId) return NextResponse.json({ error: 'Your login has expired. Sign in again.' }, { status: 401 });
  const key = createWidgetKey(userId);
  if (!key) return NextResponse.json({ error: 'The widget isn’t set up on the server.' }, { status: 503 });
  return NextResponse.json(
    { script: buildWidgetScript({ site: request.nextUrl.origin, key }) },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
