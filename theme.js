/* Find My Renewals - sets Light / Dark / Match my phone before the page draws, so it never flashes the wrong look. */
(function () {
  'use strict';
  var t = 'auto';
  try { t = localStorage.getItem('fmr-theme') || 'auto'; } catch (e) { /* ignore */ }
  if (t !== 'light' && t !== 'dark') t = 'auto';
  document.documentElement.setAttribute('data-theme', t);
})();
