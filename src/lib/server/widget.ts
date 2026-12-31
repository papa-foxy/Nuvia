/** What the iPhone widget shows, and saving the meals it photographs. Server only. */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { MealAnalysisResult } from '@/lib/ai-service';
import type { MealType } from '@/types/database';
import { mealTypeForHour } from '@/lib/meal-time';

const DAY_MS = 86_400_000;

/** Minutes east of UTC sent by the phone; Malaysia when missing. */
export function readOffset(value: unknown): number {
  const n = Number(value);
  return value !== null && value !== '' && Number.isFinite(n) && Math.abs(n) <= 14 * 60 ? n : 480;
}

/** The user's own calendar day around a moment. */
export function localDay(at: Date, offsetMinutes: number) {
  const local = new Date(at.getTime() + offsetMinutes * 60_000);
  const date = local.toISOString().slice(0, 10);
  const start = Date.parse(`${date}T00:00:00Z`) - offsetMinutes * 60_000;
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][local.getUTCDay()];
  const hour = local.getUTCHours();
  return {
    date,
    startIso: new Date(start).toISOString(),
    endIso: new Date(start + DAY_MS).toISOString(),
    mealType: mealTypeForHour(hour),
    /** "Fri 8:12am", as the app sends it to the AI. */
    label: `${weekday} ${hour % 12 || 12}:${String(local.getUTCMinutes()).padStart(2, '0')}${hour < 12 ? 'am' : 'pm'}`,
  };
}

async function eatenOn(db: SupabaseClient, userId: string, day: ReturnType<typeof localDay>) {
  const { data, error } = await db
    .from('meals')
    .select('calories, protein_g, carbs_g, fat_g')
    .eq('user_id', userId)
    .gte('meal_time', day.startIso)
    .lt('meal_time', day.endIso);
  if (error) throw error;
  const sum = (k: 'calories' | 'protein_g' | 'carbs_g' | 'fat_g') =>
    Math.round((data ?? []).reduce((total, m) => total + (Number(m[k]) || 0), 0));
  return { calories: sum('calories'), protein: sum('protein_g'), carbs: sum('carbs_g'), fat: sum('fat_g') };
}

export interface WidgetDay {
  date: string;
  eaten: number;
  protein: number;
  target: number | null;
  proteinTarget: number | null;
}

export async function widgetDay(db: SupabaseClient, userId: string, offsetMinutes: number, now = new Date()): Promise<WidgetDay> {
  const day = localDay(now, offsetMinutes);
  const [eaten, goals] = await Promise.all([
    eatenOn(db, userId, day),
    db
      .from('goals')
      .select('calorie_target, protein_target')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (goals.error) throw goals.error;
  return {
    date: day.date,
    eaten: eaten.calories,
    protein: eaten.protein,
    target: Math.round(Number(goals.data?.calorie_target)) || null,
    proteinTarget: Math.round(Number(goals.data?.protein_target)) || null,
  };
}

export interface WidgetMeal {
  name: string;
  type: MealType;
  calories: number;
}

/**
 * Saves the analysed photo as a meal. The meal takes the photo's own id, so
 * sending the same photo again can never log it twice.
 */
export async function saveWidgetMeal(
  db: SupabaseClient,
  p: { id: string; userId: string; takenAt: Date; offsetMinutes: number; thumb: string | null; result: MealAnalysisResult },
): Promise<WidgetMeal> {
  const { result } = p;
  const day = localDay(p.takenAt, p.offsetMinutes);
  const foods = Array.isArray(result?.foods) ? result.foods : [];
  const calories = Math.round(Number(result?.total?.calories) || 0);
  if (foods.length === 0 || calories <= 0) throw new Error('Nuvia couldn’t see any food in that photo.');

  const one = (n: unknown) => Math.round((Number(n) || 0) * 10) / 10;
  const level = (c: unknown) => (['high', 'medium', 'low'].includes(String(c)) ? String(c) : 'medium');
  const name = result.meal_name || foods[0].name || 'Meal';

  const { data: saved, error } = await db
    .from('meals')
    .upsert(
      {
        id: p.id,
        user_id: p.userId,
        meal_type: day.mealType,
        meal_time: p.takenAt.toISOString(),
        source: 'photo',
        image_url: p.thumb,
        description: name,
        calories,
        protein_g: one(result.total.protein_g),
        carbs_g: one(result.total.carbs_g),
        fat_g: one(result.total.fat_g),
        confidence: level(result.confidence),
        ai_analysis: { ...result, meal_type: day.mealType, logged_from: 'widget' },
      },
      { onConflict: 'id', ignoreDuplicates: true },
    )
    .select('id');
  if (error) {
    console.error('[widget] meal not saved:', error.message);
    throw new Error('Your meal couldn’t be saved.');
  }

  if (saved && saved.length > 0) {
    const { error: itemsError } = await db.from('meal_items').insert(
      foods.map((f) => ({
        meal_id: p.id,
        name: f.name || 'Food',
        estimated_quantity: Number.isFinite(Number(f.estimated_quantity)) ? Number(f.estimated_quantity) : null,
        estimated_unit: f.unit || null,
        calories: Math.round(Number(f.calories) || 0),
        protein_g: one(f.protein_g),
        carbs_g: one(f.carbs_g),
        fat_g: one(f.fat_g),
        confidence: level(f.confidence),
      })),
    );
    if (itemsError) console.warn('[widget] meal saved without its items:', itemsError.message);

    // The history charts read this table; today's numbers are always added up live.
    const eaten = await eatenOn(db, p.userId, day);
    const { error: dayError } = await db.from('daily_summaries').upsert(
      {
        user_id: p.userId,
        date: day.date,
        calories_consumed: eaten.calories,
        protein_consumed: eaten.protein,
        carbohydrate_consumed: eaten.carbs,
        fat_consumed: eaten.fat,
      },
      { onConflict: 'user_id,date' },
    );
    if (dayError) console.warn('[widget] day total not updated:', dayError.message);
  }
  return { name, type: day.mealType, calories };
}
