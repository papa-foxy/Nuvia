// node --no-warnings --import ./scripts/ts-loader.mjs scripts/test-meal-and-plan.mjs
import assert from 'node:assert/strict';
import { detectMealType, mealTypeForTime } from '../src/lib/meal-time.ts';
import { activityFromWorkouts } from '../src/lib/activity-level.ts';
import { bodyFatFromWaist, bodyFatProgress } from '../src/lib/body-fat.ts';
import { assessProgress } from '../src/lib/progress-tracker.ts';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log(`ok  ${name}`); };
const at = (h, m = 0) => new Date(2026, 11, 31, h, m);

test('time of day picks the meal', () => {
  const cases = { 3: 'snack', 4: 'breakfast', 10: 'breakfast', 11: 'lunch', 16: 'lunch', 17: 'dinner', 22: 'dinner', 23: 'snack', 0: 'snack' };
  for (const [h, type] of Object.entries(cases)) assert.equal(mealTypeForTime(at(Number(h))), type, `${h}:00`);
  assert.equal(mealTypeForTime(at(10, 59)), 'breakfast');
});
test('a meal named in the text beats the time', () => {
  assert.equal(detectMealType('nasi ayam for dinner', at(12)), 'dinner');
  assert.equal(detectMealType('Sarapan roti canai', at(20)), 'breakfast');
  assert.equal(detectMealType('makan tengah hari nasi campur', at(20)), 'lunch');
  assert.equal(detectMealType('nasi ayam', at(20)), 'dinner');
  assert.equal(detectMealType(undefined, at(13)), 'lunch');
});

const now = at(15);
const log = (daysAgo, min = 40) => ({ created_at: new Date(now.getTime() - daysAgo * 864e5).toISOString(), duration_minutes: min });
test('activity level follows logged workout days', () => {
  assert.equal(activityFromWorkouts([2, 24, 29, 35, 38, 40].map((d) => log(d)), now).level, 'lightly_active');
  assert.equal(activityFromWorkouts(Array.from({ length: 18 }, (_, i) => log(i * 2.3)), now).level, 'moderately_active');
  assert.equal(activityFromWorkouts(Array.from({ length: 41 }, (_, i) => log(i)), now).level, 'very_active');
});
test('no verdict for new users, rare loggers or tiny entries', () => {
  assert.equal(activityFromWorkouts([], now), null);
  assert.equal(activityFromWorkouts([1, 3, 5, 7].map((d) => log(d)), now), null);
  assert.equal(activityFromWorkouts([10, 30].map((d) => log(d)), now), null);
  assert.equal(activityFromWorkouts([1, 5, 9, 30].map((d) => log(d, 5)), now), null);
});
test('two workouts on one day count once', () => {
  const e = activityFromWorkouts([24, 24, 24, 30, 36, 41].map((d) => log(d)), now);
  assert.equal(e.workoutDaysPerWeek, 0.7);
});

test('body fat from waist', () => {
  assert.equal(bodyFatFromWaist('male', 176, 88), 24);
  assert.equal(bodyFatFromWaist('female', 160, 80), 36);
  assert.equal(bodyFatFromWaist(null, 176, 88), null);
  assert.equal(bodyFatFromWaist('male', 176, null), null);
  const p = bodyFatProgress([{ date: '2026-12-31', waist_cm: 84 }, { date: '2026-12-01', waist_cm: 88 }, { date: '2026-12-10', waist_cm: null }], 'male', 176);
  assert.equal(p.latest, 22.1);
  assert.equal(p.change, -1.9);
});

test('half-logged days do not lower the estimated burn', () => {
  const day = (n) => { const d = new Date(2026, 11, 31 - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const checkins = Array.from({ length: 5 }, (_, i) => ({ date: day(28 - i * 7), weight_kg: 80 - i * 0.2 }));
  const run = (kcalFor) => assessProgress({ checkins, goal: 'recomposition', targetWeightKg: 70, calorieTarget: 1900, formulaTdee: 2450, expectedKgPerWeek: -0.5, minCalories: 1500, now,
    intakeByDay: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [day(i + 1), kcalFor(i)])) });
  const mixed = run((i) => (i % 5 === 0 ? 800 : 2100));
  assert.equal(mixed.avgIntakeKcal, 2100);
  assert.equal(run((i) => (i % 2 ? 800 : 2100)).estimatedTdee, null);
});
console.log(`\n${passed} tests passed`);
