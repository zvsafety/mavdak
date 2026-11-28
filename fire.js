/* לשונית כיבוי אש: טופס 1 (גלגלונים וזרנוקים, ת"י 2206/365) וטופס 2 (מטפים מיטלטלים, ת"י 129 חלק 1).
   הטפסים הרשמיים של כבאות והצלה משמשים כרקע, והאפליקציה ממלאת עליהם את הנתונים ומפיקה Word. */
(() => {
'use strict';
const A = window.APP;
const { h, $, go, screen, topbar, textField, sheet, confirmSheet, toast, DB, state, pickFiles, readImage, uid, today, fmtDate } = A;

const EXT_TYPES = ['אבקה 6 ק"ג', 'אבקה 3 ק"ג', 'אבקה 1 ק"ג', 'אבקה 12 ק"ג', 'CO2 5 ק"ג', 'CO2 2 ק"ג', 'מים 9 ל\'', 'קצף 6 ל\'', 'הלון'];
const EXT_SIZES = ['6 ק"ג', '3 ק"ג', '1 ק"ג', '12 ק"ג', '5 ק"ג', '2 ק"ג', '9 ל\'', '6 ל\''];
const MAKERS = ['דוד כיבוי', 'אלקטרו-כיבוי', 'ליאור', 'אמיר', 'עופר', 'FIREX'];
const TESTS = ['שוטפת שנתית', 'יסודית', 'לחץ'];

const fireSettings = () => { const s = A.settings; s.fire = s.fire || {}; const c = s.consultant || {}; return Object.assign({ name: c.name || '', idNumber: '', approvalNo: '', stamp: null, company: c.business || '' }, s.fire); };
const saveFire = patch => { Object.assign(A.settings.fire = A.settings.fire || {}, patch); A.saveSettings(); };

/* ---------- נתונים ---------- */
let fireList = [];
async function loadList() { fireList = (await DB.all('fire')).sort((a, b) => b.updatedAt - a.updatedAt); }
async function save(f) { f.updatedAt = Date.now(); await DB.put('fire', f); }
const newFire = inst => ({ id: uid(), createdAt: Date.now(), updatedAt: Date.now(), status: 'draft', institutionId: inst.id || null,
  institution: Object.assign({}, inst), date: today(), fileNo: '', businessName: inst.name || '', businessNature: 'מוסד חינוך', businessId: '',
  address: { city: '', street: inst.address || '', houseNo: '', zip: '', pob: '' }, contact: { name: '', role: '', phone: '', email: '' },
  stations: [], checks: { hoses: true, couplings: true, nozzles: true, reels: true, other: '' }, extinguishers: [], notes: '' });

/* ---------- מסכים ---------- */
function fireHome() {
  loadList().then(() => {
    screen(topbar('כיבוי אש', { back: () => go('home') }), [
      h('p', { class: 'question' }, 'מה עושים עכשיו?'),
      h('button', { class: 'btn big primary', onclick: () => go('fireNew') }, h('span', { class: 'ico' }, '＋'), 'בדיקת כיבוי אש חדשה'),
      fireList.length ? h('p', { class: 'muted' }, 'בדיקות קודמות:') : h('p', { class: 'muted' }, 'עדיין אין בדיקות כיבוי אש.'),
      fireList.map(f => h('div', { class: 'card' },
        h('div', { class: 'row', style: 'align-items:center' }, h('div', { style: 'flex:1' }, h('h3', {}, f.businessName || f.institution.name), h('p', { class: 'muted small' }, `${fmtDate(f.date)} · ${f.stations.length} עמדות · ${f.extinguishers.length} מטפים${f.status === 'final' ? ' · הופקו טפסים' : ''}`)),
          h('button', { class: 'btn primary', style: 'flex:0 0 auto', onclick: () => { state.fire = f; go('fireMain'); } }, 'פתח')),
        h('button', { class: 'btn danger', onclick: () => confirmSheet('למחוק את הבדיקה?', f.businessName, 'מחק', async () => { await DB.del('fire', f.id); fireHome(); }) }, 'מחק')))
    ]);
  });
}
function fireNew() {
  const list = state.institutions.slice().sort((a, b) => (b.lastUsed || 0) - (a.lastUsed || 0)).slice(0, 8);
  const start = async inst => { state.fire = newFire(inst); await save(state.fire); go('fireDetails'); };
  screen(topbar('בדיקת כיבוי אש', { back: () => go('fireHome') }), [
    h('p', { class: 'question' }, 'איזה מוסד / עסק?'),
    h('button', { class: 'btn big primary', onclick: () => start({ name: '', address: '' }) }, '＋ מוסד חדש'),
    list.length ? h('p', { class: 'muted' }, 'או מוסד שכבר נבדק:') : null,
    list.map(i => h('button', { class: 'btn list-btn', onclick: () => start(i) }, h('span', {}, i.name, h('br'), h('span', { class: 'small muted' }, [i.stage, i.network, i.address].filter(Boolean).join(' · '))), h('span', { class: 'ico' }, '←')))
  ]);
}
// השדות שסומנו בצהוב בטפסים של היועץ: שאלה אחת בכל מסך, לפי סדר הופעתן בטופס.
const DETAIL_STEPS = [
  { key: 'businessName', q: 'מה שם העסק / המוסד?', label: 'שם העסק', get: f => f.businessName, set: (f, v) => f.businessName = v },
  { key: 'businessNature', q: 'מהות העסק?', label: 'מהות העסק', get: f => f.businessNature, set: (f, v) => f.businessNature = v, chips: ['מוסד חינוך', 'בית ספר', 'גן ילדים', 'מעון', 'משרדים', 'מסחר'] },
  { key: 'businessId', q: 'ח.פ / ע.מ / ע.ר / ת"ז של העסק?', label: 'מספר', get: f => f.businessId, set: (f, v) => f.businessId = v, inputmode: 'numeric', mic: false },
  { key: 'city', q: 'באיזה יישוב?', label: 'יישוב', get: f => f.address.city, set: (f, v) => f.address.city = v },
  { key: 'street', q: 'רחוב ומספר?', label: 'רחוב ומספר (או גוש, חלקה, מגרש)', get: f => f.address.street, set: (f, v) => f.address.street = v },
  { key: 'contactName', q: 'מי איש הקשר במקום?', label: 'שם מלא', get: f => f.contact.name, set: (f, v) => f.contact.name = v },
  { key: 'contactRole', q: 'מה התפקיד שלו?', label: 'תפקיד', get: f => f.contact.role, set: (f, v) => f.contact.role = v, chips: ['מנהל/ת', 'אב בית', 'מזכירות', 'ממונה בטיחות'] },
  { key: 'contactPhone', q: 'מה הטלפון הנייד שלו?', label: 'טלפון נייד', get: f => f.contact.phone, set: (f, v) => f.contact.phone = v, type: 'tel', mic: false },
  { key: 'date', q: 'מתי הבדיקה?', label: 'תאריך הבדיקה', get: f => f.date, set: (f, v) => f.date = v || today(), type: 'date', mic: false }
];
const REQUIRED_LABELS = { businessName: 'שם העסק', businessNature: 'מהות העסק', businessId: 'ח.פ / ת"ז', city: 'יישוב', street: 'רחוב', contactName: 'שם איש הקשר', contactRole: 'תפקיד', contactPhone: 'טלפון', date: 'תאריך' };
function missingDetails(f) { return DETAIL_STEPS.filter(st => !String(st.get(f) || '').trim()).map(st => REQUIRED_LABELS[st.key]); }
function missingExt(e) {
  const m = []; if (!e.serial) m.push('מספר מוטבע'); if (!e.location) m.push('מיקום'); if (!e.type) m.push('סוג'); if (!e.size) m.push('גודל'); if (!e.maker) m.push('יצרן');
  if (!e.nextBasic) m.push('מועד בדיקה יסודית'); if (!e.nextPressure) m.push('מועד בדיקת לחץ'); if (!e.test) m.push('הבדיקה שבוצעה'); return m;
}
function fireDetails(params = {}) {
  const f = state.fire; if (!f) return go('fireHome');
  const i = params.step || 0; const st = DETAIL_STEPS[i];
  const bar = h('div', { class: 'steps' }, DETAIL_STEPS.map((_, k) => h('i', { class: k <= i ? 'on' : '' })));
  const field = textField({ id: 'fd-' + st.key, label: st.label, value: st.get(f) || '', type: st.type, inputmode: st.inputmode, mic: st.mic });
  const chips = st.chips ? h('div', { class: 'chips' }, st.chips.map(c => h('button', { class: 'chip', onclick: () => { field.input.value = c; } }, c))) : null;
  const next = async () => { st.set(f, field.input.value.trim()); await save(f); if (i + 1 < DETAIL_STEPS.length) go('fireDetails', { step: i + 1 }); else go('fireMain', { tab: 'stations' }); };
  field.input.addEventListener('keydown', e => { if (e.key === 'Enter' && st.type !== 'date') { e.preventDefault(); next(); } });
  screen(topbar('פרטי הנכס', { back: () => i === 0 ? go('fireHome') : go('fireDetails', { step: i - 1 }) }), [
    bar, h('p', { class: 'question' }, st.q), field, chips,
    h('p', { class: 'muted small' }, 'השדה נכנס ישירות לטופס. בטופס 2 (מטפים) כל השדות האלה חובה; אפשר להשלים גם אחר כך.')
  ], h('div', { class: 'bottombar' }, h('button', { class: 'btn', onclick: () => go('fireMain', { tab: 'stations' }) }, 'השאר לאחר כך'), h('button', { class: 'btn primary', onclick: next }, i + 1 < DETAIL_STEPS.length ? 'המשך' : 'התחל בדיקה')));
  setTimeout(() => field.input.focus(), 60);
}
// פרטים שאינם חובה (לא בצהוב): מס' תיק, מיקוד, ת"ד, דוא"ל
function fireExtras() {
  const f = state.fire; if (!f) return go('fireHome');
  const tf = (obj, key, label, extra = {}) => textField(Object.assign({ id: 'fx-' + key, label, value: obj[key], mic: false, oninput: v => { obj[key] = v; save(f); } }, extra));
  screen(topbar('פרטים נוספים (רשות)', { back: () => go('fireMain', { tab: 'out' }) }), [
    h('div', { class: 'card' }, tf(f, 'fileNo', 'מס\' תיק ברשות הכבאות', { inputmode: 'numeric' }), tf(f.address, 'zip', 'מיקוד', { inputmode: 'numeric' }), tf(f.address, 'pob', 'ת"ד'), tf(f.contact, 'email', 'דוא"ל של איש הקשר', { type: 'email' })),
    h('div', { class: 'card' }, h('h3', {}, 'השדות העיקריים'), DETAIL_STEPS.map((st, i) => h('button', { class: 'btn list-btn', onclick: () => go('fireDetails', { step: i }) }, h('span', {}, st.label, ': ', h('strong', {}, st.key === 'date' ? fmtDate(st.get(f)) : (st.get(f) || '—'))), h('span', { class: 'ico' }, '✎'))))
  ]);
}
function fireMain(params = {}) {
  const f = state.fire; if (!f) return go('fireHome');
  const tab = params.tab || 'stations';
  const tabs = h('div', { class: 'seg', style: 'grid-template-columns:1fr 1fr 1fr' },
    [['stations', `עמדות (${f.stations.length})`], ['ext', `מטפים (${f.extinguishers.length})`], ['out', 'טפסים']].map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' on' : ''), 'aria-pressed': tab === k, onclick: () => go('fireMain', { tab: k }) }, l)));
  let content = [tabs], bottom = null;
  const usedLocs = [...new Set(f.stations.map(s => s.location).concat(f.extinguishers.map(e => e.location)).filter(Boolean))];

  if (tab === 'stations') {
    content.push(h('p', { class: 'muted small' }, 'טופס 1: עמדות כיבוי אש (גלגלונים וזרנוקים). בכל עמדה: 2 זרנוקי בד 2", מזנק 2", ארון ציוד וגלגלון.'));
    if (!f.stations.length) content.push(h('div', { class: 'card' }, h('p', {}, 'עדיין אין עמדות.')));
    f.stations.forEach((s, i) => content.push(h('div', { class: 'card finding', onclick: () => editStation(s) },
      h('div', { class: 'serial' }, i + 1),
      h('div', { class: 'stack', style: 'gap:4px' }, h('strong', {}, s.location || 'ללא מיקום'),
        h('div', { class: 'chips' }, [['hose', 'זרנוקים'], ['nozzle', 'מזנק'], ['cabinet', 'ארון'], ['reel', 'גלגלון']].map(([k, l]) => h('span', { class: 'chip' + (s[k] ? ' sel' : ''), style: 'min-height:36px;padding:4px 10px;font-size:.85em' + (s[k] ? '' : ';text-decoration:line-through;opacity:.7') }, (s[k] ? '✓ ' : '✗ ') + l))),
        s.notes ? h('p', { class: 'muted small' }, s.notes) : null))));
    content.push(h('div', { class: 'card' }, h('h3', {}, 'אישור כללי (סעיף 1 בטופס)'), h('div', { class: 'chips' },
      [['hoses', 'זרנוקים תקינים'], ['couplings', 'מצמדים תקינים'], ['nozzles', 'מזנקים תקינים'], ['reels', 'גלגלונים תקינים']].map(([k, l]) => h('button', { class: 'chip' + (f.checks[k] ? ' on' : ''), 'aria-pressed': !!f.checks[k], onclick: async () => { f.checks[k] = !f.checks[k]; await save(f); go('fireMain', { tab }); } }, l))),
      textField({ id: 'fc-other', label: 'אחר', hint: '(מזענק, תותח מים, גלגלונים שהותקנו לפני 2013)', value: f.checks.other, oninput: v => { f.checks.other = v; save(f); } })));
    bottom = h('div', { class: 'bottombar' }, h('button', { class: 'btn primary', onclick: () => editStation(null) }, '＋ עמדה'));
  } else if (tab === 'ext') {
    content.push(h('p', { class: 'muted small' }, 'טופס 2: מטפים מיטלטלים לפי ת"י 129 חלק 1.'));
    if (!f.extinguishers.length) content.push(h('div', { class: 'card' }, h('p', {}, 'עדיין אין מטפים.')));
    f.extinguishers.forEach((e, i) => content.push(h('div', { class: 'card finding', onclick: () => editExt(e) },
      h('div', { class: 'serial' }, i + 1),
      h('div', { class: 'stack', style: 'gap:4px' },
        h('div', { class: 'row', style: 'align-items:center' }, h('strong', { style: 'flex:1' }, e.location || 'ללא מיקום'), h('span', { class: 'badge', 'data-p': e.ok ? '2' : '0', style: 'flex:0 0 auto;font-size:.8em' }, e.ok ? 'תקין' : 'לא תקין')),
        h('p', { class: 'muted small' }, [e.type, e.maker, e.serial ? 'מס\' ' + e.serial : ''].filter(Boolean).join(' · ')),
        h('p', { class: 'muted small' }, `בדיקה יסודית: ${e.nextBasic || '—'} · לחץ: ${e.nextPressure || '—'}`)))));
    bottom = h('div', { class: 'bottombar' }, h('button', { class: 'btn primary', onclick: () => editExt(null) }, '＋ מטף'));
  } else {
    const fs = fireSettings();
    const status = h('div', { class: 'stack' });
    content.push(h('div', { class: 'card' }, h('h3', {}, f.businessName || f.institution.name), h('p', { class: 'muted' }, `${fmtDate(f.date)} · ${f.stations.length} עמדות · ${f.extinguishers.length} מטפים`),
      h('button', { class: 'btn', onclick: () => go('fireExtras') }, 'עריכת פרטי הנכס ואיש הקשר')));
    const missD = missingDetails(f), missE = f.extinguishers.map((e, i) => [i + 1, missingExt(e)]).filter(x => x[1].length);
    if (missD.length || missE.length) content.push(h('div', { class: 'card', style: 'border-color:var(--p1)' }, h('h3', {}, 'חסר לטופס 2 (חובה)'), missD.length ? h('p', {}, 'פרטי הנכס: ' + missD.join(', ')) : null, missE.map(([n, m]) => h('p', {}, `מטף ${n}: ${m.join(', ')}`)), h('p', { class: 'muted small' }, 'טופס 1 אפשר להפיק גם בלי כל השדות.')));
    content.push(h('div', { class: 'card' }, h('h3', {}, 'פרטי הבודק בטפסים'), h('p', { class: 'small' }, `${fs.name || '—'} · ת.ז. ${fs.idNumber || '—'} · מס' אישור ${fs.approvalNo || '—'}`), h('button', { class: 'btn', onclick: () => go('fireSettings') }, 'עריכה')));
    content.push(h('div', { class: 'card' }, h('h3', {}, 'הפקת הטפסים'), h('p', { class: 'muted small' }, 'כל טופס יוצא כקובץ Word עם שני עמודים: הטופס הרשמי ממולא, והנספח עם הטבלה.'),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => exportForm(f, 1, status) }, '📄 טופס 1 – גלגלונים'), h('button', { class: 'btn primary', onclick: () => exportForm(f, 2, status) }, '📄 טופס 2 – מטפים')),
      h('button', { class: 'btn', onclick: () => exportForm(f, 0, status) }, '📤 שתף את שני הטפסים')));
    content.push(status);
  }
  screen(topbar(f.businessName || f.institution.name || 'כיבוי אש', { back: () => go('fireHome') }), content, bottom);
}

function editStation(st) {
  const f = state.fire; const isNew = !st;
  st = st || { id: uid(), location: '', hose: true, nozzle: true, cabinet: true, reel: true, notes: '' };
  const usedLocs = [...new Set(f.stations.map(s => s.location).concat(f.extinguishers.map(e => e.location)).filter(Boolean))];
  const loc = textField({ id: 'st-loc', label: 'מיקום העמדה', value: st.location, placeholder: 'למשל: מסדרון קומה 1' });
  const chips = h('div', { class: 'chips' }, usedLocs.map(l => h('button', { class: 'chip', onclick: () => { loc.input.value = l; } }, l)));
  const toggles = h('div', { class: 'chips' }, [['hose', 'זרנוק בד 2" ×2'], ['nozzle', 'מזנק 2"'], ['cabinet', 'ארון ציוד'], ['reel', 'גלגלון כיבוי']].map(([k, l]) => h('button', { class: 'chip' + (st[k] ? ' on' : ''), 'aria-pressed': !!st[k], onclick: e => { st[k] = !st[k]; e.currentTarget.classList.toggle('on', st[k]); e.currentTarget.setAttribute('aria-pressed', st[k]); } }, l)));
  const notes = textField({ id: 'st-notes', label: 'הערות', value: st.notes });
  const close = sheet(isNew ? 'עמדת כיבוי חדשה' : 'עריכת עמדה', h('div', { class: 'stack' }, loc, chips, h('p', { style: 'font-weight:600' }, 'קיים בעמדה (לחיצה מבטלת):'), toggles, notes),
    [isNew ? h('button', { class: 'btn', onclick: () => close() }, 'ביטול') : h('button', { class: 'btn danger', onclick: async () => { close(); f.stations = f.stations.filter(x => x !== st); await save(f); go('fireMain', { tab: 'stations' }); } }, 'מחק'),
     h('button', { class: 'btn primary', onclick: async () => { st.location = loc.input.value.trim(); st.notes = notes.input.value.trim(); if (isNew) f.stations.push(st); await save(f); close(); toast('העמדה נשמרה ✓'); go('fireMain', { tab: 'stations' }); } }, 'שמור')]);
}
function monthField(id, label, value) {
  // חודש ושנה: שני בוררים גדולים במקום הקלדה
  const now = new Date(); const [m0, y0] = (value || '').split('/');
  const month = h('select', { id: id + '-m', 'aria-label': 'חודש' }, h('option', { value: '' }, 'חודש'), Array.from({ length: 12 }, (_, i) => h('option', { value: String(i + 1).padStart(2, '0'), selected: m0 === String(i + 1).padStart(2, '0') }, String(i + 1))));
  const year = h('select', { id: id + '-y', 'aria-label': 'שנה' }, h('option', { value: '' }, 'שנה'), Array.from({ length: 8 }, (_, i) => { const y = String(now.getFullYear() - 1 + i); return h('option', { value: y, selected: y0 === y }, y); }));
  const w = h('label', { class: 'field' }, h('span', {}, label), h('div', { class: 'row' }, month, year));
  w.value = () => month.value && year.value ? `${month.value}/${year.value}` : '';
  return w;
}
function editExt(ex) {
  const f = state.fire; const isNew = !ex;
  const last = f.extinguishers[f.extinguishers.length - 1];
  const ny = new Date(); const nextYear = `${String(ny.getMonth() + 1).padStart(2, '0')}/${ny.getFullYear() + 1}`;
  ex = ex || { id: uid(), serial: '', location: '', type: last ? last.type : EXT_TYPES[0], size: last ? last.size : EXT_SIZES[0], maker: last ? last.maker : '', nextBasic: nextYear, nextPressure: last ? last.nextPressure : '', ok: true, test: 'שוטפת שנתית', notes: '' };
  const usedLocs = [...new Set(f.extinguishers.map(e => e.location).concat(f.stations.map(s => s.location)).filter(Boolean))];
  const serial = textField({ id: 'ex-serial', label: 'מספר מוטבע על המטף', value: ex.serial, mic: false });
  const loc = textField({ id: 'ex-loc', label: 'מיקום המטף', value: ex.location, placeholder: 'למשל: כיתה 3, מטבח' });
  const locChips = h('div', { class: 'chips' }, usedLocs.slice(0, 10).map(l => h('button', { class: 'chip', onclick: () => { loc.input.value = l; } }, l)));
  const chipPick = (label, options, cur, onpick, allowFree) => {
    const row = h('div', { class: 'chips' });
    const draw = () => { row.innerHTML = ''; options.forEach(o => row.append(h('button', { class: 'chip' + (cur.v === o ? ' on' : ''), onclick: () => { cur.v = o; draw(); if (free) free.input.value = o; } }, o))); };
    const free = allowFree ? textField({ id: 'ex-' + label, label: '', value: cur.v, mic: false, oninput: v => { cur.v = v; draw(); } }) : null;
    draw();
    return h('div', { class: 'stack', style: 'gap:6px' }, h('p', { style: 'font-weight:600' }, label), row, free);
  };
  const type = { v: ex.type }, size = { v: ex.size }, maker = { v: ex.maker }, test = { v: ex.test }, ok = { v: ex.ok };
  const okRow = h('div', { class: 'seg' }, [[true, '✓ תקין'], [false, '✗ לא תקין']].map(([v, l]) => h('button', { class: 'btn' + (ok.v === v ? ' on' : ''), onclick: e => { ok.v = v; okRow.querySelectorAll('.btn').forEach(b => b.classList.remove('on')); e.currentTarget.classList.add('on'); } }, l)));
  const nb = monthField('ex-nb', 'מועד בדיקה יסודית הבאה', ex.nextBasic);
  const np = monthField('ex-np', 'מועד בדיקת לחץ הבאה', ex.nextPressure);
  const notes = textField({ id: 'ex-notes', label: 'הערות / פרטי הטיפול במטף', value: ex.notes });
  const close = sheet(isNew ? 'מטף חדש' : 'עריכת מטף', h('div', { class: 'stack' }, loc, locChips, serial, chipPick('סוג המטף', EXT_TYPES, type, null, true), chipPick('גודל נומינלי', EXT_SIZES, size, null, true), chipPick('יצרן', MAKERS, maker, null, true), nb, np, h('p', { style: 'font-weight:600' }, 'מצב'), okRow, chipPick('הבדיקה שבוצעה', TESTS, test, null, false), notes),
    [isNew ? h('button', { class: 'btn', onclick: () => close() }, 'ביטול') : h('button', { class: 'btn danger', onclick: async () => { close(); f.extinguishers = f.extinguishers.filter(x => x !== ex); await save(f); go('fireMain', { tab: 'ext' }); } }, 'מחק'),
     h('button', { class: 'btn primary', onclick: async () => { Object.assign(ex, { serial: serial.input.value.trim(), location: loc.input.value.trim(), type: type.v, size: size.v, maker: maker.v, nextBasic: nb.value(), nextPressure: np.value(), ok: ok.v, test: test.v, notes: notes.input.value.trim() }); const miss = missingExt(ex); if (miss.length) { toast('חסר: ' + miss.join(', ') + ' (חובה בטופס 2)'); return; } if (isNew) f.extinguishers.push(ex); await save(f); close(); toast('המטף נשמר ✓'); go('fireMain', { tab: 'ext' }); } }, 'שמור')]);
}
function fireSettingsScreen() {
  const fs = fireSettings();
  const tf = (key, label, extra = {}) => textField(Object.assign({ id: 'fs-' + key, label, value: fs[key], mic: false, oninput: v => saveFire({ [key]: v }) }, extra));
  const stampBox = h('div', { class: 'stack' });
  const drawStamp = () => { stampBox.innerHTML = ''; stampBox.append(h('p', { style: 'font-weight:600' }, 'חותמת וחתימה לטפסים'), fs.stamp ? h('div', { class: 'thumb', style: 'width:200px;height:110px' }, h('img', { src: fs.stamp.dataUrl, alt: 'חותמת' })) : h('p', { class: 'muted' }, 'עדיין לא נבחרה חותמת. לחץ "החלף חותמת" ובחר את תמונת החותמת מהטלפון.'),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: async () => { const f = await pickFiles($('#imgInput')); if (!f.length) return; const im = await readImage(f[0], 800, .92); saveFire({ stamp: im }); fs.stamp = im; drawStamp(); } }, 'החלף חותמת'), fs.stamp ? h('button', { class: 'btn', onclick: () => { saveFire({ stamp: null }); fs.stamp = null; drawStamp(); } }, 'חזרה לברירת המחדל') : null)); };
  drawStamp();
  screen(topbar('פרטי הבודק – כיבוי אש', { back: () => go('fireMain', { tab: 'out' }) }), [
    h('div', { class: 'card' }, tf('name', 'שם מלא (כפי שמופיע בטפסים)'), tf('idNumber', 'תעודת זהות', { inputmode: 'numeric' }), tf('approvalNo', 'מס\' אישור מבקר מטפים', { inputmode: 'numeric' }), tf('company', 'שם החברה (אם הבודק מועסק ע"י חברה)')),
    h('div', { class: 'card' }, stampBox)
  ]);
}

/* ---------- ציור הטפסים ---------- */
function loadImg(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('image ' + src)); im.src = src; }); }
async function renderPage(src, draw) {
  const im = await loadImg(src);
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const ctx = c.getContext('2d'); ctx.drawImage(im, 0, 0);
  ctx.direction = 'rtl'; ctx.fillStyle = '#0b2a8a'; // כחול כתב יד, כדי שהמילוי יובחן מהטופס
  const W = c.width, H = c.height;
  const api = {
    // טקסט ממורכז בין x1 ל-x2 (שברים), בגובה y (שבר), גודל יחסי לגובה העמוד
    text(t, x1, x2, y, size = 0.011, align = 'center', color = '#0b2a8a') {
      t = String(t == null ? '' : t); if (!t) return;
      ctx.fillStyle = color; ctx.textBaseline = 'middle';
      let px = Math.round(size * Math.max(W, H)); ctx.font = `${px}px Arial, "Noto Sans Hebrew", sans-serif`;
      const maxW = (x2 - x1) * W - 8;
      while (ctx.measureText(t).width > maxW && px > 8) { px -= 1; ctx.font = `${px}px Arial, sans-serif`; }
      ctx.textAlign = align;
      const x = align === 'center' ? (x1 + x2) / 2 * W : align === 'right' ? x2 * W - 4 : x1 * W + 4;
      ctx.fillText(t, x, y * H);
    },
    check(x, y, size = 0.012) { ctx.strokeStyle = '#0b2a8a'; ctx.lineWidth = Math.max(2, H * 0.0015); const s = size * H; ctx.beginPath(); ctx.moveTo(x * W - s / 2, y * H); ctx.lineTo(x * W - s / 8, y * H + s / 2); ctx.lineTo(x * W + s / 2, y * H - s / 2); ctx.stroke(); },
    strike(x1, x2, y) { ctx.strokeStyle = '#0b2a8a'; ctx.lineWidth = Math.max(2, H * 0.0012); ctx.beginPath(); ctx.moveTo(x1 * W, y * H); ctx.lineTo(x2 * W, y * H); ctx.stroke(); },
    ellipse(x1, x2, y, ry = 0.012) { ctx.strokeStyle = '#0b2a8a'; ctx.lineWidth = Math.max(2, H * 0.0012); ctx.beginPath(); ctx.ellipse((x1 + x2) / 2 * W, y * H, (x2 - x1) / 2 * W, ry * H, 0, 0, Math.PI * 2); ctx.stroke(); },
    async image(dataUrl, cx, cy, maxW, maxH) { if (!dataUrl) return; try { const im = await loadImg(dataUrl); const r = Math.min(maxW * W / im.width, maxH * H / im.height); const w = im.width * r, hh = im.height * r; ctx.drawImage(im, cx * W - w / 2, cy * H - hh / 2, w, hh); } catch (e) {} }
  };
  await draw(api);
  const dataUrl = c.toDataURL('image/jpeg', 0.85);
  return { data: A.dataUrlToBytes(dataUrl), width: c.width, height: c.height, type: 'jpg', dataUrl };
}
const dateStr = iso => fmtDate(iso);
async function drawPage1(f, form) {
  const fs = fireSettings();
  const stamp = fs.stamp ? fs.stamp.dataUrl : '';
  const L = form === 1
    ? { date: 0.255, t1: 0.371, t2: 0.425, t3: 0.479, sec: 0.506, sig: 0.828 }
    : { date: 0.219, t1: 0.3373, t2: 0.3911, t3: 0.4453, sec: 0.4915, appr: 0.530, date2: 0.5845, sig: 0.806 };
  return renderPage(`forms/form${form}-p1.jpg`, async api => {
    api.text(dateStr(f.date), 0.09, 0.26, L.date);
    // פרטי בית הנכס
    api.text(f.fileNo, 0.692, 0.9515, L.t1); api.text(f.businessName, 0.5058, 0.692, L.t1); api.text(f.businessNature, 0.29, 0.5058, L.t1); api.text(f.businessId, 0.0722, 0.29, L.t1);
    // כתובת
    api.text(f.address.city, 0.775, 0.9515, L.t2); api.text(f.address.street, 0.4567, 0.775, L.t2);  api.text(f.address.zip, 0.245, 0.3935, L.t2); api.text(f.address.pob, 0.0722, 0.245, L.t2);
    // איש קשר
    api.text(f.contact.name, 0.692, 0.9515, L.t3); api.text(f.contact.role, 0.6085, 0.692, L.t3); api.text(f.contact.phone, 0.3935, 0.6085, L.t3); api.text(f.contact.email, 0.0722, 0.3935, L.t3, 0.0095);
    // הצהרה
    if (form === 1) { api.text(fs.name, 0.53, 0.69, L.sec); api.text(fs.idNumber, 0.32, 0.44, L.sec); } else { api.text(fs.name, 0.60, 0.75, L.sec); api.text(fs.idNumber, 0.40, 0.53, L.sec); }
    if (form === 1) {
      api.text(dateStr(f.date), 0.09, 0.21, L.sec);
      if (f.checks.hoses) api.check(0.896, 0.583); if (f.checks.couplings) api.check(0.896, 0.6125); if (f.checks.nozzles) api.check(0.896, 0.638); if (f.checks.reels) api.check(0.896, 0.6675);
      if (f.checks.other) { api.check(0.896, 0.761); api.text(f.checks.other, 0.1, 0.49, 0.761); }
    } else {
      api.strike(0.325, 0.378, L.sec); api.ellipse(0.10, 0.29, L.sec, 0.011);
      api.text(fs.approvalNo, 0.62, 0.79, L.appr); api.text(dateStr(f.date), 0.67, 0.79, L.date2);
    }
    await api.image(stamp, 0.695, L.sig - 0.004, 0.2, 0.05);
    if (fs.company) api.text(fs.company, 0.66, 0.92, L.sig + 0.038, 0.0105);
  });
}
async function drawPage2(f, form) {
  const fs = fireSettings();
  const stamp = fs.stamp ? fs.stamp.dataUrl : '';
  if (form === 1) {
    const rows = [0.2893, 0.3129, 0.3359, 0.3593, 0.3826, 0.4056, 0.4289, 0.4519, 0.4752, 0.4986, 0.5205, 0.5438, 0.5661, 0.588, 0.6103, 0.6322, 0.6545, 0.6768, 0.6987, 0.7207, 0.7426, 0.7652, 0.7871, 0.8091, 0.8317];
    const cols = { notes: [0.084, 0.3705], reel: [0.3705, 0.4545], cabinet: [0.4545, 0.539], nozzle: [0.539, 0.6145], hose: [0.6145, 0.687], loc: [0.687, 0.888], num: [0.888, 0.9305] };
    return renderPage('forms/form1-p2.jpg', async api => {
      api.text(f.fileNo, 0.54, 0.68, 0.17);
      f.stations.slice(0, rows.length - 1).forEach((s, i) => {
        const y = (rows[i] + rows[i + 1]) / 2; const sz = 0.0085;
        api.text(i + 1, ...cols.num, y, sz); api.text(s.location, ...cols.loc, y, sz);
        api.text(s.hose ? 'קיים' : 'לא קיים', ...cols.hose, y, sz); api.text(s.nozzle ? 'קיים' : 'לא קיים', ...cols.nozzle, y, sz);
        api.text(s.cabinet ? 'קיים' : 'לא קיים', ...cols.cabinet, y, sz); api.text(s.reel ? 'קיים' : 'לא קיים', ...cols.reel, y, sz);
        api.text(s.notes, ...cols.notes, y, sz, 'right');
      });
      await api.image(stamp, 0.13, 0.885, 0.16, 0.07);
    });
  }
  const rows = [0.3628, 0.3879, 0.413, 0.4385, 0.4632, 0.4887, 0.5134, 0.5389, 0.564, 0.5891, 0.6128, 0.6365, 0.6602, 0.6839, 0.7072, 0.7309, 0.7546, 0.7786, 0.802, 0.8253];
  const cols = { notes: [0.0283, 0.109], test: [0.109, 0.2047], bad: [0.2047, 0.244], ok: [0.244, 0.2805], press: [0.2805, 0.38], basic: [0.38, 0.4625], maker: [0.4625, 0.5515], size: [0.5515, 0.63], type: [0.63, 0.714], loc: [0.714, 0.862], serial: [0.862, 0.928], num: [0.928, 0.973] };
  const perPage = rows.length - 1; const pages = Math.max(1, Math.ceil(f.extinguishers.length / perPage));
  const out = [];
  for (let p = 0; p < pages; p++) {
    out.push(await renderPage('forms/form2-p2.jpg', async api => {
      api.text(f.businessName, 0.60, 0.86, 0.258); api.text(String(p + 1), 0.42, 0.56, 0.258); api.text(String(pages), 0.27, 0.37, 0.258);
      f.extinguishers.slice(p * perPage, (p + 1) * perPage).forEach((e, i) => {
        const y = (rows[i] + rows[i + 1]) / 2; const sz = 0.0085;
        api.text(p * perPage + i + 1, ...cols.num, y, sz); api.text(e.serial, ...cols.serial, y, sz); api.text(e.location, ...cols.loc, y, sz); api.text(e.type, ...cols.type, y, sz);
        api.text(e.size, ...cols.size, y, sz); api.text(e.maker, ...cols.maker, y, sz); api.text(e.nextBasic, ...cols.basic, y, sz); api.text(e.nextPressure, ...cols.press, y, sz);
        if (e.ok) api.check((cols.ok[0] + cols.ok[1]) / 2, y, 0.016); else api.check((cols.bad[0] + cols.bad[1]) / 2, y, 0.016);
        api.text(e.test, ...cols.test, y, 0.0075); api.text(e.notes, ...cols.notes, y, 0.007);
      });
      api.text(fs.name, 0.72, 0.86, 0.893); await api.image(stamp, 0.575, 0.882, 0.16, 0.06); api.text(dateStr(f.date), 0.10, 0.21, 0.893);
    }));
  }
  return out;
}
async function buildFormDoc(f, form) {
  const docx = window.docx;
  const { Document, Paragraph, ImageRun, PageOrientation } = docx;
  const p1 = await drawPage1(f, form);
  const p2 = await drawPage2(f, form); const pages2 = Array.isArray(p2) ? p2 : [p2];
  const img = (p, w, hh) => new Paragraph({ children: [new ImageRun({ type: 'jpg', data: p.data, transformation: { width: w, height: hh } })] });
  // A4: 794×1123 נקודות (96dpi) בניכוי שוליים קטנים
  return new Document({ sections: [
    { properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 300, bottom: 300, left: 300, right: 300 } } }, children: [img(p1, 754, 1066)] },
    ...pages2.map(p => ({ properties: { page: { size: { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE }, margin: { top: 300, bottom: 300, left: 300, right: 300 } } }, children: [img(p, 1066, 754)] }))
  ] });
}
async function exportForm(f, form, statusEl) {
  if (!window.docx) { toast('ספריית הדוח עדיין נטענת. נסה שוב בעוד רגע.'); return; }
  statusEl.innerHTML = ''; statusEl.append(h('div', { class: 'card' }, h('p', {}, '⏳ מכין את הטפסים…')));
  try {
    const forms = form === 0 ? [1, 2] : [form];
    if (forms.includes(2)) { const missD = missingDetails(f), missE = f.extinguishers.filter(e => missingExt(e).length); if (!f.extinguishers.length || missD.length || missE.length) { statusEl.innerHTML = ''; statusEl.append(h('div', { class: 'card', style: 'border-color:var(--p0)' }, h('p', {}, !f.extinguishers.length ? 'בטופס 2 צריך לפחות מטף אחד.' : 'בטופס 2 כל השדות חובה. חסר: ' + missD.concat(missE.map(e => 'מטף ב' + (e.location || 'ללא מיקום'))).join(', ')))); return; } }
    const files = [];
    for (const n of forms) {
      const doc = await buildFormDoc(f, n); const blob = await window.docx.Packer.toBlob(doc);
      const name = `טופס ${n} כיבוי אש - ${f.businessName || f.institution.name} - ${fmtDate(f.date).replace(/\//g, '.')}.docx`;
      files.push(new File([blob], name, { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    }
    let done = false;
    if (form === 0 && navigator.share && navigator.canShare && navigator.canShare({ files })) { try { await navigator.share({ files, title: 'טפסי כיבוי אש' }); done = true; } catch (e) { if (e.name === 'AbortError') done = true; } }
    if (!done) {
      const dl = window.claude && window.claude.use ? await window.claude.use('downloads').catch(() => null) : null;
      for (const file of files) {
        if (dl) { try { await dl.save({ filename: file.name, data: file }); } catch (e) {} }
        else { const a = h('a', { href: URL.createObjectURL(file), download: file.name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); await new Promise(r => setTimeout(r, 600)); }
      }
    }
    f.status = 'final'; await save(f);
    statusEl.innerHTML = ''; statusEl.append(h('div', { class: 'card' }, h('p', {}, '✓ הופק: ', files.map(x => h('div', {}, h('strong', {}, x.name))))));
  } catch (e) { console.error(e); statusEl.innerHTML = ''; statusEl.append(h('div', { class: 'card' }, h('p', {}, 'ההפקה נכשלה: ' + (e.message || e)))); }
}

window.FIRE_SCREENS = { fireHome, fireNew, fireDetails, fireExtras, fireMain, fireSettings: fireSettingsScreen };
window.FIRE_TEST = { buildFormDoc, drawPage1, drawPage2, newFire };
})();
