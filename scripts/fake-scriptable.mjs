/** Just enough of the Scriptable iPhone app to run the Nuvia widget in Node. */
export function fakePhone({ fetchImpl = fetch } = {}) {
  const files = new Map();
  const phone = { files, camera: 'photo', alertChoice: 0, screens: [], alerts: [], widget: null, online: true, onTimer: () => {} };
  class Node_ {
    constructor(kind) {
      this.kind = kind;
      this.children = [];
    }
    addText(t) { const n = new Node_('text'); n.text = t; this.children.push(n); return n; }
    addImage() { const n = new Node_('image'); this.children.push(n); return n; }
    addStack() { const n = new Node_('stack'); this.children.push(n); return n; }
    addSpacer() {}
    setPadding() {}
    layoutHorizontally() {}
    layoutVertically() {}
    centerAlignContent() {}
    words() { return this.children.flatMap((c) => (c.kind === 'text' ? [c.text] : c.words())); }
  }
  const font = () => ({});
  const Color = Object.assign(class {}, { dynamic: () => ({}), white: () => ({}) });
  const scope = {
    FileManager: {
      local: () => ({
        joinPath: (a, b) => `${a}/${b}`,
        documentsDirectory: () => 'docs',
        fileExists: (p) => p === 'docs/nuvia-widget' || files.has(p),
        createDirectory() {},
        readString: (p) => { if (!files.has(p)) throw new Error('no file'); return files.get(p); },
        writeString: (p, s) => files.set(p, s),
        remove: (p) => files.delete(p),
        listContents: (d) => [...files.keys()].filter((k) => k.startsWith(`${d}/`)).map((k) => k.slice(d.length + 1)),
      }),
    },
    Request: class {
      constructor(url) { this.url = url; }
      async loadString() {
        if (!phone.online) throw new Error('offline');
        const res = await fetchImpl(this.url, { method: this.method || 'GET', headers: this.headers, body: this.body });
        this.response = { statusCode: res.status };
        return res.text();
      }
    },
    Photos: { fromCamera: async () => { if (phone.camera === 'cancel') throw new Error('User cancelled'); if (phone.camera === 'denied') throw new Error('No access'); return { size: { width: 3024, height: 4032 }, photo: phone.camera }; } },
    DrawContext: class { drawImageInRect(i) { this.image = i; } getImage() { return { ...this.image, size: this.size }; } },
    Data: { fromJPEG: (i) => ({ toBase64String: () => phone.base64 || Buffer.from(`${i.photo} ${i.size.width}x${i.size.height}`).toString('base64') }) },
    Size: class { constructor(w, h) { this.width = w; this.height = h; } },
    Rect: class {},
    UUID: { string: () => crypto.randomUUID().toUpperCase() },
    Alert: class { constructor() { phone.alerts.push(this); } addAction() {} addCancelAction() {} async presentAlert() { return phone.alertChoice; } },
    UITable: class { removeAllRows() {} addRow(r) { phone.screens.push(r.words); } reload() {} present() { return new Promise(() => {}); } },
    UITableRow: class { addText(a, b) { this.words = `${a} | ${b}`; return {}; } },
    Timer: { schedule: (ms, repeats, done) => { phone.onTimer(); setTimeout(done, phone.timerMs ?? 0); } },
    ListWidget: class extends Node_ { constructor() { super('widget'); } },
    Color,
    Font: { boldSystemFont: font, systemFont: font, semiboldSystemFont: font },
    SFSymbol: { named: () => ({ image: {} }) },
    URLScheme: { forRunningScript: () => 'scriptable:///run/Nuvia' },
  };
  const run = async (script, config) => {
    const Script = { setWidget: (w) => (phone.widget = w), complete: () => (phone.completed = true) };
    phone.completed = false;
    const names = Object.keys(scope);
    const AsyncFunction = (async () => {}).constructor;
    await new AsyncFunction(...names, 'config', 'Script', script)(...names.map((n) => scope[n]), config, Script);
    return phone.widget?.words() ?? [];
  };
  phone.tap = async (script) => { phone.screens = []; phone.alerts = []; await run(script, { runsInApp: true }); return phone.screens; };
  phone.show = (script, family = 'small') => run(script, { runsInWidget: true, widgetFamily: family });
  phone.photos = () => [...files.keys()].filter((k) => k.endsWith('.json') && !k.endsWith('state.json')).length;
  return phone;
}
