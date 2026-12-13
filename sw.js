/* Find My Renewals - keeps a copy of the app's own files on the device so it opens without internet.
   It only stores the app's files (never your reminders or photos, which stay in the browser's storage)
   and never contacts any other website.
   When you change any app file, raise VERSION so phones pick up the new copy. */
'use strict';

var VERSION = 'fmr-v4';
var FILES = [
  './',
  'index.html',
  'styles.css',
  'theme.js',
  'dates.js',
  'i18n.js',
  'types.js',
  'icons.js',
  'calendar.js',
  'crypto.js',
  'household-core.js',
  'household-i18n.js',
  'household.js',
  'app.js',
  'icon.svg',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-192.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
  'icons/favicon-32.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(VERSION)
      .then(function (cache) { return cache.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); })
      .then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // nothing outside this site is ever touched
  if (req.mode === 'navigate') {
    // Opening the app: use the saved copy, so it works offline.
    event.respondWith(
      caches.match('index.html', { cacheName: VERSION }).then(function (hit) { return hit || fetch(req); })
    );
    return;
  }
  event.respondWith(
    caches.match(req, { cacheName: VERSION, ignoreSearch: true }).then(function (hit) { return hit || fetch(req); })
  );
});

// Tapping a notification opens the app.
self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) { if ('focus' in list[i]) return list[i].focus(); }
      return self.clients.openWindow('./');
    })
  );
});
