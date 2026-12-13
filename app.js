/* Find My Renewals - the app.
   Stage 1: add, list, status colors, search, edit, delete with undo.
   Stage 2: Renewed pop-up with history, Ignore pop-up and Ignored list, "..." menu, History screen. */
(function () {
  'use strict';

  var D = window.FMRDates, I = window.FMRi18n, ICONS = window.FMR_ICONS;
  var STARTER = window.FMR_STARTER_TYPES;
  var appEl = document.getElementById('app');
  var tabEl = document.getElementById('tabbar');
  var toastEl = document.getElementById('toast');

  var state = null;
  var ui = { search: '', moreTypes: false, draft: null, storageBroken: false, today: D.localDate() };

  /* ---------- Storage: IndexedDB on this device only, localStorage as a fallback ---------- */
  var Store = (function () {
    var DB_NAME = 'find-my-renewals', KEY = 'state', LS_KEY = 'fmr-state';
    var dbPromise = null;
    function openDb() {
      if (dbPromise) return dbPromise;
      dbPromise = new Promise(function (resolve, reject) {
        if (!window.indexedDB) return reject(new Error('no indexedDB'));
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function () { req.result.createObjectStore('kv'); };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { reject(req.error); };
      });
      return dbPromise;
    }
    function idbGet() {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var r = db.transaction('kv', 'readonly').objectStore('kv').get(KEY);
          r.onsuccess = function () { resolve(r.result || null); };
          r.onerror = function () { reject(r.error); };
        });
      });
    }
    function idbPut(value) {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(value, KEY);
          tx.oncomplete = function () { resolve(); };
          tx.onerror = function () { reject(tx.error); };
        });
      });
    }
    function lsGet() { try { var s = localStorage.getItem(LS_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
    function lsPut(v) { localStorage.setItem(LS_KEY, JSON.stringify(v)); }
    // Extra entries (document photos) live in the same IndexedDB store under their own keys.
    function idbReq(mode, fn) {
      return openDb().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction('kv', mode), r = fn(tx.objectStore('kv'));
          tx.oncomplete = function () { resolve(r && r.result); };
          tx.onerror = function () { reject(tx.error); };
          tx.onabort = function () { reject(tx.error); };
        });
      });
    }
    return {
      getKey: function (k) { return idbReq('readonly', function (s) { return s.get(k); }); },
      putKey: function (k, v) { return idbReq('readwrite', function (s) { return s.put(v, k); }); },
      delKey: function (k) { return idbReq('readwrite', function (s) { return s.delete(k); }); },
      keys: function () { return idbReq('readonly', function (s) { return s.getAllKeys(); }); },
      eraseAll: function () {
        try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* ignore */ }
        return openDb().then(function (db) { db.close(); }).catch(function () {}).then(function () {
          return new Promise(function (resolve) {
            var r = indexedDB.deleteDatabase(DB_NAME);
            r.onsuccess = r.onerror = r.onblocked = function () { resolve(); };
          });
        });
      },
      load: function () {
        return idbGet().then(function (v) { return v || lsGet(); }, function () { return lsGet(); });
      },
      save: function (v) {
        var copy = JSON.parse(JSON.stringify(v));
        return idbPut(copy).catch(function () { lsPut(copy); });
      }
    };
  })();

  var saveTimer = null;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 150);
  }
  function flushSave() {
    clearTimeout(saveTimer);
    saveTimer = null;
    return Store.save(state).then(function () {
      if (ui.storageBroken) { ui.storageBroken = false; render(); }
    }, function () {
      if (!ui.storageBroken) { ui.storageBroken = true; render(); }
    });
  }

  function defaultState() {
    var nav = (navigator.language || 'en').toLowerCase();
    return {
      version: 1,
      items: [],
      customTypes: [],
      hiddenTypes: [],
      people: [],
      history: [],
      house: window.FMRHouseCore.empty(),
      settings: { lang: nav.indexOf('es') === 0 ? 'es' : 'en' }
    };
  }

  /* ---------- Helpers ---------- */
  function L() { return state.settings.lang; }
  function t(k, v) { return I.t(k, v, L()); }
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function norm(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }
  function lowerFirst(s) { return s.charAt(0).toLowerCase() + s.slice(1); }

  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') el.className = v;
        else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else if (k === 'checked' || k === 'open' || k === 'disabled') el[k] = !!v;
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    for (var i = 2; i < arguments.length; i++) append(el, arguments[i]);
    return el;
  }
  function append(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { append(el, x); }); return; }
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  function icon(name, cls) {
    var wrap = document.createElement('span');
    wrap.innerHTML = '<svg class="i ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICONS[name] || ICONS.calendar) + '</svg>';
    return wrap.firstChild;
  }

  /* ---------- Types ---------- */
  function allTypes() {
    var hidden = state.hiddenTypes || [];
    return STARTER.filter(function (x) { return hidden.indexOf(x.id) < 0; }).concat(state.customTypes || []);
  }
  function typeById(id) {
    var all = STARTER.concat(state.customTypes || []);
    for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  function typeName(ty) {
    if (!ty) return '';
    if (typeof ty.name === 'string') return ty.name;
    return ty.name[L()] || ty.name.en;
  }

  /* ---------- Items ---------- */
  function itemById(id) {
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i];
    return null;
  }
  function sortedItems(list) {
    return list.slice().sort(function (a, b) {
      return a.date < b.date ? -1 : a.date > b.date ? 1 : a.title.localeCompare(b.title);
    });
  }
  function relText(date) { return I.relativeText(D.relative(date, ui.today), L()); }
  function isDueType(it) { var ty = typeById(it.typeId); return !!(ty && ty.due); }
  function itemLine(it) {
    var st = D.status(it.date, ui.today);
    var date = I.formatDate(it.date, L());
    var due = isDueType(it);
    if (st === 'today') return t(due ? 'lineDueToday' : 'lineToday');
    if (st === 'expired') return t(due ? 'lineWasDue' : 'lineExpired', { date: date }) + ' · ' + lowerFirst(relText(it.date));
    return t(due ? 'lineDue' : 'lineExpires', { date: date }) + ' · ' + lowerFirst(relText(it.date));
  }
  function newDraft(ty) {
    return {
      typeId: ty.id,
      title: ty.id === 'other' ? '' : typeName(ty),
      date: '',
      every: ty.every ? clone(ty.every) : null,
      warnings: (ty.warnings || []).map(function (w) { return { n: w.n, unit: w.unit, on: true }; }),
      notes: '', cost: null, link: '', phone: '', last4: '',
      // When Home is showing one person, new reminders start out as theirs.
      personId: currentFilter()
    };
  }

  /* ---------- People (labels only) ---------- */
  function personById(id) {
    if (!id) return null;
    for (var i = 0; i < state.people.length; i++) if (state.people[i].id === id) return state.people[i];
    return null;
  }
  function currentFilter() {
    var f = state.settings.personFilter;
    return f && personById(f) ? f : null;
  }
  function addPerson(name) {
    name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (!name) return { error: 'errPersonName' };
    var dup = state.people.some(function (p) { return norm(p.name) === norm(name); });
    if (dup) return { error: 'personExists' };
    var p = { id: uid(), name: name };
    state.people.push(p);
    scheduleSave();
    return { person: p };
  }
  function safeLink(s) {
    s = String(s || '').trim();
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'https://' + s;
    try {
      var u = new URL(s);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
      if (u.hostname.indexOf('.') < 0) return '';
      return u.href;
    } catch (e) { return ''; }
  }
  function telHref(p) { var d = String(p || '').replace(/[^\d+]/g, ''); return d ? 'tel:' + d : ''; }
  function warnDays(w) { return w.unit === 'months' ? w.n * 30.44 : w.unit === 'weeks' ? w.n * 7 : w.n; }
  function sortWarnings(ws) { ws.sort(function (a, b) { return warnDays(b) - warnDays(a); }); }

  /* ---------- Toast with undo ---------- */
  var toastTimer = null;
  function showToast(msg, undoFn, ms) {
    clearTimeout(toastTimer);
    toastEl.innerHTML = '';
    var box = h('div', { class: 'toast', role: 'status' }, h('span', null, msg),
      undoFn ? h('button', { type: 'button', onclick: function () { hideToast(); undoFn(); } }, t('undo')) : null);
    toastEl.appendChild(box);
    toastTimer = setTimeout(hideToast, ms || (undoFn ? 10000 : 3000));
  }
  function hideToast() { clearTimeout(toastTimer); toastEl.innerHTML = ''; }

  /* ---------- Document photos: stored only in this browser's storage, never uploaded ---------- */
  var photoUrls = {};   // item id -> object URL for showing it
  function photoKey(id) { return 'photo:' + id; }
  function getPhoto(id) { return Store.getKey(photoKey(id)).catch(function () { return null; }); }
  function putPhoto(id, blob) {
    forgetPhotoUrl(id);
    return Store.putKey(photoKey(id), blob);
  }
  function delPhoto(id) { forgetPhotoUrl(id); return Store.delKey(photoKey(id)).catch(function () {}); }
  function forgetPhotoUrl(id) { if (photoUrls[id]) { URL.revokeObjectURL(photoUrls[id]); delete photoUrls[id]; } }
  function photoUrl(id) {
    if (photoUrls[id]) return Promise.resolve(photoUrls[id]);
    return getPhoto(id).then(function (b) { if (!b) return null; photoUrls[id] = URL.createObjectURL(b); return photoUrls[id]; });
  }
  // Shrinks the picture and saves it again as JPEG. Re-drawing it also drops hidden data such as GPS location.
  function processImage(file) {
    var MAX = 1600;
    if (!file || !/^image\//.test(file.type || 'image/')) return Promise.reject(new Error('notimage'));
    if (file.size > 30 * 1024 * 1024) return Promise.reject(new Error('toobig'));
    var loader = window.createImageBitmap
      ? createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return createImageBitmap(file); })
      : new Promise(function (resolve, reject) {
        var url = URL.createObjectURL(file), img = new Image();
        img.onload = function () { resolve(img); setTimeout(function () { URL.revokeObjectURL(url); }, 0); };
        img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('notimage')); };
        img.src = url;
      });
    return loader.then(function (img) {
      var w = img.width, hgt = img.height, scale = Math.min(1, MAX / Math.max(w, hgt));
      var c = document.createElement('canvas');
      c.width = Math.round(w * scale); c.height = Math.round(hgt * scale);
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      if (img.close) img.close();
      return new Promise(function (resolve, reject) {
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('notimage')); }, 'image/jpeg', 0.82);
      });
    });
  }
  // Photo field for Add and Edit. ctl: { has(), get() -> Promise<Blob|null>, set(blob|null) -> Promise }
  function photoField(ctl) {
    var box = h('div', { class: 'field' });
    var err = h('p', { class: 'err', hidden: true });
    function draw() {
      box.innerHTML = '';
      box.appendChild(h('span', { style: 'font-weight:700' }, t('fPhoto')));
      box.appendChild(h('span', { class: 'field-help' }, t('photoHelp')));
      var picker = h('input', { type: 'file', accept: 'image/*', class: 'sr-only', tabindex: '-1',
        onchange: function (e) {
          var f = e.target.files && e.target.files[0];
          e.target.value = '';
          if (!f) return;
          err.hidden = true;
          processImage(f).then(function (blob) { return ctl.set(blob); }).then(draw, function (ex) {
            err.textContent = t(ex && ex.message === 'toobig' ? 'photoTooBig' : 'photoFailed'); err.hidden = false;
          });
        } });
      var pickBtn = h('button', { type: 'button', class: 'btn secondary', onclick: function () { picker.click(); } },
        icon('camera'), ctl.has() ? t('photoReplace') : t('photoAdd'));
      if (ctl.has()) {
        var img = h('img', { class: 'thumb', alt: t('photoAlt') });
        ctl.get().then(function (b) { if (b) { var u = URL.createObjectURL(b); img.onload = function () { URL.revokeObjectURL(u); }; img.src = u; } });
        box.appendChild(img);
        box.appendChild(h('div', { class: 'grid2' }, pickBtn,
          h('button', { type: 'button', class: 'btn danger-quiet', onclick: function () { ctl.set(null).then(draw); } }, t('photoRemove'))));
      } else box.appendChild(pickBtn);
      box.appendChild(picker);
      box.appendChild(err);
    }
    draw();
    return box;
  }
  function openPhoto(it) {
    photoUrl(it.id).then(function (u) {
      if (!u) return;
      openSheet(it.title, function () {
        return [h('img', { class: 'photo-full', src: u, alt: t('photoAlt') }), h('p', { class: 'hint' }, t('photoHelp'))];
      });
    });
  }

  /* ---------- Pop-ups (native <dialog>: Escape and the back button close them) ---------- */
  var openDialog = null;
  function openSheet(title, buildBody, onClose) {
    closeSheet();
    var dlg = h('dialog', { class: 'sheet', 'aria-labelledby': 'sheet-title' });
    if (onClose) dlg.addEventListener('close', function () { var f = onClose; onClose = null; if (f) f(); });
    function close() { closeSheet(); }
    var inner = h('div', { class: 'sheet-in' },
      h('div', { class: 'sheet-head' }, h('h2', { id: 'sheet-title' }, title),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('close'), onclick: close }, icon('x'))));
    append(inner, buildBody(close));
    dlg.appendChild(inner);
    dlg.addEventListener('close', function () {
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      if (openDialog === dlg) openDialog = null;
    });
    // A tap on the dimmed area outside the sheet closes it.
    dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
    document.body.appendChild(dlg);
    openDialog = dlg;
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }
  function closeSheet() {
    if (!openDialog) return;
    var d = openDialog; openDialog = null;
    if (d.open && d.close) d.close();
    else d.dispatchEvent(new Event('close'));
    if (d.parentNode) d.parentNode.removeChild(d);
  }
  function optBtn(ic, title, sub, fn, close, cls) {
    return h('button', { type: 'button', class: 'opt' + (cls ? ' ' + cls : ''), 'aria-label': title + (sub ? '. ' + sub : ''),
      onclick: function () { close(); fn(); } },
      icon(ic), h('div', null, h('div', { class: 't' }, title), sub ? h('div', { class: 's' }, sub) : null));
  }
  function fd(s) { return I.formatDate(s, L()); }
  function parseCost(s) {
    var v = String(s || '').replace(/[^0-9.]/g, '');
    return v === '' || isNaN(parseFloat(v)) ? null : Math.round(parseFloat(v) * 100) / 100;
  }

  /* ---------- Renewed, Ignore, menu ---------- */
  function indexOfItem(id) {
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return i;
    return -1;
  }
  function isIgnored(it) {
    if (!it.ignore) return false;
    if (it.ignore.never) return true;
    return !!(it.ignore.until && it.ignore.until > ui.today);
  }
  // Next date from the renewal cycle, moved forward past today if it was long overdue.
  function suggestNext(it) {
    var nx = D.nextDate(it.date, it.every, it.anchorDay), guard = 0;
    while (nx && nx <= ui.today && guard++ < 1000) nx = D.nextDate(nx, it.every, it.anchorDay);
    return nx;
  }
  /* ---------- Alerts ---------- */
  // A reminder "has an alert" once its latest warning day has arrived, or on/after its date.
  function activeAlert(it) {
    if (isIgnored(it)) return null;
    var st = D.status(it.date, ui.today);
    if (st === 'expired' || st === 'today') return { key: it.id + '|' + it.date + '|' + st, kind: st, it: it };
    var best = null;
    (it.warnings || []).forEach(function (w) {
      if (w.on === false || !w.n) return;
      var wd = D.warningDate(it.date, w);
      if (wd <= ui.today && (!best || wd > best.wd)) best = { w: w, wd: wd };
    });
    if (!best) return null;
    return { key: it.id + '|' + best.wd, kind: 'warning', w: best.w, wd: best.wd, it: it };
  }
  function activeAlerts() {
    var out = [];
    sortedItems(state.items).forEach(function (it) { var a = activeAlert(it); if (a) out.push(a); });
    return out;
  }
  function unseenAlerts() {
    var seen = state.alerts.seen;
    return activeAlerts().filter(function (a) { return seen.indexOf(a.key) < 0; });
  }
  function markAlertsSeen() {
    var keys = activeAlerts().map(function (a) { return a.key; });
    var same = keys.length === state.alerts.seen.length && keys.every(function (k) { return state.alerts.seen.indexOf(k) >= 0; });
    if (same) return;
    state.alerts.seen = keys;
    scheduleSave();
  }
  // Warning days still to come (next 90 days), for the Alerts screen.
  function upcomingWarnings() {
    var end = D.addDays(ui.today, 90), out = [];
    state.items.forEach(function (it) {
      if (isIgnored(it) || it.date <= ui.today) return;
      (it.warnings || []).forEach(function (w) {
        if (w.on === false) return;
        var wd = D.warningDate(it.date, w);
        if (wd > ui.today && wd <= end) out.push({ it: it, w: w, wd: wd });
      });
    });
    out.sort(function (a, b) { return a.wd < b.wd ? -1 : a.wd > b.wd ? 1 : 0; });
    return out.slice(0, 12);
  }
  function alertReason(a) {
    if (a.kind !== 'warning') return itemLine(a.it);
    return t('warnFired', { w: I.warningText(a.w, L()) }) + ' · ' + itemLine(a.it);
  }

  /* ---------- Browser notifications (optional, only while the app runs) ---------- */
  function notifySupported() { return 'Notification' in window; }
  function showNotification(title, body, tag) {
    var opts = { body: body, tag: tag, icon: 'icon.svg' };
    // Android Chrome only allows notifications through a service worker (added in Stage 6).
    if (navigator.serviceWorker && navigator.serviceWorker.controller) {
      return navigator.serviceWorker.ready.then(function (reg) { return reg.showNotification(title, opts); });
    }
    try { new Notification(title, opts); return Promise.resolve(); } catch (e) { return Promise.reject(e); }
  }
  function notifyNew() {
    if (!state.settings.notify || !notifySupported() || Notification.permission !== 'granted') return;
    var act = activeAlerts();
    var done = state.alerts.notified;
    var fresh = act.filter(function (a) { return done.indexOf(a.key) < 0 && state.alerts.seen.indexOf(a.key) < 0; });
    fresh.slice(0, 5).forEach(function (a) { showNotification(a.it.title, alertReason(a), a.key).catch(function () {}); });
    var keys = act.map(function (a) { return a.key; });
    var next = keys.filter(function (k) { return done.indexOf(k) >= 0 || fresh.some(function (a) { return a.key === k; }); });
    if (next.join() !== done.join()) { state.alerts.notified = next; scheduleSave(); }
  }

  /* ---------- Calendar file ---------- */
  function downloadCalendar(items, filename) {
    var res = window.FMRCalendar.build(items, {
      today: ui.today,
      now: new Date(),
      description: t('icsDesc'),
      summary: function (it) { return t(isDueType(it) ? 'icsDue' : 'icsExpires', { title: it.title }); },
      alarmText: function (it, w) {
        return w.n ? t('icsAlarm', { title: it.title, w: I.warningText(w, L()) }) : t(isDueType(it) ? 'icsDue' : 'icsExpires', { title: it.title });
      }
    });
    if (!res.count) { showToast(t('icsNone')); return; }
    var blob = new Blob([res.text], { type: 'text/calendar;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
    showToast(res.count === 1 ? t('icsReady1') : t('icsReady', { n: res.count }));
  }
  function calendarItems() {
    return state.items.filter(function (it) { return !(it.ignore && it.ignore.never); }).map(function (it) {
      if (!isIgnored(it)) return it;
      // Ignored for a while: leave out the alarms that would ring before it comes back.
      var c = clone(it);
      c.warnings = (c.warnings || []).map(function (w) {
        return D.warningDate(c.date, w) < it.ignore.until ? { n: w.n, unit: w.unit, on: false } : w;
      });
      return c;
    });
  }

  // Change one reminder, with a 10-second Undo that puts it back exactly as it was.
  function changeItem(id, fn, msg) {
    var idx = indexOfItem(id);
    if (idx < 0) return;
    var before = clone(state.items[idx]);
    fn(state.items[idx]);
    state.items[idx].updatedAt = new Date().toISOString();
    scheduleSave(); render();
    showToast(msg, function () {
      var j = indexOfItem(id);
      if (j >= 0) state.items[j] = before;
      scheduleSave(); render();
    });
  }

  function openRenewed(it) {
    var due = isDueType(it);
    var sug = suggestNext(it) || '';
    openSheet(t(due ? 'doneTitle' : 'renewedTitle') + ': ' + it.title, function (close) {
      var err = h('p', { class: 'err', id: 'err-new', hidden: true }, t('errNewDate'));
      var warn = h('p', { class: 'warn-note', hidden: true }, t('sameDateWarn'));
      var dateIn = h('input', { class: 'input', id: 'f-new-date', type: 'date', value: sug, min: '1900-01-01', max: '2200-12-31',
        'aria-describedby': 'err-new', oninput: check, onchange: check });
      function check() {
        err.hidden = true; dateIn.removeAttribute('aria-invalid');
        warn.hidden = !(D.isValid(dateIn.value) && dateIn.value <= it.date);
      }
      var help = it.every ? t(due ? 'newDateHelpDue' : 'newDateHelp', { every: I.everyText(it.every, L()) })
        : t(due ? 'newDateNoRepeatDue' : 'newDateNoRepeat');
      var costIn = h('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '$0.00', autocomplete: 'off',
        value: typeof it.cost === 'number' ? it.cost.toFixed(2) : '' });
      return [
        h('p', { class: 'hint' }, t('oldDateWas', { date: fd(it.date) })),
        h('label', { class: 'field' }, t(due ? 'nextDueQ' : 'newDateQ'), dateIn, h('span', { class: 'field-help' }, help)),
        err, warn,
        h('label', { class: 'field' }, t('costThisTime'), costIn),
        h('button', { type: 'button', class: 'btn primary block', onclick: function () {
          if (!D.isValid(dateIn.value)) { err.hidden = false; dateIn.setAttribute('aria-invalid', 'true'); dateIn.focus(); return; }
          var newDate = dateIn.value, cost = parseCost(costIn.value);
          close();
          doRenew(it.id, newDate, cost, sug);
        } }, t('save')),
        h('button', { type: 'button', class: 'btn quiet block', onclick: close }, t('cancel'))
      ];
    });
  }
  function doRenew(id, newDate, cost, suggested) {
    var idx = indexOfItem(id);
    if (idx < 0) return;
    var it = state.items[idx], due = isDueType(it);
    var before = clone(it);
    var entry = { id: uid(), itemId: it.id, title: it.title, typeId: it.typeId, kind: due ? 'done' : 'renewed',
      on: ui.today, oldDate: it.date, newDate: newDate, cost: cost };
    state.history.push(entry);
    // Keep the original day (e.g. the 31st) when the suggested date was used; otherwise follow the new date.
    if (newDate !== suggested || !it.anchorDay) it.anchorDay = D.parse(newDate).d;
    it.date = newDate;
    if (cost !== null) it.cost = cost;
    it.ignore = null;
    it.updatedAt = new Date().toISOString();
    scheduleSave(); render();
    showToast(t(due ? 'doneToast' : 'renewedToast', { date: fd(newDate) }), function () {
      var j = indexOfItem(id);
      if (j >= 0) state.items[j] = before;
      state.history = state.history.filter(function (e) { return e.id !== entry.id; });
      scheduleSave(); render();
    });
  }

  function openIgnore(it) {
    var next = D.nextDate(it.date, it.every, it.anchorDay);
    var until = D.addMonths(ui.today, 3);
    openSheet(t('ignoreTitle'), function (close) {
      return [
        h('p', { class: 'hint' }, it.title),
        next ? optBtn('repeat', t('skipOne'), t('skipOneSub', { date: fd(next) }), function () {
          changeItem(it.id, function (x) { x.date = next; x.ignore = null; }, t('skippedToast', { date: fd(next) }));
        }, close) : null,
        optBtn('pause', t('ignore3'), t('ignore3Sub', { date: fd(until) }), function () {
          changeItem(it.id, function (x) { x.ignore = { until: until }; }, t('ignoredToast', { date: fd(until) }));
        }, close),
        optBtn('x', t('ignoreNever'), t('ignoreNeverSub'), function () {
          changeItem(it.id, function (x) { x.ignore = { never: true }; }, t('neverToast'));
        }, close),
        h('button', { type: 'button', class: 'btn quiet block', onclick: close }, t('cancel'))
      ];
    });
  }

  function openMenu(it) {
    openSheet(it.title, function (close) {
      return [
        optBtn('pencil', t('edit'), null, function () { location.hash = '#/item/' + encodeURIComponent(it.id) + '/edit'; }, close),
        optBtn('pause', t('ignore'), null, function () { openIgnore(it); }, close),
        optBtn('trash', t('delete'), null, function () { deleteItem(it.id); }, close, 'danger')
      ];
    });
  }

  function deleteItem(id) {
    var idx = -1;
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) idx = i;
    if (idx < 0) return;
    var removed = state.items.splice(idx, 1)[0];
    var photo = null;
    // The photo is erased from storage right away; Undo puts it back from memory.
    if (removed.hasPhoto) getPhoto(id).then(function (b) { photo = b; return delPhoto(id); });
    scheduleSave();
    location.hash = '#/';
    showToast(t('deleted') + ' ' + removed.title, function () {
      state.items.splice(Math.min(idx, state.items.length), 0, removed);
      if (photo) putPhoto(id, photo);
      scheduleSave();
      render();
    });
  }

  /* ---------- Shared pieces ---------- */
  function langSwitch() {
    function b(code, label) {
      return h('button', { type: 'button', 'aria-pressed': L() === code ? 'true' : 'false', lang: code,
        onclick: function () {
          if (L() === code) return;
          state.settings.lang = code; scheduleSave(); render();
        } }, label);
    }
    return h('div', { class: 'lang', role: 'group', 'aria-label': t('langSwitch') }, b('en', 'EN'), b('es', 'ES'));
  }
  function header(title, backHref, extra) {
    // Screens with a Back link put the title on its own line, so long titles never squeeze or split.
    if (backHref) {
      return h('div', { class: 'top-wrap' },
        h('div', { class: 'top' },
          h('a', { class: 'back', href: backHref }, icon('back'), t('back')),
          h('div', { class: 'top-right' }, langSwitch(), extra || null)),
        title ? h('h1', { class: 'page-title' }, title) : null);
    }
    return h('div', { class: 'top' },
      h('div', { class: 'top-left' },
        backHref ? h('a', { class: 'back', href: backHref, 'aria-label': t('back') }, icon('back'), t('back')) : null,
        h('h1', null, title)),
      h('div', { class: 'top-right' }, langSwitch(), extra || null));
  }
  function badge(st) { return h('span', { class: 'badge b-' + st }, t('st_' + st)); }
  function storageNotice() { return ui.storageBroken ? h('div', { class: 'banner-warn', role: 'alert' }, t('storageWarn')) : null; }

  function renderTabbar(active) {
    var tabs = [['home', '#/', 'tabHome'], ['house', '#/house', 'tabHouse'], ['add', '#/add', 'tabAdd'], ['people', '#/people', 'tabPeople'], ['history', '#/history', 'tabHistory']];
    tabEl.innerHTML = '';
    var nav = h('nav', { 'aria-label': 'Main' });
    tabs.forEach(function (x) {
      nav.appendChild(h('a', { href: x[1], 'aria-current': active === x[0] ? 'page' : null },
        icon('tab' + x[2].slice(3)), t(x[2])));
    });
    tabEl.appendChild(nav);
  }

  /* ---------- Screen: Home ---------- */
  function screenHome() {
    var list = h('div', { class: 'screen', style: 'gap:10px' });
    var unseen = unseenAlerts();
    var bell = h('a', { class: 'icon-btn bell', href: '#/alerts',
      'aria-label': unseen.length ? t('alertsNew', { n: unseen.length }) : t('alertsTitle') },
      icon('bell'), unseen.length ? h('span', { class: 'count', 'aria-hidden': 'true' }, unseen.length > 9 ? '9+' : String(unseen.length)) : null);
    var top = h('div', { class: 'top-wrap' },
      h('div', { class: 'top' },
        h('div', { class: 'date' }, I.formatDate(ui.today, L(), 'long')),
        h('div', { class: 'top-right' }, langSwitch(), bell,
          h('a', { class: 'icon-btn', href: '#/settings', 'aria-label': t('settings') }, icon('gear')))),
      h('h1', { class: 'page-title' }, t('appName')));
    var wrap = h('div', { class: 'screen' }, top, storageNotice());
    if (unseen.length) {
      var names = unseen.slice(0, 3).map(function (a) { return a.it.title; }).join(', ') + (unseen.length > 3 ? '…' : '');
      wrap.appendChild(h('div', { class: 'banner-calm', role: 'status' },
        icon('bell'),
        h('div', { class: 'body' },
          h('div', { class: 't' }, unseen.length === 1 ? t('bannerOne') : t('bannerMany', { n: unseen.length })),
          h('div', { class: 's' }, names),
          h('a', { class: 'btn secondary', href: '#/alerts', style: 'margin-top:8px' }, t('seeAlerts'))),
        h('button', { type: 'button', class: 'rm', 'aria-label': t('bannerHide'),
          onclick: function () { markAlertsSeen(); render(); } }, icon('x'))));
    }

    if (!state.items.length) {
      wrap.appendChild(h('div', { class: 'card empty' },
        h('div', { class: 't' }, t('emptyTitle')),
        h('p', { class: 'hint' }, t('emptyBody')),
        h('a', { class: 'btn primary', href: '#/add' }, t('emptyButton'))));
      return wrap;
    }

    var input = h('input', { class: 'input', type: 'search', placeholder: t('search'), 'aria-label': t('searchLabel'),
      value: ui.search, autocomplete: 'off', enterkeyhint: 'search',
      oninput: function (e) { ui.search = e.target.value; fillList(list); } });
    wrap.appendChild(h('div', { class: 'search' }, icon('search'), input));
    if (state.people.length) {
      var cur = currentFilter();
      var opts = [{ id: null, name: t('everyone') }].concat(state.people);
      wrap.appendChild(h('div', { class: 'filter', role: 'group', 'aria-label': t('filterLabel') },
        opts.map(function (p) {
          var on = cur === p.id;
          return h('button', { type: 'button', class: 'pick' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
            onclick: function () { state.settings.personFilter = p.id; scheduleSave(); render(); } }, p.name);
        })));
    }
    wrap.appendChild(list);
    fillList(list);
    return wrap;
  }
  function fillList(list) {
    list.innerHTML = '';
    var q = norm(ui.search.trim());
    var who = currentFilter();
    var items = sortedItems(state.items).filter(function (it) {
      if (who && it.personId !== who) return false;
      if (!q) return true;
      var ty = typeById(it.typeId);
      var names = ty ? (typeof ty.name === 'string' ? ty.name : ty.name.en + ' ' + ty.name.es) : '';
      var p = personById(it.personId);
      return norm(it.title + ' ' + (it.notes || '') + ' ' + names + ' ' + (p ? p.name : '')).indexOf(q) >= 0;
    });
    if (!items.length) {
      if (q) list.appendChild(h('p', { class: 'hint', role: 'status' }, t('noResults', { q: ui.search.trim() })));
      else list.appendChild(h('div', { class: 'card empty' },
        h('p', { class: 'hint', role: 'status' }, t('noneForPerson', { name: personById(who).name })),
        h('a', { class: 'btn primary', href: '#/add' }, t('addForPerson', { name: personById(who).name }))));
      return;
    }
    var needs = [], later = [], ignored = [];
    items.forEach(function (it) {
      if (isIgnored(it)) { ignored.push(it); return; }
      var st = D.status(it.date, ui.today);
      (st === 'expired' || st === 'today' || st === 'soon' ? needs : later).push(it);
    });
    if (needs.length) { list.appendChild(h('div', { class: 'section-label' }, t('needsYou'))); needs.forEach(function (it) { list.appendChild(itemCard(it)); }); }
    if (later.length) { list.appendChild(h('div', { class: 'section-label' }, t('comingUp'))); later.forEach(function (it) { list.appendChild(itemCard(it)); }); }
    if (ignored.length) {
      var det = h('details', { class: 'ignored-list', open: ui.ignoredOpen,
        ontoggle: function () { ui.ignoredOpen = det.open; } },
        h('summary', null, h('span', null, t('ignoredList', { n: ignored.length }).toUpperCase()), icon('chevron')),
        h('div', { class: 'inner' }, ignored.map(itemCard)));
      list.appendChild(det);
    }
  }
  function ignoreTag(it) {
    if (!isIgnored(it)) return null;
    return h('span', { class: 'tag' }, it.ignore.never ? t('tagNever') : t('tagIgnoredUntil', { date: fd(it.ignore.until) }));
  }
  function itemCard(it) {
    var ty = typeById(it.typeId);
    var st = D.status(it.date, ui.today);
    return h('a', { class: 'item' + (isIgnored(it) ? ' ignored' : ''), href: '#/item/' + encodeURIComponent(it.id) },
      h('span', { class: 'type-icon' }, icon(ty ? ty.icon : 'calendar')),
      h('div', { class: 'body' },
        h('div', { class: 'title' }, it.title),
        h('div', { class: 'line' }, itemLine(it)),
        h('div', { class: 'tags' }, badge(st), personTag(it), ignoreTag(it))));
  }
  function personTag(it) {
    var p = personById(it.personId);
    if (!p || currentFilter()) return null;   // no need to repeat the name when Home shows one person
    return h('span', { class: 'person-tag' }, p.name);
  }

  /* ---------- Screen: Add - pick a type ---------- */
  function screenAddPick() {
    var types = allTypes().filter(function (x) { return x.id !== 'other'; });
    var main = types.filter(function (x) { return x.main !== false; });
    var extra = types.filter(function (x) { return x.main === false; });
    function tile(ty) {
      return h('button', { type: 'button', class: 'type', onclick: function () { startAdd(ty); } }, icon(ty.icon), typeName(ty));
    }
    var other = typeById('other');
    var wrap = h('div', { class: 'screen' },
      header(t('addTitle')),
      h('p', { class: 'hint' }, t('whatTracking')),
      h('div', { class: 'types' }, main.map(tile)),
      other ? h('button', { type: 'button', class: 'type-wide', onclick: function () { startAdd(other); } },
        icon('plus'),
        h('div', null, h('div', { class: 't' }, t('somethingElse')), h('div', { class: 's' }, t('somethingElseHint')))) : null);
    if (extra.length) {
      wrap.appendChild(h('button', { type: 'button', class: 'btn secondary block', 'aria-expanded': ui.moreTypes ? 'true' : 'false',
        onclick: function () { ui.moreTypes = !ui.moreTypes; render(); } }, t(ui.moreTypes ? 'fewerTypes' : 'moreTypes')));
      if (ui.moreTypes) wrap.appendChild(h('div', { class: 'types' }, extra.map(tile)));
    }
    return wrap;
  }
  function startAdd(ty) {
    ui.draft = newDraft(ty);
    ui.draftPhoto = null;
    saveDraft();
    location.hash = '#/add/' + encodeURIComponent(ty.id);
  }
  function saveDraft() {
    try { if (ui.draft) sessionStorage.setItem('fmr-draft', JSON.stringify(ui.draft)); else sessionStorage.removeItem('fmr-draft'); } catch (e) { /* ignore */ }
  }

  /* ---------- Form fields shared by Add and Edit ---------- */
  function titleDateFields(obj, onChange, errs) {
    var titleErr = h('p', { class: 'err', id: 'err-title', hidden: !errs.title }, t('errTitle'));
    var dateErr = h('p', { class: 'err', id: 'err-date', hidden: !errs.date }, t('errDate'));
    var title = h('input', { class: 'input', id: 'f-title', type: 'text', value: obj.title, placeholder: t('fTitlePh'),
      maxlength: '120', autocomplete: 'off', 'aria-invalid': errs.title ? 'true' : null, 'aria-describedby': 'err-title',
      oninput: function (e) {
        obj.title = e.target.value;
        if (obj.title.trim()) { titleErr.hidden = true; e.target.removeAttribute('aria-invalid'); }
        onChange('title');
      } });
    var date = h('input', { class: 'input', id: 'f-date', type: 'date', value: obj.date, min: '1900-01-01', max: '2200-12-31',
      'aria-invalid': errs.date ? 'true' : null, 'aria-describedby': 'err-date',
      onchange: onDate, oninput: onDate });
    function onDate(e) {
      obj.date = e.target.value;
      if (D.isValid(obj.date)) { dateErr.hidden = true; e.target.removeAttribute('aria-invalid'); }
      onChange('date');
    }
    return [
      h('label', { class: 'field' }, t('fTitle'), title), titleErr,
      h('label', { class: 'field' }, t('fDate'), date), dateErr
    ];
  }

  function personPicker(obj, onChange, labelKey) {
    labelKey = labelKey || 'fPerson';
    var chips = h('div', { class: 'chips', role: 'group', 'aria-label': t(labelKey) });
    function draw() {
      chips.innerHTML = '';
      var opts = [{ id: null, name: t('noOne') }].concat(state.people);
      opts.forEach(function (p) {
        var on = (obj.personId || null) === p.id;
        chips.appendChild(h('button', { type: 'button', class: 'pick' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
          onclick: function () { obj.personId = p.id; draw(); onChange('personId'); } }, p.name));
      });
    }
    draw();
    var err = h('p', { class: 'err', hidden: true });
    var nameIn = h('input', { class: 'input', type: 'text', maxlength: '40', autocomplete: 'off', placeholder: t('newPersonPh'), 'aria-label': t('addPerson') });
    var addBtn = h('button', { type: 'button', class: 'btn secondary', style: 'flex:none', onclick: function () {
      var r = addPerson(nameIn.value);
      if (r.error) { err.textContent = t(r.error); err.hidden = false; return; }
      err.hidden = true; nameIn.value = '';
      obj.personId = r.person.id; draw(); onChange('personId');
    } }, t('addPersonBtn'));
    return h('div', { class: 'field' },
      h('span', { style: 'font-weight:700' }, t(labelKey)),
      chips,
      h('div', { class: 'row', style: 'margin-top:6px' }, nameIn, addBtn),
      err);
  }

  function moreFields(obj, onChange, photoCtl) {
    var out = [personPicker(obj, onChange)];
    // Renews every
    var unitSel = h('select', { class: 'input', 'aria-label': t('fEvery'),
      onchange: function (e) {
        var u = e.target.value;
        if (u === 'never') obj.every = null;
        else obj.every = { n: Math.max(1, parseInt(numIn.value, 10) || 1), unit: u };
        numIn.hidden = u === 'never';
        onChange('every');
      } },
      ['never', 'days', 'weeks', 'months', 'years'].map(function (u) {
        return h('option', { value: u, selected: (obj.every ? obj.every.unit : 'never') === u ? 'selected' : null }, u === 'never' ? t('never') : t('u_' + u));
      }));
    var numIn = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: '1', max: '99', 'aria-label': t('fEvery'),
      value: obj.every ? obj.every.n : 1, hidden: !obj.every,
      oninput: function (e) {
        var n = parseInt(e.target.value, 10);
        if (obj.every && n > 0 && n < 100) { obj.every.n = n; onChange('every'); }
      } });
    out.push(h('div', { class: 'field' }, h('span', { style: 'font-weight:700' }, t('fEvery')), h('div', { class: 'row' }, numIn, unitSel)));

    // Warnings
    var chips = h('div', { class: 'chips' });
    function drawChips() {
      chips.innerHTML = '';
      obj.warnings.forEach(function (w, i) {
        var label = I.warningText(w, L()) + (w.n ? ' ' + t('before') : '');
        chips.appendChild(h('span', { class: 'chip' + (w.on === false ? ' off' : '') },
          h('button', { type: 'button', class: 'tog', 'aria-pressed': w.on === false ? 'false' : 'true',
            'aria-label': label + ', ' + (w.on === false ? t('warnOff') : t('warnOn')),
            onclick: function () { w.on = w.on === false; drawChips(); onChange('warnings'); } },
            h('span', { class: 'dot' }), h('span', { class: 'label' }, label)),
          h('button', { type: 'button', class: 'rm', 'aria-label': t('delete') + ': ' + label,
            onclick: function () { obj.warnings.splice(i, 1); drawChips(); onChange('warnings'); } }, icon('x'))));
      });
    }
    drawChips();
    var wNum = h('input', { class: 'input', type: 'number', inputmode: 'numeric', min: '0', max: '999', value: '2', 'aria-label': t('addWarning') });
    var wUnit = h('select', { class: 'input', 'aria-label': t('addWarning') },
      ['days', 'weeks', 'months'].map(function (u) { return h('option', { value: u, selected: u === 'weeks' ? 'selected' : null }, t('u_' + u)); }));
    var wAdd = h('button', { type: 'button', class: 'btn secondary', onclick: function () {
      var n = parseInt(wNum.value, 10);
      if (!(n >= 0 && n <= 999)) return;
      var w = { n: n, unit: n === 0 ? 'days' : wUnit.value, on: true };
      var dup = obj.warnings.some(function (x) { return x.n === w.n && (x.unit === w.unit || (!x.n && !w.n)); });
      if (!dup) { obj.warnings.push(w); sortWarnings(obj.warnings); drawChips(); onChange('warnings'); }
    } }, t('addWarnBtn'));
    out.push(h('div', { class: 'field' },
      h('span', { style: 'font-weight:700' }, t('fWarnings')),
      h('span', { class: 'field-help' }, t('warnHelp')),
      chips,
      h('div', { class: 'row', style: 'margin-top:6px' }, wNum, wUnit, wAdd)));

    // Notes
    out.push(h('label', { class: 'field' }, t('fNotes'),
      h('textarea', { class: 'input', maxlength: '2000', placeholder: t('fNotesPh'),
        oninput: function (e) { obj.notes = e.target.value; onChange('notes'); } }, obj.notes || '')));
    // Cost
    out.push(h('label', { class: 'field' }, t('fCost'),
      h('input', { class: 'input', type: 'text', inputmode: 'decimal', placeholder: '$0.00', autocomplete: 'off',
        value: obj.cost === null || obj.cost === undefined ? '' : obj.cost,
        oninput: function (e) {
          var v = e.target.value.replace(/[^0-9.]/g, '');
          obj.cost = v === '' || isNaN(parseFloat(v)) ? null : Math.round(parseFloat(v) * 100) / 100;
          onChange('cost');
        } })));
    // Link
    out.push(h('label', { class: 'field' }, t('fLink'),
      h('input', { class: 'input', type: 'url', inputmode: 'url', placeholder: t('fLinkPh'), autocomplete: 'off', value: obj.link || '',
        oninput: function (e) { obj.link = e.target.value.trim(); onChange('link'); } })));
    // Phone
    out.push(h('label', { class: 'field' }, t('fPhone'),
      h('input', { class: 'input', type: 'tel', autocomplete: 'off', value: obj.phone || '', maxlength: '30',
        oninput: function (e) { obj.phone = e.target.value; onChange('phone'); } })));
    // Last 4
    out.push(h('label', { class: 'field' }, t('fLast4'),
      h('input', { class: 'input', type: 'text', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false',
        style: 'max-width:160px', value: obj.last4 || '',
        oninput: function (e) {
          var v = e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase();
          if (v !== e.target.value) e.target.value = v;
          obj.last4 = v; onChange('last4');
        } }),
      h('span', { class: 'field-help' }, t('last4Help'))));
    if (photoCtl) out.push(photoField(photoCtl));
    return out;
  }

  /* ---------- Screen: Add - details ---------- */
  function screenAddDetails(typeId) {
    var ty = typeById(typeId);
    if (!ty) { location.hash = '#/add'; return h('div'); }
    if (!ui.draft || ui.draft.typeId !== typeId) { ui.draft = newDraft(ty); saveDraft(); }
    var d = ui.draft;
    var errs = { title: false, date: false };
    var forNote = h('p', { class: 'hint' });
    function showFor() {
      var p = personById(d.personId);
      forNote.hidden = !p;
      forNote.textContent = p ? t('forPerson', { name: p.name }) : '';
    }
    showFor();
    function changed(f) { saveDraft(); if (f === 'personId') showFor(); }

    var wrap = h('div', { class: 'screen' }, header(ty.id === 'other' ? t('somethingElse') : typeName(ty), '#/add'));
    titleDateFields(d, changed, errs).forEach(function (x) { wrap.appendChild(x); });
    wrap.appendChild(forNote);

    if (ty.id !== 'other') {
      var ws = (ty.warnings || []).map(function (w) { return I.warningText(w, L()); }).join(', ');
      wrap.appendChild(h('div', { class: 'card tint small' },
        h('b', null, t('suggested')), ' ', ws + '. ', t('youCanChange'),
        ty.note ? h('div', { style: 'margin-top:6px' }, ty.note[L()] || ty.note.en) : null));
    }

    wrap.appendChild(h('details', { class: 'more' },
      h('summary', null, h('span', { class: 't' }, t('more')),
        h('span', { style: 'display:flex;align-items:center;gap:6px' }, h('span', { class: 's' }, t('moreHint')), icon('chevron'))),
      h('div', { class: 'inner' }, moreFields(d, changed, {
        has: function () { return !!ui.draftPhoto; },
        get: function () { return Promise.resolve(ui.draftPhoto); },
        set: function (b) { ui.draftPhoto = b; return Promise.resolve(); }
      }))));

    wrap.appendChild(h('button', { type: 'button', class: 'btn primary block', onclick: function () {
      var badTitle = !d.title.trim(), badDate = !D.isValid(d.date);
      if (badTitle || badDate) {
        var tEl = document.getElementById('f-title'), dEl = document.getElementById('f-date');
        document.getElementById('err-title').hidden = !badTitle;
        document.getElementById('err-date').hidden = !badDate;
        if (badTitle) tEl.setAttribute('aria-invalid', 'true');
        if (badDate) dEl.setAttribute('aria-invalid', 'true');
        (badTitle ? tEl : dEl).focus();
        return;
      }
      var now = new Date().toISOString();
      var item = clone(d);
      item.id = uid();
      item.title = d.title.trim();
      item.anchorDay = D.parse(d.date).d;
      item.personId = personById(d.personId) ? d.personId : null;
      item.createdAt = now; item.updatedAt = now;
      if (ui.draftPhoto) {
        var blob = ui.draftPhoto;
        item.hasPhoto = true;
        putPhoto(item.id, blob).catch(function () {
          var x = itemById(item.id);
          if (x) { x.hasPhoto = false; scheduleSave(); }
          showToast(t('photoFailed'));
        });
      }
      ui.draftPhoto = null;
      state.items.push(item);
      ui.draft = null; saveDraft();
      ui.search = '';
      flushSave();
      location.hash = '#/';
      showToast(t('added') + ' ' + item.title);
    } }, t('save')));
    wrap.appendChild(h('p', { class: 'hint' }, t('onlyNeeded')));
    return wrap;
  }

  /* ---------- Screen: Reminder detail ---------- */
  function screenDetail(id) {
    var it = itemById(id);
    if (!it) return h('div', { class: 'screen' }, header('', '#/'), h('p', { class: 'hint' }, t('notFound')));
    var ty = typeById(it.typeId);
    var st = D.status(it.date, ui.today);
    var date = I.formatDate(it.date, L());
    var due = isDueType(it);
    var sub = st === 'today' ? t(due ? 'dueTodayOn' : 'expiresTodayOn', { date: date })
      : st === 'expired' ? t(due ? 'wasDueOn' : 'expiredOn', { rel: lowerFirst(relText(it.date)), date: date })
      : t(due ? 'dueInOn' : 'expiresInOn', { rel: lowerFirst(relText(it.date)), date: date });

    var rows = [];
    function kv(k, v) { if (v) rows.push(h('div', { class: 'kv' }, h('span', null, k), h('span', null, v))); }
    var who = personById(it.personId);
    kv(t('dPerson'), who ? who.name : '');
    kv(t('dType'), ty ? typeName(ty) : '');
    kv(t('dEvery'), I.everyText(it.every, L()));
    var onW = (it.warnings || []).filter(function (w) { return w.on !== false; });
    kv(t('dWarnings'), onW.length ? onW.map(function (w) { return I.warningText(w, L()); }).join(', ') : '—');
    kv(t('dCost'), I.money(it.cost, L()));
    kv(t('dLast4'), it.last4 ? '•••• ' + it.last4 : '');
    kv(t('dPhone'), it.phone);

    var link = safeLink(it.link), tel = telHref(it.phone);
    var menuBtn = h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('moreActions'), 'aria-haspopup': 'dialog',
      onclick: function () { openMenu(it); } }, icon('dots'));

    var banner = null;
    if (isIgnored(it)) {
      banner = h('div', { class: 'banner-info' },
        h('div', null, it.ignore.never ? t('ignoredBannerNever') : t('ignoredBannerUntil', { date: fd(it.ignore.until) })),
        h('button', { type: 'button', class: 'btn secondary block', onclick: function () {
          changeItem(it.id, function (x) { x.ignore = null; }, t('remindingAgain'));
        } }, t('remindAgain')));
    }

    var past = state.history.filter(function (e) { return e.itemId === it.id; }).reverse().slice(0, 5);
    var pastCard = past.length ? h('div', { class: 'card', style: 'padding:4px 14px' },
      h('div', { class: 'section-label', style: 'margin:10px 0 0' }, t('pastRenewals')),
      past.map(function (e) { return historyRow(e); })) : null;

    var wrap = h('div', { class: 'screen' },
      header(it.title, '#/', menuBtn),
      banner,
      h('div', { class: 'status-card s-' + st },
        h('div', { class: 'big' }, t('st_' + st)),
        h('div', { class: 'sub' }, sub)),
      h('div', { class: 'renew-wrap' },
        h('button', { type: 'button', class: 'renew-btn', 'aria-haspopup': 'dialog', onclick: function () { openRenewed(it); } },
          icon('check'), t(due ? 'doneBtn' : 'renewedBtn')),
        h('p', { class: 'hint' }, t(due ? 'doneHint' : 'renewedHint'))),
      link ? h('a', { class: 'btn primary block', href: link, target: '_blank', rel: 'noopener noreferrer' }, icon('link'), t('openSite')) : null,
      h('div', { class: 'grid2' + (tel ? ' three' : '') },
        h('button', { type: 'button', class: 'btn secondary', 'aria-haspopup': 'dialog',
          onclick: function () { openIgnore(it); } }, icon('pause'), t('ignore')),
        h('button', { type: 'button', class: 'btn secondary',
          onclick: function () { downloadCalendar(calendarItems().filter(function (x) { return x.id === it.id; }), 'reminder.ics'); } },
          icon('calendar'), t('calShort')),
        tel ? h('a', { class: 'btn secondary', href: tel }, icon('phone'), t('callShort')) : null),
      h('div', { class: 'card', style: 'padding:4px 14px' }, rows),
      it.notes ? h('div', { class: 'card' }, h('div', { class: 'section-label', style: 'margin:0' }, t('dNotes')), h('div', { class: 'notes' }, it.notes)) : null,
      it.hasPhoto ? detailPhoto(it) : null,
      pastCard,
      h('p', { class: 'hint' }, t('helper')));
    return wrap;
  }

  function detailPhoto(it) {
    var img = h('img', { class: 'thumb', alt: t('photoAlt') });
    photoUrl(it.id).then(function (u) { if (u) img.src = u; else img.replaceWith(h('p', { class: 'hint' }, t('photoMissing'))); });
    return h('div', { class: 'card', style: 'display:flex;flex-direction:column;gap:8px' },
      h('div', { class: 'section-label', style: 'margin:0' }, t('dPhoto')),
      h('button', { type: 'button', class: 'thumb-btn', 'aria-label': t('photoOpen'), onclick: function () { openPhoto(it); } }, img),
      h('p', { class: 'hint' }, t('photoHelp')));
  }

  /* ---------- History ---------- */
  function historyRow(e, withTitle, onRemove) {
    var exists = !!itemById(e.itemId);
    var titleEl = !withTitle ? null : exists
      ? h('a', { class: 'title', href: '#/item/' + encodeURIComponent(e.itemId) }, e.title)
      : h('div', { class: 'title' }, e.title, ' ', h('span', { class: 'tag' }, t('deletedItem')));
    return h('div', { class: 'h-entry' },
      h('div', { class: 'body' },
        titleEl,
        h('div', { class: 'line' }, t(e.kind === 'done' ? 'doneOn' : 'renewedOn', { date: fd(e.on) })),
        h('div', { class: 'line' }, t('oldNew', { old: fd(e.oldDate), 'new': fd(e.newDate) }))),
      h('div', { class: 'cost' + (e.cost === null || e.cost === undefined ? ' muted' : '') },
        e.cost === null || e.cost === undefined ? '—' : I.money(e.cost, L())),
      onRemove ? h('button', { type: 'button', class: 'rm', 'aria-label': t('removeEntry') + ': ' + e.title, onclick: onRemove }, icon('x')) : null);
  }
  function removeHistory(id) {
    var idx = -1;
    for (var i = 0; i < state.history.length; i++) if (state.history[i].id === id) idx = i;
    if (idx < 0) return;
    var removed = state.history.splice(idx, 1)[0];
    scheduleSave(); render();
    showToast(t('entryRemoved'), function () {
      state.history.splice(Math.min(idx, state.history.length), 0, removed);
      scheduleSave(); render();
    });
  }
  function screenHistory() {
    var wrap = h('div', { class: 'screen' }, header(t('historyTitle')));
    if (!state.history.length) {
      wrap.appendChild(h('div', { class: 'card empty' }, h('p', { class: 'hint' }, t('historyEmpty'))));
      return wrap;
    }
    var year = ui.today.slice(0, 4);
    var total = 0;
    state.history.forEach(function (e) { if (e.on.slice(0, 4) === year && typeof e.cost === 'number') total += e.cost; });
    total = Math.round(total * 100) / 100;
    wrap.appendChild(h('div', { class: 'card total' },
      h('div', { class: 'section-label', style: 'margin:0' }, t('spentThisYear', { year: year }).toUpperCase()),
      h('div', { class: 'big' }, I.money(total, L())),
      h('p', { class: 'hint' }, t('spentNote'))));
    // Newest first; entries made on the same day keep the order they happened in (latest on top).
    var list = state.history.map(function (e, i) { return { e: e, i: i }; });
    list.sort(function (a, b) { return a.e.on < b.e.on ? 1 : a.e.on > b.e.on ? -1 : b.i - a.i; });
    var curYear = null, card = null;
    list.forEach(function (x) {
      var y = x.e.on.slice(0, 4);
      if (y !== curYear) {
        curYear = y;
        wrap.appendChild(h('div', { class: 'section-label' }, y));
        card = h('div', { class: 'card', style: 'padding:0 6px 0 14px' });
        wrap.appendChild(card);
      }
      card.appendChild(historyRow(x.e, true, function () { removeHistory(x.e.id); }));
    });
    return wrap;
  }

  /* ---------- Screen: Edit (saves by itself) ---------- */
  function screenEdit(id) {
    var it = itemById(id);
    if (!it) return h('div', { class: 'screen' }, header('', '#/'), h('p', { class: 'hint' }, t('notFound')));
    var work = clone(it);
    var note = h('div', { class: 'saved-note', 'aria-live': 'polite' });
    var noteTimer = null;
    function changed(field) {
      if (field === 'title') { if (!work.title.trim()) return; it.title = work.title.trim(); }
      else if (field === 'date') {
        if (!D.isValid(work.date)) return;
        it.date = work.date; it.anchorDay = D.parse(work.date).d;
      } else it[field] = clone(work[field] === undefined ? null : work[field]);
      it.updatedAt = new Date().toISOString();
      scheduleSave();
      note.textContent = t('saved');
      clearTimeout(noteTimer);
      noteTimer = setTimeout(function () { note.textContent = ''; }, 2000);
    }
    var back = '#/item/' + encodeURIComponent(it.id);
    var wrap = h('div', { class: 'screen' }, header(t('edit'), back));
    titleDateFields(work, changed, { title: false, date: false }).forEach(function (x) { wrap.appendChild(x); });
    var ty = typeById(it.typeId);
    if (ty && ty.note) wrap.appendChild(h('div', { class: 'card tint small' }, ty.note[L()] || ty.note.en));
    wrap.appendChild(h('div', { class: 'card', style: 'display:flex;flex-direction:column;gap:16px' }, moreFields(work, changed, {
      has: function () { return !!it.hasPhoto; },
      get: function () { return getPhoto(it.id); },
      set: function (b) {
        if (b) {
          return putPhoto(it.id, b).then(function () { it.hasPhoto = true; it.updatedAt = new Date().toISOString(); scheduleSave(); });
        }
        return getPhoto(it.id).then(function (old) {
          return delPhoto(it.id).then(function () {
            it.hasPhoto = false; scheduleSave();
            showToast(t('photoRemoved'), old ? function () {
              putPhoto(it.id, old).then(function () { it.hasPhoto = true; scheduleSave(); render(); });
            } : null);
          });
        });
      }
    })));
    wrap.appendChild(note);
    wrap.appendChild(h('a', { class: 'btn primary block', href: back }, t('done')));
    wrap.appendChild(h('p', { class: 'hint' }, t('savedAuto')));
    wrap.appendChild(h('button', { type: 'button', class: 'btn danger-quiet block', onclick: function () { deleteItem(it.id); } }, t('delete')));
    return wrap;
  }

  /* ---------- Screen: Alerts ---------- */
  function screenAlerts() {
    var act = activeAlerts();
    var wrap = h('div', { class: 'screen' }, header(t('alertsTitle'), '#/'));

    wrap.appendChild(h('div', { class: 'section-label' }, t('alertsNow')));
    if (!act.length) wrap.appendChild(h('div', { class: 'card' }, h('p', { class: 'hint' }, t('alertsNone'))));
    act.forEach(function (a) {
      var ty = typeById(a.it.typeId);
      var st = D.status(a.it.date, ui.today);
      var isNew = state.alerts.seen.indexOf(a.key) < 0;
      wrap.appendChild(h('a', { class: 'item', href: '#/item/' + encodeURIComponent(a.it.id) },
        h('span', { class: 'type-icon' }, icon(ty ? ty.icon : 'calendar')),
        h('div', { class: 'body' },
          h('div', { class: 'title' }, a.it.title),
          h('div', { class: 'line' }, alertReason(a)),
          h('div', { class: 'tags' }, badge(st), isNew ? h('span', { class: 'person-tag' }, t('newTag')) : null, personTag(a.it)))));
    });
    // Opening this screen counts as seeing the alerts: the bell badge and banner clear.
    markAlertsSeen();

    var up = upcomingWarnings();
    if (up.length) {
      wrap.appendChild(h('div', { class: 'section-label' }, t('alertsNext')));
      wrap.appendChild(h('div', { class: 'card', style: 'padding:4px 14px' }, up.map(function (x) {
        return h('div', { class: 'kv up' },
          h('span', null, fd(x.wd)),
          h('span', null, x.it.title + ' · ' + (x.w.n ? t('wBefore', { w: I.warningText(x.w, L()) }) : t('dayOf'))));
      })));
    }

    // Calendar file
    wrap.appendChild(h('div', { class: 'card', style: 'display:flex;flex-direction:column;gap:10px' },
      h('div', { class: 'section-label', style: 'margin:0' }, t('calTitle')),
      h('p', { class: 'small', style: 'margin:0' }, t('calExplain')),
      h('button', { type: 'button', class: 'btn primary block', onclick: function () { downloadCalendar(calendarItems(), 'find-my-renewals.ics'); } },
        icon('download'), t('calButton')),
      h('p', { class: 'hint' }, t('calNote'))));

    // Browser notifications
    var nWrap = h('div', { class: 'card', style: 'display:flex;flex-direction:column;gap:10px' },
      h('div', { class: 'section-label', style: 'margin:0' }, t('notifTitle')));
    if (!notifySupported()) {
      nWrap.appendChild(h('p', { class: 'hint' }, t('notifUnsupported')));
    } else {
      var perm = Notification.permission;
      var on = !!state.settings.notify && perm === 'granted';
      if (perm !== 'denied') nWrap.appendChild(h('p', { class: 'small', style: 'margin:0' }, on ? t('notifOn') : t('notifOff')));
      if (perm === 'denied') nWrap.appendChild(h('p', { class: 'warn-note' }, t('notifBlocked')));
      else nWrap.appendChild(h('button', { type: 'button', class: 'btn ' + (on ? 'secondary' : 'primary') + ' block', 'aria-pressed': on ? 'true' : 'false',
        onclick: function () {
          if (on) { state.settings.notify = false; scheduleSave(); render(); return; }
          Notification.requestPermission().then(function (p) {
            state.settings.notify = p === 'granted';
            scheduleSave(); render();
            if (p === 'granted') {
              showNotification(t('appName'), t('notifTest'), 'fmr-test').catch(function () { showToast(t('notifFailed')); });
            }
          });
        } }, on ? t('notifTurnOff') : t('notifTurnOn')));
      nWrap.appendChild(h('p', { class: 'hint' }, t('notifNote')));
    }
    wrap.appendChild(nWrap);
    wrap.appendChild(h('p', { class: 'hint' }, t('noEmailSms')));
    return wrap;
  }

  /* ---------- Screen: People ---------- */
  function removePerson(id) {
    var idx = -1;
    for (var i = 0; i < state.people.length; i++) if (state.people[i].id === id) idx = i;
    if (idx < 0) return;
    var removed = state.people.splice(idx, 1)[0];
    var wasFilter = state.settings.personFilter === id;
    var touched = [];
    state.items.forEach(function (it) { if (it.personId === id) { it.personId = null; touched.push(it.id); } });
    if (wasFilter) state.settings.personFilter = null;
    var undoChores = House.personRemoved(id);
    scheduleSave(); render();
    showToast(t('personRemoved', { name: removed.name }), function () {
      state.people.splice(Math.min(idx, state.people.length), 0, removed);
      state.items.forEach(function (it) { if (touched.indexOf(it.id) >= 0 && !it.personId) it.personId = id; });
      if (wasFilter) state.settings.personFilter = id;
      undoChores();
      scheduleSave(); render();
    });
  }
  function screenPeople() {
    var wrap = h('div', { class: 'screen' }, header(t('peopleTitle')),
      h('p', { class: 'hint' }, t('peopleHint')));
    var err = h('p', { class: 'err', hidden: true });
    var nameIn = h('input', { class: 'input', id: 'f-person', type: 'text', maxlength: '40', autocomplete: 'off', placeholder: t('personPh'),
      enterkeyhint: 'done', onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } } });
    function add() {
      var r = addPerson(nameIn.value);
      if (r.error) { err.textContent = t(r.error); err.hidden = false; nameIn.focus(); return; }
      render();
      var again = document.getElementById('f-person');
      if (again) again.focus();   // ready to add the next person
      showToast(t('personAdded', { name: r.person.name }));
    }
    wrap.appendChild(h('div', { class: 'card', style: 'display:flex;flex-direction:column;gap:8px' },
      h('label', { class: 'field', 'for': 'f-person' }, t('addPerson')),
      h('div', { class: 'row' }, nameIn, h('button', { type: 'button', class: 'btn primary', style: 'flex:none', onclick: add }, t('addPersonBtn'))),
      err));

    if (!state.people.length) {
      wrap.appendChild(h('p', { class: 'hint' }, t('peopleEmpty')));
      return wrap;
    }
    var list = h('div', { class: 'card', style: 'padding:0 6px 0 14px' });
    state.people.forEach(function (p) {
      var mine = state.items.filter(function (it) { return it.personId === p.id; });
      var needs = mine.filter(function (it) {
        if (isIgnored(it)) return false;
        var st = D.status(it.date, ui.today);
        return st === 'expired' || st === 'today' || st === 'soon';
      }).length;
      var note = h('span', { class: 'saved-note', 'aria-live': 'polite' });
      var rename = h('input', { class: 'input', type: 'text', maxlength: '40', autocomplete: 'off', value: p.name,
        'aria-label': t('personName') + ': ' + p.name,
        oninput: function (e) {
          var v = e.target.value.replace(/\s+/g, ' ').trim().slice(0, 40);
          var dup = state.people.some(function (o) { return o.id !== p.id && norm(o.name) === norm(v); });
          if (!v || dup) { note.textContent = dup ? t('personExists') : ''; note.className = 'err'; return; }
          p.name = v; scheduleSave();
          note.className = 'saved-note'; note.textContent = t('saved');
        } });
      list.appendChild(h('div', { class: 'p-row' },
        h('div', { class: 'body' },
          rename,
          h('div', { class: 'line' },
            mine.length === 1 ? t('personCount1') : t('personCount', { n: mine.length }),
            needs ? ' · ' : '', needs ? h('b', { class: 'needs' }, needs === 1 ? t('personNeeds1') : t('personNeeds', { n: needs })) : null,
            ' ', note),
          h('button', { type: 'button', class: 'btn secondary', style: 'margin-top:6px',
            onclick: function () { state.settings.personFilter = p.id; ui.search = ''; scheduleSave(); location.hash = '#/'; } },
            t('showOnHome'))),
        h('button', { type: 'button', class: 'rm', 'aria-label': t('removePerson', { name: p.name }),
          onclick: function () { removePerson(p.id); } }, icon('trash'))));
    });
    wrap.appendChild(list);
    wrap.appendChild(h('p', { class: 'hint' }, t('peopleRemoveNote')));
    return wrap;
  }
  /* ---------- App lock (a privacy screen: it does not encrypt the data on the phone) ---------- */
  var C = window.FMRCrypto;
  var pinEntry = '';
  function lockOn() { return !!(state.settings.lock && state.settings.lock.hash); }
  function validPin(p) { return /^\d{4,8}$/.test(p); }
  function bioSupported() {
    if (!window.PublicKeyCredential || !PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable) return Promise.resolve(false);
    return PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable().catch(function () { return false; });
  }
  // Registers this phone's fingerprint or face unlock for this app. Nothing leaves the phone.
  function bioRegister() {
    return navigator.credentials.create({ publicKey: {
      challenge: C.randomBytes(32),
      rp: { name: 'Find My Renewals' },
      user: { id: C.randomBytes(16), name: 'Find My Renewals', displayName: 'Find My Renewals' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      timeout: 60000, attestation: 'none'
    } }).then(function (cred) {
      if (!cred) throw new Error('bio');
      return C.b64(cred.rawId);
    });
  }
  function bioCheck(idB64) {
    return navigator.credentials.get({ publicKey: {
      challenge: C.randomBytes(32),
      allowCredentials: [{ type: 'public-key', id: C.unb64(idB64) }],
      userVerification: 'required', timeout: 60000
    } }).then(function (a) {
      if (!a) return false;
      var ad = new Uint8Array(a.response.authenticatorData);
      return ad.length > 32 && (ad[32] & 0x04) !== 0;   // the phone confirms it checked the fingerprint or face
    });
  }
  // Failed tries are remembered across reloads, so reloading the page does not skip the wait.
  function saveTries() {
    try { localStorage.setItem('fmr-tries', JSON.stringify({ fails: ui.lockFails || 0, until: ui.lockWaitUntil || 0 })); } catch (e) { /* ignore */ }
  }
  function loadTries() {
    try {
      var x = JSON.parse(localStorage.getItem('fmr-tries') || 'null');
      if (x) { ui.lockFails = x.fails | 0; ui.lockWaitUntil = +x.until || 0; }
    } catch (e) { /* ignore */ }
  }
  function lockNow() { ui.locked = true; pinEntry = ''; ui.lockMsg = ''; hideToast(); render(); }
  function unlock() {
    ui.locked = false; ui.lockFails = 0; ui.lockWaitUntil = 0; pinEntry = ''; ui.lockMsg = '';
    saveTries();
    render(); notifyNew();
  }
  function lockWaitLeft() { return Math.max(0, Math.ceil(((ui.lockWaitUntil || 0) - Date.now()) / 1000)); }

  function screenLock() {
    var dots = h('div', { class: 'pin-dots', 'aria-hidden': 'true' });
    var live = h('p', { class: 'sr-only', 'aria-live': 'polite' });
    var msg = h('p', { class: 'err', role: 'alert', style: 'text-align:center;min-height:24px' }, ui.lockMsg || '');
    function draw() {
      dots.innerHTML = '';
      for (var i = 0; i < Math.max(4, pinEntry.length); i++) dots.appendChild(h('span', { class: i < pinEntry.length ? 'on' : '' }));
      live.textContent = t('pinCount', { n: pinEntry.length });
    }
    function press(d) {
      if (lockWaitLeft()) { msg.textContent = t('pinWait', { s: lockWaitLeft() }); return; }
      if (pinEntry.length < 8) { pinEntry += d; draw(); }
    }
    function back() { pinEntry = pinEntry.slice(0, -1); draw(); }
    function submit() {
      if (lockWaitLeft()) { msg.textContent = t('pinWait', { s: lockWaitLeft() }); return; }
      if (pinEntry.length < 4) { msg.textContent = t('pinShort'); return; }
      var p = pinEntry;
      C.verifyPin(p, state.settings.lock).then(function (ok) {
        if (ok) { unlock(); return; }
        ui.lockFails = (ui.lockFails || 0) + 1;
        pinEntry = '';
        if (ui.lockFails % 5 === 0) {
          // 30 seconds after 5 wrong tries, doubling each further round (up to 1 hour).
          var secs = Math.min(3600, 30 * Math.pow(2, ui.lockFails / 5 - 1));
          ui.lockWaitUntil = Date.now() + secs * 1000;
          ui.lockMsg = t('pinWait', { s: secs });
        } else ui.lockMsg = t('pinWrong');
        saveTries();
        render();
      });
    }
    ui.lockKeys = function (e) {
      if (/^\d$/.test(e.key)) { press(e.key); e.preventDefault(); }
      else if (e.key === 'Backspace') { back(); e.preventDefault(); }
      else if (e.key === 'Enter') { submit(); e.preventDefault(); }
    };
    var pad = h('div', { class: 'keypad' });
    ['1', '2', '3', '4', '5', '6', '7', '8', '9'].forEach(function (d) {
      pad.appendChild(h('button', { type: 'button', class: 'key', onclick: function () { press(d); } }, d));
    });
    pad.appendChild(h('button', { type: 'button', class: 'key quiet', 'aria-label': t('pinBack'), onclick: back }, icon('backspace')));
    pad.appendChild(h('button', { type: 'button', class: 'key', onclick: function () { press('0'); } }, '0'));
    pad.appendChild(h('button', { type: 'button', class: 'key ok', 'aria-label': t('pinOk'), onclick: submit }, icon('check')));
    draw();
    var bio = state.settings.lock.bio;
    return h('div', { class: 'screen lock-screen' },
      h('div', { class: 'top', style: 'justify-content:flex-end' }, langSwitch()),
      h('img', { src: 'icon.svg', alt: '', class: 'lock-icon' }),
      h('h1', { class: 'page-title', style: 'text-align:center' }, t('appName')),
      h('p', { style: 'text-align:center;margin:0' }, t('pinEnter')),
      dots, live, msg, pad,
      bio ? h('button', { type: 'button', class: 'btn secondary block', onclick: function () {
        bioCheck(bio).then(function (ok) { if (ok) unlock(); else { ui.lockMsg = t('bioFailed'); render(); } },
          function () { ui.lockMsg = t('bioFailed'); render(); });
      } }, icon('fingerprint'), t('bioUnlock')) : null,
      h('button', { type: 'button', class: 'btn quiet block', onclick: openForgot }, t('forgotPin')));
  }
  document.addEventListener('keydown', function (e) {
    if (ui.locked && ui.lockKeys && !openDialog) ui.lockKeys(e);
  });

  function pinInput(id, labelKey, auto) {
    return h('label', { class: 'field' }, t(labelKey),
      h('input', { class: 'input pin-input', id: id, type: 'password', inputmode: 'numeric', pattern: '[0-9]*', maxlength: '8',
        autocomplete: auto || 'off', 'aria-describedby': 'pin-err' }));
  }
  function val(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; }
  function openLockSetup() {
    var useBio = false;
    openSheet(t('lockSetupTitle'), function (close) {
      var err = h('p', { class: 'err', id: 'pin-err', hidden: true });
      var bioBox = h('div');
      bioSupported().then(function (ok) {
        if (!ok) return;
        bioBox.appendChild(h('label', { class: 'check' },
          h('input', { type: 'checkbox', onchange: function (e) { useBio = e.target.checked; } }), t('bioAlso')));
      });
      var go = h('button', { type: 'button', class: 'btn primary block', onclick: function () {
        var p1 = val('pin-1'), p2 = val('pin-2');
        if (!validPin(p1)) { err.textContent = t('pinRule'); err.hidden = false; return; }
        if (p1 !== p2) { err.textContent = t('pinMismatch'); err.hidden = false; return; }
        go.disabled = true;
        var bioStep = useBio ? bioRegister().catch(function () { return null; }) : Promise.resolve(null);
        bioStep.then(function (bioId) {
          return C.hashPin(p1).then(function (rec) {
            rec.bio = bioId;
            state.settings.lock = rec;
            flushSave(); close(); render();
            showToast(useBio && !bioId ? t('lockOnNoBio') : t('lockOnToast'));
          });
        }).catch(function () { go.disabled = false; err.textContent = t('cryptoMissing'); err.hidden = false; });
      } }, icon('lock'), t('lockTurnOn'));
      return [
        h('p', { class: 'small', style: 'margin:0' }, t('lockExplain')),
        h('div', { class: 'warn-box' }, t('lockForgotWarn')),
        pinInput('pin-1', 'pinNew', 'new-password'), pinInput('pin-2', 'pinAgain', 'new-password'), err,
        bioBox,
        h('p', { class: 'hint' }, t('lockNote')),
        go,
        h('button', { type: 'button', class: 'btn quiet block', onclick: close }, t('cancel'))
      ];
    });
  }
  // Asks for the current PIN, then runs fn.
  function withPin(title, fn) {
    openSheet(title, function (close) {
      var err = h('p', { class: 'err', id: 'pin-err', hidden: true });
      return [
        pinInput('pin-cur', 'pinCurrent', 'current-password'), err,
        h('button', { type: 'button', class: 'btn primary block', onclick: function () {
          C.verifyPin(val('pin-cur'), state.settings.lock).then(function (ok) {
            if (!ok) { err.textContent = t('pinWrong'); err.hidden = false; return; }
            close(); fn();
          });
        } }, t('continueBtn')),
        h('button', { type: 'button', class: 'btn quiet block', onclick: close }, t('cancel'))
      ];
    });
  }
  function openLockOff() {
    withPin(t('lockTurnOff'), function () {
      state.settings.lock = null; flushSave(); render(); showToast(t('lockOffToast'));
    });
  }
  function openChangePin() {
    withPin(t('pinChange'), function () {
      openSheet(t('pinChange'), function (close) {
        var err = h('p', { class: 'err', id: 'pin-err', hidden: true });
        return [
          pinInput('pin-1', 'pinNew', 'new-password'), pinInput('pin-2', 'pinAgain', 'new-password'), err,
          h('button', { type: 'button', class: 'btn primary block', onclick: function () {
            var p1 = val('pin-1'), p2 = val('pin-2');
            if (!validPin(p1)) { err.textContent = t('pinRule'); err.hidden = false; return; }
            if (p1 !== p2) { err.textContent = t('pinMismatch'); err.hidden = false; return; }
            C.hashPin(p1).then(function (rec) {
              rec.bio = state.settings.lock.bio || null;
              state.settings.lock = rec; flushSave(); close(); render(); showToast(t('pinChanged'));
            });
          } }, t('save')),
          h('button', { type: 'button', class: 'btn quiet block', onclick: close }, t('cancel'))
        ];
      });
    });
  }
  function openForgot() {
    openSheet(t('forgotPin'), function (close) {
      return [
        h('p', { style: 'margin:0' }, t('forgotText')),
        h('button', { type: 'button', class: 'btn danger-quiet block', onclick: function () { close(); openErase(); } }, t('eraseStart')),
        h('button', { type: 'button', class: 'btn primary block', onclick: close }, t('forgotBack'))
      ];
    });
  }
  function openErase() {
    openSheet(t('eraseTitle'), function (close) {
      return [
        h('div', { class: 'warn-box' }, t('eraseText')),
        h('button', { type: 'button', class: 'btn danger block', onclick: function () {
          Store.eraseAll().then(function () { location.hash = ''; location.reload(); });
        } }, t('eraseYes')),
        h('button', { type: 'button', class: 'btn quiet block', onclick: close }, t('cancel'))
      ];
    });
  }

  /* ---------- Downloads ---------- */
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = h('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
  }
  function blobToDataUrl(b) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(r.error); };
      r.readAsDataURL(b);
    });
  }

  /* ---------- Backup ---------- */
  function photoCount() { return state.items.filter(function (it) { return it.hasPhoto; }).length; }
  function buildBackup(withPhotos) {
    var s = clone(state);
    if (s.house) s.house.drafts = {};
    delete s.settings.lock;              // the PIN never goes in a backup: the backup is the way back in
    var photos = {};
    var jobs = s.items.map(function (it) {
      if (!it.hasPhoto) return null;
      if (!withPhotos) { it.hasPhoto = false; return null; }
      return getPhoto(it.id).then(function (b) {
        if (!b) { it.hasPhoto = false; return; }
        return blobToDataUrl(b).then(function (u) { photos[it.id] = u; });
      });
    });
    return Promise.all(jobs).then(function () { return { state: s, photos: photos }; });
  }
  function saveBackup(withPhotos, password) {
    return buildBackup(withPhotos).then(function (data) {
      var file = { app: 'find-my-renewals', format: 1, createdAt: new Date().toISOString(), encrypted: !!password };
      if (!password) { file.reminders = data.state.items.length; file.photos = Object.keys(data.photos).length; }
      var payload = JSON.stringify(data);
      var step = password
        ? C.encryptText(payload, password).then(function (env) { file.envelope = env; })
        : Promise.resolve().then(function () { file.data = data; });
      return step.then(function () {
        var name = 'find-my-renewals-backup-' + ui.today + '.json';
        downloadBlob(new Blob([JSON.stringify(file)], { type: 'application/json' }), name);
        state.settings.lastBackup = ui.today;
        flushSave();
        return name;
      });
    });
  }
  function openBackup() {
    var n = photoCount();
    var withPhotos = n > 0;
    openSheet(t('backupTitle'), function (close) {
      var err = h('p', { class: 'err', hidden: true });
      var pw1 = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', maxlength: '200', oninput: update });
      var pw2 = h('input', { class: 'input', type: 'password', autocomplete: 'new-password', maxlength: '200', oninput: update });
      var photoWarn = h('div', { class: 'warn-box', role: 'alert' }, t('backupPhotoWarn'));
      var plainNote = h('p', { class: 'warn-note' }, t('backupNoPw'));
      var go = h('button', { type: 'button', class: 'btn primary block', onclick: save });
      function update() {
        var noPw = !pw1.value;
        photoWarn.hidden = !(noPw && withPhotos && n > 0);
        plainNote.hidden = !noPw || !photoWarn.hidden;
        go.textContent = '';
        append(go, [icon('download'), noPw && withPhotos && n > 0 ? t('backupSaveAnyway') : noPw ? t('backupSavePlain') : t('backupSaveLocked')]);
      }
      function save() {
        var p1 = pw1.value, p2 = pw2.value;
        if (p1 && p1.length < 8) { err.textContent = t('pwShort'); err.hidden = false; return; }
        if (p1 && p1 !== p2) { err.textContent = t('pwMismatch'); err.hidden = false; return; }
        err.hidden = true;
        go.disabled = true; go.textContent = p1 ? t('encrypting') : t('preparing');
        saveBackup(withPhotos, p1 || null).then(function (name) {
          close(); render(); showToast(t('backupSaved', { name: name }), null, 6000);
        }, function () { go.disabled = false; update(); err.textContent = t('backupFailed'); err.hidden = false; });
      }
      var out = [h('p', { class: 'small', style: 'margin:0' }, t('backupWhat'))];
      if (n > 0) out.push(h('label', { class: 'check' },
        h('input', { type: 'checkbox', checked: true, onchange: function (e) { withPhotos = e.target.checked; update(); } }),
        t('backupIncludePhotos', { n: n })));
      out.push(
        h('label', { class: 'field' }, t('pwLabel'), pw1, h('span', { class: 'field-help' }, t('pwHelp'))),
        h('label', { class: 'field' }, t('pwAgain'), pw2),
        photoWarn, plainNote, err, go,
        h('button', { type: 'button', class: 'btn quiet block', onclick: close }, t('cancel')));
      update();
      return out;
    });
  }

  /* ---------- Restore: every value from the file is checked before it is used ---------- */
  var EVERY_UNITS = ['days', 'weeks', 'months', 'years'], WARN_UNITS = ['days', 'weeks', 'months'];
  function str(v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; }
  function okId(v) { return typeof v === 'string' && /^[\w-]{1,64}$/.test(v); }
  function okDate(v) { return typeof v === 'string' && D.isValid(v); }
  function cleanEvery(e) {
    if (!e || typeof e !== 'object') return null;
    var n = parseInt(e.n, 10);
    return n >= 1 && n <= 99 && EVERY_UNITS.indexOf(e.unit) >= 0 ? { n: n, unit: e.unit } : null;
  }
  function cleanWarnings(ws) {
    if (!Array.isArray(ws)) return [];
    return ws.slice(0, 20).map(function (w) {
      var n = parseInt(w && w.n, 10);
      if (!(n >= 0 && n <= 999)) return null;
      return { n: n, unit: n === 0 ? 'days' : (WARN_UNITS.indexOf(w.unit) >= 0 ? w.unit : 'days'), on: w.on !== false };
    }).filter(Boolean);
  }
  function cleanCost(c) { return typeof c === 'number' && isFinite(c) && c >= 0 && c < 1e7 ? Math.round(c * 100) / 100 : null; }
  function photoBlob(u) {
    var m = typeof u === 'string' && u.length < 20 * 1024 * 1024 && /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(u);
    if (!m) return null;
    try { return new Blob([C.unb64(m[2])], { type: m[1] }); } catch (e) { return null; }
  }
  function sanitizeBackup(data) {
    if (!data || typeof data !== 'object' || !data.state || typeof data.state !== 'object') throw new Error('badfile');
    var s = data.state, rawPhotos = data.photos && typeof data.photos === 'object' ? data.photos : {};
    var out = defaultState(), photos = {}, seen = {};
    out.settings.lang = s.settings && (s.settings.lang === 'es' || s.settings.lang === 'en') ? s.settings.lang : L();
    (Array.isArray(s.people) ? s.people.slice(0, 200) : []).forEach(function (p) {
      var name = str(p && p.name, 40).trim();
      if (!name || !okId(p.id) || seen[p.id]) return;
      seen[p.id] = 1; out.people.push({ id: p.id, name: name });
    });
    var peopleIds = out.people.map(function (p) { return p.id; });
    (Array.isArray(s.customTypes) ? s.customTypes.slice(0, 100) : []).forEach(function (ct) {
      if (!ct || !okId(ct.id) || seen[ct.id]) return;
      var name = typeof ct.name === 'string' ? str(ct.name, 40)
        : ct.name && typeof ct.name === 'object' ? { en: str(ct.name.en, 40), es: str(ct.name.es, 40) } : '';
      if (!name || (typeof name === 'object' && !name.en && !name.es)) return;
      seen[ct.id] = 1;
      out.customTypes.push({ id: ct.id, name: name, icon: ICONS[ct.icon] ? ct.icon : 'calendar', main: ct.main !== false,
        due: !!ct.due, warnings: cleanWarnings(ct.warnings), every: cleanEvery(ct.every) });
    });
    // Household lists. Older backup files do not have them; then this device's lists are kept (see doRestore).
    if (s.house && typeof s.house === 'object') out.house = window.FMRHouseCore.clean(s.house, { uid: uid, peopleIds: peopleIds, every: cleanEvery, cost: cleanCost });
    else out.house = null;
    out.hiddenTypes = (Array.isArray(s.hiddenTypes) ? s.hiddenTypes : []).filter(okId).slice(0, 100);
    var itemIds = {};
    (Array.isArray(s.items) ? s.items.slice(0, 5000) : []).forEach(function (x) {
      if (!x || typeof x !== 'object' || !okDate(x.date)) return;
      var title = str(x.title, 120).trim();
      if (!title) return;
      var id = okId(x.id) && !itemIds[x.id] ? x.id : uid();
      itemIds[id] = 1;
      var typeId = STARTER.concat(out.customTypes).some(function (ty) { return ty.id === x.typeId; }) ? x.typeId : 'other';
      var anchor = parseInt(x.anchorDay, 10);
      var ig = x.ignore && typeof x.ignore === 'object'
        ? (x.ignore.never === true ? { never: true } : okDate(x.ignore.until) ? { until: x.ignore.until } : null) : null;
      var item = {
        id: id, typeId: typeId, title: title, date: x.date, every: cleanEvery(x.every), warnings: cleanWarnings(x.warnings),
        notes: str(x.notes, 2000), cost: cleanCost(x.cost), link: safeLink(str(x.link, 500)) ? str(x.link, 500).trim() : '', phone: str(x.phone, 30),
        last4: str(x.last4, 20).replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase(),
        anchorDay: anchor >= 1 && anchor <= 31 ? anchor : D.parse(x.date).d,
        personId: peopleIds.indexOf(x.personId) >= 0 ? x.personId : null,
        ignore: ig, createdAt: str(x.createdAt, 40), updatedAt: str(x.updatedAt, 40)
      };
      if (x.hasPhoto && id === x.id) {
        var b = photoBlob(rawPhotos[id]);
        if (b) { photos[id] = b; item.hasPhoto = true; }
      }
      out.items.push(item);
    });
    (Array.isArray(s.history) ? s.history.slice(0, 5000) : []).forEach(function (e) {
      if (!e || !okDate(e.on) || !okDate(e.oldDate) || !okDate(e.newDate)) return;
      out.history.push({ id: okId(e.id) ? e.id : uid(), itemId: str(e.itemId, 64), title: str(e.title, 120), typeId: str(e.typeId, 64),
        kind: e.kind === 'done' ? 'done' : 'renewed', on: e.on, oldDate: e.oldDate, newDate: e.newDate, cost: cleanCost(e.cost) });
    });
    if (s.settings && peopleIds.indexOf(s.settings.personFilter) >= 0) out.settings.personFilter = s.settings.personFilter;
    if (s.settings && s.settings.notify === true) out.settings.notify = true;
    if (s.settings && okDate(s.settings.lastBackup)) out.settings.lastBackup = s.settings.lastBackup;
    out.settings.theme = s.settings && (s.settings.theme === 'light' || s.settings.theme === 'dark') ? s.settings.theme : 'auto';
    out.settings.langChosen = true;
    out.settings.installShown = true;
    out.alerts = { seen: [], notified: [] };
    if (s.alerts && typeof s.alerts === 'object') ['seen', 'notified'].forEach(function (k) {
      out.alerts[k] = (Array.isArray(s.alerts[k]) ? s.alerts[k] : []).filter(function (v) { return typeof v === 'string' && v.length < 200; }).slice(0, 1000);
    });
    return { state: out, photos: photos };
  }
  function readBackupFile(file) {
    if (file.size > 300 * 1024 * 1024) return Promise.reject(new Error('badfile'));
    return file.text().then(function (text) {
      var f;
      try { f = JSON.parse(text); } catch (e) { throw new Error('badfile'); }
      if (!f || f.app !== 'find-my-renewals' || f.format !== 1) throw new Error('badfile');
      return f;
    });
  }
  function startRestore(file) {
    readBackupFile(file).then(function (f) {
      if (!f.encrypted) return confirmRestore(f, f.data);
      if (!f.envelope || typeof f.envelope !== 'object') throw new Error('badfile');
      openSheet(t('restorePwTitle'), function (close) {
        var err = h('p', { class: 'err', hidden: true });
        var pw = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', maxlength: '200' });
        var go = h('button', { type: 'button', class: 'btn primary block', onclick: function () {
          go.disabled = true; go.textContent = t('decrypting');
          C.decryptText(f.envelope, pw.value).then(function (text) {
            close(); confirmRestore(f, JSON.parse(text));
          }, function () {
            go.disabled = false; go.textContent = t('continueBtn');
            err.textContent = t('restoreBadPw'); err.hidden = false;
          });
        } }, t('continueBtn'));
        return [h('p', { class: 'small', style: 'margin:0' }, t('restorePwText')),
          h('label', { class: 'field' }, t('pwLabel'), pw), err, go,
          h('button', { type: 'button', class: 'btn quiet block', onclick: close }, t('cancel'))];
      });
    }).catch(function () { showToast(t('restoreBadFile'), null, 6000); });
  }
  function confirmRestore(f, data) {
    var clean;
    try { clean = sanitizeBackup(data); } catch (e) { showToast(t('restoreBadFile'), null, 6000); return; }
    var made = typeof f.createdAt === 'string' ? new Date(f.createdAt) : null;   // saved in UTC, shown as this phone's date
    var when = made && !isNaN(made) ? fd(D.localDate(made)) : '?';
    openSheet(t('restoreTitle'), function (close) {
      return [
        h('p', { style: 'margin:0' }, t('restoreSummary', { date: when, n: clean.state.items.length,
          p: clean.state.people.length, ph: Object.keys(clean.photos).length })),
        h('p', { style: 'margin:0' }, clean.state.house ? t('hhRestore', { n: House.count(clean.state.house) }) : t('hhRestoreNone')),
        h('div', { class: 'warn-box' }, t('restoreReplaceWarn')),
        h('button', { type: 'button', class: 'btn primary block', onclick: function () { close(); doRestore(clean); } }, t('restoreYes')),
        h('button', { type: 'button', class: 'btn quiet block', onclick: close }, t('cancel'))
      ];
    });
  }
  function allPhotos() {
    return Store.keys().then(function (keys) {
      var ids = (keys || []).filter(function (k) { return typeof k === 'string' && k.indexOf('photo:') === 0; }).map(function (k) { return k.slice(6); });
      return Promise.all(ids.map(function (id) { return getPhoto(id).then(function (b) { return [id, b]; }); }));
    }).catch(function () { return []; });
  }
  function replaceAll(newState, photoMap) {
    return allPhotos().then(function (old) {
      return Promise.all(old.map(function (p) { return delPhoto(p[0]); }));
    }).then(function () {
      return Promise.all(Object.keys(photoMap).map(function (id) { return putPhoto(id, photoMap[id]); }));
    }).then(function () {
      state = newState;
      return flushSave();
    });
  }
  function doRestore(clean) {
    var before = clone(state);
    allPhotos().then(function (oldList) {
      var oldPhotos = {};
      oldList.forEach(function (p) { if (p[1]) oldPhotos[p[0]] = p[1]; });
      clean.state.settings.lock = state.settings.lock || null;   // keep this phone's lock as it is
      if (!clean.state.house) {
        clean.state.house = clone(state.house);
        clean.state.house.chores.forEach(function (c) { if (!clean.state.people.some(function (p) { return p.id === c.personId; })) c.personId = null; });
      }
      return replaceAll(clean.state, clean.photos).then(function () {
        applyTheme();
        location.hash = '#/';
        render();
        showToast(t('restoreDone', { n: state.items.length }) + ' ' + t('hhRestore', { n: House.count(state.house) }), function () {
          replaceAll(before, oldPhotos).then(function () { applyTheme(); render(); });
        });
      });
    }).catch(function () { showToast(t('restoreFailed'), null, 6000); });
  }

  /* ---------- Look: Light, Dark or Match my phone ---------- */
  function themeSetting() { var v = state.settings.theme; return v === 'light' || v === 'dark' ? v : 'auto'; }
  function applyTheme() {
    var v = themeSetting();
    document.documentElement.setAttribute('data-theme', v);
    try { localStorage.setItem('fmr-theme', v); } catch (e) { /* ignore */ }
    var meta = document.getElementById('theme-color');
    if (meta) meta.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim() || '#f4f5f6');
  }
  if (window.matchMedia) {
    var mq = matchMedia('(prefers-color-scheme: dark)');
    var onScheme = function () { if (state) applyTheme(); };
    if (mq.addEventListener) mq.addEventListener('change', onScheme); else if (mq.addListener) mq.addListener(onScheme);
  }

  /* ---------- First visit: language, then the install guide ---------- */
  function openLanguagePicker() {
    var chose = false;
    openSheet('Language · Idioma', function (close) {
      function pick(code, label, sub) {
        return h('button', { type: 'button', class: 'opt', lang: code, onclick: function () {
          chose = true;
          state.settings.lang = code; state.settings.langChosen = true; flushSave();
          close(); render(); offerInstall();
        } }, h('div', null, h('div', { class: 't' }, label), h('div', { class: 's' }, sub)));
      }
      return [
        h('p', { class: 'small', style: 'margin:0' }, 'Choose your language. Elige tu idioma.'),
        pick('en', 'English', 'Use the app in English'),
        pick('es', 'Español', 'Usar la app en español'),
        h('p', { class: 'hint' }, 'You can change it any time with EN | ES at the top. Puedes cambiarlo cuando quieras con EN | ES arriba.')
      ];
    }, function () {
      // Closed without choosing: keep the language that was guessed from the phone.
      if (chose) return;
      state.settings.langChosen = true; flushSave();
      setTimeout(offerInstall, 0);
    });
  }

  var deferredInstall = null;
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; });
  window.addEventListener('appinstalled', function () {
    deferredInstall = null;
    if (state) { state.settings.installShown = true; flushSave(); showToast(t('installedToast')); }
  });
  function isInstalled() {
    return !!((window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true);
  }
  function deviceKind() {
    var ua = navigator.userAgent || '';
    if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
    if (/Android/.test(ua)) return 'android';
    return 'computer';
  }
  function offerInstall() {
    if (state.settings.installShown || isInstalled() || ui.locked) return;
    openInstall();
  }
  function openInstall() {
    state.settings.installShown = true;   // shown once on its own; after that only from Settings
    flushSave();
    var kind = deviceKind();
    var tab = kind === 'computer' ? 'computer' : 'phone';
    openSheet(t('installTitle'), function (close) {
      var body = h('div', { style: 'display:flex;flex-direction:column;gap:12px' });
      var tabs = h('div', { class: 'grid2', role: 'group', 'aria-label': t('installTitle') });
      function steps(titleKey, keys) {
        return h('div', { class: 'card', style: 'display:flex;flex-direction:column;gap:6px' },
          h('div', { style: 'font-weight:800' }, t(titleKey)),
          h('ol', { class: 'steps' }, keys.map(function (k) { return h('li', null, t(k)); })));
      }
      function draw() {
        tabs.innerHTML = '';
        [['phone', 'installPhone'], ['computer', 'installComputer']].forEach(function (x) {
          tabs.appendChild(h('button', { type: 'button', class: 'btn ' + (tab === x[0] ? 'primary' : 'secondary'),
            'aria-pressed': tab === x[0] ? 'true' : 'false', onclick: function () { tab = x[0]; draw(); } }, t(x[1])));
        });
        body.innerHTML = '';
        if (tab === 'phone') {
          var ios = steps('installIos', ['iosStep1', 'iosStep2', 'iosStep3', 'iosStep4']);
          var android = steps('installAndroid', ['andStep1', 'andStep2', 'andStep3', 'andStep4']);
          if (kind === 'android') { body.appendChild(android); body.appendChild(ios); } else { body.appendChild(ios); body.appendChild(android); }
          body.appendChild(h('p', { class: 'hint' }, t('installIosData')));
        } else {
          if (deferredInstall) {
            body.appendChild(h('button', { type: 'button', class: 'btn primary block', onclick: function () {
              var ev = deferredInstall; deferredInstall = null;
              ev.prompt();
              (ev.userChoice || Promise.resolve({})).then(function (r) {
                close();
                if (r && r.outcome === 'accepted') showToast(t('installedToast'));
              });
            } }, icon('download'), t('installNow')));
          }
          body.appendChild(steps('installDesktop', ['pcStep1', 'pcStep2', 'pcStep3', 'pcStep4']));
          body.appendChild(h('p', { class: 'hint' }, t('installMac')));
        }
        body.appendChild(h('p', { class: 'hint' }, t('installMenusVary')));
      }
      draw();
      return [
        h('p', { class: 'small', style: 'margin:0' }, t('installWhy')),
        tabs, body,
        h('button', { type: 'button', class: 'btn quiet block', onclick: close }, t('notNow')),
        h('p', { class: 'hint' }, t('installLater'))
      ];
    });
  }

  /* ---------- Screen: Settings ---------- */
  function screenSettings() {
    function langBtn(code, label) {
      return h('button', { type: 'button', class: 'btn ' + (L() === code ? 'primary' : 'secondary'), 'aria-pressed': L() === code ? 'true' : 'false',
        onclick: function () { state.settings.lang = code; scheduleSave(); render(); } }, label);
    }
    function card() {
      var c = h('div', { class: 'card', style: 'display:flex;flex-direction:column;gap:10px' });
      for (var i = 0; i < arguments.length; i++) append(c, arguments[i]);
      return c;
    }
    function label(k) { return h('div', { class: 'section-label', style: 'margin:0' }, t(k)); }
    var cryptoOk = C.available();

    // App lock
    var lock = state.settings.lock;
    var lockCard;
    if (!cryptoOk) lockCard = card(label('lockTitle'), h('p', { class: 'hint' }, t('cryptoMissing')));
    else if (!lock) {
      lockCard = card(label('lockTitle'), h('p', { class: 'small', style: 'margin:0' }, t('lockIsOff')),
        h('button', { type: 'button', class: 'btn primary block', onclick: openLockSetup }, icon('lock'), t('lockTurnOn')),
        h('p', { class: 'hint' }, t('lockNote')));
    } else {
      var bioRow = h('div');
      if (lock.bio) {
        bioRow.appendChild(h('button', { type: 'button', class: 'btn secondary block', onclick: function () {
          state.settings.lock.bio = null; flushSave(); render(); showToast(t('bioOff'));
        } }, t('bioStop')));
      } else bioSupported().then(function (ok) {
        if (!ok) return;
        bioRow.appendChild(h('button', { type: 'button', class: 'btn secondary block', onclick: function () {
          bioRegister().then(function (id) { state.settings.lock.bio = id; flushSave(); render(); showToast(t('bioOn')); },
            function () { showToast(t('bioFailed')); });
        } }, icon('fingerprint'), t('bioAdd')));
      });
      lockCard = card(label('lockTitle'),
        h('p', { class: 'small', style: 'margin:0' }, lock.bio ? t('lockIsOnBio') : t('lockIsOn')),
        h('button', { type: 'button', class: 'btn primary block', onclick: lockNow }, icon('lock'), t('lockNow')),
        h('div', { class: 'grid2' },
          h('button', { type: 'button', class: 'btn secondary', onclick: openChangePin }, t('pinChange')),
          h('button', { type: 'button', class: 'btn secondary', onclick: openLockOff }, t('lockTurnOff'))),
        bioRow,
        h('p', { class: 'hint' }, t('lockForgotShort')),
        h('p', { class: 'hint' }, t('lockNote')));
    }

    // Backup and restore
    var picker = h('input', { type: 'file', accept: '.json,application/json', class: 'sr-only', tabindex: '-1',
      onchange: function (e) { var f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) startRestore(f); } });
    var last = state.settings.lastBackup;
    var backupCard = card(label('backupLabel'),
      h('p', { class: last ? 'small' : 'warn-note', style: 'margin:0' }, last ? t('lastBackup', { date: fd(last) }) : t('neverBackedUp')),
      cryptoOk ? h('button', { type: 'button', class: 'btn primary block', onclick: openBackup }, icon('download'), t('backupButton'))
        : h('p', { class: 'hint' }, t('cryptoMissing')),
      h('button', { type: 'button', class: 'btn secondary block', onclick: function () { picker.click(); } }, t('restoreButton')),
      picker,
      h('p', { class: 'hint' }, t('backupWhere')));

    var privacyCard = card(label('privacyLabel'),
      h('p', { class: 'small', style: 'margin:0' }, t('privacyText')),
      h('p', { class: 'hint' }, t('privacyClear')));

    function lookBtn(v, k) {
      var on = themeSetting() === v;
      return h('button', { type: 'button', class: 'btn ' + (on ? 'primary' : 'secondary'), 'aria-pressed': on ? 'true' : 'false',
        onclick: function () { state.settings.theme = v; applyTheme(); scheduleSave(); render(); } }, t(k));
    }
    var lookCard = card(label('lookLabel'),
      h('div', { class: 'look3' }, lookBtn('light', 'lookLight'), lookBtn('dark', 'lookDark'), lookBtn('auto', 'lookAuto')));
    var installCard = card(label('installLabel'),
      isInstalled() ? h('p', { class: 'small', style: 'margin:0' }, t('installedNote'))
        : h('button', { type: 'button', class: 'btn secondary block', onclick: openInstall }, icon('download'), t('installOpen')));

    return h('div', { class: 'screen' }, header(t('settings'), '#/'),
      card(h('div', { class: 'section-label', style: 'margin:0' }, t('language').toUpperCase()),
        h('div', { class: 'grid2' }, langBtn('en', 'English'), langBtn('es', 'Español'))),
      card(label('hhSetLabel'), h('p', { class: 'hint' }, t('hhSetHint')),
        h('a', { class: 'btn secondary block', href: '#/house/remind' }, icon('bell'), t('hhReminders'))),
      lookCard, installCard,
      lockCard, backupCard, privacyCard,
      h('p', { class: 'hint' }, t('helper')));
  }

  /* ---------- Household (its screens are in household.js) ---------- */
  var House = window.FMRHousehold({
    state: function () { return state; }, ui: ui, h: h, icon: icon, t: t, L: L, uid: uid, clone: clone, norm: norm,
    scheduleSave: scheduleSave, render: render, showToast: showToast, header: header, storageNotice: storageNotice,
    personPicker: personPicker, personById: personById, parseCost: parseCost, isIgnored: isIgnored, typeById: typeById, downloadBlob: downloadBlob
  });

  /* ---------- Router ---------- */
  var lastRoute = null;
  function render() {
    closeSheet();
    ui.today = D.localDate();
    document.documentElement.lang = L();
    var hash = location.hash.replace(/^#\/?/, '');
    var parts = hash.split('/').map(function (p) { try { return decodeURIComponent(p); } catch (e) { return p; } });
    var screen, tab = 'home';
    if (ui.locked) {
      // Nothing but the lock screen is drawn while locked.
      appEl.innerHTML = '';
      appEl.appendChild(screenLock());
      tabEl.innerHTML = '';
      return;
    }
    ui.lockKeys = null;
    if (!parts[0]) screen = screenHome();
    else if (parts[0] === 'add' && !parts[1]) { screen = screenAddPick(); tab = 'add'; }
    else if (parts[0] === 'add') { screen = screenAddDetails(parts[1]); tab = 'add'; }
    else if (parts[0] === 'item' && parts[2] === 'edit') screen = screenEdit(parts[1]);
    else if (parts[0] === 'item') screen = screenDetail(parts[1]);
    else if (parts[0] === 'people') { screen = screenPeople(); tab = 'people'; }
    else if (parts[0] === 'history') { screen = screenHistory(); tab = 'history'; }
    else if (parts[0] === 'house') { screen = House.screen(parts); tab = 'house'; }
    else if (parts[0] === 'settings') screen = screenSettings();
    else if (parts[0] === 'alerts') screen = screenAlerts();
    else screen = screenHome();
    appEl.innerHTML = '';
    appEl.appendChild(screen);
    renderTabbar(tab);
    if (lastRoute !== hash) { window.scrollTo(0, 0); lastRoute = hash; }
  }

  window.addEventListener('hashchange', render);
  // Keep "today" right if the app stays open past midnight or comes back later.
  document.addEventListener('visibilitychange', function () {
    if (!state) return;
    // App lock: hide the screen at once when the app goes to the background, lock after 1 minute away.
    if (document.visibilityState === 'hidden') {
      ui.hiddenAt = Date.now();
      if (lockOn()) document.body.classList.add('veil');
    } else {
      document.body.classList.remove('veil');
      if (lockOn() && !ui.locked && ui.hiddenAt && Date.now() - ui.hiddenAt > 60000) { lockNow(); return; }
    }
    if (document.visibilityState === 'visible' && D.localDate() !== ui.today && !/edit|add\//.test(location.hash)) render();
    if (document.visibilityState === 'visible' && state) { ui.today = D.localDate(); notifyNew(); }
    if (document.visibilityState === 'hidden' && saveTimer) flushSave();
  });
  setInterval(function () {
    if (D.localDate() !== ui.today && !/edit|add\//.test(location.hash)) { render(); notifyNew(); }
  }, 60000);
  window.addEventListener('pagehide', function () { if (saveTimer) flushSave(); });

  /* ---------- Start ---------- */
  Store.load().then(function (saved) {
    state = saved && saved.version ? saved : defaultState();
    ['items', 'customTypes', 'hiddenTypes', 'people', 'history'].forEach(function (k) { if (!Array.isArray(state[k])) state[k] = []; });
    if (!state.settings) state.settings = defaultState().settings;
    state.house = window.FMRHouseCore.ensure(state.house);
    if (!state.alerts || typeof state.alerts !== 'object') state.alerts = {};
    ['seen', 'notified'].forEach(function (k) { if (!Array.isArray(state.alerts[k])) state.alerts[k] = []; });
    try { var dr = sessionStorage.getItem('fmr-draft'); if (dr) ui.draft = JSON.parse(dr); } catch (e) { /* ignore */ }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    if (lockOn()) {
      ui.locked = true;
      loadTries();
      if (lockWaitLeft()) ui.lockMsg = t('pinWait', { s: lockWaitLeft() });
    }
    applyTheme();
    render();
    if (!ui.locked) notifyNew();
    if (!state.settings.langChosen && !ui.locked) openLanguagePicker();
    // Offline: the service worker keeps a copy of the app on the device (only on https or this computer).
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      var hadController = !!navigator.serviceWorker.controller;
      navigator.serviceWorker.register('sw.js').catch(function () {});
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (hadController && !ui.locked) showToast(t('appUpdated'));
        hadController = true;
      });
    }
    if (!saved) flushSave();
    // Tidy up: remove any photo whose reminder no longer exists.
    Store.keys().then(function (keys) {
      (keys || []).forEach(function (k) {
        if (typeof k === 'string' && k.indexOf('photo:') === 0 && !itemById(k.slice(6))) Store.delKey(k);
      });
    }).catch(function () {});
  });
})();
