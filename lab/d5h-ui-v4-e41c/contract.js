// Shared numeric domain. HTML text conversion belongs to the UI only.
(() => {
  'use strict';
  const MAX = 1e6, QUOTA = 1e12, DEVICES = 128;
  const amount = (n, max = MAX) => Number.isFinite(n) && n >= 0 && n <= max;
  const integer = (n, max = MAX) => Number.isSafeInteger(n) && amount(n, max);
  const api = Object.freeze({ MAX, QUOTA, DEVICES, amount, integer });
  if (typeof module === 'undefined') globalThis.Numeric = api;
  else module.exports = api;
})();
