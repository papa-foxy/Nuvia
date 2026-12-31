export type ActivityLevel =
  | 'sedentary'
  | 'lightly_active'
  | 'moderately_active'
  | 'very_active'
  | 'extremely_active';

export type UserGoal =
  | 'recomposition'
  | 'lose_weight'
  | 'maintain_weight'
  | 'gain_weight'
  | 'build_muscle';

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';

export type EntrySource = 'photo' | 'text' | 'manual' | 'routine';

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type IntensityLevel = 'low' | 'moderate' | 'high';

export interface Profile {
  id: string; // references auth.users(id)
  name: string | null;
  avatar_url?: string | null;
  date_of_birth: string | null;
  sex: 'male' | 'female' | null;
  height_cm: number | null;
  weight_kg: number | null;
  activity_level: ActivityLevel | null;
  goal: UserGoal | null;
  target_weight_kg: number | null;
  dietary_preference: string | null;
  allergies: string[] | null;
  created_at?: string;
  updated_at?: string;
}

export interface Goal {
  id: string;
  user_id: string;
  calorie_target: number;
  protein_target: number;
  carbohydrate_target: number;
  fat_target: number;
  exercise_minutes_target: number;
  target_weight_kg: number | null;
  created_at?: string;
  updated_at?: string;
}

/** A weight check-in (one per day). */
export interface BodyCheckin {
  id: string;
  user_id: string;
  date: string; // YYYY-MM-DD
  weight_kg: number;
  waist_cm: number | null;
  /** How you feel, 1 (drained) to 5 (great). */
  energy: number | null;
  note: string | null;
  created_at?: string;
}

export interface Meal {
  id: string;
  user_id: string;
  meal_type: MealType;
  meal_time: string;
  source: EntrySource;
  image_url: string | null;
  description: string | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  confidence: ConfidenceLevel | null;
  ai_analysis: any | null;
  created_at?: string;
  items?: MealItem[];
}

export interface MealItem {
  id: string;
  meal_id: string;
  name: string;
  estimated_quantity: number | null;
  estimated_unit: string | null;
  calories: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  confidence: ConfidenceLevel | null;
}

export interface ExerciseLog {
  id: string;
  user_id: string;
  exercise_type: string;
  duration_minutes: number;
  intensity: IntensityLevel | null;
  distance_km: number | null;
  calories_burned: number | null;
  source: EntrySource;
  description: string | null;
  confidence: ConfidenceLevel | null;
  ai_analysis: any | null;
  created_at?: string;
  /** Only on this phone so far; never stored in the account. */
  waiting_upload?: boolean;
}

export interface DailySummary {
  id: string;
  user_id: string;
  date: string;
  calories_consumed: number;
  protein_consumed: number;
  carbohydrate_consumed: number;
  fat_consumed: number;
  calories_burned: number;
  exercise_minutes: number;
  ai_summary: string | null;
}

export interface AiRecommendation {
  id: string;
  user_id: string;
  date: string;
  recommendation: string;
  priority: number;
  created_at?: string;
}

/**
 * User-owned custom exercise.
 * Belongs strictly to one user; never added to the global catalog automatically.
 */
export interface CustomExercise {
  id: string;
  user_id: string;
  name: string;
  primary_muscles?: string[];
  secondary_muscles?: string[];
  equipment?: string;
  instructions?: string;
  thumbnail_url?: string;
  youtube_id?: string;
  image_url?: string;
  created_at?: string;
}
