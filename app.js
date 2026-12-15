'use strict';
/* My Money v3 — student money manager
   Cloud mode: Firebase Auth + Firestore (users/{uid} meta doc, users/{uid}/tx/{id})
   Local mode: localStorage, single profile on this phone */
(() => {
const VERSION = '3.0.0';
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const ym = d => d.slice(0, 7);
const addM = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1); };
const daysIn = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo, 0).getDate(); };
const dateOf = s => new Date(s + 'T00:00:00');
const daysBetween = (a, b) => Math.round((dateOf(b) - dateOf(a)) / 864e5);
const addD = (s, n) => { const d = dateOf(s); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => +String(v ?? '').replace(/[^\d]/g, '') || 0;
const fmtN = n => Math.round(n).toLocaleString('en-US');
const won = n => (n < 0 ? '−' : '') + '₩' + fmtN(Math.abs(n));
const M = (n, cls = '') => `<span class="m ${cls}">${won(n)}</span>`;
const sum = (a, f = x => x.amount) => a.reduce((s, x) => s + (f(x) || 0), 0);
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };

/* ---------- i18n ---------- */
let L = lsGet('mm_lang') || ((navigator.language || 'en').startsWith('ko') ? 'ko' : (navigator.language || '').startsWith('bn') ? 'bn' : 'en');
const LOC = { en: 'en-US', ko: 'ko-KR', bn: 'bn-BD' };
function t(k, ...a) { let s = (I18N[L] && I18N[L][k]) ?? I18N.en[k] ?? k; a.forEach((v, i) => { s = s.split('{' + i + '}').join(v); }); return s; }
const monthName = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString(LOC[L], { month: 'long', year: 'numeric' }); };
const dayName = s => dateOf(s).toLocaleDateString(LOC[L], { weekday: 'short', month: 'short', day: 'numeric' });
const shortM = m => { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString(LOC[L], { month: 'short' }); };

/* ---------- categories ---------- */
const CATS = {
  exp: [['food', '#ef6c00'], ['cafe', '#8d6e63'], ['groceries', '#43a047'], ['transport', '#1e88e5'], ['rent', '#5e35b1'], ['bills', '#00897b'], ['phone', '#00acc1'], ['books', '#3949ab'], ['shopping', '#d81b60'], ['fun', '#f4511e'], ['health', '#e53935'], ['beauty', '#ab47bc'], ['gifts', '#c2185b'], ['travel', '#0277bd'], ['sendhome', '#00838f'], ['subs', '#6d4c41'], ['other', '#757575']],
  inc: [['job', '#2e7d32'], ['allowance', '#0277bd'], ['scholarship', '#6a1b9a'], ['giftin', '#c2185b'], ['refund', '#00897b'], ['otherin', '#757575']]
};
const CATMAP = Object.fromEntries([...CATS.exp, ...CATS.inc]);
const catName = k => t('c_' + k);
const catColor = k => CATMAP[k] || '#757575';
const catIcon = (k, type) => type === 'tr'
  ? `<span class="ci" style="background:#607d8b"><svg viewBox="0 0 24 24" style="width:18px;height:18px"><path d="M4 8h14l-3-3M20 16H6l3 3"/></svg></span>`
  : `<span class="ci" style="background:${catColor(k)}">${esc([...catName(k)][0] || '?')}</span>`;
const ACCENTS = ['#e4002b', '#1e63d6', '#0a8a46', '#7b3fe4', '#ef6c00', '#00838f', '#c2185b', '#222222'];

/* ---------- state ---------- */
const META = ['accts', 'budget', 'goals', 'recs', 'debts', 'chals', 'settings'];
let S = null, store = null, user = null, ready = { tx: false, meta: false }, started = false;
let tab = 'home', month = ym(today()), planTab = 'budget', hist = { q: '', type: 'all', acct: 'all' };
function defaults(name) {
  return {
    tx: [],
    accts: [{ id: 'cash', name: t('a_cash'), start: 0, color: '#43a047' }, { id: 'card', name: t('a_card'), start: 0, color: '#1e88e5' }, { id: 'tmoney', name: t('a_tmoney'), start: 0, color: '#fb8c00' }],
    budget: { total: 0, cats: {} }, goals: [], recs: [], debts: [], chals: [],
    settings: { lang: L, theme: 'auto', accent: '#e4002b', bdt: false, rate: 0.083, defAcct: 'card', name: name || '', created: today() }
  };
}
const metaOf = () => JSON.parse(JSON.stringify(Object.fromEntries(META.map(k => [k, S[k]]))));
const aName = a => (['cash', 'card', 'tmoney'].includes(a.id) && Object.values(I18N).some(d => d['a_' + a.id] === a.name)) ? t('a_' + a.id) : a.name;
const acctName = id => { const a = S.accts.find(x => x.id === id); return a ? aName(a) : '—'; };
const acctBal = a => a.start + sum(S.tx, x => x.type === 'inc' && x.acct === a.id ? x.amount : x.type !== 'inc' && x.acct === a.id ? -x.amount : x.type === 'tr' && x.to === a.id ? x.amount : 0);
const monthTx = m => S.tx.filter(x => x.date && x.date.startsWith(m));
const totals = list => ({ inc: sum(list.filter(x => x.type === 'inc')), exp: sum(list.filter(x => x.type === 'exp')) });

/* ---------- stores ---------- */
function LocalStore(key) {
  const persist = () => { try { localStorage.setItem(key, JSON.stringify(S)); } catch (e) { toast(t('saveFail')); } };
  return {
    kind: 'local',
    start() { let d = null; try { d = JSON.parse(lsGet(key)); } catch (e) {} if (d) { S = Object.assign(defaults(), d); S.settings = Object.assign(defaults().settings, d.settings); } else migrateV1(); ready = { tx: true, meta: true }; afterLoad(); },
    saveTx(x) { const i = S.tx.findIndex(y => y.id === x.id); i >= 0 ? S.tx[i] = x : S.tx.push(x); persist(); },
    bulkTx(list) { list.forEach(x => { const i = S.tx.findIndex(y => y.id === x.id); i >= 0 ? S.tx[i] = x : S.tx.push(x); }); persist(); },
    delTx(id) { S.tx = S.tx.filter(x => x.id !== id); persist(); },
    saveMeta() { persist(); },
    async wipe() { const n = S.settings.name; S = defaults(n); persist(); }
  };
}
function migrateV1() {
  try {
    const old = JSON.parse(lsGet('mm_tx') || 'null'); if (!old || !old.length) return;
    const map = { 'Food': 'food', 'Cafe': 'cafe', 'Transport': 'transport', 'Rent': 'rent', 'Phone': 'phone', 'Books': 'books', 'Shopping': 'shopping', 'Fun': 'fun', 'Health': 'health', 'Part-time job': 'job', 'Allowance': 'allowance', 'Scholarship': 'scholarship', 'Other income': 'otherin' };
    S.tx = old.map(o => ({ id: o.id, type: o.type, amount: o.amount, cat: map[o.cat] || (o.type === 'inc' ? 'otherin' : 'other'), acct: 'cash', note: o.note || '', date: o.date, at: o.at || Date.now() }));
    S.budget.total = +lsGet('mm_budget') || 0;
    store.saveMeta();
  } catch (e) {}
}
function FireStore(u) {
  const db = firebase.firestore(), ref = db.collection('users').doc(u.uid), col = ref.collection('tx');
  let timer = null, unsub = [];
  const fail = e => { console.error(e); toast(e.code === 'permission-denied' ? t('errPerm') : t('saveFail')); };
  const st = {
    kind: 'cloud',
    start() {
      unsub.push(col.onSnapshot(s => { S.tx = s.docs.map(d => Object.assign({}, d.data(), { id: d.id })); ready.tx = true; afterLoad(); }, fail));
      unsub.push(ref.onSnapshot(d => {
        const data = d.exists ? d.data() : null;
        if (data && data.meta) { if (!timer) { META.forEach(k => { if (data.meta[k] !== undefined) S[k] = data.meta[k]; }); S.settings = Object.assign(defaults().settings, S.settings); } }
        else if (!d.metadata.fromCache) st.saveMeta(true);
        else return;
        ready.meta = true; afterLoad();
      }, fail));
    },
    stop() { unsub.forEach(f => f()); unsub = []; },
    saveTx(x) { const { id, ...r } = x; col.doc(id).set(r).catch(fail); },
    async bulkTx(list) { for (let i = 0; i < list.length; i += 400) { const b = db.batch(); list.slice(i, i + 400).forEach(x => { const { id, ...r } = x; b.set(col.doc(id), r); }); await b.commit().catch(fail); } },
    delTx(id) { col.doc(id).delete().catch(fail); },
    saveMeta(now) {
      clearTimeout(timer);
      const go = () => { timer = null; ref.set({ meta: metaOf(), email: u.email || '', updated: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }).catch(fail); };
      if (now) go(); else timer = setTimeout(go, 600);
    },
    async wipe() {
      const s = await col.get();
      for (let i = 0; i < s.docs.length; i += 400) { const b = db.batch(); s.docs.slice(i, i + 400).forEach(d => b.delete(d.ref)); await b.commit(); }
      const n = S.settings.name; S = defaults(n); st.saveMeta(true);
    },
    async deleteAll() { await st.wipe(); await ref.delete(); }
  };
  return st;
}
const saveMeta = () => { store.saveMeta(); };

/* ---------- recurring ---------- */
function runRecurring() {
  const now = today(), cur = ym(now), made = [];
  let changed = false;
  S.recs.forEach(r => {
    if (!r.active) return;
    r.done = r.done || [];
    let m = r.from;
    let guard = 0;
    while (m <= cur && guard++ < 36) {
      const d = m + '-' + pad(Math.min(r.day, daysIn(m)));
      if (d <= now && !r.done.includes(m)) {
        const id = 'r' + r.id + '-' + m;
        if (!S.tx.some(x => x.id === id)) made.push({ id, type: r.type, amount: r.amount, cat: r.cat, acct: r.acct, note: r.note || '', date: d, at: Date.now(), rec: r.id });
        r.done.push(m); changed = true;
      }
      m = addM(m, 1);
    }
    if (r.done.length > 40) r.done = r.done.slice(-40);
  });
  if (made.length) { store.bulkTx(made); toast(t('recAdded', made.length)); }
  if (changed) saveMeta();
}

/* ---------- boot ---------- */
const hasFB = !!(window.FIREBASE_CONFIG && window.firebase);
let auth = null, pendingName = '';
function boot() {
  applyTheme('auto', lsGet('mm_accent') || '#e4002b');
  if (hasFB) {
    try {
      firebase.initializeApp(window.FIREBASE_CONFIG);
      auth = firebase.auth();
      firebase.firestore().enablePersistence({ synchronizeTabs: true }).catch(() => {});
      auth.getRedirectResult().catch(e => authErr(e));
      auth.onAuthStateChanged(u => { $('#splash').hidden = true; u ? startSession(u) : showAuth(); });
    } catch (e) { console.error(e); $('#splash').hidden = true; showAuth(); }
  } else {
    $('#splash').hidden = true;
    lsGet('mm_local_on') ? startLocal() : showAuth();
  }
  window.addEventListener('online', netState); window.addEventListener('offline', netState);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && started && ready.tx && ready.meta) { runRecurring(); render(); } });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}
function netState() { $('#offline').hidden = navigator.onLine || !store || store.kind !== 'cloud'; $('#offline').textContent = t('offlineBar'); }

function startSession(u) {
  if (store && store.stop) store.stop();
  user = u; started = false;
  S = defaults(u.displayName || pendingName || '');
  store = FireStore(u); ready = { tx: false, meta: false };
  withLock(() => { showApp(); store.start(); });
}
function startLocal(name) {
  user = { uid: 'local', email: '', displayName: name || '' };
  lsSet('mm_local_on', '1');
  S = defaults(name || ''); store = LocalStore('mm3_local'); ready = { tx: false, meta: false };
  withLock(() => { showApp(); store.start(); if (name) { S.settings.name = name; saveMeta(); } });
}
function afterLoad() {
  if (!(ready.tx && ready.meta)) return;
  L = S.settings.lang || L; lsSet('mm_lang', L);
  applyTheme(S.settings.theme, S.settings.accent);
  if (!started) { started = true; runRecurring(); }
  render();
}
function applyTheme(theme, accent) {
  const r = document.documentElement;
  if (theme === 'light' || theme === 'dark') r.dataset.theme = theme; else delete r.dataset.theme;
  r.style.setProperty('--acc', accent || '#e4002b');
  lsSet('mm_accent', accent);
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = accent || '#e4002b';
  r.lang = L;
}

/* ---------- auth screens ---------- */
let authMode = 'in';
function showAuth(msg) {
  $('#app').hidden = true; $('#lock').hidden = true; $('#auth').hidden = false;
  const langSel = `<div class="langRow"><select id="aLang" aria-label="Language">${['en', 'ko', 'bn'].map(l => `<option value="${l}" ${l === L ? 'selected' : ''}>${t('lang_' + l)}</option>`).join('')}</select></div>`;
  const brand = `<div class="brand"><div class="logo">₩</div><div><h1>My Money</h1><p>${t('tagline')}</p></div></div>`;
  if (!hasFB) {
    $('#auth').innerHTML = langSel + brand + `<form class="authCard" id="localF"><h3>${t('localTitle')}</h3><p class="mute small" style="margin:0">${t('localInfo')}</p>
      <label class="f">${t('yourName')}<input id="lName" autocomplete="name" maxlength="30" required></label>
      <button class="btn">${t('getStarted')}</button></form><p class="note">${t('localNote')}</p>`;
    $('#localF').onsubmit = e => { e.preventDefault(); startLocal($('#lName').value.trim()); };
  } else {
    const up = authMode === 'up', fg = authMode === 'forgot';
    $('#auth').innerHTML = langSel + brand + `<form class="authCard" id="authF" novalidate>
      ${fg ? '' : `<div class="seg"><button type="button" data-m="in" class="${!up ? 'on' : ''}">${t('signIn')}</button><button type="button" data-m="up" class="${up ? 'on' : ''}">${t('signUp')}</button></div>`}
      ${fg ? `<h3>${t('resetTitle')}</h3><p class="mute small" style="margin:0">${t('resetInfo')}</p>` : ''}
      ${up ? `<label class="f">${t('yourName')}<input id="aName" autocomplete="name" maxlength="30"></label>` : ''}
      <label class="f">${t('email')}<input id="aEmail" type="email" autocomplete="email" inputmode="email"></label>
      ${fg ? '' : `<label class="f">${t('password')}<input id="aPw" type="password" autocomplete="${up ? 'new-password' : 'current-password'}"></label>`}
      ${up ? `<label class="f">${t('password2')}<input id="aPw2" type="password" autocomplete="new-password"></label>` : ''}
      <div class="err" id="aErr" role="alert">${msg ? esc(msg) : ''}</div>
      <button class="btn" id="aGo">${fg ? t('sendLink') : up ? t('createAcct') : t('signIn')}</button>
      ${fg ? `<button type="button" class="link" data-m="in">${t('backSignIn')}</button>` : `${!up ? `<button type="button" class="link" data-m="forgot">${t('forgot')}</button>` : ''}
      <div class="or">${t('or')}</div>
      <button type="button" class="gbtn" id="gBtn"><svg viewBox="0 0 48 48"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>${t('google')}</button>`}
    </form><p class="note">${t('cloudNote')}</p>`;
    $('#authF').onsubmit = onAuthSubmit;
    document.querySelectorAll('#auth [data-m]').forEach(b => b.onclick = () => { authMode = b.dataset.m; showAuth(); });
    const g = $('#gBtn'); if (g) g.onclick = googleIn;
  }
  $('#aLang').onchange = e => { L = e.target.value; lsSet('mm_lang', L); document.documentElement.lang = L; showAuth(); };
}
function authErr(e) {
  const map = { 'auth/invalid-credential': 'eCred', 'auth/wrong-password': 'eCred', 'auth/user-not-found': 'eCred', 'auth/invalid-login-credentials': 'eCred', 'auth/email-already-in-use': 'eUsed', 'auth/weak-password': 'eWeak', 'auth/invalid-email': 'eEmail', 'auth/missing-email': 'eEmail', 'auth/network-request-failed': 'eNet', 'auth/too-many-requests': 'eMany', 'auth/popup-closed-by-user': '', 'auth/cancelled-popup-request': '', 'auth/unauthorized-domain': 'eDomain', 'auth/operation-not-allowed': 'eNotOn', 'auth/requires-recent-login': 'reLogin' };
  const k = map[e && e.code]; if (k === '') return;
  const el = $('#aErr'); const msg = k ? t(k) : t('eGeneric') + (e && e.code ? ' (' + e.code + ')' : '');
  if (el) el.textContent = msg; else toast(msg);
}
async function onAuthSubmit(e) {
  e.preventDefault();
  const err = $('#aErr'), btn = $('#aGo'); err.textContent = ''; err.className = 'err';
  const email = $('#aEmail').value.trim(), pw = $('#aPw') ? $('#aPw').value : '';
  if (!/^\S+@\S+\.\S+$/.test(email)) { err.textContent = t('eEmail'); return; }
  btn.disabled = true;
  try {
    if (authMode === 'forgot') { await auth.sendPasswordResetEmail(email); err.className = 'okmsg'; err.textContent = t('resetSent'); }
    else if (authMode === 'up') {
      const name = $('#aName').value.trim();
      if (!name) { err.textContent = t('eName'); return; }
      if (pw.length < 6) { err.textContent = t('eWeak'); return; }
      if (pw !== $('#aPw2').value) { err.textContent = t('eMatch'); return; }
      pendingName = name;
      const c = await auth.createUserWithEmailAndPassword(email, pw);
      await c.user.updateProfile({ displayName: name }).catch(() => {});
      c.user.sendEmailVerification().catch(() => {});
      if (S) { S.settings.name = name; saveMeta(); }
    } else { if (!pw) { err.textContent = t('eCred'); return; } await auth.signInWithEmailAndPassword(email, pw); }
  } catch (x) { authErr(x); }
  finally { btn.disabled = false; }
}
async function googleIn() {
  const p = new firebase.auth.GoogleAuthProvider();
  try { await auth.signInWithPopup(p); }
  catch (e) { if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment', 'auth/web-storage-unsupported'].includes(e.code)) { try { await auth.signInWithRedirect(p); } catch (x) { authErr(x); } } else authErr(e); }
}
async function signOut() {
  if (store && store.stop) store.stop();
  started = false; S = null; store = null;
  if (auth) await auth.signOut(); else { lsSet('mm_local_on', null); showAuth(); }
}

/* ---------- PIN lock ---------- */
async function hash(s) { try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); } catch (e) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return 'x' + h; } }
const pinKey = () => 'mm_pin_' + (user ? user.uid : '');
function withLock(go) {
  const saved = lsGet(pinKey());
  if (!saved) { go(); return; }
  pinPad(t('enterPin'), async p => { if (await hash(p + user.uid) === saved) { $('#lock').hidden = true; go(); return true; } return false; }, true);
}
function pinPad(title, onDone, isLock) {
  let pin = '';
  $('#auth').hidden = true; $('#app').hidden = true; $('#lock').hidden = false;
  const draw = (msg = '') => {
    $('#lock').innerHTML = `<div class="brand" style="justify-content:center"><div class="logo">₩</div></div><h2 style="text-align:center">${esc(title)}</h2>
      <div class="pinDots">${[0, 1, 2, 3].map(i => `<i class="${i < pin.length ? 'on' : ''}"></i>`).join('')}</div>
      <div class="err" style="text-align:center">${esc(msg)}</div>
      <div class="keypad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-k="${n}">${n}</button>`).join('')}<button class="blank" data-k="x" aria-label="Cancel">${isLock ? '' : '✕'}</button><button data-k="0">0</button><button class="blank" data-k="b" aria-label="Delete">⌫</button></div>
      ${isLock ? `<button class="link" id="pinOut" style="margin:24px auto 0;display:block">${t('forgotPin')}</button>` : ''}`;
    $('#lock').querySelectorAll('[data-k]').forEach(b => b.onclick = async () => {
      const k = b.dataset.k;
      if (k === 'b') pin = pin.slice(0, -1);
      else if (k === 'x') { if (!isLock) { $('#lock').hidden = true; $('#app').hidden = false; } return; }
      else if (pin.length < 4) pin += k;
      draw();
      if (pin.length === 4) { const ok = await onDone(pin); if (ok === false) { pin = ''; draw(t('wrongPin')); if (navigator.vibrate) navigator.vibrate(120); } }
    });
    const o = $('#pinOut'); if (o) o.onclick = () => { lsSet(pinKey(), null); $('#lock').hidden = true; signOut(); };
  };
  draw();
}
function setPin() {
  pinPad(t('newPin'), p1 => {
    pinPad(t('confirmPin'), async p2 => {
      if (p1 !== p2) { toast(t('pinMismatch')); $('#lock').hidden = true; $('#app').hidden = false; return true; }
      lsSet(pinKey(), await hash(p2 + user.uid)); $('#lock').hidden = true; $('#app').hidden = false; toast(t('pinSet')); render(); return true;
    });
    return true;
  });
}

/* ---------- app shell ---------- */
function showApp() {
  $('#auth').hidden = true; $('#lock').hidden = true; $('#app').hidden = false;
  netState();
  $('#view').innerHTML = `<div class="empty"><div class="ill">₩</div>${t('loading')}</div>`;
}
document.querySelectorAll('#nav button').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); window.scrollTo(0, 0); });
$('#prevM').onclick = () => { month = addM(month, -1); render(); };
$('#nextM').onclick = () => { month = addM(month, 1); render(); };
$('#fab').onclick = () => openTx();
$('#privBtn').onclick = () => { const on = !document.body.classList.contains('priv'); document.body.classList.toggle('priv', on); lsSet('mm_priv', on ? '1' : null); };
if (lsGet('mm_priv')) document.body.classList.add('priv');

function render() {
  if (!S || !ready.tx || !ready.meta) return;
  document.querySelectorAll('[data-t]').forEach(e => e.textContent = t(e.dataset.t));
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  $('#title').textContent = t('t_' + tab === 't_home' ? 'appName' : 't_' + tab);
  $('#monthBar').hidden = tab === 'more';
  $('#mLabel').textContent = monthName(month);
  $('#fab').hidden = tab === 'more';
  const v = { home: vHome, history: vHistory, stats: vStats, plan: vPlan, more: vMore }[tab];
  $('#view').innerHTML = v();
  bindView();
}

/* ---------- shared row ---------- */
function txRow(x) {
  const title = x.note || (x.type === 'tr' ? t('transfer') : catName(x.cat));
  const sub = x.type === 'tr' ? acctName(x.acct) + ' → ' + acctName(x.to) : (x.note ? catName(x.cat) + ' · ' : '') + acctName(x.acct);
  const cls = x.type === 'inc' ? 'in' : x.type === 'exp' ? 'out' : 'mute';
  const sign = x.type === 'inc' ? '+' : x.type === 'exp' ? '−' : '';
  return `<button class="row" data-tx="${esc(x.id)}">${catIcon(x.cat, x.type)}<span><div class="t">${esc(title)}</div><div class="s">${esc(sub)}${x.rec ? ' · ↻' : ''}</div></span><span class="a ${cls}"><span class="m">${sign}${won(x.amount).replace('−', '')}</span></span></button>`;
}
const sortTx = a => a.slice().sort((p, q) => q.date.localeCompare(p.date) || (q.at || 0) - (p.at || 0));
const bdtLine = n => S.settings.bdt ? `<div class="bdt m">≈ ৳${fmtN(n * (S.settings.rate || 0))}</div>` : '';

/* ---------- HOME ---------- */
function vHome() {
  const mt = monthTx(month), { inc, exp } = totals(mt), b = S.budget.total || 0;
  const now = today(), isNow = ym(now) === month, days = daysIn(month);
  const dn = isNow ? +now.slice(8) : (month < ym(now) ? days : 0);
  const left = b ? b - exp : inc - exp;
  const pct = b ? exp / b : inc ? exp / inc : 0;
  const hour = new Date().getHours();
  const greet = t(hour < 12 ? 'gm' : hour < 18 ? 'ga' : 'ge') + (S.settings.name ? ', ' + esc(S.settings.name) : '');
  const perDay = isNow && left > 0 ? t('perDay', `<span class="m">${won(left / (days - dn + 1))}</span>`, days - dn + 1) : '';
  let html = `<section class="hero">
    <div class="hi">${greet}</div>
    <div class="lbl">${b ? t('leftBudget') : t('leftIncome')}</div>
    <div class="big m">${won(left)}</div>${bdtLine(left)}
    <div class="hmeter"><i style="width:${Math.min(pct * 100, 100)}%"></i>${b && isNow ? `<b style="left:${dn / days * 100}%" title="${t('pace')}"></b>` : ''}</div>
    <div class="sub">${b ? t('ofBudget', `<span class="m">${won(exp)}</span>`, `<span class="m">${won(b)}</span>`) : `<button class="chip" id="setBudgetQuick" style="background:rgb(255 255 255/.2);color:#fff">${t('setBudget')}</button>`}</div>
    ${perDay ? `<div class="sub" style="margin-top:4px">${perDay}</div>` : ''}
    ${b && isNow && pct > dn / days + 0.1 ? `<div class="sub" style="margin-top:4px;font-weight:700">${t('tooFast')}</div>` : ''}
    <div class="trio"><div><small>${t('income')}</small><strong class="m">${won(inc)}</strong></div><div><small>${t('spent')}</small><strong class="m">${won(exp)}</strong></div><div><small>${t('saved')}</small><strong class="m">${won(inc - exp)}</strong></div></div>
  </section>`;
  // accounts
  html += `<div class="hscroll">${S.accts.map(a => `<button class="acct" data-acct="${esc(a.id)}"><small><span class="dot" style="background:${esc(a.color)}"></span>${esc(aName(a))}</small><strong class="m">${won(acctBal(a))}</strong></button>`).join('')}
    <button class="acct" id="addAcctQuick" style="display:grid;place-items:center;color:var(--acc);font-weight:700">+ ${t('addAcct')}</button></div>`;
  // alerts
  const alerts = [];
  Object.entries(S.budget.cats || {}).forEach(([c, lim]) => { if (!lim) return; const sp = sum(mt.filter(x => x.type === 'exp' && x.cat === c)); if (sp >= lim * 0.8) alerts.push(`<div class="alert warn">${catIcon(c)}<span>${sp > lim ? t('overCat', esc(catName(c))) : t('nearCat', esc(catName(c)), Math.round(sp / lim * 100))}</span><b class="m">${won(sp)} / ${won(lim)}</b></div>`); });
  if (isNow) S.recs.filter(r => r.active && !(r.done || []).includes(month) && r.from <= month).sort((a, b) => a.day - b.day).forEach(r => {
    const d = Math.min(r.day, days) - dn;
    alerts.push(`<div class="alert">${catIcon(r.cat, r.type)}<span>${esc(r.note || catName(r.cat))}<br><small class="mute">${d <= 0 ? t('dueToday') : t('dueIn', d)}</small></span><b class="m ${r.type === 'inc' ? 'in' : ''}">${won(r.amount)}</b></div>`);
  });
  const owed = sum(S.debts.filter(d => !d.settled && d.dir === 'me')), owe = sum(S.debts.filter(d => !d.settled && d.dir === 'i'));
  if (owed || owe) alerts.push(`<button class="alert" data-goplan="split" style="width:100%;text-align:left">${t('splitSum', `<span class="m in">${won(owed)}</span>`, `<span class="m out">${won(owe)}</span>`)}</button>`);
  if (alerts.length) html += `<section class="card"><h2>${t('heads')}</h2><div style="display:grid;gap:8px">${alerts.join('')}</div></section>`;
  // goals
  if (S.goals.length) html += `<section class="card"><h2>${t('goals')}<button data-goplan="goals">${t('seeAll')}</button></h2>${S.goals.slice(0, 2).map(goalMini).join('')}</section>`;
  // recent
  const rec = sortTx(mt).slice(0, 6);
  html += `<section class="card"><h2>${t('recent')}${rec.length ? `<button data-gotab="history">${t('seeAll')}</button>` : ''}</h2>${rec.length ? `<div class="rows">${rec.map(txRow).join('')}</div>` : `<div class="empty"><div class="ill">+</div>${t('emptyHome')}<br><br><button class="btn sm" id="firstAdd">${t('addFirst')}</button></div>`}</section>`;
  return html;
}
const goalMini = g => { const p = g.target ? g.saved / g.target : 0; return `<div style="padding:6px 0"><div class="pl"><b>${esc(g.name)}</b><span class="m">${won(g.saved)} / ${won(g.target)}</span></div><div class="prog"><i class="${p >= 1 ? 'ok' : ''}" style="width:${Math.min(p * 100, 100)}%;${p < 1 ? 'background:' + esc(g.color || 'var(--acc)') : ''}"></i></div></div>`; };

/* ---------- HISTORY ---------- */
function vHistory() {
  return `<div style="display:grid;gap:10px">
    <input id="hq" type="search" placeholder="${t('search')}" value="${esc(hist.q)}" aria-label="${t('search')}">
    <div class="chips">${['all', 'exp', 'inc', 'tr'].map(k => `<button class="chip ${hist.type === k ? 'on' : ''}" data-ht="${k}">${t('f_' + k)}</button>`).join('')}
      <select id="hAcct" style="width:auto;min-height:36px;border-radius:999px;font-size:14px"><option value="all">${t('allAccts')}</option>${S.accts.map(a => `<option value="${esc(a.id)}" ${hist.acct === a.id ? 'selected' : ''}>${esc(aName(a))}</option>`).join('')}</select></div>
  </div><section class="card" id="hList">${histList()}</section>`;
}
function histList() {
  const q = hist.q.trim().toLowerCase();
  const list = sortTx(monthTx(month).filter(x => (hist.type === 'all' || x.type === hist.type) && (hist.acct === 'all' || x.acct === hist.acct || x.to === hist.acct) && (!q || (x.note + ' ' + catName(x.cat) + ' ' + acctName(x.acct) + ' ' + x.amount).toLowerCase().includes(q))));
  if (!list.length) return `<div class="empty">${q || hist.type !== 'all' || hist.acct !== 'all' ? t('noMatch') : t('noEntries')}</div>`;
  const { inc, exp } = totals(list);
  let out = `<div class="pl small"><span>${t('countEntries', list.length)}</span><span><span class="m in">+${won(inc)}</span> · <span class="m out">−${won(exp).replace('−', '')}</span></span></div>`, cur = '';
  list.forEach(x => {
    if (x.date !== cur) { cur = x.date; const dl = list.filter(y => y.date === cur); const net = sum(dl.filter(y => y.type === 'inc')) - sum(dl.filter(y => y.type === 'exp')); out += `<div class="dayh"><span>${dayName(cur)}</span><span class="m">${net >= 0 ? '+' : ''}${won(net)}</span></div>`; }
    out += txRow(x);
  });
  return out;
}

/* ---------- STATS ---------- */
function vStats() {
  const mt = monthTx(month), { inc, exp } = totals(mt), exps = mt.filter(x => x.type === 'exp');
  const by = {}; exps.forEach(x => by[x.cat] = (by[x.cat] || 0) + x.amount);
  const cs = Object.entries(by).sort((a, b) => b[1] - a[1]);
  // donut
  let off = 0; const C = 2 * Math.PI * 60;
  const segs = cs.map(([c, v]) => { const len = v / exp * C; const s = `<circle r="60" cx="75" cy="75" fill="none" stroke="${catColor(c)}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}"/>`; off += len; return s; }).join('');
  let html = `<section class="card"><h2>${t('spendCat')}</h2>${cs.length ? `<div class="donutWrap"><div class="donut"><svg viewBox="0 0 150 150"><circle r="60" cx="75" cy="75" fill="none" stroke="var(--soft)" stroke-width="22"/>${segs}</svg><div class="c"><small class="mute">${t('spent')}</small><b class="m">${won(exp)}</b></div></div>
    <div class="legend">${cs.map(([c, v]) => `<div><i style="background:${catColor(c)}"></i><span>${esc(catName(c))} <span class="mute small">${Math.round(v / exp * 100)}%</span></span><b class="m">${won(v)}</b></div>`).join('')}</div></div>` : `<div class="empty">${t('noSpend')}</div>`}</section>`;
  // 6 months
  const ms = [...Array(6)].map((_, i) => addM(month, i - 5));
  const data = ms.map(m => totals(monthTx(m)));
  const mx = Math.max(1, ...data.map(d => Math.max(d.inc, d.exp)));
  html += `<section class="card"><h2>${t('sixMonths')}</h2><div class="bars">${ms.map((m, i) => `<div class="col ${m === month ? 'cur' : ''}"><div class="bb"><i style="height:${data[i].inc / mx * 100}%;background:var(--in)" title="${won(data[i].inc)}"></i><i style="height:${data[i].exp / mx * 100}%;background:var(--out)" title="${won(data[i].exp)}"></i></div><small>${shortM(m)}</small></div>`).join('')}</div>
    <div class="leg2"><span><i style="background:var(--in)"></i>${t('income')}</span><span><i style="background:var(--out)"></i>${t('spent')}</span></div></section>`;
  // insights
  const now = today(), isNow = ym(now) === month, days = daysIn(month);
  const dn = isNow ? +now.slice(8) : (month < ym(now) ? days : 0);
  const prev = totals(monthTx(addM(month, -1))).exp;
  const dayTot = {}; exps.forEach(x => dayTot[x.date] = (dayTot[x.date] || 0) + x.amount);
  const noSpend = dn ? [...Array(dn)].filter((_, i) => !dayTot[month + '-' + pad(i + 1)]).length : 0;
  const biggest = exps.slice().sort((a, b) => b.amount - a.amount)[0];
  const chg = prev ? Math.round((exp - prev) / prev * 100) : null;
  const rate = inc ? Math.round((inc - exp) / inc * 100) : null;
  html += `<section class="card"><h2>${t('insights')}</h2><div class="ins">
    <div><small>${t('avgDay')}</small><b class="m">${won(dn ? exp / dn : 0)}</b></div>
    <div><small>${t('vsLast')}</small><b class="${chg == null ? '' : chg > 0 ? 'out' : 'in'}">${chg == null ? '—' : (chg > 0 ? '+' : '') + chg + '%'}</b></div>
    <div><small>${t('topCat')}</small><b>${cs[0] ? esc(catName(cs[0][0])) : '—'}</b></div>
    <div><small>${t('noSpendDays')}</small><b>${t('nDays', noSpend)}</b></div>
    <div><small>${t('bigSpend')}</small><b class="m">${biggest ? won(biggest.amount) : '—'}</b><small>${biggest ? esc(biggest.note || catName(biggest.cat)) : ''}</small></div>
    <div><small>${t('saveRate')}</small><b class="${rate == null ? '' : rate >= 0 ? 'in' : 'out'}">${rate == null ? '—' : rate + '%'}</b></div>
  </div></section>`;
  // heatmap
  const [y, mo] = month.split('-').map(Number);
  const first = (new Date(y, mo - 1, 1).getDay() + 6) % 7;
  const mxd = Math.max(1, ...Object.values(dayTot));
  const wd = [...Array(7)].map((_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(LOC[L], { weekday: 'narrow' }));
  html += `<section class="card"><h2>${t('calendar')}</h2><div class="cal">${wd.map(w => `<span class="h">${w}</span>`).join('')}${'<span class="x"></span>'.repeat(first)}${[...Array(days)].map((_, i) => { const d = month + '-' + pad(i + 1), v = dayTot[d] || 0; const a = v ? 0.18 + 0.82 * v / mxd : 0; return `<span class="${d === now ? 'td' : ''}" style="${v ? `background:color-mix(in srgb,var(--out) ${Math.round(a * 100)}%,var(--card));${a > .55 ? 'color:#fff' : ''}` : ''}" title="${v ? won(v) : ''}">${i + 1}</span>`; }).join('')}</div><p class="mute small" style="margin:8px 0 0">${t('calHint')}</p></section>`;
  // income sources
  const ib = {}; mt.filter(x => x.type === 'inc').forEach(x => ib[x.cat] = (ib[x.cat] || 0) + x.amount);
  const is = Object.entries(ib).sort((a, b) => b[1] - a[1]);
  if (is.length) html += `<section class="card"><h2>${t('incSources')}</h2>${is.map(([c, v]) => `<div style="padding:4px 0"><div class="pl"><b>${esc(catName(c))}</b><span class="m in">${won(v)}</span></div><div class="prog"><i class="ok" style="width:${v / is[0][1] * 100}%"></i></div></div>`).join('')}</section>`;
  return html;
}

/* ---------- PLAN ---------- */
function vPlan() {
  const tabs = ['budget', 'goals', 'bills', 'split', 'chal'];
  let html = `<div class="segs"><div class="seg">${tabs.map(k => `<button data-pt="${k}" class="${planTab === k ? 'on' : ''}">${t('p_' + k)}</button>`).join('')}</div></div>`;
  html += ({ budget: pBudget, goals: pGoals, bills: pBills, split: pSplit, chal: pChal })[planTab]();
  return html;
}
function pBudget() {
  const mt = monthTx(month), exp = totals(mt).exp, b = S.budget.total || 0;
  const p = b ? exp / b : 0;
  let h = `<section class="card"><h2>${t('monthBudget')}<button data-act="editBudget">${b ? t('edit') : t('set')}</button></h2>
    ${b ? `<div class="pl"><b class="m">${won(exp)}</b><span class="mute m">${t('ofX', won(b))}</span></div><div class="prog"><i class="${p > 1 ? 'bad' : p > .8 ? '' : 'ok'}" style="width:${Math.min(p * 100, 100)}%"></i></div><p class="small mute" style="margin:8px 0 0">${p > 1 ? t('overBy', `<span class="m">${won(exp - b)}</span>`) : t('leftX', `<span class="m">${won(b - exp)}</span>`)}</p>` : `<p class="mute" style="margin:0">${t('budgetInfo')}</p>`}</section>`;
  const cats = CATS.exp.map(c => c[0]);
  const withB = cats.filter(c => S.budget.cats[c]), spentBy = c => sum(mt.filter(x => x.type === 'exp' && x.cat === c));
  const catTotal = sum(withB, c => S.budget.cats[c]);
  h += `<section class="card"><h2>${t('catBudgets')}<button data-act="addCatB">+ ${t('add')}</button></h2>
    ${withB.length ? withB.map(c => { const lim = S.budget.cats[c], sp = spentBy(c), q = sp / lim; return `<button class="row" data-catb="${c}" style="grid-template-columns:40px minmax(0,1fr)">${catIcon(c)}<span><div class="pl"><b>${esc(catName(c))}</b><span class="m small">${won(sp)} / ${won(lim)}</span></div><div class="prog"><i class="${q > 1 ? 'bad' : q > .8 ? '' : 'ok'}" style="width:${Math.min(q * 100, 100)}%"></i></div></span></button>`; }).join('') + (b && catTotal > b ? `<p class="small out">${t('catOver', won(catTotal))}</p>` : '') : `<p class="mute" style="margin:0">${t('catBInfo')}</p>`}
    ${cats.filter(c => !S.budget.cats[c] && spentBy(c)).length ? `<p class="small mute" style="margin:10px 0 4px">${t('noLimit')}</p><div class="chips">${cats.filter(c => !S.budget.cats[c] && spentBy(c)).map(c => `<button class="chip" data-catb="${c}">${esc(catName(c))} · <span class="m">${won(spentBy(c))}</span></button>`).join('')}</div>` : ''}</section>`;
  return h;
}
function pGoals() {
  if (!S.goals.length) return `<section class="card"><div class="empty"><div class="ill">◎</div>${t('goalEmpty')}<br><br><button class="btn sm" data-act="addGoal">+ ${t('newGoal')}</button></div></section>`;
  const total = sum(S.goals, g => g.saved);
  return `<section class="card"><div class="pl"><span class="mute">${t('totalSaved')}</span><b class="m">${won(total)}</b></div></section>` + S.goals.map(g => {
    const p = g.target ? g.saved / g.target : 0, rem = Math.max(0, g.target - g.saved);
    let need = '';
    if (g.deadline && rem > 0) { const ml = Math.max(1, (+g.deadline.slice(0, 4) - +today().slice(0, 4)) * 12 + (+g.deadline.slice(5, 7) - +today().slice(5, 7))); need = t('perMonth', `<span class="m">${won(rem / ml)}</span>`, ml); }
    return `<section class="card"><h2><span>${esc(g.name)}</span><button data-goal="${esc(g.id)}" data-gact="edit">${t('edit')}</button></h2>
      <div class="pl"><b class="m">${won(g.saved)}</b><span class="mute m">${t('ofX', won(g.target))}</span></div>
      <div class="prog" style="height:12px"><i class="${p >= 1 ? 'ok' : ''}" style="width:${Math.min(p * 100, 100)}%;${p < 1 ? 'background:' + esc(g.color || 'var(--acc)') : ''}"></i></div>
      <p class="small mute" style="margin:8px 0 12px">${p >= 1 ? t('goalDone') : Math.round(p * 100) + '% · ' + t('leftX', `<span class="m">${won(rem)}</span>`)}${g.deadline ? ' · ' + t('by', dayName(g.deadline)) : ''}${need ? '<br>' + need : ''}</p>
      <div class="btns"><button class="btn sm" data-goal="${esc(g.id)}" data-gact="add">+ ${t('addMoney')}</button><button class="btn sm ghost" data-goal="${esc(g.id)}" data-gact="take">− ${t('withdraw')}</button></div></section>`;
  }).join('') + `<button class="btn ghost" data-act="addGoal">+ ${t('newGoal')}</button>`;
}
function pBills() {
  const act = S.recs.filter(r => r.active), monthly = sum(act.filter(r => r.type === 'exp')), minc = sum(act.filter(r => r.type === 'inc'));
  let h = `<section class="card"><div class="ins"><div><small>${t('fixedOut')}</small><b class="m out">${won(monthly)}</b></div><div><small>${t('fixedIn')}</small><b class="m in">${won(minc)}</b></div></div><p class="small mute" style="margin:10px 0 0">${t('billsInfo')}</p></section>`;
  h += `<section class="card"><h2>${t('p_bills')}<button data-act="addRec">+ ${t('add')}</button></h2>${S.recs.length ? S.recs.slice().sort((a, b) => a.day - b.day).map(r => `<button class="row" data-rec="${esc(r.id)}" style="${r.active ? '' : 'opacity:.5'}">${catIcon(r.cat, r.type)}<span><div class="t">${esc(r.note || catName(r.cat))}</div><div class="s">${t('everyDay', r.day)} · ${esc(acctName(r.acct))}${r.active ? '' : ' · ' + t('paused')}</div></span><span class="a ${r.type === 'inc' ? 'in' : 'out'} m">${won(r.amount)}</span></button>`).join('') : `<div class="empty">${t('billsEmpty')}</div>`}</section>`;
  return h;
}
function pSplit() {
  const open = S.debts.filter(d => !d.settled), done = S.debts.filter(d => d.settled);
  const owed = sum(open.filter(d => d.dir === 'me')), owe = sum(open.filter(d => d.dir === 'i'));
  const people = {}; open.forEach(d => { people[d.person] = (people[d.person] || 0) + (d.dir === 'me' ? d.amount : -d.amount); });
  let h = `<section class="card"><div class="ins"><div><small>${t('owedMe')}</small><b class="m in">${won(owed)}</b></div><div><small>${t('iOwe')}</small><b class="m out">${won(owe)}</b></div></div>
    ${Object.keys(people).length ? `<div style="margin-top:12px;display:grid;gap:6px">${Object.entries(people).map(([p, v]) => `<div class="pl"><b>${esc(p)}</b><span class="m ${v >= 0 ? 'in' : 'out'}">${v >= 0 ? t('owesYou', won(v)) : t('youOwe', won(-v))}</span></div>`).join('')}</div>` : ''}</section>`;
  const row = d => `<button class="row" data-debt="${esc(d.id)}" style="${d.settled ? 'opacity:.55' : ''}"><span class="ci" style="background:${d.dir === 'me' ? 'var(--in)' : 'var(--out)'}">${esc([...d.person][0] || '?')}</span><span><div class="t">${esc(d.person)}</div><div class="s">${esc(d.note || (d.dir === 'me' ? t('owesYouS') : t('youOweS')))} · ${dayName(d.date)}</div></span><span class="a m ${d.dir === 'me' ? 'in' : 'out'}">${won(d.amount)}</span></button>`;
  h += `<section class="card"><h2>${t('open')}<button data-act="addDebt">+ ${t('add')}</button></h2>${open.length ? open.map(row).join('') : `<div class="empty">${t('splitEmpty')}</div>`}</section>`;
  if (done.length) h += `<section class="card"><h2>${t('settled')}</h2>${done.slice(-10).reverse().map(row).join('')}</section>`;
  return h;
}
function chalStatus(c) {
  const end = addD(c.start, c.days - 1), now = today(), last = now < end ? now : end;
  const list = S.tx.filter(x => x.type === 'exp' && x.date >= c.start && x.date <= last && !(x.date === c.start && c.created && (x.at || 0) < c.created));
  const passed = now < c.start ? 0 : Math.min(c.days, daysBetween(c.start, now) + 1);
  let broken = false, used = 0;
  if (c.kind === 'cat') broken = list.some(x => x.cat === c.cat);
  else if (c.kind === 'cap') { used = sum(list); broken = used > c.cap; }
  else if (c.kind === 'nospend') { const ds = new Set(list.map(x => x.date)); used = passed - [...Array(passed)].filter((_, i) => ds.has(addD(c.start, i))).length; }
  const over = now > end;
  let status = broken ? 'fail' : over ? (c.kind === 'nospend' ? (used >= c.goal ? 'win' : 'fail') : 'win') : 'live';
  return { passed, broken, used, status, end };
}
function pChal() {
  if (!S.chals.length) return `<section class="card"><div class="empty"><div class="ill">★</div>${t('chalEmpty')}<br><br><button class="btn sm" data-act="addChal">+ ${t('newChal')}</button></div></section>`;
  return S.chals.slice().reverse().map(c => {
    const s = chalStatus(c);
    const title = c.kind === 'cat' ? t('chalCatT', esc(catName(c.cat)), c.days) : c.kind === 'cap' ? t('chalCapT', won(c.cap), c.days) : t('chalNoT', c.goal, c.days);
    const prog = c.kind === 'nospend' ? s.used / c.goal : s.passed / c.days;
    const badge = { win: `<b class="in">${t('won')}</b>`, fail: `<b class="out">${t('lost')}</b>`, live: `<b>${t('dayXofY', s.passed, c.days)}</b>` }[s.status];
    const extra = c.kind === 'cap' ? `<span class="m">${won(s.used)} / ${won(c.cap)}</span>` : c.kind === 'nospend' ? t('nOfGoal', s.used, c.goal) : (s.broken ? t('chalBroke') : t('streak', s.passed));
    return `<section class="card"><h2><span>${title}</span><button data-chal="${esc(c.id)}">${t('remove')}</button></h2><div class="pl small"><span>${extra}</span>${badge}</div><div class="prog"><i class="${s.status === 'fail' ? 'bad' : s.status === 'win' ? 'ok' : ''}" style="width:${Math.min(Math.max(prog, 0) * 100, 100)}%"></i></div><p class="small mute" style="margin:8px 0 0">${dayName(c.start)} → ${dayName(s.end)}</p></section>`;
  }).join('') + `<button class="btn ghost" data-act="addChal">+ ${t('newChal')}</button>`;
}

/* ---------- MORE ---------- */
function vMore() {
  const st = S.settings, cloud = store.kind === 'cloud', pin = !!lsGet(pinKey());
  const name = st.name || (user && user.displayName) || '';
  return `<section class="card"><div class="prof"><div class="av">${esc([...(name || '₩')][0].toUpperCase())}</div><div style="flex:1"><h3>${esc(name || t('noName'))}</h3><div class="mute small">${cloud ? esc(user.email || '') : t('localMode')}</div>${cloud && user.email && !user.emailVerified && user.providerData.some(p => p.providerId === 'password') ? `<button class="link" data-act="verify">${t('verifyEmail')}</button>` : ''}</div><button class="btn sm ghost" data-act="editName">${t('edit')}</button></div>
    <div class="ins" style="margin-top:14px"><div><small>${t('entries')}</small><b>${S.tx.length}</b></div><div><small>${t('netWorth')}</small><b class="m">${won(sum(S.accts, acctBal))}</b></div></div></section>

  <section class="card"><h2>${t('prefs')}</h2><div class="set">
    <label class="si"><span>${t('language')}</span><select id="sLang">${['en', 'ko', 'bn'].map(l => `<option value="${l}" ${l === L ? 'selected' : ''}>${t('lang_' + l)}</option>`).join('')}</select></label>
    <div class="si"><span>${t('theme')}</span><div class="seg" style="width:auto">${['auto', 'light', 'dark'].map(k => `<button data-theme="${k}" class="${st.theme === k ? 'on' : ''}">${t('th_' + k)}</button>`).join('')}</div></div>
    <div><div class="si"><span>${t('color')}</span></div><div class="swatches">${ACCENTS.map(c => `<button data-accent="${c}" class="${st.accent === c ? 'on' : ''}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div></div>
    <label class="si"><span>${t('defAcct')}</span><select id="sDef">${S.accts.map(a => `<option value="${esc(a.id)}" ${st.defAcct === a.id ? 'selected' : ''}>${esc(aName(a))}</option>`).join('')}</select></label>
    <button class="toggle" data-act="priv"><span>${t('privacy')}<br><small class="mute">${t('privacyInfo')}</small></span><span class="sw ${document.body.classList.contains('priv') ? 'on' : ''}"></span></button>
    <button class="toggle" data-act="bdt"><span>${t('showBdt')}<br><small class="mute">${t('bdtInfo')}</small></span><span class="sw ${st.bdt ? 'on' : ''}"></span></button>
    ${st.bdt ? `<label class="si"><span>${t('rate')}</span><input id="sRate" inputmode="decimal" value="${esc(st.rate)}" style="width:110px;text-align:right"></label>` : ''}
  </div></section>

  <section class="card"><h2>${t('accounts')}<button data-act="addAcct">+ ${t('add')}</button></h2>${S.accts.map(a => `<button class="row" data-acct="${esc(a.id)}"><span class="ci" style="background:${esc(a.color)}">${esc([...aName(a)][0] || '?')}</span><span><div class="t">${esc(aName(a))}</div><div class="s">${t('startBal')}: <span class="m">${won(a.start)}</span></div></span><span class="a m">${won(acctBal(a))}</span></button>`).join('')}</section>

  <section class="card"><h2>${t('security')}</h2><div class="set">
    <button class="toggle" data-act="pin"><span>${t('pinLock')}<br><small class="mute">${t('pinInfo')}</small></span><span class="sw ${pin ? 'on' : ''}"></span></button>
    ${cloud && user.providerData.some(p => p.providerId === 'password') ? `<button class="si" data-act="pw"><span>${t('changePw')}</span><span>›</span></button>` : ''}
  </div></section>

  <section class="card"><h2>${t('data')}</h2><div class="set">
    <button class="si" data-act="csv"><span>${t('exportCsv')}</span><span>.csv</span></button>
    <button class="si" data-act="backup"><span>${t('backup')}</span><span>.json</span></button>
    <button class="si" data-act="restore"><span>${t('restore')}</span><span>›</span></button>
    <button class="si red" data-act="reset"><span>${t('resetAll')}</span><span></span></button>
  </div></section>

  <section class="card"><div class="set">
    <button class="si" data-act="signout"><span>${cloud ? t('signOut') : t('leaveLocal')}</span><span>›</span></button>
    ${cloud ? `<button class="si red" data-act="delAcct"><span>${t('deleteAcct')}</span><span></span></button>` : ''}
  </div></section>
  <p class="mute small" style="text-align:center">My Money ${VERSION} · ${cloud ? t('syncOn') : t('syncOff')}</p>`;
}

/* ---------- view events ---------- */
function bindView() {
  const V = $('#view');
  V.querySelectorAll('[data-tx]').forEach(b => b.onclick = () => openTx(S.tx.find(x => x.id === b.dataset.tx)));
  V.querySelectorAll('[data-gotab]').forEach(b => b.onclick = () => { tab = b.dataset.gotab; render(); });
  V.querySelectorAll('[data-goplan]').forEach(b => b.onclick = () => { tab = 'plan'; planTab = b.dataset.goplan; render(); });
  V.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { planTab = b.dataset.pt; render(); });
  V.querySelectorAll('[data-acct]').forEach(b => b.onclick = () => openAcct(S.accts.find(a => a.id === b.dataset.acct)));
  V.querySelectorAll('[data-catb]').forEach(b => b.onclick = () => openCatBudget(b.dataset.catb));
  V.querySelectorAll('[data-goal]').forEach(b => b.onclick = () => openGoal(S.goals.find(g => g.id === b.dataset.goal), b.dataset.gact));
  V.querySelectorAll('[data-rec]').forEach(b => b.onclick = () => openRec(S.recs.find(r => r.id === b.dataset.rec)));
  V.querySelectorAll('[data-debt]').forEach(b => b.onclick = () => openDebt(S.debts.find(d => d.id === b.dataset.debt)));
  V.querySelectorAll('[data-chal]').forEach(b => b.onclick = () => confirmSheet(t('removeChal'), t('remove'), true, () => { S.chals = S.chals.filter(c => c.id !== b.dataset.chal); saveMeta(); render(); }));
  V.querySelectorAll('[data-theme]').forEach(b => b.onclick = () => { S.settings.theme = b.dataset.theme; applyTheme(S.settings.theme, S.settings.accent); saveMeta(); render(); });
  V.querySelectorAll('[data-accent]').forEach(b => b.onclick = () => { S.settings.accent = b.dataset.accent; applyTheme(S.settings.theme, S.settings.accent); saveMeta(); render(); });
  V.querySelectorAll('[data-act]').forEach(b => b.onclick = () => ACT[b.dataset.act] && ACT[b.dataset.act]());
  const q = $('#hq'); if (q) q.oninput = () => { hist.q = q.value; $('#hList').innerHTML = histList(); bindList(); };
  V.querySelectorAll('[data-ht]').forEach(b => b.onclick = () => { hist.type = b.dataset.ht; render(); });
  const ha = $('#hAcct'); if (ha) ha.onchange = () => { hist.acct = ha.value; render(); };
  const sl = $('#sLang'); if (sl) sl.onchange = () => { L = sl.value; S.settings.lang = L; lsSet('mm_lang', L); document.documentElement.lang = L; saveMeta(); render(); };
  const sd = $('#sDef'); if (sd) sd.onchange = () => { S.settings.defAcct = sd.value; saveMeta(); };
  const sr = $('#sRate'); if (sr) sr.onchange = () => { const v = parseFloat(sr.value); if (v > 0) { S.settings.rate = v; saveMeta(); toast(t('savedOk')); } };
  const sb = $('#setBudgetQuick'); if (sb) sb.onclick = ACT.editBudget;
  const fa = $('#firstAdd'); if (fa) fa.onclick = () => openTx();
  const aa = $('#addAcctQuick'); if (aa) aa.onclick = ACT.addAcct;
}
function bindList() { $('#hList').querySelectorAll('[data-tx]').forEach(b => b.onclick = () => openTx(S.tx.find(x => x.id === b.dataset.tx))); }

const ACT = {
  editBudget() {
    openSheet(t('monthBudget'), `<label class="f">${t('amountW')}<input id="fB" class="amt" inputmode="numeric" value="${S.budget.total ? fmtN(S.budget.total) : ''}" placeholder="0"></label><p class="mute small" style="margin:0">${t('budgetInfo')}</p>${quickAmts('fB', [300000, 500000, 700000, 1000000])}<button class="btn" id="fSave">${t('save')}</button>`, () => {
      moneyInput('#fB'); $('#fSave').onclick = () => { S.budget.total = num($('#fB').value); saveMeta(); closeSheet(); render(); toast(t('savedOk')); };
    });
  },
  addCatB() { openSheet(t('catBudgets'), `<div class="catgrid">${CATS.exp.map(([c]) => `<button data-c="${c}">${catIcon(c)}${esc(catName(c))}</button>`).join('')}</div>`, () => { $('#sheetBody').querySelectorAll('[data-c]').forEach(b => b.onclick = () => openCatBudget(b.dataset.c)); }); },
  addGoal() { openGoal(null, 'edit'); },
  addRec() { openRec(null); },
  addDebt() { openDebt(null); },
  addChal() { openChal(); },
  addAcct() { openAcct(null); },
  editName() {
    openSheet(t('yourName'), `<input id="fN" maxlength="30" value="${esc(S.settings.name)}"><button class="btn" id="fSave">${t('save')}</button>`, () => {
      $('#fSave').onclick = () => { S.settings.name = $('#fN').value.trim(); saveMeta(); if (user && user.updateProfile) user.updateProfile({ displayName: S.settings.name }).catch(() => {}); closeSheet(); render(); };
    });
  },
  verify() { user.sendEmailVerification().then(() => toast(t('verifySent'))).catch(e => toast(t('eGeneric'))); },
  priv() { $('#privBtn').click(); render(); },
  bdt() { S.settings.bdt = !S.settings.bdt; saveMeta(); render(); },
  pin() { if (lsGet(pinKey())) confirmSheet(t('pinOff'), t('turnOff'), false, () => { lsSet(pinKey(), null); render(); toast(t('pinRemoved')); }); else setPin(); },
  pw() { auth.sendPasswordResetEmail(user.email).then(() => toast(t('resetSent'))).catch(() => toast(t('eGeneric'))); },
  csv() {
    const rows = [[t('date'), t('type'), t('category'), t('account'), t('toAcct'), t('amount'), t('note')]].concat(sortTx(S.tx).map(x => [x.date, t('f_' + x.type), x.type === 'tr' ? '' : catName(x.cat), acctName(x.acct), x.type === 'tr' ? acctName(x.to) : '', (x.type === 'exp' ? -1 : 1) * x.amount, x.note || '']));
    const csv = '﻿' + rows.map(r => r.map(v => { const s = String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
    download(csv, 'my-money-' + today() + '.csv', 'text/csv;charset=utf-8');
  },
  backup() { download(JSON.stringify(Object.assign({ app: 'mymoney', v: 3, tx: S.tx }, metaOf()), null, 1), 'my-money-backup-' + today() + '.json', 'application/json'); toast(t('backupDone')); },
  restore() { const f = $('#fileIn'); f.value = ''; f.onchange = async () => { try { const d = JSON.parse(await f.files[0].text()); if (!Array.isArray(d.tx)) throw 0; confirmSheet(t('restoreQ', d.tx.length), t('restore'), false, async () => { META.forEach(k => { if (d[k]) S[k] = d[k]; }); S.settings = Object.assign(defaults().settings, S.settings); await store.bulkTx(d.tx.map(x => Object.assign({}, x, { id: String(x.id || newId()) }))); store.saveMeta(true); applyTheme(S.settings.theme, S.settings.accent); render(); toast(t('restored')); }); } catch (e) { toast(t('badFile')); } }; f.click(); },
  reset() { confirmSheet(t('resetQ'), t('resetAll'), true, async () => { await store.wipe(); render(); toast(t('resetDone')); }, true); },
  signout() { confirmSheet(store.kind === 'cloud' ? t('signOutQ') : t('leaveLocalQ'), store.kind === 'cloud' ? t('signOut') : t('leaveLocal'), false, signOut); },
  delAcct() { confirmSheet(t('deleteQ'), t('deleteAcct'), true, async () => { try { await store.deleteAll(); lsSet(pinKey(), null); await user.delete(); } catch (e) { toast(e.code === 'auth/requires-recent-login' ? t('reLogin') : t('eGeneric')); } }, true); }
};
function download(text, name, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }

/* ---------- sheets ---------- */
function openSheet(title, body, mount) {
  $('#sheetBody').innerHTML = `<div class="grab"></div><div class="sh"><h3>${esc(title)}</h3><button class="ib" id="shX" aria-label="Close"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>${body}`;
  const d = $('#sheet'); if (!d.open) d.showModal();
  $('#shX').onclick = closeSheet;
  if (mount) mount();
}
function closeSheet() { const d = $('#sheet'); if (d.open) d.close(); }
$('#sheet').addEventListener('click', e => { if (e.target === $('#sheet')) closeSheet(); });
function confirmSheet(msg, ok, danger, fn, typed) {
  openSheet(t('areYouSure'), `<p style="margin:0">${esc(msg)}</p>${typed ? `<label class="f">${t('typeDelete')}<input id="cT" autocomplete="off"></label>` : ''}<div class="btns"><button class="btn ghost" id="cNo">${t('cancel')}</button><button class="btn ${danger ? 'danger' : ''}" id="cOk">${esc(ok)}</button></div>`, () => {
    $('#cNo').onclick = closeSheet;
    $('#cOk').onclick = () => { if (typed && $('#cT').value.trim().toUpperCase() !== 'DELETE') { $('#cT').focus(); return; } closeSheet(); fn(); };
  });
}
function moneyInput(sel) { const i = $(sel); i.oninput = () => { const v = num(i.value); i.value = v ? fmtN(v) : ''; }; }
const quickAmts = (id, list) => `<div class="chips">${list.map(v => `<button type="button" class="chip" data-qa="${id}" data-v="${v}">${v >= 10000 ? '+' : '+'}${fmtN(v)}</button>`).join('')}</div>`;
document.addEventListener('click', e => { const b = e.target.closest('[data-qa]'); if (!b) return; const i = document.getElementById(b.dataset.qa); i.value = fmtN(num(i.value) + +b.dataset.v); i.dispatchEvent(new Event('input')); });
const acctOpts = sel => S.accts.map(a => `<option value="${esc(a.id)}" ${sel === a.id ? 'selected' : ''}>${esc(aName(a))}</option>`).join('');

/* transaction sheet */
function openTx(x) {
  const edit = !!x;
  const f = x ? Object.assign({}, x) : { type: 'exp', amount: 0, cat: 'food', acct: S.settings.defAcct || (S.accts[0] || {}).id, to: (S.accts[1] || S.accts[0] || {}).id, date: (ym(today()) === month ? today() : month + '-01'), note: '', repeat: false };
  const draw = () => {
    const cats = f.type === 'tr' ? [] : CATS[f.type].map(c => c[0]);
    if (f.type !== 'tr' && !cats.includes(f.cat)) f.cat = cats[0];
    openSheet(edit ? t('editEntry') : t('newEntry'), `
      <div class="seg">${['exp', 'inc', 'tr'].map(k => `<button type="button" data-ty="${k}" class="${f.type === k ? 'on' : ''}">${t('f_' + k)}</button>`).join('')}</div>
      <input id="fA" class="amt ${f.type === 'inc' ? 'in' : f.type === 'exp' ? 'out' : ''}" inputmode="numeric" placeholder="₩0" value="${f.amount ? fmtN(f.amount) : ''}" aria-label="${t('amount')}">
      ${quickAmts('fA', [1000, 5000, 10000, 50000])}
      ${f.type !== 'tr' ? `<div class="catgrid">${cats.map(c => `<button type="button" data-c="${c}" class="${f.cat === c ? 'on' : ''}">${catIcon(c)}${esc(catName(c))}</button>`).join('')}</div>` : ''}
      <div class="grid2">
        <label class="f">${f.type === 'tr' ? t('fromAcct') : t('account')}<select id="fAc">${acctOpts(f.acct)}</select></label>
        ${f.type === 'tr' ? `<label class="f">${t('toAcct')}<select id="fTo">${acctOpts(f.to)}</select></label>` : `<label class="f">${t('date')}<input id="fD" type="date" value="${esc(f.date)}"></label>`}
      </div>
      ${f.type === 'tr' ? `<label class="f">${t('date')}<input id="fD" type="date" value="${esc(f.date)}"></label>` : ''}
      <label class="f">${t('note')}<input id="fN" maxlength="80" placeholder="${t('notePh')}" value="${esc(f.note)}"></label>
      ${!edit && f.type !== 'tr' ? `<button type="button" class="toggle" id="fR"><span>${t('repeat')}<br><small class="mute">${t('repeatInfo')}</small></span><span class="sw ${f.repeat ? 'on' : ''}"></span></button>` : ''}
      <div class="err" id="fErr"></div>
      <div class="btns">${edit ? `<button class="btn ghost" id="fDel">${t('delete')}</button><button class="btn ghost" id="fDup">${t('duplicate')}</button>` : ''}<button class="btn" id="fSave">${t('save')}</button></div>`, () => {
      moneyInput('#fA');
      const grab = () => { f.amount = num($('#fA').value); f.acct = $('#fAc').value; f.date = $('#fD').value || today(); f.note = $('#fN').value; if ($('#fTo')) f.to = $('#fTo').value; };
      $('#sheetBody').querySelectorAll('[data-ty]').forEach(b => b.onclick = () => { grab(); f.type = b.dataset.ty; draw(); });
      $('#sheetBody').querySelectorAll('[data-c]').forEach(b => b.onclick = () => { f.cat = b.dataset.c; $('#sheetBody').querySelectorAll('[data-c]').forEach(y => y.classList.toggle('on', y === b)); });
      const r = $('#fR'); if (r) r.onclick = () => { f.repeat = !f.repeat; r.querySelector('.sw').classList.toggle('on', f.repeat); };
      $('#fSave').onclick = () => {
        grab();
        if (!f.amount) { $('#fErr').textContent = t('eAmount'); $('#fA').focus(); return; }
        if (f.type === 'tr' && f.acct === f.to) { $('#fErr').textContent = t('eSameAcct'); return; }
        const rec = { id: f.id || newId(), type: f.type, amount: f.amount, cat: f.type === 'tr' ? 'transfer' : f.cat, acct: f.acct, note: f.note.trim(), date: f.date, at: f.at || Date.now() };
        if (f.type === 'tr') rec.to = f.to;
        if (f.rec) rec.rec = f.rec;
        if (!edit && f.repeat) { const rid = newId(); S.recs.push({ id: rid, type: f.type, amount: f.amount, cat: f.cat, acct: f.acct, note: rec.note, day: +f.date.slice(8), from: ym(f.date), done: [ym(f.date)], active: true }); rec.rec = rid; saveMeta(); }
        store.saveTx(rec); closeSheet(); month = ym(rec.date); render(); toast(edit ? t('updated') : t('added', won(rec.amount)));
      };
      const del = $('#fDel'); if (del) del.onclick = () => { const old = S.tx.find(y => y.id === x.id); store.delTx(x.id); closeSheet(); render(); toast(t('deleted'), () => { store.saveTx(old); render(); }); };
      const dup = $('#fDup'); if (dup) dup.onclick = () => { const c = Object.assign({}, x, { id: newId(), date: today(), at: Date.now() }); delete c.rec; store.saveTx(c); closeSheet(); month = ym(c.date); render(); toast(t('added', won(c.amount))); };
    });
    if (!edit) setTimeout(() => { const a = $('#fA'); if (a && !a.value) a.focus(); }, 60);
  };
  draw();
}
function openCatBudget(c) {
  const cur = S.budget.cats[c] || 0;
  openSheet(catName(c), `<label class="f">${t('monthLimit')}<input id="fB" class="amt" inputmode="numeric" placeholder="0" value="${cur ? fmtN(cur) : ''}"></label>${quickAmts('fB', [10000, 50000, 100000])}<div class="btns">${cur ? `<button class="btn ghost" id="fDel">${t('remove')}</button>` : ''}<button class="btn" id="fSave">${t('save')}</button></div>`, () => {
    moneyInput('#fB');
    $('#fSave').onclick = () => { const v = num($('#fB').value); if (v) S.budget.cats[c] = v; else delete S.budget.cats[c]; saveMeta(); closeSheet(); render(); };
    const d = $('#fDel'); if (d) d.onclick = () => { delete S.budget.cats[c]; saveMeta(); closeSheet(); render(); };
  });
}
function openGoal(g, mode) {
  if (mode === 'add' || mode === 'take') {
    openSheet((mode === 'add' ? t('addMoney') : t('withdraw')) + ' · ' + g.name, `<input id="fA" class="amt" inputmode="numeric" placeholder="₩0">${quickAmts('fA', [10000, 50000, 100000])}<label class="f">${t('fromAcct')}<select id="fAc"><option value="">${t('noAcctMove')}</option>${acctOpts('')}</select></label><button class="btn" id="fSave">${t('save')}</button>`, () => {
      moneyInput('#fA');
      $('#fSave').onclick = () => {
        const v = num($('#fA').value); if (!v) return;
        g.saved = Math.max(0, g.saved + (mode === 'add' ? v : -v));
        const ac = $('#fAc').value;
        if (ac) store.saveTx({ id: newId(), type: mode === 'add' ? 'exp' : 'inc', amount: v, cat: mode === 'add' ? 'other' : 'otherin', acct: ac, note: (mode === 'add' ? t('toGoal') : t('fromGoal')) + ': ' + g.name, date: today(), at: Date.now(), goal: g.id });
        saveMeta(); closeSheet(); render();
        if (g.saved >= g.target && mode === 'add') toast(t('goalReached', g.name)); else toast(t('savedOk'));
      };
    });
    return;
  }
  const n = !g; g = g || { id: newId(), name: '', target: 0, saved: 0, deadline: '', color: ACCENTS[S.goals.length % ACCENTS.length] };
  openSheet(n ? t('newGoal') : t('editGoal'), `<label class="f">${t('goalName')}<input id="gN" maxlength="40" placeholder="${t('goalPh')}" value="${esc(g.name)}"></label>
    <label class="f">${t('target')}<input id="gT" class="amt" inputmode="numeric" placeholder="₩0" value="${g.target ? fmtN(g.target) : ''}"></label>
    <div class="grid2"><label class="f">${t('alreadySaved')}<input id="gS" inputmode="numeric" value="${g.saved ? fmtN(g.saved) : ''}" placeholder="0"></label><label class="f">${t('deadline')}<input id="gD" type="date" value="${esc(g.deadline)}"></label></div>
    <div class="swatches">${ACCENTS.map(c => `<button type="button" data-gc="${c}" class="${g.color === c ? 'on' : ''}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>
    <div class="err" id="fErr"></div>
    <div class="btns">${n ? '' : `<button class="btn ghost" id="fDel">${t('delete')}</button>`}<button class="btn" id="fSave">${t('save')}</button></div>`, () => {
    moneyInput('#gT'); moneyInput('#gS');
    $('#sheetBody').querySelectorAll('[data-gc]').forEach(b => b.onclick = () => { g.color = b.dataset.gc; $('#sheetBody').querySelectorAll('[data-gc]').forEach(y => y.classList.toggle('on', y === b)); });
    $('#fSave').onclick = () => {
      const name = $('#gN').value.trim(), tg = num($('#gT').value);
      if (!name || !tg) { $('#fErr').textContent = t('eGoal'); return; }
      Object.assign(g, { name, target: tg, saved: num($('#gS').value), deadline: $('#gD').value });
      if (n) S.goals.push(g); saveMeta(); closeSheet(); render();
    };
    const d = $('#fDel'); if (d) d.onclick = () => confirmSheet(t('delGoalQ', g.name), t('delete'), true, () => { S.goals = S.goals.filter(y => y.id !== g.id); saveMeta(); render(); });
  });
}
function openRec(r) {
  const n = !r; const f = r ? Object.assign({}, r) : { id: newId(), type: 'exp', amount: 0, cat: 'rent', acct: S.settings.defAcct, note: '', day: 1, active: true, done: [] };
  const draw = () => {
    const cats = CATS[f.type].map(c => c[0]); if (!cats.includes(f.cat)) f.cat = cats[0];
    openSheet(n ? t('newBill') : t('editBill'), `<div class="seg">${['exp', 'inc'].map(k => `<button type="button" data-ty="${k}" class="${f.type === k ? 'on' : ''}">${t('f_' + k)}</button>`).join('')}</div>
      <input id="fA" class="amt" inputmode="numeric" placeholder="₩0" value="${f.amount ? fmtN(f.amount) : ''}">
      <label class="f">${t('name')}<input id="fN" maxlength="40" placeholder="${t('billPh')}" value="${esc(f.note)}"></label>
      <div class="catgrid">${cats.map(c => `<button type="button" data-c="${c}" class="${f.cat === c ? 'on' : ''}">${catIcon(c)}${esc(catName(c))}</button>`).join('')}</div>
      <div class="grid2"><label class="f">${t('dayOfMonth')}<select id="fDay">${[...Array(31)].map((_, i) => `<option ${f.day === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label><label class="f">${t('account')}<select id="fAc">${acctOpts(f.acct)}</select></label></div>
      ${n ? '' : `<button type="button" class="toggle" id="fOn"><span>${t('active')}</span><span class="sw ${f.active ? 'on' : ''}"></span></button>`}
      <div class="err" id="fErr"></div>
      <div class="btns">${n ? '' : `<button class="btn ghost" id="fDel">${t('delete')}</button>`}<button class="btn" id="fSave">${t('save')}</button></div>`, () => {
      moneyInput('#fA');
      const grab = () => { f.amount = num($('#fA').value); f.note = $('#fN').value.trim(); f.day = +$('#fDay').value; f.acct = $('#fAc').value; };
      $('#sheetBody').querySelectorAll('[data-ty]').forEach(b => b.onclick = () => { grab(); f.type = b.dataset.ty; draw(); });
      $('#sheetBody').querySelectorAll('[data-c]').forEach(b => b.onclick = () => { f.cat = b.dataset.c; $('#sheetBody').querySelectorAll('[data-c]').forEach(y => y.classList.toggle('on', y === b)); });
      const on = $('#fOn'); if (on) on.onclick = () => { f.active = !f.active; on.querySelector('.sw').classList.toggle('on', f.active); };
      $('#fSave').onclick = () => {
        grab(); if (!f.amount) { $('#fErr').textContent = t('eAmount'); return; }
        if (n) { const now = today(); f.from = ym(now); f.done = f.day < +now.slice(8) ? [ym(now)] : []; S.recs.push(f); }
        else { const i = S.recs.findIndex(y => y.id === f.id); S.recs[i] = f; }
        saveMeta(); runRecurring(); closeSheet(); render(); toast(t('savedOk'));
      };
      const d = $('#fDel'); if (d) d.onclick = () => confirmSheet(t('delBillQ'), t('delete'), true, () => { S.recs = S.recs.filter(y => y.id !== f.id); saveMeta(); render(); });
    });
  };
  draw();
}
function openDebt(d) {
  const n = !d; const f = d ? Object.assign({}, d) : { id: newId(), person: '', amount: 0, dir: 'me', note: '', date: today(), settled: false };
  const people = [...new Set(S.debts.map(x => x.person))];
  openSheet(n ? t('newDebt') : t('editDebt'), `<div class="seg"><button type="button" data-dir="me" class="${f.dir === 'me' ? 'on' : ''}">${t('theyOwe')}</button><button type="button" data-dir="i" class="${f.dir === 'i' ? 'on' : ''}">${t('iOweThem')}</button></div>
    <label class="f">${t('person')}<input id="dP" maxlength="30" list="ppl" value="${esc(f.person)}" placeholder="${t('personPh')}"><datalist id="ppl">${people.map(p => `<option value="${esc(p)}">`).join('')}</datalist></label>
    <input id="fA" class="amt" inputmode="numeric" placeholder="₩0" value="${f.amount ? fmtN(f.amount) : ''}">
    ${n ? `<button type="button" class="chip" id="splitBtn">${t('splitHelper')}</button>` : ''}
    <div class="grid2"><label class="f">${t('note')}<input id="dN" maxlength="60" value="${esc(f.note)}" placeholder="${t('debtPh')}"></label><label class="f">${t('date')}<input id="dD" type="date" value="${esc(f.date)}"></label></div>
    <div class="err" id="fErr"></div>
    <div class="btns">${n ? '' : `<button class="btn ghost" id="fDel">${t('delete')}</button><button class="btn ghost" id="fSet">${f.settled ? t('reopen') : t('markPaid')}</button>`}<button class="btn" id="fSave">${t('save')}</button></div>`, () => {
    moneyInput('#fA');
    $('#sheetBody').querySelectorAll('[data-dir]').forEach(b => b.onclick = () => { f.dir = b.dataset.dir; $('#sheetBody').querySelectorAll('[data-dir]').forEach(y => y.classList.toggle('on', y === b)); });
    const sp = $('#splitBtn'); if (sp) sp.onclick = () => {
      const tot = num($('#fA').value);
      openSheet(t('splitHelper'), `<label class="f">${t('billTotal')}<input id="sT" class="amt" inputmode="numeric" value="${tot ? fmtN(tot) : ''}" placeholder="₩0"></label><label class="f">${t('people')}<select id="sN">${[2, 3, 4, 5, 6, 8, 10].map(k => `<option>${k}</option>`).join('')}</select></label><p id="sR" class="mute"></p><button class="btn" id="sGo">${t('useShare')}</button>`, () => {
        moneyInput('#sT');
        const calc = () => { const v = Math.ceil(num($('#sT').value) / +$('#sN').value); $('#sR').innerHTML = t('eachPays', won(v)); return v; };
        $('#sT').addEventListener('input', calc); $('#sN').onchange = calc; calc();
        $('#sGo').onclick = () => { f.amount = calc(); f.person = $('#dP') ? $('#dP').value : f.person; openDebt(null); setTimeout(() => { $('#fA').value = fmtN(f.amount); }, 0); };
      });
    };
    $('#fSave').onclick = () => {
      f.person = $('#dP').value.trim(); f.amount = num($('#fA').value); f.note = $('#dN').value.trim(); f.date = $('#dD').value || today();
      if (!f.person || !f.amount) { $('#fErr').textContent = t('eDebt'); return; }
      if (n) S.debts.push(f); else S.debts[S.debts.findIndex(y => y.id === f.id)] = f;
      saveMeta(); closeSheet(); render();
    };
    const st = $('#fSet'); if (st) st.onclick = () => { const o = S.debts.find(y => y.id === f.id); o.settled = !o.settled; o.settledOn = today(); saveMeta(); closeSheet(); render(); toast(o.settled ? t('paidOk') : t('savedOk')); };
    const dl = $('#fDel'); if (dl) dl.onclick = () => { S.debts = S.debts.filter(y => y.id !== f.id); saveMeta(); closeSheet(); render(); };
  });
}
function openChal() {
  const f = { kind: 'cat', cat: 'cafe', days: 7, cap: 100000, goal: 3, start: today() };
  const draw = () => openSheet(t('newChal'), `<div class="seg">${['cat', 'cap', 'nospend'].map(k => `<button type="button" data-k="${k}" class="${f.kind === k ? 'on' : ''}">${t('ck_' + k)}</button>`).join('')}</div>
    <p class="mute small" style="margin:0">${t('ckInfo_' + f.kind)}</p>
    ${f.kind === 'cat' ? `<label class="f">${t('category')}<select id="cC">${CATS.exp.map(([c]) => `<option value="${c}" ${f.cat === c ? 'selected' : ''}>${esc(catName(c))}</option>`).join('')}</select></label>` : ''}
    ${f.kind === 'cap' ? `<label class="f">${t('maxSpend')}<input id="cCap" class="amt" inputmode="numeric" value="${fmtN(f.cap)}"></label>` : ''}
    ${f.kind === 'nospend' ? `<label class="f">${t('noSpendGoal')}<select id="cG">${[1, 2, 3, 4, 5, 7, 10, 15].map(k => `<option ${f.goal === k ? 'selected' : ''}>${k}</option>`).join('')}</select></label>` : ''}
    <label class="f">${t('length')}<select id="cD">${[3, 7, 14, 21, 30].map(k => `<option value="${k}" ${f.days === k ? 'selected' : ''}>${t('nDays', k)}</option>`).join('')}</select></label>
    <label class="f">${t('startDate')}<input id="cS" type="date" value="${f.start}"></label>
    <button class="btn" id="fSave">${t('startChal')}</button>`, () => {
    const grab = () => { if ($('#cC')) f.cat = $('#cC').value; if ($('#cCap')) f.cap = num($('#cCap').value); if ($('#cG')) f.goal = +$('#cG').value; f.days = +$('#cD').value; f.start = $('#cS').value || today(); };
    if ($('#cCap')) moneyInput('#cCap');
    $('#sheetBody').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { grab(); f.kind = b.dataset.k; draw(); });
    $('#fSave').onclick = () => { grab(); if (f.kind === 'nospend' && f.goal > f.days) f.goal = f.days; S.chals.push(Object.assign({ id: newId(), created: Date.now() }, f)); saveMeta(); closeSheet(); render(); toast(t('chalStarted')); };
  });
  draw();
}
function openAcct(a) {
  const n = !a; const f = a ? Object.assign({}, a) : { id: newId(), name: '', start: 0, color: ACCENTS[(S.accts.length + 1) % ACCENTS.length] };
  const used = !n && S.tx.some(x => x.acct === f.id || x.to === f.id);
  openSheet(n ? t('addAcct') : t('editAcct'), `<label class="f">${t('name')}<input id="aN" maxlength="24" value="${esc(n ? '' : aName(f))}" placeholder="${t('acctPh')}"></label>
    <label class="f">${t('startBal')}<input id="aS" class="amt" inputmode="numeric" value="${f.start ? fmtN(f.start) : ''}" placeholder="₩0"></label>
    <p class="mute small" style="margin:0">${t('startInfo')}</p>
    ${n ? '' : `<div class="pl"><span>${t('balance')}</span><b class="m">${won(acctBal(f))}</b></div><button type="button" class="chip" id="aFix">${t('fixBal')}</button>`}
    <div class="swatches">${ACCENTS.map(c => `<button type="button" data-ac="${c}" class="${f.color === c ? 'on' : ''}" style="background:${c}" aria-label="${c}"></button>`).join('')}</div>
    <div class="err" id="fErr"></div>
    <div class="btns">${n ? '' : `<button class="btn ghost" id="fDel">${t('delete')}</button>`}<button class="btn" id="fSave">${t('save')}</button></div>`, () => {
    moneyInput('#aS');
    $('#sheetBody').querySelectorAll('[data-ac]').forEach(b => b.onclick = () => { f.color = b.dataset.ac; $('#sheetBody').querySelectorAll('[data-ac]').forEach(y => y.classList.toggle('on', y === b)); });
    const fx = $('#aFix'); if (fx) fx.onclick = () => {
      openSheet(t('fixBal'), `<label class="f">${t('realBal')}<input id="rB" class="amt" inputmode="numeric" placeholder="₩0"></label><p class="mute small" style="margin:0">${t('fixInfo')}</p><button class="btn" id="rGo">${t('save')}</button>`, () => {
        moneyInput('#rB');
        $('#rGo').onclick = () => { const real = num($('#rB').value), diff = real - acctBal(f); if (diff) store.saveTx({ id: newId(), type: diff > 0 ? 'inc' : 'exp', amount: Math.abs(diff), cat: diff > 0 ? 'otherin' : 'other', acct: f.id, note: t('adjust'), date: today(), at: Date.now() }); closeSheet(); render(); toast(t('savedOk')); };
      });
    };
    $('#fSave').onclick = () => {
      f.name = $('#aN').value.trim(); f.start = num($('#aS').value);
      if (!f.name) { $('#fErr').textContent = t('eName'); return; }
      if (n) S.accts.push(f); else S.accts[S.accts.findIndex(y => y.id === f.id)] = f;
      saveMeta(); closeSheet(); render();
    };
    const d = $('#fDel'); if (d) d.onclick = () => {
      if (used) { $('#fErr').textContent = t('acctUsed'); return; }
      if (S.accts.length < 2) { $('#fErr').textContent = t('acctLast'); return; }
      S.accts = S.accts.filter(y => y.id !== f.id); if (S.settings.defAcct === f.id) S.settings.defAcct = S.accts[0].id; saveMeta(); closeSheet(); render();
    };
  });
}

/* ---------- toast ---------- */
let tTimer;
function toast(msg, undo) {
  $('#toastMsg').textContent = msg;
  const u = $('#toastUndo'); u.hidden = !undo; u.textContent = t('undo');
  u.onclick = () => { $('#toast').hidden = true; if (undo) undo(); };
  $('#toast').hidden = false; clearTimeout(tTimer); tTimer = setTimeout(() => $('#toast').hidden = true, undo ? 6000 : 3000);
}

boot();
})();
