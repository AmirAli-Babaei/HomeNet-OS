#!/usr/bin/env python3
"""Synthetic, read-only modem API. Binds only to loopback; no physical device access."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json

MOCK = {
    "device": {"model": "LAB-MOCK", "mode": "synthetic", "hardware_connected": False},
    "cellular": {
        "registration": "registered",
        "technology": "5G-NR (simulated)",
        "operator": "LAB-OPERATOR",
        "apn": "lab.example",
        "signal_dbm": -78,
        "rsrp_dbm": -92,
        "rsrq_db": -10,
        "sinr_db": 18
    },
    "sim": {"present": True, "pin_required": False, "iccid": "SYNTHETIC-NOT-REAL"},
    "network": {"wan": "mock-wan0", "ipv4": "192.0.2.10", "ipv6": "2001:db8::10"}
}

class Handler(BaseHTTPRequestHandler):
    def _send(self, status, payload):
        data = json.dumps(payload, indent=2).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            self._send(200, {"ok": True, "mode": "LAB_ONLY", "hardware_connected": False})
        elif self.path == "/api/status":
            self._send(200, MOCK)
        elif self.path == "/api/bands":
            self._send(200, {"supported": ["n78", "n28", "B3", "B7"], "source": "synthetic-fixture"})
        else:
            self._send(404, {"error": "not_found", "path": self.path})

    def do_POST(self):
        self._send(405, {"error": "method_not_allowed", "read_only": True})

    def log_message(self, fmt, *args):
        print("[mock-api]", fmt % args)

if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
    print("LAB_ONLY mock API: http://127.0.0.1:8765")
    print("Synthetic data only. No modem connection. Ctrl+C to stop.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
