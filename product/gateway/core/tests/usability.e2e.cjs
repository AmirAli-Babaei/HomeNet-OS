'use strict';
/* HN-N3 Usability worker C — Playwright targeted tests (LAB_ONLY).
   Manual run (not CI-wired, no workflow edit): node product/gateway/core/tests/usability.e2e.cjs
   Tree defaults to the repo root relative to this file (HN_TREE overrides);
   artifacts go to E2E_OUT or os.tmpdir()/homenet-usability-e2e.
   Seam: core-host serve(guest, tokens) with a mutable in-memory guest stub
   (same seam as hn-n3-accept/c and repo host tests; normal QEMU start is
   unavailable in this tree). Real headless Chromium via Playwright from the
   npx cache populated by the previous acceptance run (no install here).
   Areas: admin/viewer, backend disconnect/recovery, stale data,
   timeout/pending-confirm, device policy, RTL/responsive.
   Assertions encode DESIRED usability; a FAIL is a finding, not a harness
   error (harness errors are recorded separately as ERROR). */
const fs = require('node:fs');
const path = require('node:path');
const HOME = process.env.HOME;
const TREE = process.env.HN_TREE || path.resolve(__dirname, '../../../..');
const OUT = process.env.E2E_OUT || path.join(require('node:os').tmpdir(), 'homenet-usability-e2e');
fs.mkdirSync(OUT, { recursive: true });
const { serve } = require(path.join(TREE, 'product/gateway/core/core-host.cjs'));
const TOKENS = { admin: 'lab-admin-token-u001', operator: 'lab-op-token-u001', viewer: 'lab-view-token-u001' };
const clone = v => JSON.parse(JSON.stringify(v));
const sleep = ms => new Promise(r => setTimeout(r, ms));

function baseConfig() {
  return { schema: 2,
    wan: { mode: 'failover', weights: [2, 1, 1], enabled: [true, true, true], order: [1, 2, 3] },
    groups: [{ id: 1, name: 'گروه خانه', downKbit: 0, upKbit: 0, dailyBytes: 0, monthlyBytes: 0 }],
    devices: [
      { id: 21, name: 'لپ‌تاپ', ipv4: '10.200.0.10', ipv6: 'fd42:6:200::10', group: 1, downKbit: 0, upKbit: 0, dailyBytes: 0, monthlyBytes: 0, hours: [0, 24], blocked: false },
      { id: 22, name: 'تلویزیون', ipv4: '10.200.0.11', ipv6: 'fd42:6:200::11', group: null, downKbit: 5000, upKbit: 1000, dailyBytes: 0, monthlyBytes: 0, hours: [6, 23], blocked: false }],
    unknownDevices: 'allow',
    rules: [{ device: 21, action: 'preferred', wan: 1, tunnels: [], protocol: null, port: null }],
    vpn: { tunnels: [] },
    firewall: { blocks: [{ device: 21, protocol: null, port: null, destination: null }], forwards: [] },
    dns: { upstreams: ['198.18.9.53'], blocked: [], enforce: true },
    time: { utcOffsetMinutes: 210 } };
}
// Mutable server truth, reset per scenario.
let S;
function reset(over = {}) {
  S = { revision: 5, config: baseConfig(), pendingSeconds: null,
    history: [{ revision: 4, at: '2026-12-26T10:00:00.000Z' }],
    lkg: null, mode: 'ok', slowMs: 0, confirmDelayMs: 0, calls: [], ...over };
}
reset();
const guest = async (op, input = {}) => {
  S.calls.push(op);
  if (S.mode === 'guestTimeout') throw Error('GUEST_TIMEOUT');
  if (S.mode === 'guestDown') return { ok: false, error: 'SERIAL_CLOSED' };
  if (op === 'status') {
    if (S.slowMs) await sleep(S.slowMs);
    return { ok: true, result: { revision: S.revision, config: clone(S.config),
      pendingSeconds: S.pendingSeconds, history: clone(S.history),
      wans: [{ id: 1, healthy: true, rttMs: 12.3, rxBytes: 1000, txBytes: 500 },
             { id: 2, healthy: null, rttMs: null, rxBytes: null, txBytes: null },
             { id: 3, healthy: false, rttMs: null, rxBytes: null, txBytes: null }],
      tunnels: [], selected: [1], uplink: 1,
      usage: { today: { d21: [100, 200] }, thisMonth: { d21: [1000, 2000] } },
      events: [{ at: '2026-12-26T10:00:00.000Z', event: 'boot' }] } };
  }
  if (op === 'apply') {
    S.history.push({ revision: S.revision, at: new Date().toISOString() });
    S.lkg = clone(S.config); S.config = clone(input.config); S.revision += 1;
    S.pendingSeconds = input.confirmSeconds ?? null;
    return { ok: true, result: { revision: S.revision, config: clone(S.config), pendingSeconds: S.pendingSeconds, history: clone(S.history), wans: [], tunnels: [], selected: [1] } };
  }
  if (op === 'confirm') {
    if (S.confirmDelayMs) await sleep(S.confirmDelayMs);
    S.pendingSeconds = null; S.lkg = null;
    return { ok: true, result: { revision: S.revision, config: clone(S.config) } };
  }
  if (op === 'revert') {
    if (S.lkg) { S.config = S.lkg; S.lkg = null; }
    S.pendingSeconds = null; S.revision += 1;
    return { ok: true, result: { revision: S.revision, config: clone(S.config) } };
  }
  return { ok: false, error: 'GUEST_STUB_UNSUPPORTED:' + op };
};

const results = [];
const rec = (area, name, pass, detail) => {
  results.push({ area, name, pass: !!pass, detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} [${area}] ${name} :: ${JSON.stringify(detail).slice(0, 350)}`);
};
const err = (area, name, e) => { results.push({ area, name, pass: false, error: String(e && e.message || e) }); console.log(`ERROR [${area}] ${name} :: ${e && e.message || e}`); };

function loadPlaywright() {
  const candidates = [];
  if (process.env.PW_PATH) candidates.push(process.env.PW_PATH);
  try { candidates.push(require.resolve('playwright')); } catch {}
  const npx = path.join(HOME, '.npm/_npx');
  if (fs.existsSync(npx)) for (const d of fs.readdirSync(npx)) candidates.push(path.join(npx, d, 'node_modules/playwright'));
  for (const c of candidates) if (fs.existsSync(path.join(c, 'package.json'))) return { pw: require(c), from: c, version: require(path.join(c, 'package.json')).version };
  throw Error('playwright not found in node_modules or ~/.npm/_npx cache');
}

let browser, base;
async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...opts });
  const page = await ctx.newPage();
  page._console = [];
  page.on('pageerror', e => page._console.push('PAGEERROR:' + e.message));
  page.on('dialog', d => d.accept());
  return { ctx, page };
}
async function login(page, token) {
  await page.goto(base + '/', { waitUntil: 'load', timeout: 15000 });
  await page.fill('#key', token);
  await page.click('#login-form button');
  await page.waitForFunction(() => !document.getElementById('app').hidden, null, { timeout: 8000 });
}
const tab = (page, id) => page.click('#tab-' + id);
const focusRefresh = page => page.evaluate(() => window.dispatchEvent(new Event('focus')));
const txt = (page, sel) => page.evaluate(s => document.querySelector(s)?.textContent?.replace(/\s+/g, ' ').trim() ?? null, sel);
const waitText = (page, sel, needle, ms = 8000) =>
  page.waitForFunction(([s, n]) => (document.querySelector(s)?.textContent || '').includes(n), [sel, needle], { timeout: ms });
// Set a labelled field inside #view (label text prefix match, first match).
async function setField(page, labelPrefix, value, nth = 0) {
  const loc = page.locator('#view label', { hasText: labelPrefix }).locator('input,select,textarea').nth(nth);
  const tag = await loc.evaluate(e => e.tagName + ':' + (e.type || ''));
  if (tag.startsWith('SELECT')) await loc.selectOption({ index: value });
  else if (tag === 'INPUT:checkbox') { if (value) await loc.check(); else await loc.uncheck(); }
  else { await loc.fill(String(value)); }
  return loc;
}
const fieldState = (page, labelPrefix, nth = 0) => page.evaluate(([p, n]) => {
  const labels = [...document.querySelectorAll('#view label')].filter(l => l.textContent.trim().startsWith(p));
  const el = labels[n]?.querySelector('input,select,textarea');
  return el ? { value: el.value, disabled: el.disabled, checked: !!el.checked, dir: el.getAttribute('dir') } : null;
}, [labelPrefix, nth]);
const btnState = (page, text) => page.evaluate(t => {
  const b = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === t);
  return b ? { present: true, disabled: b.disabled, visible: !!b.offsetParent } : { present: false };
}, text);

async function main() {
  const { pw, from, version } = loadPlaywright();
  console.log(`PLAYWRIGHT ${version} from ${from}`);
  const server = serve(guest, TOKENS);
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await pw.chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  console.log('BASE', base, 'CHROMIUM', browser.version());
  try {
    await adminViewer(); await disconnectRecovery(); await staleData();
    await timeoutPending(); await devicePolicy(); await rtlResponsive();
  } finally {
    await browser.close(); server.closeAllConnections(); server.close();
    const fails = results.filter(r => !r.pass);
    fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify({ base, playwright: version, from, results }, null, 2));
    console.log(`SUMMARY ${results.length - fails.length}/${results.length} pass; fails=${fails.map(f => f.area + ':' + f.name).join(' | ') || 'none'}`);
    if (fails.length) process.exitCode = 1;
  }
}

/* ---------------- admin / viewer ---------------- */
async function adminViewer() {
  const A = 'admin-viewer';
  try {
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await tab(page, 'devices'); await page.waitForTimeout(300);
    const name = await fieldState(page, 'نام'); const unknown = await fieldState(page, 'دستگاه‌های ناشناس');
    rec(A, 'admin devices fields enabled + add/remove present',
      name && !name.disabled && unknown && !unknown.disabled &&
      (await btnState(page, 'افزودن دستگاه')).present && (await btnState(page, 'حذف')).present,
      { name, unknown });
    await setField(page, 'نام', 'لپ‌تاپ کاری');
    const bar = await page.evaluate(() => ({ hidden: document.getElementById('bar').hidden, text: document.getElementById('bar-text').textContent }));
    rec(A, 'admin edit shows unsaved bar, apply gated until preview',
      !bar.hidden && (await page.evaluate(() => document.getElementById('apply').disabled)), bar);
    await page.click('#preview'); await page.waitForTimeout(300);
    const tx = await txt(page, '#tx-preview');
    rec(A, 'admin preview lists device rename diff + enables apply',
      tx.includes('devices.0.name') && tx.includes('لپ‌تاپ کاری') &&
      !(await page.evaluate(() => document.getElementById('apply').disabled)), { tx: tx.slice(0, 220) });
    rec(A, 'admin no pageerrors', page._console.length === 0, page._console);
    await ctx.close();
  } catch (e) { err(A, 'admin flow', e); }

  try {
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.viewer);
    await tab(page, 'devices'); await page.waitForTimeout(300);
    const controls = await page.evaluate(() => [...document.querySelectorAll('#view input,#view select,#view textarea')]
      .map(e => ({ disabled: e.disabled })));
    rec(A, 'viewer devices: every control disabled', controls.length > 5 && controls.every(c => c.disabled),
      { count: controls.length, enabled: controls.filter(c => !c.disabled).length });
    rec(A, 'viewer devices: no add/remove buttons, bar hidden',
      !(await btnState(page, 'افزودن دستگاه')).present && !(await btnState(page, 'حذف')).present &&
      await page.evaluate(() => document.getElementById('bar').hidden), {});
    await tab(page, 'vpn'); await page.waitForTimeout(300);
    const vpn = await txt(page, '#view');
    rec(A, 'viewer VPN: no tunnel-import/subscription forms', !vpn.includes('افزودن تونل') && !vpn.includes('ایمپورت اشتراک'), { vpn: vpn.slice(0, 160) });
    await tab(page, 'history'); await page.waitForTimeout(300);
    const hist = await txt(page, '#view');
    rec(A, 'viewer history: backup admin-only note, no export button',
      hist.includes('فقط برای مدیر است') && !(await btnState(page, 'دریافت پشتیبان امن (SHA-256)')).present, { hist: hist.slice(0, 160) });
    await tab(page, 'status'); await page.waitForTimeout(300);
    rec(A, 'viewer status: no lab-outage buttons', !(await btnState(page, 'قطع آزمایشی')).present, {});
    await ctx.close();
  } catch (e) { err(A, 'viewer flow', e); }

  try { // viewer facing a pending confirm: banner visible but actions disabled
    reset({ pendingSeconds: 42 }); const { ctx, page } = await newPage(); await login(page, TOKENS.viewer);
    const st = await page.evaluate(() => ({ hidden: document.getElementById('confirm').hidden,
      yes: document.getElementById('confirm-yes').disabled, no: document.getElementById('confirm-no').disabled,
      text: document.getElementById('confirm-text').textContent }));
    rec(A, 'viewer pending-confirm banner read-only (yes/no disabled)', !st.hidden && st.yes && st.no, st);
    await ctx.close();
  } catch (e) { err(A, 'viewer pending', e); }
}

/* ---------------- backend disconnect / recovery ---------------- */
async function disconnectRecovery() {
  const A = 'disconnect';
  try { // guest down (SERIAL_CLOSED) then recovery, dirty draft preserved
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await tab(page, 'devices'); await setField(page, 'نام', 'پیش‌نویس من');
    S.mode = 'guestDown'; await focusRefresh(page);
    await waitText(page, '#badge', 'قطع است');
    const during = { badge: await txt(page, '#badge'), appVisible: await page.evaluate(() => !document.getElementById('app').hidden),
      draft: (await fieldState(page, 'نام')).value };
    rec(A, 'guest down: badge says disconnected, app+draft kept (no fake healthy)',
      during.badge.includes('ارتباط با سرویس قطع است') && during.appVisible && during.draft === 'پیش‌نویس من', during);
    S.mode = 'ok'; await focusRefresh(page);
    await waitText(page, '#badge', 'اینترنت وصل است');
    rec(A, 'guest recovery: badge back to connected, draft still intact',
      (await fieldState(page, 'نام')).value === 'پیش‌نویس من', { badge: await txt(page, '#badge') });
    await ctx.close();
  } catch (e) { err(A, 'guest down/recovery', e); }

  try { // true network offline (browser-level) then online
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await ctx.setOffline(true); await focusRefresh(page);
    await waitText(page, '#badge', 'قطع است');
    rec(A, 'browser offline: badge disconnected', true, { badge: await txt(page, '#badge') });
    await ctx.setOffline(false); await focusRefresh(page);
    await waitText(page, '#badge', 'اینترنت وصل است');
    rec(A, 'browser back online: badge recovers without reload', true, { badge: await txt(page, '#badge') });
    await ctx.close();
  } catch (e) { err(A, 'offline/online', e); }

  try { // login while backend down: honest FA error, app stays hidden
    reset({ mode: 'guestDown' }); const { ctx, page } = await newPage();
    await page.goto(base + '/'); await page.fill('#key', TOKENS.admin); await page.click('#login-form button');
    await waitText(page, '#message', 'ماشین مجازی خاموش');
    rec(A, 'login with backend down: FA SERIAL_CLOSED error, app hidden',
      await page.evaluate(() => document.getElementById('app').hidden), { msg: await txt(page, '#message') });
    S.mode = 'ok'; await page.click('#login-form button'); // key field was not cleared on failure?
    const recovered = await page.waitForFunction(() => !document.getElementById('app').hidden, null, { timeout: 5000 }).then(() => true).catch(() => false);
    rec(A, 'login retry after recovery succeeds (key retained or re-enterable)', recovered,
      { keyLen: await page.evaluate(() => document.getElementById('key').value.length) });
    await ctx.close();
  } catch (e) { err(A, 'login backend down', e); }
}

/* ---------------- stale data ---------------- */
async function staleData() {
  const A = 'stale';
  try { // dirty draft + server revision moves -> stale flag, draft preserved, preview blocked
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await tab(page, 'devices'); await setField(page, 'نام', 'نام محلی من');
    S.config.devices[0].name = 'نام سرور جدید'; S.revision = 6;
    await focusRefresh(page);
    await waitText(page, '#bar-text', 'REVISION_CONFLICT');
    const st = { draft: (await fieldState(page, 'نام')).value,
      previewDisabled: await page.evaluate(() => document.getElementById('preview').disabled),
      applyDisabled: await page.evaluate(() => document.getElementById('apply').disabled),
      msg: await txt(page, '#message') };
    rec(A, 'dirty draft + server moved: REVISION_CONFLICT, draft kept, preview/apply blocked',
      st.draft === 'نام محلی من' && st.previewDisabled && st.applyDisabled, st);
    await page.click('#discard'); await page.waitForTimeout(400); // dialog auto-accepted
    rec(A, 'discard after stale: follows server config', (await fieldState(page, 'نام')).value === 'نام سرور جدید',
      { name: (await fieldState(page, 'نام')).value });
    await ctx.close();
  } catch (e) { err(A, 'dirty stale', e); }

  try { // clean draft follows server silently
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await tab(page, 'devices'); await page.waitForTimeout(300);
    S.config.devices[0].name = 'نام تازه سرور'; S.revision = 6;
    await focusRefresh(page); await page.waitForTimeout(600);
    const st = { name: (await fieldState(page, 'نام')).value, barHidden: await page.evaluate(() => document.getElementById('bar').hidden) };
    rec(A, 'clean draft follows server revision (no stale flag)', st.name === 'نام تازه سرور' && st.barHidden, st);
    await ctx.close();
  } catch (e) { err(A, 'clean follow', e); }

  try { // preview then edit -> preview invalidated
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await tab(page, 'devices'); await setField(page, 'نام', 'نام یک');
    await page.click('#preview'); await page.waitForTimeout(300);
    const ready = await page.evaluate(() => !document.getElementById('apply').disabled && !document.getElementById('tx-preview').hidden);
    await setField(page, 'نام', 'نام دو'); await page.waitForTimeout(300);
    const after = await page.evaluate(() => ({ applyDisabled: document.getElementById('apply').disabled, txHidden: document.getElementById('tx-preview').hidden }));
    rec(A, 'edit after preview invalidates tx preview + disables apply', ready && after.applyDisabled && after.txHidden, { ready, after });
    await ctx.close();
  } catch (e) { err(A, 'preview invalidation', e); }
}

/* ---------------- timeout / pending confirm ---------------- */
async function timeoutPending() {
  const A = 'timeout-pending';
  try { // pending banner: countdown text, LKG, bar suppressed, tick via poll/focus
    reset({ pendingSeconds: 42 }); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    const st = await page.evaluate(() => ({ hidden: document.getElementById('confirm').hidden,
      text: document.getElementById('confirm-text').textContent,
      yesDisabled: document.getElementById('confirm-yes').disabled }));
    rec(A, 'pending banner shows seconds + LKG revision, admin can act',
      !st.hidden && st.text.includes('42') && st.text.includes('LKG: 4') && !st.yesDisabled, st);
    S.pendingSeconds = 39; await focusRefresh(page);
    await waitText(page, '#confirm-text', '39');
    rec(A, 'pending countdown updates on refresh (42->39)', true, { text: await txt(page, '#confirm-text') });
    await tab(page, 'devices'); await setField(page, 'نام', 'ویرایش هنگام انتظار');
    rec(A, 'edit bar suppressed while confirm pending',
      await page.evaluate(() => document.getElementById('bar').hidden), {});
    await ctx.close();
  } catch (e) { err(A, 'pending banner', e); }

  try { // full apply -> pending -> confirm-keep, with slow confirm busy state
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await tab(page, 'devices'); await setField(page, 'نام', 'نام اعمال‌شده');
    await page.click('#preview'); await page.waitForTimeout(300);
    await page.click('#apply'); // confirm() dialog auto-accepted
    await page.waitForFunction(() => !document.getElementById('confirm').hidden, null, { timeout: 8000 });
    rec(A, 'apply -> pending-confirm banner (60s) + server revision bumped',
      S.revision === 6 && S.pendingSeconds === 60, { revision: S.revision, pending: S.pendingSeconds, text: await txt(page, '#confirm-text') });
    S.confirmDelayMs = 2500;
    const clickP = page.click('#confirm-yes');
    await page.waitForTimeout(700);
    const busy = await page.evaluate(() => ({ yes: document.getElementById('confirm-yes').disabled, no: document.getElementById('confirm-no').disabled }));
    rec(A, 'slow confirm: yes/no disabled while busy (no double-submit)', busy.yes && busy.no, busy);
    await clickP;
    await page.waitForFunction(() => document.getElementById('confirm').hidden, null, { timeout: 8000 });
    rec(A, 'confirm-keep: banner clears, pending null on server', S.pendingSeconds === null,
      { msg: await txt(page, '#message') });
    await ctx.close();
  } catch (e) { err(A, 'apply/confirm', e); }

  try { // pending expiry server-side (auto-rollback) reflected in UI
    reset({ pendingSeconds: 3 }); S.lkg = clone(S.config); S.config.devices[0].name = 'نام موقت';
    const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await tab(page, 'devices'); await page.waitForTimeout(300);
    // server timer fires: rollback to LKG, pending cleared, revision moves
    S.config = clone(S.lkg); S.lkg = null; S.pendingSeconds = null; S.revision = 6;
    await focusRefresh(page);
    await page.waitForFunction(() => document.getElementById('confirm').hidden, null, { timeout: 8000 });
    rec(A, 'pending expiry/rollback: banner clears, UI shows LKG config',
      (await fieldState(page, 'نام')).value === 'لپ‌تاپ', { name: (await fieldState(page, 'نام')).value });
    await ctx.close();
  } catch (e) { err(A, 'pending expiry', e); }

  try { // GUEST_TIMEOUT on login: honest FA message
    reset({ mode: 'guestTimeout' }); const { ctx, page } = await newPage();
    await page.goto(base + '/'); await page.fill('#key', TOKENS.admin); await page.click('#login-form button');
    await waitText(page, '#message', 'به‌موقع پاسخ نداد');
    rec(A, 'GUEST_TIMEOUT login: FA timeout message, app hidden',
      await page.evaluate(() => document.getElementById('app').hidden), { msg: await txt(page, '#message') });
    await ctx.close();
  } catch (e) { err(A, 'guest timeout login', e); }

  try { // slow/hanging backend: desired = pending indicator + client timeout.
    reset({ slowMs: 15000 }); const { ctx, page } = await newPage(); // slow > A READ_TIMEOUT_MS (10s)
    await page.goto(base + '/'); await page.fill('#key', TOKENS.admin);
    const t0 = Date.now(); await page.click('#login-form button');
    await page.waitForTimeout(1500);
    const during = await page.evaluate(() => { const b = document.querySelector('#login-form button');
      return { btnDisabled: b.disabled, btnText: b.textContent.trim(), msg: document.getElementById('message').textContent,
        ariaBusy: document.getElementById('login-form').getAttribute('aria-busy') }; });
    rec(A, 'slow login shows pending state (button disabled / busy text)',
      during.btnDisabled || /در حال|صبر/.test(during.btnText + during.msg) || during.ariaBusy === 'true', during);
    await page.waitForTimeout(10000); // total ~11.5s: past 10s client timeout, server still hanging (15s)
    const still = await page.evaluate(() => ({ appHidden: document.getElementById('app').hidden, msg: document.getElementById('message').textContent }));
    rec(A, 'hanging login times out client-side with message (~10s AbortController, no infinite wait)',
      !still.appHidden || still.msg.length > 0, { ...still, waitedMs: Date.now() - t0 });
    await ctx.close();
  } catch (e) { err(A, 'slow login', e); }
}

/* ---------------- device policy ---------------- */
async function devicePolicy() {
  const A = 'device-policy';
  try { // policy edits -> preview diff paths
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await tab(page, 'devices'); await page.waitForTimeout(300);
    await setField(page, 'دسترسی کاملاً بسته', true);                 // blocked tick, device 1
    await setField(page, 'دستگاه‌های ناشناس', 1);                    // select index 1 = block
    await setField(page, 'ساعت شروع مجاز', 8); await setField(page, 'ساعت پایان مجاز', 22);
    await setField(page, 'سهمیهٔ روزانه', 2);                        // GB
    await page.click('#preview'); await page.waitForTimeout(300);
    const tx = await txt(page, '#tx-preview');
    rec(A, 'policy edits in preview diff (blocked/unknownDevices/hours/quota)',
      tx.includes('devices.0.blocked') && tx.includes('unknownDevices') &&
      tx.includes('devices.0.hours.0') && tx.includes('devices.0.dailyBytes'),
      { tx: tx.slice(0, 300) });
    await ctx.close();
  } catch (e) { err(A, 'policy diff', e); }

  try { // local validation blocks apply: duplicate name, bad hours, tiny speed
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await tab(page, 'devices'); await page.waitForTimeout(300);
    await page.evaluate(() => { const ins = [...document.querySelectorAll('#view label')]
      .filter(l => l.textContent.trim().startsWith('نام')).map(l => l.querySelector('input'));
      ins[1].value = ins[0].value; ins[1].dispatchEvent(new Event('input', { bubbles: true })); });
    await setField(page, 'ساعت شروع مجاز', 22); await setField(page, 'ساعت پایان مجاز', 22); // start==end invalid (overnight 22->6 is valid)
    await setField(page, 'سقف دانلود', '0.01'); // 10 kbit < 64
    await page.click('#preview'); await page.waitForTimeout(300);
    const tx = await txt(page, '#tx-preview');
    rec(A, 'validation: duplicate name + bad hours + speed<64kbit all flagged, apply disabled',
      tx.includes('تکراری') && tx.includes('ساعت مجاز') && tx.includes('۶۴') &&
      await page.evaluate(() => document.getElementById('apply').disabled), { tx: tx.slice(0, 300) });
    await ctx.close();
  } catch (e) { err(A, 'validation', e); }

  try { // add device defaults + remove cascades rules/firewall
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await tab(page, 'devices'); await page.waitForTimeout(300);
    await page.click('button:text-is("افزودن دستگاه")'); await page.waitForTimeout(300);
    const ips = await page.evaluate(() => [...document.querySelectorAll('#view label')]
      .filter(l => l.textContent.trim().startsWith('IPv4')).map(l => l.querySelector('input').value));
    rec(A, 'add device: unique default IPv4 allocated', ips.length === 3 && new Set(ips).size === 3, { ips });
    await page.evaluate(() => document.getElementById('discard').click()); await page.waitForTimeout(400);
    // remove device 21 (first حذف) -> its rule + firewall block must cascade
    await page.locator('#view button:text-is("حذف")').first().click(); await page.waitForTimeout(300);
    await tab(page, 'routes'); await page.waitForTimeout(300);
    const routes = await txt(page, '#view');
    await tab(page, 'security'); await page.waitForTimeout(300);
    const sec = await txt(page, '#view');
    rec(A, 'remove device cascades: rule + firewall block gone',
      !routes.includes('لپ‌تاپ') && !sec.includes('لپ‌تاپ'), { routes: routes.slice(0, 160), sec: sec.slice(0, 160) });
    await ctx.close();
  } catch (e) { err(A, 'add/remove cascade', e); }

  try { // group assignment select reflects + changes
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    await tab(page, 'devices'); await page.waitForTimeout(300);
    const before = await fieldState(page, 'گروه'); // device1 in group 1 (index 1)
    await setField(page, 'گروه', 0); // بدون گروه
    await page.click('#preview'); await page.waitForTimeout(300);
    const tx = await txt(page, '#tx-preview');
    rec(A, 'group unassign appears in preview diff', tx.includes('devices.0.group'), { before, tx: tx.slice(0, 200) });
    await ctx.close();
  } catch (e) { err(A, 'group assign', e); }
}

/* ---------------- RTL / responsive ---------------- */
async function rtlResponsive() {
  const A = 'rtl-responsive';
  try {
    reset(); const { ctx, page } = await newPage(); await login(page, TOKENS.admin);
    const rtl = await page.evaluate(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir,
      computed: getComputedStyle(document.body).direction,
      keyDir: document.getElementById('key').getAttribute('dir') }));
    await tab(page, 'devices'); await page.waitForTimeout(300);
    const ip = await fieldState(page, 'IPv4');
    rec(A, 'RTL: html fa/rtl, body direction rtl, key+IPv4 inputs dir=ltr',
      rtl.lang === 'fa' && rtl.dir === 'rtl' && rtl.computed === 'rtl' && rtl.keyDir === 'ltr' && ip.dir === 'ltr', { rtl, ip });
    // tablist keyboard: ArrowLeft moves to next tab in RTL layout (code: Left=+1)
    await page.focus('#tab-devices'); await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(300);
    const kb = await page.evaluate(() => ({ selected: document.querySelector('#tabs [aria-selected="true"]')?.id,
      focused: document.activeElement?.id }));
    rec(A, 'tablist ArrowLeft advances + focus follows', kb.selected === 'tab-routes' && kb.focused === 'tab-routes', kb);
    await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
    const kb2 = await page.evaluate(() => document.querySelector('#tabs [aria-selected="true"]')?.id);
    rec(A, 'tablist ArrowRight goes back', kb2 === 'tab-devices', { kb2 });
    const targets = await page.evaluate(() => [...document.querySelectorAll('#tabs button')]
      .map(b => Math.round(b.getBoundingClientRect().height)));
    rec(A, 'tab touch targets >= 40px tall', targets.every(h => h >= 40), { targets });
    await page.screenshot({ path: path.join(OUT, 'desktop-devices.png'), fullPage: true });
    await ctx.close();
  } catch (e) { err(A, 'rtl/keyboard', e); }

  for (const [w, h, label] of [[360, 740, 'mobile-360'], [768, 1024, 'tablet-768'], [320, 640, 'small-320']]) {
    try {
      reset(); const { ctx, page } = await newPage({ viewport: { width: w, height: h } });
      await login(page, TOKENS.admin);
      const over = {};
      for (const t of ['status', 'devices', 'routes', 'security']) {
        await tab(page, t); await page.waitForTimeout(250);
        over[t] = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth }));
      }
      const ok = Object.values(over).every(o => o.sw <= o.iw + 1);
      rec(A, `${label}: no horizontal page overflow on status/devices/routes/security`, ok, over);
      if (label === 'mobile-360') {
        await tab(page, 'devices'); await setField(page, 'نام', 'نام موبایل'); await page.waitForTimeout(300);
        const bar = await page.evaluate(() => { const b = document.getElementById('bar').getBoundingClientRect();
          const btns = [...document.querySelectorAll('#bar button')].map(x => { const r = x.getBoundingClientRect(); return { t: x.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height), inView: r.right <= window.innerWidth + 1 && r.left >= -1 }; });
          return { barW: Math.round(b.width), iw: window.innerWidth, btns }; });
        rec(A, 'mobile-360: dirty bar fits viewport, buttons usable',
          bar.barW <= bar.iw + 1 && bar.btns.every(x => x.inView && x.h >= 36), bar);
        await page.screenshot({ path: path.join(OUT, 'mobile-360-devices.png'), fullPage: true });
      }
      await ctx.close();
    } catch (e) { err(A, label, e); }
  }

  try { // dark scheme + reduced motion render without error, bg actually dark
    reset(); const { ctx, page } = await newPage({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await login(page, TOKENS.admin); await page.waitForTimeout(300);
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    rec(A, 'dark scheme: dark background applied', bg === 'rgb(18, 24, 22)', { bg });
    await page.screenshot({ path: path.join(OUT, 'dark-status.png') });
    await ctx.close();
  } catch (e) { err(A, 'dark/reduced-motion', e); }
}

main().catch(e => { console.error('FATAL', e); process.exitCode = 1; });
