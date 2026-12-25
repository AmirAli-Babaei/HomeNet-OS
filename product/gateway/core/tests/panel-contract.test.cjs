'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const coreDir = path.resolve(__dirname, '..');
const panelPath = path.join(coreDir, 'panel.js');
const panelSrc = fs.readFileSync(panelPath, 'utf8');

function extractPanelErrorCodes() {
  const m = panelSrc.match(/const errors=\{([^}]+)\}/);
  assert.ok(m, 'panel.js must define errors map');
  const codes = new Set();
  for (const hit of m[1].matchAll(/([A-Z][A-Z0-9_]+):'([^']*)'/g)) {
    assert.ok(hit[2].trim().length > 0, `empty translation for ${hit[1]}`);
    codes.add(hit[1]);
  }
  return codes;
}

function extractCodesFromSource(file, pattern) {
  const text = fs.readFileSync(path.join(coreDir, file), 'utf8');
  return [...new Set([...text.matchAll(pattern)].map((m) => m[1]))];
}

test('panel.js parses as valid JavaScript', () => {
  assert.doesNotThrow(() => new vm.Script(panelSrc, { filename: 'panel.js' }));
});

test('panel.js never passes value attribute to textarea via h()', () => {
  const bad = [...panelSrc.matchAll(/h\('textarea'\s*,\s*\{([^}]*)\}/g)]
    .filter((m) => /\bvalue\s*:/.test(m[1]));
  assert.equal(bad.length, 0, 'textarea initial text must be passed as child node, not value attribute');
});

test('panel.js keeps strict CSP and DOM XSS hygiene', () => {
  assert.doesNotMatch(panelSrc, /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval)\b/);
  assert.doesNotMatch(panelSrc, /\bnew\s+Function\b/);
  assert.doesNotMatch(panelSrc, /https?:\/\//i);
});

test('panel.js translates all user-reachable backend and host error codes', () => {
  const uiCodes = extractPanelErrorCodes();
  const hostOnlyBootErrors = new Set(['GUEST_EXITED', 'GUEST_NOT_READY']);
  const expected = new Set([
    ...extractCodesFromSource('core-host.cjs', /(?:error:'|Error\(')([A-Z][A-Z0-9_]{2,})'/g)
      .filter((c) => !hostOnlyBootErrors.has(c)),
    ...extractCodesFromSource('hn_vpn.py', /(?:need\([^,]+,\s*|ValueError\()'([A-Z][A-Z0-9_]{2,})'/g),
    ...extractCodesFromSource('hn_service.py', /(?:ValueError\(|'error':\s*)'([A-Z][A-Z0-9_]{2,})'/g),
    ...extractCodesFromSource('hn_core.py', /(?:need\([^,]+,\s*|ValueError\()'([A-Z][A-Z0-9_]{2,})'/g),
    ...extractCodesFromSource('hn_config.py', /(?:need\([^,]+,\s*|ValueError\()'([A-Z][A-Z0-9_]{2,})'/g),
  ]);
  const missing = [...expected].filter((c) => !uiCodes.has(c)).sort();
  assert.deepEqual(missing, [], `missing Persian translations in panel.js: ${missing.join(', ')}`);
});
