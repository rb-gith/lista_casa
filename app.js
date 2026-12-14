'use strict';

/* =========================================================
   Lista Casa — Lista's shopping list, shown live on an old phone at home (PWA)
   The list lives in this device's localStorage. Nothing is sent anywhere
   until a home screen is connected; then every change sends the whole list,
   locked on the phone (AES-GCM, key only in the pairing QR code), through a
   public ntfy.sh mailbox. The home screen checks it every 30 seconds.
   ========================================================= */

const DATA_KEY = 'lista-casa-v1';
const SETTINGS_KEY = 'lista-casa-settings';
const LINK_KEY = 'lista-casa-link';     // { role: 'phone' | 'home', k, t, ... }
const BOARD_KEY = 'lista-casa-board';   // the home screen's last list
const LISTA_KEY = 'lista-v1';           // Lista's own list, copied once if wanted
const COFFEE_URL = 'https://buymeacoffee.com/gionzana';
const MORE_APPS_URL = 'https://rb-gith.github.io/';
const NAME_LEN = 80, NOTE_LEN = 500, AREA_LEN = 40;
const MAX_HISTORY = 400, MAX_LEARNED = 400, MAX_SUGGEST = 4;
const AREA_KEYS = ['fruit', 'bakery', 'dairy', 'meat', 'pantry', 'frozen', 'drinks', 'home', 'care', 'other'];

const $ = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const isDate = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k);
const capital = s => s ? s.charAt(0).toLocaleUpperCase() + s.slice(1) : s;

/* ---------- Settings and language ---------- */
function cleanSettings(s) {
  s = s && typeof s === 'object' ? s : {};
  return {
    lang: s.lang === 'en' || s.lang === 'it' ? s.lang : null,
    lastBackup: isDate(s.lastBackup) ? s.lastBackup : null,
  };
}
let settings = cleanSettings(null);
try { settings = cleanSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY))); } catch (e) { /* use the defaults */ }
function saveSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* storage blocked */ }
}
const phoneLang = navigator.language || '';
let lang = settings.lang || (/^it\b/i.test(phoneLang) ? 'it' : 'en');
const tr = (key, ...args) => args.reduce((s, a) => s.replace('{}', () => a), TEXT[lang][key]);
const locale = () => phoneLang.toLowerCase().startsWith(lang) ? phoneLang : lang === 'it' ? 'it-IT' : 'en-GB';
function setLang(next) {
  lang = next;
  settings.lang = next;
  saveSettings();
  staticText();
  render();
}

/* ---------- Recognising words ----------
   "2 kg Tomatoes!" → "tomatoes": lower case, no accents, no quantity, no little words. */
const STOP = new Set(['di', 'da', 'del', 'della', 'dello', 'dei', 'degli', 'delle', 'al', 'alla', 'allo', 'ai', 'per', 'il', 'lo',
  'la', 'i', 'gli', 'le', 'un', 'una', 'uno', 'd', 'l', 'of', 'for', 'the', 'a', 'an', 'and', 'e', 'con', 'with', 'some', 'x']);
const UNITS = '(?:x|kg|g|gr|hg|l|lt|ml|cl|pz|pcs|pack|packs|conf|bottles?|bottiglie|cans?|lattine|boxes?|scatole|vasetti|jars?)';
const LEAD_QTY = new RegExp(`^(?:\\d+(?:[.,]\\d+)?\\s*${UNITS}?\\.?\\s+|x\\s*\\d+\\s+)+`);
const TAIL_QTY = new RegExp(`(?:\\s+(?:x\\s*)?\\d+(?:[.,]\\d+)?\\s*${UNITS}?\\.?)+$`);
function norm(s) {
  return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9.,]+/g, ' ').replace(/\s+/g, ' ').trim();
}
/* The thing itself, with the quantity taken off but still readable: "2 kg tomatoes" → "tomatoes" */
function withoutQty(typed) {
  const t = typed.trim();
  const lead = t.match(new RegExp(LEAD_QTY.source, 'i'));
  let s = lead ? t.slice(lead[0].length) : t;
  const tail = s.match(new RegExp(TAIL_QTY.source, 'i'));
  if (tail && tail.index > 0) s = s.slice(0, tail.index);
  return s.trim() || t;
}
function core(typed) {
  return norm(withoutQty(typed)).replace(/[.,]/g, ' ').split(' ').filter(w => w && !STOP.has(w)).join(' ');
}
const stem = w => w.length >= 4 && /[aeios]$/.test(w) ? w.slice(0, -1) : w;
const wordIndex = new Map(), stemIndex = new Map();
Object.keys(WORDS).forEach(area => {
  WORDS[area].split(/[\s;]+/).filter(Boolean).forEach(raw => {
    const c = core(raw.replace(/-/g, ' '));
    if (!c || wordIndex.has(c)) return;
    wordIndex.set(c, area);
    if (!c.includes(' ') && !stemIndex.has(stem(c))) stemIndex.set(stem(c), area);
  });
});
function englishSingulars(w) {
  const out = [];
  if (w.endsWith('ies')) out.push(w.slice(0, -3) + 'y');
  if (w.endsWith('es')) out.push(w.slice(0, -2));
  if (w.endsWith('s')) out.push(w.slice(0, -1));
  return out;
}
function knownWord(w) {
  if (wordIndex.has(w)) return wordIndex.get(w);
  for (const s of englishSingulars(w)) if (wordIndex.has(s)) return wordIndex.get(s);
  return stemIndex.get(stem(w)) || null;
}
const FROZEN = new Set(['frozen', 'surgelati', 'surgelato', 'surgelata', 'surgelate', 'congelato', 'congelati', 'congelata', 'congelate']);
const IT_LINKS = /(^| )(di|d|del|della|dello|dei|delle|al|alla|allo|ai|per|con|da) /;
const EN_LINKS = /(^| )(of|with|for) /;
/* Which area a thing belongs to (an area key from WORDS, or null).
   raw is the typed text, used to tell "latte di mandorla" from "almond milk". */
function guessKey(c, raw) {
  if (!c) return null;
  if (wordIndex.has(c)) return wordIndex.get(c);
  const words = c.split(' ');
  if (words.some(w => FROZEN.has(w))) return 'frozen';
  for (let n = 0; n < words.length - 1; n++) {
    const two = words[n] + ' ' + words[n + 1];
    if (wordIndex.has(two)) return wordIndex.get(two);
  }
  /* English puts the main word last ("almond milk"), Italian first ("latte di mandorla") */
  const r = ' ' + norm(raw || c).replace(/[.,]/g, ' ') + ' ';
  const italian = IT_LINKS.test(r) ? true : EN_LINKS.test(r) ? false : lang === 'it';
  const order = italian ? words : words.slice().reverse();
  for (const w of order) { const k = knownWord(w); if (k) return k; }
  return null;
}

/* ---------- The list ----------
   areas: [{ id, key, name }]   items: [{ id, name, note, area, done, added }]
   learned: { '#core': areaId }  — where the user moved a thing, used first next time
   history: { '#core': { name, n, t } } — what was added before, for suggestions
   A ready-made area keeps its key and an empty name, so it follows the language until renamed. */
let data = freshData();
const areaName = a => a.name || (a.key && TEXT[lang]['a_' + a.key]) || '?';
const areaById = id => data.areas.find(a => a.id === id);
const otherArea = () => data.areas.find(a => a.key === 'other') || data.areas[data.areas.length - 1];
const itemById = id => data.items.find(i => i.id === id);

function freshData() {
  return { areas: AREA_KEYS.map(k => ({ id: uid() + k, key: k, name: '' })), items: [], learned: {}, history: {} };
}
function areaFor(name) {
  const c = core(name);
  const learnt = data.learned['#' + c];
  if (learnt && areaById(learnt)) return learnt;
  const key = guessKey(c, name);
  const a = key && data.areas.find(x => x.key === key);
  return (a || otherArea()).id;
}

/* Everything read from storage or a backup file is reduced to known fields and types */
const text = (v, max) => typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '';
const cleanId = v => typeof v === 'string' && /^[\w-]{1,60}$/.test(v) ? v : null;
const plainKey = k => typeof k === 'string' && k.length <= NAME_LEN + 1 && k.charAt(0) === '#';
function cleanData(d) {
  d = d && typeof d === 'object' ? d : {};
  const areas = [], seen = new Set();
  (Array.isArray(d.areas) ? d.areas : []).forEach(a => {
    if (!a || typeof a !== 'object') return;
    const id = cleanId(a.id) || uid();
    const key = typeof a.key === 'string' && AREA_KEYS.includes(a.key) ? a.key : null;
    const name = text(a.name, AREA_LEN);
    if (seen.has(id) || (!key && !name) || (key === 'other' && areas.some(x => x.key === 'other'))) return;
    seen.add(id);
    areas.push({ id, key, name });
  });
  /* "Other" always exists and is always last */
  let other = areas.find(a => a.key === 'other');
  if (other) areas.splice(areas.indexOf(other), 1);
  else { other = { id: uid() + 'other', key: 'other', name: '' }; seen.add(other.id); }
  areas.push(other);

  const items = [], seenItems = new Set();
  (Array.isArray(d.items) ? d.items : []).forEach(i => {
    if (!i || typeof i !== 'object') return;
    const id = cleanId(i.id) || uid();
    const name = text(i.name, NAME_LEN);
    if (seenItems.has(id) || !name) return;
    seenItems.add(id);
    items.push({
      id, name,
      note: typeof i.note === 'string' ? i.note.trim().slice(0, NOTE_LEN) : '',
      area: seen.has(i.area) ? i.area : other.id,
      done: i.done === true,
      added: Number(i.added) || Date.now(),
    });
  });

  const learned = {};
  if (d.learned && typeof d.learned === 'object') {
    Object.keys(d.learned).slice(0, MAX_LEARNED).forEach(k => { if (plainKey(k) && seen.has(d.learned[k])) learned[k] = d.learned[k]; });
  }
  const history = {};
  if (d.history && typeof d.history === 'object') {
    Object.keys(d.history).slice(0, MAX_HISTORY).forEach(k => {
      const h = d.history[k];
      const name = h && text(h.name, NAME_LEN);
      if (plainKey(k) && name) history[k] = { name, n: Math.max(1, Math.min(9999, Math.round(Number(h.n)) || 1)), t: Number(h.t) || 0 };
    });
  }
  return { areas, items, learned, history };
}
const copyData = () => JSON.parse(JSON.stringify(data));

let askedPersist = false;
function save(next) {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(next));
  } catch (e) {
    toast(tr('saveFailed'));
    return false;
  }
  data = next;
  sendSoon();
  if (!askedPersist) {
    /* Ask the browser not to clear the list when the phone runs low on space */
    askedPersist = true;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }
  return true;
}

/* ---------- Navigation: each page is a history entry, so the phone's back button works ---------- */
const ui = { route: null, y: 0, flash: null };
history.scrollRestoration = 'manual';
const depth = () => (history.state && history.state.d) || 0;
function go(hash) {
  history.pushState({ d: depth() + 1 }, '', '#' + hash);
  render();
}
function back() {
  if (depth() > 0) { history.back(); return; }
  history.replaceState({ d: 0 }, '', location.pathname + location.search);
  render();
}
addEventListener('popstate', render);
function currentRoute() {
  const [name, arg] = location.hash.slice(1).split('/');
  return { name: name || 'home', arg: arg ? decodeURIComponent(arg) : null };
}

/* ---------- Rendering ----------
   The home page and its add box are built once, so typing is never interrupted
   and the keyboard stays open; only the list under it is redrawn. */
const home = $('#home'), page = $('#page'), listEl = $('#list'), addInput = $('#add-input'), suggEl = $('#sugg');
function staticText() {
  document.documentElement.lang = lang;
  $('#home-title').textContent = tr('title');
  $('#menu-btn').setAttribute('aria-label', tr('menu'));
  addInput.placeholder = tr('addPlaceholder');
  $('#add-btn').setAttribute('aria-label', tr('addBtn'));
}
function render() {
  const key = location.hash;
  const sameRoute = key === ui.route;
  if (ui.route === '') ui.y = scrollY;
  if (!sameRoute) closeSheet();
  const { name, arg } = currentRoute();
  if (name !== 'scan') stopScan();
  if (name !== 'link') clearInterval(linkTimer);
  if (name === 'home' && isBoard()) {
    page.hidden = true; page.innerHTML = '';
    home.hidden = true;
    board.hidden = false;
    renderBoard();
    keepAwake();
  } else if (name === 'home') {
    page.hidden = true; page.innerHTML = '';
    board.hidden = true;
    home.hidden = false;
    renderList();
  } else {
    if (name === 'item' && itemById(arg)) page.innerHTML = itemHtml(itemById(arg));
    else if (name === 'menu') page.innerHTML = menuHtml();
    else if (name === 'link') page.innerHTML = linkHtml();
    else if (name === 'scan') page.innerHTML = scanHtml();
    else { back(); return; }
    home.hidden = true;
    board.hidden = true;
    page.hidden = false;
    if (name === 'link') showCode();
    if (name === 'scan') startScan();
  }
  const wasRoute = ui.route;
  ui.route = key;
  if (!sameRoute) scrollTo(0, name === 'home' ? ui.y : 0);
  if (wasRoute === null && name === 'home' && !isBoard()) addInput.focus();
}

const creditHtml = () => `<footer class="credit">
  <p>${tr('madeBy')} · <a href="${COFFEE_URL}" target="_blank" rel="noopener">${tr('coffee')}</a></p>
  <p>${tr('moreApps')} <a href="${MORE_APPS_URL}" target="_blank" rel="noopener">${tr('moreAppsLink')}</a></p>
</footer>`;

function itemsIn(areaId) {
  const inArea = data.items.filter(i => i.area === areaId);
  return inArea.filter(i => !i.done).sort((a, b) => a.added - b.added)
    .concat(inArea.filter(i => i.done).sort((a, b) => a.added - b.added));
}
function rowHtml(i) {
  return `<div class="row${i.done ? ' done' : ''}" data-row="${esc(i.id)}">
    <button class="tick" data-act="tick" data-id="${esc(i.id)}" role="checkbox" aria-checked="${i.done}" aria-label="${esc(tr('tick'))}: ${esc(i.name)}"><span class="circle"></span></button>
    <button class="nm" data-act="open" data-id="${esc(i.id)}" aria-label="${esc(tr('openItem', i.name))}"><span class="nm-text">${esc(i.name)}</span>${i.note ? `<span class="nt">${esc(i.note)}</span>` : ''}</button>
  </div>`;
}
function renderList() {
  const toBuy = data.items.filter(i => !i.done).length;
  const bought = data.items.length - toBuy;
  const body = data.areas.map(a => {
    const rows = itemsIn(a.id);
    return `<section class="area${rows.length ? '' : ' empty'}">
      <h2>${esc(areaName(a))}</h2>
      ${rows.map(rowHtml).join('')}
    </section>`;
  }).join('');
  listEl.innerHTML = `
    <p class="status">${!data.items.length ? '' : toBuy ? esc(tr('toBuy', toBuy)) : '✓ ' + esc(tr('allBought'))}</p>
    ${data.items.length ? '' : `<p class="hint">${esc(tr('emptyList'))}</p>`}
    ${listaToCopy() && !data.items.length ? `<div class="clear-wrap"><button class="btn" data-act="copy-lista">${esc(tr('copyLista'))}</button></div>` : ''}
    ${body}
    ${bought ? `<div class="clear-wrap"><button class="clear-btn" data-act="clear">${esc(tr('clearBought', bought))}</button></div>` : ''}
    ${data.items.length ? `<p class="tip">${esc(tr('tapTip'))}</p>` : ''}
    ${creditHtml()}`;
  if (ui.flash) {
    const row = listEl.querySelector(`[data-row="${CSS.escape(ui.flash)}"]`);
    ui.flash = null;
    if (row) {
      row.classList.add('flash');
      row.scrollIntoView({ block: 'nearest' });
    }
  }
}

/* ---------- Adding ---------- */
function suggestions(typed) {
  const c = norm(typed);
  if (!c) return [];
  const onList = new Set(data.items.filter(i => !i.done).map(i => core(i.name)));
  const found = [];
  Object.keys(data.history).forEach(k => {
    const h = data.history[k];
    if (onList.has(k.slice(1))) return;
    const n = norm(h.name);
    if (n === c) return;
    if (n.startsWith(c) || n.includes(' ' + c)) found.push(h);
  });
  return found.sort((a, b) => b.n - a.n || b.t - a.t).slice(0, MAX_SUGGEST);
}
function showSuggestions() {
  const list = suggestions(addInput.value);
  suggEl.innerHTML = list.map(h => `<button type="button" class="chip" data-act="sugg" data-name="${esc(h.name)}">${esc(h.name)}</button>`).join('');
  suggEl.hidden = !list.length;
}
function addItem(typedRaw) {
  const typed = capital(text(typedRaw, NAME_LEN));
  if (!typed) return;
  const c = core(typed) || norm(typed);
  const twin = data.items.find(i => norm(i.name) === norm(typed));
  const next = copyData();
  let id, msg;
  if (twin && !twin.done) {
    ui.flash = twin.id;
    renderList();
    toast(tr('alreadyOn', twin.name));
    return;
  }
  if (twin) {
    /* Bought before and still on the list: just untick it */
    id = twin.id;
    const it = next.items.find(i => i.id === id);
    it.done = false;
    it.added = Date.now();
    msg = tr('backOnList', twin.name);
  } else {
    id = uid();
    next.items.push({ id, name: typed, note: '', area: areaFor(typed), done: false, added: Date.now() });
  }
  /* Remember it for suggestions, without the quantity */
  const hk = '#' + c;
  const old = next.history[hk];
  next.history[hk] = { name: capital(withoutQty(typed)), n: old ? Math.min(9999, old.n + 1) : 1, t: Date.now() };
  const keys = Object.keys(next.history);
  if (keys.length > MAX_HISTORY) {
    keys.sort((a, b) => next.history[a].t - next.history[b].t).slice(0, keys.length - MAX_HISTORY).forEach(k => delete next.history[k]);
  }
  if (!save(next)) return;
  ui.flash = id;
  renderList();
  const it = itemById(id);
  if (msg) toast(msg);
  else toast(tr('movedTo', it.name, areaName(areaById(it.area))), tr('change'), () => openAreaSheet(id), 4500);
}
function submitAdd() {
  const v = addInput.value;
  addInput.value = '';
  showSuggestions();
  addItem(v);
  addInput.focus();
}

/* ---------- Ticking and clearing ---------- */
function toggle(id) {
  const next = copyData();
  const it = next.items.find(i => i.id === id);
  if (!it) return;
  it.done = !it.done;
  if (!save(next)) return;
  renderList();
  if (it.done && next.items.every(i => i.done)) toast(tr('allBought'));
}
function clearBought() {
  const before = copyData();
  const next = copyData();
  next.items = next.items.filter(i => !i.done);
  if (!save(next)) return;
  renderList();
  toast(tr('cleared'), tr('undo'), () => { if (save(before)) renderList(); }, 6000);
}

/* ---------- Moving a thing to another area (and learning it) ---------- */
const sheet = $('#sheet');
function openAreaSheet(id) {
  const it = itemById(id);
  if (!it) return;
  sheet.innerHTML = `<h3>${esc(tr('moveTitle', it.name))}</h3>
    <div class="area-pick">${data.areas.map(a => `<button class="${a.id === it.area ? 'on' : ''}" data-act="pick-area" data-id="${esc(id)}" data-area="${esc(a.id)}">${esc(areaName(a))}</button>`).join('')}</div>
    <div class="btns"><button class="btn" data-act="sheet-close">${esc(tr('cancel'))}</button></div>`;
  sheet.showModal();
}
function learn(next, name, areaId) {
  next.learned['#' + (core(name) || norm(name))] = areaId;
  const keys = Object.keys(next.learned);
  if (keys.length > MAX_LEARNED) delete next.learned[keys[0]];
}
function moveItem(id, areaId) {
  const next = copyData();
  const it = next.items.find(i => i.id === id);
  if (!it || !next.areas.some(a => a.id === areaId)) return;
  it.area = areaId;
  learn(next, it.name, areaId);
  if (!save(next)) return;
  closeSheet();
  ui.flash = id;
  render();
  toast(tr('movedTo', it.name, areaName(areaById(areaId))));
}
function closeSheet() { if (sheet.open) sheet.close(); }

/* ---------- The item page ---------- */
function itemHtml(it) {
  return `<form id="item-form" novalidate data-id="${esc(it.id)}">
    <header class="topbar form-bar">
      <button type="button" class="link-btn" data-act="back">${esc(tr('cancel'))}</button>
      <h2>${esc(tr('item'))}</h2>
      <button class="save-pill">${esc(tr('save'))}</button>
    </header>
    <label class="field"><span>${esc(tr('name'))}</span>
      <input type="text" name="name" value="${esc(it.name)}" maxlength="${NAME_LEN}" placeholder="${esc(tr('namePlaceholder'))}" autocomplete="off"></label>
    <p class="error" id="name-error" hidden>${esc(tr('nameError'))}</p>
    <label class="field"><span>${esc(tr('area'))}</span><select name="area">${data.areas.map(a => `<option value="${esc(a.id)}" ${a.id === it.area ? 'selected' : ''}>${esc(areaName(a))}</option>`).join('')}</select></label>
    <label class="field"><span>${esc(tr('note'))}</span>
      <textarea name="note" rows="3" maxlength="${NOTE_LEN}" placeholder="${esc(tr('notePlaceholder'))}">${esc(it.note)}</textarea></label>
    <div class="btns center"><button type="button" class="btn danger" data-act="delete-item" data-id="${esc(it.id)}">${esc(tr('deleteItem'))}</button></div>
  </form>`;
}
function submitItem(form) {
  const old = itemById(form.dataset.id);
  if (!old) { back(); return; }
  const name = capital(text(form.elements.name.value, NAME_LEN));
  if (!name) {
    $('#name-error').hidden = false;
    form.elements.name.focus();
    return;
  }
  const next = copyData();
  const it = next.items.find(i => i.id === old.id);
  const area = next.areas.some(a => a.id === form.elements.area.value) ? form.elements.area.value : it.area;
  it.name = name;
  it.note = form.elements.note.value.trim().slice(0, NOTE_LEN);
  if (area !== old.area) learn(next, name, area);
  it.area = area;
  if (!save(next)) return;
  toast(tr('saved'));
  back();
}
function deleteItem(id) {
  const it = itemById(id);
  if (!it) return;
  const before = copyData();
  const next = copyData();
  next.items = next.items.filter(i => i.id !== id);
  if (!save(next)) return;
  back();
  toast(tr('deleted', it.name), tr('undo'), () => { if (save(before)) render(); }, 6000);
}

/* ---------- Areas: add and rename in a small sheet ---------- */
function openAreaForm(area) {
  sheet.innerHTML = `<form id="area-form" novalidate data-id="${area ? esc(area.id) : ''}">
    <h3>${esc(tr(area ? 'renameArea' : 'newArea'))}</h3>
    <label class="field"><span>${esc(tr('areaName'))}</span>
      <input type="text" name="aname" value="${area ? esc(areaName(area)) : ''}" maxlength="${AREA_LEN}" placeholder="${esc(tr('areaPlaceholder'))}" autocomplete="off"></label>
    <p class="error" id="area-error" hidden>${esc(tr('areaError'))}</p>
    <div class="btns">
      <button type="button" class="btn" data-act="sheet-close">${esc(tr('cancel'))}</button>
      <button class="btn primary grow">${esc(tr('save'))}</button>
    </div>
  </form>`;
  sheet.showModal();
  sheet.querySelector('input').focus();
}
function submitArea(form) {
  const typed = text(form.elements.aname.value, AREA_LEN);
  if (!typed) { $('#area-error').hidden = false; return; }
  const next = copyData();
  const old = form.dataset.id && next.areas.find(a => a.id === form.dataset.id);
  if (old) {
    /* A ready-made area renamed back to its own name follows the language again */
    old.name = old.key && typed === TEXT[lang]['a_' + old.key] ? '' : typed;
  } else {
    next.areas.splice(next.areas.length - 1, 0, { id: uid(), key: null, name: typed });
  }
  if (!save(next)) return;
  closeSheet();
  render();
}
function moveAreaUp(id) {
  const next = copyData();
  const at = next.areas.findIndex(a => a.id === id);
  if (at < 1 || next.areas[at].key === 'other') return;
  [next.areas[at - 1], next.areas[at]] = [next.areas[at], next.areas[at - 1]];
  if (save(next)) render();
}
function deleteArea(id) {
  const a = areaById(id);
  if (!a || a.key === 'other') return;
  const inside = data.items.filter(i => i.area === id).length;
  if (!confirm(inside ? tr('confirmDeleteArea', areaName(a), inside) : tr('confirmDeleteAreaEmpty', areaName(a)))) return;
  const next = copyData();
  const other = next.areas.find(x => x.key === 'other');
  next.areas = next.areas.filter(x => x.id !== id);
  next.items.forEach(i => { if (i.area === id) i.area = other.id; });
  Object.keys(next.learned).forEach(k => { if (next.learned[k] === id) delete next.learned[k]; });
  if (save(next)) render();
}

/* ---------- Menu ---------- */
function menuHtml() {
  const last = settings.lastBackup
    ? ' ' + tr('backupLast', new Date(settings.lastBackup + 'T12:00').toLocaleDateString(locale(), { dateStyle: 'medium' })) : '';
  const rows = data.areas.map((a, n) => {
    const isOther = a.key === 'other';
    const count = data.items.filter(i => i.area === a.id).length;
    return `<li>
      <span class="area-name">${esc(areaName(a))}${count ? ` <span class="sub">${count}</span>` : ''}</span>
      ${n && !isOther ? `<button class="mini" data-act="area-up" data-id="${esc(a.id)}" aria-label="${esc(tr('moveUp', areaName(a)))}">↑</button>` : '<span class="mini-gap"></span>'}
      <button class="mini" data-act="area-rename" data-id="${esc(a.id)}">${esc(tr('rename'))}</button>
      ${isOther ? '<span class="mini-gap"></span>' : `<button class="mini danger-text" data-act="area-delete" data-id="${esc(a.id)}" aria-label="${esc(tr('deleteArea', areaName(a)))}">×</button>`}
    </li>`;
  }).join('');
  return `<header class="topbar">
      <button class="icon-btn" data-act="back" aria-label="${esc(tr('back'))}">‹</button>
      <h2>${esc(tr('menu'))}</h2>
    </header>
    <div class="menu">
    ${linkMenuHtml()}
    <h3>${esc(tr('language'))}</h3>
    <div class="seg">
      <button data-act="lang" data-lang="en" aria-pressed="${lang === 'en'}">English</button>
      <button data-act="lang" data-lang="it" aria-pressed="${lang === 'it'}">Italiano</button>
    </div>
    <h3>${esc(tr('areas'))}</h3>
    <p class="note">${esc(tr('areasNote'))}</p>
    <ul class="area-list">${rows}</ul>
    <button class="btn" data-act="area-new">+ ${esc(tr('newArea'))}</button>
    <h3>${esc(tr('suggestions'))}</h3>
    <p class="note">${esc(tr('suggestionsNote', Object.keys(data.history).length))}</p>
    <button class="btn" data-act="forget">${esc(tr('forget'))}</button>
    ${listaToCopy() ? `<h3>${esc(tr('fromLista'))}</h3>
    <p class="note">${esc(tr('fromListaNote'))}</p>
    <button class="btn" data-act="copy-lista">${esc(tr('copyLista'))}</button>` : ''}
    <h3>${esc(tr('backup'))}</h3>
    <p class="note">${esc(tr('backupNote') + last)}</p>
    <div class="btns">
      <button class="btn primary" data-act="export">${esc(tr('exportBackup'))}</button>
      <label class="btn">${esc(tr('importBackup'))}<input type="file" accept=".json,application/json" id="import-file" hidden></label>
    </div>
    <section class="danger-zone">
      <h3>${esc(tr('resetList'))}</h3>
      <p class="note">${esc(tr('resetNote'))}</p>
      <button class="btn danger" data-act="reset">${esc(tr('resetList'))}</button>
    </section>
    <p class="note privacy">${esc(tr('privacy'))}</p>
    ${creditHtml()}
    </div>`;
}
function forget() {
  if (!confirm(tr('confirmForget'))) return;
  const next = copyData();
  next.history = {};
  next.learned = {};
  if (save(next)) { toast(tr('forgotten')); render(); }
}
function exportBackup() {
  try {
    const out = { app: 'lista-casa', version: 1, areas: data.areas, items: data.items, learned: data.learned, history: data.history };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
    const stamp = todayKey();
    a.download = `lista-casa-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    settings.lastBackup = stamp;
    saveSettings();
    toast(tr('backupSaved'));
    render();
  } catch (e) {
    toast(tr('backupFailed'));
  }
}
async function importBackup(file) {
  let d;
  try {
    if (file.size > 5e6) throw new Error('too big');
    d = JSON.parse(await file.text());
    if (!d || (d.app !== 'lista-casa' && d.app !== 'lista') || !Array.isArray(d.items)) throw new Error('bad data');
  } catch (e) {
    toast(tr('notBackup'));
    return;
  }
  if (!confirm(tr('confirmImport'))) return;
  if (!save(cleanData(d))) return;
  settings.lastBackup = todayKey();
  saveSettings();
  toast(tr('backupRestored'));
  render();
}
function resetAll() {
  if (!confirm(tr('confirmReset'))) return;
  if (save(freshData())) { toast(tr('resetDone')); render(); }
}

/* ---------- Copying the list from Lista (same site, so its storage can be read) ---------- */
function listaToCopy() {
  if (isBoard()) return null;
  try {
    const d = JSON.parse(localStorage.getItem(LISTA_KEY));
    return d && (Array.isArray(d.items) && d.items.length || d.history && Object.keys(d.history).length) ? d : null;
  } catch (e) { return null; }
}
function copyFromLista() {
  const d = listaToCopy();
  if (!d) return;
  if (data.items.length && !confirm(tr('confirmCopyLista'))) return;
  if (!save(cleanData(d))) return;
  toast(tr('copiedLista'));
  back();
  render();
}

/* ---------- Connecting a home screen ----------
   The phone makes a key and a mailbox name and shows them as a QR code.
   Every device that scans it can read the list; only the phone writes. */
const NTFY = 'https://ntfy.sh/';
const MAX_MSG = 3900;          // ntfy turns longer messages into attachments
const POLL_MS = 30000;
const RESEND_MS = 6 * 3600e3;  // ntfy keeps a message 12 hours: send again before it goes
const enc = new TextEncoder(), dec = new TextDecoder();
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const b64url = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64url = s => unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - s.length % 4) % 4));
const squeeze = async u8 => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
const unsqueeze = async u8 => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
const keyCache = new Map();
async function cryptoKey(k) {
  if (!keyCache.has(k)) keyCache.set(k, await crypto.subtle.importKey('raw', unb64url(k), 'AES-GCM', false, ['encrypt', 'decrypt']));
  return keyCache.get(k);
}
async function seal(obj, k) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const body = await squeeze(enc.encode(JSON.stringify(obj)));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await cryptoKey(k), body));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return b64(out);
}
async function unseal(txt, k) {
  const all = unb64(String(txt).trim());
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12) }, await cryptoKey(k), all.slice(12)));
  return JSON.parse(dec.decode(await unsqueeze(plain)));
}

const goodKey = v => typeof v === 'string' && /^[\w-]{43}$/.test(v);
const goodTopic = v => typeof v === 'string' && /^lca_[\w-]{20,40}$/.test(v);
function cleanLink(l) {
  if (!l || typeof l !== 'object' || !goodKey(l.k) || !goodTopic(l.t)) return null;
  if (l.role === 'phone') return { role: 'phone', k: l.k, t: l.t, lastSent: Number(l.lastSent) || 0, pending: l.pending === true };
  if (l.role === 'home') return { role: 'home', k: l.k, t: l.t };
  return null;
}
let link = null;
try { link = cleanLink(JSON.parse(localStorage.getItem(LINK_KEY))); } catch (e) { /* not connected */ }
function saveLink() {
  try { link ? localStorage.setItem(LINK_KEY, JSON.stringify(link)) : localStorage.removeItem(LINK_KEY); } catch (e) { /* storage blocked */ }
}
const isBoard = () => !!(link && link.role === 'home');
const isSender = () => !!(link && link.role === 'phone');
const clock = ms => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
function ago(ms) {
  const min = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (min < 1) return tr('justNow');
  if (min < 60) return tr('minAgo', min);
  const h = Math.round(min / 60);
  if (h < 24) return tr('hAgo', h);
  return new Date(ms).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) + ' ' + clock(ms);
}

async function post(topic, body, keepalive) {
  const r = await fetch(NTFY + topic, { method: 'POST', body, keepalive: !!keepalive });
  if (!r.ok) throw new Error('ntfy ' + r.status);
}

/* What travels: only what's still to buy, with the areas in order.
   v1: { v, k: 'list', ts, a: [[key, name]], i: [[name, note, areaIndex]], more } */
async function packList(ts) {
  const areas = data.areas.map(a => [a.key || '', a.name]);
  const index = new Map(data.areas.map((a, n) => [a.id, n]));
  let items = data.items.filter(i => !i.done).sort((a, b) => a.added - b.added).map(i => [i.name, i.note, index.get(i.area) || 0]);
  let more = 0;
  for (let round = 0; round < 40; round++) {
    const txt = await seal({ v: 1, k: 'list', ts, a: areas, i: items, more }, link.k);
    if (txt.length <= MAX_MSG) return txt;
    if (items.some(i => i[1])) items = items.map(i => [i[0], '', i[2]]);   // first, leave the notes out
    else { const cut = Math.max(1, Math.ceil(items.length / 10)); items = items.slice(0, -cut); more += cut; }
  }
  return null;
}

let changeNo = 0, sendTimer = null, sending = false, sendAgain = false;
function sendSoon() {
  if (!isSender()) return;
  changeNo++;
  link.pending = true;
  saveLink();
  clearTimeout(sendTimer);
  sendTimer = setTimeout(sendNow, 2000);
}
async function sendNow(keepalive) {
  clearTimeout(sendTimer);
  if (!isSender() || !navigator.onLine) return;
  if (sending) { sendAgain = true; return; }
  sending = true;
  const no = changeNo, ts = Date.now(), k = link.k;
  try {
    const txt = await packList(ts);
    if (txt && link && link.k === k) {
      await post(link.t, txt, keepalive);
      if (link && link.k === k) {
        link.lastSent = ts;
        if (no === changeNo) link.pending = false;
        saveLink();
        const el = $('#last-sent');
        if (el) el.textContent = tr('lastSent', ago(ts));
      }
    }
  } catch (e) { /* stays pending: sent again when back online */ }
  sending = false;
  if (sendAgain || (link && link.pending && no !== changeNo)) { sendAgain = false; sendTimer = setTimeout(sendNow, 1500); }
}
function sendIfNeeded() {
  if (isSender() && (link.pending || Date.now() - link.lastSent > RESEND_MS)) sendNow();
}

function linkMenuHtml() {
  if (isBoard()) return `<h3>${esc(tr('homeScreen'))}</h3>
    <p class="note">${esc(tr('isBoardNote'))}</p>
    <div class="btns"><button class="btn" data-act="back">${esc(tr('showBoard'))}</button>
    <button class="btn danger" data-act="board-stop">${esc(tr('boardStop'))}</button></div>`;
  if (isSender()) return `<h3>${esc(tr('homeScreen'))}</h3>
    <p class="note">${esc(tr('senderNote'))} <span id="last-sent">${link.lastSent ? esc(tr('lastSent', ago(link.lastSent))) : ''}</span></p>
    <div class="btns"><button class="btn" data-act="link-again">${esc(tr('showCodeAgain'))}</button>
    <button class="btn danger" data-act="link-stop">${esc(tr('stopSending'))}</button></div>`;
  return `<h3>${esc(tr('homeScreen'))}</h3>
    <p class="note">${esc(tr('linkIntro'))}</p>
    <div class="btns"><button class="btn primary" data-act="link">${esc(tr('connectHome'))}</button>
    <button class="btn" data-act="scan">${esc(tr('useAsBoard'))}</button></div>`;
}

/* The phone: show the code */
let linkTimer = null;
function linkHtml() {
  return `<header class="topbar">
      <button class="icon-btn" data-act="back" aria-label="${esc(tr('back'))}">‹</button>
      <h2>${esc(tr('connectHome'))}</h2>
    </header>
    <div class="menu pair">
      <ol class="steps">
        <li>${esc(tr('step1'))}</li>
        <li>${esc(tr('step2'))}</li>
        <li>${esc(tr('step3'))}</li>
      </ol>
      <canvas id="qr" class="qr" aria-label="${esc(tr('qrLabel'))}"></canvas>
      <p class="note center" id="link-status"></p>
      <p class="note">${esc(tr('codeSecret'))}</p>
      <div class="btns center"><button class="btn primary" data-act="back">${esc(tr('done'))}</button></div>
    </div>`;
}
function showCode() {
  if (isBoard()) { back(); return; }
  if (!isSender()) {
    link = { role: 'phone', k: b64url(crypto.getRandomValues(new Uint8Array(32))), t: 'lca_' + b64url(crypto.getRandomValues(new Uint8Array(18))), lastSent: 0, pending: true };
    saveLink();
  }
  const code = 'LCA1' + b64url(enc.encode(JSON.stringify({ k: link.k, t: link.t })));
  const qr = qrcode(0, 'M'); qr.addData(code); qr.make();
  const n = qr.getModuleCount(), quiet = 4, canvas = $('#qr');
  const scale = Math.max(3, Math.floor(Math.min(280, innerWidth - 60) / (n + quiet * 2)));
  canvas.width = canvas.height = (n + quiet * 2) * scale;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height); c.fillStyle = '#000';
  for (let r = 0; r < n; r++) for (let q = 0; q < n; q++) if (qr.isDark(r, q)) c.fillRect((q + quiet) * scale, (r + quiet) * scale, scale, scale);
  if (location.hostname === 'localhost') window.__lcaCode = code;
  /* Send the list now, so a screen that scans finds it straight away */
  link.pending = true;
  const status = () => {
    const el = $('#link-status');
    if (!el || !link) return;
    el.textContent = !navigator.onLine ? tr('offlineWait') : link.pending ? tr('sending') : tr('listSent', clock(link.lastSent));
  };
  sendNow().then(status);
  status();
  clearInterval(linkTimer);
  linkTimer = setInterval(status, 1500);
}
async function stopSending() {
  if (!isSender() || !confirm(tr('confirmStopSending'))) return;
  const old = link;
  link = null;
  saveLink();
  /* Tell the home screens, so they don't keep showing an old list */
  try { await post(old.t, await seal({ v: 1, k: 'bye', ts: Date.now() }, old.k)); } catch (e) { /* they'll see it's no longer updated */ }
  toast(tr('stoppedSending'));
  render();
}

/* The home screen: scan the code */
let scanStream = null, scanning = false;
function scanHtml() {
  return `<header class="topbar">
      <button class="icon-btn" data-act="back" aria-label="${esc(tr('back'))}">‹</button>
      <h2>${esc(tr('useAsBoard'))}</h2>
    </header>
    <div class="menu pair">
      <p class="note">${esc(tr('scanIntro'))}</p>
      <video id="scan-video" class="scan" playsinline muted></video>
      <p class="note center" id="scan-status"></p>
    </div>`;
}
async function startScan() {
  const status = $('#scan-status');
  stopScan();
  if (!('BarcodeDetector' in window)) { status.textContent = tr('noScanner'); return; }
  try {
    const detector = new BarcodeDetector({ formats: ['qr_code'] });
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    const video = $('#scan-video');
    if (!video) { stopScan(); return; }
    video.srcObject = scanStream;
    await video.play();
    status.textContent = tr('scanning');
    scanning = true;
    const tick = async () => {
      if (!scanning) return;
      try {
        const found = await detector.detect(video);
        const hit = found.find(f => f.rawValue && f.rawValue.startsWith('LCA1'));
        if (hit) { stopScan(); await joinCode(hit.rawValue); return; }
      } catch (e) { /* keep looking */ }
      setTimeout(tick, 250);
    };
    tick();
  } catch (e) { status.textContent = tr('noCamera'); }
}
function stopScan() {
  scanning = false;
  if (scanStream) { scanStream.getTracks().forEach(t => t.stop()); scanStream = null; }
}
async function joinCode(code) {
  const status = $('#scan-status');
  let inv;
  try {
    inv = JSON.parse(dec.decode(unb64url(code.slice(4))));
    if (!goodKey(inv.k) || !goodTopic(inv.t)) throw new Error('bad code');
    await cryptoKey(inv.k);
  } catch (e) { if (status) status.textContent = tr('badCode'); setTimeout(startScan, 2500); return; }
  link = { role: 'home', k: inv.k, t: inv.t };
  saveLink();
  boardData = { ts: 0, a: [], i: [], more: 0, since: 0, checked: 0, got: false };
  saveBoard();
  history.replaceState({ d: 0 }, '', location.pathname + location.search);
  render();
  toast(tr('boardReady'));
  poll();
  scheduleCheck();
}
function stopBoard() {
  if (!isBoard() || !confirm(tr('confirmBoardStop'))) return;
  link = null;
  saveLink();
  boardData = null;
  saveBoard();
  releaseAwake();
  back();
}

/* The home screen: the list in big writing, checked every 30 seconds */
const board = $('#board');
function cleanBoard(b) {
  if (!b || typeof b !== 'object') return null;
  const a = (Array.isArray(b.a) ? b.a : []).slice(0, 60).map(x => Array.isArray(x)
    ? [AREA_KEYS.includes(x[0]) ? x[0] : '', text(x[1], AREA_LEN)] : null).filter(x => x && (x[0] || x[1]));
  const i = (Array.isArray(b.i) ? b.i : []).slice(0, 500).map(x => Array.isArray(x)
    ? [text(x[0], NAME_LEN), text(x[1], NOTE_LEN), Math.max(0, Math.min(a.length - 1, Math.round(Number(x[2])) || 0))] : null).filter(x => x && x[0]);
  return {
    ts: Number(b.ts) || 0, a, i,
    more: Math.max(0, Math.min(9999, Math.round(Number(b.more)) || 0)),
    since: Number(b.since) || 0, checked: Number(b.checked) || 0, got: b.got === true,
  };
}
let boardData = null;
try { boardData = cleanBoard(JSON.parse(localStorage.getItem(BOARD_KEY))); } catch (e) { /* nothing yet */ }
function saveBoard() {
  try { boardData ? localStorage.setItem(BOARD_KEY, JSON.stringify(boardData)) : localStorage.removeItem(BOARD_KEY); } catch (e) { /* storage blocked */ }
}

function renderBoard() {
  if (!boardData) boardData = cleanBoard({});
  const b = boardData;
  const name = a => a[1] || (a[0] && TEXT[lang]['a_' + a[0]]) || '?';
  let body;
  if (!b.got) body = `<p class="board-msg">${esc(tr('boardWaiting'))}</p>`;
  else if (!b.i.length && !b.more) body = `<p class="board-msg">✓ ${esc(tr('nothingToBuy'))}</p>`;
  else body = b.a.map((a, n) => {
    const rows = b.i.filter(i => i[2] === n);
    if (!rows.length) return '';
    return `<section><h2>${esc(name(a))}</h2>${rows.map(i => `<p class="b-row">${esc(i[0])}${i[1] ? `<span class="b-note">${esc(i[1])}</span>` : ''}</p>`).join('')}</section>`;
  }).join('') + (b.more ? `<p class="b-row b-more">${esc(tr('andMore', b.more))}</p>` : '');
  $('#board-body').innerHTML = `<h1 class="b-title">${esc(tr('boardTitle'))}</h1>${body}`;
  renderBoardFoot();
  fitBoard();
}
function renderBoardFoot() {
  const b = boardData;
  if (!b || board.hidden) return;
  const parts = [];
  if (b.got) {
    const n = b.i.length + b.more;
    if (n) parts.push(tr(n === 1 ? 'thing1' : 'thingsN', n));
    parts.push(tr('updated', ago(b.ts)));
  } else {
    parts.push(pollFailed || !navigator.onLine ? tr('cantReach') : tr('stillWaiting'));
  }
  const stale = b.got && (!navigator.onLine || (b.checked && Date.now() - b.checked > 3 * POLL_MS + 15000) || !b.checked);
  const foot = $('#board-foot');
  foot.textContent = parts.join(' · ');
  if (stale) {
    const s = document.createElement('span');
    s.className = 'b-stale';
    s.textContent = (parts.length ? ' · ' : '') + (b.checked ? tr('offlineSince', clock(b.checked)) : tr('offlineNow'));
    foot.appendChild(s);
  }
}
/* Big writing, made smaller only when the list doesn't fit the screen */
function fitBoard() {
  if (board.hidden) return;
  let size = Math.min(34, Math.max(22, Math.round(Math.min(innerWidth, innerHeight) / 14)));
  board.style.setProperty('--big', size + 'px');
  while (size > 15 && board.scrollHeight > innerHeight + 2) {
    size -= 1;
    board.style.setProperty('--big', size + 'px');
  }
}
addEventListener('resize', () => fitBoard());

let polling = false, pollFailed = false;
async function poll() {
  if (!isBoard() || !navigator.onLine) { renderBoardFoot(); return; }
  if (polling) return;
  polling = true;
  const k = link.k, t = link.t;
  try {
    const since = boardData && boardData.since ? boardData.since - 1 : 'all';
    const r = await fetch(`${NTFY}${t}/json?poll=1&since=${since}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('ntfy ' + r.status);
    const lines = (await r.text()).split('\n');
    if (!isBoard() || link.k !== k) throw new Error('changed');
    let changed = false, gone = false;
    for (const line of lines) {
      if (!line.trim()) continue;
      let ev; try { ev = JSON.parse(line); } catch (e) { continue; }
      if (ev.event !== 'message' || typeof ev.message !== 'string') continue;
      boardData.since = Math.max(boardData.since || 0, Number(ev.time) || 0);
      let m; try { m = await unseal(ev.message, k); } catch (e) { continue; }   // not locked with our key: ignore
      if (!m || !(Number(m.ts) > boardData.ts)) continue;
      if (m.k === 'bye') { gone = true; break; }
      if (m.k !== 'list') continue;
      const clean = cleanBoard(m);
      Object.assign(boardData, { ts: clean.ts, a: clean.a, i: clean.i, more: clean.more, got: true });
      changed = true;
    }
    if (gone) {
      link = null; saveLink();
      boardData = null; saveBoard();
      releaseAwake();
      polling = false;
      render();
      toast(tr('boardDisconnected'), null, null, 15000);
      return;
    }
    boardData.checked = Date.now();
    pollFailed = false;
    saveBoard();
    if (changed && !board.hidden) renderBoard();
    else renderBoardFoot();
  } catch (e) { pollFailed = true; renderBoardFoot(); }
  polling = false;
}
/* Every 30 seconds; every 4 seconds while the home screen still waits for its first list */
let nextCheck = null;
function scheduleCheck() {
  clearTimeout(nextCheck);
  const waiting = isBoard() && !(boardData && boardData.got);
  nextCheck = setTimeout(() => {
    if (isBoard()) poll(); else if (isSender()) sendIfNeeded();
    scheduleCheck();
  }, waiting ? 4000 : POLL_MS);
}
scheduleCheck();
addEventListener('online', () => { poll(); sendIfNeeded(); });
addEventListener('offline', renderBoardFoot);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (isSender() && link.pending) sendNow(true); }
  else { poll(); sendIfNeeded(); if (isBoard() && !board.hidden) keepAwake(); }
});

/* Keep the screen on while it shows the list (the phone's "Stay awake" setting does it while charging too) */
let wakeLock = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { /* not allowed now */ }
}
function releaseAwake() { if (wakeLock) wakeLock.release().catch(() => {}); wakeLock = null; }

/* ---------- Toast, with an optional button (Change, Undo) ---------- */
let toastTimer, toastAction = null;
const toastEl = $('#toast');
function toast(msg, actionLabel, action, ms) {
  toastEl.querySelector('.toast-msg').textContent = msg;
  const btn = toastEl.querySelector('.toast-btn');
  btn.hidden = !actionLabel;
  btn.textContent = actionLabel || '';
  toastAction = action || null;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, ms || 2600);
}
function hideToast() {
  clearTimeout(toastTimer);
  toastEl.hidden = true;
  toastAction = null;
}

/* ---------- Events ---------- */
/* Tapping a suggestion or + must not take the focus from the box, or the keyboard would close */
document.addEventListener('pointerdown', e => {
  if (e.target.closest('.chip, #add-btn')) e.preventDefault();
});
addInput.addEventListener('input', showSuggestions);

document.addEventListener('click', e => {
  if (e.target.closest('.toast-btn')) {
    const act = toastAction;
    hideToast();
    if (act) act();
    return;
  }
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = b.dataset.id;
  switch (b.dataset.act) {
    case 'back': back(); break;
    case 'menu': go('menu'); break;
    case 'tick': toggle(id); break;
    case 'open': if (itemById(id)) go('item/' + encodeURIComponent(id)); break;
    case 'sugg': addInput.value = ''; showSuggestions(); addItem(b.dataset.name); addInput.focus(); break;
    case 'clear': clearBought(); break;
    case 'pick-area': moveItem(id, b.dataset.area); break;
    case 'sheet-close': closeSheet(); break;
    case 'delete-item': deleteItem(id); break;
    case 'area-new': openAreaForm(null); break;
    case 'area-rename': { const a = areaById(id); if (a) openAreaForm(a); break; }
    case 'area-up': moveAreaUp(id); break;
    case 'area-delete': deleteArea(id); break;
    case 'forget': forget(); break;
    case 'lang': setLang(b.dataset.lang); break;
    case 'export': exportBackup(); break;
    case 'reset': resetAll(); break;
    case 'copy-lista': copyFromLista(); break;
    case 'link': go('link'); break;
    case 'link-again': go('link'); break;
    case 'link-stop': stopSending(); break;
    case 'scan': go('scan'); break;
    case 'board-stop': stopBoard(); break;
  }
});
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });

document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.id === 'add-form') submitAdd();
  else if (e.target.id === 'item-form') submitItem(e.target);
  else if (e.target.id === 'area-form') submitArea(e.target);
});
document.addEventListener('input', e => {
  if (e.target.name === 'name' && $('#name-error')) $('#name-error').hidden = true;
  if (e.target.name === 'aname' && $('#area-error')) $('#area-error').hidden = true;
});
document.addEventListener('change', e => {
  if (e.target.id === 'import-file') {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) importBackup(file);
  }
});

/* ---------- Start ---------- */
(() => {
  staticText();
  let saved = null;
  try {
    saved = localStorage.getItem(DATA_KEY);
    data = saved ? cleanData(JSON.parse(saved)) : freshData();
  } catch (e) {
    if (saved === null) {
      home.hidden = true;
      page.hidden = false;
      page.innerHTML = `<p class="hint">${esc(tr('storageError'))}</p>`;
      return;
    }
    data = freshData();
  }
  render();
  if (isBoard()) poll();
  sendIfNeeded();
})();

/* ---------- Offline support ---------- */
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) location.reload(); });
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
