// LAB_ONLY · INFERRED · Synthetic steady-state rates, no protocol or device measurements.
(() => {
  "use strict";

  // Mbps, ms, decimal kB, ms, percent, percent, availability.
  const defaults = {
    a: { rate: 100, rtt: 20, queue: 100, jitter: 3, loss: 1, degradation: 10, up: true },
    b: { rate: 40, rtt: 65, queue: 200, jitter: 8, loss: 2, degradation: 5, up: true },
    peer: 120, compatible: false, flows: 16
  };

  function options(input, base) {
    if (!input || typeof input !== "object" || Array.isArray(input) ||
        Object.keys(input).some(key => !Object.hasOwn(base, key))) {
      throw new TypeError("Invalid capacity options");
    }
    const result = { ...base, ...input };
    for (const [key, value] of Object.entries(result)) {
      if (typeof value !== typeof base[key]) throw new TypeError(key);
      if (typeof value === "number") {
        const max = key === "loss" || key === "degradation" ? 100 : 1_000_000;
        if (!Number.isFinite(value) || value < 0 || value > max) throw new RangeError(key);
      }
    }
    return result;
  }

  function link(input, base) {
    const { rate, rtt, queue, jitter, loss, degradation, up } = options(input, base);
    const service = up ? rate * (1 - degradation / 100) : 0;
    const effective = service * (1 - loss / 100);
    // One queued direction and one jitter allowance. Delay is separate from steady rate.
    const queueMs = effective > 0 ? 8 * queue / service : null;
    const delayMs = effective > 0 ? rtt + queueMs + jitter : null;
    if (delayMs !== null && !Number.isFinite(delayMs)) throw new RangeError("delayMs");
    return { effective, queueMs, delayMs, flows: 0, multi: 0 };
  }

  function simulate(input = {}) {
    const config = options(input, defaults);
    const { peer, compatible, flows } = config;
    if (!Number.isInteger(flows) || flows < 1 || flows > 10000) throw new RangeError("flows");
    const a = link(config.a, defaults.a);
    const b = link(config.b, defaults.b);
    const links = [a, b];
    const total = a.effective + b.effective;
    const single = Math.min(peer, Math.max(a.effective, b.effective));
    const bound = compatible ? Math.min(peer, total) : null;

    // Each new, saturated flow stays on one link. Prefer the larger resulting
    // per-flow share, using lower delay then input order to break ties.
    if (single > 0) {
      for (let i = 0; i < flows; i++) {
        const x = a.effective / (a.flows + 1);
        const y = b.effective / (b.flows + 1);
        const chosen = x > y || (x === y && a.delayMs <= b.delayMs) ? a : b;
        chosen.flows++;
      }
    }
    const active = (a.flows ? a.effective : 0) + (b.flows ? b.effective : 0);
    const multi = Math.min(peer, active);
    for (const path of links) {
      if (path.flows) path.multi = multi * (path.effective / active);
    }
    return { single, multi, bound, links };
  }

  const api = Object.freeze({ simulate });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.Capacity = api;
})();
