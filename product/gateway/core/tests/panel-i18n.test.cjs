// LAB_ONLY tests: Backlog B17 bidi isolation, Persian/Latin digits, Jalali formatting.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const i18n = require('../panel-i18n.js');

test('isolateLtr wraps technical identifiers with U+2066 / U+2069', () => {
  assert.equal(i18n.isolateLtr('192.0.2.1:8080'), '\u2066192.0.2.1:8080\u2069');
  assert.equal(i18n.isolateLtr('2001:db8::/32'), '\u20662001:db8::/32\u2069');
  assert.equal(i18n.isolateLtr(null), '');
});

test('converts between Persian, Arabic-Indic, and Latin digits', () => {
  assert.equal(i18n.toLatinDigits('۱۹۲.۰.۲.۱'), '192.0.2.1');
  assert.equal(i18n.toLatinDigits('١٢٣٤٥'), '12345');
  assert.equal(i18n.toPersianDigits('5GHz 123'), '۵GHz ۱۲۳');
});

test('formatJalali formats valid dates in Persian calendar and handles invalid dates', () => {
  const out = i18n.formatJalali('2026-12-26T00:00:00Z', { timeZone: 'Asia/Tehran' });
  assert.ok(out.includes('۱۴۰۵'), `expected Persian year ۱۴۰۵, got ${out}`);
  const withTime = i18n.formatJalali('2026-12-26T00:00:00Z', { timeZone: 'Asia/Tehran', withTime: true });
  assert.ok(withTime.includes('۰۳:۳۰'), `expected Tehran time ۰۳:۳۰, got ${withTime}`);
  assert.equal(i18n.formatJalali('invalid-date'), 'نامشخص');
});
