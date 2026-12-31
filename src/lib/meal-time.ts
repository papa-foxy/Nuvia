/** Works out which meal is being logged, so the user does not have to pick it. Pure functions. */
import type { MealType } from '@/types/database';

/** The meal people normally eat at this time (device clock). */
export function mealTypeForTime(now: Date = new Date()): MealType {
  return mealTypeForHour(now.getHours());
}

/** For the server, whose clock is not the user's. */
export function mealTypeForHour(hour: number): MealType {
  if (hour >= 4 && hour < 11) return 'breakfast';
  if (hour >= 11 && hour < 17) return 'lunch';
  if (hour >= 17 && hour < 23) return 'dinner';
  return 'snack'; // late night
}

/** The meal the user named in the text ("nasi ayam for dinner"), if any. */
export function mealTypeFromText(text: string): MealType | undefined {
  const lower = text.toLowerCase();
  return /breakfast|sarapan|pagi/.test(lower) ? 'breakfast'
    : /lunch|tengah hari/.test(lower) ? 'lunch'
    : /dinner|makan malam|supper/.test(lower) ? 'dinner'
    : /snack|minum petang|tea time/.test(lower) ? 'snack'
    : undefined;
}

/** A meal named in the text wins, otherwise the time of day decides. */
export function detectMealType(text: string | undefined, now: Date = new Date()): MealType {
  return mealTypeFromText(text || '') ?? mealTypeForTime(now);
}
