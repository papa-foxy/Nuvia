// Run: node --experimental-strip-types scripts/test-weekly-goal.ts
import assert from 'node:assert/strict';
import { buildWeeklyGoal, goalDate, targetRange, todayMessage, weekStartString } from '../src/lib/weekly-goal.ts';

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok   ${name}`);
}

// Wednesday 30 December 2026; the week runs Mon 28 Dec - Sun 3 Jan.
const now = new Date(2026, 11, 30, 14, 0);
const lose = { calorieTarget: 2116, paceKg: 0.5, direction: -1 as const, now };

test('the week runs Monday to Sunday, also across a new year and on a Sunday', () => {
  const g = buildWeeklyGoal({ ...lose, intakeByDay: {} });
  assert.deepEqual(g.days.map((d) => d.date), ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.equal(g.today.date, '2026-12-30');
  assert.equal(weekStartString(new Date(2027, 0, 3, 23, 59)), '2026-12-28');
  assert.equal(weekStartString(new Date(2027, 0, 4, 0, 1)), '2027-01-04');
});

test('seven days at the target earn exactly the weekly pace', () => {
  const sunday = new Date(2027, 0, 3, 20, 0);
  const intakeByDay = Object.fromEntries(buildWeeklyGoal({ ...lose, now: sunday, intakeByDay: {} }).days.map((d) => [d.date, 2116]));
  const g = buildWeeklyGoal({ ...lose, now: sunday, intakeByDay });
  assert.equal(g.daysHit, 7);
  assert.equal(g.earnedKg, 0.5);
});

test('eating less than the target never earns more than a full day', () => {
  const g = buildWeeklyGoal({ ...lose, intakeByDay: { '2026-12-28': 1700 } });
  assert.equal(g.days[0].state, 'hit');
  assert.equal(g.days[0].share, 1);
});

test('a day with very little logged does not count', () => {
  const g = buildWeeklyGoal({ ...lose, intakeByDay: { '2026-12-28': 110, '2026-12-30': 110 } });
  assert.equal(g.days[0].state, 'low');
  assert.equal(g.days[0].share, 0);
  assert.equal(g.today.state, 'progress'); // today is simply not finished
  assert.equal(g.earnedKg, 0);
});

test('over target but under maintenance counts for part of a day', () => {
  // maintenance is 2116 + 550 = 2666; halfway is 2391
  const g = buildWeeklyGoal({ ...lose, intakeByDay: { '2026-12-28': 2391, '2026-12-29': 3000 } });
  assert.equal(g.days[0].state, 'over');
  assert.equal(g.days[0].share, 0.5);
  assert.equal(g.days[1].share, 0); // above maintenance, but never negative
  assert.equal(g.daysHit, 0);
  assert.equal(g.earnedKg, 0.04);
});

test('future days are upcoming even when something is planned there', () => {
  const g = buildWeeklyGoal({ ...lose, intakeByDay: { '2027-01-01': 2100 } });
  assert.equal(g.days[4].state, 'upcoming');
  assert.equal(g.earnedKg, 0);
});

test('gaining: more than the target still counts, too little does not', () => {
  const g = buildWeeklyGoal({ calorieTarget: 2900, paceKg: 0.25, direction: 1, now, intakeByDay: { '2026-12-28': 2900, '2026-12-29': 3600, '2026-12-30': 2000 } });
  assert.deepEqual(g.days.slice(0, 3).map((d) => [d.state, d.share]), [['hit', 1], ['over', 1], ['progress', 0]]);
});

test('holding steady counts days, not kilograms', () => {
  const g = buildWeeklyGoal({ calorieTarget: 2200, paceKg: 0, direction: 0, now, intakeByDay: { '2026-12-28': 2200, '2026-12-29': 2900 } });
  assert.equal(g.daysHit, 1);
  assert.equal(g.goalKg, 0);
  assert.equal(g.earnedKg, 0);
});

test('the target range and the message for today', () => {
  assert.deepEqual(targetRange(2000, -1), { min: 1600, max: 2100 });
  const msg = (kcal: number) => todayMessage(buildWeeklyGoal({ ...lose, intakeByDay: { '2026-12-30': kcal } }), 2116, -1);
  assert.equal(msg(0).title, 'Log your first meal');
  assert.equal(msg(1220).title, '896 kcal left today');
  assert.equal(msg(1900).title, "Today's goal reached");
  assert.match(msg(2116).body, /right at your target/);
  assert.match(msg(2400).title, /284 kcal over, still moving forward/);
  assert.equal(msg(3200).title, 'Tomorrow is a fresh start');
});

test('goal date only when the pace moves towards the target weight', () => {
  assert.equal(goalDate(78, 70, 0.5, -1, now)!.toDateString(), new Date(2026, 11, 30 + 112).toDateString()); // 16 weeks
  assert.equal(goalDate(70, 70, 0.5, -1, now), null);
  assert.equal(goalDate(68, 70, 0.5, -1, now), null);
  assert.equal(goalDate(78, null, 0.5, -1, now), null);
  assert.equal(goalDate(78, 70, 0, -1, now), null);
});

console.log(`\n${passed} tests passed`);
