import {
  BodyCheckin,
  Profile,
  Goal,
  Meal,
  MealItem,
  ExerciseLog,
  DailySummary,
  AiRecommendation,
  CustomExercise,
} from '@/types/database';
import {
  WorkoutRoutine,
  RoutineWorkoutStats,
  LoggedSet,
  ExercisePerformance,
} from '@/types/routine';
import { StreakData, StreakDay, MilestoneBadge } from '@/types/streak';
import { AdaptiveScheduleChange } from '@/types/adaptive-training';
import { matchExercise, PLAYLIST_ID } from './exercise-catalog';
import { createClient, isSupabaseConfigured } from './supabase/client';
import { calculateTargets, getUserCalculationContext } from './calculator';
import {
  addWaiting,
  getWaiting,
  markMaybeSent,
  mergeWaiting,
  removeArrived,
  removeWaiting,
  sendWaiting,
  waitReason,
  type WaitReason,
} from './workout-outbox';
import { newLogId } from './workout-session';
import {
  NuviaCache,
  workoutRoutinesKey,
  scheduleAdaptationsKey,
  adaptiveTrainingKey,
} from './nuvia-cache';

const DEMO_USER_ID = 'demo-user-001';

/**
 * Returns YYYY-MM-DD in the user's local timezone.
 */
export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Converts a local calendar date string (YYYY-MM-DD) into UTC ISO timestamps
 * corresponding to local 00:00:00.000 and local 23:59:59.999.
 * This guarantees database queries match the user's actual 24-hour day regardless of timezone.
 */
export function getDayRangeIso(dateStr: string): { startIso: string; endIso: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const start = new Date(y, m - 1, d, 0, 0, 0, 0);
  const end = new Date(y, m - 1, d, 23, 59, 59, 999);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

const DEFAULT_DEMO_PROFILE: Profile = {
  id: DEMO_USER_ID,
  name: 'Wann',
  date_of_birth: '2004-09-23',
  sex: 'male',
  height_cm: 176,
  weight_kg: 79,
  activity_level: 'moderately_active',
  goal: 'build_muscle',
  target_weight_kg: 72,
  dietary_preference: 'Halal',
  allergies: [],
};

const DEFAULT_DEMO_GOALS: Goal = {
  id: 'demo-goals-001',
  user_id: DEMO_USER_ID,
  calorie_target: 2450,
  protein_target: 160,
  carbohydrate_target: 270,
  fat_target: 75,
  exercise_minutes_target: 45,
  target_weight_kg: 72,
};

function createDefaultExercise(id: string, name: string, sets: number, reps: string, notes: string) {
  const matched = matchExercise(name);
  return {
    id,
    name,
    target_muscle: matched.target_muscle,
    sets,
    reps,
    notes,
    thumbnail_url: matched.thumbnail_url,
    youtube_id: matched.youtube_id,
    youtube_url: `https://www.youtube.com/watch?v=${matched.youtube_id}&list=${PLAYLIST_ID}`,
  };
}

const DEFAULT_ROUTINES: WorkoutRoutine[] = [
  {
    id: 'routine-upper-body',
    user_id: DEMO_USER_ID,
    title: 'Monday & Wednesday - Upper Body (Push-up Board + Dumbbells)',
    days: ['Monday', 'Wednesday'],
    focus: 'Upper Body',
    description: 'Targeted upper body split utilizing push-up board grips and dumbbells.',
    created_at: new Date().toISOString(),
    exercises: [
      createDefaultExercise('ex-1', 'Push-ups (Blue/Chest position)', 4, '10-12', 'Blue/Chest position'),
      createDefaultExercise('ex-2', 'Push-ups (Yellow/Back position)', 4, '10-12', 'Yellow/Back position'),
      createDefaultExercise('ex-3', 'Dumbbell shoulder press', 3, '10-12', 'Overhead pressing'),
      createDefaultExercise('ex-4', 'Push-ups (Red/Shoulder position)', 3, '10-12', 'Red/Shoulder position'),
      createDefaultExercise('ex-5', 'Dumbbell bicep curls', 3, '12', 'Bicep curls'),
      createDefaultExercise('ex-6', 'Push-ups (Green/Triceps position)', 3, '12', 'Green/Triceps position'),
      createDefaultExercise('ex-7', 'Dumbbell lateral raises', 3, '15', 'Lateral raises'),
    ],
  },
  {
    id: 'routine-abs',
    user_id: DEMO_USER_ID,
    title: 'Tuesday & Friday - Abs (done first)',
    days: ['Tuesday', 'Friday'],
    focus: 'Abs & Core',
    description: 'High-intensity core circuit prioritizing lower, upper, obliques and isometric stability.',
    created_at: new Date().toISOString(),
    exercises: [
      createDefaultExercise('ex-abs-1', 'Hanging knee raises or lying leg raises', 4, '12-15', 'done first'),
      createDefaultExercise('ex-abs-2', 'Weighted crunches (hold dumbbell)', 4, '15', 'hold dumbbell'),
      createDefaultExercise('ex-abs-3', 'Russian twists (with dumbbell)', 4, '15 per side', 'with dumbbell'),
      createDefaultExercise('ex-abs-4', 'Bicycle crunches', 3, '20', 'alternating sides'),
      createDefaultExercise('ex-abs-5', 'Plank', 3, '40-60 sec', 'isometric hold'),
      createDefaultExercise('ex-abs-6', 'Side plank', 3, '25-35 sec per side', 'per side'),
      createDefaultExercise('ex-abs-7', 'Mountain climbers', 3, '20 per side', 'per side'),
    ],
  },
];

interface LocalState {
  profile: Profile | null;
  goals: Goal | null;
  meals: Meal[];
  exerciseLogs: ExerciseLog[];
  workoutRoutines: WorkoutRoutine[];
  dailySummaries: Record<string, DailySummary>;
  recommendations: AiRecommendation[];
  customExercises: CustomExercise[];
  scheduleAdaptations?: AdaptiveScheduleChange[];
  bodyCheckins?: BodyCheckin[];
}

function getLocalState(): LocalState {
  if (typeof window === 'undefined') {
    return {
      profile: DEFAULT_DEMO_PROFILE,
      goals: DEFAULT_DEMO_GOALS,
      meals: [],
      exerciseLogs: [],
      workoutRoutines: DEFAULT_ROUTINES,
      dailySummaries: {},
      recommendations: [],
      customExercises: [],
      scheduleAdaptations: [],
    };
  }

  const stored = localStorage.getItem('nuvia_storage');
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (!parsed.workoutRoutines || parsed.workoutRoutines.length === 0) {
        parsed.workoutRoutines = DEFAULT_ROUTINES;
        saveLocalState(parsed);
      }
      if (!parsed.scheduleAdaptations) {
        parsed.scheduleAdaptations = [];
      }
      return parsed;
    } catch {
      // Fallback
    }
  }

  const initial: LocalState = {
    profile: DEFAULT_DEMO_PROFILE,
    goals: DEFAULT_DEMO_GOALS,
    workoutRoutines: DEFAULT_ROUTINES,
    meals: [],
    exerciseLogs: [],
    dailySummaries: {},
    recommendations: [],
    customExercises: [],
    scheduleAdaptations: [],
  };

  saveLocalState(initial);
  return initial;
}

function saveLocalState(state: LocalState) {
  if (typeof window !== 'undefined') {
    localStorage.setItem('nuvia_storage', JSON.stringify(state));
  }
}

/** Every meal column except the inline photo (image_url). */
const MEAL_HISTORY_COLUMNS =
  'id, user_id, meal_type, meal_time, source, description, calories, protein_g, carbs_g, fat_g, confidence, ai_analysis, created_at, meal_items(*)';

/** Fired after a weigh-in is saved or deleted: screens stay mounted, so each one showing weight reloads. */
export const CHECKINS_CHANGED_EVENT = 'nuvia:checkins-changed';
const announceCheckins = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHECKINS_CHANGED_EVENT));
};

/** How long a save may take before Nuvia stops waiting and offers to try again. */
const SAVE_TIMEOUT_MS = 10_000;

/** A change the account did not confirm, and why. */
export class SaveError extends Error {
  reason: WaitReason;
  constructor(reason: WaitReason, message = `Not saved: ${reason}`) {
    super(message);
    this.name = 'SaveError';
    this.reason = reason;
  }
}

function withTimeout<T>(work: PromiseLike<T>, ms = SAVE_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    Promise.resolve(work).then(resolve, reject).finally(() => clearTimeout(timer));
  });
}

/** Runs one change against the account. Resolves only when the account accepted it. */
async function confirmed<T extends { error: unknown; status?: number }>(work: PromiseLike<T>): Promise<T> {
  let res: T;
  try {
    res = await withTimeout(work);
  } catch (err) {
    throw new SaveError(waitReason(err));
  }
  if (res.error) throw new SaveError(waitReason(res.error, res.status));
  return res;
}

/**
 * With an expired login the account answers "no rows" instead of an error, so
 * an empty answer only counts while someone is signed in.
 */
async function isSignedIn(): Promise<boolean> {
  try {
    const { data } = await withTimeout(createClient().auth.getSession(), 5000);
    return Boolean(data.session);
  } catch {
    return false;
  }
}

const logLocalDay = (log: ExerciseLog) => getLocalDateString(new Date(log.created_at || Date.now()));

const isAccount = (userId?: string | null): userId is string =>
  Boolean(isSupabaseConfigured() && userId && userId !== DEMO_USER_ID);

/** The latest activities, kept on the phone for when there is no connection. */
const LOGS_COPY_LIMIT = 80;
const logsCopyKey = (userId: string) => `nuvia_logs_copy_${userId}`;
function readLogsCopy(userId: string): ExerciseLog[] {
  try {
    const list = JSON.parse(localStorage.getItem(logsCopyKey(userId)) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
function writeLogsCopy(userId: string, logs: ExerciseLog[]) {
  try {
    localStorage.setItem(logsCopyKey(userId), JSON.stringify(logs.slice(0, LOGS_COPY_LIMIT)));
  } catch {
    /* storage full: only the offline copy is missed */
  }
}

let uploading: ReturnType<typeof sendWaiting> | null = null;

/** True while the last routines shown came from the phone instead of the account. */
let routinesFromPhone = false;

export type SaveLogResult = { log: ExerciseLog; status: 'saved' } | { log: ExerciseLog; status: 'waiting'; reason: WaitReason };

const sortCheckins = (list: BodyCheckin[]) => [...list].sort((a, b) => a.date.localeCompare(b.date));

export const DataService = {
  // =========================================================================
  // BODY CHECK-INS (weight over time). Supabase table body_checkins, with a
  // copy on the device so it works offline and before the table exists.
  // =========================================================================
  async getCheckins(userId?: string): Promise<BodyCheckin[]> {
    const state = getLocalState();
    const local = (state.bodyCheckins || []).filter((c) => !userId || c.user_id === userId);
    if (isSupabaseConfigured() && userId && userId !== DEMO_USER_ID) {
      try {
        const { data, error } = await createClient()
          .from('body_checkins')
          .select('id, user_id, date, weight_kg, waist_cm, energy, note, created_at')
          .eq('user_id', userId)
          .order('date', { ascending: true })
          .limit(400);
        if (!error && data) {
          const remote = (data as BodyCheckin[]).map((c) => ({
            ...c,
            weight_kg: Number(c.weight_kg),
            waist_cm: c.waist_cm === null ? null : Number(c.waist_cm),
          }));
          // Keep check-ins saved on this device while offline, and upload the
          // ones that never reached the server (their id is still local).
          const byDate = new Map(local.map((c) => [c.date, c]));
          for (const c of remote) byDate.set(c.date, c);
          const remoteDates = new Set(remote.map((c) => c.date));
          const unsent = local.filter((c) => c.id.startsWith('checkin-') && !remoteDates.has(c.date));
          if (unsent.length > 0) await this.uploadCheckins(unsent);
          return sortCheckins([...byDate.values()]);
        }
      } catch (err) {
        console.warn('Supabase getCheckins error:', err);
      }
    }
    return sortCheckins(local);
  },

  /** Sends check-ins that were only on this device; they stay local if it fails. */
  async uploadCheckins(unsent: BodyCheckin[]): Promise<void> {
    try {
      const { data, error } = await createClient()
        .from('body_checkins')
        .upsert(
          unsent.map(({ user_id, date, weight_kg, waist_cm, energy, note }) => ({ user_id, date, weight_kg, waist_cm, energy, note })),
          { onConflict: 'user_id,date' }
        )
        .select('id, date');
      if (error || !data) return;
      await this.weightFromCheckin(unsent[0].user_id, unsent);
      const ids = new Map((data as { id: string; date: string }[]).map((r) => [r.date, r.id]));
      const state = getLocalState();
      const userId = unsent[0].user_id;
      state.bodyCheckins = (state.bodyCheckins || []).map((c) =>
        c.user_id === userId && c.id.startsWith('checkin-') && ids.has(c.date) ? { ...c, id: ids.get(c.date)! } : c
      );
      saveLocalState(state);
    } catch (err) {
      console.warn('Supabase uploadCheckins error:', err);
    }
  },

  /** Puts the newest check-in's weight in the profile, leaving everything else in it alone. */
  async weightFromCheckin(userId: string, justSaved: BodyCheckin[]): Promise<void> {
    const { data } = await createClient()
      .from('body_checkins')
      .select('date, weight_kg')
      .eq('user_id', userId)
      .order('date', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (data && justSaved.some((c) => c.date === data.date)) await this.updateProfile(userId, { weight_kg: Number(data.weight_kg) });
  },

  /** Saves a check-in (replacing one on the same day) and updates the profile weight. */
  async saveCheckin(input: Omit<BodyCheckin, 'id' | 'created_at'>): Promise<BodyCheckin> {
    let saved: BodyCheckin = { ...input, id: `checkin-${input.date}`, created_at: new Date().toISOString() };
    if (isSupabaseConfigured() && input.user_id && input.user_id !== DEMO_USER_ID) {
      try {
        const { data, error } = await createClient()
          .from('body_checkins')
          .upsert(input, { onConflict: 'user_id,date' })
          .select('id, user_id, date, weight_kg, waist_cm, energy, note, created_at')
          .single();
        if (!error && data) saved = { ...(data as BodyCheckin), weight_kg: Number(data.weight_kg) };
        else if (error) console.warn('Supabase saveCheckin error:', error.message);
      } catch (err) {
        console.warn('Supabase saveCheckin error:', err);
      }
    }
    const state = getLocalState();
    state.bodyCheckins = [...(state.bodyCheckins || []).filter((c) => !(c.user_id === input.user_id && c.date === input.date)), saved];
    saveLocalState(state);

    // The latest check-in is the current weight (used for targets).
    const all = await this.getCheckins(input.user_id);
    const latest = all[all.length - 1];
    if (latest && latest.date === input.date) {
      const profile = await this.getProfile(input.user_id);
      if (profile && Number(profile.weight_kg) !== input.weight_kg) {
        // Only the weight is sent: the rest of this phone's copy may be out of date.
        await this.updateProfile(input.user_id, { weight_kg: input.weight_kg }).catch((err) => {
          console.warn('Weight not stored in the account yet:', err);
          const local = getLocalState();
          if (local.profile) saveLocalState({ ...local, profile: { ...local.profile, weight_kg: input.weight_kg } });
        });
      }
    }
    announceCheckins();
    return saved;
  },

  async deleteCheckin(userId: string, date: string): Promise<void> {
    if (isSupabaseConfigured() && userId && userId !== DEMO_USER_ID) {
      try {
        await createClient().from('body_checkins').delete().eq('user_id', userId).eq('date', date);
      } catch (err) {
        console.warn('Supabase deleteCheckin error:', err);
      }
    }
    const state = getLocalState();
    state.bodyCheckins = (state.bodyCheckins || []).filter((c) => !(c.user_id === userId && c.date === date));
    saveLocalState(state);
    announceCheckins();
  },

  // =========================================================================
  // PROFILES
  // =========================================================================
  async getProfile(userId?: string): Promise<Profile | null> {
    if (isSupabaseConfigured() && userId && userId !== DEMO_USER_ID) {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', userId)
          .maybeSingle();
        if (!error && data) {
          const prof = data as Profile;
          const state = getLocalState();
          state.profile = prof;
          saveLocalState(state);
          return prof;
        }
      } catch (err) {
        console.warn('Supabase getProfile error:', err);
      }
    }
    const state = getLocalState();
    return state.profile;
  },

  /**
   * Changes only the given fields. Use this instead of saveProfile for an
   * existing profile: a whole profile from an app that has been open for a while
   * would put old values back. Throws when the account didn't take it.
   */
  async updateProfile(userId: string, changes: Partial<Profile>): Promise<Profile> {
    if (isAccount(userId)) {
      const patch = { ...changes, updated_at: new Date().toISOString() };
      let { data } = await confirmed(createClient().from('profiles').update(patch).eq('id', userId).select().maybeSingle());
      if (!data) {
        if (!(await isSignedIn())) throw new SaveError('signin');
        ({ data } = await confirmed(createClient().from('profiles').upsert({ ...patch, id: userId }).select().single()));
      }
      const saved = data as Profile;
      saveLocalState({ ...getLocalState(), profile: saved });
      return saved;
    }
    const state = getLocalState();
    const profile = { ...(state.profile || ({} as Profile)), ...changes, id: userId };
    saveLocalState({ ...state, profile });
    return profile;
  },

  /** Changes only the given targets. Throws when the account didn't take it. */
  async updateGoals(userId: string, changes: Partial<Goal>): Promise<Goal> {
    if (isAccount(userId)) {
      const supabase = createClient();
      const { data: row } = await confirmed(
        supabase.from('goals').select('id').eq('user_id', userId).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      );
      if (!row && !(await isSignedIn())) throw new SaveError('signin');
      const patch = { ...changes, id: undefined, user_id: userId, updated_at: new Date().toISOString() };
      const { data } = await confirmed(
        row
          ? supabase.from('goals').update(patch).eq('id', row.id).select().single()
          : supabase.from('goals').insert(patch).select().single(),
      );
      const saved = data as Goal;
      saveLocalState({ ...getLocalState(), goals: saved });
      return saved;
    }
    const state = getLocalState();
    const goals = { ...(state.goals || ({} as Goal)), ...changes, user_id: userId };
    saveLocalState({ ...state, goals });
    return goals;
  },

  async saveProfile(profile: Profile): Promise<Profile> {
    if (isSupabaseConfigured() && profile.id && profile.id !== DEMO_USER_ID) {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('profiles')
          .upsert({ ...profile, updated_at: new Date().toISOString() })
          .select()
          .single();
        if (!error && data) {
          const saved = data as Profile;
          const state = getLocalState();
          state.profile = saved;
          saveLocalState(state);
          return saved;
        } else if (error) {
          console.error('Supabase saveProfile error:', error);
        }
      } catch (err) {
        console.error('Supabase saveProfile exception:', err);
      }
    }
    const state = getLocalState();
    state.profile = profile;
    saveLocalState(state);
    return profile;
  },

  // =========================================================================
  // GOALS
  // =========================================================================
  async getGoals(userId?: string): Promise<Goal | null> {
    if (isSupabaseConfigured() && userId && userId !== DEMO_USER_ID) {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('goals')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!error && data) {
          const g = data as Goal;
          const state = getLocalState();
          state.goals = g;
          saveLocalState(state);
          return g;
        }

        // If user is authenticated in Supabase but has no goals yet, check if profile exists
        if (!data) {
          const { data: prof } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', userId)
            .maybeSingle();

          // Only create targets from a complete profile. With details missing the
          // result would be a guess saved as if it were real, so we leave goals
          // empty and let onboarding ask for the missing details instead.
          const calcCtx = prof ? getUserCalculationContext(prof as Profile, null) : null;
          if (calcCtx && calcCtx.missing_fields.length === 0) {
            const calculated = calculateTargets(calcCtx);

            const initialGoalPayload = {
              user_id: userId,
              calorie_target: calculated.calorie_target,
              protein_target: calculated.protein_target,
              carbohydrate_target: calculated.carbohydrate_target,
              fat_target: calculated.fat_target,
              exercise_minutes_target: calculated.exercise_minutes_target,
              target_weight_kg: calcCtx.target_weight_kg ?? null,
            };

            const { data: newG, error: gErr } = await supabase
              .from('goals')
              .insert(initialGoalPayload)
              .select()
              .single();

            if (!gErr && newG) {
              const state = getLocalState();
              state.goals = newG as Goal;
              saveLocalState(state);
              return newG as Goal;
            }
          }
        }
      } catch (err) {
        console.warn('Supabase getGoals error:', err);
      }
    }
    const state = getLocalState();
    return state.goals;
  },

  async saveGoals(goals: Goal): Promise<Goal> {
    if (isSupabaseConfigured() && goals.user_id && goals.user_id !== DEMO_USER_ID) {
      try {
        const supabase = createClient();
        // Check for existing goals row to update rather than failing on invalid string id
        const { data: existing } = await supabase
          .from('goals')
          .select('id')
          .eq('user_id', goals.user_id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        const payload = {
          user_id: goals.user_id,
          calorie_target: Math.round(Number(goals.calorie_target) || 2000),
          protein_target: Math.round(Number(goals.protein_target) || 140),
          carbohydrate_target: Math.round(Number(goals.carbohydrate_target) || 220),
          fat_target: Math.round(Number(goals.fat_target) || 65),
          exercise_minutes_target: Math.round(Number(goals.exercise_minutes_target) || 30),
          target_weight_kg: goals.target_weight_kg != null ? Number(goals.target_weight_kg) : null,
          updated_at: new Date().toISOString(),
        };

        if (existing?.id) {
          const { data, error } = await supabase
            .from('goals')
            .update(payload)
            .eq('id', existing.id)
            .select()
            .single();

          if (!error && data) {
            const saved = data as Goal;
            const state = getLocalState();
            state.goals = saved;
            saveLocalState(state);
            return saved;
          }
        } else {
          const { data, error } = await supabase
            .from('goals')
            .insert(payload)
            .select()
            .single();

          if (!error && data) {
            const saved = data as Goal;
            const state = getLocalState();
            state.goals = saved;
            saveLocalState(state);
            return saved;
          }
        }
      } catch (err) {
        console.error('Supabase saveGoals exception:', err);
      }
    }

    const state = getLocalState();
    state.goals = goals;
    saveLocalState(state);
    return goals;
  },

  // =========================================================================
  // MEALS & MEAL ITEMS
  // =========================================================================
  /** Whether a meal was added to the account after this moment, e.g. by the iPhone widget. */
  async hasMealsSince(userId: string, since: Date): Promise<boolean> {
    if (!isAccount(userId)) return false;
    const { data } = await createClient()
      .from('meals')
      .select('id')
      .eq('user_id', userId)
      .gte('created_at', since.toISOString())
      .limit(1);
    return Boolean(data && data.length > 0);
  },

  async getMeals(userId?: string, dateStr?: string): Promise<Meal[]> {
    const isRemoteUser = isSupabaseConfigured() && userId && userId !== DEMO_USER_ID;

    if (isRemoteUser) {
      try {
        const supabase = createClient();
        let query = supabase
          .from('meals')
          // A day's meals include photos; full history leaves them out (they
          // are stored inline and would download megabytes on every load).
          .select(dateStr ? '*, meal_items(*)' : MEAL_HISTORY_COLUMNS)
          .eq('user_id', userId)
          .order('meal_time', { ascending: false });

        if (dateStr) {
          const { startIso, endIso } = getDayRangeIso(dateStr);
          query = query.gte('meal_time', startIso).lte('meal_time', endIso);
        }

        const { data: mealsData, error } = await query;

        if (!error && mealsData) {
          const mapped: Meal[] = mealsData.map((m: any) => ({
            ...m,
            items: m.meal_items || [],
          }));
          return mapped;
        } else if (error) {
          console.error('Supabase getMeals error:', error);
        }
      } catch (err) {
        console.warn('Supabase getMeals error:', err);
      }
    }

    // Local state fallback (for offline / demo)
    const state = getLocalState();
    if (!dateStr) {
      return state.meals.filter((m) => !userId || m.user_id === userId);
    }
    return state.meals.filter((m) => {
      const matchUser = !userId || m.user_id === userId;
      const mDate = getLocalDateString(new Date(m.meal_time));
      return matchUser && mDate === dateStr;
    });
  },

  /** Calories eaten per day (YYYY-MM-DD -> kcal) from `fromDate` on; days without meals are left out. */
  async getDailyIntake(userId: string | undefined, fromDate: string): Promise<Record<string, number>> {
    const byDay: Record<string, number> = {};
    const add = (mealTime: string, calories: unknown) => {
      const d = getLocalDateString(new Date(mealTime));
      if (d >= fromDate) byDay[d] = (byDay[d] || 0) + (Number(calories) || 0);
    };

    if (isSupabaseConfigured() && userId && userId !== DEMO_USER_ID) {
      try {
        const { data, error } = await createClient()
          .from('meals')
          .select('meal_time, calories')
          .eq('user_id', userId)
          .gte('meal_time', getDayRangeIso(fromDate).startIso);
        if (!error && data) {
          for (const m of data) add(m.meal_time, m.calories);
          return byDay;
        }
        if (error) console.error('Supabase getDailyIntake error:', error);
      } catch (err) {
        console.warn('Supabase getDailyIntake error:', err);
      }
    }

    for (const m of getLocalState().meals) {
      if (!userId || m.user_id === userId) add(m.meal_time, m.calories);
    }
    return byDay;
  },

  async addMeal(meal: Omit<Meal, 'id'>, items: Omit<MealItem, 'id' | 'meal_id'>[]): Promise<Meal> {
    const isRemoteUser = isSupabaseConfigured() && meal.user_id && meal.user_id !== DEMO_USER_ID;

    if (isRemoteUser) {
      try {
        const supabase = createClient();
        const safeType = ['breakfast', 'lunch', 'dinner', 'snack'].includes(meal.meal_type)
          ? meal.meal_type
          : 'snack';
        const safeSource = ['photo', 'text', 'manual'].includes(meal.source)
          ? meal.source
          : 'manual';
        const safeConfidence = ['high', 'medium', 'low'].includes(meal.confidence || '')
          ? meal.confidence
          : 'medium';

        const { data: mealRow, error: mealErr } = await supabase
          .from('meals')
          .insert({
            user_id: meal.user_id,
            meal_type: safeType,
            meal_time: meal.meal_time || new Date().toISOString(),
            source: safeSource,
            image_url: meal.image_url || null,
            description: meal.description || 'Meal',
            calories: Math.round(Number(meal.calories) || 0),
            protein_g: Math.round((Number(meal.protein_g) || 0) * 10) / 10,
            carbs_g: Math.round((Number(meal.carbs_g) || 0) * 10) / 10,
            fat_g: Math.round((Number(meal.fat_g) || 0) * 10) / 10,
            confidence: safeConfidence,
            ai_analysis: meal.ai_analysis || null,
          })
          .select()
          .single();

        if (mealErr || !mealRow) {
          console.error('Supabase meal insert error:', mealErr);
          throw mealErr;
        }

        let insertedItems: MealItem[] = [];
        if (items.length > 0) {
          const itemRows = items.map((it) => ({
            meal_id: mealRow.id,
            name: it.name,
            estimated_quantity: it.estimated_quantity != null ? Number(it.estimated_quantity) : null,
            estimated_unit: it.estimated_unit || null,
            calories: Math.round(Number(it.calories) || 0),
            protein_g: Math.round((Number(it.protein_g) || 0) * 10) / 10,
            carbs_g: Math.round((Number(it.carbs_g) || 0) * 10) / 10,
            fat_g: Math.round((Number(it.fat_g) || 0) * 10) / 10,
            confidence: ['high', 'medium', 'low'].includes(it.confidence || '') ? it.confidence : 'medium',
          }));

          const { data: itemsData, error: itemErr } = await supabase
            .from('meal_items')
            .insert(itemRows)
            .select();

          if (!itemErr && itemsData) {
            insertedItems = itemsData as MealItem[];
          }
        }

        const completeMeal: Meal = { ...mealRow, items: insertedItems };

        // Automatically sync daily summary in Supabase
        const mealLocalDate = getLocalDateString(new Date(mealRow.meal_time));
        await this.syncDailySummaryToSupabase(meal.user_id, mealLocalDate);

        return completeMeal;
      } catch (err) {
        console.error('Supabase addMeal failed, falling back to local:', err);
      }
    }

    const mealId = `meal-${Date.now()}`;
    const newMeal: Meal = {
      ...meal,
      id: mealId,
      created_at: new Date().toISOString(),
      items: items.map((it, idx) => ({
        ...it,
        id: `item-${Date.now()}-${idx}`,
        meal_id: mealId,
      })),
    };

    const state = getLocalState();
    state.meals.unshift(newMeal);
    saveLocalState(state);
    return newMeal;
  },

  async deleteMeal(mealId: string, userId?: string): Promise<boolean> {
    const isRemoteUser = isSupabaseConfigured() && userId && userId !== DEMO_USER_ID;

    if (isRemoteUser) {
      try {
        const supabase = createClient();
        const { error } = await supabase.from('meals').delete().eq('id', mealId);
        if (error) {
          console.error('Supabase deleteMeal error:', error);
        } else {
          const todayLocal = getLocalDateString();
          await this.syncDailySummaryToSupabase(userId, todayLocal);
        }
      } catch (err) {
        console.error('Supabase deleteMeal exception:', err);
      }
    }

    const state = getLocalState();
    state.meals = state.meals.filter((m) => m.id !== mealId);
    saveLocalState(state);
    return true;
  },

  /**
   * Moves a meal to another calendar day (e.g. logged today but eaten yesterday).
   * Keeps the original time of day; only the local date changes. Daily summaries
   * for both the old and the new day are re-synced.
   */
  async moveMeal(mealId: string, newDateStr: string, userId?: string): Promise<Meal | null> {
    const parts = newDateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
      throw new Error(`Invalid date: ${newDateStr}`);
    }
    const [y, m, d] = parts;

    const state = getLocalState();
    const local = state.meals.find((x) => x.id === mealId);
    const isRemoteUser = isSupabaseConfigured() && userId && userId !== DEMO_USER_ID;

    // Resolve the current meal_time (remote users may not have the meal cached locally).
    let currentIso = local?.meal_time ?? null;
    if (!currentIso && isRemoteUser) {
      const supabase = createClient();
      const { data } = await supabase.from('meals').select('meal_time').eq('id', mealId).single();
      currentIso = (data as { meal_time?: string } | null)?.meal_time ?? null;
    }
    const current = currentIso ? new Date(currentIso) : new Date();
    const oldDateStr = getLocalDateString(current);
    const moved = new Date(current);
    moved.setFullYear(y, m - 1, d);
    const newIso = moved.toISOString();

    let updated: Meal | null = null;

    if (isRemoteUser) {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('meals')
        .update({ meal_time: newIso })
        .eq('id', mealId)
        .select()
        .single();
      if (error) {
        console.error('Supabase moveMeal error:', error);
        throw new Error('Could not move this meal. Please try again.');
      }
      updated = data as Meal;
      await this.syncDailySummaryToSupabase(userId, oldDateStr);
      await this.syncDailySummaryToSupabase(userId, newDateStr);
    }

    if (local) {
      local.meal_time = newIso;
      saveLocalState(state);
      updated = updated ?? local;
    }

    return updated;
  },

  // =========================================================================
  // EXERCISE LOGS
  // =========================================================================
  async getExerciseLogs(userId?: string, dateStr?: string): Promise<ExerciseLog[]> {
    const isRemoteUser = isSupabaseConfigured() && userId && userId !== DEMO_USER_ID;

    if (isRemoteUser) {
      try {
        const supabase = createClient();
        let query = supabase
          .from('exercise_logs')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });

        if (dateStr) {
          const { startIso, endIso } = getDayRangeIso(dateStr);
          query = query.gte('created_at', startIso).lte('created_at', endIso);
        }

        const { data, error } = await query;
        if (!error && data && (data.length > 0 || (await isSignedIn()))) {
          const remote = data as ExerciseLog[];
          // One that timed out may have arrived after all.
          removeArrived(userId, remote);
          if (!dateStr) writeLogsCopy(userId, remote);
          return mergeWaiting(remote, getWaiting(userId).filter((w) => !dateStr || logLocalDay(w.log) === dateStr));
        } else if (error) {
          console.warn('Supabase getExerciseLogs error:', error);
        }
      } catch (err) {
        console.warn('Supabase getExerciseLogs error:', err);
      }
      // No connection: the copy on the phone, plus what still waits to upload.
      const copy = mergeWaiting(readLogsCopy(userId), getWaiting(userId));
      return dateStr ? copy.filter((l) => logLocalDay(l) === dateStr) : copy;
    }

    const state = getLocalState();
    if (!dateStr) {
      return state.exerciseLogs.filter((e) => !userId || e.user_id === userId);
    }
    return state.exerciseLogs.filter((e) => {
      const matchUser = !userId || e.user_id === userId;
      const eDate = getLocalDateString(new Date(e.created_at || new Date()));
      return matchUser && eDate === dateStr;
    });
  },

  /** Sends one activity to the account. Sending it again changes nothing, as its id is fixed. */
  async sendExerciseLog(log: ExerciseLog): Promise<void> {
    const isOneOf = (v: string | null, allowed: string[], fallback: string) => (v && allowed.includes(v) ? v : fallback);
    await confirmed(
      createClient()
        .from('exercise_logs')
        .upsert({
          id: log.id,
          user_id: log.user_id,
          exercise_type: log.exercise_type,
          duration_minutes: Math.round(Number(log.duration_minutes) || 0),
          intensity: isOneOf(log.intensity, ['low', 'moderate', 'high'], 'moderate'),
          distance_km: log.distance_km != null ? Number(log.distance_km) : null,
          calories_burned: Math.round(Number(log.calories_burned) || 0),
          // The account has no "routine" source; ai_analysis.routine_id marks those.
          source: isOneOf(log.source, ['photo', 'text', 'manual'], 'manual'),
          description: log.description || '',
          confidence: isOneOf(log.confidence, ['high', 'medium', 'low'], 'medium'),
          ai_analysis: log.ai_analysis || null,
          created_at: log.created_at,
        }),
    );
    // The day's totals are worked out again whenever they are read, so this one may fail.
    void this.syncDailySummaryToSupabase(log.user_id, logLocalDay(log));
  },

  /**
   * Saves an activity on the phone first, then in the account. It stays on the
   * phone until the account has it, and uploadWaiting() sends it later.
   */
  async saveExerciseLog(input: Omit<ExerciseLog, 'id'> & { id?: string }): Promise<SaveLogResult> {
    const log: ExerciseLog = { ...input, id: input.id || newLogId(), created_at: input.created_at || new Date().toISOString() };

    if (!isAccount(log.user_id)) {
      const state = getLocalState();
      state.exerciseLogs = [log, ...state.exerciseLogs.filter((e) => e.id !== log.id)];
      saveLocalState(state);
      return { log, status: 'saved' };
    }

    let onPhone = true;
    try {
      addWaiting(log);
    } catch (err) {
      onPhone = false;
      console.warn('No room on the phone for this activity:', err);
    }
    try {
      await this.sendExerciseLog(log);
      if (onPhone) removeArrived(log.user_id, [log]);
      return { log, status: 'saved' };
    } catch (err) {
      // Neither on the phone nor in the account: the caller has to keep it.
      if (!onPhone) throw err;
      const reason = err instanceof SaveError ? err.reason : 'error';
      if (reason === 'timeout') markMaybeSent(log.user_id, log.id);
      return { log: { ...log, waiting_upload: true }, status: 'waiting', reason };
    }
  },

  async addExerciseLog(input: Omit<ExerciseLog, 'id'>): Promise<ExerciseLog> {
    return (await this.saveExerciseLog(input)).log;
  },

  /** Uploads what waits on this phone. Safe to call often; only one runs at a time. */
  async uploadWaiting(userId?: string): Promise<{ sent: number; left: number; reason?: WaitReason }> {
    if (!isAccount(userId) || getWaiting(userId).length === 0) return { sent: 0, left: 0 };
    uploading ??= sendWaiting(userId, (log) => this.sendExerciseLog(log)).finally(() => {
      uploading = null;
    });
    const { sent, left, reason } = await uploading;
    return { sent: sent.length, left, reason };
  },

  /** Throws when the account didn't confirm it, so nothing is called deleted too early. */
  async deleteExerciseLog(logId: string, userId?: string): Promise<boolean> {
    if (isAccount(userId)) {
      const waiting = getWaiting(userId).find((w) => w.log.id === logId);
      // Never sent, so it only exists here.
      if (waiting && !waiting.maybeSent) {
        removeWaiting(userId, [logId]);
        return true;
      }
      const { data } = await confirmed(createClient().from('exercise_logs').delete().eq('id', logId).select('created_at'));
      if (!data?.length && !(await isSignedIn())) throw new SaveError('signin');
      removeWaiting(userId, [logId]);
      writeLogsCopy(userId, readLogsCopy(userId).filter((l) => l.id !== logId));
      // Update the day the activity was on, which may not be today.
      const createdAt = (data?.[0] as { created_at?: string } | undefined)?.created_at;
      void this.syncDailySummaryToSupabase(userId, getLocalDateString(createdAt ? new Date(createdAt) : undefined));
    }

    const state = getLocalState();
    state.exerciseLogs = state.exerciseLogs.filter((e) => e.id !== logId);
    saveLocalState(state);
    return true;
  },

  // =========================================================================
  // DAILY SUMMARIES (Calculated & Persisted to Supabase)
  // =========================================================================
  async syncDailySummaryToSupabase(userId: string, dateStr: string): Promise<DailySummary | null> {
    if (!isSupabaseConfigured() || !userId || userId === DEMO_USER_ID) return null;

    try {
      const supabase = createClient();
      const meals = await this.getMeals(userId, dateStr);
      const exercises = await this.getExerciseLogs(userId, dateStr);

      const calories_consumed = Math.round(meals.reduce((acc, m) => acc + (Number(m.calories) || 0), 0));
      const protein_consumed = Math.round(meals.reduce((acc, m) => acc + (Number(m.protein_g) || 0), 0));
      const carbohydrate_consumed = Math.round(meals.reduce((acc, m) => acc + (Number(m.carbs_g) || 0), 0));
      const fat_consumed = Math.round(meals.reduce((acc, m) => acc + (Number(m.fat_g) || 0), 0));

      const calories_burned = Math.round(exercises.reduce((acc, e) => acc + (Number(e.calories_burned) || 0), 0));
      const exercise_minutes = Math.round(exercises.reduce((acc, e) => acc + (Number(e.duration_minutes) || 0), 0));

      const { data, error } = await supabase
        .from('daily_summaries')
        .upsert(
          {
            user_id: userId,
            date: dateStr,
            calories_consumed,
            protein_consumed,
            carbohydrate_consumed,
            fat_consumed,
            calories_burned,
            exercise_minutes,
          },
          { onConflict: 'user_id,date' }
        )
        .select()
        .single();

      if (!error && data) {
        return data as DailySummary;
      }
    } catch (err) {
      console.warn('syncDailySummaryToSupabase error:', err);
    }
    return null;
  },

  async getDailySummary(userId?: string, dateStr?: string): Promise<DailySummary> {
    const date = dateStr || getLocalDateString();

    // Compute live from verified meals and exercise logs
    const [meals, exercises] = await Promise.all([
      this.getMeals(userId, date),
      this.getExerciseLogs(userId, date),
    ]);

    const calories_consumed = Math.round(meals.reduce((acc, m) => acc + (Number(m.calories) || 0), 0));
    const protein_consumed = Math.round(meals.reduce((acc, m) => acc + (Number(m.protein_g) || 0), 0));
    const carbohydrate_consumed = Math.round(meals.reduce((acc, m) => acc + (Number(m.carbs_g) || 0), 0));
    const fat_consumed = Math.round(meals.reduce((acc, m) => acc + (Number(m.fat_g) || 0), 0));

    const calories_burned = Math.round(exercises.reduce((acc, e) => acc + (Number(e.calories_burned) || 0), 0));
    const exercise_minutes = Math.round(exercises.reduce((acc, e) => acc + (Number(e.duration_minutes) || 0), 0));

    let ai_summary: string | null = null;

    if (isSupabaseConfigured() && userId && userId !== DEMO_USER_ID) {
      try {
        const supabase = createClient();
        const { data } = await supabase
          .from('daily_summaries')
          .upsert(
            {
              user_id: userId,
              date,
              calories_consumed,
              protein_consumed,
              carbohydrate_consumed,
              fat_consumed,
              calories_burned,
              exercise_minutes,
            },
            { onConflict: 'user_id,date' }
          )
          .select()
          .maybeSingle();

        if (data?.ai_summary) {
          ai_summary = data.ai_summary;
        }
      } catch (err) {
        console.warn('getDailySummary upsert error:', err);
      }
    }

    return {
      id: `summary-${date}`,
      user_id: userId || DEMO_USER_ID,
      date,
      calories_consumed,
      protein_consumed,
      carbohydrate_consumed,
      fat_consumed,
      calories_burned,
      exercise_minutes,
      ai_summary,
    };
  },

  // =========================================================================
  // AI RECOMMENDATIONS
  // =========================================================================
  async getRecommendations(userId?: string): Promise<AiRecommendation[]> {
    if (isSupabaseConfigured() && userId && userId !== DEMO_USER_ID) {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('ai_recommendations')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(10);

        if (!error && data && data.length > 0) {
          return data as AiRecommendation[];
        }
      } catch (err) {
        console.warn('Supabase getRecommendations error:', err);
      }
    }

    const state = getLocalState();
    return state.recommendations;
  },

  async addRecommendation(rec: Omit<AiRecommendation, 'id' | 'created_at'>): Promise<AiRecommendation> {
    if (isSupabaseConfigured() && rec.user_id && rec.user_id !== DEMO_USER_ID) {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('ai_recommendations')
          .insert({
            user_id: rec.user_id,
            date: rec.date || getLocalDateString(),
            recommendation: rec.recommendation,
            priority: rec.priority || 1,
          })
          .select()
          .single();

        if (!error && data) {
          return data as AiRecommendation;
        }
      } catch (err) {
        console.warn('Supabase addRecommendation error:', err);
      }
    }

    const newRec: AiRecommendation = {
      ...rec,
      id: `rec-${Date.now()}`,
      created_at: new Date().toISOString(),
    };
    const state = getLocalState();
    state.recommendations.unshift(newRec);
    saveLocalState(state);
    return newRec;
  },

  // =========================================================================
  // WORKOUT ROUTINES (Supabase with Local Fallback)
  // =========================================================================
  async getWorkoutRoutines(userId?: string): Promise<WorkoutRoutine[]> {
    if (isAccount(userId)) {
      try {
        const { data, error } = await createClient()
          .from('workout_routines')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });

        if (!error && data && (data.length > 0 || (await isSignedIn()))) {
          // Strictly this user's routines, even when there are none. A copy stays
          // on the phone for when there is no connection.
          routinesFromPhone = false;
          const state = getLocalState();
          state.workoutRoutines = [...(data as WorkoutRoutine[]), ...(state.workoutRoutines || []).filter((r) => r.user_id !== userId)];
          try {
            saveLocalState(state);
          } catch {
            /* storage full: only the offline copy is missed */
          }
          return data as WorkoutRoutine[];
        }
        if (error) console.warn('Supabase getWorkoutRoutines error:', error);
      } catch (err) {
        console.warn('Supabase getWorkoutRoutines exception:', err);
      }
      routinesFromPhone = true;
    }

    const state = getLocalState();
    if (userId && userId !== DEMO_USER_ID) {
      // Local/offline fallback for logged-in user: ONLY return routines belonging to THIS user!
      return (state.workoutRoutines || []).filter((r) => r.user_id === userId);
    }

    // Demo mode: only return demo routines (never routines created by registered users)
    return (state.workoutRoutines || []).filter((r) => r.user_id === DEMO_USER_ID || !r.user_id);
  },

  /** True when the routines on screen are the phone's copy, because the account couldn't be reached. */
  isShowingSavedRoutines: () => routinesFromPhone,

  /** Throws when the account didn't take it. */
  async saveWorkoutRoutine(routine: WorkoutRoutine, userId?: string): Promise<WorkoutRoutine> {
    const effectiveUserId = userId || routine.user_id || DEMO_USER_ID;
    const routineToSave: WorkoutRoutine = {
      ...routine,
      user_id: effectiveUserId,
      updated_at: new Date().toISOString(),
    };

    if (isAccount(effectiveUserId)) {
      await confirmed(
        createClient().from('workout_routines').upsert({
          id: routineToSave.id,
          user_id: effectiveUserId,
          title: routineToSave.title,
          days: routineToSave.days,
          focus: routineToSave.focus,
          description: routineToSave.description,
          exercises: routineToSave.exercises,
          updated_at: routineToSave.updated_at,
        }),
      );
    }

    // Invalidate routine cache for this user
    NuviaCache.invalidate(workoutRoutinesKey(effectiveUserId));

    const state = getLocalState();
    if (!state.workoutRoutines) {
      state.workoutRoutines = [...DEFAULT_ROUTINES];
    }
    const idx = state.workoutRoutines.findIndex((r) => r.id === routineToSave.id);
    if (idx >= 0) {
      state.workoutRoutines[idx] = routineToSave;
    } else {
      state.workoutRoutines.unshift({
        ...routineToSave,
        created_at: routineToSave.created_at || new Date().toISOString(),
      });
    }
    saveLocalState(state);
    return routineToSave;
  },

  /** Throws when the account didn't confirm it. */
  async deleteWorkoutRoutine(routineId: string, userId?: string): Promise<void> {
    if (isAccount(userId)) {
      const { data } = await confirmed(
        createClient().from('workout_routines').delete().eq('id', routineId).eq('user_id', userId).select('id'),
      );
      if (!data?.length && !(await isSignedIn())) throw new SaveError('signin');
    }

    if (userId) {
      NuviaCache.invalidate(workoutRoutinesKey(userId));
    }

    const state = getLocalState();
    if (state.workoutRoutines) {
      state.workoutRoutines = state.workoutRoutines.filter((r) => r.id !== routineId);
      saveLocalState(state);
    }
  },

  async duplicateWorkoutRoutine(routineId: string, userId?: string, newTitle?: string): Promise<WorkoutRoutine | null> {
    const routines = await this.getWorkoutRoutines(userId);
    const target = routines.find((r) => r.id === routineId);
    if (!target) return null;

    const effectiveUserId = userId || target.user_id || DEMO_USER_ID;
    const clonedId = `routine-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const clonedRoutine: WorkoutRoutine = {
      ...target,
      id: clonedId,
      user_id: effectiveUserId,
      title: newTitle?.trim() || `${target.title} (Copy)`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      exercises: target.exercises.map((ex, idx) => ({
        ...ex,
        id: `ex-${clonedId}-${idx}`,
      })),
    };

    await this.saveWorkoutRoutine(clonedRoutine, effectiveUserId);
    return clonedRoutine;
  },

  /**
   * Aggregates real historical workout statistics for a specific routine.
   * Never fabricates data; returns 0s if no workouts logged yet.
   */
  async getRoutineWorkoutStats(routineId: string, routineTitle: string, userId?: string): Promise<RoutineWorkoutStats> {
    const allLogs = await this.getExerciseLogs(userId);
    
    // Match logs associated with this routine either by routine_id in ai_analysis or by title
    const matchingLogs = allLogs.filter((log) => {
      const logRoutineId = log.ai_analysis?.routine_id;
      if (logRoutineId && logRoutineId === routineId) return true;
      if (log.exercise_type && log.exercise_type.toLowerCase() === routineTitle.toLowerCase()) return true;
      return false;
    });

    if (matchingLogs.length === 0) {
      return {
        completedCount: 0,
        lastCompletedDate: null,
        totalDurationMinutes: 0,
        totalCaloriesBurned: 0,
      };
    }

    let totalDuration = 0;
    let totalCalories = 0;
    let lastDate: string | null = null;

    for (const log of matchingLogs) {
      totalDuration += Number(log.duration_minutes) || 0;
      totalCalories += Number(log.calories_burned) || 0;
      if (!lastDate && log.created_at) {
        lastDate = log.created_at;
      }
    }

    return {
      completedCount: matchingLogs.length,
      lastCompletedDate: lastDate,
      totalDurationMinutes: totalDuration,
      totalCaloriesBurned: totalCalories,
    };
  },

  /**
   * Retrieves the most recent logged set-by-set performance for an exercise,
   * enabling Progressive Overload insights (e.g. "Last session: 10 kg · 12, 10, 10 reps").
   */
  async getExercisePerformanceHistory(exerciseName: string, userId?: string): Promise<{ date: string; sets: LoggedSet[] } | null> {
    if (!exerciseName) return null;
    const allLogs = await this.getExerciseLogs(userId);
    const searchName = exerciseName.trim().toLowerCase();

    for (const log of allLogs) {
      const performanceList = log.ai_analysis?.actual_performance as ExercisePerformance[] | undefined;
      if (Array.isArray(performanceList)) {
        const match = performanceList.find(
          (p) => p.name.trim().toLowerCase() === searchName
        );
        if (match && match.sets && match.sets.length > 0) {
          return {
            date: log.created_at || new Date().toISOString(),
            sets: match.sets,
          };
        }
      }
    }
    return null;
  },

  /**
   * Identifies muscle groups trained within the last 48 hours for recovery awareness.
   */
  async getRecentMuscleTrainingHistory(userId?: string): Promise<{ muscle: string; date: string }[]> {
    const allLogs = await this.getExerciseLogs(userId);
    const now = Date.now();
    const fortyEightHoursAgo = now - 48 * 60 * 60 * 1000;
    const results: { muscle: string; date: string }[] = [];
    const seenMuscles = new Set<string>();

    for (const log of allLogs) {
      const logTime = new Date(log.created_at || now).getTime();
      if (logTime < fortyEightHoursAgo) break;

      const performanceList = log.ai_analysis?.actual_performance as ExercisePerformance[] | undefined;
      if (Array.isArray(performanceList)) {
        for (const p of performanceList) {
          if (p.target_muscle && !seenMuscles.has(p.target_muscle.toLowerCase())) {
            seenMuscles.add(p.target_muscle.toLowerCase());
            results.push({
              muscle: p.target_muscle,
              date: log.created_at || new Date().toISOString(),
            });
          }
        }
      }
    }
    return results;
  },

  // =========================================================================
  // STREAK & ACHIEVEMENTS
  // =========================================================================
  async getStreakData(userId?: string): Promise<StreakData> {
    const isRemoteUser = isSupabaseConfigured() && userId && userId !== DEMO_USER_ID;
    const now = new Date();
    const todayStr = getLocalDateString(now);

    const activityMap = new Map<string, {
      hasMeal: boolean;
      hasWorkout: boolean;
      calories: number;
      burned: number;
      protein: number;
    }>();

    const recordActivity = (dateStr: string, opts: { meal?: boolean; workout?: boolean; calories?: number; burned?: number; protein?: number }) => {
      if (!dateStr) return;
      const current = activityMap.get(dateStr) || {
        hasMeal: false,
        hasWorkout: false,
        calories: 0,
        burned: 0,
        protein: 0,
      };
      if (opts.meal) current.hasMeal = true;
      if (opts.workout) current.hasWorkout = true;
      if (opts.calories) current.calories += opts.calories;
      if (opts.burned) current.burned += opts.burned;
      if (opts.protein) current.protein += opts.protein;
      activityMap.set(dateStr, current);
    };

    if (isRemoteUser) {
      try {
        const supabase = createClient();
        const [mealsRes, exRes, sumRes] = await Promise.all([
          supabase.from('meals').select('meal_time, calories, protein_g').eq('user_id', userId),
          supabase.from('exercise_logs').select('created_at, calories_burned').eq('user_id', userId),
          supabase.from('daily_summaries').select('date, calories_consumed, calories_burned, protein_consumed').eq('user_id', userId),
        ]);

        if (mealsRes.data) {
          for (const m of mealsRes.data) {
            const d = getLocalDateString(new Date(m.meal_time));
            recordActivity(d, {
              meal: true,
              calories: Number(m.calories) || 0,
              protein: Number(m.protein_g) || 0,
            });
          }
        }

        if (exRes.data) {
          for (const e of exRes.data) {
            const d = getLocalDateString(new Date(e.created_at));
            recordActivity(d, {
              workout: true,
              burned: Number(e.calories_burned) || 0,
            });
          }
        }

        if (sumRes.data) {
          for (const s of sumRes.data) {
            if ((s.calories_consumed || 0) > 0 || (s.calories_burned || 0) > 0) {
              recordActivity(s.date, {
                meal: (s.calories_consumed || 0) > 0,
                workout: (s.calories_burned || 0) > 0,
                calories: Number(s.calories_consumed) || 0,
                burned: Number(s.calories_burned) || 0,
                protein: Number(s.protein_consumed) || 0,
              });
            }
          }
        }
      } catch (err) {
        console.warn('Supabase getStreakData error, falling back:', err);
      }
    } else {
      const state = getLocalState();
      for (const m of state.meals) {
        if (!userId || m.user_id === userId) {
          const d = getLocalDateString(new Date(m.meal_time));
          recordActivity(d, {
            meal: true,
            calories: Number(m.calories) || 0,
            protein: Number(m.protein_g) || 0,
          });
        }
      }
      for (const e of state.exerciseLogs) {
        if (!userId || e.user_id === userId) {
          const d = getLocalDateString(new Date(e.created_at || new Date()));
          recordActivity(d, {
            workout: true,
            burned: Number(e.calories_burned) || 0,
          });
        }
      }
    }

    const activeDates = Array.from(activityMap.keys()).sort();
    const totalActiveDays = activeDates.length;

    // Calculate Current Streak
    let currentStreak = 0;
    const checkDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const isTodayActive = activityMap.has(todayStr);

    if (isTodayActive) {
      currentStreak = 1;
      // Step backwards from yesterday
      checkDate.setDate(checkDate.getDate() - 1);
      while (true) {
        const ds = getLocalDateString(checkDate);
        if (activityMap.has(ds)) {
          currentStreak++;
          checkDate.setDate(checkDate.getDate() - 1);
        } else {
          break;
        }
      }
    } else {
      // Check if yesterday was active (streak is pending today)
      checkDate.setDate(checkDate.getDate() - 1);
      const yesterdayStr = getLocalDateString(checkDate);
      if (activityMap.has(yesterdayStr)) {
        currentStreak = 1;
        checkDate.setDate(checkDate.getDate() - 1);
        while (true) {
          const ds = getLocalDateString(checkDate);
          if (activityMap.has(ds)) {
            currentStreak++;
            checkDate.setDate(checkDate.getDate() - 1);
          } else {
            break;
          }
        }
      } else {
        currentStreak = 0;
      }
    }

    // Calculate Longest Streak
    let longestStreak = 0;
    if (activeDates.length > 0) {
      let run = 1;
      longestStreak = 1;
      for (let i = 1; i < activeDates.length; i++) {
        const prev = new Date(activeDates[i - 1] + 'T00:00:00');
        const curr = new Date(activeDates[i] + 'T00:00:00');
        const diffDays = Math.round((curr.getTime() - prev.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays === 1) {
          run++;
          if (run > longestStreak) longestStreak = run;
        } else if (diffDays > 1) {
          run = 1;
        }
      }
    }
    if (currentStreak > longestStreak) {
      longestStreak = currentStreak;
    }

    // Monthly Consistency %
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();
    const daysSoFarInMonth = now.getDate();
    let monthActiveCount = 0;
    for (const dStr of activeDates) {
      const [y, m] = dStr.split('-').map(Number);
      if (y === currentYear && m === currentMonth + 1) {
        monthActiveCount++;
      }
    }
    const monthlyConsistencyPct = Math.min(100, Math.round((monthActiveCount / Math.max(1, daysSoFarInMonth)) * 100));

    // Weekly strip (Monday to Sunday)
    const dayOfWeek = now.getDay(); // 0 is Sunday, 1 is Monday...
    const distanceToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + distanceToMonday);

    const weekLetters = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
    const weeklyDays: StreakDay[] = [];

    const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();

    for (let i = 0; i < 7; i++) {
      const dayDate = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const ds = getLocalDateString(dayDate);
      const isToday = ds === todayStr;
      const isFuture = dayDate.getTime() > endOfToday;
      const act = activityMap.get(ds);

      weeklyDays.push({
        dateStr: ds,
        dayName: weekLetters[i],
        dayNumber: dayDate.getDate(),
        isToday,
        isLogged: Boolean(act && (act.hasMeal || act.hasWorkout || act.calories > 0 || act.burned > 0)),
        isFuture,
        hasMeal: Boolean(act?.hasMeal),
        hasWorkout: Boolean(act?.hasWorkout),
        calories: act?.calories || 0,
        burned: act?.burned || 0,
      });
    }

    // Weekend Warrior check
    let hasWeekendWarrior = false;
    for (let i = 0; i < activeDates.length; i++) {
      const d = new Date(activeDates[i] + 'T00:00:00');
      if (d.getDay() === 6) { // Saturday
        const sun = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
        const sunStr = getLocalDateString(sun);
        if (activityMap.has(sunStr)) {
          hasWeekendWarrior = true;
          break;
        }
      }
    }

    // Protein Master check (any day with >= 100g protein logged)
    let hasHighProteinDay = false;
    for (const act of Array.from(activityMap.values())) {
      if (act.protein >= 100) {
        hasHighProteinDay = true;
        break;
      }
    }

    // Milestone Badges
    const badges: MilestoneBadge[] = [
      {
        id: 'first-step',
        title: 'First Ignition',
        description: 'Log your first meal or workout session',
        icon: 'zap',
        category: 'streak',
        unlocked: totalActiveDays >= 1,
        progress: Math.min(totalActiveDays, 1),
        maxProgress: 1,
      },
      {
        id: '3-day-streak',
        title: '3-Day Momentum',
        description: 'Maintain an unbroken 3-day active streak',
        icon: 'flame',
        category: 'streak',
        unlocked: longestStreak >= 3,
        progress: Math.min(longestStreak, 3),
        maxProgress: 3,
      },
      {
        id: '7-day-iron',
        title: '7-Day Iron Will',
        description: 'Achieve a continuous 7-day fitness streak',
        icon: 'shield',
        category: 'streak',
        unlocked: longestStreak >= 7,
        progress: Math.min(longestStreak, 7),
        maxProgress: 7,
      },
      {
        id: '14-day-master',
        title: '14-Day Habit Master',
        description: 'Lock in a 2-week consistent lifestyle',
        icon: 'trophy',
        category: 'streak',
        unlocked: longestStreak >= 14,
        progress: Math.min(longestStreak, 14),
        maxProgress: 14,
      },
      {
        id: 'weekend-warrior',
        title: 'Weekend Warrior',
        description: 'Log workouts or meals on both Saturday and Sunday',
        icon: 'star',
        category: 'fitness',
        unlocked: hasWeekendWarrior,
        progress: hasWeekendWarrior ? 1 : 0,
        maxProgress: 1,
      },
      {
        id: '10-days-total',
        title: 'Century Club Starter',
        description: 'Log activity across 10 distinct days',
        icon: 'award',
        category: 'streak',
        unlocked: totalActiveDays >= 10,
        progress: Math.min(totalActiveDays, 10),
        maxProgress: 10,
      },
      {
        id: 'protein-champion',
        title: 'Protein Champion',
        description: 'Hit 100g+ protein in a single day',
        icon: 'target',
        category: 'nutrition',
        unlocked: hasHighProteinDay,
        progress: hasHighProteinDay ? 1 : 0,
        maxProgress: 1,
      },
    ];

    return {
      currentStreak,
      longestStreak,
      totalActiveDays,
      weeklyDays,
      activeDates,
      badges,
      monthlyConsistencyPct,
    };
  },

  async getActivityMap(userId?: string): Promise<Record<string, { hasMeal: boolean; hasWorkout: boolean; calories: number; burned: number }>> {
    const isRemoteUser = isSupabaseConfigured() && userId && userId !== DEMO_USER_ID;
    const result: Record<string, { hasMeal: boolean; hasWorkout: boolean; calories: number; burned: number }> = {};

    const record = (dateStr: string, opts: { meal?: boolean; workout?: boolean; calories?: number; burned?: number }) => {
      if (!dateStr) return;
      if (!result[dateStr]) {
        result[dateStr] = { hasMeal: false, hasWorkout: false, calories: 0, burned: 0 };
      }
      if (opts.meal) result[dateStr].hasMeal = true;
      if (opts.workout) result[dateStr].hasWorkout = true;
      if (opts.calories) result[dateStr].calories += opts.calories;
      if (opts.burned) result[dateStr].burned += opts.burned;
    };

    if (isRemoteUser) {
      try {
        const supabase = createClient();
        const [mealsRes, exRes, sumRes] = await Promise.all([
          supabase.from('meals').select('meal_time, calories').eq('user_id', userId),
          supabase.from('exercise_logs').select('created_at, calories_burned').eq('user_id', userId),
          supabase.from('daily_summaries').select('date, calories_consumed, calories_burned').eq('user_id', userId),
        ]);

        if (mealsRes.data) {
          for (const m of mealsRes.data) {
            record(getLocalDateString(new Date(m.meal_time)), { meal: true, calories: Number(m.calories) || 0 });
          }
        }
        if (exRes.data) {
          for (const e of exRes.data) {
            record(getLocalDateString(new Date(e.created_at)), { workout: true, burned: Number(e.calories_burned) || 0 });
          }
        }
        if (sumRes.data) {
          for (const s of sumRes.data) {
            if ((s.calories_consumed || 0) > 0 || (s.calories_burned || 0) > 0) {
              record(s.date, {
                meal: (s.calories_consumed || 0) > 0,
                workout: (s.calories_burned || 0) > 0,
                calories: Number(s.calories_consumed) || 0,
                burned: Number(s.calories_burned) || 0,
              });
            }
          }
        }
      } catch (err) {
        console.warn('Supabase getActivityMap error:', err);
      }
    } else {
      const state = getLocalState();
      for (const m of state.meals) {
        if (!userId || m.user_id === userId) {
          record(getLocalDateString(new Date(m.meal_time)), { meal: true, calories: Number(m.calories) || 0 });
        }
      }
      for (const e of state.exerciseLogs) {
        if (!userId || e.user_id === userId) {
          record(getLocalDateString(new Date(e.created_at || new Date())), { workout: true, burned: Number(e.calories_burned) || 0 });
        }
      }
    }

    return result;
  },

  getDemoUserId() {
    return DEMO_USER_ID;
  },

  // =========================================================================
  // CUSTOM EXERCISES (user-owned, never global)
  // =========================================================================
  async getCustomExercises(userId?: string): Promise<CustomExercise[]> {
    if (isSupabaseConfigured() && userId && userId !== DEMO_USER_ID) {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('custom_exercises')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false });
        if (!error && data) return data as CustomExercise[];
      } catch (err) {
        console.warn('Supabase getCustomExercises error:', err);
      }
    }
    const state = getLocalState();
    return (state.customExercises || []).filter(
      (e) => !userId || e.user_id === userId,
    );
  },

  async saveCustomExercise(exercise: Omit<CustomExercise, 'id' | 'created_at'>): Promise<CustomExercise> {
    const newExercise: CustomExercise = {
      ...exercise,
      id: `custom-ex-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      created_at: new Date().toISOString(),
    };

    if (isSupabaseConfigured() && exercise.user_id && exercise.user_id !== DEMO_USER_ID) {
      try {
        const supabase = createClient();
        const { data, error } = await supabase
          .from('custom_exercises')
          .insert(newExercise)
          .select()
          .single();
        if (!error && data) return data as CustomExercise;
      } catch (err) {
        console.warn('Supabase saveCustomExercise error:', err);
      }
    }

    const state = getLocalState();
    state.customExercises = [...(state.customExercises || []), newExercise];
    saveLocalState(state);
    return newExercise;
  },

  async deleteCustomExercise(id: string, userId?: string): Promise<void> {
    if (isSupabaseConfigured() && userId && userId !== DEMO_USER_ID) {
      try {
        const supabase = createClient();
        await supabase.from('custom_exercises').delete().eq('id', id).eq('user_id', userId);
      } catch (err) {
        console.warn('Supabase deleteCustomExercise error:', err);
      }
    }
    const state = getLocalState();
    state.customExercises = (state.customExercises || []).filter((e) => e.id !== id);
    saveLocalState(state);
  },

  // =========================================================================
  // ADAPTIVE SCHEDULE CHANGES (Non-Destructive Date-Specific Adaptations)
  // =========================================================================
  async getScheduleAdaptations(userId?: string): Promise<AdaptiveScheduleChange[]> {
    const effectiveUserId = userId || DEMO_USER_ID;
    const cacheKey = scheduleAdaptationsKey(effectiveUserId);
    const cached = NuviaCache.get<AdaptiveScheduleChange[]>(cacheKey);
    if (cached && !cached.isStale) {
      return cached.data;
    }

    const state = getLocalState();
    const adaptations = (state.scheduleAdaptations || []).filter(
      (a) => a.user_id === effectiveUserId
    );

    NuviaCache.set(cacheKey, adaptations, { staleTime: 60_000, gcTime: 300_000 });
    return adaptations;
  },

  async saveScheduleAdaptation(
    adaptation: Omit<AdaptiveScheduleChange, 'id'> & { id?: string },
    userId?: string
  ): Promise<AdaptiveScheduleChange> {
    const effectiveUserId = userId || adaptation.user_id || DEMO_USER_ID;
    const itemToSave: AdaptiveScheduleChange = {
      ...adaptation,
      id: adaptation.id || `adapt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      user_id: effectiveUserId,
      updated_at: new Date().toISOString(),
      created_at: adaptation.created_at || new Date().toISOString(),
    };

    const state = getLocalState();
    if (!state.scheduleAdaptations) {
      state.scheduleAdaptations = [];
    }

    const idx = state.scheduleAdaptations.findIndex((a) => a.id === itemToSave.id);
    if (idx >= 0) {
      state.scheduleAdaptations[idx] = itemToSave;
    } else {
      state.scheduleAdaptations.push(itemToSave);
    }
    saveLocalState(state);

    NuviaCache.invalidate(scheduleAdaptationsKey(effectiveUserId));
    NuviaCache.invalidate(adaptiveTrainingKey(effectiveUserId));
    NuviaCache.invalidate(`fitness-context:${effectiveUserId}`);

    return itemToSave;
  },

  async deleteScheduleAdaptation(adaptationId: string, userId?: string): Promise<void> {
    const effectiveUserId = userId || DEMO_USER_ID;
    const state = getLocalState();
    if (state.scheduleAdaptations) {
      state.scheduleAdaptations = state.scheduleAdaptations.filter((a) => a.id !== adaptationId);
      saveLocalState(state);
    }
    NuviaCache.invalidate(scheduleAdaptationsKey(effectiveUserId));
    NuviaCache.invalidate(adaptiveTrainingKey(effectiveUserId));
    NuviaCache.invalidate(`fitness-context:${effectiveUserId}`);
  },

  async undoScheduleAdaptation(adaptationId: string, userId?: string): Promise<void> {
    const effectiveUserId = userId || DEMO_USER_ID;
    const state = getLocalState();
    if (state.scheduleAdaptations) {
      const idx = state.scheduleAdaptations.findIndex((a) => a.id === adaptationId);
      if (idx >= 0) {
        state.scheduleAdaptations[idx].status = 'undone';
        state.scheduleAdaptations[idx].updated_at = new Date().toISOString();
        saveLocalState(state);
      }
    }
    NuviaCache.invalidate(scheduleAdaptationsKey(effectiveUserId));
    NuviaCache.invalidate(adaptiveTrainingKey(effectiveUserId));
    NuviaCache.invalidate(`fitness-context:${effectiveUserId}`);
  },

  async clearScheduleAdaptations(userId?: string): Promise<void> {
    const effectiveUserId = userId || DEMO_USER_ID;
    const state = getLocalState();
    if (state.scheduleAdaptations) {
      state.scheduleAdaptations = state.scheduleAdaptations.filter(
        (a) => a.user_id !== effectiveUserId
      );
      saveLocalState(state);
    }
    NuviaCache.invalidate(scheduleAdaptationsKey(effectiveUserId));
    NuviaCache.invalidate(adaptiveTrainingKey(effectiveUserId));
    NuviaCache.invalidate(`fitness-context:${effectiveUserId}`);
  },
};

const DEDUPED_READS = [
  'getProfile',
  'getGoals',
  'getMeals',
  'getExerciseLogs',
  'getDailySummary',
  'getWorkoutRoutines',
  'getStreakData',
  'getActivityMap',
  'getCustomExercises',
] as const;

const inFlight = new Map<string, Promise<unknown>>();
for (const name of DEDUPED_READS) {
  const original = DataService[name] as (...args: unknown[]) => Promise<unknown>;
  (DataService as Record<string, unknown>)[name] = function (...args: unknown[]) {
    const key = `${name}:${JSON.stringify(args)}`;
    const pending = inFlight.get(key);
    if (pending) return pending;
    const promise = original.apply(DataService, args).finally(() => inFlight.delete(key));
    inFlight.set(key, promise);
    return promise;
  };
}
