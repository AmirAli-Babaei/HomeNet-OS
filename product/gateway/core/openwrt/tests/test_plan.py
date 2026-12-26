"""The offline installation plan: nothing unknown passes, and today every plan is blocked."""
import contextlib
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

OPENWRT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(OPENWRT), str(OPENWRT.parent), str(OPENWRT.parent / 'tests'), str(OPENWRT / 'tests')]
import hn_openwrt
import hn_plan
import test_compat
import test_openwrt

GATES = json.loads((OPENWRT.parents[3] / 'docs/devices/greenpacket-d5h-ea62/EVIDENCE_REGISTER.json').read_text(encoding='utf-8'))
FILES = [{'path': '/usr/lib/homenet/hn_router.py', 'bytes': 9000, 'sha256': '0' * 64}]
READY = {'recovery_gates': [{'id': 'GATE-01', 'status': 'SATISFIED'}]}


def report(memory='total=900000 available=500000', storage='90000', arch='aarch64', kernel='4.19.205', **kw):
    kw.setdefault('off', test_compat.VENDOR)
    text = test_compat.report(kernel, **kw).replace('aarch64', arch)
    return f'{text}\nmemory_kb {memory}\noverlay_free_kb {storage}\ndnsmasq yes\npython3 yes\nubus yes\nip_uidrange yes\nflow_offloading off\n'


class Plan(unittest.TestCase):
    def plan(self, text=None, dump=None, settings=None, files=FILES, evidence=READY, allowed=True):
        profiles = {n: {**p, 'installable': allowed} for n, p in hn_openwrt.PROFILES.items()}
        with mock.patch.object(hn_openwrt, 'PROFILES', profiles):
            return hn_plan.plan(report() if text is None else text, dump or test_openwrt.dump(), settings or test_openwrt.SETTINGS, files, evidence)

    def only(self, name, **kw):
        got = self.plan(**kw)
        self.assertEqual(got['verdict'], 'BLOCKED')
        self.assertEqual([c['check'] for c in got['checks'] if c['status'] != 'PASS'], [name], got['blockers'])

    def test_control_everything_known_and_good(self):
        got = self.plan()
        self.assertEqual((got['verdict'], got['blockers'], got['applied']), ('READY', [], False))
        self.assertFalse(got['trueBonding'])

    def test_real_profiles_and_the_real_register_are_blocked(self):
        for name in hn_openwrt.PROFILES:
            got = hn_plan.plan(report(), test_openwrt.dump(), {**test_openwrt.SETTINGS, 'profile': name}, FILES, GATES)
            self.assertEqual([c['check'] for c in got['checks'] if c['status'] != 'PASS'], ['recovery', 'permission'], name)

    def test_needs_budget_and_upgrade_are_told(self):
        got = self.plan(report(memory='total=9 available=70000').replace('dnsmasq yes', 'dnsmasq no'))
        rows = {r['program']: r['present'] for r in got['dependencies']}
        self.assertEqual((rows['python3'], rows['dnsmasq'], rows['xray']), (True, False, None if 'xray ' not in report() else rows['xray']))
        self.assertEqual(got['budget']['memoryKiB'], {'free': 70000, 'needed': hn_plan.MEMORY_KB})
        steps = [s['do'] for s in got['upgrade']['steps']]
        self.assertLess(steps.index('homenet-setup disable'), steps.index('install the new package'))
        self.assertFalse(got['applied'])

    def test_each_problem_blocks_by_itself(self):
        self.only('architecture', text=report(arch='mips'))
        self.only('kernel', text=report(kernel='5.4.200'))
        self.only('kernel_features', text=report(off=(*test_compat.VENDOR, 'IFB')))
        self.only('kernel_features', text=report().replace('hw_nat not_loaded', 'hw_nat loaded'))
        self.only('programs', text=report().replace('python3 yes', 'python3 no'))
        for name, good, bads in (('ip_uidrange', 'yes', ('no', '')), ('flow_offloading', 'off', ('on', 'unknown', ''))):
            for bad in bads:
                self.only(name, text=report().replace(f'{name} {good}', f'{name} {bad}' if bad else ''))
        self.only('memory', text=report(memory='total=200000 available=20000'))
        self.only('memory', text=report(memory='total= available='))
        self.only('storage', text=report(storage='100'))
        self.only('storage', text=report(storage=''))
        self.only('interfaces', dump=test_openwrt.dump(up=False))
        self.only('interfaces', dump={'interface': []})
        self.only('package', files=[])
        self.only('recovery', evidence={})
        self.only('recovery', evidence={'recovery_gates': [*READY['recovery_gates'], {'id': 'GATE-02', 'status': 'PARTIAL'}]})
        self.only('permission', allowed=False)

    def test_empty_report_passes_nothing_about_the_device(self):
        got = self.plan(text='')
        self.assertEqual({c['check'] for c in got['checks'] if c['status'] == 'PASS'}, {'interfaces', 'package', 'recovery', 'permission'})

    def test_plan_holds_no_address(self):
        got = json.dumps(self.plan())
        for secret in ('10.64.0.9', '2001:db8:1::', '192.168.1.1', '192.0.2.53'):
            self.assertNotIn(secret, got)

    @unittest.skipUnless(shutil.which('sh') and sys.platform != 'win32', 'needs a POSIX system')
    def test_command_line_on_the_real_package(self):
        with tempfile.TemporaryDirectory() as d:
            d = Path(d)
            subprocess.run(['sh', str(OPENWRT / 'install-files.sh'), str(d / 'root')], check=True)
            (d / 'report').write_text(report())
            (d / 'dump').write_text(json.dumps(test_openwrt.dump()))
            before = sorted((p, p.stat().st_mtime_ns) for p in d.rglob('*'))
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                code = hn_plan.main(['--report', str(d / 'report'), '--dump', str(d / 'dump'), '--router', str(d / 'root/etc/homenet/router.json'), '--package', str(d / 'root'),
                                     '--evidence', str(OPENWRT.parents[3] / 'docs/devices/greenpacket-d5h-ea62/EVIDENCE_REGISTER.json')])
            got = json.loads(out.getvalue())
            self.assertEqual((code, got['verdict']), (3, 'BLOCKED'))
            self.assertEqual(before, sorted((p, p.stat().st_mtime_ns) for p in d.rglob('*')), 'the plan wrote something')
            self.assertIn('/usr/lib/homenet/hn_core.py', [f['path'] for f in got['deployment']['files']])
            self.assertEqual(got['rollback']['removes'], [f['path'] for f in got['deployment']['files']])


if __name__ == '__main__':
    unittest.main()
