/* Find My Renewals - builds the "Add to my phone calendar" file (.ics).
   Each reminder becomes an all-day event on its date, and every warning that is
   turned on becomes an alarm at 9:00 AM on the warning day.
   Only titles and dates go in the file: no notes, phone numbers or last-4 characters. */
(function (root) {
  'use strict';

  var D = root.FMRDates;
  var ALARM_HOUR = 9;          // alarms ring at 9:00 AM local time
  var HORIZON_MONTHS = 24;     // repeating reminders: dates up to 2 years ahead
  var MAX_PER_ITEM = 26;       // ...but never more than this many per reminder

  function esc(s) {
    return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }
  // Lines longer than 75 bytes are folded, as the calendar standard asks.
  function fold(line) {
    var out = [], cur = '', bytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      var code = line.charCodeAt(i);
      var b = code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < line.length) { ch += line[++i]; b = 4; }
      var limit = out.length ? 74 : 75;
      if (bytes + b > limit) { out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function ymd(s) { return s.replace(/-/g, ''); }
  function stamp(now) {
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return now.getUTCFullYear() + p(now.getUTCMonth() + 1) + p(now.getUTCDate()) + 'T' +
      p(now.getUTCHours()) + p(now.getUTCMinutes()) + p(now.getUTCSeconds()) + 'Z';
  }
  // Alarm time relative to the start of an all-day event (midnight that day).
  function trigger(dueStr, w) {
    var days = D.daysBetween(D.warningDate(dueStr, w), dueStr);
    if (days <= 0) return 'PT' + ALARM_HOUR + 'H';
    return '-P' + (days - 1) + 'DT' + (24 - ALARM_HOUR) + 'H';
  }
  // The dates to put in the calendar for one reminder (today or later).
  function occurrences(it, today) {
    var list = [];
    var limit = D.addMonths(today, HORIZON_MONTHS);
    var d = it.date, guard = 0;
    while (d && guard++ < 2000 && list.length < MAX_PER_ITEM) {
      if (d > limit && list.length) break;   // the next date is always included, however far away
      if (d >= today) list.push(d);
      if (!it.every) break;
      d = D.nextDate(d, it.every, it.anchorDay);
    }
    return list;
  }

  // items: reminders to include. opts: { today, now (Date), summary(it), description, alarmText(it, w) }
  function build(items, opts) {
    var now = stamp(opts.now || new Date());
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Find My Renewals//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
    var count = 0;
    items.forEach(function (it) {
      // Household only (opts.repeatRule): a daily or weekly repeat is one repeating event, so it never runs out.
      var rule = opts.repeatRule && it.every && (it.every.unit === 'days' || it.every.unit === 'weeks')
        ? 'RRULE:FREQ=' + (it.every.unit === 'days' ? 'DAILY' : 'WEEKLY') + ';INTERVAL=' + it.every.n : '';
      var dates = occurrences(it, opts.today);
      if (rule) dates = dates.slice(0, 1);
      dates.forEach(function (date) {
        count++;
        lines.push('BEGIN:VEVENT');
        lines.push('UID:' + it.id + '-' + (rule ? 'repeat' : ymd(date)) + '@find-my-renewals');
        lines.push('DTSTAMP:' + now);
        lines.push('DTSTART;VALUE=DATE:' + ymd(date));
        lines.push('DTEND;VALUE=DATE:' + ymd(D.addDays(date, 1)));
        lines.push('SUMMARY:' + esc(opts.summary(it)));
        lines.push('DESCRIPTION:' + esc(opts.description));
        lines.push('TRANSP:TRANSPARENT');
        if (rule) lines.push(rule);
        (it.warnings || []).forEach(function (w) {
          if (w.on === false) return;
          if (!rule && D.warningDate(date, w) < opts.today) return;   // skip alarms already in the past
          lines.push('BEGIN:VALARM');
          lines.push('ACTION:DISPLAY');
          lines.push('DESCRIPTION:' + esc(opts.alarmText(it, w)));
          lines.push('TRIGGER:' + trigger(date, w));
          lines.push('END:VALARM');
        });
        lines.push('END:VEVENT');
      });
    });
    lines.push('END:VCALENDAR');
    return { text: lines.map(fold).join('\r\n') + '\r\n', count: count };
  }

  root.FMRCalendar = { build: build, trigger: trigger, occurrences: occurrences, fold: fold, esc: esc };
})(typeof window !== 'undefined' ? window : this);
