// LAB_ONLY: pure RTL/bidi isolation, Jalali date formatting, and digit helpers (Backlog B17).
// Works in both browsers and Node.js (zero external dependencies).
'use strict';
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.HomeNetI18n = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const LRI = '\u2066'; // Left-to-Right Isolate
  const PDI = '\u2069'; // Pop Directional Isolate
  const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';

  // Wrap technical LTR tokens (IP, IPv6, CIDR, URL, SSID, port) so RTL text never scrambles them.
  function isolateLtr(value) {
    if (value === null || value === undefined) return '';
    return `${LRI}${String(value)}${PDI}`;
  }

  function toLatinDigits(value) {
    return String(value ?? '')
      .replace(/[۰-۹]/g, (ch) => String(FA_DIGITS.indexOf(ch)))
      .replace(/[٠-٩]/g, (ch) => String(AR_DIGITS.indexOf(ch)));
  }

  function toPersianDigits(value) {
    return String(value ?? '').replace(/[0-9]/g, (ch) => FA_DIGITS[Number(ch)]);
  }

  function formatJalali(dateInput, { timeZone = 'Asia/Tehran', withTime = false } = {}) {
    const date = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (!Number.isFinite(date.getTime())) return 'نامشخص';
    const opts = {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      ...(withTime ? { hour: '2-digit', minute: '2-digit', hour12: false } : {}),
    };
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', opts).format(date);
  }

  return Object.freeze({
    LRI,
    PDI,
    isolateLtr,
    toLatinDigits,
    toPersianDigits,
    formatJalali,
  });
}));
