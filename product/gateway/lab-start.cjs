'use strict';
/**
 * LAB_ONLY one-command lab startup:  node product/gateway/lab-start.cjs
 *
 * Checks the runtime and every file the core host needs, creates the lab
 * config/log directories, then starts the existing core host (which boots
 * the isolated lab guest and serves the panel on 127.0.0.1). It installs
 * nothing, changes no host settings, touches no modem/hardware, and fails
 * with a clear, itemised error instead of pretending to start when a
 * dependency is missing.
 *
 * VPN runtime: $HOMENET_VPN_RUNTIME=real activates the real stack
 *          (runtime-factory.cjs) via core-host start(); unset keeps the
 *          honest default (process UNAVAILABLE, refresh 501);
 *          =unavailable removes the bridge. See vpn-runtime-startup.cjs.
 * Options: --port <0-65535>  (default: $HN_PORT or 0 = free port)
 *          --home <dir>      lab state dir (default: $HN_LAB_HOME or
 *                            <repo>/.homenet-lab); config/ and logs/ are
 *                            created inside it. Nothing is written elsewhere.
 *          --check           dependency/env check + create dirs, then exit
 *          --help
 * Stop with Ctrl+C / SIGTERM: graceful shutdown via the core host close().
 */
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..', '..');
const MIN_NODE_MAJOR = 18;

// Every file core-host.cjs loads at runtime (its own require graph + panel
// assets + the lab guest boot module it requires lazily in start()).
const REQUIRED_FILES = [
  'product/gateway/core/core-host.cjs',
  'product/gateway/core/panel.html',
  'product/gateway/core/panel.css',
  'product/gateway/core/panel.js',
  'product/gateway/core/panel-i18n.js',
  'product/gateway/backup.cjs',
  'product/gateway/vpn-runtime-startup.cjs',
  'product/gateway/config-backup.cjs',
  'product/subscription/parse.cjs',
  'product/subscription/core-bridge.cjs',
  'lab/gateway-qemu/core/vm.cjs',
];

function parseArgs(argv, env = process.env) {
  const opts = { port: null, home: null, check: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') opts.check = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--port') opts.port = argv[++i];
    else if (a.startsWith('--port=')) opts.port = a.slice(7);
    else if (a === '--home') opts.home = argv[++i];
    else if (a.startsWith('--home=')) opts.home = a.slice(7);
    else throw Error(`unknown option: ${a} (try --help)`);
  }
  const rawPort = opts.port ?? env.HN_PORT ?? '0';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw Error(`invalid port "${rawPort}": expected an integer 0-65535 (0 = pick a free port)`);
  }
  opts.port = port;
  opts.home = path.resolve(opts.home ?? env.HN_LAB_HOME ?? path.join(REPO_ROOT, '.homenet-lab'));
  return opts;
}

/** Pure check: returns {ok, problems[], missing[], dirs} without writing. */
function checkEnvironment({ root = REPO_ROOT, nodeVersion = process.versions.node, home } = {}) {
  const problems = [];
  const major = Number(String(nodeVersion).split('.')[0]);
  if (!Number.isInteger(major) || major < MIN_NODE_MAJOR) {
    problems.push(`Node.js >= ${MIN_NODE_MAJOR} required, found ${nodeVersion}`);
  }
  const missing = REQUIRED_FILES.filter((f) => !fs.existsSync(path.join(root, f)));
  for (const f of missing) problems.push(`missing required file: ${f}`);
  const dirs = home ? { home, config: path.join(home, 'config'), logs: path.join(home, 'logs') } : null;
  if (dirs) {
    for (const d of [dirs.home, dirs.config, dirs.logs]) {
      try {
        if (fs.existsSync(d) && !fs.statSync(d).isDirectory()) problems.push(`lab path exists but is not a directory: ${d}`);
      } catch (e) { problems.push(`cannot inspect lab path ${d}: ${e.message}`); }
    }
  }
  return { ok: problems.length === 0, problems, missing, dirs };
}

function ensureDirs(dirs) {
  for (const d of [dirs.home, dirs.config, dirs.logs]) fs.mkdirSync(d, { recursive: true });
  return dirs;
}

const USAGE = 'Usage: node product/gateway/lab-start.cjs [--port N] [--home DIR] [--check]\n'
  + 'LAB_ONLY: serves the panel on 127.0.0.1 via the isolated lab guest. No installer, no host changes, no modem contact.';

/**
 * Injectable for tests: startHost defaults to the real core host; log/error
 * default to console. Returns an exit code instead of calling process.exit.
 */
async function main(argv = process.argv.slice(2), { env = process.env, log = console.log, error = console.error, startHost, root = REPO_ROOT } = {}) {
  let opts;
  try { opts = parseArgs(argv, env); } catch (e) { error(`lab-start: ${e.message}`); error(USAGE); return 2; }
  if (opts.help) { log(USAGE); return 0; }
  let vpnMode;
  try { vpnMode = require('./vpn-runtime-startup.cjs').parseVpnRuntimeMode(env); }
  catch (e) { error(`lab-start: ${e.message}: HOMENET_VPN_RUNTIME must be unset, "real", or "unavailable". Nothing was started.`); return 2; }

  const report = checkEnvironment({ root, home: opts.home });
  if (!report.ok) {
    error('lab-start: cannot start the lab (LAB_ONLY). Problems found:');
    for (const p of report.problems) error(`  - ${p}`);
    if (report.missing.length) {
      error('The lab guest/core files above are not in this checkout, so there is nothing honest to start.');
      error('Restore the full repository tree (including lab/gateway-qemu/) and retry. Nothing was installed or changed.');
    }
    return 2;
  }
  try { ensureDirs(report.dirs); } catch (e) {
    error(`lab-start: cannot create lab directories under ${opts.home}: ${e.message}`);
    error('Pick a writable --home DIR (or set HN_LAB_HOME) and retry.');
    return 2;
  }
  log(`lab-start: environment OK (Node ${process.versions.node}); config dir: ${report.dirs.config}; log dir: ${report.dirs.logs}`);
  if (opts.check) { log('lab-start: --check passed; not starting the guest.'); return 0; }

  const start = startHost ?? require('./core/core-host.cjs').start;
  let session;
  try {
    session = await start({ port: opts.port, options: { env } });
  } catch (e) {
    error(`lab-start: lab guest failed to start: ${e.message}`);
    error('No panel is being served. Check the guest/QEMU lab setup; nothing on the host was changed.');
    return 1;
  }
  // Startup record without session keys or any secret.
  try {
    fs.appendFileSync(path.join(report.dirs.logs, 'lab-start.log'),
      `${new Date().toISOString()} started panel=${session.url} port=${opts.port}\n`);
  } catch { /* log dir is best-effort; the panel is already up */ }
  log(`Panel: ${session.url}`);
  log(`VPN runtime: ${session.vpnRuntime?.mode ?? vpnMode}${vpnMode === 'real' ? ' (real stack; tunnels start only via the panel/API)' : vpnMode === 'unavailable' ? ' (bridge removed, UNAVAILABLE)' : ' (process UNAVAILABLE, refresh unsupported)'}`);
  log(`Admin session key: ${session.tokens.admin}`);
  log(`Viewer session key: ${session.tokens.viewer}`);
  log('LAB_ONLY: isolated lab guest, not connected to a real modem. Press Ctrl+C to stop.');

  return await new Promise((resolve) => {
    let closing = false;
    let secondSignal = false;
    const end = (signal) => {
      if (closing) {
        // Never abandon the close()/stopAll await: report 130 only once
        // shutdown has actually settled.
        secondSignal = true;
        error('lab-start: second signal, waiting for shutdown to finish…');
        return;
      }
      closing = true;
      log(`lab-start: ${signal} received, shutting down gracefully…`);
      Promise.resolve(session.close()).then(
        () => { log('lab-start: stopped cleanly.'); resolve(secondSignal ? 130 : 0); },
        (e) => { error(`lab-start: shutdown error: ${e.message}`); resolve(secondSignal ? 130 : 1); },
      );
    };
    process.once('SIGINT', () => end('SIGINT'));
    process.once('SIGTERM', () => end('SIGTERM'));
    if (session.exit) session.exit.then(() => { if (!closing) { error('lab-start: lab guest exited unexpectedly.'); resolve(1); } });
  });
}

if (require.main === module) {
  main().then((code) => { process.exitCode = code; },
    (e) => { console.error(`lab-start: unexpected failure: ${e.message}`); process.exitCode = 1; });
}

module.exports = { REQUIRED_FILES, MIN_NODE_MAJOR, REPO_ROOT, parseArgs, checkEnvironment, ensureDirs, main };
