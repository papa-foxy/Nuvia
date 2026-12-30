/**
 * Test Suite: Nuvia Natural Language Logging Experience (Section 32 Verification)
 * Run: node --import ./scripts/ts-loader.mjs scripts/test-natural-language-logging.mjs
 */

import { parseNaturalLanguageLocally } from '../src/lib/natural-language-parser.ts';

function runScenario(name, fn) {
  try {
    fn();
    console.log(`✅ [PASS] ${name}`);
  } catch (err) {
    console.error(`❌ [FAIL] ${name}:`, err.message);
    process.exitCode = 1;
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message || 'Assertion failed');
  }
}

console.log('\n=== RUNNING NATURAL LANGUAGE LOGGING VERIFICATION SUITE ===\n');

// ─────────────────────────────────────────────────────────────────────────────
// SCENARIO 1: New User (No history)
// ─────────────────────────────────────────────────────────────────────────────
runScenario('Scenario 1: New User with no history', () => {
  const result = parseNaturalLanguageLocally('Had chicken rice for lunch', {
    today_date: '2026-09-21',
    day_of_week: 'Monday',
    frequent_meals: [],
    recent_meals: [],
    recent_activities: [],
    habitual_cardio: null,
    today_routine: null,
    upcoming_routine: null,
  });

  assert(result.intent === 'meal', `Expected intent 'meal', got ${result.intent}`);
  assert(result.meal_data !== undefined, 'Expected meal_data to be populated');
  assert(result.meal_data.total.calories > 400, 'Expected estimated calories > 400');
  assert(!result.requires_clarification, 'New user standard dish should not require clarification');
});

// ─────────────────────────────────────────────────────────────────────────────
// SCENARIO 2: User with recurring meal history (Multiple breakfasts -> Clarification)
// ─────────────────────────────────────────────────────────────────────────────
runScenario('Scenario 2: Recurring meal with ambiguity requires clarification', () => {
  const result = parseNaturalLanguageLocally('I had my usual breakfast.', {
    today_date: '2026-09-21',
    day_of_week: 'Monday',
    frequent_meals: [],
    recent_meals: [
      { name: 'Eggs + Toast', meal_type: 'breakfast', calories: 380, protein_g: 22, logged_at: '2026-09-20' },
      { name: 'Oats with Berries', meal_type: 'breakfast', calories: 320, protein_g: 14, logged_at: '2026-09-19' },
    ],
    recent_activities: [],
    habitual_cardio: null,
    today_routine: null,
    upcoming_routine: null,
  });

  assert(result.intent === 'meal', `Expected intent 'meal', got ${result.intent}`);
  assert(result.requires_clarification === true, 'Expected requires_clarification to be true for multiple breakfasts');
  assert(
    result.clarification_prompt && result.clarification_prompt.includes('toast') && result.clarification_prompt.includes('oats'),
    `Expected clarification prompt mentioning both options, got: ${result.clarification_prompt}`
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// SCENARIO 3: User with recurring walk (Saturday walk memory)
// ─────────────────────────────────────────────────────────────────────────────
runScenario('Scenario 3: Recurring Saturday walk activity memory', () => {
  const result = parseNaturalLanguageLocally('I did my usual Saturday walk.', {
    today_date: '2026-09-26',
    day_of_week: 'Saturday',
    frequent_meals: [],
    recent_meals: [],
    recent_activities: [],
    habitual_cardio: {
      type: 'Brisk walking',
      distance_km: 4.5,
      typical_days: ['Saturday'],
      description: '4.5 km outdoor brisk walk on weekend mornings',
    },
    today_routine: null,
    upcoming_routine: null,
  });

  assert(result.intent === 'activity', `Expected intent 'activity', got ${result.intent}`);
  assert(result.activity_data !== undefined, 'Expected activity_data');
  assert(result.activity_data.distance_km === 4.5, `Expected 4.5 km distance, got ${result.activity_data.distance_km}`);
  assert(result.context_match?.matched_history === true, 'Expected context_match.matched_history to be true');
  assert(
    result.context_match?.badge_label?.includes('Saturday walk'),
    `Expected badge to reference Saturday walk, got: ${result.context_match?.badge_label}`
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// SCENARIO 4: User with today's routine ("Finished today's workout")
// ─────────────────────────────────────────────────────────────────────────────
runScenario("Scenario 4: User with today's routine ('Finished today's workout')", () => {
  const result = parseNaturalLanguageLocally("I finished today's workout.", {
    today_date: '2026-09-21',
    day_of_week: 'Monday',
    frequent_meals: [],
    recent_meals: [],
    recent_activities: [],
    habitual_cardio: null,
    today_routine: {
      id: 'routine-upper-a',
      title: 'Upper Body A',
      focus: 'Upper Body Hypertrophy',
      exercises: ['Bench Press', 'Dumbbell Row', 'Overhead Press', 'Lateral Raise', 'Bicep Curl'],
      is_completed: false,
      total_exercises: 5,
    },
    upcoming_routine: null,
  });

  assert(result.intent === 'workout', `Expected intent 'workout', got ${result.intent}`);
  assert(result.workout_data !== undefined, 'Expected workout_data');
  assert(result.workout_data.routine_title === 'Upper Body A', `Expected Upper Body A, got ${result.workout_data.routine_title}`);
  assert(result.workout_data.is_partial === false, 'Expected full workout');
  assert(result.workout_data.completion_percentage === 100, 'Expected 100% completion');
  assert(result.context_match?.matched_history === true, 'Expected context_match');
});

// ─────────────────────────────────────────────────────────────────────────────
// SCENARIO 5: Partial workout ("I only did half")
// ─────────────────────────────────────────────────────────────────────────────
runScenario("Scenario 5: Partial workout ('I only did half')", () => {
  const result = parseNaturalLanguageLocally('I only did half of today’s workout.', {
    today_date: '2026-09-21',
    day_of_week: 'Monday',
    frequent_meals: [],
    recent_meals: [],
    recent_activities: [],
    habitual_cardio: null,
    today_routine: {
      id: 'routine-upper-a',
      title: 'Upper Body A',
      focus: 'Upper Body Hypertrophy',
      exercises: ['Bench Press', 'Dumbbell Row', 'Overhead Press', 'Lateral Raise', 'Bicep Curl'],
      is_completed: false,
      total_exercises: 5,
    },
    upcoming_routine: null,
  });

  assert(result.intent === 'partial_workout', `Expected intent 'partial_workout', got ${result.intent}`);
  assert(result.workout_data !== undefined, 'Expected workout_data');
  assert(result.workout_data.is_partial === true, 'Expected is_partial === true');
  assert(result.workout_data.completion_percentage === 50, `Expected 50% completion, got ${result.workout_data.completion_percentage}`);
  assert(result.workout_data.routine_title === 'Upper Body A', 'Expected routine_title Upper Body A');
});

// ─────────────────────────────────────────────────────────────────────────────
// SCENARIO 6: Training intent ("I want to run tomorrow")
// ─────────────────────────────────────────────────────────────────────────────
runScenario("Scenario 6: Training intent ('I want to run tomorrow')", () => {
  const result = parseNaturalLanguageLocally('I want to run tomorrow.', {
    today_date: '2026-09-21',
    day_of_week: 'Monday',
    frequent_meals: [],
    recent_meals: [],
    recent_activities: [],
    habitual_cardio: null,
    today_routine: {
      id: 'routine-lower-a',
      title: 'Lower Body A',
      focus: 'Legs',
      exercises: ['Squat', 'RDL', 'Lunges'],
      is_completed: false,
      total_exercises: 3,
    },
    upcoming_routine: null,
  });

  assert(result.intent === 'training_intent', `Expected intent 'training_intent', got ${result.intent}`);
  assert(result.activity_data === undefined, 'Training intent should NOT generate an activity log');
  assert(result.training_intent_data !== undefined, 'Expected training_intent_data');
  assert(result.training_intent_data.reply.length > 0, 'Expected coaching reply');
});

// ─────────────────────────────────────────────────────────────────────────────
// SCENARIO 7: Explicit portion correction ("Today was a smaller portion")
// ─────────────────────────────────────────────────────────────────────────────
runScenario("Scenario 7: Explicit correction ('Today was a smaller portion')", () => {
  const result = parseNaturalLanguageLocally('Had nasi ayam again, today was a smaller portion.', {
    today_date: '2026-09-21',
    day_of_week: 'Monday',
    frequent_meals: [
      {
        name: 'Nasi ayam',
        count: 8,
        recent_average_calories: 640,
        recent_average_protein_g: 32,
        common_meal_type: 'lunch',
        last_logged_at: '2026-09-20',
      },
    ],
    recent_meals: [],
    recent_activities: [],
    habitual_cardio: null,
    today_routine: null,
    upcoming_routine: null,
  });

  assert(result.intent === 'meal', `Expected intent 'meal', got ${result.intent}`);
  assert(result.meal_data !== undefined, 'Expected meal_data');
  assert(
    result.meal_data.total.calories < 600,
    `Expected scaled down calories (< 600), got ${result.meal_data.total.calories}`
  );
  assert(
    result.meal_data.total.calories >= 400,
    `Expected reasonable scaled calories (>= 400), got ${result.meal_data.total.calories}`
  );
  assert(
    result.context_match?.badge_label === 'Using your recent meals',
    `Expected 'Using your recent meals' badge, got: ${result.context_match?.badge_label}`
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// SCENARIO 8: Conflicting history ("I had chicken rice" with multiple variants)
// ─────────────────────────────────────────────────────────────────────────────
runScenario('Scenario 8: Conflicting history asks clarification', () => {
  const result = parseNaturalLanguageLocally('I had chicken rice', {
    today_date: '2026-09-21',
    day_of_week: 'Monday',
    frequent_meals: [
      {
        name: 'Hainanese Chicken Rice (Steamed)',
        count: 5,
        recent_average_calories: 620,
        recent_average_protein_g: 34,
      },
      {
        name: 'Roasted Chicken Rice (Ayam Panggang)',
        count: 4,
        recent_average_calories: 680,
        recent_average_protein_g: 33,
      },
    ],
    recent_meals: [],
    recent_activities: [],
    habitual_cardio: null,
    today_routine: null,
    upcoming_routine: null,
  });

  assert(result.intent === 'meal', `Expected intent 'meal', got ${result.intent}`);
  assert(
    result.requires_clarification === true,
    'Expected requires_clarification === true for conflicting chicken rice variants'
  );
  assert(
    result.clarification_prompt && result.clarification_prompt.includes('Which chicken rice'),
    `Expected clarification prompt for chicken rice variants, got: ${result.clarification_prompt}`
  );
});

// ─────────────────────────────────────────────────────────────────────────────
// SCENARIO 9: Prefix stripping test (user enters "meal: burger" or "activity: walk")
// ─────────────────────────────────────────────────────────────────────────────
runScenario("Scenario 9: Strips legacy prefixes seamlessly", () => {
  const mealResult = parseNaturalLanguageLocally('meal: smash burger with fries', {
    today_date: '2026-09-21',
    day_of_week: 'Monday',
    frequent_meals: [],
    recent_meals: [],
    recent_activities: [],
    habitual_cardio: null,
    today_routine: null,
    upcoming_routine: null,
  });
  assert(mealResult.intent === 'meal', 'Expected intent meal');
  assert(!mealResult.meal_data.meal_name.toLowerCase().startsWith('meal:'), 'Prefix should be removed');

  const actResult = parseNaturalLanguageLocally('activity: brisk walk for 40 mins', {
    today_date: '2026-09-21',
    day_of_week: 'Monday',
    frequent_meals: [],
    recent_meals: [],
    recent_activities: [],
    habitual_cardio: null,
    today_routine: null,
    upcoming_routine: null,
  });
  assert(actResult.intent === 'activity', 'Expected intent activity');
});

// ─────────────────────────────────────────────────────────────────────────────
// SCENARIO 10+: Portions and dish versions
// ─────────────────────────────────────────────────────────────────────────────
const usual = (name, kcal, protein = 30) => ({
  name, count: 4, recent_average_calories: kcal, recent_average_protein_g: protein, common_meal_type: 'lunch', last_logged_at: '2026-09-20',
});
const parse = (text, frequent = [], recent = []) =>
  parseNaturalLanguageLocally(text, {
    today_date: '2026-09-21', day_of_week: 'Monday', frequent_meals: frequent, recent_meals: recent,
    recent_activities: [], habitual_cardio: null, today_routine: null, upcoming_routine: null,
  });
const kcal = (r) => r.meal_data?.total.calories;
const equal = (got, want) => assert(got === want, `Expected ${want}, got ${got}`);
const chicken = [usual('Hainanese Chicken Rice (Steamed)', 620), usual('Roasted Chicken Rice (Ayam Panggang)', 680)];

runScenario('Portion words scale a dish with no history', () => {
  equal(kcal(parse('nasi ayam')), 778);
  equal(kcal(parse('nasi ayam, smaller portion')), Math.round(778 * 0.65));
  equal(kcal(parse('half portion nasi ayam')), 389);
  equal(kcal(parse('large portion of nasi ayam')), Math.round(778 * 1.35));
});
runScenario('A smaller plate leaves the drink full size', () => {
  const full = parse('nasi lemak and teh tarik').meal_data.foods;
  const small = parse('small portion nasi lemak and teh tarik').meal_data.foods;
  const drink = (foods) => foods.find((f) => /teh tarik/i.test(f.name)).calories;
  const plate = (foods) => foods.find((f) => /nasi lemak/i.test(f.name)).calories;
  equal(drink(small), drink(full));
  assert(plate(small) < plate(full), 'Expected a smaller plate');
});
runScenario('Answering the chicken rice question works', () => {
  for (const answer of ['Roasted chicken rice', 'roasted', 'the roasted one', chicken[1].name]) equal(kcal(parse(answer, chicken)), 680);
  equal(kcal(parse('hainanese', chicken)), 620);
});
runScenario('Asks for nasi ayam too, and with a meal or portion added', () => {
  for (const text of ['nasi ayam', 'Had chicken rice for lunch', 'small portion chicken rice']) equal(parse(text, chicken).requires_clarification, true);
});
runScenario('Does not ask when the dish is clear', () => {
  equal(kcal(parse('chicken rice', [usual('Chicken Rice', 600), ...chicken])), 600);
  equal(kcal(parse('nasi ayam', [usual('Nasi ayam', 640), usual('Nasi ayam + Teh tarik', 790)])), 640);
});
runScenario('Other foods and extra items are not swapped for a usual meal', () => {
  equal(parse('nasi lemak and teh tarik', [usual('Nasi lemak', 500)]).meal_data.foods.length, 2);
  equal(parse('2 roti canai', [usual('Roti canai', 250)]).meal_data.foods[0].estimated_quantity, 2);
  assert(/burger/i.test(parse('smash burger', chicken).meal_data.meal_name), 'Expected a burger');
});
runScenario('Keeps the meal the user names', () => {
  equal(parse('nasi ayam for dinner', [usual('Nasi ayam', 640)]).meal_data.meal_type, 'dinner');
});

console.log(process.exitCode ? '\n=== SOME SCENARIOS FAILED ===\n' : '\n=== ALL SCENARIOS PASSED ===\n');
