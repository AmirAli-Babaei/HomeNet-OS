// LAB_ONLY: Real OS child_process supervision adapter for TunnelRuntime / MultiTunnelManager (WP04/WP05).
// Validates configs with real pinned Xray / sing-box binaries before starting, writes config with
// 0o600 permissions inside an owned temp dir, tracks real PIDs, captures bounded redacted stderr,
// performs graceful SIGTERM -> grace -> SIGKILL shutdown, and deletes temp files on stop/exit.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const net = require('node:net');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { redactText } = require('./security-guard.cjs');

// Engine names: startup env/registration use 'sing-box', config render
// uses 'singbox'; both must reach the same binary.
const isSingbox = (engine) => engine === 'singbox' || engine === 'sing-box';

function createBinaryValidator({ xrayBin = 'xray', singboxBin = 'sing-box', timeoutMs = 10_000 } = {}) {
  return function validateConfig(cfg) {
    if (!cfg || !cfg.engine || !cfg.config || typeof cfg.config !== 'object') {
      return { ok: false, error: 'config-invalid' };
    }
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hn-val-'));
    const file = path.join(tmpDir, 'config.json');
    try {
      fs.writeFileSync(file, JSON.stringify(cfg.config, null, 2), { mode: 0o600 });
      const res = cfg.engine === 'xray'
        ? spawnSync(xrayBin, ['run', '-test', '-config', file], { encoding: 'utf8', timeout: timeoutMs })
        : isSingbox(cfg.engine)
          ? spawnSync(singboxBin, ['check', '-c', file], { encoding: 'utf8', timeout: timeoutMs })
          : null;
      if (!res) return { ok: false, error: 'unsupported-engine' };
      // spawnSync does NOT throw on ENOENT: it returns {error, status:null}.
      // A missing binary is UNAVAILABLE, never a config verdict.
      if (res.error) {
        return { ok: false, error: res.error.code === 'ENOENT' ? 'binary-missing' : 'config-invalid' };
      }
      if (res.status === 0) return { ok: true };
      return { ok: false, error: 'config-invalid', detail: redactText((res.stderr || res.stdout || '').slice(-300)) };
    } catch (err) {
      return { ok: false, error: err.code === 'ENOENT' ? 'binary-missing' : 'config-invalid' };
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  };
}

function createRealProcessSpawner({ xrayBin = 'xray', singboxBin = 'sing-box', stopGraceMs = 1500 } = {}) {
  return async function spawnProcess(cfg, ctx) {
    const bin = cfg.engine === 'xray' ? xrayBin : isSingbox(cfg.engine) ? singboxBin : null;
    if (!bin) throw Object.assign(new Error('unsupported-engine'), { code: 'unsupported-engine' });

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `hn-rt-${ctx.id.replace(/[^a-z0-9_-]/gi, '')}-`));
    const file = path.join(dir, 'config.json');
    fs.writeFileSync(file, JSON.stringify(cfg.config, null, 2), { mode: 0o600 });

    const args = cfg.engine === 'xray' ? ['run', '-config', file] : ['run', '-c', file];
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderrTail = '';
    const appendRedacted = (chunk) => {
      stderrTail = redactText((stderrTail + chunk.toString('utf8')).slice(-1024));
    };
    child.stderr.on('data', appendRedacted);
    child.stdout.on('data', appendRedacted);

    let cleaned = false;
    const cleanupDir = () => {
      if (cleaned) return;
      cleaned = true;
      try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
    };

    let spawnError = null;
    const exited = new Promise((resolve) => {
      child.once('exit', (code, signal) => {
        cleanupDir();
        if (typeof ctx.onExit === 'function') ctx.onExit(code, signal);
        resolve({ code, signal });
      });
      child.once('error', (err) => {
        spawnError = err;
        cleanupDir();
        if (typeof ctx.onExit === 'function') ctx.onExit(-1, 'SPAWN_ERROR');
        resolve({ code: -1, signal: 'SPAWN_ERROR' });
      });
    });

    // Give the process a brief moment to fail immediately if port is busy/invalid.
    await new Promise((r) => setTimeout(r, 150));
    // Missing binary: spawn 'error' (ENOENT), not a crash of a real process.
    if (spawnError) {
      throw Object.assign(
        new Error(spawnError.code === 'ENOENT' ? 'binary-missing' : `process-crash:${stderrTail.slice(-120)}`),
        { code: spawnError.code === 'ENOENT' ? 'binary-missing' : 'process-crash' },
      );
    }
    if (child.exitCode !== null) {
      throw Object.assign(new Error(`process-crash:${stderrTail.slice(-120)}`), { code: 'process-crash' });
    }

    return {
      pid: child.pid,
      getStderrTail: () => stderrTail,
      async stop() {
        if (child.exitCode === null) {
          try { child.kill('SIGTERM'); } catch {}
          await Promise.race([exited, new Promise((r) => setTimeout(r, stopGraceMs))]);
          if (child.exitCode === null) {
            try { child.kill('SIGKILL'); } catch {}
            await Promise.race([exited, new Promise((r) => setTimeout(r, 500))]);
          }
        }
        cleanupDir();
      },
    };
  };
}

// Local SOCKS5 HTTP proof connectivity check (verifies actual payload transfer, not just PID alive).
function socks5PayloadCheck({ socksPort, targetHost = '127.0.0.1', targetPort, expectedText, timeoutMs = 4000 }) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const sock = net.connect({ host: '127.0.0.1', port: socksPort });
    let stage = 0;
    let buf = Buffer.alloc(0);
    let done = false;
    const finish = (res) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { sock.destroy(); } catch {}
      resolve(res);
    };
    const timer = setTimeout(() => finish({ ok: false, error: 'timeout' }), timeoutMs);
    sock.on('error', () => finish({ ok: false, error: 'connect-failed' }));
    sock.on('connect', () => sock.write(Buffer.from([0x05, 0x01, 0x00])));
    sock.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      if (stage === 0 && buf.length >= 2) {
        if (buf[0] !== 0x05 || buf[1] !== 0x00) return finish({ ok: false, error: 'socks-auth' });
        buf = buf.subarray(2);
        stage = 1;
        const octets = targetHost.split('.').map(Number);
        const req = Buffer.alloc(10);
        req[0] = 0x05; req[1] = 0x01; req[2] = 0x00; req[3] = 0x01;
        req[4] = octets[0]; req[5] = octets[1]; req[6] = octets[2]; req[7] = octets[3];
        req.writeUInt16BE(targetPort, 8);
        sock.write(req);
      }
      if (stage === 1 && buf.length >= 10) {
        if (buf[1] !== 0x00) return finish({ ok: false, error: `socks-connect-${buf[1]}` });
        buf = buf.subarray(10);
        stage = 2;
        sock.write(`GET / HTTP/1.0\r\nHost: ${targetHost}\r\n\r\n`);
      }
      if (stage === 2 && buf.toString('utf8').includes(expectedText)) {
        finish({ ok: true, latencyMs: Math.round((performance.now() - t0) * 100) / 100, bytes: buf.length });
      }
    });
    sock.on('end', () => finish({ ok: false, error: 'eof-before-proof' }));
  });
}

module.exports = {
  createBinaryValidator,
  createRealProcessSpawner,
  socks5PayloadCheck,
};
