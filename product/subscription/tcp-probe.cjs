// LAB_ONLY: real TCP-connect probe for subscription nodes (competitor gap #3).
// Factory returns a probeOnce(node) compatible with probe.cjs runProbes().
// Safety: connects only to node.host:node.port from the user's own subscription;
// never sends credentials or payload, never logs/returns node.raw, and error
// messages carry only a generic code (no host/raw) so logs stay sanitized.
// UDP/QUIC protocols (hysteria2, tuic) cannot be judged by a TCP connect, so
// they fail fast as 'udp-protocol' instead of reporting a misleading latency.
'use strict';
const net = require('node:net');

const UDP_PROTOCOLS = new Set(['hysteria2', 'tuic']);
const DEFAULT_TIMEOUT_MS = 3000;

function probeError(code) { const e = new Error(code); e.code = code; return e; }

// opts: {timeoutMs, connect(host,port)->socket-like, nowMs()->number}
// connect is injectable for tests; default is a plain TCP connect, no payload.
function makeTcpProbe(opts = {}) {
  const timeoutMs = Number.isFinite(opts.timeoutMs) && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
  const connect = typeof opts.connect === 'function' ? opts.connect
    : (host, port) => net.connect({ host, port });
  const nowMs = typeof opts.nowMs === 'function' ? opts.nowMs : () => performance.now();

  return function tcpProbeOnce(node) {
    return new Promise((resolve, reject) => {
      if (!node || !node.valid || !node.host) return reject(probeError('invalid-node'));
      if (UDP_PROTOCOLS.has(node.protocol)) return reject(probeError('udp-protocol'));
      const port = Number(node.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) return reject(probeError('no-port'));
      let socket;
      try { socket = connect(node.host, port); } catch { return reject(probeError('connect-failed')); }
      const started = nowMs();
      let settled = false;
      const finish = (fn, val) => {
        if (settled) return; settled = true;
        clearTimeout(timer);
        try { socket.destroy(); } catch {}
        fn(val);
      };
      const timer = setTimeout(() => finish(reject, probeError('probe-timeout')), timeoutMs);
      if (timer.unref) timer.unref();
      socket.once('connect', () => finish(resolve, { latencyMs: Math.max(0, nowMs() - started) }));
      socket.once('error', () => finish(reject, probeError('connect-failed')));
    });
  };
}

module.exports = { makeTcpProbe, UDP_PROTOCOLS };
