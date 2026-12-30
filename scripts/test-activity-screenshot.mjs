// node --no-warnings --import ./scripts/ts-loader.mjs scripts/test-activity-screenshot.mjs
import assert from 'node:assert/strict';
import { normalizeScreenshotActivities, activityStartIso, findLoggedMatch, recalculate } from '../src/lib/activity-screenshot.ts';
import { weighInStatus, weeklyWeights, weightContextForCoach } from '../src/lib/weight-coach.ts';
import { assessProgress } from '../src/lib/progress-tracker.ts';

let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log(`ok  ${name}`);
};
const opts = { today: '2026-03-15', weightKg: 80 };
const one = (a) => normalizeScreenshotActivities({ activities: [a] }, opts)[0];

test('copies a complete reading', () => {
  const a = one({ activity_type: 'Morning Run', duration_seconds: 1880, distance: 5.02, distance_unit: 'km', calories: 320, date: '2026-03-14', time: '07:10', source_app: 'Strava' });
  assert.equal(a.exercise_type, 'Running');
  assert.equal(a.duration_minutes, 31);
  assert.equal(a.distance_km, 5.02);
  assert.equal(a.calories_burned, 320);
  assert.equal(a.calories_estimated, false);
  assert.equal(a.date, '2026-03-14');
  assert.equal(a.time, '07:10');
});
test('converts miles and metres', () => {
  assert.equal(one({ activity_type: 'Run', duration_seconds: 1800, distance: 3.1, distance_unit: 'mi' }).distance_km, 4.99);
  assert.equal(one({ activity_type: 'Swim', duration_seconds: 1800, distance: 1500, distance_unit: 'm' }).distance_km, 1.5);
});
test('estimates calories only when they are missing, and says so', () => {
  const a = one({ activity_type: 'Running', duration_seconds: 1800, distance: 5, distance_unit: 'km', calories: null });
  assert.equal(a.calories_burned, 400);
  assert.equal(a.calories_estimated, true);
});
test('future, impossible and missing dates become today', () => {
  for (const date of ['2026-03-16', '2026-02-31', null, 'yesterday']) {
    const a = one({ activity_type: 'Run', duration_seconds: 1800, date });
    assert.equal(a.date, '2026-03-15');
    assert.equal(a.date_found, false);
  }
});
test('drops entries without a duration and survives junk', () => {
  assert.equal(one({ activity_type: 'Run', duration_seconds: null, distance: 5 }), undefined);
  for (const junk of [null, 'x', {}, { activities: 'x' }, { activities: [null, 3] }]) assert.deepEqual(normalizeScreenshotActivities(junk, opts), []);
});
test('start time: noon without a time, now for today, never in the future', () => {
  const now = new Date(2026, 2, 15, 9, 0);
  assert.equal(activityStartIso({ date: '2026-03-14', time: null }, '2026-03-15', now), new Date(2026, 2, 14, 12, 0).toISOString());
  assert.equal(activityStartIso({ date: '2026-03-14', time: '18:30' }, '2026-03-15', now), new Date(2026, 2, 14, 18, 30).toISOString());
  assert.equal(activityStartIso({ date: '2026-03-15', time: null }, '2026-03-15', now), now.toISOString());
  assert.equal(activityStartIso({ date: '2026-03-15', time: '20:00' }, '2026-03-15', now), now.toISOString());
});
test('finds an activity that is already logged', () => {
  const a = { exercise_type: 'Running', duration_minutes: 31, distance_km: 5.02, date: '2026-03-14' };
  const log = { exercise_type: 'Running', duration_minutes: 32, distance_km: 5, created_at: new Date(2026, 2, 14, 7).toISOString() };
  assert.equal(findLoggedMatch(a, [log]), log);
  assert.equal(findLoggedMatch(a, [{ ...log, duration_minutes: 45 }]), null);
  assert.equal(findLoggedMatch(a, [{ ...log, distance_km: 8 }]), null);
  assert.equal(findLoggedMatch(a, [{ ...log, created_at: new Date(2026, 2, 13, 7).toISOString() }]), null);
  assert.equal(findLoggedMatch(a, [{ ...log, exercise_type: 'Badminton', distance_km: null }]), null);
});
test('an estimate follows corrections, a read number does not', () => {
  const est = one({ activity_type: 'Running', duration_seconds: 1800, distance: 5 });
  assert.equal(recalculate({ ...est, distance_km: 10 }, 80).calories_burned, 800);
  const read = one({ activity_type: 'Running', duration_seconds: 1800, distance: 5, calories: 333 });
  assert.equal(recalculate({ ...read, distance_km: 10 }, 80).calories_burned, 333);
});

const c = (date, weight_kg) => ({ date, weight_kg });
test('weigh-in is due when there is none, or after a week', () => {
  assert.equal(weighInStatus([], '2026-03-15').due, true);
  assert.equal(weighInStatus([c('2026-03-08', 80)], '2026-03-15').due, true);
  assert.equal(weighInStatus([c('2026-03-09', 80)], '2026-03-15').due, false);
});
test('change compares with the previous week, across gaps too', () => {
  const s = weighInStatus([c('2026-03-02', 81), c('2026-03-09', 80.4), c('2026-03-11', 80.2)], '2026-03-15');
  assert.deepEqual(s.change, { kg: -0.8, weeks: 1 });
  assert.deepEqual(weighInStatus([c('2026-02-16', 82), c('2026-03-09', 80)], '2026-03-15').change, { kg: -2, weeks: 3 });
  assert.equal(weeklyWeights([c('2026-03-15', 80), c('2026-03-16', 79)]).length, 2); // Sunday, Monday
});
test('the coach gets the weights, the pace and the assessment', () => {
  const checkins = [c('2026-02-16', 82), c('2026-02-23', 81.5), c('2026-03-02', 81), c('2026-03-09', 80.5)];
  const report = assessProgress({ checkins, goal: 'lose_weight', targetWeightKg: 75, calorieTarget: 1900, formulaTdee: 2450, expectedKgPerWeek: -0.5, minCalories: 1500, intakeByDay: {}, now: new Date(2026, 2, 10) });
  const text = weightContextForCoach({ checkins, report, targetKg: 75, today: '2026-03-10' });
  assert.match(text, /losing about 0\.5 kg a week/);
  assert.match(text, /80\.5 kg on 2026-03-09 \(1 days ago\)|80\.5 kg on 2026-03-09 \(yesterday\)/);
  assert.match(text, /Goal weight: 75 kg/);
  assert.match(text, /You are on track/);
  assert.equal(weightContextForCoach({ checkins: [], report, targetKg: 75, today: '2026-03-10' }), null);
});
console.log(`\n${passed} tests passed`);
