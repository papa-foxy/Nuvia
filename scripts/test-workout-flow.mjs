/**
 * Workout flow: clocks, sets, saving and uploading later, records and weight suggestions.
 * Run: node --no-warnings --import ./scripts/ts-loader.mjs scripts/test-workout-flow.mjs
 */
process.env.TZ = 'Asia/Kuala_Lumpur';
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://fake.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'fake-key';

let failed = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`}`);
};

/* A browser just big enough for the data code. */
const store = new Map();
globalThis.localStorage = {
  full: false,
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem(k, v) {
    if (this.full) throw new Error('QuotaExceededError');
    store.set(k, String(v));
  },
  removeItem: (k) => store.delete(k),
};
globalThis.window = Object.assign(new EventTarget(), { localStorage, location: { href: 'http://localhost/', protocol: 'http:', hostname: 'localhost' } });
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible', cookie: '' });

/* A pretend account. */
const server = { mode: 'ok', logs: new Map(), routines: new Map(), profile: {}, goals: { id: 'g1' }, writes: [] };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  const method = init.method || 'GET';
  if (server.mode === 'offline') throw new TypeError('Failed to fetch');
  if (server.mode === 'signedout') return method === 'GET' || method === 'DELETE' ? json([]) : json({ code: '42501', message: 'new row violates row-level security policy' }, 401);
  if (server.mode === 'reject' && method !== 'GET') return json({ code: '22P02', message: 'invalid input' }, 400);
  const table = url.pathname.split('/').pop();
  const body = init.body ? JSON.parse(init.body) : null;
  const id = (url.searchParams.get('id') || '').replace('eq.', '');
  const single = String(new Headers(init.headers).get('accept')).includes('vnd.pgrst.object');
  const send = (rows) => (single ? json(rows[0]) : json(rows));
  if (method !== 'GET') server.writes.push({ table, method, body });
  if (table === 'exercise_logs' || table === 'workout_routines') {
    const map = table === 'exercise_logs' ? server.logs : server.routines;
    if (method === 'GET') return send([...map.values()]);
    if (method === 'DELETE') {
      const row = map.get(id);
      map.delete(id);
      return send(row ? [row] : []);
    }
    map.set(body.id, body);
    if (server.mode === 'lost-answer') return new Promise(() => {}); // stored, but the answer never comes
    return json(null, 201);
  }
  if (table === 'profiles' || table === 'goals') {
    const key = table === 'profiles' ? 'profile' : 'goals';
    if (method === 'PATCH') server[key] = { ...server[key], ...body };
    return send([server[key]]);
  }
  return send([]);
};

const S = await import('../src/lib/workout-session.ts');
const { parseRepTarget } = await import('../src/lib/rep-target.ts');
const W = await import('../src/lib/weight-suggestion.ts');
const O = await import('../src/lib/workout-outbox.ts');
const { workoutCompletion, isRoutineLog, logDay } = await import('../src/lib/workout-log.ts');
const { AdaptiveTrainingEngine: Engine } = await import('../src/lib/adaptive-training-engine.ts');
const { DataService } = await import('../src/lib/data-service.ts');

const MIN = 60_000;
const T = Date.parse('2026-12-31T10:00:00Z');

console.log('\nReps text');
eq('range', parseRepTarget('10-12'), { min: 10, max: 12, unit: 'reps', perSide: false, open: false });
eq('plank seconds', parseRepTarget('30-45 sec').unit, 'sec');
eq('per side seconds', [parseRepTarget('30 sec per side').perSide, parseRepTarget('30 sec per side').max], [true, 30]);
eq('minutes', parseRepTarget('1-2 min'), { min: 60, max: 120, unit: 'sec', perSide: false, open: false });
eq('per side is not seconds', parseRepTarget('15 per side').unit, 'reps');
eq('no number', parseRepTarget('to failure').open, true);

console.log('\nClocks');
let c = S.resumeClock(S.newClock(T), T);
eq('right after 20 minutes locked', S.elapsedMs(c, T + 20 * MIN), 20 * MIN);
c = S.startRest(c, 90, T + 20 * MIN);
eq('rest counts down', S.restLeft(c, T + 20 * MIN + 30_000), 60_000);
eq('rest over after a lock', S.restLeft(c, T + 25 * MIN), 0);
let p = S.pauseClock(c, T + 20 * MIN + 30_000);
eq('pause stops both clocks', [S.elapsedMs(p, T + 50 * MIN), S.restLeft(p, T + 50 * MIN)], [20 * MIN + 30_000, 60_000]);
let r = S.resumeClock(p, T + 50 * MIN);
eq('resume continues both', [S.elapsedMs(r, T + 51 * MIN), S.restLeft(r, T + 50 * MIN + 10_000)], [21 * MIN + 30_000, 50_000]);
let t = S.startRest(p, 60, T + 55 * MIN);
eq('a ticked set while paused runs the clock again', [t.status, S.restLeft(t, T + 55 * MIN)], ['active', 60_000]);
eq('forgotten workout stops at the last set', S.elapsedMs(S.stopIfForgotten(c, T + 300 * MIN), T + 300 * MIN), 20 * MIN);
eq('−15 s and +15 s', [S.restLeft(S.adjustRest(c, -15, T + 20 * MIN), T + 20 * MIN), S.restLeft(S.adjustRest(p, 15, T), T)], [75_000, 75_000]);

console.log('\nSets and finishing');
const routine = {
  id: 'r-a', user_id: 'u', title: 'Full Body A', days: ['Thursday'], focus: 'Full Body', created_at: '',
  exercises: [
    { id: 'sq', name: 'Goblet Squat', target_muscle: 'Legs', sets: 3, reps: '10-12' },
    { id: 'pl', name: 'Plank', target_muscle: 'Abs', sets: 3, reps: '30-45 sec' },
  ],
};
let w = S.newWorkout(routine, T);
eq('logId is a uuid', /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(w.logId), true);
eq('nothing done burns nothing', S.workoutCalories(w, 78.5, T), 0);
w.clock = S.resumeClock(w.clock, T);
const tick = (w, ex, n) => ({ ...w, sets: { ...w.sets, [ex]: w.sets[ex].map((s, i) => (i < n ? { ...s, completed: true, weight_kg: ex === 'sq' ? 7.5 : undefined, reps: ex === 'sq' ? 12 : 38 } : s)) } });
w = tick(tick(w, 'sq', 2), 'pl', 1);
eq('2 of 3 sets counts, 1 of 3 does not', S.workoutProgress(w), { doneSets: 3, totalSets: 6, doneExercises: 1, totalExercises: 2 });
w.clock.lastActivityAt = T + 24 * MIN;
const log = S.buildWorkoutLog({ workout: w, userId: 'u', title: 'Full Body A', userWeightKg: 78.5, checkIn: { feeling: 'good', pain: ['pl'] }, now: T + 26 * MIN });
eq('log keeps feeling, pain, seconds and time', [log.duration_minutes, log.ai_analysis.feeling, log.ai_analysis.actual_performance[1].pain, log.ai_analysis.actual_performance[1].unit], [26, 'good', true, 'sec']);
eq('saved two days later keeps its own day', S.buildWorkoutLog({ workout: w, userId: 'u', title: 'x', checkIn: { feeling: null, pain: null }, now: T + 2880 * MIN }).created_at, new Date(T + 24 * MIN).toISOString());
const old = S.parseActiveWorkout(JSON.stringify({ routineId: 'r-a', routine, sessionSets: { sq: [{ set_number: 1, reps: 12, completed: true }] }, elapsedSeconds: 600, status: 'paused', lastSavedAt: T - 3 * 86400_000 }), T);
eq('a workout from the old version, 3 days old, is still there', [old.sets.sq.length, old.sets.pl.length, S.elapsedMs(old.clock, T)], [1, 3, 600_000]);
eq('broken storage is not a crash', S.parseActiveWorkout('{oops', T), null);

console.log('\nRecords');
const at = (iso, extra = {}) => ({ id: iso, user_id: 'u', exercise_type: 'Full Body A', duration_minutes: 26, calories_burned: 200, source: 'manual', created_at: iso, ai_analysis: { routine_id: 'r-a', ...extra } });
eq('6:30 am counts for that day', logDay(at('2026-12-30T22:30:00Z')), '2026-12-31');
eq('stored as manual, still a routine', isRoutineLog(at('2026-12-31T04:00:00Z')), true);
const threeOf = (n) => ({ executed_count: 0, total_exercises: 1, actual_performance: [{ name: 'Goblet Squat', sets: [0, 1, 2].map((i) => ({ set_number: i + 1, reps: 12, completed: i < n })) }] });
eq('older logs are recounted from their sets', workoutCompletion(at('x', threeOf(2))), { doneSets: 2, totalSets: 3, doneExercises: 1, totalExercises: 1, isPartial: false });
const compare = (logs) => Engine.comparePlannedVsActual({ date: '2026-12-31', routines: [routine], logs });
eq('planned workout at 6:30 am is recognised', [compare([at('2026-12-30T22:30:00Z', threeOf(2))]).actual.status, compare([at('2026-12-30T22:30:00Z', threeOf(2))]).difference], ['completed', 'as_planned']);
eq('1 of 3 sets is partial', compare([at('2026-12-31T04:00:00Z', threeOf(1))]).actual.status, 'partial');
eq('a jog is still an alternative', compare([{ ...at('2026-12-31T04:00:00Z'), ai_analysis: null }]).actual.status, 'alternative_activity');

console.log('\nWeights');
const past = (reps, kg, more = {}) => ({ date: '2026-12-31', done: reps.map((x, i) => ({ set_number: i + 1, reps: x, weight_kg: kg, completed: true })), plannedSets: 3, target: '10-12', pain: false, ...more });
const tip = (name, reps, history, owned = [7.5, 9]) => {
  const s = W.suggestNext({ name, reps, history, owned });
  return s && [s.kind, s.weightKg, s.amount];
};
const press = (h, owned) => tip('Dumbbell shoulder press', '10-12', h, owned);
eq('no history, no suggestion', press([]), null);
for (const f of ['easy', 'good', undefined]) eq(`all at the top, felt ${f}: heavier`, press([past([12, 12, 12], 7.5, { feeling: f })]), ['heavier', 9, 10]);
eq('all at the top but hard: once more', press([past([12, 12, 12], 7.5, { feeling: 'hard' })]), ['same', 7.5, 12]);
eq('hard twice at the top: now heavier', press([past([12, 12, 12], 7.5, { feeling: 'hard' }), past([12, 12, 12], 7.5, { feeling: 'hard' })]), ['heavier', 9, 10]);
eq('too hard twice: still the same', press([past([12, 12, 12], 7.5, { feeling: 'too_hard' }), past([12, 12, 12], 7.5)])[0], 'same');
eq('in the range: one more rep', press([past([12, 11, 10], 7.5)]), ['more', 7.5, 11]);
eq('one bad day keeps the weight', press([past([9, 8, 7], 9)]), ['same', 9, 10]);
eq('two bad days: lighter', press([past([9, 8, 7], 9), past([9, 9, 8], 9)]), ['lighter', 7.5, 10]);
eq('a bad day after a lighter weight keeps it', press([past([9, 8, 7], 9), past([9, 8, 8], 7.5)])[0], 'same');
eq('skipped set: same', press([past([12, 12], 7.5)])[0], 'same');
eq('pain beats everything', press([past([12, 12, 12], 9, { pain: true, feeling: 'easy' })]), ['pain', 7.5, 10]);
eq('pain at the lightest: no weight change', press([past([12, 12, 12], 7.5, { pain: true })]), ['pain', 7.5, 10]);
eq('heaviest one owned: more reps', press([past([12, 12, 12], 9)]), ['more', 9, 13]);
eq('only owned weights', press([past([12, 12, 12], 7.5)], [7.5, 15]), ['heavier', 15, 10]);
eq('not asked yet: uses weights seen before', W.suggestNext({ name: 'Goblet Squat', reps: '10-12', history: [past([12, 12, 12], 7.5)], owned: null, logged: [7.5, 9] }).weightKg, 9);
eq('big step is explained', /try your first set/.test(W.suggestNext({ name: 'Goblet Squat', reps: '10-12', history: [past([12, 12, 12], 7.5)], owned: [7.5, 9] }).reason), true);
eq('push-ups: more reps', tip('Push-ups (Blue/Chest position)', '10-15', [past([15, 15, 15], undefined, { target: '10-15' })]), ['more', undefined, 17]);
eq('plank: 5 more seconds', tip('Plank', '30-45 sec', [past([40, 38, 36], undefined, { target: '30-45 sec' })]), ['more', undefined, 41]);
eq('dumbbells in use', ['Goblet Squat', 'Dumbbell shoulder press', 'One-Arm Dumbbell Row', 'Dumbbell bicep curls', 'Plank', 'Dumbbell Front Squat'].map(W.dumbbellsUsed), [1, 2, 1, 2, 0, 2]);
eq('each and total', [W.totalLabel(7.5, 2), W.totalLabel(7.5, 1)], ['7.5 kg each · 15 kg total', null]);
eq('last time label', W.lastTimeLabel(past([38], undefined, { target: '30-45 sec' }), 'Plank', '30-45 sec'), '38 sec');

console.log('\nSaving');
const U = '00000000-0000-4000-8000-000000000001';
const signIn = () => {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: U, exp, role: 'authenticated' })}.x`;
  document.cookie = `sb-fake-auth-token=base64-${b64({ access_token: token, refresh_token: 'r', expires_at: exp, expires_in: 3600, token_type: 'bearer', user: { id: U } })}`;
};
const warn = console.warn;
console.warn = console.error = () => {};
const workoutLog = (id) => ({ ...log, id, user_id: U });
const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333', '44444444-4444-4444-8444-444444444444'];

signIn();
eq('online: saved', [(await DataService.saveExerciseLog(workoutLog(ids[0]))).status, server.logs.size, O.getWaiting(U).length], ['saved', 1, 0]);
eq('routine is stored as manual', server.logs.get(ids[0]).source, 'manual');
await DataService.saveExerciseLog(workoutLog(ids[0]));
eq('saving twice makes one', server.logs.size, 1);
await DataService.getExerciseLogs(U);

server.mode = 'offline';
let res = await DataService.saveExerciseLog(workoutLog(ids[1]));
eq('offline: says it waits', [res.status, res.reason, server.logs.size], ['waiting', 'offline', 1]);
eq('offline: still in the lists, with the older ones', (await DataService.getExerciseLogs(U)).map((l) => [l.id === ids[1], Boolean(l.waiting_upload)]).sort(), [[false, false], [true, true]]);
eq('offline: upload keeps it', (await DataService.uploadWaiting(U)).left, 1);
server.mode = 'ok';
eq('online again: shown once more before upload', (await DataService.getExerciseLogs(U)).length, 2);
eq('online again: uploaded', [await DataService.uploadWaiting(U), server.logs.size, O.getWaiting(U).length], [{ sent: 1, left: 0 }, 2, 0]);

server.mode = 'signedout';
res = await DataService.saveExerciseLog(workoutLog(ids[2]));
eq('login expired: waits and says why', [res.status, res.reason], ['waiting', 'signin']);
server.mode = 'reject';
eq('rejected: kept', [(await DataService.uploadWaiting(U)).reason, O.getWaiting(U).length], ['error', 1]);
eq('deleting one that was never sent', [await DataService.deleteExerciseLog(ids[2], U), O.getWaiting(U).length], [true, 0]);

server.mode = 'lost-answer';
const began = Date.now();
res = await DataService.saveExerciseLog(workoutLog(ids[3]));
eq('no answer: stops after 10 seconds', [res.reason, Date.now() - began < 11_500], ['timeout', true]);
server.mode = 'ok';
eq('it had arrived: shown once, no longer waiting', [(await DataService.getExerciseLogs(U)).filter((l) => l.id === ids[3]).length, O.getWaiting(U).length], [1, 0]);

// The feeling is asked after the session is saved, and added to the same workout.
const plain = { ...workoutLog(ids[2]), ai_analysis: { ...log.ai_analysis, feeling: undefined, pain: undefined, actual_performance: log.ai_analysis.actual_performance.map((x) => ({ ...x, pain: undefined })) } };
const answer = S.addCheckIn((await DataService.saveExerciseLog(plain)).log, { feeling: 'hard', pain: ['pl'] });
eq('the answer goes with the right exercise', [answer.ai_analysis.feeling, answer.ai_analysis.pain, answer.ai_analysis.actual_performance.map((x) => Boolean(x.pain))], ['hard', true, [false, true]]);
const before = server.logs.size;
server.mode = 'offline';
eq('answer given offline waits', (await DataService.saveExerciseLog(answer)).status, 'waiting');
server.mode = 'ok';
const shown = (await DataService.getExerciseLogs(U)).filter((l) => l.id === ids[2]);
eq('the older copy in the account does not replace it', [shown.length, shown[0].ai_analysis.feeling, O.getWaiting(U).length], [1, 'hard', 1]);
await DataService.uploadWaiting(U);
eq('answer uploaded into the same workout', [server.logs.get(ids[2]).ai_analysis.feeling, server.logs.size, O.getWaiting(U).length], ['hard', before, 0]);

localStorage.full = true;
server.mode = 'offline';
eq('phone full and offline: refuses instead of losing it', await DataService.saveExerciseLog(workoutLog('55555555-5555-4555-8555-555555555555')).then(() => 'saved', (e) => e.reason), 'offline');
localStorage.full = false;

console.log('\nRoutines and plan');
const why = (work) => work.then(() => 'done', (e) => e.reason);
server.mode = 'ok';
await DataService.saveWorkoutRoutine({ ...routine, user_id: U }, U);
eq('routines load', [(await DataService.getWorkoutRoutines(U)).length, DataService.isShowingSavedRoutines()], [1, false]);
server.mode = 'offline';
eq('offline: the saved copy, marked', [(await DataService.getWorkoutRoutines(U)).length, DataService.isShowingSavedRoutines()], [1, true]);
eq('offline delete fails and removes nothing', [await why(DataService.deleteWorkoutRoutine('r-a', U)), (await DataService.getWorkoutRoutines(U)).length], ['offline', 1]);
eq('offline save, copy and log delete fail', [await why(DataService.saveWorkoutRoutine(routine, U)), await why(DataService.duplicateWorkoutRoutine('r-a', U)), await why(DataService.deleteExerciseLog(ids[0], U))], ['offline', 'offline', 'offline']);
server.mode = 'ok';
server.profile = { id: U, goal: 'lose_weight', activity_level: 'lightly_active', target_weight_kg: 70, weight_kg: 78.5 };
server.writes = [];
await DataService.updateProfile(U, { weight_kg: 78 });
eq('only the changed field is sent', Object.keys(server.writes[0].body).sort(), ['updated_at', 'weight_kg']);
eq('the plan made elsewhere is untouched', [server.profile.goal, server.profile.target_weight_kg, server.profile.weight_kg], ['lose_weight', 70, 78]);
server.goals = { id: 'g1', calorie_target: 1948, target_weight_kg: 70 };
await DataService.updateGoals(U, { calorie_target: 1900 });
eq('targets: only what changed', [server.goals.calorie_target, server.goals.target_weight_kg], [1900, 70]);
document.cookie = '';
console.warn = warn;

console.log(failed ? `\n${failed} FAILED` : '\nAll workout checks passed');
process.exit(failed ? 1 : 0);
