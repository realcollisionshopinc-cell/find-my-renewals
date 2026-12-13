/* Household - chores, grocery list, needs and bills, events, calendar, reminders.
   app.js creates this once and hands it the shared pieces (A). Data lives in state.house, saved with everything else. */
window.FMRHousehold = function (A) {
  'use strict';
  var H = window.FMRHouseCore, D = window.FMRDates, I = window.FMRi18n;
  var h = A.h, icon = A.icon, t = A.t;
  var LISTS = { chore: 'chores', need: 'needs', event: 'events', grocery: 'grocery' };
  var ICON = { chore: 'checklist', need: 'repeat', event: 'calendar', grocery: 'cart' };
  var CAP = { chore: 'Chore', need: 'Need', event: 'Event', grocery: 'Grocery' };
  var search = '', calMode = 'month', calDate = null, chartDate = null, moneyDate = null, backTo = '#/house', errs = {}, open = {};

  function S() { return A.state(); }
  function house() { return S().house; }
  function today() { return A.ui.today; }
  function fd(d, style) { return I.formatDate(d, A.L(), style); }
  function rel(d) { return I.relativeText(D.relative(d, today()), A.L()); }
  function changed() { A.scheduleSave(); A.render(); }
  function indexIn(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return i; return -1; }
  function find(kind, id) { var l = house()[LISTS[kind]], i = l ? indexIn(l, id) : -1; return i < 0 ? null : l[i]; }
  function byDate(a, b) { return a.x.date < b.x.date ? -1 : a.x.date > b.x.date ? 1 : a.x.name.localeCompare(b.x.name); }
  function groupById(id) { var g = house().groups, i = indexIn(g, id); return i < 0 ? g[indexIn(g, 'other')] : g[i]; }
  function groupName(g) { return g.name || t('hhg_' + g.id); }
  function timeText(s) {
    if (!s) return '';
    var p = s.split(':');
    return new Intl.DateTimeFormat(A.L() === 'es' ? 'es-US' : 'en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(new Date(Date.UTC(2000, 0, 1, +p[0], +p[1])));
  }
  function btn(cls, onclick) {
    var el = h('button', { type: 'button', class: 'btn ' + cls, onclick: onclick });
    for (var i = 2; i < arguments.length; i++) if (arguments[i]) el.appendChild(arguments[i] instanceof Node ? arguments[i] : document.createTextNode(arguments[i]));
    return el;
  }
  function label(text) { return h('div', { class: 'section-label' }, text); }
  function card() {
    var c = h('div', { class: 'card hh-card' });
    for (var i = 0; i < arguments.length; i++) if (arguments[i]) c.appendChild(arguments[i]);
    return c;
  }
  // After the screen is redrawn, keep the keyboard where it was.
  function focusOn(id) { var el = document.getElementById(id); if (el) el.focus({ preventScroll: true }); }

  /* ---------- Changes, each with its own Undo (only that one thing is put back) ---------- */
  function putBack(kind, before) {
    var l = house()[LISTS[kind]], i = indexIn(l, before.id);
    if (i >= 0) { l[i] = before; changed(); }
  }
  function markDone(kind, x) {
    var before = A.clone(x), next = H.nextAfterDone(x, today());
    // Remembered for the chore chart and the money total.
    var entry = { id: A.uid(), ref: x.id, kind: kind, name: x.name, due: x.date, on: today(), cost: kind === 'need' && x.cost ? x.cost : null };
    house().log = H.trimLog(house().log, today()).concat(entry);
    x.doneOn = today();
    if (next) x.date = next; else x.finished = true;
    changed();
    A.showToast(next ? t('hhDoneNext', { date: fd(next) }) : t('hhDoneOnce', { name: x.name }), function () {
      house().log = house().log.filter(function (e) { return e.id !== entry.id; });
      putBack(kind, before);
    });
  }
  function unfinish(x) {
    var log = house().log;
    for (var i = log.length - 1; i >= 0; i--) if (log[i].ref === x.id) { log.splice(i, 1); break; }
    x.finished = false; x.doneOn = null;
    changed();
  }
  function toggleHidden(kind, x) {
    x.hidden = !x.hidden;
    changed();
  }
  function remove(kind, x) {
    var name = LISTS[kind], i = indexIn(house()[name], x.id);
    if (i < 0) return;
    var gone = house()[name].splice(i, 1)[0];
    A.scheduleSave();
    if (location.hash === backTo) A.render(); else location.hash = backTo;
    A.showToast(t('deleted') + ' ' + gone.name, function () {
      var l = house()[name];
      l.splice(Math.min(i, l.length), 0, gone);
      changed();
    });
  }
  function needToGrocery(x) {
    var l = house().grocery;
    if (l.some(function (g) { return !g.checked && !g.hidden && A.norm(g.name) === A.norm(x.name); })) { A.showToast(t('hhToGroceryDup')); return; }
    var known = knownItem(x.name);
    var g = { id: A.uid(), name: x.name, amount: '', groupId: groupById(x.groupId).id, aisle: known ? known.aisle : '', checked: false, hidden: false };
    l.push(g);
    learn(g, true);
    changed();
    A.showToast(t('hhToGroceryDone', { name: x.name }), function () {
      var i = indexIn(house().grocery, g.id);
      if (i >= 0) { house().grocery.splice(i, 1); changed(); }
    });
  }

  /* ---------- One row: check button, name, details ---------- */
  function editHref(kind, id) { return '#/house/edit/' + kind + '/' + encodeURIComponent(id); }
  // o.date: the day being shown on the calendar (a repeat can fall on many days).
  function row(kind, x, o) {
    o = o || {};
    var date = o.date || x.date, w = H.when(date, today()), done = kind === 'chore' && x.finished;
    var canCheck = (kind === 'chore' || kind === 'need') && date === x.date && !x.hidden;
    var bits = [];
    if (kind === 'event') { if (x.time) bits.push(timeText(x.time)); }
    if (done) bits.push(x.doneOn ? t('hhLastDone', { date: fd(x.doneOn) }) : t('done'));
    else if (!o.date && w !== 'today') bits.push(fd(date) + ' · ' + rel(date));   // today already has its badge
    if (x.every) bits.push(everyLabel(x.every));
    if (x.cost !== null && x.cost !== undefined) bits.push(I.money(x.cost, A.L()));
    var who = kind === 'chore' ? A.personById(x.personId) : null;
    var task = kind !== 'event' && !done;
    var badge = task && w === 'late' ? h('span', { class: 'badge b-expired' }, t('hhBadgeLate')) : w === 'today' && !done && !o.date ? h('span', { class: 'badge b-today' }, t('hhBadgeToday')) : null;
    var cid = 'hh-c-' + x.id;
    return h('div', { class: 'item hh-row' + (x.hidden ? ' ignored' : '') },
      canCheck ? h('button', { type: 'button', class: 'hh-check' + (done ? ' on' : ''), id: cid,
        'aria-label': t(done ? 'hhUncheck' : 'hhCheckOff', { name: x.name }),
        onclick: function () {
          if (done) unfinish(x); else markDone(kind, x);
        } }, done ? icon('check') : null)
        : h('span', { class: 'type-icon hh-ic' }, icon(ICON[kind])),
      h('a', { class: 'body', href: editHref(kind, x.id) },
        h('div', { class: 'title' }, x.name),
        bits.length ? h('div', { class: 'line' }, bits.join(' · ')) : null,
        badge || who ? h('div', { class: 'tags' }, badge, who ? h('span', { class: 'person-tag' }, who.name) : null) : null),
      o.side || null);
  }
  function everyLabel(e) {
    if (!e) return t('hhOnce');
    if (e.n === 1) return t({ days: 'hhDaily', weeks: 'hhWeekly', months: 'hhMonthly', years: 'hhYearly' }[e.unit]);
    return I.everyText(e, A.L());
  }
  function folded(key, title, rows) {
    if (!rows.length) return null;
    var det = h('details', { class: 'ignored-list', open: !!open[key], ontoggle: function () { open[key] = det.open; } },
      h('summary', null, h('span', null, title.toUpperCase()), icon('chevron')),
      h('div', { class: 'inner' }, rows));
    return det;
  }

  /* ---------- Household home ---------- */
  function due() {   // everything with a date that is not hidden or finished
    var out = [];
    ['chore', 'need', 'event'].forEach(function (k) {
      house()[LISTS[k]].forEach(function (x) { if (!x.hidden && !x.finished) out.push({ kind: k, x: x }); });
    });
    return out.sort(byDate);
  }
  function addButton(kind, href, onclick) {
    return h('a', { class: 'btn primary hh-add', href: href, onclick: onclick || null, 'aria-label': t('hhAdd').toLowerCase() + ': ' + t('hh' + CAP[kind]) },
      icon('plus'), t('hh' + CAP[kind]));
  }
  function screenHome() {
    var hs = house(), all = due();
    function count(kind) { return all.filter(function (e) { return e.kind === kind; }).length; }
    function tile(ic, key, href, sub) {
      return h('a', { class: 'hh-tile', href: href }, icon(ic), h('span', { class: 'tx' }, h('span', { class: 't' }, t(key)), h('span', { class: 's' }, sub)));
    }
    var buy = hs.grocery.filter(function (g) { return !g.checked && !g.hidden; }).length;
    var results = h('div', { class: 'screen', style: 'gap:10px' });
    var wrap = h('div', { class: 'screen' },
      A.header(t('hhTitle'), null, h('a', { class: 'icon-btn', href: '#/house/remind', 'aria-label': t('hhReminders') }, icon('bell'))),
      A.storageNotice(),
      h('div', { class: 'hh-add3' },
        addButton('chore', '#/house/add/chore'),
        addButton('grocery', '#/house/grocery', function () { setTimeout(function () { focusOn('hh-g-name'); }, 60); }),
        addButton('need', '#/house/add/need')),
      h('div', { class: 'grid2' },
        tile('checklist', 'hhChores', '#/house/chores', count('chore') ? t('hhLeft', { n: count('chore') }) : t('hhNone')),
        tile('cart', 'hhGroceries', '#/house/grocery', buy ? t('hhToBuy', { n: buy }) : t('hhNone')),
        tile('repeat', 'hhNeeds', '#/house/needs', count('need') ? t('hhCount', { n: count('need') }) : t('hhNone')),
        tile('calendar', 'hhCalendar', '#/house/calendar', fd(today()))));
    if (all.length || hs.grocery.length) {
      wrap.appendChild(h('div', { class: 'search' }, icon('search'), h('input', { class: 'input', type: 'search', value: search, autocomplete: 'off',
        placeholder: t('search'), 'aria-label': t('hhSearch'), enterkeyhint: 'search',
        oninput: function (e) { search = e.target.value; fill(); } })));
    }
    wrap.appendChild(results);
    function section(title, list, none) {
      if (!list.length && !none) return;
      results.appendChild(label(title));
      if (!list.length) results.appendChild(h('p', { class: 'hint' }, none));
      list.forEach(function (e) { results.appendChild(row(e.kind, e.x)); });
    }
    function fill() {
      results.innerHTML = '';
      var q = A.norm(search.trim());
      if (q) {
        var hits = [];
        ['chore', 'need', 'event', 'grocery'].forEach(function (k) {
          hs[LISTS[k]].forEach(function (x) {
            var p = k === 'chore' && A.personById(x.personId);
            if (A.norm(x.name + ' ' + (x.note || '') + ' ' + (p ? p.name : '')).indexOf(q) >= 0) hits.push(k === 'grocery' ? groceryRow(x) : row(k, x));
          });
        });
        if (!hits.length) results.appendChild(h('p', { class: 'hint', role: 'status' }, t('noResults', { q: search.trim() })));
        hits.forEach(function (el) { results.appendChild(el); });
        return;
      }
      function pick(w) { return all.filter(function (e) { return H.when(e.x.date, today()) === w && !(w === 'late' && e.kind === 'event'); }); }
      section(t('hhToday'), pick('today'), t('hhNothingToday'));
      section(t('hhSoon'), pick('soon'), t('hhSoonNone'));
      section(t('hhLate'), pick('late'));
    }
    fill();
    return wrap;
  }

  /* ---------- Chores and Needs lists ---------- */
  function screenList(kind) {
    var all = house()[LISTS[kind]].map(function (x) { return { kind: kind, x: x }; }).sort(byDate);
    var live = all.filter(function (e) { return !e.x.hidden && !e.x.finished; });
    var wrap = h('div', { class: 'screen' }, A.header(t(kind === 'chore' ? 'hhChores' : 'hhNeeds'), '#/house'),
      kind === 'need' ? h('p', { class: 'hint' }, t('hhNeedsHint')) : null,
      h('a', { class: 'btn primary block', href: '#/house/add/' + kind }, icon('plus'), t('hhAdd' + CAP[kind])),
      all.length || house().log.length ? h('a', { class: 'btn secondary block', href: kind === 'chore' ? '#/house/chart' : '#/house/money' },
        icon(kind === 'chore' ? 'calendar' : 'bill'), t(kind === 'chore' ? 'hhChart' : 'hhMoney')) : null);
    if (!live.length) wrap.appendChild(h('p', { class: 'hint' }, t(kind === 'chore' ? 'hhChoresEmpty' : 'hhNeedsEmpty')));
    live.forEach(function (e) {
      wrap.appendChild(row(kind, e.x, kind === 'need' ? { side: h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('hhToGrocery') + ': ' + e.x.name, title: t('hhToGrocery'),
        onclick: function () { needToGrocery(e.x); } }, icon('cart')) } : null));
    });
    var rows = function (f) { return all.filter(f).map(function (e) { return row(kind, e.x); }); };
    var done = rows(function (e) { return e.x.finished && !e.x.hidden; }), hid = rows(function (e) { return e.x.hidden; });
    var d1 = folded(kind + 'done', t('hhFinished', { n: done.length }), done), d2 = folded(kind + 'hid', t('hhHidden', { n: hid.length }), hid);
    if (d1) wrap.appendChild(d1);
    if (d2) wrap.appendChild(d2);
    return wrap;
  }

  /* ---------- Grocery list ---------- */
  function groceryRow(x) {
    return h('div', { class: 'item hh-row' + (x.checked ? ' hh-off' : '') + (x.hidden ? ' ignored' : '') },
      h('button', { type: 'button', class: 'hh-tap', id: 'hh-c-' + x.id, 'aria-pressed': x.checked ? 'true' : 'false',
        'aria-label': t(x.checked ? 'hhUncheck' : 'hhCheckOff', { name: x.name + (x.amount ? ', ' + x.amount : '') }),
        onclick: function () { x.checked = !x.checked; if (x.checked) learn(x); changed(); focusOn('hh-c-' + x.id); } },
        h('span', { class: 'hh-check' + (x.checked ? ' on' : '') }, x.checked ? icon('check') : null),
        h('span', { class: 'title' }, x.name, x.amount ? h('span', { class: 'line' }, ' · ' + x.amount) : null)),
      h('a', { class: 'icon-btn hh-edit', href: editHref('grocery', x.id), 'aria-label': t('hhEditName', { name: x.name }) }, icon('pencil')));
  }
  /* ---------- Buy again: what was bought before, with its group and aisle ---------- */
  function knownItem(name) {
    var k = A.norm(name).trim(), l = house().again;
    for (var i = 0; i < l.length; i++) if (A.norm(l[i].name) === k) return l[i];
    return null;
  }
  function learn(x, bought) {
    var hs = house(), r = knownItem(x.name);
    if (!r) {
      r = { id: A.uid(), name: x.name, groupId: x.groupId, aisle: '', n: 0 };
      hs.again.push(r);
      if (hs.again.length > 300) {   // forget the least used
        hs.again.sort(function (a, b) { return a === r ? -1 : b === r ? 1 : b.n - a.n; });
        hs.again.length = 300;
      }
    }
    r.groupId = x.groupId;
    r.aisle = (x.aisle || '').trim() || r.aisle;
    if (bought || !r.n) r.n++;
  }
  function byUse(a, b) { return b.n - a.n || a.name.localeCompare(b.name); }
  function buyAgain(r) {
    var g = { id: A.uid(), name: r.name, amount: '', groupId: groupById(r.groupId).id, aisle: r.aisle, checked: false, hidden: false };
    house().grocery.push(g);
    r.n++;
    changed();
    A.showToast(t('hhToGroceryDone', { name: r.name }), function () {
      var i = indexIn(house().grocery, g.id);
      if (i >= 0) house().grocery.splice(i, 1);
      var k = knownItem(r.name);
      if (k && k.n > 1) k.n--;
      changed();
    });
  }
  function screenAgain() {
    var hs = house(), err = h('p', { class: 'err', hidden: true });
    var input = h('input', { class: 'input', id: 'hh-newagain', type: 'text', maxlength: '120', autocomplete: 'off', placeholder: t('hhPhGrocery'), 'aria-label': t('hhName'),
      onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } } });
    function add() {
      var name = input.value.replace(/\s+/g, ' ').trim();
      if (!name || knownItem(name)) { err.textContent = t(name ? 'hhAgainDup' : 'hhErrName'); err.hidden = false; return; }
      learn({ name: name, groupId: 'other', aisle: '' });
      changed();
      focusOn('hh-newagain');
    }
    function remove(r) {
      var i = indexIn(hs.again, r.id);
      hs.again.splice(i, 1);
      changed();
      A.showToast(t('deleted') + ' ' + r.name, function () { var l = house().again; l.splice(Math.min(i, l.length), 0, r); changed(); });
    }
    var wrap = h('div', { class: 'screen' }, A.header(t('hhAgain'), '#/house/grocery'), h('p', { class: 'hint' }, t('hhAgainHint')),
      card(h('div', { class: 'row' }, input, h('button', { type: 'button', class: 'btn primary', style: 'flex:none', onclick: add }, t('tabAdd'))), err));
    if (hs.again.length) wrap.appendChild(h('div', { class: 'card', style: 'padding:0 6px 0 14px' }, hs.again.slice().sort(byUse).map(function (r) {
      return h('div', { class: 'p-row', style: 'align-items:center' },
        h('div', { class: 'body' }, h('b', { style: 'overflow-wrap:anywhere' }, r.name), h('div', { class: 'line' }, groupName(groupById(r.groupId)) + (r.aisle ? ' · ' + aisleName(r.aisle) : ''))),
        h('button', { type: 'button', class: 'rm', 'aria-label': t('hhAgainRemove', { name: r.name }), onclick: function () { remove(r); } }, icon('trash')));
    })));
    return wrap;
  }
  function aisleName(a) { return /^\d/.test(a) ? t('hhAisleN', { n: a }) : a; }
  // The list in order: [ { title, items } ], by group or by store aisle.
  function grocerySections(left) {
    var hs = house();
    if (!hs.view.aisles) {
      return hs.groups.map(function (g) { return { title: groupName(g), items: left.filter(function (x) { return x.groupId === g.id; }) }; })
        .filter(function (s) { return s.items.length; });
    }
    var map = {}, none = [];
    left.forEach(function (x) {
      var a = (x.aisle || '').trim();
      if (!a) { none.push(x); return; }
      var k = '=' + A.norm(a);
      (map[k] = map[k] || { aisle: a, title: aisleName(a), items: [] }).items.push(x);
    });
    var out = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return H.aisleOrder(a.aisle, b.aisle); });
    if (none.length) out.push({ title: t('hhNoAisle'), items: none });
    return out;
  }

  function groupSelect(value, onpick, id) {
    return h('select', { class: 'input', id: id || null, 'aria-label': t('hhGroup'), onchange: function (e) { onpick(e.target.value); } },
      house().groups.map(function (g) {
        var o = h('option', { value: g.id }, groupName(g));
        if (g.id === value) o.selected = true;
        return o;
      }));
  }
  function screenGrocery() {
    var hs = house();
    var d = hs.drafts.grocery || (hs.drafts.grocery = { name: '', amount: '', groupId: hs.groups[0].id });
    if (indexIn(hs.groups, d.groupId) < 0) d.groupId = 'other';
    function add() {
      var name = d.name.replace(/\s+/g, ' ').trim();
      if (!name) { focusOn('hh-g-name'); return; }
      hs.grocery.push({ id: A.uid(), name: name, amount: d.amount.trim(), groupId: d.groupId, aisle: (d.aisle || '').trim(), checked: false, hidden: false });
      learn(hs.grocery[hs.grocery.length - 1], true);
      hs.drafts.grocery = { name: '', amount: '', groupId: d.groupId };
      changed();
      focusOn('hh-g-name');   // ready for the next item
    }
    function enter(e) { if (e.key === 'Enter') { e.preventDefault(); add(); } }
    var pickGroup = groupSelect(d.groupId, function (v) { d.groupId = v; A.scheduleSave(); });
    var pickAisle = h('input', { class: 'input', type: 'text', maxlength: '20', autocomplete: 'off', value: d.aisle || '', placeholder: t('hhAisle'), 'aria-label': t('hhAisle'),
      onkeydown: enter, oninput: function (e) { d.aisle = e.target.value; A.scheduleSave(); } });
    // Typing something bought before fills in its group and aisle.
    function fillKnown() {
      var r = d.name.trim() && knownItem(d.name);
      if (!r) return;
      d.groupId = pickGroup.value = groupById(r.groupId).id;
      d.aisle = pickAisle.value = r.aisle;
    }
    var wrap = h('div', { class: 'screen' }, A.header(t('hhGroceries'), '#/house'),
      card(
        h('input', { class: 'input', id: 'hh-g-name', type: 'text', maxlength: '120', autocomplete: 'off', value: d.name, placeholder: t('hhPhGrocery'), 'aria-label': t('hhName'),
          enterkeyhint: 'done', onkeydown: enter, oninput: function (e) { d.name = e.target.value; fillKnown(); A.scheduleSave(); } }),
        h('div', { class: 'row' },
          h('input', { class: 'input', type: 'text', maxlength: '40', autocomplete: 'off', value: d.amount, placeholder: t('hhAmountPh'), 'aria-label': t('hhAmount'),
            onkeydown: enter, oninput: function (e) { d.amount = e.target.value; A.scheduleSave(); } }),
          hs.view.aisles ? pickAisle : pickGroup),
        btn('primary block', add, icon('plus'), t('tabAdd'))));
    var shown = hs.grocery.filter(function (x) { return !x.hidden; });
    var left = shown.filter(function (x) { return !x.checked; }), got = shown.filter(function (x) { return x.checked; });
    var again = hs.again.filter(function (r) { return !shown.some(function (x) { return A.norm(x.name) === A.norm(r.name); }); }).sort(byUse).slice(0, 10);
    if (again.length) {
      wrap.appendChild(label(t('hhAgain').toUpperCase()));
      wrap.appendChild(h('div', { class: 'filter', role: 'group', 'aria-label': t('hhAgain') }, again.map(function (r) {
        return h('button', { type: 'button', class: 'pick', 'aria-label': t('hhToGrocery') + ': ' + r.name, onclick: function () { buyAgain(r); } }, '+ ' + r.name);
      })));
    }
    if (!shown.length) wrap.appendChild(h('p', { class: 'hint' }, t('hhGroceryEmpty')));
    else {
      var by = function (aisles, key) {
        var on = hs.view.aisles === aisles;
        return h('button', { type: 'button', class: 'btn ' + (on ? 'primary' : 'secondary'), 'aria-pressed': on ? 'true' : 'false', onclick: function () { hs.view.aisles = aisles; changed(); } }, t(key));
      };
      wrap.appendChild(h('div', { class: 'grid2', role: 'group', 'aria-label': t('hhSortBy') }, by(false, 'hhByGroup'), by(true, 'hhByAisle')));
    }
    var sections = grocerySections(left);
    sections.forEach(function (s) {
      wrap.appendChild(label(s.title.toUpperCase()));
      s.items.forEach(function (x) { wrap.appendChild(groceryRow(x)); });
    });
    if (hs.view.aisles && left.some(function (x) { return !x.aisle; })) wrap.appendChild(h('p', { class: 'hint' }, t('hhAisleHint')));
    if (got.length) {
      wrap.appendChild(label(t('hhChecked')));
      got.forEach(function (x) { wrap.appendChild(groceryRow(x)); });
      wrap.appendChild(btn('secondary block', clearChecked, icon('trash'), t('hhClear')));
    }
    var hid = hs.grocery.filter(function (x) { return x.hidden; }).map(groceryRow);
    var det = folded('groceryhid', t('hhHidden', { n: hid.length }), hid);
    if (det) wrap.appendChild(det);
    if (left.length) wrap.appendChild(btn('secondary block', function () {
      printSheet(t('hhGroceries'), fd(today()), sections.map(function (s) {
        return h('section', null, h('h2', null, s.title), s.items.map(function (x) { return h('div', { class: 'pr' }, h('i', { class: 'bx' }), x.name + (x.amount ? ' · ' + x.amount : '')); }));
      }), 'cols');
    }, icon('printer'), t('hhPrintList')));
    wrap.appendChild(h('div', { class: 'grid2' },
      h('a', { class: 'btn quiet', href: '#/house/groups' }, t('hhGroups')),
      h('a', { class: 'btn quiet', href: '#/house/again' }, t('hhAgainEdit'))));
    return wrap;
  }
  function clearChecked() {
    var gone = [];
    house().grocery = house().grocery.filter(function (x, i) {
      if (!x.checked || x.hidden) return true;
      gone.push({ i: i, x: x });
      return false;
    });
    changed();
    A.showToast(t('hhCleared', { n: gone.length }), function () {
      var l = house().grocery;
      gone.forEach(function (g) { l.splice(Math.min(g.i, l.length), 0, g.x); });
      changed();
    });
  }
  function groupTaken(name, except) {
    return house().groups.some(function (g) { return g.id !== except && A.norm(groupName(g)) === A.norm(name); });
  }
  function screenGroups() {
    var hs = house(), err = h('p', { class: 'err', hidden: true });
    var input = h('input', { class: 'input', id: 'hh-newgroup', type: 'text', maxlength: '40', autocomplete: 'off', placeholder: t('hhGroupNew'), 'aria-label': t('hhGroupNew'),
      onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); add(); } } });
    function add() {
      var name = input.value.replace(/\s+/g, ' ').trim();
      if (!name || groupTaken(name)) { err.textContent = t(name ? 'hhGroupDup' : 'hhErrName'); err.hidden = false; return; }
      hs.groups.splice(Math.max(0, indexIn(hs.groups, 'other')), 0, { id: A.uid(), name: name });   // "Other" stays near the end
      changed();
      focusOn('hh-newgroup');
    }
    var list = h('div', { class: 'card', style: 'padding:0 6px 0 14px' }, hs.groups.map(function (g) {
      var note = h('span', { class: 'saved-note', 'aria-live': 'polite' });
      return h('div', { class: 'p-row' },
        h('div', { class: 'body' }, h('input', { class: 'input', type: 'text', maxlength: '40', autocomplete: 'off', value: groupName(g), 'aria-label': t('hhGroup') + ': ' + groupName(g),
          oninput: function (e) {
            var v = e.target.value.replace(/\s+/g, ' ').trim(), dup = groupTaken(v, g.id);
            note.className = dup ? 'err' : 'saved-note';
            note.textContent = dup ? t('hhGroupDup') : v ? t('saved') : '';
            if (!v || dup) return;
            g.name = v === t('hhg_' + g.id) ? '' : v;
            A.scheduleSave();
          } }), note),
        g.id === 'other' ? null : h('button', { type: 'button', class: 'rm', 'aria-label': t('hhGroupRemove', { name: groupName(g) }), onclick: function () { removeGroup(g); } }, icon('trash')));
    }));
    return h('div', { class: 'screen' }, A.header(t('hhGroupsTitle'), '#/house/grocery'),
      card(h('div', { class: 'row' }, input, h('button', { type: 'button', class: 'btn primary', style: 'flex:none', onclick: add }, t('tabAdd'))), err),
      list, h('p', { class: 'hint' }, t('hhGroupNote', { other: groupName(groupById('other')) })));
  }
  function removeGroup(g) {
    var hs = house(), i = indexIn(hs.groups, g.id), moved = [];
    if (i < 0) return;
    hs.groups.splice(i, 1);
    hs.grocery.concat(hs.needs, hs.again).forEach(function (x) { if (x.groupId === g.id) { x.groupId = 'other'; moved.push(x.id); } });
    changed();
    A.showToast(t('hhGroupRemoved', { name: groupName(g) }), function () {
      var s = house();
      s.groups.splice(Math.min(i, s.groups.length), 0, g);
      s.grocery.concat(s.needs, s.again).forEach(function (x) { if (moved.indexOf(x.id) >= 0 && x.groupId === 'other') x.groupId = g.id; });
      changed();
    });
  }

  /* ---------- Add and Edit ---------- */
  function blank(kind) {
    var x = { name: '' };
    if (kind === 'grocery') { x.amount = ''; x.aisle = ''; x.groupId = 'other'; return x; }
    x.date = today();
    if (kind === 'chore') { x.every = { n: 1, unit: 'weeks' }; x.personId = null; }
    if (kind === 'need') { x.every = { n: 1, unit: 'months' }; x.cost = null; x.note = ''; x.groupId = 'other'; }
    if (kind === 'event') { x.time = ''; x.note = ''; }
    return x;
  }
  function everyPicker(kind, x, onChange) {
    var box = h('div', { class: 'field' });
    var opts = kind === 'chore' ? ['Once', 'Daily', 'Weekly', 'Monthly'] : ['Daily', 'Weekly', 'Monthly', 'Few', 'Yearly'];
    var val = { Once: null, Daily: ['days', 1], Weekly: ['weeks', 1], Monthly: ['months', 1], Few: ['months', 3], Yearly: ['years', 1] };
    function current() {
      if (!x.every) return 'Once';
      if (x.every.n > 1) return x.every.unit === 'months' ? 'Few' : '';
      return { days: 'Daily', weeks: 'Weekly', months: 'Monthly', years: 'Yearly' }[x.every.unit];
    }
    function draw() {
      box.innerHTML = '';
      box.appendChild(h('span', null, t('hhHowOften')));
      box.appendChild(h('div', { class: 'chips', role: 'group', 'aria-label': t('hhHowOften') }, opts.map(function (k) {
        var on = current() === k;
        return h('button', { type: 'button', class: 'pick' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false',
          onclick: function () { x.every = val[k] ? { n: val[k][1], unit: val[k][0] } : null; draw(); onChange(); } }, t('hh' + k));
      })));
      if (current() === 'Few') {
        box.appendChild(h('label', { class: 'field' }, t('hhEveryN'), h('select', { class: 'input', onchange: function (e) { x.every = { n: +e.target.value, unit: 'months' }; onChange(); } },
          [2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(function (n) { var o = h('option', { value: String(n) }, String(n)); if (x.every.n === n) o.selected = true; return o; }))));
      }
    }
    draw();
    return box;
  }
  function fields(kind, x, onChange, editing) {
    function text(key, prop, attrs) {
      var a = { class: 'input', type: 'text', autocomplete: 'off', value: x[prop] || '', oninput: function (e) { x[prop] = e.target.value; onChange(prop); } };
      Object.keys(attrs || {}).forEach(function (k) { a[k] = attrs[k]; });
      return h('label', { class: 'field' }, t(key), h(prop === 'note' ? 'textarea' : 'input', a));
    }
    var out = [text('hhName', 'name', { id: 'hh-name', maxlength: '120', placeholder: t('hhPh' + CAP[kind]), 'aria-invalid': errs.name ? 'true' : null }),
      errs.name ? h('p', { class: 'err', role: 'alert' }, t('hhErrName')) : null];
    function date(key) {
      return [text(key, 'date', { id: 'hh-date', type: 'date', min: '1900-01-01', max: '2200-12-31', 'aria-invalid': errs.date ? 'true' : null }),
        errs.date ? h('p', { class: 'err', role: 'alert' }, t('errDate')) : null];
    }
    if (kind === 'chore') out.push(A.personPicker(x, onChange, 'hhWho'), everyPicker(kind, x, onChange), date(editing ? 'hhNextDate' : 'hhStart'));
    if (kind === 'need') {
      out.push(everyPicker(kind, x, onChange), date('hhNextDue'),
        h('label', { class: 'field' }, t('hhCost'), h('input', { class: 'input', type: 'text', inputmode: 'decimal', autocomplete: 'off', maxlength: '12',
          value: x.cost === null || x.cost === undefined ? '' : String(x.cost), oninput: function (e) { x.cost = A.parseCost(e.target.value); onChange('cost'); } })),
        text('hhNote', 'note', { type: null, maxlength: '2000' }),
        h('label', { class: 'field' }, t('hhGroceryGroup'), groupSelect(x.groupId, function (v) { x.groupId = v; onChange('groupId'); })));
    }
    if (kind === 'event') out.push(date('hhDate'), text('hhTime', 'time', { type: 'time' }), text('hhNote', 'note', { type: null, maxlength: '2000' }));
    if (kind === 'grocery') out.push(text('hhAmount', 'amount', { maxlength: '40', placeholder: t('hhAmountPh') }), text('hhAisleOpt', 'aisle', { maxlength: '20', placeholder: t('hhAislePh') }),
      h('label', { class: 'field' }, t('hhGroup'), groupSelect(x.groupId, function (v) { x.groupId = v; onChange('groupId'); })));
    return out;
  }
  function screenAdd(kind, date) {
    if (!LISTS[kind] || kind === 'grocery') return screenHome();
    var drafts = house().drafts;
    // What is typed is kept even if the app is closed before Save.
    var x = drafts[kind] || (drafts[kind] = blank(kind));
    if (date && D.isValid(date) && A.ui.houseDate !== date) { x.date = date; }
    A.ui.houseDate = date || null;
    if (!x.name && !date && x.date < today()) x.date = today();   // an old, empty form starts on today again
    function save() {
      errs = { name: !x.name.trim(), date: !D.isValid(x.date) };
      if (errs.name || errs.date) { A.render(); focusOn(errs.name ? 'hh-name' : 'hh-date'); return; }
      errs = {};
      x.id = A.uid(); x.name = x.name.trim(); x.hidden = false;
      if (kind !== 'event') { x.anchorDay = D.parse(x.date).d; x.doneOn = null; }
      if (kind === 'chore') x.finished = false;
      house()[LISTS[kind]].push(x);
      leave();
      A.showToast(t('added') + ' ' + x.name);
    }
    function leave() { delete drafts[kind]; errs = {}; A.ui.houseDate = null; A.scheduleSave(); location.hash = backTo; }
    return h('div', { class: 'screen' }, A.header(t('hhAdd' + CAP[kind]), backTo),
      h('div', { class: 'card hh-form' }, fields(kind, x, function () { A.scheduleSave(); })),
      btn('primary block', save, t('save')),
      btn('quiet block', leave, t('cancel')));
  }
  function screenEdit(kind, id) {
    var x = LISTS[kind] ? find(kind, id) : null;
    if (!x) return h('div', { class: 'screen' }, A.header('', backTo), h('p', null, t('hhNotFound')));
    var copy = A.clone(x), note = h('div', { class: 'saved-note', 'aria-live': 'polite' }), bad = h('p', { class: 'err', hidden: true });
    errs = {};
    function onChange(prop) {
      var okName = !!copy.name.trim(), okDate = kind === 'grocery' || D.isValid(copy.date);
      bad.hidden = okName && okDate;
      bad.textContent = !okName ? t('hhErrName') : !okDate ? t('errDate') : '';
      var date = x.date;
      Object.keys(copy).forEach(function (k) {
        if ((k === 'name' && !okName) || (k === 'date' && !okDate)) return;   // an empty name or date is never saved
        x[k] = k === 'name' ? copy.name.trim() : A.clone(copy[k]);
      });
      if (kind !== 'grocery' && kind !== 'event' && x.date !== date) copy.anchorDay = x.anchorDay = D.parse(x.date).d;
      if (kind === 'grocery' && (prop === 'aisle' || prop === 'groupId')) learn(x);   // remembered for next time
      if (x.every && x.finished) copy.finished = x.finished = false;
      note.textContent = t('saved');
      A.scheduleSave();
    }
    var wrap = h('div', { class: 'screen' }, A.header(t('hhEdit' + CAP[kind]), backTo),
      h('p', { class: 'hint' }, t('savedAuto')),
      h('div', { class: 'card hh-form' }, fields(kind, copy, onChange, true)), bad, note);
    if (x.doneOn) wrap.appendChild(h('p', { class: 'hint' }, t('hhLastDone', { date: fd(x.doneOn) })));
    if ((kind === 'chore' || kind === 'need') && !x.finished && !x.hidden) wrap.appendChild(btn('primary block', function () { markDone(kind, x); location.hash = backTo; }, icon('check'), t(kind === 'need' ? 'hhDoneBought' : 'done')));
    if (kind === 'need') wrap.appendChild(btn('secondary block', function () { needToGrocery(x); }, icon('cart'), t('hhToGrocery')));
    wrap.appendChild(h('div', { class: 'grid2' },
      btn('secondary', function () { toggleHidden(kind, x); }, t(x.hidden ? 'hhShow' : 'hhHide')),
      btn('danger-quiet', function () { remove(kind, x); }, icon('trash'), t('delete'))));
    wrap.appendChild(h('p', { class: 'hint' }, t('hhHideHelp')));
    return wrap;
  }

  /* ---------- Calendar: day, week, month ---------- */
  // Everything between two days, as { 'YYYY-MM-DD': [ { kind, x } ] }. Renewals are included.
  function byDay(from, to) {
    var map = {};
    function put(d, e) { (map[d] = map[d] || []).push(e); }
    S().items.forEach(function (it) {
      if (A.isIgnored(it)) return;
      H.datesBetween(it, from, to).forEach(function (d) { if (d === it.date || d >= today()) put(d, { kind: 'renewal', x: it }); });
    });
    due().forEach(function (e) {
      // A late repeat shows once on its own day, not on every day since.
      H.datesBetween(e.x, from, to).forEach(function (d) { if (d === e.x.date || d >= today()) put(d, e); });
    });
    Object.keys(map).forEach(function (d) {
      map[d].sort(function (a, b) { return (a.x.time || '') < (b.x.time || '') ? -1 : (a.x.time || '') > (b.x.time || '') ? 1 : 0; });
    });
    return map;
  }
  function dayRow(e, d) {
    if (e.kind !== 'renewal') return row(e.kind, e.x, { date: d });
    var ty = A.typeById(e.x.typeId);
    return h('div', { class: 'item hh-row' }, h('span', { class: 'type-icon hh-ic' }, icon(ty ? ty.icon : 'calendar')),
      h('a', { class: 'body', href: '#/item/' + encodeURIComponent(e.x.id) }, h('div', { class: 'title' }, e.x.title), h('div', { class: 'line' }, t('hhRenewal'))));
  }
  function screenCalendar() {
    if (!calDate) calDate = today();
    var wrap = h('div', { class: 'screen' }, A.header(t('hhCalendar'), '#/house'));
    function set(mode, date) { calMode = mode; calDate = date; A.render(); }
    wrap.appendChild(h('div', { class: 'hh-modes', role: 'group', 'aria-label': t('hhCalendar') }, [['day', 'hhDay'], ['week', 'hhWeek'], ['month', 'hhMonth']].map(function (m) {
      return h('button', { type: 'button', class: 'btn ' + (calMode === m[0] ? 'primary' : 'secondary'), 'aria-pressed': calMode === m[0] ? 'true' : 'false', onclick: function () { set(m[0], calDate); } }, t(m[1]));
    })));
    var days = calMode === 'day' ? [calDate] : calMode === 'week' ? H.weekDays(calDate) : H.monthDays(calDate);
    var map = byDay(days[0], days[days.length - 1]);
    function move(n) { set(calMode, calMode === 'month' ? D.addMonths(calDate, n) : D.addDays(calDate, calMode === 'week' ? n * 7 : n)); }
    function monthName() {
      var p = D.parse(calDate);
      return new Intl.DateTimeFormat(A.L() === 'es' ? 'es-US' : 'en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }).format(new Date(Date.UTC(p.y, p.m - 1, 1)));
    }
    var title = calMode === 'month' ? monthName() : calMode === 'week' ? shortDay(days[0]) + ' – ' + shortDay(days[6]) : fd(calDate, 'long');
    wrap.appendChild(h('div', { class: 'hh-nav' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('hhPrev'), onclick: function () { move(-1); } }, icon('back')),
      h('h2', { 'aria-live': 'polite' }, title),
      h('button', { type: 'button', class: 'icon-btn hh-fwd', 'aria-label': t('hhNext'), onclick: function () { move(1); } }, icon('back'))));
    if (calDate !== today()) wrap.appendChild(btn('secondary', function () { set(calMode, today()); }, t('hhGoToday')));

    if (calMode === 'month') {
      var grid = h('div', { class: 'hh-month' });
      H.weekDays(today()).forEach(function (d) { grid.appendChild(h('div', { class: 'wd', 'aria-hidden': 'true' }, weekdayName(d, 'narrow'))); });
      var month = D.parse(calDate).m;
      days.forEach(function (d) {
        var p = D.parse(d), list = map[d] || [], kinds = [];
        list.forEach(function (e) { if (kinds.indexOf(e.kind) < 0) kinds.push(e.kind); });
        grid.appendChild(h('button', { type: 'button', class: 'dy' + (p.m !== month ? ' out' : '') + (d === today() ? ' now' : '') + (d === calDate ? ' sel' : ''),
          'aria-pressed': d === calDate ? 'true' : 'false', 'aria-label': fd(d, 'long') + (list.length ? ', ' + t('hhItems', { n: list.length }) : ''),
          onclick: function () { set('month', d); } },
          h('span', { class: 'n' }, String(p.d)), h('span', { class: 'ds' }, kinds.map(function (k) { return h('i', { class: 'k-' + k }); }))));
      });
      wrap.appendChild(grid);
      wrap.appendChild(h('div', { class: 'hh-legend' }, ['chore', 'need', 'event', 'renewal'].map(function (k) { return h('span', null, h('i', { class: 'k-' + k }), t(k === 'renewal' ? 'hhRenewal' : 'hh' + CAP[k])); })));
      wrap.appendChild(h('div', { class: 'section-label' }, fd(calDate, 'long').toUpperCase()));
    }
    if (calMode === 'week') {
      days.forEach(function (d) {
        wrap.appendChild(h('button', { type: 'button', class: 'hh-dayhead' + (d === today() ? ' now' : ''), 'aria-label': fd(d, 'long') + '. ' + t('hhAddOnDay', { date: fd(d) }), onclick: function () { set('day', d); } },
          h('span', null, fd(d, 'long') + (d === today() ? ' · ' + t('hhGoToday') : '')), icon('plus')));
        (map[d] || []).forEach(function (e) { wrap.appendChild(dayRow(e, d)); });
      });
    } else {
      var list = map[calDate] || [];
      if (!list.length) wrap.appendChild(h('p', { class: 'hint' }, t('hhDayNone')));
      list.forEach(function (e) { wrap.appendChild(dayRow(e, calDate)); });
      wrap.appendChild(label(t('hhAddOn')));
      wrap.appendChild(h('div', { class: 'hh-add3' }, ['chore', 'need', 'event'].map(function (k) { return addButton(k, '#/house/add/' + k + '/' + calDate); })));
    }
    var hid = house().events.filter(function (x) { return x.hidden; }).map(function (x) { return row('event', x); });
    var det = folded('eventhid', t('hhHidden', { n: hid.length }), hid);
    if (det) wrap.appendChild(det);
    return wrap;
  }
  function intl(d, opts) {
    var p = D.parse(d); opts.timeZone = 'UTC';
    return new Intl.DateTimeFormat(A.L() === 'es' ? 'es-US' : 'en-US', opts).format(new Date(Date.UTC(p.y, p.m - 1, p.d)));
  }
  function weekdayName(d, style) { return intl(d, { weekday: style }); }
  function shortDay(d) { return intl(d, { month: 'short', day: 'numeric' }); }

  /* ---------- Weekly chore chart ---------- */
  function mover(title, back, fwd) {
    return h('div', { class: 'hh-nav' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': t('hhPrev'), onclick: back }, icon('back')),
      h('h2', { 'aria-live': 'polite' }, title),
      h('button', { type: 'button', class: 'icon-btn hh-fwd', 'aria-label': t('hhNext'), onclick: fwd }, icon('back')));
  }
  // One table for the screen and for paper: a row per chore, a column per day, grouped by who does it.
  function chartTable(days) {
    var hs = house(), body = h('tbody'), any = false;
    var who = S().people.concat({ id: null, name: t('hhAnyone') });
    who.forEach(function (p) {
      var rows = [];
      hs.chores.forEach(function (c) {
        if (c.hidden || (A.personById(c.personId) ? c.personId : null) !== p.id) return;
        var week = H.weekOf(c, hs.log, days, today());
        if (!week.some(Boolean)) return;
        rows.push(h('tr', null, h('th', { scope: 'row' }, c.name), week.map(function (w, i) {
          return h('td', { class: days[i] === today() ? 'now' : null }, w ? h('span', { class: 'mk ' + w, role: 'img', 'aria-label': t({ done: 'done', late: 'hhBadgeLate', todo: 'hhTodo' }[w]) },
            w === 'done' ? '✓' : w === 'late' ? '!' : '') : null);
        })));
      });
      if (!rows.length) return;
      any = true;
      body.appendChild(h('tr', { class: 'who' }, h('th', { colspan: '8', scope: 'rowgroup' }, p.name)));
      rows.forEach(function (r) { body.appendChild(r); });
    });
    if (!any) return null;
    return h('table', { class: 'hh-chart' }, h('thead', null, h('tr', null, h('td'), days.map(function (d) {
      return h('th', { scope: 'col', class: d === today() ? 'now' : null, 'aria-label': fd(d, 'long') }, h('span', null, weekdayName(d, 'narrow').toUpperCase()), h('span', { class: 'n' }, String(D.parse(d).d)));
    }))), body);
  }
  function screenChart() {
    if (!chartDate) chartDate = today();
    var days = H.weekDays(chartDate), title = shortDay(days[0]) + ' – ' + shortDay(days[6]), table = chartTable(days);
    function go(d) { chartDate = d; A.render(); }
    var wrap = h('div', { class: 'screen' }, A.header(t('hhChart'), '#/house/chores'),
      mover(title, function () { go(D.addDays(chartDate, -7)); }, function () { go(D.addDays(chartDate, 7)); }));
    if (days.indexOf(today()) < 0) wrap.appendChild(btn('secondary', function () { go(today()); }, t('hhGoToday')));
    if (!table) { wrap.appendChild(h('p', { class: 'hint' }, t('hhChartNone'))); return wrap; }
    wrap.appendChild(h('div', { class: 'card', style: 'padding:8px' }, table));
    wrap.appendChild(h('div', { class: 'hh-legend' }, [['done', '✓', 'done'], ['todo', '', 'hhTodo'], ['late', '!', 'hhLateWord']].map(function (k) {
      return h('span', null, h('span', { class: 'mk ' + k[0], 'aria-hidden': 'true' }, k[1]), t(k[2]));
    })));
    wrap.appendChild(btn('secondary block', function () { printSheet(t('hhChart'), title, chartTable(days)); }, icon('printer'), t('hhPrintChart')));
    return wrap;
  }

  /* ---------- Money for the month ---------- */
  function screenMoney() {
    if (!moneyDate) moneyDate = today();
    var m = H.monthMoney(house().needs, house().log, moneyDate, today());
    function go(d) { moneyDate = d; A.render(); }
    function cash(n) { return I.money(n, A.L()); }
    function list(key, rows, total) {
      if (!rows.length) return null;
      return h('div', { class: 'card', style: 'padding:4px 14px' }, h('div', { class: 'kv' }, h('b', null, t(key)), h('span', null, cash(total))), rows.map(function (r) {
        return h('div', { class: 'kv' }, h('span', null, r.name, h('div', { class: 'line hint' }, r.dates.length > 1 ? r.dates.length + ' × ' + cash(r.cost) : shortDay(r.dates[0]))),
          h('span', null, cash(Math.round(r.cost * 100) * r.dates.length / 100)));
      }));
    }
    var wrap = h('div', { class: 'screen' }, A.header(t('hhMoney'), '#/house/needs'),
      mover(intl(moneyDate, { month: 'long', year: 'numeric' }), function () { go(D.addMonths(moneyDate, -1)); }, function () { go(D.addMonths(moneyDate, 1)); }),
      h('div', { class: 'card total' }, h('div', { class: 'hint' }, t('hhMoneyTotal')), h('div', { class: 'big' }, cash(m.total)),
        h('div', { class: 'hint' }, t('hhMoneySplit', { paid: cash(m.paidTotal), due: cash(m.dueTotal) }))),
      list('hhMoneyDue', m.due, m.dueTotal), list('hhMoneyPaid', m.paid, m.paidTotal));
    if (!m.total) wrap.appendChild(h('p', { class: 'hint' }, t('hhMoneyNone')));
    wrap.appendChild(h('p', { class: 'hint' }, t('hhMoneyNote')));
    return wrap;
  }

  /* ---------- Print: a plain black-on-white page, shown only on paper ---------- */
  function printSheet(title, sub, body, cls) {
    function clear() {
      var old = document.getElementById('hh-print');
      if (old) old.remove();
      document.body.classList.remove('hh-printing');
    }
    clear();
    document.body.appendChild(h('div', { id: 'hh-print' }, h('h1', null, title), h('p', null, sub), h('div', { class: cls || null }, body)));
    document.body.classList.add('hh-printing');
    window.addEventListener('afterprint', clear, { once: true });
    window.print();
  }

  /* ---------- Reminders: the calendar file ---------- */
  function calendarFile() {
    var r = house().remind;
    var items = due().map(function (e) {
      var who = e.kind === 'chore' && A.personById(e.x.personId);
      return { id: e.x.id, date: e.x.date, every: e.x.every || null, anchorDay: e.x.anchorDay,
        title: (e.x.time ? timeText(e.x.time) + ' ' : '') + e.x.name + (who ? ' (' + who.name + ')' : ''),
        // A late one-time chore still goes in, on today's date.
        warnings: [{ n: 1, unit: 'days', on: r.before }, { n: 0, unit: 'days', on: r.morning }], late: e.kind !== 'event' && !e.x.every && e.x.date < today() };
    });
    items.forEach(function (x) { if (x.late) x.date = today(); });
    return window.FMRCalendar.build(items, { today: today(), now: new Date(), repeatRule: true, description: t('hhIcsDesc'),
      summary: function (x) { return x.title; }, alarmText: function (x) { return x.title; } });
  }
  function screenRemind() {
    var r = house().remind;
    function check(key, prop) {
      return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: r[prop], onchange: function (e) { r[prop] = e.target.checked; changed(); } }), t(key));
    }
    var ready = r.before || r.morning;
    return h('div', { class: 'screen' }, A.header(t('hhReminders'), '#/house'),
      card(h('div', { style: 'font-weight:800' }, t(r.on ? 'hhRemOn' : 'hhRemOff')),
        btn((r.on ? 'secondary' : 'primary') + ' block', function () { r.on = !r.on; changed(); }, t(r.on ? 'hhRemTurnOff' : 'hhRemTurnOn')),
        r.on ? check('hhRemBefore', 'before') : null, r.on ? check('hhRemMorning', 'morning') : null,
        r.on ? null : h('p', { class: 'hint' }, t('hhRemOffNote'))),
      r.on ? card(h('p', { class: 'small', style: 'margin:0' }, t('hhRemHow')),
        ready ? btn('primary block', function () {
          var f = calendarFile();
          if (!f.count) { A.showToast(t('hhRemNone')); return; }
          A.downloadBlob(new Blob([f.text], { type: 'text/calendar;charset=utf-8' }), 'household.ics');
          A.showToast(t('hhRemReady'));
        }, icon('download'), t('hhRemButton')) : h('p', { class: 'warn-note' }, t('hhRemPick')),
        h('p', { class: 'hint' }, t('hhRemHonest'))) : null,
      h('p', { class: 'hint' }, t('hhRemAgain')));
  }

  /* ---------- Used by app.js ---------- */
  function screen(parts) {
    var p = parts[1];
    if (p !== 'add' && p !== 'edit') { backTo = location.hash || '#/house'; errs = {}; }
    if (p === 'chores') return screenList('chore');
    if (p === 'needs') return screenList('need');
    if (p === 'grocery') return screenGrocery();
    if (p === 'groups') return screenGroups();
    if (p === 'again') return screenAgain();
    if (p === 'chart') return screenChart();
    if (p === 'money') return screenMoney();
    if (p === 'calendar') return screenCalendar();
    if (p === 'remind') return screenRemind();
    if (p === 'add') return screenAdd(parts[2], parts[3]);
    if (p === 'edit') return screenEdit(parts[2], parts[3]);
    return screenHome();
  }
  function count(hs) { return hs.chores.length + hs.needs.length + hs.events.length + hs.grocery.length; }
  // Removing a person clears them from chores; the returned function undoes that.
  function personRemoved(id) {
    var touched = [];
    house().chores.forEach(function (c) { if (c.personId === id) { c.personId = null; touched.push(c.id); } });
    Object.keys(house().drafts).forEach(function (k) { if (house().drafts[k].personId === id) house().drafts[k].personId = null; });
    return function () { house().chores.forEach(function (c) { if (touched.indexOf(c.id) >= 0 && !c.personId) c.personId = id; }); };
  }
  return { screen: screen, count: count, personRemoved: personRemoved, calendarFile: calendarFile };
};
