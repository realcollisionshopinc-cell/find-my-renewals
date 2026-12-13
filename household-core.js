/* Household - date logic and data checking. No screen code here, so it can be tested on its own.
   Uses the same calendar-date math as Renewals (dates.js). */
(function (root) {
  'use strict';
  var D = root.FMRDates;
  var GROUP_KEYS = ['food', 'cleaning', 'bathroom', 'other'];

  function empty() {
    return {
      chores: [], needs: [], events: [], grocery: [],
      // Built-in groups have no name of their own, so they follow the app language until renamed.
      groups: GROUP_KEYS.map(function (k) { return { id: k, name: '' }; }),
      remind: { on: true, before: true, morning: true },
      view: { aisles: false },   // grocery list by store aisle instead of by group
      again: [],                 // things bought before: { id, name, groupId, aisle, n }
      log: [],                   // what was checked off: { id, ref, kind, name, due, on, cost }
      drafts: {}
    };
  }

  // The next date after this one is done: one step on, and always after today.
  function nextAfterDone(x, today) {
    var d = D.nextDate(x.date, x.every, x.anchorDay), guard = 0;
    while (d && d <= today && guard++ < 40000) d = D.nextDate(d, x.every, x.anchorDay);
    return d;
  }

  // Every date this falls on between two days, both included.
  function datesBetween(x, from, to) {
    var out = [], d = x.date, guard = 0;
    var step = x.every && x.every.unit === 'days' ? x.every.n : x.every && x.every.unit === 'weeks' ? x.every.n * 7 : 0;
    if (step && d < from) d = D.addDays(d, Math.ceil(D.daysBetween(d, from) / step) * step);
    while (d && d <= to && guard++ < 5000) {
      if (d >= from) out.push(d);
      d = D.nextDate(d, x.every, x.anchorDay);
    }
    return out;
  }

  // 'late' | 'today' | 'soon' (next 7 days) | 'later'
  function when(date, today) {
    var n = D.daysBetween(today, date);
    return n < 0 ? 'late' : n === 0 ? 'today' : n <= 7 ? 'soon' : 'later';
  }

  function weekday(s) { var p = D.parse(s); return new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay(); }
  function weekDays(s) {
    var start = D.addDays(s, -weekday(s)), out = [];
    for (var i = 0; i < 7; i++) out.push(D.addDays(start, i));
    return out;
  }
  // Whole weeks (Sunday first) that cover the month.
  function monthDays(s) {
    var p = D.parse(s);
    var first = D.fmt({ y: p.y, m: p.m, d: 1 }), last = D.fmt({ y: p.y, m: p.m, d: D.daysInMonth(p.y, p.m) });
    var d = D.addDays(first, -weekday(first)), end = D.addDays(last, 6 - weekday(last)), out = [];
    while (d <= end) { out.push(d); d = D.addDays(d, 1); }
    return out;
  }

  // Keeps the log from growing forever: about two years, at most 4000 entries.
  function trimLog(log, today) {
    var from = D.addDays(today, -750);
    return log.filter(function (e) { return e.on >= from; }).slice(-4000);
  }

  // One week of one chore: for each day '' | 'done' | 'late' | 'todo'.
  function weekOf(chore, log, days, today) {
    var due = chore.finished ? [] : datesBetween(chore, days[0], days[days.length - 1]);
    return days.map(function (d) {
      if (log.some(function (e) { return e.ref === chore.id && e.on === d; })) return 'done';
      if (due.indexOf(d) < 0) return '';
      return d >= today ? 'todo' : d === chore.date ? 'late' : '';
    });
  }

  // Money for one month. paid: checked off in that month. due: still to pay in it.
  // This month also counts late ones from earlier months, because they still have to be paid.
  function monthMoney(needs, log, month, today) {
    var p = D.parse(month), from = D.fmt({ y: p.y, m: p.m, d: 1 }), to = D.fmt({ y: p.y, m: p.m, d: D.daysInMonth(p.y, p.m) });
    var out = { paid: [], due: [], paidTotal: 0, dueTotal: 0 };
    function put(list, key, name, cost, date) {
      if (!cost) return;
      var row = null;
      out[list].forEach(function (r) { if (r.key === key && r.cost === cost) row = r; });
      if (!row) { row = { key: key, name: name, cost: cost, dates: [] }; out[list].push(row); }
      row.name = name;
      row.dates.push(date);
      out[list + 'Total'] += Math.round(cost * 100);   // counted in cents, so nothing is lost to rounding
    }
    log.forEach(function (e) { if (e.kind === 'need' && e.on >= from && e.on <= to) put('paid', e.ref, e.name, e.cost, e.on); });
    needs.forEach(function (x) {
      if (x.hidden) return;
      if (x.date < from && today >= from && today <= to) put('due', x.id, x.name, x.cost, x.date);
      datesBetween(x, from, to).forEach(function (d) { if (d === x.date || d >= today) put('due', x.id, x.name, x.cost, d); });
    });
    out.total = (out.paidTotal + out.dueTotal) / 100;
    out.paidTotal /= 100; out.dueTotal /= 100;
    return out;
  }

  // Aisles in walking order: 2 before 10, names after numbers.
  function aisleOrder(a, b) { return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }); }

  /* Everything from a backup file is checked here before it is used.
     c: { uid(), peopleIds[], every(), cost() } */
  function clean(raw, c) {
    var out = empty(), ids = {};
    if (!raw || typeof raw !== 'object') return out;
    function str(v, max) { return typeof v === 'string' ? v.slice(0, max) : ''; }
    function list(v, max) { return Array.isArray(v) ? v.slice(0, max).filter(function (x) { return x && typeof x === 'object'; }) : []; }
    function id(v) {
      var r = typeof v === 'string' && /^[\w-]{1,64}$/.test(v) && !Object.prototype.hasOwnProperty.call(ids, v) ? v : c.uid();
      ids[r] = 1;
      return r;
    }
    function ok(d) { return typeof d === 'string' && D.isValid(d); }
    function anchor(x) { var a = parseInt(x.anchorDay, 10); return a >= 1 && a <= 31 ? a : D.parse(x.date).d; }

    var groups = [], seen = {};
    list(raw.groups, 60).forEach(function (g) {
      if (typeof g.id !== 'string' || !/^[\w-]{1,64}$/.test(g.id) || Object.prototype.hasOwnProperty.call(seen, g.id)) return;
      var name = str(g.name, 40).trim();
      if (!name && GROUP_KEYS.indexOf(g.id) < 0) return;
      seen[g.id] = 1;
      groups.push({ id: g.id, name: name });
    });
    if (groups.length) {
      if (!seen.other) groups.push({ id: 'other', name: '' });   // "Other" is always there
      out.groups = groups;
    }
    function group(v) { return out.groups.some(function (g) { return g.id === v; }) ? v : 'other'; }

    list(raw.chores, 2000).forEach(function (x) {
      var name = str(x.name, 120).trim();
      if (!name || !ok(x.date)) return;
      var every = c.every(x.every);
      out.chores.push({ id: id(x.id), name: name, date: x.date, anchorDay: anchor(x), every: every,
        personId: c.peopleIds.indexOf(x.personId) >= 0 ? x.personId : null,
        doneOn: ok(x.doneOn) ? x.doneOn : null, finished: !every && x.finished === true, hidden: x.hidden === true });
    });
    list(raw.needs, 2000).forEach(function (x) {
      var name = str(x.name, 120).trim(), every = c.every(x.every);
      if (!name || !ok(x.date)) return;
      out.needs.push({ id: id(x.id), name: name, date: x.date, anchorDay: anchor(x), every: every || { n: 1, unit: 'months' },
        cost: c.cost(x.cost), note: str(x.note, 2000), groupId: group(x.groupId), doneOn: ok(x.doneOn) ? x.doneOn : null, hidden: x.hidden === true });
    });
    list(raw.events, 5000).forEach(function (x) {
      var name = str(x.name, 120).trim();
      if (!name || !ok(x.date)) return;
      out.events.push({ id: id(x.id), name: name, date: x.date, time: /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time) ? x.time : '',
        note: str(x.note, 2000), hidden: x.hidden === true });
    });
    list(raw.grocery, 5000).forEach(function (x) {
      var name = str(x.name, 120).trim();
      if (!name) return;
      out.grocery.push({ id: id(x.id), name: name, amount: str(x.amount, 40), aisle: str(x.aisle, 20).trim(), groupId: group(x.groupId), checked: x.checked === true, hidden: x.hidden === true });
    });
    var known = {};
    list(raw.again, 300).forEach(function (x) {
      var name = str(x.name, 120).trim(), k = '=' + name.toLowerCase(), n = parseInt(x.n, 10);
      if (!name || known[k]) return;
      known[k] = 1;
      out.again.push({ id: id(x.id), name: name, groupId: group(x.groupId), aisle: str(x.aisle, 20).trim(), n: n >= 1 && n <= 1e6 ? n : 1 });
    });
    list(raw.log, 4000).forEach(function (e) {
      if (!ok(e.due) || !ok(e.on) || (e.kind !== 'chore' && e.kind !== 'need')) return;
      out.log.push({ id: id(e.id), ref: str(e.ref, 64), kind: e.kind, name: str(e.name, 120), due: e.due, on: e.on, cost: c.cost(e.cost) });
    });
    if (raw.view && typeof raw.view === 'object') out.view.aisles = raw.view.aisles === true;
    var r = raw.remind;
    if (r && typeof r === 'object') out.remind = { on: r.on !== false, before: r.before !== false, morning: r.morning !== false };
    return out;
  }

  // Fills in anything missing in saved data from this device.
  function ensure(h) {
    var base = empty();
    if (!h || typeof h !== 'object') return base;
    Object.keys(base).forEach(function (k) {
      if (Array.isArray(base[k]) ? !Array.isArray(h[k]) : !h[k] || typeof h[k] !== 'object') h[k] = base[k];
    });
    return h;
  }

  root.FMRHouseCore = { empty: empty, ensure: ensure, clean: clean, nextAfterDone: nextAfterDone, datesBetween: datesBetween,
    when: when, weekday: weekday, weekDays: weekDays, monthDays: monthDays, GROUP_KEYS: GROUP_KEYS,
    trimLog: trimLog, weekOf: weekOf, monthMoney: monthMoney, aisleOrder: aisleOrder };
})(typeof window !== 'undefined' ? window : this);
