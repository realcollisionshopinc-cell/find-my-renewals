/* Find My Renewals - date math.
   Every date is a plain calendar date stored as "YYYY-MM-DD".
   We never let the browser parse those strings (it would treat them as UTC
   midnight and can shift them a day). "Today" always comes from the phone's
   local clock. Day counts are done on pure calendar numbers, so time zones
   and daylight-saving changes cannot change the result. */
(function (root) {
  'use strict';

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }

  function daysInMonth(y, m) { // m is 1-12
    return [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  }

  function parse(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }

  function fmt(p) { return p.y + '-' + pad(p.m) + '-' + pad(p.d); }

  function isValid(s) { return parse(s) !== null; }

  // Local calendar date of a JS Date (defaults to now) - not UTC.
  function localDate(dt) {
    dt = dt || new Date();
    return fmt({ y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate() });
  }

  function dayNumber(s) {
    var p = parse(s);
    return Math.round(Date.UTC(p.y, p.m - 1, p.d) / 86400000);
  }

  // Whole calendar days from a to b (positive when b is later).
  function daysBetween(a, b) { return dayNumber(b) - dayNumber(a); }

  function addDays(s, n) {
    var t = new Date((dayNumber(s) + n) * 86400000);
    return fmt({ y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() });
  }

  // Add months, keeping the "anchor" day of the month when it exists.
  // Jan 31 + 1 month = Feb 28 (or 29), and with anchor 31 the next step
  // goes back to Mar 31 instead of drifting to Mar 28.
  function addMonths(s, n, anchorDay) {
    var p = parse(s);
    var want = anchorDay || p.d;
    var total = p.y * 12 + (p.m - 1) + n;
    var y = Math.floor(total / 12), m = (total % 12) + 1;
    return fmt({ y: y, m: m, d: Math.min(want, daysInMonth(y, m)) });
  }

  // unit: 'days' | 'weeks' | 'months' | 'years'
  function add(s, n, unit, anchorDay) {
    n = Number(n) || 0;
    if (unit === 'days') return addDays(s, n);
    if (unit === 'weeks') return addDays(s, n * 7);
    if (unit === 'months') return addMonths(s, n, anchorDay);
    if (unit === 'years') return addMonths(s, n * 12, anchorDay);
    return s;
  }

  function subtract(s, n, unit, anchorDay) { return add(s, -n, unit, anchorDay); }

  // Next expiration date after a renewal, from the "renews every" setting.
  function nextDate(s, every, anchorDay) {
    if (!every || !every.n || every.unit === 'never') return null;
    return add(s, every.n, every.unit, anchorDay);
  }

  // Rough whole-month distance, rounded to the nearest month (15+ days rounds up).
  function monthsApart(a, b) {
    if (daysBetween(a, b) < 0) return monthsApart(b, a);
    var pa = parse(a);
    var pb = parse(b);
    var full = (pb.y - pa.y) * 12 + (pb.m - pa.m);
    if (daysBetween(addMonths(a, full, pa.d), b) < 0) full--;
    var rest = daysBetween(addMonths(a, full, pa.d), b);
    return full + (rest >= 15 ? 1 : 0);
  }

  // Status of a date compared with today.
  // EXPIRED: before today. TODAY. SOON: within 90 days.
  // LATER: within 365 days. OK: farther away.
  var SOON_DAYS = 90, LATER_DAYS = 365;
  function status(dateStr, today) {
    var d = daysBetween(today, dateStr);
    if (d < 0) return 'expired';
    if (d === 0) return 'today';
    if (d <= SOON_DAYS) return 'soon';
    if (d <= LATER_DAYS) return 'later';
    return 'ok';
  }

  // How far away a date is, as parts the language layer turns into words.
  // { when: 'past'|'today'|'future', n, unit: 'day'|'month'|'year' }
  function relative(dateStr, today) {
    var d = daysBetween(today, dateStr);
    if (d === 0) return { when: 'today', n: 0, unit: 'day' };
    var when = d < 0 ? 'past' : 'future';
    var abs = Math.abs(d);
    if (abs <= 60) return { when: when, n: abs, unit: 'day' };
    var months = monthsApart(today, dateStr);
    if (months < 24) return { when: when, n: months, unit: 'month' };
    return { when: when, n: Math.round(months / 12), unit: 'year' };
  }

  // Date a warning fires: "n units before" the due date.
  function warningDate(dueStr, w) { return subtract(dueStr, w.n, w.unit); }

  var api = {
    isLeap: isLeap, daysInMonth: daysInMonth, parse: parse, fmt: fmt, isValid: isValid,
    localDate: localDate, daysBetween: daysBetween, addDays: addDays, addMonths: addMonths,
    add: add, subtract: subtract, nextDate: nextDate, monthsApart: monthsApart,
    status: status, relative: relative, warningDate: warningDate,
    SOON_DAYS: SOON_DAYS, LATER_DAYS: LATER_DAYS
  };
  root.FMRDates = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
