import json
import threading
import unittest
from urllib.request import urlopen, Request
from urllib.error import HTTPError
from http.server import ThreadingHTTPServer
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "lab"))
import mock_modem_api

class MockApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), mock_modem_api.Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.base = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def get_json(self, path):
        with urlopen(self.base + path, timeout=2) as response:
            return response.status, json.loads(response.read().decode())

    def test_health_is_lab_only(self):
        status, body = self.get_json("/health")
        self.assertEqual(status, 200)
        self.assertEqual(body["mode"], "LAB_ONLY")
        self.assertFalse(body["hardware_connected"])

    def test_status_is_synthetic(self):
        status, body = self.get_json("/api/status")
        self.assertEqual(status, 200)
        self.assertEqual(body["device"]["model"], "LAB-MOCK")
        self.assertFalse(body["device"]["hardware_connected"])
        self.assertEqual(body["sim"]["iccid"], "SYNTHETIC-NOT-REAL")

    def test_unknown_path(self):
        with self.assertRaises(HTTPError) as ctx:
            urlopen(self.base + "/missing", timeout=2)
        self.assertEqual(ctx.exception.code, 404)

    def test_post_is_read_only(self):
        req = Request(self.base + "/api/status", data=b"{}", method="POST")
        with self.assertRaises(HTTPError) as ctx:
            urlopen(req, timeout=2)
        self.assertEqual(ctx.exception.code, 405)

if __name__ == "__main__":
    unittest.main()
