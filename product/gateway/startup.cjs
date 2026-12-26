'use strict';
/**
 * HomeNet OS cluster F — startup reconciliation / release gate (LAB_ONLY).
 *
 * Pure and offline: this module executes NOTHING. It imports no
 * child_process, opens no socket, and changes no host network state. It
 * only compares a desired state against an observed actual state, checks
 * declared capabilities, and emits a unified startup *plan* (data, not
 * commands that run) plus the v0.1.0-alpha version manifest and release
 * checklist.
 *
 * Honesty rules (the point of this module):
 *  - A service is reported active ONLY when its observed actual state is
 *    exactly 'active'. Desired-active + actual-inactive is DRIFT, never
 *    "active", and a restart whose post-state is inactive/failed/unknown
 *    is reported NOT active (see assessRestart).
 *  - Unknown/unavailable actual state is UNKNOWN/UNAVAILABLE, never
 *    guessed, defaulted to healthy, or counted as active.
 *  - A capability that is not explicitly `true` (false, 'UNKNOWN', or
 *    missing) blocks startup of anything requiring it.
 *  - The release candidate is NOT installable: manifest.installable is
 *    always false for v0.1.0-alpha, whatever the caller passes.
 *  - Plan steps are dry-run data. Host-network-changing commands
 *    (ip/route/iptables/nft/systemctl/reboot/…) are rejected by
 *    validatePlanCommands and never appear in a generated plan.
 *
 * Hardware scope: GreenPacket D5H-EA62 and ZLT X28 only; both UNKNOWN
 * (unverified on real hardware). Nothing here contacts a modem.
 */

const VERSION = '0.1.0-alpha';
const DESIRED_STATES = Object.freeze(['active', 'inactive', 'disabled']);
const ACTUAL_STATES = Object.freeze(['active', 'inactive', 'failed', 'unknown', 'unavailable']);
const MAX_SERVICES = 64;
const MAX_ERRORS = 50;
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

// Commands that would mutate host networking / the host itself. A startup
// plan for the lab must never contain them; validatePlanCommands enforces it.
const HOST_MUTATION_PATTERN =
  /(^|[\s;&|])(ip|ifconfig|route|iptables|ip6tables|nft|netsh|systemctl|reboot|shutdown|poweroff|modprobe|sysctl|tc|brctl|iw|nmcli)(\s|$)/i;

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function makeCollector() {
  const errors = [];
  return {
    errors,
    error(path, code, message) {
      if (errors.length < MAX_ERRORS) errors.push({ path, code, message });
    },
  };
}

// ---------------------------------------------------------------- catalog
// Default lab services. `requires` names capabilities that must be declared
// true before the service may be planned to start. Hardware-bound services
// require capabilities nobody can honestly declare yet, so they stay blocked.
const DEFAULT_SERVICES = Object.freeze([
  { id: 'core-host', titleFa: 'هسته و API آزمایشگاهی', desired: 'active', requires: [], dependsOn: [], priority: 10 },
  { id: 'panel', titleFa: 'پنل مدیریت', desired: 'active', requires: [], dependsOn: ['core-host'], priority: 20 },
  { id: 'multiwan', titleFa: 'Multi-WAN', desired: 'active', requires: ['multiwan-engine'], dependsOn: ['core-host'], priority: 30 },
  { id: 'dns-policy', titleFa: 'سیاست DNS', desired: 'active', requires: ['dns-engine'], dependsOn: ['core-host'], priority: 40 },
  { id: 'firewall', titleFa: 'فایروال', desired: 'active', requires: ['firewall-engine'], dependsOn: ['core-host'], priority: 50 },
  { id: 'qos-quota', titleFa: 'QoS و سهمیه', desired: 'inactive', requires: ['qos-engine'], dependsOn: ['core-host'], priority: 60 },
  { id: 'devices', titleFa: 'دستگاه‌ها و سیاست', desired: 'active', requires: [], dependsOn: ['core-host'], priority: 70 },
  { id: 'monitoring', titleFa: 'پایش و رویدادها', desired: 'active', requires: [], dependsOn: ['core-host'], priority: 80 },
  { id: 'backup', titleFa: 'پشتیبان و بازیابی تنظیمات', desired: 'active', requires: [], dependsOn: ['core-host'], priority: 90 },
  { id: 'vpn', titleFa: 'VPN', desired: 'inactive', requires: ['vpn-engine'], dependsOn: ['core-host'], priority: 100 },
  { id: 'wifi-cellular', titleFa: 'Wi-Fi و سلولار D5H/X28', desired: 'disabled', requires: ['hardware-d5h-x28'], dependsOn: [], priority: 110 },
]);

function defaultDesiredState() {
  return DEFAULT_SERVICES.map((s) => ({
    id: s.id, titleFa: s.titleFa, desired: s.desired,
    requires: [...s.requires], dependsOn: [...s.dependsOn], priority: s.priority,
  }));
}

// ------------------------------------------------------------- validation
// Normalise caller input, copying ONLY whitelisted fields so secrets or
// arbitrary config in the input are never echoed back in a report.
function normalizeDesired(input, c) {
  if (!Array.isArray(input)) {
    c.error('desired', 'DESIRED_NOT_ARRAY', 'desired must be an array of services');
    return [];
  }
  if (input.length > MAX_SERVICES) {
    c.error('desired', 'TOO_MANY_SERVICES', `at most ${MAX_SERVICES} services`);
    return [];
  }
  const seen = new Set();
  const out = [];
  input.forEach((raw, i) => {
    if (!isPlainObject(raw) || typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id)) {
      c.error(`desired[${i}].id`, 'INVALID_SERVICE_ID', 'service id must match [A-Za-z0-9._-] (1-64 chars)');
      return;
    }
    if (seen.has(raw.id)) {
      c.error(`desired[${i}].id`, 'DUPLICATE_SERVICE', `duplicate service id: ${raw.id}`);
      return;
    }
    seen.add(raw.id);
    const desired = raw.desired ?? 'inactive';
    if (!DESIRED_STATES.includes(desired)) {
      c.error(`desired[${i}].desired`, 'INVALID_DESIRED_STATE',
        `desired must be one of ${DESIRED_STATES.join('/')}`);
      return;
    }
    const strList = (v, field) => {
      if (v === undefined) return [];
      if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || !ID_PATTERN.test(x))) {
        c.error(`desired[${i}].${field}`, 'INVALID_LIST', `${field} must be an array of ids`);
        return [];
      }
      return [...new Set(v)];
    };
    out.push({
      id: raw.id,
      titleFa: typeof raw.titleFa === 'string' ? raw.titleFa.slice(0, 120) : raw.id,
      desired,
      requires: strList(raw.requires, 'requires'),
      dependsOn: strList(raw.dependsOn, 'dependsOn'),
      priority: Number.isInteger(raw.priority) ? raw.priority : 1000,
    });
  });
  for (const s of out) {
    for (const dep of s.dependsOn) {
      if (!seen.has(dep)) c.error(`desired.${s.id}.dependsOn`, 'UNKNOWN_DEPENDENCY',
        `${s.id} depends on unknown service ${dep}`);
      if (dep === s.id) c.error(`desired.${s.id}.dependsOn`, 'SELF_DEPENDENCY',
        `${s.id} cannot depend on itself`);
    }
  }
  return out;
}

// Actual state: array of {id, state} or a map {id: state | {state}}.
// Missing entry => 'unknown' (never assumed). Invalid state => error.
function normalizeActual(input, c) {
  const map = new Map();
  const put = (id, state, path) => {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
      c.error(path, 'INVALID_SERVICE_ID', 'actual entry id is invalid');
      return;
    }
    const s = typeof state === 'string' ? state.toLowerCase() : state;
    if (!ACTUAL_STATES.includes(s)) {
      c.error(path, 'INVALID_ACTUAL_STATE', `actual state must be one of ${ACTUAL_STATES.join('/')}`);
      return;
    }
    map.set(id, s);
  };
  if (input === undefined || input === null) return map;
  if (Array.isArray(input)) {
    input.forEach((raw, i) => {
      if (isPlainObject(raw)) put(raw.id, raw.state, `actual[${i}].state`);
      else c.error(`actual[${i}]`, 'INVALID_ACTUAL_ENTRY', 'actual entries must be {id, state}');
    });
  } else if (isPlainObject(input)) {
    for (const [id, v] of Object.entries(input)) {
      put(id, isPlainObject(v) ? v.state : v, `actual.${id}`);
    }
  } else {
    c.error('actual', 'INVALID_ACTUAL', 'actual must be an array or an object map');
  }
  return map;
}

// Capability value: only explicit `true` counts as available. false is
// 'unsupported'; anything else (missing, 'UNKNOWN', junk) is 'unknown'.
// Both non-true values block — unknown is not permission.
function capabilityStatus(capabilities, name) {
  if (!isPlainObject(capabilities) || !(name in capabilities)) return 'unknown';
  if (capabilities[name] === true) return 'available';
  if (capabilities[name] === false) return 'unsupported';
  return 'unknown';
}

function checkCapabilities(desired, capabilities) {
  const c = makeCollector();
  const services = normalizeDesired(desired, c);
  const items = services.map((s) => {
    const checks = s.requires.map((name) => ({ capability: name, status: capabilityStatus(capabilities, name) }));
    const blockedBy = checks.filter((x) => x.status !== 'available').map((x) => x.capability);
    return {
      id: s.id, desired: s.desired, checks, blockedBy,
      ok: s.desired !== 'active' || blockedBy.length === 0,
    };
  });
  return { ok: c.errors.length === 0 && items.every((i) => i.ok), errors: c.errors, items };
}

// ---------------------------------------------------------- reconciliation
/**
 * reconcileStartup({desired, actual, capabilities}) -> report
 * Per service: status IN_SYNC | DRIFT | BLOCKED | UNKNOWN | UNAVAILABLE |
 * DISABLED, action none | start | stop | restart | investigate, and
 * `active` true ONLY when actual === 'active'. Nothing is applied.
 */
function reconcileStartup(input = {}) {
  const c = makeCollector();
  const src = isPlainObject(input) ? input : {};
  const services = normalizeDesired(src.desired ?? defaultDesiredState(), c);
  const actual = normalizeActual(src.actual, c);
  const byId = new Map(services.map((s) => [s.id, s]));

  // Topological order (dependencies first, then priority, then id).
  // A cycle is an error and yields no plan — never a guessed order.
  const ordered = [];
  const mark = new Map(); // id -> 'visiting' | 'done'
  let cycle = false;
  const visit = (s) => {
    if (mark.get(s.id) === 'done') return;
    if (mark.get(s.id) === 'visiting') { cycle = true; return; }
    mark.set(s.id, 'visiting');
    for (const dep of s.dependsOn) if (byId.has(dep)) visit(byId.get(dep));
    mark.set(s.id, 'done');
    ordered.push(s);
  };
  [...services].sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id)).forEach(visit);
  if (cycle) c.error('desired', 'DEPENDENCY_CYCLE', 'service dependencies contain a cycle');

  const itemById = new Map();
  const items = ordered.map((s) => {
    const actualState = actual.has(s.id) ? actual.get(s.id) : 'unknown';
    const checks = s.requires.map((name) => ({ capability: name, status: capabilityStatus(src.capabilities, name) }));
    const blockedBy = checks.filter((x) => x.status !== 'available').map((x) => x.capability);
    const depBlocked = s.dependsOn.filter((dep) => {
      const d = itemById.get(dep);
      // A dependency satisfies startup only if it is actually active now,
      // or is itself planned to start (DRIFT + start/restart) unblocked.
      return !(d && (d.actual === 'active' || d.action === 'start' || d.action === 'restart'));
    });

    let status; let action; let reasonFa;
    if (s.desired === 'disabled') {
      status = 'DISABLED'; action = actualState === 'active' ? 'stop' : 'none';
      reasonFa = 'در وضعیت مطلوب غیرفعال است؛ راه‌اندازی نمی‌شود.';
    } else if (actualState === 'unknown' || actualState === 'unavailable') {
      status = actualState.toUpperCase(); action = 'investigate';
      reasonFa = 'وضعیت واقعی معلوم نیست؛ فعال فرض نمی‌شود و اول باید بررسی شود.';
    } else if (s.desired === 'active' && blockedBy.length > 0) {
      status = 'BLOCKED'; action = 'none';
      reasonFa = `قابلیت لازم تأیید نشده است: ${blockedBy.join('، ')}؛ راه‌اندازی مسدود است.`;
    } else if (s.desired === 'active' && depBlocked.length > 0 && actualState !== 'active') {
      status = 'BLOCKED'; action = 'none';
      reasonFa = `وابستگی آماده نیست: ${depBlocked.join('، ')}؛ راه‌اندازی مسدود است.`;
    } else if (s.desired === 'active' && actualState === 'active') {
      status = 'IN_SYNC'; action = 'none';
      reasonFa = 'مطلوب و واقعی هر دو فعال‌اند.';
    } else if (s.desired === 'active' && actualState === 'inactive') {
      status = 'DRIFT'; action = 'start';
      reasonFa = 'مطلوب فعال است ولی واقعی غیرفعال است؛ فعال گزارش نمی‌شود.';
    } else if (s.desired === 'active' && actualState === 'failed') {
      status = 'DRIFT'; action = 'restart';
      reasonFa = 'سرویس خطا داده است؛ راه‌اندازی مجدد لازم است و تا تأیید وضعیت، فعال نیست.';
    } else if (s.desired === 'inactive' && actualState === 'active') {
      status = 'DRIFT'; action = 'stop';
      reasonFa = 'مطلوب غیرفعال است ولی واقعی فعال است.';
    } else { // desired inactive, actual inactive/failed
      status = 'IN_SYNC'; action = 'none';
      reasonFa = 'مطلوب و واقعی هر دو غیرفعال‌اند.';
    }

    const item = {
      id: s.id, titleFa: s.titleFa, desired: s.desired, actual: actualState,
      active: actualState === 'active', // the only honest source of "active"
      status, action, blockedBy, dependsOn: [...s.dependsOn], reasonFa,
    };
    itemById.set(s.id, item);
    return item;
  });

  const count = (fn) => items.filter(fn).length;
  const summary = {
    total: items.length,
    active: count((i) => i.active),
    inSync: count((i) => i.status === 'IN_SYNC'),
    drift: count((i) => i.status === 'DRIFT'),
    blocked: count((i) => i.status === 'BLOCKED'),
    unknown: count((i) => i.status === 'UNKNOWN' || i.status === 'UNAVAILABLE'),
    disabled: count((i) => i.status === 'DISABLED'),
  };
  const ok = c.errors.length === 0;
  return {
    ok, labOnly: true, applied: false, hostNetworkChange: false,
    errors: c.errors, summary, items,
    // Converged only when everything desired-active is verified active and
    // nothing is drifted/blocked/unknown. Never true on hope.
    converged: ok && summary.drift === 0 && summary.blocked === 0 && summary.unknown === 0,
  };
}

// ---------------------------------------------------------------- restart
/**
 * assessRestart({id, before, after}) — the restart honesty gate.
 * `active`/`claim` say active ONLY if the observed post-restart state is
 * exactly 'active'. Inactive/failed/unknown/unavailable/missing post-state
 * is reported as not active, however the restart itself was requested.
 */
function assessRestart(input = {}) {
  const src = isPlainObject(input) ? input : {};
  const norm = (v) => (typeof v === 'string' && ACTUAL_STATES.includes(v.toLowerCase())
    ? v.toLowerCase() : 'unknown');
  const before = norm(src.before);
  const after = norm(src.after);
  const active = after === 'active';
  const status = active ? 'ACTIVE_VERIFIED'
    : after === 'inactive' ? 'RESTART_NOT_ACTIVE'
      : after === 'failed' ? 'RESTART_FAILED'
        : after === 'unavailable' ? 'RESTART_UNAVAILABLE' : 'RESTART_UNKNOWN';
  return {
    id: typeof src.id === 'string' && ID_PATTERN.test(src.id) ? src.id : null,
    before, after, active,
    claim: active ? 'active' : 'not-active',
    status,
    messageFa: active
      ? 'راه‌اندازی مجدد انجام شد و وضعیت فعال تأیید شده است.'
      : 'بعد از راه‌اندازی مجدد، سرویس فعال تأیید نشده است؛ فعال گزارش نمی‌شود.',
  };
}

// ------------------------------------------------------------- startup plan
/**
 * buildStartupPlan(reconcileInput) -> unified, ordered, dry-run plan.
 * One plan for the whole gateway: preflight -> per-service actions in
 * dependency order -> verify -> report. Every step is data with
 * executes:false and mutatesHostNetwork:false; this module runs none of it.
 */
function buildStartupPlan(input = {}) {
  const report = reconcileStartup(input);
  const steps = [];
  const push = (phase, id, titleFa, command) => steps.push({
    order: steps.length + 1, phase, id, titleFa, command,
    executes: false, dryRun: true, mutatesHostNetwork: false, requiresApproval: phase === 'apply',
  });

  push('preflight', 'capability-check', 'بررسی قابلیت‌ها و وضعیت مطلوب/واقعی',
    'node product/gateway/lab-start.cjs --check');
  push('preflight', 'version-manifest', 'نمایش مانیفست نسخه (کاندید، غیرقابل نصب)',
    'node product/gateway/startup.cjs --manifest');

  if (report.ok) {
    for (const item of report.items) {
      if (item.action === 'start' || item.action === 'restart' || item.action === 'stop') {
        // Lab service control is expressed as a plan intent for the lab
        // guest/core host, never as a host command.
        push('apply', `${item.action}:${item.id}`,
          `${item.action === 'stop' ? 'توقف' : item.action === 'restart' ? 'راه‌اندازی مجدد' : 'راه‌اندازی'} ${item.titleFa} (فقط مهمان آزمایشگاهی)`,
          `lab-guest service ${item.action} ${item.id}`);
      } else if (item.action === 'investigate') {
        push('preflight', `investigate:${item.id}`,
          `بررسی وضعیت نامشخص ${item.titleFa} پیش از هر اقدام`,
          `lab-guest service status ${item.id}`);
      }
      // BLOCKED / DISABLED / IN_SYNC services get no apply step at all.
    }
  }
  push('verify', 'verify-actual', 'بازخوانی وضعیت واقعی و تطبیق دوباره (فعال فقط با تأیید واقعی)',
    'node product/gateway/startup.cjs --plan');
  push('report', 'startup-report', 'گزارش راه‌اندازی بدون راز',
    'node product/gateway/startup.cjs --checklist');

  const validation = validatePlanCommands(steps);
  return {
    ok: report.ok && validation.ok, labOnly: true, applied: false,
    hostNetworkChange: false, version: VERSION,
    reconciliation: report, steps, validation,
  };
}

// Reject any plan step that would mutate host networking or the host.
function validatePlanCommands(steps) {
  const violations = [];
  for (const step of Array.isArray(steps) ? steps : []) {
    const command = isPlainObject(step) && typeof step.command === 'string' ? step.command : '';
    if (!command || HOST_MUTATION_PATTERN.test(command) || step.mutatesHostNetwork === true) {
      violations.push({ id: step && step.id ? step.id : null, command,
        code: 'HOST_MUTATION_FORBIDDEN' });
    }
  }
  return { ok: violations.length === 0, violations };
}

// ---------------------------------------------------------- version manifest
const KNOWN_LIMITATIONS = Object.freeze([
  { id: 'lab-only', titleFa: 'فقط آزمایشگاهی (LAB_ONLY)',
    detailFa: 'هیچ فلش، ریبوت، تغییر تنظیمات یا تماس با مودم واقعی D5H/X28 انجام نمی‌شود.' },
  { id: 'hardware-unknown', titleFa: 'سخت‌افزار تأیید نشده',
    detailFa: 'سازگاری با GreenPacket D5H-EA62 و ZLT X28 روی سخت‌افزار واقعی UNKNOWN است.' },
  { id: 'not-installable', titleFa: 'قابل نصب نیست',
    detailFa: 'v0.1.0-alpha فقط کاندید آزمایشگاهی است؛ نصاب، ایمیج و مسیر ارتقا وجود ندارد.' },
  { id: 'no-recovery-image', titleFa: 'بازیابی مستقل تأیید نشده',
    detailFa: 'ایمیج بازیابی مستقل و دروازه‌های بازیابی D5H هنوز تأیید نشده‌اند.' },
  { id: 'engines-unverified', titleFa: 'موتورهای شبکه تأیید نشده',
    detailFa: 'Multi-WAN/DNS/Firewall/QoS/VPN در حد اعتبارسنجی و پیش‌نمایش‌اند؛ اعمال روی شبکه واقعی تأیید نشده است.' },
  { id: 'backup-no-secrets', titleFa: 'پشتیبان بدون راز',
    detailFa: 'پشتیبان تنظیمات رازها را ندارد و بازیابی کامل (Full Recovery) نیست؛ امضای بسته هم هنوز نیست.' },
  { id: 'no-browser-e2e', titleFa: 'E2E مرورگر اجرا نشده',
    detailFa: 'تست مرورگر سرتاسری در این محیط اجرا نشده؛ تست واحد و شبیه‌سازی جای آن را گرفته‌اند.' },
]);

function buildVersionManifest(overrides = {}) {
  const o = isPlainObject(overrides) ? overrides : {};
  return {
    name: 'HomeNet OS',
    version: VERSION,
    channel: 'alpha',
    candidate: true,
    // Forced: a caller claiming installable:true is overridden, not trusted.
    installable: false,
    installableOverridden: o.installable === true,
    labOnly: true,
    targets: ['GreenPacket D5H-EA62', 'ZLT X28'],
    hardware: { 'D5H-EA62': 'UNKNOWN', 'ZLT X28': 'UNKNOWN' },
    artifacts: [], // no installer/image exists for this candidate
    knownLimitations: KNOWN_LIMITATIONS.map((l) => l.id),
    noteFa: 'نسخه کاندید آزمایشگاهی؛ قابل نصب روی مودم نیست و نباید به‌عنوان انتشار نهایی معرفی شود.',
  };
}

// ---------------------------------------------------------- release checklist
const RELEASE_CHECKLIST = Object.freeze([
  { id: 'tests-green', titleFa: 'همه تست‌های واحد و Smoke سبز', required: true },
  { id: 'startup-reconcile-verified', titleFa: 'تطبیق راه‌اندازی desired/actual و صداقت restart تأیید شده', required: true },
  { id: 'capability-registry-honest', titleFa: 'رجیستری قابلیت صادقانه (UNKNOWN برای سخت‌افزار)', required: true },
  { id: 'backup-restore-verified', titleFa: 'پشتیبان/بازگردانی تراکنشی و LKG تأیید شده', required: true },
  { id: 'browser-e2e', titleFa: 'E2E مرورگر روی پنل اجرا شده', required: true },
  { id: 'recovery-gates', titleFa: 'دروازه‌های بازیابی و ایمیج بازیابی مستقل تأیید شده', required: true },
  { id: 'hardware-d5h', titleFa: 'تأیید روی سخت‌افزار واقعی D5H-EA62', required: true },
  { id: 'hardware-x28', titleFa: 'تأیید روی سخت‌افزار واقعی ZLT X28', required: true },
  { id: 'signed-artifacts', titleFa: 'آرتیفکت امضاشده و نصاب/مسیر ارتقا', required: true },
  { id: 'human-approval', titleFa: 'تأیید انسانی انتشار (Owner)', required: true },
]);

/**
 * evaluateReleaseChecklist(evidence) — evidence: {checklistId: true} only
 * counts when explicitly true. Even a complete checklist cannot make this
 * candidate installable: readyForInstall also requires manifest.installable.
 */
function evaluateReleaseChecklist(evidence = {}) {
  const ev = isPlainObject(evidence) ? evidence : {};
  const manifest = buildVersionManifest();
  const items = RELEASE_CHECKLIST.map((item) => ({
    ...item, status: ev[item.id] === true ? 'done' : 'pending',
  }));
  const blockers = items.filter((i) => i.required && i.status !== 'done').map((i) => i.id);
  if (!manifest.installable) blockers.push('manifest-not-installable');
  return {
    version: VERSION, candidate: true, installable: false,
    items, blockers,
    checklistComplete: items.every((i) => !i.required || i.status === 'done'),
    readyForInstall: false, // gated by installable:false for v0.1.0-alpha
    noteFa: 'تا وقتی مانیفست installable=false است، انتشار قابل نصب اعلام نمی‌شود؛ حتی با چک‌لیست کامل.',
  };
}

// ------------------------------------------------------------------- E2E
/**
 * simulateStartupE2E({desired, actualBefore, actualAfter, capabilities})
 * Pure end-to-end simulation: reconcile -> plan -> restart assessment for
 * every planned restart/start -> re-reconcile against actualAfter ->
 * manifest + checklist. The final report claims active only for services
 * whose simulated post-state is actually 'active'.
 */
function simulateStartupE2E(scenario = {}) {
  const src = isPlainObject(scenario) ? scenario : {};
  const desired = src.desired ?? defaultDesiredState();
  const plan = buildStartupPlan({ desired, actual: src.actualBefore, capabilities: src.capabilities });
  const beforeMap = normalizeActual(src.actualBefore, makeCollector());
  const afterMap = normalizeActual(src.actualAfter, makeCollector());

  const restarts = plan.steps
    .filter((s) => s.phase === 'apply' && (s.id.startsWith('start:') || s.id.startsWith('restart:')))
    .map((s) => {
      const id = s.id.split(':')[1];
      return assessRestart({
        id,
        before: beforeMap.get(id) ?? 'unknown',
        after: afterMap.get(id) ?? 'unknown',
      });
    });

  const final = reconcileStartup({ desired, actual: src.actualAfter, capabilities: src.capabilities });
  return {
    ok: plan.ok && final.ok, labOnly: true, applied: false, hostNetworkChange: false,
    simulated: true, version: VERSION,
    plan, restarts, final,
    manifest: buildVersionManifest(),
    checklist: evaluateReleaseChecklist(src.evidence),
    // Honest headline: converged only on verified actual state.
    converged: final.converged,
    activeServices: final.items.filter((i) => i.active).map((i) => i.id),
  };
}

// -------------------------------------------------------------------- CLI
const USAGE = 'Usage: node product/gateway/startup.cjs [--manifest|--checklist|--plan]\n'
  + 'LAB_ONLY dry-run: prints JSON only. Executes nothing, changes no host network, contacts no modem.';

function main(argv = process.argv.slice(2), { log = console.log, error = console.error } = {}) {
  const arg = argv[0] ?? '--plan';
  if (arg === '--help' || arg === '-h') { log(USAGE); return 0; }
  if (argv.length > 1 || !['--manifest', '--checklist', '--plan'].includes(arg)) {
    error(`startup: unknown option: ${argv.join(' ')}`); error(USAGE); return 2;
  }
  const out = arg === '--manifest' ? buildVersionManifest()
    : arg === '--checklist' ? evaluateReleaseChecklist()
      : buildStartupPlan({}); // default desired vs unknown actual: honest UNKNOWNs
  log(JSON.stringify(out, null, 2));
  return 0;
}

if (require.main === module) process.exitCode = main();

module.exports = {
  VERSION, DESIRED_STATES, ACTUAL_STATES, DEFAULT_SERVICES, KNOWN_LIMITATIONS,
  RELEASE_CHECKLIST, defaultDesiredState, capabilityStatus, checkCapabilities,
  reconcileStartup, assessRestart, buildStartupPlan, validatePlanCommands,
  buildVersionManifest, evaluateReleaseChecklist, simulateStartupE2E, main,
};
