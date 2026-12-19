import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

/**
 * Read-only MCP server over one Nuvia user's data.
 *
 * Every query is pinned to NUVIA_MCP_USER_ID. The service role key bypasses
 * row level security, so that filter is what keeps other users' rows out.
 * Never add a tool that takes a user id from the caller.
 */

const DATE = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
  .describe('A calendar day as YYYY-MM-DD, in the app owner\'s time zone');

const MAX_RANGE_DAYS = 31;

function utcOffset(): string {
  const raw = process.env.NUVIA_MCP_UTC_OFFSET || '+08:00';
  return /^[+-]\d{2}:\d{2}$/.test(raw) ? raw : '+08:00';
}

function todayLocal(): string {
  const offset = utcOffset();
  const sign = offset.startsWith('-') ? -1 : 1;
  const [h, m] = offset.slice(1).split(':').map(Number);
  const shifted = new Date(Date.now() + sign * (h * 60 + m) * 60_000);
  return shifted.toISOString().slice(0, 10);
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Start (inclusive) and end (exclusive) of a local-day range, as ISO timestamps. */
function rangeBounds(start: string, end: string) {
  const offset = utcOffset();
  return {
    from: `${start}T00:00:00${offset}`,
    to: `${addDays(end, 1)}T00:00:00${offset}`,
  };
}

function resolveRange(start?: string, end?: string) {
  const s = start ?? todayLocal();
  const e = end ?? s;
  if (e < s) throw new Error('end_date must be on or after start_date');
  const days = (Date.parse(e) - Date.parse(s)) / 86_400_000 + 1;
  if (days > MAX_RANGE_DAYS) throw new Error(`Ask for ${MAX_RANGE_DAYS} days or fewer at a time`);
  return { start: s, end: e };
}

function json(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

function fail(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true };
}

function sum(rows: Record<string, unknown>[], key: string): number {
  return Math.round(rows.reduce((t, r) => t + (Number(r[key]) || 0), 0) * 10) / 10;
}

export function getMcpConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const userId = process.env.NUVIA_MCP_USER_ID;
  const token = process.env.NUVIA_MCP_TOKEN;
  if (!url || !serviceKey || !userId || !token || token.length < 32) return null;
  return { url, serviceKey, userId, token };
}

export function createNuviaMcpServer(config: NonNullable<ReturnType<typeof getMcpConfig>>) {
  const supabase: SupabaseClient = createClient(config.url, config.serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const userId = config.userId;

  const server = new McpServer({ name: 'nuvia', version: '0.1.0' });
  const readOnly = { readOnlyHint: true, openWorldHint: false } as const;

  server.registerTool(
    'get_profile_and_goals',
    {
      title: 'Profile and goals',
      description: 'The Nuvia profile (height, weight, activity level, goal, diet) and daily calorie, macro and exercise targets.',
      annotations: readOnly,
    },
    async () => {
      const [profile, goals] = await Promise.all([
        supabase
          .from('profiles')
          .select('name, sex, height_cm, weight_kg, activity_level, goal, target_weight_kg, dietary_preference, updated_at')
          .eq('id', userId)
          .maybeSingle(),
        supabase
          .from('goals')
          .select('calorie_target, protein_target, carbohydrate_target, fat_target, exercise_minutes_target, target_weight_kg, updated_at')
          .eq('user_id', userId)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (profile.error || goals.error) return fail('Could not read profile or goals.');
      return json({ profile: profile.data, goals: goals.data });
    }
  );

  server.registerTool(
    'get_meals',
    {
      title: 'Meals',
      description: 'Meals logged in Nuvia for a day or a range of days (up to 31), with food items, calories and macros, plus totals. Defaults to today.',
      inputSchema: { start_date: DATE.optional(), end_date: DATE.optional() },
      annotations: readOnly,
    },
    async ({ start_date, end_date }) => {
      let range;
      try { range = resolveRange(start_date, end_date); } catch (e) { return fail((e as Error).message); }
      const { from, to } = rangeBounds(range.start, range.end);
      const { data, error } = await supabase
        .from('meals')
        .select('meal_type, meal_time, description, calories, protein_g, carbs_g, fat_g, confidence, meal_items(name, estimated_quantity, estimated_unit, calories, protein_g, carbs_g, fat_g)')
        .eq('user_id', userId)
        .gte('meal_time', from)
        .lt('meal_time', to)
        .order('meal_time', { ascending: true });
      if (error) return fail('Could not read meals.');
      const rows = data ?? [];
      return json({
        range,
        totals: {
          meals: rows.length,
          calories: sum(rows, 'calories'),
          protein_g: sum(rows, 'protein_g'),
          carbs_g: sum(rows, 'carbs_g'),
          fat_g: sum(rows, 'fat_g'),
        },
        meals: rows,
      });
    }
  );

  server.registerTool(
    'get_exercise_logs',
    {
      title: 'Exercise',
      description: 'Exercise logged in Nuvia for a day or a range of days (up to 31), with duration, intensity and calories burned, plus totals. Defaults to today.',
      inputSchema: { start_date: DATE.optional(), end_date: DATE.optional() },
      annotations: readOnly,
    },
    async ({ start_date, end_date }) => {
      let range;
      try { range = resolveRange(start_date, end_date); } catch (e) { return fail((e as Error).message); }
      const { from, to } = rangeBounds(range.start, range.end);
      const { data, error } = await supabase
        .from('exercise_logs')
        .select('exercise_type, duration_minutes, intensity, distance_km, calories_burned, description, created_at')
        .eq('user_id', userId)
        .gte('created_at', from)
        .lt('created_at', to)
        .order('created_at', { ascending: true });
      if (error) return fail('Could not read exercise logs.');
      const rows = data ?? [];
      return json({
        range,
        totals: {
          sessions: rows.length,
          minutes: sum(rows, 'duration_minutes'),
          calories_burned: sum(rows, 'calories_burned'),
        },
        exercise: rows,
      });
    }
  );

  server.registerTool(
    'get_daily_summaries',
    {
      title: 'Daily summaries',
      description: 'Nuvia\'s saved daily totals (calories in and burned, macros, exercise minutes) for a range of days (up to 31). Defaults to the last 7 days.',
      inputSchema: { start_date: DATE.optional(), end_date: DATE.optional() },
      annotations: readOnly,
    },
    async ({ start_date, end_date }) => {
      const end = end_date ?? todayLocal();
      let range;
      try { range = resolveRange(start_date ?? addDays(end, -6), end); } catch (e) { return fail((e as Error).message); }
      const { data, error } = await supabase
        .from('daily_summaries')
        .select('date, calories_consumed, protein_consumed, carbohydrate_consumed, fat_consumed, calories_burned, exercise_minutes, ai_summary')
        .eq('user_id', userId)
        .gte('date', range.start)
        .lte('date', range.end)
        .order('date', { ascending: true });
      if (error) return fail('Could not read daily summaries.');
      return json({ range, days: data ?? [] });
    }
  );

  server.registerTool(
    'get_workout_routines',
    {
      title: 'Workout routines',
      description: 'The workout routines saved in Nuvia, with their days, focus and exercises.',
      annotations: readOnly,
    },
    async () => {
      const { data, error } = await supabase
        .from('workout_routines')
        .select('title, days, focus, description, exercises, updated_at')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false });
      if (error) return fail('Could not read workout routines.');
      return json({ routines: data ?? [] });
    }
  );

  server.registerTool(
    'get_recommendations',
    {
      title: 'AI recommendations',
      description: 'Recommendations Nuvia\'s AI coach saved for a day. Defaults to today.',
      inputSchema: { date: DATE.optional() },
      annotations: readOnly,
    },
    async ({ date }) => {
      const day = date ?? todayLocal();
      const { data, error } = await supabase
        .from('ai_recommendations')
        .select('date, recommendation, priority, created_at')
        .eq('user_id', userId)
        .eq('date', day)
        .order('priority', { ascending: true });
      if (error) return fail('Could not read recommendations.');
      return json({ date: day, recommendations: data ?? [] });
    }
  );

  return server;
}
