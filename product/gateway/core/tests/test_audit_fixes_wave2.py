"""Static regression checks for Wave 2 audit fixes (gateway/operational/d5h)."""
import ast
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[4]


class Wave2AuditFixTests(unittest.TestCase):
    def test_gateway_py_parses_and_handles_exit_and_fsync(self):
        src = (ROOT / 'product' / 'gateway' / 'gateway.py').read_text(encoding='utf-8')
        ast.parse(src)
        self.assertIn('os.fsync(f.fileno())', src)
        self.assertIn('except ProcessLookupError:', src)

    def test_operational_py_parses_and_handles_serial_eof_and_blocking(self):
        src = (ROOT / 'product' / 'gateway' / 'operational.py').read_text(encoding='utf-8')
        ast.parse(src)
        self.assertIn('except BlockingIOError:continue', src)
        self.assertIn('if not chunk:stop=True;break', src)

    def test_operational_host_uses_string_decoder_and_media_type_parsing(self):
        src = (ROOT / 'product' / 'gateway' / 'operational-host.cjs').read_text(encoding='utf-8')
        self.assertIn("StringDecoder", src)
        self.assertIn("decoder.write(data)", src)
        self.assertIn("split(';',1)[0]", src)

    def test_d5h_adapter_guards_null_response_body(self):
        src = (ROOT / 'product' / 'd5h' / 'adapter.cjs').read_text(encoding='utf-8')
        self.assertIn('if (!response.body || typeof response.body.getReader !== \'function\') fail(\'INVALID_RESPONSE\');', src)


if __name__ == '__main__':
    unittest.main()
