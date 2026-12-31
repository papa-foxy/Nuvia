/**
 * iPhone widget: its key, the day's numbers, saving a photographed meal, and the script itself.
 * Run: node --no-warnings --import ./scripts/ts-loader.mjs scripts/test-widget.mjs
 */
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only';
process.env.TZ = 'Asia/Kuala_Lumpur';
const { createWidgetKey, userIdFromWidgetKey } = await import('../src/lib/widget-key.ts');
const { createHealthSyncToken, verifyHealthSyncToken } = await import('../src/lib/health-sync-token.ts');
const { localDay, readOffset, saveWidgetMeal, widgetDay } = await import('../src/lib/server/widget.ts');
const { buildWidgetScript } = await import('../src/lib/widget-script.ts');
const { fakePhone } = await import('./fake-scriptable.mjs');

let failed = 0;
const eq = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `\n       got  ${JSON.stringify(got)}\n       want ${JSON.stringify(want)}`}`);
};
const U = '00000000-0000-4000-8000-000000000001';
const key = createWidgetKey(U);
const asked = (k) => userIdFromWidgetKey(new Request('https://x.test', { headers: { Authorization: `Bearer ${k}` } }));

console.log('Key');
eq('works for its own user', asked(key), U);
eq('changed key refused', asked(key.replace('000001.', '000002.')), null);
eq('no key refused', [asked(''), userIdFromWidgetKey(new Request('https://x.test'))], [null, null]);
eq('widget and Health Sync keys are not interchangeable', [asked(createHealthSyncToken(U)), verifyHealthSyncToken(key)], [null, null]);

console.log('\nDay');
eq('6:30 am in Malaysia is that day', (({ date, startIso, mealType, label }) => [date, startIso, mealType, label])(localDay(new Date('2026-12-30T22:30:00Z'), 480)), ['2026-12-31', '2026-12-30T16:00:00.000Z', 'breakfast', 'Thu 6:30am']);
eq('lunch, dinner, late night', ['05:00', '11:30', '16:30'].map((t) => localDay(new Date(`2026-12-31T${t}:00Z`), 480).mealType), ['lunch', 'dinner', 'snack']);
eq('missing or silly offset means Malaysia', [readOffset(null), readOffset('x'), readOffset('9999'), readOffset('0'), readOffset('-300')], [480, 480, 480, 0, -300]);

/* A pretend database. */
function fakeDb(meals = []) {
  const db = { meals, meal_items: [], daily_summaries: [], goals: [{ user_id: U, calorie_target: 1899, protein_target: 155 }] };
  db.from = (t) => {
    let rows = db[t];
    let inserted = null;
    const q = {
      select: () => q, order: () => q, limit: () => q,
      eq: (c, v) => ((rows = rows.filter((r) => r[c] === v)), q),
      gte: (c, v) => ((rows = rows.filter((r) => Date.parse(r[c]) >= Date.parse(v))), q),
      lt: (c, v) => ((rows = rows.filter((r) => Date.parse(r[c]) < Date.parse(v))), q),
      upsert: (row, o) => { const had = o?.ignoreDuplicates && db[t].some((r) => r.id === row.id); if (!had) db[t].push(row); inserted = had ? [] : [row]; return q; },
      insert: (list) => { db[t].push(...list); inserted = list; return q; },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (f) => f({ data: inserted ?? rows, error: null }),
    };
    return q;
  };
  return db;
}
const at = new Date('2026-12-31T04:30:00Z'); // 12:30 in Malaysia
const db = fakeDb([
  { id: 'a', user_id: U, meal_time: '2026-12-31T00:00:00Z', calories: 820, protein_g: 48 },
  { id: 'b', user_id: U, meal_time: '2026-12-30T15:00:00Z', calories: 999, protein_g: 9 }, // yesterday, 11 pm
  { id: 'c', user_id: 'someone', meal_time: '2026-12-31T00:00:00Z', calories: 500, protein_g: 5 },
]);
eq('only your meals, only today', await widgetDay(db, U, 480, at), { date: '2026-12-31', eaten: 820, protein: 48, target: 1899, proteinTarget: 155 });
const result = { meal_name: 'Chicken rice', meal_type: 'dinner', foods: [{ name: 'Rice', estimated_quantity: 200, unit: 'g', calories: 260, protein_g: 5, carbs_g: 58, fat_g: 1, confidence: 'high' }, { name: 'Chicken', estimated_quantity: 'some', calories: 340, protein_g: 23, carbs_g: 0, fat_g: 20 }], total: { calories: 600, protein_g: 28.04, carbs_g: 58, fat_g: 21 }, confidence: 'medium', assumptions: [] };
const save = (r = result) => saveWidgetMeal(db, { id: 'photo-1', userId: U, takenAt: at, offsetMinutes: 480, thumb: 'data:image/jpeg;base64,AA', result: r });
eq('meal type comes from the time', await save(), { name: 'Chicken rice', type: 'lunch', calories: 600 });
await save();
eq('the same photo twice is one meal', [db.meals.filter((m) => m.id === 'photo-1').length, db.meal_items.length, db.meal_items[1].estimated_quantity], [1, 2, null]);
eq('today counts it', [(await widgetDay(db, U, 480, at)).eaten, db.daily_summaries[0].calories_consumed], [1420, 1420]);
eq('no food: refused, nothing saved', [await save({ ...result, foods: [], total: {} }).catch((e) => e.message), db.meals.length], ['Nuvia couldn’t see any food in that photo.', 4]);

console.log('\nWidget');
const script = buildWidgetScript({ site: 'https://nuvia.test', key });
eq('key and address filled in', [script.includes(key), script.includes('https://nuvia.test'), /__(SITE|KEY)__/.test(script)], [true, true, false]);
const local = new Date();
const today = localDay(local, 480).date;
const srv = { eaten: 820, mode: 'ok', jobs: new Map(), posts: 0, polls: 0 };
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status });
const phone = fakePhone({
  fetchImpl: async (url, init) => {
    if (srv.mode === 'refused' || init.headers.Authorization !== `Bearer ${key}`) return reply({}, 401);
    if (srv.mode === 'down') return new Response('<html>', { status: 502 });
    if (init.method === 'POST') {
      srv.posts++;
      srv.body = JSON.parse(init.body);
      srv.jobs.set(srv.body.id, 'pending');
      return reply({ ok: true });
    }
    const id = new URL(url).searchParams.get('photo');
    let photo = null;
    if (id) {
      srv.polls++;
      if (srv.jobs.get(id) === 'pending' && srv.polls >= 2 && srv.mode !== 'slow') {
        srv.jobs.set(id, srv.mode === 'nofood' ? 'failed' : 'done');
        if (srv.mode !== 'nofood') srv.eaten += 600;
      }
      const status = srv.jobs.get(id) ?? 'unknown';
      photo = { status, error: status === 'failed' ? 'No food in that photo.' : null, meal: status === 'done' ? { name: 'Chicken rice', type: 'lunch', calories: 600 } : null };
    }
    return reply({ day: { date: today, eaten: srv.eaten, protein: 48, target: 1899, proteinTarget: 155 }, photo });
  },
});
const reset = (mode) => Object.assign(srv, { mode, polls: 0 });
eq('small', await phone.show(script), ['1,079', 'kcal left', 'Snap meal']);
eq('medium', await phone.show(script, 'medium'), ['1,079', 'kcal left', 'Eaten', '820 / 1,899', 'Protein', '48 / 155 g', 'Snap meal']);
eq('lock screen', [await phone.show(script, 'accessoryCircular'), await phone.show(script, 'accessoryRectangular')], [['1,079'], ['1,079 kcal left', '48 of 155 g protein']]);
let seen = await phone.tap(script);
eq('photo to calories', [seen[0], seen.at(-1)], ['Sending your photo… | Keep this open for a moment.', 'Lunch: Chicken rice | About 600 kcal added. 479 kcal left today.']);
eq('photo made smaller before sending', [atob(srv.body.image), atob(srv.body.thumb), srv.body.tz, /^[0-9a-f-]{36}$/.test(srv.body.id)], ['photo 864x1152', 'photo 315x420', 480, true]);
eq('widget shows it, phone copy gone', [await phone.show(script), phone.photos()], [['479', 'kcal left', 'Lunch: Chicken rice\n~600 kcal added'], 0]);

phone.camera = 'cancel';
eq('cancelled camera: nothing happens', [(await phone.tap(script)).length, phone.alerts.length, phone.photos()], [0, 0, 0]);
phone.camera = 'denied';
await phone.tap(script);
eq('camera not allowed: says what to do', [phone.alerts[0].title, phone.completed], ["The camera didn't open", true]);
phone.camera = 'photo';

phone.online = false;
seen = await phone.tap(script);
eq('offline: photo kept', [seen.at(-1).split(' | ')[0], phone.photos()], ['Photo kept on this phone', 1]);
let small = await phone.show(script);
eq('offline: says so, with the time of the numbers', [small[0], /^kcal left at \d+:\d\d$/.test(small[1]), small[2]], ['479', true, 'No internet. Photo kept, not counted yet.']);
phone.online = true;
reset('down');
await phone.show(script);
eq('server down: still kept', phone.photos(), 1);
reset('ok');
const posts = srv.posts;
eq('back online: the widget sends it by itself', [(await phone.show(script))[2], srv.posts - posts], ['Working out your meal…', 1]);
eq('then it is over target', [await phone.show(script), phone.photos()], [['121', 'kcal over', 'Lunch: Chicken rice\n~600 kcal added'], 0]);

reset('nofood');
seen = await phone.tap(script);
eq('no food: not logged', [seen.at(-1), phone.photos()], ['Not logged | No food in that photo. Tap the widget to try again.', 1]);
eq('no food: on the widget', (await phone.show(script))[2], "That photo didn't work. Tap to try again.");
reset('ok');
phone.alertChoice = -1;
await phone.tap(script);
eq('"Not now" keeps it', phone.photos(), 1);
phone.alertChoice = 1;
const eaten = srv.eaten;
await phone.tap(script);
eq('same photo again works', [srv.eaten - eaten, phone.photos()], [600, 0]);

reset('refused');
phone.alertChoice = 0;
seen = await phone.tap(script);
eq('key no longer valid: photo kept, says what to do', [seen.at(-1).split(' | ')[0], phone.photos(), (await phone.show(script))[2]], ['Widget not connected', 1, 'Open Nuvia to connect the widget again.']);
reset('ok');
phone.files.delete('docs/nuvia-widget/state.json');
await phone.show(script);
await phone.show(script);
eq('list lost: the photo is found and logged', phone.photos(), 0);

console.log(failed ? `\n${failed} FAILED` : '\nAll widget checks passed');
process.exit(failed ? 1 : 0);
