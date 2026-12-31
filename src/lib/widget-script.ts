/**
 * The iPhone widget: a script for the free Scriptable app (web apps can't make
 * widgets). On the home screen it shows the day; tapped, it opens the camera.
 * The user copies it from Profile → iPhone widget with their own key inside.
 *
 * Written with String.raw, so the script must not contain backticks or "${".
 */
const SCRIPT = String.raw`// Nuvia widget
// Keep this script private: the key below adds meals to your account.
const SITE = "__SITE__";
const KEY = "__KEY__";

const fm = FileManager.local();
const dir = fm.joinPath(fm.documentsDirectory(), "nuvia-widget");
if (!fm.fileExists(dir)) fm.createDirectory(dir, true);
const stateFile = fm.joinPath(dir, "state.json");
const photoFile = (id) => fm.joinPath(dir, id + ".json");
const tz = -new Date().getTimezoneOffset();

function readState() {
  let state = { photos: [] };
  try {
    state = Object.assign(state, JSON.parse(fm.readString(stateFile)));
  } catch (e) {}
  // The files are the truth: a photo missing from the list is sent (again).
  for (const name of fm.listContents(dir)) {
    const id = name.replace(/\.json$/, "");
    if (name !== "state.json" && !state.photos.some((p) => p.id === id)) state.photos.push({ id: id, status: "waiting" });
  }
  return state;
}
function writeState(state) {
  fm.writeString(stateFile, JSON.stringify(state));
}
function forget(state, photo) {
  state.photos = state.photos.filter((p) => p.id !== photo.id);
  if (fm.fileExists(photoFile(photo.id))) fm.remove(photoFile(photo.id));
}
function today() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, "0");
  return d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate());
}
const number = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ",");
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// ---- Talking to Nuvia ----------------------------------------------------
// Returns { status, data }. Status 0 means there was no answer.
async function call(path, body) {
  const req = new Request(SITE + path);
  req.headers = { Authorization: "Bearer " + KEY, "Content-Type": "application/json" };
  req.timeoutInterval = body ? 40 : 15;
  if (body) {
    req.method = "POST";
    req.body = body;
  }
  try {
    const text = await req.loadString();
    const status = req.response.statusCode;
    let data = {};
    try {
      data = JSON.parse(text);
    } catch (e) {}
    return { status: status, data: data };
  } catch (e) {
    return { status: 0, data: {} };
  }
}

// A photo stays on the phone until Nuvia says the meal is logged.
async function sendWaiting(state) {
  for (const photo of state.photos.filter((p) => p.status === "waiting")) {
    if (!fm.fileExists(photoFile(photo.id))) {
      forget(state, photo);
      continue;
    }
    const res = await call("/api/widget/meal", fm.readString(photoFile(photo.id)));
    state.disconnected = res.status === 401;
    state.offline = res.status === 0;
    if (res.status === 200) {
      photo.status = "sent";
    } else if (res.status === 400 || res.status === 413) {
      photo.status = "failed";
      photo.error = res.data.error || "The photo is too big to send.";
    }
    writeState(state);
    if (res.status === 0 || res.status === 401) break;
  }
}

async function update(state) {
  const sent = state.photos.filter((p) => p.status === "sent");
  const photo = sent[0];
  const res = await call("/api/widget?tz=" + tz + (photo ? "&photo=" + photo.id : ""));
  state.offline = res.status !== 200 && res.status !== 401;
  state.disconnected = res.status === 401;
  if (res.status === 200) {
    state.day = res.data.day;
    state.dayAt = Date.now();
    const news = photo && res.data.photo;
    if (news && news.status === "done") {
      state.last = Object.assign({ at: Date.now() }, news.meal);
      forget(state, photo);
    } else if (news && news.status === "failed") {
      photo.status = "failed";
      photo.error = news.error || "Nuvia couldn't work out that photo.";
    } else if (news && news.status === "unknown") {
      photo.status = "waiting";
    }
  }
  writeState(state);
}

// ---- What to show ----------------------------------------------------------
function view(state) {
  const day = state.day && state.day.date === today() ? state.day : null;
  const left = day && day.target ? day.target - day.eaten : null;
  const has = (status) => state.photos.some((p) => p.status === status);
  const v = {
    big: left === null ? "–" : number(Math.abs(left)),
    label: left !== null && left < 0 ? "kcal over" : "kcal left",
    part: day && day.target ? Math.min(1, day.eaten / day.target) : 0,
    day: day,
    note: null,
  };
  if (state.offline && day) {
    const t = new Date(state.dayAt);
    v.label += " at " + t.getHours() + ":" + String(t.getMinutes()).padStart(2, "0");
  }
  if (state.disconnected) v.note = "Open Nuvia to connect the widget again.";
  else if (has("sent")) v.note = "Working out your meal…";
  else if (has("waiting")) v.note = state.offline ? "No internet. Photo kept, not counted yet." : "Photo kept, not counted yet.";
  else if (has("failed")) v.note = "That photo didn't work. Tap to try again.";
  else if (day && !day.target) v.note = "Open Nuvia to set your daily target.";
  else if (!day && state.offline) v.note = "No internet. Tap to take a photo anyway.";
  else if (state.last && Date.now() - state.last.at < 20 * 60000)
    v.note = capital(state.last.type) + ": " + state.last.name + "\n~" + number(state.last.calories) + " kcal added";
  return v;
}

// ---- Drawing ---------------------------------------------------------------
const color = (light, dark) => Color.dynamic(new Color(light), new Color(dark));
const CARD = color("#ffffff", "#1f232d");
const FG = color("#252938", "#f3f4f8");
const MUTED = color("#59627a", "#a6aec0");
const TRACK = color("#e1e6ef", "#363c4a");
const EATEN = color("#f2a69a", "#e79a8e");
const PROTEIN = color("#8bb9f9", "#84b0ee");
const ACCENT = new Color("#8bb9f9");
const ON_ACCENT = new Color("#1b2233");

function text(parent, value, font, tint, lines) {
  const t = parent.addText(value);
  t.font = font;
  t.textColor = tint;
  t.lineLimit = lines || 1;
  t.minimumScaleFactor = 0.7;
  return t;
}
function camera(parent, size, tint) {
  const img = parent.addImage(SFSymbol.named("camera.fill").image);
  img.imageSize = new Size(size * 1.25, size);
  img.tintColor = tint;
}
function bar(parent, width, part, tint) {
  const track = parent.addStack();
  track.size = new Size(width, 7);
  track.backgroundColor = TRACK;
  track.cornerRadius = 3.5;
  track.layoutHorizontally();
  if (part > 0) {
    const fill = track.addStack();
    fill.size = new Size(Math.max(7, width * part), 7);
    fill.backgroundColor = tint;
    fill.cornerRadius = 3.5;
  }
  track.addSpacer();
}
function snapButton(parent, width, height, tall) {
  const b = parent.addStack();
  b.size = new Size(width, height);
  b.backgroundColor = ACCENT;
  b.cornerRadius = 12;
  b.centerAlignContent();
  if (tall) b.layoutVertically();
  b.addSpacer();
  if (tall) {
    const row = b.addStack();
    row.addSpacer();
    camera(row, 26, ON_ACCENT);
    row.addSpacer();
    b.addSpacer(6);
    const row2 = b.addStack();
    row2.addSpacer();
    text(row2, "Snap meal", Font.boldSystemFont(13), ON_ACCENT);
    row2.addSpacer();
  } else {
    camera(b, 14, ON_ACCENT);
    b.addSpacer(6);
    text(b, "Snap meal", Font.boldSystemFont(13), ON_ACCENT);
  }
  b.addSpacer();
}

function drawSmall(w, v) {
  w.setPadding(14, 14, 14, 14);
  text(w, v.big, Font.boldSystemFont(32), FG);
  text(w, v.label, Font.systemFont(13), MUTED);
  w.addSpacer(8);
  bar(w, 124, v.part, EATEN);
  w.addSpacer();
  if (v.note) text(w, v.note, Font.semiboldSystemFont(12), FG, 3);
  else snapButton(w, 124, 36);
}

function drawMedium(w, v) {
  w.setPadding(14, 16, 14, 14);
  const row = w.addStack();
  row.centerAlignContent();
  const info = row.addStack();
  info.layoutVertically();
  text(info, v.big, Font.boldSystemFont(32), FG);
  text(info, v.label, Font.systemFont(13), MUTED);
  info.addSpacer(8);
  if (v.note) {
    text(info, v.note, Font.semiboldSystemFont(13), FG, 3);
  } else {
    const line = (name, have, goal, unit, tint) => {
      const words = info.addStack();
      words.size = new Size(170, 0);
      text(words, name, Font.systemFont(12), FG);
      words.addSpacer();
      text(words, number(have) + (goal ? " / " + number(goal) : "") + unit, Font.boldSystemFont(12), FG);
      info.addSpacer(3);
      bar(info, 170, goal ? Math.min(1, have / goal) : 0, tint);
    };
    line("Eaten", v.day ? v.day.eaten : 0, v.day && v.day.target, "", EATEN);
    info.addSpacer(6);
    line("Protein", v.day ? v.day.protein : 0, v.day && v.day.proteinTarget, " g", PROTEIN);
  }
  row.addSpacer();
  snapButton(row, 96, 122, true);
}

function drawLockScreen(w, v, round) {
  w.addAccessoryWidgetBackground = true;
  const white = Color.white();
  if (round) {
    const a = w.addStack();
    a.addSpacer();
    camera(a, 15, white);
    a.addSpacer();
    w.addSpacer(2);
    const b = w.addStack();
    b.addSpacer();
    text(b, v.big, Font.boldSystemFont(13), white);
    b.addSpacer();
    return;
  }
  w.setPadding(4, 8, 4, 8);
  const row = w.addStack();
  row.centerAlignContent();
  const words = row.addStack();
  words.layoutVertically();
  text(words, v.big + " " + v.label, Font.boldSystemFont(14), white);
  const protein = v.day && v.day.proteinTarget ? number(v.day.protein) + " of " + v.day.proteinTarget + " g protein" : "Snap meal";
  text(words, v.note ? v.note.split("\n")[0] : protein, Font.systemFont(12), white, 2);
  row.addSpacer();
  camera(row, 17, white);
}

function draw(state, family) {
  const v = view(state);
  const w = new ListWidget();
  w.backgroundColor = CARD;
  // Tapping runs this script in the app, which opens the camera.
  w.url = URLScheme.forRunningScript();
  if (family === "accessoryCircular") drawLockScreen(w, v, true);
  else if (family === "accessoryRectangular") drawLockScreen(w, v, false);
  else if (family === "medium" || family === "large" || family === "extraLarge") drawMedium(w, v);
  else drawSmall(w, v);
  const busy = state.photos.some((p) => p.status === "sent" || p.status === "waiting");
  w.refreshAfterDate = new Date(Date.now() + (busy ? 2 : 15) * 60000);
  return w;
}

// ---- Taking a photo --------------------------------------------------------
function shrink(image, longest) {
  const scale = Math.min(1, longest / Math.max(image.size.width, image.size.height));
  const size = new Size(Math.round(image.size.width * scale), Math.round(image.size.height * scale));
  const c = new DrawContext();
  c.size = size;
  c.opaque = true;
  c.respectScreenScale = false;
  c.drawImageInRect(image, new Rect(0, 0, size.width, size.height));
  return Data.fromJPEG(c.getImage()).toBase64String();
}

async function say(title, message) {
  const a = new Alert();
  a.title = title;
  a.message = message;
  a.addAction("OK");
  await a.presentAlert();
}

async function takePhoto(state) {
  let image = null;
  try {
    image = await Photos.fromCamera();
  } catch (e) {
    if (!/cancel/i.test(String(e))) {
      await say("The camera didn't open", "Allow the camera for Scriptable in iPhone Settings, then try again.");
    }
  }
  if (!image) return false;
  const id = UUID.string().toLowerCase();
  const body = { id: id, image: shrink(image, 1152), thumb: shrink(image, 420), takenAt: new Date().toISOString(), tz: tz };
  fm.writeString(photoFile(id), JSON.stringify(body));
  state.photos.push({ id: id, status: "waiting" });
  writeState(state);
  return true;
}

async function openCamera() {
  const state = readState();
  const failed = state.photos.filter((p) => p.status === "failed");
  let ready = false;
  if (failed.length > 0) {
    const a = new Alert();
    a.title = "Your last photo isn't logged";
    a.message = failed[0].error + " A new photo replaces it.";
    a.addAction("Take a new photo");
    a.addAction("Try the same photo again");
    a.addCancelAction("Not now");
    const choice = await a.presentAlert();
    if (choice === -1) return;
    if (choice === 1) {
      failed.forEach((p) => (p.status = "waiting"));
      writeState(state);
      ready = true;
    }
  }
  if (!ready) {
    if (!(await takePhoto(state))) return;
    failed.forEach((p) => forget(state, p));
    writeState(state);
  }

  // One screen that follows the photo. It can be closed at any time.
  const table = new UITable();
  const show = (title, detail) => {
    table.removeAllRows();
    const row = new UITableRow();
    row.height = 120;
    const cell = row.addText(title, detail);
    cell.titleFont = Font.boldSystemFont(20);
    cell.subtitleFont = Font.systemFont(15);
    table.addRow(row);
    table.reload();
  };
  let closed = false;
  show("Sending your photo…", "Keep this open for a moment.");
  table.present(false).then(() => (closed = true));

  await sendWaiting(state);
  const until = Date.now() + 75000;
  while (state.photos.some((p) => p.status === "sent") && !closed && Date.now() < until) {
    show("Photo sent", "Nuvia is working out your meal. You can put your phone away.");
    await new Promise((done) => Timer.schedule(3000, false, done));
    await update(state);
    if (state.disconnected) break;
  }
  if (closed) return;

  const v = view(state);
  if (state.disconnected) show("Widget not connected", "Your photo is kept. Open Nuvia, go to Profile, then iPhone widget, and copy the widget again.");
  else if (state.photos.some((p) => p.status === "failed")) show("Not logged", state.photos.find((p) => p.status === "failed").error + " Tap the widget to try again.");
  else if (state.photos.some((p) => p.status === "waiting")) show("Photo kept on this phone", "Nuvia couldn't be reached. The widget sends it when there's internet.");
  else if (state.photos.length > 0) show("Still working on it", "Your meal will show on the widget soon.");
  else if (state.last) show(capital(state.last.type) + ": " + state.last.name, "About " + number(state.last.calories) + " kcal added. " + v.big + " " + v.label + " today.");
}

if (config.runsInWidget || config.runsInAccessoryWidget) {
  const state = readState();
  await sendWaiting(state);
  await update(state);
  Script.setWidget(draw(state, config.widgetFamily));
} else {
  await openCamera();
}
Script.complete();
`;

export function buildWidgetScript({ site, key }: { site: string; key: string }): string {
  return SCRIPT.replace('__SITE__', site).replace('__KEY__', key);
}
