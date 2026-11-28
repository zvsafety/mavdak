/* אפליקציית מבדק בטיחות – לוגיקה. עברית מלאה, עבודה ללא רשת, שמירה אוטומטית אחרי כל פעולה. */
(() => {
'use strict';
const $ = (sel, el = document) => el.querySelector(sel);
const h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
};
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fmtDate = iso => iso ? iso.split('-').reverse().join('/') : '';
const PRIO = { '0': { n: '0', t: 'סכנת חיים', ico: '⛔' }, '1': { n: '1', t: 'מיידי', ico: '⚠' }, '2': { n: '2', t: 'תוכנית עבודה', ico: '🔧' }, 'att': { n: 'לב', t: 'לתשומת לב', ico: 'ℹ' } };
const PRIO_ORDER = ['0', '1', '2', 'att'];
const PRIO_TITLE = { '0': 'קדימות 0', '1': 'קדימות 1', '2': 'קדימות 2', 'att': 'לתשומת לב' };

/* ---------- אחסון מקומי ---------- */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('mavdak', 2);
      r.onupgradeneeded = () => { const d = r.result; ['inspections', 'photos', 'institutions', 'fire'].forEach(s => { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' }); }); };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  tx(store, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, mode); const s = t.objectStore(store); const out = fn(s);
      t.oncomplete = () => res(out && out.result !== undefined ? out.result : out); t.onerror = () => rej(t.error);
    });
  },
  put: (s, v) => DB.tx(s, 'readwrite', st => st.put(v)),
  get: (s, id) => DB.tx(s, 'readonly', st => st.get(id)),
  del: (s, id) => DB.tx(s, 'readwrite', st => st.delete(id)),
  all: s => DB.tx(s, 'readonly', st => st.getAll())
};
const SETTINGS_KEY = 'mavdak.settings';
const defaultSettings = () => ({ consultant: { name: '', license: '', business: '', phone: '', email: '', logo: null, stamp: null },
  fontSize: 0, font: 'heebo', mode: 'auto', extras: {}, customClauses: [], intros: {}, attentionItems: null, onboarded: false });
let settings = defaultSettings();
try { settings = Object.assign(defaultSettings(), JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); } catch (e) {}
const saveSettings = () => { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) {} applyPrefs(); };
const FONTS = { heebo: "'Heebo', 'Segoe UI', Arial, sans-serif", assistant: "'Assistant', 'Segoe UI', Arial, sans-serif", rubik: "'Rubik', 'Segoe UI', Arial, sans-serif", system: "system-ui, 'Segoe UI', Arial, sans-serif" };
const FONT_NAMES = { heebo: 'היבו', assistant: 'אסיסטנט', rubik: 'רוביק', system: 'גופן המכשיר' };
const SIZES = ['18px', '21px', '24px', '28px'];
const SIZE_NAMES = ['רגיל', 'גדול', 'גדול מאוד', 'ענק'];
function applyPrefs() {
  const r = document.documentElement;
  r.style.setProperty('--fs', SIZES[settings.fontSize] || SIZES[0]);
  r.style.setProperty('--font', FONTS[settings.font] || FONTS.heebo);
  if (settings.mode === 'auto') r.removeAttribute('data-mode'); else r.setAttribute('data-mode', settings.mode);
}
applyPrefs();

/* ---------- סעיפים ---------- */
let CLAUSES = [], APPROVALS = [], BY_ID = new Map();
async function loadData() {
  const [c, a, cons] = await Promise.all([
    fetch('data/clauses.json').then(r => r.json()),
    fetch('data/approvals.json').then(r => r.json()),
    fetch('data/consultant.json').then(r => r.json()).catch(() => ({ byClause: {}, extraClauses: [] }))]);
  const validCode = x => /[\u0590-\u05ffa-z0-9]/i.test(x);
  CLAUSES = c.concat(cons.extraClauses || [], PRESETS.manualClauses, settings.customClauses || []);
  CLAUSES.forEach(cl => {
    const cs = (cons.byClause || {})[cl.id] || {};          // הרשימה המנחה של היועץ
    const exP = PRESETS.clauseExtras[cl.id] || {};           // מילויים מובנים
    const exS = (settings.extras || {})[cl.id] || {};        // עריכה של המשתמש (גובר על הכול)
    cl.variants = (cs.variants || []).filter(v => v.finding && validCode(v.code || ''));
    cl.codes = [...new Set([].concat(exS.codes || [], (cs.codes || []).filter(validCode), exP.codes || [], cl.codes || []))];
    cl.findings = exS.findings ? exS.findings : [...new Set(cl.variants.map(v => v.finding).concat(exP.findings || cl.findings || []))];
    cl.altNums = cs.altNums || [];
    const pick = (...xs) => xs.find(x => x != null);
    cl.askLocation = pick(exS.askLocation, cs.askLocation, exP.askLocation, cl.askLocation, true);
    cl.defaultPriority = exS.defaultPriority || exP.defaultPriority || cl.defaultPriority || '1';
    cl.norm = normalize([cl.domain, cl.chapterName, cl.text].join(' '));
    cl.codeNorm = cl.codes.map(normalize); cl.findNorm = cl.findings.map(normalize);
    cl.variants.forEach(v => { v.codeNorm = normalize(v.code); v.findNorm = normalize(v.finding); });
  });
  APPROVALS = a; BY_ID = new Map(CLAUSES.map(c => [c.id, c]));
}
const typeInfo = key => PRESETS.institutionTypes.find(t => t.key === key) || PRESETS.institutionTypes[0];
function clausesFor(typeKey) {
  const t = typeInfo(typeKey);
  return CLAUSES.filter(c => c.list === '*' || (c.list === t.list && (c.types.includes('*') || c.types.includes(t.typeKey))) || c.list === 'yard');
}
const FINALS = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
function normalize(s) { return String(s || '').toLowerCase().replace(/[ךםןףץ]/g, m => FINALS[m]).replace(/["'`״׳.,;:()\[\]\/\-–—]/g, ' ').replace(/\s+/g, ' ').trim(); }
function tokens(s) {
  return normalize(s).split(' ').filter(w => w.length > 1).flatMap(w => {
    const out = [w];
    let x = w; for (let i = 0; i < 2 && x.length > 3 && 'והבלמשכ'.includes(x[0]); i++) { x = x.slice(1); out.push(x); }
    return out;
  });
}
function suggest(text, typeKey, limit = 6) {
  const q = normalize(text); if (!q) return [];
  const pool = clausesFor(typeKey);
  const numQ = String(text).match(/\d+\.\d+/);
  const plainNum = String(text).trim().match(/^(\d+(?:\.\d+)?)$/);   // מספר רץ מהרשימה של היועץ (106 / 106.3)
  const toks = tokens(text);
  const scored = [];
  for (const c of pool) {
    let s = 0; c._v = null;
    if (numQ && c.num === numQ[0]) s += 100;
    else if (numQ && c.num.startsWith(numQ[0])) s += 40;
    if (plainNum && c.altNums.includes(plainNum[1])) { s += 100; c._v = c.variants.find(v => v.altNum === plainNum[1]) || null; }
    else if (plainNum && c.altNums.some(n => n.startsWith(plainNum[1] + '.'))) s += 40;
    for (const cn of c.codeNorm) { if (cn === q) s += 60; else if (cn.length > 2 && (cn.includes(q) || q.includes(cn))) s += 30; else for (const t of toks) if (t.length > 2 && (cn.includes(t))) s += 12; }
    for (const fn of c.findNorm) for (const t of toks) if (t.length > 2 && fn.includes(t)) s += 4;
    const dom = normalize(c.domain + ' ' + c.chapterName);
    for (const t of toks) { if (t.length > 2) { if (dom.includes(t)) s += 8; if (c.norm.includes(' ' + t)) s += 3; else if (c.norm.includes(t)) s += 1.5; } }
    if (!c._v && c.variants.length) {   // איזה נוסח מהרשימה של היועץ מתאים למילה שהוקלדה
      c._v = c.variants.find(v => v.codeNorm === q) || c.variants.find(v => v.codeNorm.length > 2 && (v.codeNorm.includes(q) || q.includes(v.codeNorm)))
        || c.variants.find(v => toks.some(t => t.length > 2 && v.codeNorm.includes(t))) || c.variants.find(v => toks.some(t => t.length > 2 && v.findNorm.includes(t))) || null;
    }
    if (s > 0) scored.push([s - (c.list === 'yard' ? 2 : 0), c]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  return scored.slice(0, limit).map(x => x[1]);
}

/* ---------- מצב ---------- */
let state = { screen: 'home', insp: null, institutions: [], inspections: [], photosCache: new Map() };
const app = $('#app');
function go(screen, params = {}) { state.screen = screen; state.params = params; render(); window.scrollTo(0, 0); }
let toastTimer;
function toast(msg, undo) {
  const t = $('#toast'); t.innerHTML = ''; t.append(h('span', {}, msg));
  if (undo) t.append(h('button', { onclick: () => { undo(); t.hidden = true; } }, 'בטל'));
  t.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, undo ? 7000 : 2500);
}
function sheet(title, body, actions) {
  const m = $('#modal'); m.innerHTML = '';
  const s = h('div', { class: 'sheet' }, h('h2', {}, title), body, h('div', { class: 'row' }, actions));
  m.append(s); m.hidden = false; m.onclick = e => { if (e.target === m) m.hidden = true; };
  return () => { m.hidden = true; };
}
function confirmSheet(title, text, okLabel, onOk, danger = true) {
  const close = sheet(title, h('p', {}, text), [h('button', { class: 'btn', onclick: () => close() }, 'ביטול'), h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => { close(); onOk(); } }, okLabel)]);
}
async function saveInsp() { if (!state.insp) return; state.insp.updatedAt = Date.now(); await DB.put('inspections', state.insp); }

/* ---------- תמונות ---------- */
function readImage(file, max = 1600, quality = .82) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file); const im = new Image();
    im.onload = () => {
      const r = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width * r); c.height = Math.round(im.height * r);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url); res({ dataUrl: c.toDataURL('image/jpeg', quality), w: c.width, h: c.height });
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('image')); };
    im.src = url;
  });
}
async function addPhotos(files, inspId) {
  const ids = [];
  for (const f of files) {
    try { const im = await readImage(f); const p = { id: uid(), inspectionId: inspId, dataUrl: im.dataUrl, w: im.w, h: im.h, createdAt: Date.now() }; await DB.put('photos', p); state.photosCache.set(p.id, p); ids.push(p.id); }
    catch (e) { toast('לא הצלחתי לקרוא את התמונה'); }
  }
  return ids;
}
async function getPhoto(id) { if (state.photosCache.has(id)) return state.photosCache.get(id); const p = await DB.get('photos', id); if (p) state.photosCache.set(id, p); return p; }
function pickFiles(input) { return new Promise(res => { input.value = ''; input.onchange = () => res(Array.from(input.files || [])); input.click(); }); }
const dataUrlToBytes = d => { const b = atob(d.split(',')[1]); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };

/* ---------- הקלדה קולית ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
function micButton(input) {
  if (!SR) return h('button', { class: 'btn icon', type: 'button', title: 'הקלדה קולית: לחץ על המיקרופון במקלדת', onclick: () => { input.focus(); toast('להקלדה קולית: לחץ על המיקרופון במקלדת הטלפון'); } }, h('span', { class: 'ico' }, '🎤'));
  let rec = null;
  const b = h('button', { class: 'btn icon', type: 'button', title: 'הקלדה קולית' }, h('span', { class: 'ico' }, '🎤'));
  b.onclick = () => {
    if (rec) { rec.stop(); return; }
    try {
      rec = new SR(); rec.lang = 'he-IL'; rec.interimResults = false; rec.maxAlternatives = 1;
      b.classList.add('primary'); b.textContent = '⏺ מקליט… לחץ לעצירה';
      rec.onresult = e => { const t = e.results[0][0].transcript; input.value = (input.value ? input.value + ' ' : '') + t; input.dispatchEvent(new Event('input')); };
      rec.onerror = () => { toast('ההקלטה לא זמינה כאן. אפשר ללחוץ על המיקרופון במקלדת.'); };
      rec.onend = () => { rec = null; b.classList.remove('primary'); b.innerHTML = ''; b.append(h('span', { class: 'ico' }, '🎤')); };
      rec.start();
    } catch (e) { rec = null; toast('להקלדה קולית: לחץ על המיקרופון במקלדת הטלפון'); }
  };
  return b;
}
function textField(opts) {
  const input = opts.multiline ? h('textarea', { id: opts.id, placeholder: opts.placeholder || '', value: opts.value || '', rows: opts.rows || 3 }) : h('input', { type: opts.type || 'text', id: opts.id, placeholder: opts.placeholder || '', value: opts.value || '', inputmode: opts.inputmode });
  input.value = opts.value || '';   // textarea לא מקבל value כתכונה
  if (opts.oninput) input.addEventListener('input', () => opts.oninput(input.value));
  const wrap = h('div', { class: 'inputrow' }, input, opts.mic === false ? null : micButton(input));
  const field = h('label', { class: 'field' }, opts.label ? h('span', {}, opts.label, opts.hint ? h('span', { class: 'hint' }, ' ', opts.hint) : null) : null, wrap);
  field.input = input; return field;
}

/* ---------- מסכים ---------- */
function topbar(title, opts = {}) {
  return h('div', { class: 'topbar' },
    opts.back ? h('button', { class: 'btn ghost icon', 'aria-label': 'חזרה', onclick: opts.back }, h('span', { class: 'ico' }, '→')) : null,
    h('h1', {}, title),
    opts.counter != null ? h('span', { class: 'counter' }, opts.counter) : null,
    opts.right || null);
}
function screen(top, content, bottom) {
  app.innerHTML = '';
  app.append(h('div', { class: 'screen' }, top, h('div', { class: 'content' }, content), bottom || null));
}

/* פתיחה */
function renderHome() {
  const last = state.inspections.slice().sort((a, b) => b.updatedAt - a.updatedAt)[0];
  const consultantMissing = !settings.consultant.name;
  screen(topbar('מבדק בטיחות', { right: h('button', { class: 'btn ghost icon', 'aria-label': 'הגדרות', onclick: () => go('settings') }, h('span', { class: 'ico' }, '⚙')) }),
    [
      h('p', { class: 'question' }, 'מה עושים עכשיו?'),
      consultantMissing ? h('div', { class: 'card' }, h('p', {}, 'לפני המבדק הראשון כדאי למלא את שם הבודק ומספר הרישום, כדי שיופיעו בדוח.'), h('button', { class: 'btn primary', onclick: () => go('settings') }, 'מילוי פרטי הבודק')) : null,
      h('button', { class: 'btn big primary', onclick: () => go('new') }, h('span', { class: 'ico' }, '＋'), 'מבדק חדש'),
      last ? h('button', { class: 'btn big', onclick: () => openInsp(last.id) }, h('span', { class: 'ico' }, '▶'), h('span', {}, last.status === 'final' ? 'המשך מבדק אחרון' : 'המשך מבדק פתוח', h('br'), h('span', { class: 'small muted' }, `${last.institution.name} · ${fmtDate(last.date)} · ${last.findings.length} ממצאים${last.status === 'final' ? ' · הופק דוח' : ''}`))) : h('button', { class: 'btn big', disabled: true }, 'אין מבדק פתוח'),
      h('button', { class: 'btn big', onclick: () => go('history') }, h('span', { class: 'ico' }, '🗂'), `מבדקים קודמים${state.inspections.length ? ' (' + state.inspections.length + ')' : ''}`),
      h('button', { class: 'btn big', style: 'border-color:var(--p0);color:var(--p0)', onclick: () => go('fireHome') }, h('span', { class: 'ico' }, '🧯'), 'כיבוי אש – טפסים 1 ו-2'),
      h('p', { class: 'muted small' }, 'הכול נשמר בטלפון אוטומטית, גם בלי קליטה.')
    ]);
}
async function openInsp(id) { state.insp = await DB.get('inspections', id); if (!state.insp) return go('home'); go(state.insp.findings.length ? 'capture' : 'capture'); }

/* מבדק חדש: שאלה אחת בכל מסך */
function renderNew() {
  const draft = state.params.draft || { institution: { name: '', network: '', stage: '', address: '', symbol: '', typeKey: '' }, escort: '', date: today(), existingId: null };
  const step = state.params.step || 0;
  const steps = ['inst', 'name', 'network', 'stage', 'address', 'symbol', 'type', 'escort', 'date'];
  const idx = steps.indexOf(step) < 0 ? 0 : steps.indexOf(step);
  const next = (s, d) => go('new', { step: s, draft: d || draft });
  const bar = h('div', { class: 'steps' }, steps.map((s, i) => h('i', { class: i <= idx ? 'on' : '' })));
  const back = () => idx === 0 ? go('home') : next(steps[idx - 1]);
  let content, bottom;
  const q = t => h('p', { class: 'question' }, t);
  const skipTo = after => { const i = steps.indexOf(after); next(steps[i]); };
  const cont = (label = 'המשך', fn) => h('div', { class: 'bottombar' }, h('button', { class: 'btn primary', onclick: fn }, label));

  if (step === 'inst' || idx === 0) {
    const list = state.institutions.slice().sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0)).slice(0, 8);
    content = [bar, q('איזה מוסד?'),
      h('button', { class: 'btn big primary', onclick: () => next('name', Object.assign({}, draft, { existingId: null, institution: { name: '', network: '', stage: '', address: '', symbol: '', typeKey: '' } })) }, '＋ מוסד חדש'),
      list.length ? h('p', { class: 'muted' }, 'או מוסד שכבר נבדק:') : null,
      list.map(i => h('button', { class: 'btn list-btn', onclick: () => next('type', Object.assign({}, draft, { existingId: i.id, institution: Object.assign({}, i) })) }, h('span', {}, i.name, h('br'), h('span', { class: 'small muted' }, [i.stage, i.network, i.address].filter(Boolean).join(' · '))), h('span', { class: 'ico' }, '←')))];
    bottom = null;
  } else if (step === 'name') {
    const f = textField({ id: 'f-name', label: 'שם המוסד', value: draft.institution.name, placeholder: 'למשל: ירושלים טכנולוגי כללי' });
    content = [bar, q('מה שם המוסד?'), f];
    bottom = cont('המשך', () => { const v = f.input.value.trim(); if (!v) { f.input.focus(); return toast('כתוב את שם המוסד'); } draft.institution.name = v; next('network'); });
    setTimeout(() => f.input.focus(), 50);
  } else if (step === 'network') {
    const nets = [...new Set(state.institutions.map(i => i.network).filter(Boolean))];
    const f = textField({ id: 'f-net', label: 'רשת / בעלות', value: draft.institution.network, placeholder: 'למשל: אמי"ת, עירייה', hint: '(אפשר לדלג)' });
    content = [bar, q('לאיזו רשת שייך המוסד?'), f, nets.length ? h('div', { class: 'chips' }, nets.map(n => h('button', { class: 'chip', onclick: () => { f.input.value = n; } }, n))) : null];
    bottom = cont('המשך', () => { draft.institution.network = f.input.value.trim(); next('stage'); });
  } else if (step === 'stage') {
    content = [bar, q('איזה שלב חינוכי?'), h('div', { class: 'stack' }, PRESETS.stages.map(s => h('button', { class: 'btn' + (draft.institution.stage === s ? ' primary' : ''), onclick: () => { draft.institution.stage = s; next('address'); } }, s)))];
    bottom = cont('דלג', () => next('address'));
  } else if (step === 'address') {
    const f = textField({ id: 'f-addr', label: 'כתובת', value: draft.institution.address, placeholder: 'רחוב, מספר, יישוב' });
    content = [bar, q('מה הכתובת?'), f];
    bottom = cont('המשך', () => { draft.institution.address = f.input.value.trim(); next('symbol'); });
  } else if (step === 'symbol') {
    const f = textField({ id: 'f-sym', label: 'סמל מוסד', value: draft.institution.symbol, placeholder: 'למשל: 170407', inputmode: 'numeric', hint: '(רשות)', mic: false });
    content = [bar, q('סמל מוסד?'), f];
    bottom = cont('המשך', () => { draft.institution.symbol = f.input.value.trim(); next('type'); });
  } else if (step === 'type') {
    content = [bar, q('איזה סוג מוסד?'), h('p', { class: 'muted' }, 'הסוג קובע את הרשימה המנחה ורשימת האישורים.'),
      h('div', { class: 'stack' }, PRESETS.institutionTypes.map(t => h('button', { class: 'btn' + (draft.institution.typeKey === t.key ? ' primary' : ''), onclick: () => { draft.institution.typeKey = t.key; next('escort'); } }, t.label)))];
    bottom = null;
  } else if (step === 'escort') {
    const f = textField({ id: 'f-escort', label: 'מלווה מטעם המוסד', value: draft.escort, placeholder: 'שם ותפקיד' });
    content = [bar, q('מי המלווה מטעם המוסד?'), f];
    bottom = cont('המשך', () => { draft.escort = f.input.value.trim(); next('date'); });
    setTimeout(() => f.input.focus(), 50);
  } else if (step === 'date') {
    const f = textField({ id: 'f-date', label: 'תאריך המבדק', type: 'date', value: draft.date, mic: false });
    content = [bar, q('מתי המבדק?'), f,
      h('div', { class: 'card flat' }, h('h3', {}, 'סיכום'), h('p', {}, draft.institution.name, ' · ', typeInfo(draft.institution.typeKey).label), h('p', { class: 'muted' }, [draft.institution.stage, draft.institution.network, draft.institution.address].filter(Boolean).join(' · ')), h('p', { class: 'muted' }, 'מלווה: ', draft.escort || '—'))];
    bottom = cont('התחל מבדק', async () => { draft.date = f.input.value || today(); await startInspection(draft); });
  }
  screen(topbar('מבדק חדש', { back }), content, bottom);
}
async function startInspection(draft) {
  let inst;
  if (draft.existingId) { inst = state.institutions.find(i => i.id === draft.existingId) || draft.institution; Object.assign(inst, draft.institution, { id: draft.existingId }); }
  else inst = Object.assign({ id: uid() }, draft.institution);
  inst.lastUsed = Date.now(); await DB.put('institutions', inst);
  state.institutions = await DB.all('institutions');
  state.insp = { id: uid(), createdAt: Date.now(), updatedAt: Date.now(), status: 'draft', institutionId: inst.id, institution: Object.assign({}, inst), date: draft.date, escort: draft.escort, contact: '', driveFolder: '', findings: [], approvals: [] };
  await saveInsp(); state.inspections = await DB.all('inspections');
  go('capture');
}

/* צילום ליקוי: מסך הבית בשטח */
function renderCapture() {
  const insp = state.insp; if (!insp) return go('home');
  const editing = state.params.findingId ? insp.findings.find(f => f.id === state.params.findingId) : null;
  const draft = state.params.draft || (editing ? JSON.parse(JSON.stringify(editing)) : { id: uid(), clauseId: null, text: '', locations: [], photoIds: [], priority: '1', query: '', createdAt: Date.now() });
  const clause = draft.clauseId ? BY_ID.get(draft.clauseId) : null;
  const typeKey = insp.institution.typeKey;
  const rerender = () => go('capture', { findingId: state.params.findingId, draft, mode: state.params.mode });
  const usedLocations = [...new Set(insp.findings.flatMap(f => f.locations))];

  // תמונות
  const thumbs = h('div', { class: 'thumbs' });
  const drawThumbs = async () => { thumbs.innerHTML = ''; for (const id of draft.photoIds) { const p = await getPhoto(id); if (!p) continue; thumbs.append(h('div', { class: 'thumb' }, h('img', { src: p.dataUrl, alt: 'תמונה' }), h('button', { class: 'x', 'aria-label': 'הסר תמונה', onclick: () => { draft.photoIds = draft.photoIds.filter(x => x !== id); drawThumbs(); } }, '✕'))); } };
  drawThumbs();
  const photoBtn = h('button', { class: 'btn photoBtn' + (draft.photoIds.length ? '' : ' primary'), onclick: async () => { const files = await pickFiles($('#photoInput')); if (!files.length) return; photoBtn.disabled = true; const ids = await addPhotos(files, insp.id); draft.photoIds.push(...ids); photoBtn.disabled = false; drawThumbs(); } }, h('span', { class: 'ico' }, '📷'), draft.photoIds.length ? 'עוד תמונה' : 'צלם (לא חובה)');

  // טקסט חופשי והצעות
  const suggBox = h('div', { class: 'suggest' });
  const queryField = textField({ id: 'f-query', label: 'מה הליקוי?', hint: 'מילת קוד, מספר סעיף או כמה מילים', value: draft.query, placeholder: 'למשל: מגן אצבעות, 5.21, הארקה למצנן', oninput: v => { draft.query = v; drawSugg(); } });
  const clauseBox = h('div', { class: 'stack' });
  function drawSugg() {
    suggBox.innerHTML = '';
    if (clause || !draft.query.trim()) return;
    const list = suggest(draft.query, typeKey);
    list.forEach(c => suggBox.append(h('button', { class: 'btn sugg', onclick: () => chooseClause(c) }, h('span', { class: 'num' }, c.num), h('span', { class: 'body' }, h('span', { class: 'dom' }, c.domain || c.chapterName), h('span', { class: 'txt' }, c._v ? c._v.finding : (c.text || (c.findings[0] || '')))))));
    suggBox.append(h('button', { class: 'btn', onclick: () => { draft.text = draft.text || draft.query; draft.clauseId = null; draft.noClause = true; rerender(); } }, list.length ? 'אף אחד מאלה – שמור בלי סעיף' : 'לא נמצא סעיף – שמור בלי סעיף (אפשר לשייך במשרד)'));
  }
  function chooseClause(c) {
    draft.clauseId = c.id; draft.noClause = false;
    if (c.defaultPriority && !editing) draft.priority = c.defaultPriority;
    draft.variantAsk = null;
    if (!draft.text && c._v) { draft.text = c._v.finding; draft.variantAsk = c._v.askLocation; }   // נוסח מוכן מהרשימה של היועץ
    else if (!draft.text && c.findings.length === 0 && !c.codeNorm.includes(normalize(draft.query))) draft.text = draft.query && !/^\d/.test(draft.query) ? draft.query : '';   // מילת קוד לבד אינה נוסח
    rerender();
  }
  function drawClause() {
    clauseBox.innerHTML = '';
    if (!clause) return;
    clauseBox.append(h('div', { class: 'card clausebox' },
      h('div', { class: 'row', style: 'align-items:center' }, h('span', {}, h('strong', {}, 'סעיף ', clause.num), ' · ', clause.domain || clause.chapterName), h('button', { class: 'btn', style: 'flex:0 0 auto', onclick: () => { draft.clauseId = null; rerender(); setTimeout(() => $('#f-query')?.focus(), 50); } }, 'החלף סעיף')),
      clause.text ? (() => { const t = h('p', { class: 'txt clamp' }, clause.text); return clause.text.length > 160 ? h('div', { class: 'stack', style: 'gap:4px' }, t, h('button', { class: 'btn ghost', style: 'min-height:44px;align-self:flex-start;padding:4px 8px', onclick: () => { t.classList.toggle('clamp'); } }, 'הנחיה מלאה / קיצור')) : t; })() : null));
  }
  drawClause(); drawSugg();

  // נוסח הליקוי
  const textWrap = h('div', { class: 'stack' });
  function drawText() {
    textWrap.innerHTML = '';
    if (!clause && !draft.noClause && !editing) return;
    const field = textField({ id: 'f-text', label: 'נוסח הליקוי', multiline: true, value: draft.text, placeholder: 'מה חסר / לא תקין – חשש ל…', oninput: v => { draft.text = v; } });
    if (clause && clause.findings.length) {
      textWrap.append(h('p', { style: 'font-weight:600' }, 'נוסח מוכן (לחיצה אחת):'));
      const MAX = 4;
      let all = clause.findings.slice();
      const sel = all.indexOf(draft.text); if (sel >= MAX) all = [all[sel]].concat(all.filter((_, i) => i !== sel));   // הנוסח שנבחר תמיד גלוי
      const list = h('div', { class: 'stack presets' });
      const draw = (expanded) => {
        list.innerHTML = '';
        (expanded ? all : all.slice(0, MAX)).forEach(f => list.append(h('button', { class: 'btn' + (draft.text === f ? ' primary' : ''), onclick: () => { draft.text = f; field.input.value = f; const v = clause.variants.find(x => x.finding === f); draft.variantAsk = v ? v.askLocation : null; drawLoc(); list.querySelectorAll('.btn').forEach(b => b.classList.toggle('primary', b.textContent === f)); } }, f)));
        if (!expanded && all.length > MAX) list.append(h('button', { class: 'btn ghost', onclick: () => draw(true) }, `עוד נוסחים (${all.length - MAX}) ▾`));
      };
      draw(false);
      textWrap.append(list);
      textWrap.append(h('p', { style: 'font-weight:600' }, 'או כתיבה חופשית / עריכה:'));
    }
    textWrap.append(field);
  }
  drawText();

  // מיקום
  const locWrap = h('div', { class: 'stack' });
  function drawLoc() {
    locWrap.innerHTML = '';
    if (!clause && !draft.noClause && !editing) return;
    const asks = !clause || (draft.variantAsk != null ? draft.variantAsk : clause.askLocation);
    if (!asks && !draft.forceLoc) {   // ליקוי גורף – בלי שאלת מיקום
      locWrap.append(h('div', { class: 'row', style: 'align-items:center;gap:10px' }, h('span', { class: 'muted' }, 'ליקוי גורף בכל המוסד – בלי מיקום'), h('button', { class: 'btn ghost', style: 'flex:0 0 auto;min-height:44px', onclick: () => { draft.forceLoc = true; drawLoc(); } }, 'בכל זאת לציין מיקום')));
      return;
    }
    const field = textField({ id: 'f-loc', label: asks && clause && /דלת/.test(clause.domain + clause.text) ? 'היכן הדלת?' : 'מיקום', hint: '(אפשר כמה, מופרדים בפסיק)', value: draft.locations.join(', '), placeholder: 'חדר אוכל, כיתה 3, חצר אחורית', oninput: v => { draft.locations = v.split(',').map(s => s.trim()).filter(Boolean); } });
    locWrap.append(field);
    if (usedLocations.length) locWrap.append(h('div', { class: 'chips' }, usedLocations.slice(0, 12).map(l => h('button', { class: 'chip', onclick: () => { if (!draft.locations.includes(l)) draft.locations.push(l); field.input.value = draft.locations.join(', '); } }, l))));
  }
  drawLoc();

  // קדימות
  const prioWrap = h('div', { class: 'stack' });
  function drawPrio() {
    prioWrap.innerHTML = '';
    if (!clause && !draft.noClause && !editing) return;
    prioWrap.append(h('p', { style: 'font-weight:600' }, 'קדימות'));
    prioWrap.append(h('div', { class: 'prio' }, PRIO_ORDER.map(p => h('button', { class: 'btn' + (draft.priority === p ? ' on' : ''), 'data-p': p, 'aria-pressed': draft.priority === p, onclick: () => { draft.priority = p; drawPrio(); } }, h('span', { class: 'n' }, PRIO[p].ico + ' ' + PRIO[p].n), h('span', { class: 't' }, PRIO[p].t)))));
  }
  drawPrio();

  const ready = !!clause || draft.noClause || editing;
  async function save() {
    if (!draft.text.trim() && !clause) { toast('כתוב מה הליקוי'); $('#f-text')?.focus(); return; }
    if (!draft.text.trim() && clause) draft.text = clause.findings[0] || clause.text || '';
    delete draft.noClause; delete draft.variantAsk; delete draft.forceLoc;
    if (editing) { Object.assign(editing, draft); await saveInsp(); toast('הממצא עודכן'); return go('list'); }
    // אותו סעיף כבר קיים?
    const same = clause ? insp.findings.filter(f => f.clauseId === clause.id) : [];
    if (same.length && clause.num !== 'כללי') {
      const ex = same[same.length - 1];
      const close = sheet('סעיף ' + clause.num + ' כבר קיים במבדק', h('div', { class: 'stack' },
        h('p', { class: 'muted' }, 'הממצא הקיים: ', ex.text.slice(0, 120), ex.locations.length ? ' (מיקום: ' + ex.locations.join(', ') + ')' : ''),
        h('p', {}, 'לצרף את המיקום והתמונה לשורה הקיימת, או לפתוח שורה חדשה?')),
        [h('button', { class: 'btn', onclick: async () => { close(); ex.locations.push(...draft.locations.filter(l => !ex.locations.includes(l))); ex.photoIds.push(...draft.photoIds); if (draft.text.trim() && draft.text !== ex.text && !ex.text.includes(draft.text)) ex.text += '\n' + draft.text; await saveInsp(); toast('צורף לשורה הקיימת'); go('capture'); } }, 'צרף לשורה הקיימת'),
         h('button', { class: 'btn primary', onclick: async () => { close(); await pushFinding(); } }, 'שורה חדשה')]);
      return;
    }
    await pushFinding();
  }
  async function pushFinding() {
    draft.createdAt = draft.createdAt || Date.now(); insp.findings.push(draft); await saveInsp();
    toast('הממצא נשמר ✓'); go('capture');
  }
  const counter = insp.findings.length;
  screen(topbar(insp.institution.name, { back: () => go(editing ? 'list' : 'home'), counter: counter + ' ממצאים' }),
    [
      editing ? h('h2', {}, 'עריכת ממצא') : null,
      h('div', { class: 'card' }, photoBtn, thumbs),
      h('div', { class: 'card' }, clause ? null : queryField, clauseBox, suggBox),
      textWrap, locWrap, prioWrap,
      (!ready) ? h('p', { class: 'muted small' }, 'כתוב כמה מילים ובחר סעיף מההצעות, או שמור בלי סעיף.') : null
    ],
    h('div', { class: 'bottombar' },
      h('button', { class: 'btn', onclick: () => go('list') }, `ממצאים (${counter})`),
      h('button', { class: 'btn primary', disabled: !ready, onclick: save }, editing ? 'שמור שינויים' : 'שמור ליקוי')));
  if (!editing && !draft.query && !clause) setTimeout(() => $('#f-query')?.focus(), 80);
}

/* רשימת ממצאים */
function grouped(insp) { const g = {}; PRIO_ORDER.forEach(p => g[p] = []); insp.findings.forEach(f => (g[f.priority] || g['1']).push(f)); return g; }
function renderList() {
  const insp = state.insp; if (!insp) return go('home');
  const g = grouped(insp);
  const content = [];
  if (!insp.findings.length) content.push(h('div', { class: 'card' }, h('p', {}, 'עדיין אין ממצאים.'), h('button', { class: 'btn primary', onclick: () => go('capture') }, 'ליקוי ראשון')));
  for (const p of PRIO_ORDER) {
    if (!g[p].length) continue;
    content.push(h('div', { class: 'group-title' }, h('span', { class: 'badge', 'data-p': p }, PRIO[p].n), h('h2', {}, PRIO_TITLE[p]), h('span', { class: 'muted' }, `(${g[p].length})`)));
    g[p].forEach((f, i) => {
      const c = f.clauseId ? BY_ID.get(f.clauseId) : null;
      const th = h('div', { class: 'thumbs' });
      f.photoIds.forEach(async id => { const ph = await getPhoto(id); if (ph) th.append(h('div', { class: 'thumb small' }, h('img', { src: ph.dataUrl, alt: '' }))); });
      content.push(h('div', { class: 'card finding', onclick: () => go('capture', { findingId: f.id, mode: 'edit' }) },
        h('div', { class: 'serial' }, i + 1),
        h('div', { class: 'stack', style: 'gap:6px' },
          h('div', { class: 'meta' }, c ? h('strong', {}, 'סעיף ' + c.num) : h('span', { class: 'badge', 'data-p': 'att', style: 'background:var(--muted)' }, 'ללא סעיף'), c ? h('span', {}, c.domain || c.chapterName) : null),
          h('div', { class: 'text' }, f.text || (c && c.text) || ''),
          f.locations.length ? h('div', { class: 'muted small' }, 'מיקום: ' + f.locations.join(', ')) : null,
          th,
          h('div', { class: 'row', onclick: e => e.stopPropagation() },
            h('select', { 'aria-label': 'קדימות', style: 'min-height:48px', onchange: async e => { f.priority = e.target.value; await saveInsp(); renderList(); } }, PRIO_ORDER.map(q => h('option', { value: q, selected: f.priority === q }, PRIO_TITLE[q]))),
            h('button', { class: 'btn', style: 'flex:0 0 auto', onclick: async () => { const files = await pickFiles($('#photoInput')); if (!files.length) return; f.photoIds.push(...await addPhotos(files, insp.id)); await saveInsp(); renderList(); } }, '📷'),
            h('button', { class: 'btn danger', style: 'flex:0 0 auto', 'aria-label': 'מחק', onclick: () => confirmSheet('למחוק את הממצא?', (f.text || '').slice(0, 100), 'מחק', async () => { const idx = insp.findings.indexOf(f); insp.findings.splice(idx, 1); await saveInsp(); renderList(); toast('הממצא נמחק', async () => { insp.findings.splice(idx, 0, f); await saveInsp(); renderList(); }); }) }, '🗑')))));
    });
  }
  screen(topbar('ממצאים', { back: () => go('capture'), counter: insp.findings.length }), content,
    h('div', { class: 'bottombar' }, h('button', { class: 'btn', onclick: () => go('capture') }, '＋ ליקוי'), h('button', { class: 'btn primary', onclick: () => go('summary') }, 'סיכום ודוח')));
}

/* סיכום ושליחה */
function renderSummary() {
  const insp = state.insp; if (!insp) return go('home');
  const g = grouped(insp);
  const t = typeInfo(insp.institution.typeKey);
  const attention = (settings.attentionItems || PRESETS.attentionItems).filter(a => BY_ID.get(a.clauseId));
  const present = a => insp.findings.some(f => f.priority === 'att' && f.clauseId === a.clauseId && (f.text === (a.text || BY_ID.get(a.clauseId).text)));
  const apprList = APPROVALS.filter(a => a.list === (t.approvals === 'gan03' ? 'daycare' : t.approvals));
  const dateF = textField({ id: 's-date', label: 'תאריך המבדק', type: 'date', value: insp.date, mic: false, oninput: v => { insp.date = v; saveInsp(); } });
  const escF = textField({ id: 's-escort', label: 'מלווה מטעם המוסד', value: insp.escort, oninput: v => { insp.escort = v; saveInsp(); } });
  const contactF = textField({ id: 's-contact', label: 'איש קשר לשליחה', hint: '(טלפון או מייל)', value: insp.contact, oninput: v => { insp.contact = v; saveInsp(); } });
  const folderF = textField({ id: 's-folder', label: 'שם התיקייה ב-Google Drive', value: insp.driveFolder || `${insp.institution.name} ${fmtDate(insp.date)}`, oninput: v => { insp.driveFolder = v; saveInsp(); } });
  const status = h('div', { class: 'stack' });
  screen(topbar('סיכום ודוח', { back: () => go('list') }), [
    h('div', { class: 'card' }, h('h2', {}, insp.institution.name), h('p', { class: 'muted' }, [t.label, insp.institution.stage, insp.institution.network].filter(Boolean).join(' · ')),
      h('div', { class: 'row' }, PRIO_ORDER.map(p => h('div', { style: 'display:flex;align-items:center;gap:6px;flex:0 0 auto' }, h('span', { class: 'badge', 'data-p': p }, PRIO[p].n), h('span', {}, g[p].length)))),
      dateF, escF),
    h('div', { class: 'card' }, h('h3', {}, 'לתשומת לב – סעיפים קבועים'), h('p', { class: 'muted small' }, 'לחיצה מוסיפה את הסעיף לפרק "לתשומת לב".'),
      h('div', { class: 'stack' }, attention.map(a => { const c = BY_ID.get(a.clauseId); const on = present(a); return h('button', { class: 'btn' + (on ? ' primary' : ''), style: 'text-align:start;justify-content:flex-start;white-space:pre-wrap;font-weight:500', 'aria-pressed': on, onclick: async () => {
        if (on) { insp.findings = insp.findings.filter(f => !(f.priority === 'att' && f.clauseId === a.clauseId && f.text === (a.text || c.text))); }
        else insp.findings.push({ id: uid(), clauseId: a.clauseId, text: a.text || c.text, locations: [], photoIds: [], priority: 'att', createdAt: Date.now() });
        await saveInsp(); renderSummary(); } }, (on ? '✓ ' : '') + c.num + ' · ' + (a.text || c.text).slice(0, 90)); }))),
    h('details', { class: 'card' }, h('summary', {}, `אישורים שאינם קבועים (${insp.approvals.length} נבחרו)`), h('p', { class: 'muted small' }, 'רוב האישורים מופיעים כטקסט קבוע בהקדמה. כאן בוחרים אישורים נוספים שיופיעו בטבלה בדוח.'),
      h('div', { class: 'chips' }, apprList.map(a => { const key = a.list + ':' + a.num; const on = insp.approvals.includes(key); return h('button', { class: 'chip' + (on ? ' on' : ''), 'aria-pressed': on, onclick: async () => { insp.approvals = on ? insp.approvals.filter(k => k !== key) : insp.approvals.concat(key); await saveInsp(); renderSummary(); } }, a.area.slice(0, 50)); }))),
    h('div', { class: 'card' }, h('h3', {}, 'שליחה ושמירה'), contactF, folderF, h('p', { class: 'muted small' }, 'השמירה ל-Google Drive תתווסף אחרי חיבור החשבון. בינתיים הקובץ נשמר בטלפון ואפשר לשתף אותו בוואטסאפ או במייל.')),
    status
  ], h('div', { class: 'bottombar' },
    h('button', { class: 'btn', onclick: () => exportReport(insp, 'share', status) }, '📤 שתף'),
    h('button', { class: 'btn primary', onclick: () => exportReport(insp, 'download', status) }, '📄 הפק דוח Word')));
}
// הנחיה ארוכה מקוצרת בסוף משפט, כדי שהדוח יישאר קצר (עד כ-350 תווים).
function shortDirective(t, max = 350) {
  t = (t || '').trim(); if (t.length <= max) return t;
  const cut = t.slice(0, max); const i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf(':'), cut.lastIndexOf(';'));
  return (i > 120 ? cut.slice(0, i + 1) : cut) + ' …';
}
async function reportInput(insp) {
  const t = typeInfo(insp.institution.typeKey);
  const intro = Object.assign({}, PRESETS.intros[t.intro] || PRESETS.intros.edu, (settings.intros || {})[t.intro] || {});
  const g = grouped(insp);
  const groups = [];
  for (const p of PRIO_ORDER) {
    const rows = [];
    for (const f of g[p]) {
      const c = f.clauseId ? BY_ID.get(f.clauseId) : null;
      const photos = [];
      for (const id of f.photoIds) { const ph = await getPhoto(id); if (ph) photos.push({ data: dataUrlToBytes(ph.dataUrl), width: ph.w, height: ph.h, type: 'jpg' }); }
      rows.push({ clauseNum: c ? c.num : '', directive: c ? shortDirective(c.text) : '', text: f.text, locations: f.locations, photos });
    }
    groups.push({ key: p, title: PRIO_TITLE[p], shortLabel: p === 'att' ? 'לתשומת לב' : PRIO_TITLE[p], rows });
  }
  const img = d => d ? { data: dataUrlToBytes(d.dataUrl), width: d.w, height: d.h, type: d.dataUrl.startsWith('data:image/png') ? 'png' : 'jpg' } : null;
  const apprKeys = new Set(insp.approvals || []);
  return { consultant: Object.assign({}, settings.consultant, { logo: img(settings.consultant.logo), stamp: img(settings.consultant.stamp) }),
    institution: insp.institution, inspection: { date: fmtDate(insp.date), escort: insp.escort }, intro, declaration: PRESETS.declaration,
    approvals: APPROVALS.filter(a => apprKeys.has(a.list + ':' + a.num)), groups };
}
async function exportReport(insp, how, statusEl) {
  if (!window.docx) { toast('ספריית הדוח עדיין נטענת. נסה שוב בעוד רגע.'); return; }
  statusEl.innerHTML = ''; statusEl.append(h('div', { class: 'card' }, h('p', {}, '⏳ מכין את הדוח…')));
  try {
    const input = await reportInput(insp);
    const doc = buildReport(window.docx, input);
    const blob = await window.docx.Packer.toBlob(doc);
    const name = `מבדק בטיחות - ${insp.institution.name} - ${fmtDate(insp.date).replace(/\//g, '.')}.docx`;
    const file = new File([blob], name, { type: blob.type || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    let done = false;
    if (how === 'share' && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); done = true; } catch (e) { if (e.name === 'AbortError') done = true; }
    }
    if (!done) {
      const dl = window.claude && window.claude.use ? await window.claude.use('downloads').catch(() => null) : null;
      if (dl) { try { await dl.save({ filename: name, data: blob }); done = true; } catch (e) { if (e && e.code !== 'cancelled') toast('השמירה לא אושרה'); done = true; } }
      else { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); done = true; }
    }
    insp.status = 'final'; insp.reportAt = Date.now(); await saveInsp(); state.inspections = await DB.all('inspections');
    statusEl.innerHTML = ''; statusEl.append(h('div', { class: 'card' }, h('p', {}, '✓ הדוח הופק: ', h('strong', {}, name)), h('p', { class: 'muted small' }, 'המבדק סומן כסופי. אפשר להמשיך לערוך ולהפיק שוב.')));
  } catch (e) {
    console.error(e); statusEl.innerHTML = ''; statusEl.append(h('div', { class: 'card' }, h('p', {}, 'הפקת הדוח נכשלה: ' + (e.message || e))));
  }
}

/* מבדקים קודמים */
function renderHistory() {
  const list = state.inspections.slice().sort((a, b) => b.updatedAt - a.updatedAt);
  screen(topbar('מבדקים קודמים', { back: () => go('home') }), [
    list.length ? null : h('p', { class: 'muted' }, 'עדיין אין מבדקים.'),
    list.map(i => h('div', { class: 'card' },
      h('div', { class: 'row', style: 'align-items:center' }, h('div', { style: 'flex:1' }, h('h3', {}, i.institution.name), h('p', { class: 'muted small' }, `${fmtDate(i.date)} · ${i.findings.length} ממצאים · ${i.status === 'final' ? 'הופק דוח' : 'טיוטה'}`)),
        h('button', { class: 'btn primary', style: 'flex:0 0 auto', onclick: () => openInsp(i.id) }, 'פתח')),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: async () => { state.insp = i; go('summary'); } }, 'דוח'),
        h('button', { class: 'btn danger', onclick: () => confirmSheet('למחוק את המבדק?', `${i.institution.name}, ${fmtDate(i.date)}. המחיקה כוללת את התמונות.`, 'מחק', async () => { for (const f of i.findings) for (const p of f.photoIds) await DB.del('photos', p); await DB.del('inspections', i.id); state.inspections = await DB.all('inspections'); if (state.insp && state.insp.id === i.id) state.insp = null; renderHistory(); }) }, 'מחק'))))
  ]);
}

/* הגדרות */
function renderSettings() {
  const c = settings.consultant;
  const imgPick = (key, label) => {
    const wrap = h('div', { class: 'row', style: 'align-items:center' });
    const draw = () => { wrap.innerHTML = ''; wrap.append(h('div', { style: 'flex:1' }, h('strong', {}, label), c[key] ? h('div', { class: 'thumb', style: 'margin-top:6px' }, h('img', { src: c[key].dataUrl, alt: label })) : h('p', { class: 'muted small' }, 'לא הועלה')),
      h('button', { class: 'btn', style: 'flex:0 0 auto', onclick: async () => { const f = await pickFiles($('#imgInput')); if (!f.length) return; const im = await readImage(f[0], 800, .9); c[key] = im; saveSettings(); draw(); } }, c[key] ? 'החלף' : 'העלה'),
      c[key] ? h('button', { class: 'btn danger', style: 'flex:0 0 auto', onclick: () => { c[key] = null; saveSettings(); draw(); } }, 'הסר') : null); };
    draw(); return wrap;
  };
  const tf = (key, label, extra = {}) => textField(Object.assign({ id: 's-' + key, label, value: c[key], mic: false, oninput: v => { c[key] = v; saveSettings(); } }, extra));
  const introEditor = () => {
    const keys = [['edu', 'בית ספר'], ['gan', 'גן 3–6'], ['daycare', 'מעון / גן 0–3 / משפחתון']];
    const fields = ['general', 'priorities', 'directives', 'notes'];
    const names = { general: 'כללי', priorities: 'הגדרת קדימויות', directives: 'הנחיות קבע באחריות מנהל המוסד', notes: 'לתשומת לב' };
    return h('div', { class: 'stack' }, keys.map(([k, label]) => h('details', {}, h('summary', {}, label), h('div', { class: 'stack' }, fields.map(f => {
      const cur = ((settings.intros[k] || {})[f]) || PRESETS.intros[k][f];
      return textField({ id: `intro-${k}-${f}`, label: names[f], hint: '(שורה לכל פסקה)', multiline: true, rows: 6, mic: false, value: cur.join('\n'), oninput: v => { settings.intros[k] = settings.intros[k] || {}; settings.intros[k][f] = v.split('\n'); saveSettings(); } });
    })))));
  };
  const clauseEditor = () => {
    const box = h('div', { class: 'stack' });
    const q = textField({ id: 'cl-q', label: 'חפש סעיף לעריכת מילות קוד ונוסחים', placeholder: 'מספר סעיף או מילה', mic: false, oninput: v => {
      box.innerHTML = ''; if (!v.trim()) return;
      suggest(v, 'school', 5).forEach(cl => box.append(h('button', { class: 'btn sugg', onclick: () => editClause(cl) }, h('span', { class: 'num' }, cl.num), h('span', { class: 'body' }, h('span', { class: 'dom' }, cl.domain), h('span', { class: 'txt' }, cl.text)))));
    } });
    function editClause(cl) {
      const ex = settings.extras[cl.id] || {};
      const codes = textField({ id: 'cl-codes', label: 'מילות קוד', hint: '(מופרדות בפסיק)', mic: false, value: cl.codes.join(', ') });
      const finds = textField({ id: 'cl-finds', label: 'נוסחי ליקוי מוכנים', hint: '(שורה לכל נוסח)', multiline: true, rows: 5, mic: false, value: cl.findings.join('\n') });
      const ask = h('label', { class: 'field', style: 'flex-direction:row;align-items:center;gap:10px' }, h('input', { type: 'checkbox', id: 'cl-ask', checked: cl.askLocation, style: 'width:28px;height:28px' }), 'לשאול מיקום');
      const prio = h('select', { id: 'cl-prio' }, PRIO_ORDER.map(p => h('option', { value: p, selected: cl.defaultPriority === p }, PRIO_TITLE[p])));
      const close = sheet(`סעיף ${cl.num} · ${cl.domain}`, h('div', { class: 'stack' }, h('p', { class: 'muted small' }, cl.text), codes, finds, ask, h('label', { class: 'field' }, 'קדימות ברירת מחדל', prio)),
        [h('button', { class: 'btn', onclick: () => close() }, 'ביטול'), h('button', { class: 'btn primary', onclick: () => {
          settings.extras[cl.id] = { codes: codes.input.value.split(',').map(s => s.trim()).filter(Boolean), findings: finds.input.value.split('\n').map(s => s.trim()).filter(Boolean), askLocation: $('#cl-ask').checked, defaultPriority: prio.value };
          saveSettings(); loadData().then(() => { close(); toast('הסעיף עודכן'); }); } }, 'שמור')]);
    }
    const addBtn = h('button', { class: 'btn', onclick: () => {
      const num = textField({ id: 'nc-num', label: 'מספר סעיף', mic: false, placeholder: 'למשל 01.2' });
      const dom = textField({ id: 'nc-dom', label: 'תחום', mic: false });
      const txt = textField({ id: 'nc-txt', label: 'נוסח ההנחיה', multiline: true, mic: false });
      const codes = textField({ id: 'nc-codes', label: 'מילות קוד', hint: '(מופרדות בפסיק)', mic: false });
      const close = sheet('סעיף חדש (נוסף ידנית)', h('div', { class: 'stack' }, num, dom, txt, codes), [h('button', { class: 'btn', onclick: () => close() }, 'ביטול'), h('button', { class: 'btn primary', onclick: () => {
        if (!num.input.value.trim()) return toast('צריך מספר סעיף');
        settings.customClauses.push({ id: 'custom-' + uid(), list: '*', chapter: '', chapterName: dom.input.value, domain: dom.input.value, num: num.input.value.trim(), text: txt.input.value.trim(), manual: true, types: ['*'], codes: codes.input.value.split(',').map(s => s.trim()).filter(Boolean), findings: [], askLocation: true });
        saveSettings(); loadData().then(() => { close(); toast('הסעיף נוסף'); }); } }, 'הוסף')]);
    } }, '＋ סעיף חדש');
    return h('div', { class: 'stack' }, q, box, addBtn);
  };
  const backup = h('div', { class: 'row' },
    h('button', { class: 'btn', onclick: async () => {
      const data = { settings, inspections: await DB.all('inspections'), institutions: await DB.all('institutions'), photos: await DB.all('photos'), exportedAt: new Date().toISOString() };
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' }); const name = `mavdak-backup-${today()}.json`;
      const dl = window.claude && window.claude.use ? await window.claude.use('downloads').catch(() => null) : null;
      if (dl) { try { await dl.save({ filename: name, data: blob }); } catch (e) {} }
      else { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); setTimeout(() => a.remove(), 2000); }
    } }, 'ייצוא גיבוי'),
    h('button', { class: 'btn', onclick: async () => {
      const f = await pickFiles($('#jsonInput')); if (!f.length) return;
      try { const data = JSON.parse(await f[0].text());
        confirmSheet('לייבא גיבוי?', `הקובץ מכיל ${data.inspections?.length || 0} מבדקים. מבדקים קיימים עם אותו מזהה יוחלפו.`, 'ייבא', async () => {
          for (const i of data.inspections || []) await DB.put('inspections', i); for (const i of data.institutions || []) await DB.put('institutions', i); for (const p of data.photos || []) await DB.put('photos', p);
          if (data.settings) { settings = Object.assign(defaultSettings(), data.settings); saveSettings(); await loadData(); }
          state.inspections = await DB.all('inspections'); state.institutions = await DB.all('institutions'); toast('הגיבוי יובא'); renderSettings(); }, false);
      } catch (e) { toast('הקובץ אינו גיבוי תקין'); }
    } }, 'ייבוא גיבוי'));

  screen(topbar('הגדרות', { back: () => go('home') }), [
    h('div', { class: 'card' }, h('h3', {}, 'גודל הטקסט'),
      h('div', { class: 'seg' }, SIZES.map((s, i) => h('button', { class: 'btn' + (settings.fontSize === i ? ' on' : ''), style: `font-size:${s}`, 'aria-pressed': settings.fontSize === i, onclick: () => { settings.fontSize = i; saveSettings(); renderSettings(); } }, SIZE_NAMES[i])))),
    h('div', { class: 'card' }, h('h3', {}, 'גופן'),
      h('div', { class: 'seg' }, Object.keys(FONTS).map(k => h('button', { class: 'btn' + (settings.font === k ? ' on' : ''), style: `font-family:${FONTS[k]}`, 'aria-pressed': settings.font === k, onclick: () => { settings.font = k; saveSettings(); renderSettings(); } }, FONT_NAMES[k])))),
    h('div', { class: 'card' }, h('h3', {}, 'צבעים'),
      h('div', { class: 'seg' }, [['auto', 'לפי המכשיר'], ['normal', 'רגיל'], ['sun', '☀ שמש (ניגודיות מלאה)'], ['dark', '🌙 כהה (מקלטים)']].map(([k, l]) => h('button', { class: 'btn' + (settings.mode === k ? ' on' : ''), 'aria-pressed': settings.mode === k, onclick: () => { settings.mode = k; saveSettings(); renderSettings(); } }, l)))),
    h('div', { class: 'card' }, h('h3', {}, 'פרטי הבודק'), tf('name', 'שם מלא'), tf('license', 'מספר רישום (מ.ר)', { inputmode: 'numeric' }), tf('business', 'שם העסק'), tf('phone', 'טלפון', { type: 'tel' }), tf('email', 'דוא"ל', { type: 'email' }), imgPick('logo', 'לוגו (לכותרת הדוח)'), imgPick('stamp', 'חותמת וחתימה (לדף ההצהרה)')),
    h('details', { class: 'card' }, h('summary', {}, 'מסמכי הקדמה לדוח'), h('p', { class: 'muted small' }, 'הטקסט הקבוע בתחילת הדוח, לפי סוג מוסד.'), introEditor()),
    h('details', { class: 'card' }, h('summary', {}, 'רשימה מנחה: מילות קוד ונוסחים'), clauseEditor()),
    h('div', { class: 'card' }, h('h3', {}, 'גיבוי והעברה בין מכשירים'), h('p', { class: 'muted small' }, 'הקובץ כולל את כל המבדקים, התמונות וההגדרות. אפשר לייבא אותו במחשב או בטלפון אחר.'), backup),
    h('p', { class: 'muted small' }, `${CLAUSES.length} סעיפים ברשימה המנחה · גרסה 0.1`)
  ]);
}

/* ---------- ניתוב ---------- */
function render() {
  if (window.FIRE_SCREENS && window.FIRE_SCREENS[state.screen]) return window.FIRE_SCREENS[state.screen](state.params);
  ({ home: renderHome, new: renderNew, capture: renderCapture, list: renderList, summary: renderSummary, history: renderHistory, settings: renderSettings }[state.screen] || renderHome)();
}
window.APP = { h, $, go, screen, topbar, textField, micButton, sheet, confirmSheet, toast, DB, state, pickFiles, readImage, uid, today, fmtDate, dataUrlToBytes, typeInfo, get settings() { return settings; }, saveSettings, grouped };
window.addEventListener('error', e => { console.error(e.error || e.message); });
(async () => {
  try { await DB.open(); state.inspections = await DB.all('inspections'); state.institutions = await DB.all('institutions'); }
  catch (e) { app.append(h('div', { class: 'content' }, h('div', { class: 'card' }, h('p', {}, 'האחסון המקומי לא זמין בדפדפן הזה (אולי מצב פרטי). פתח את האפליקציה בדפדפן רגיל.')))); return; }
  try { await loadData(); } catch (e) { app.append(h('div', { class: 'content' }, h('div', { class: 'card' }, h('p', {}, 'טעינת הרשימה המנחה נכשלה: ' + e.message)))); return; }
  render();
})();
})();
