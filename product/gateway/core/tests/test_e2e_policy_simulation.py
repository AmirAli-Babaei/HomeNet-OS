"""End-to-end 24-hour LAB_ONLY simulation chaining all Track C policy modules."""
from datetime import datetime, timezone
from pathlib import Path
import sys
import unittest

CORE = Path(__file__).resolve().parents[1]
ROOT = CORE.parents[2]
sys.path[:0] = [str(CORE), str(ROOT / 'scripts')]

import check_release_report as crr
import hn_ab_state as ab
import hn_autorate as ar
import hn_band_lock as bl
import hn_dns_policy as dp
import hn_parental as pr
import hn_policy as pol
import hn_time_ipv6 as ti
import hn_wan_health as wh
import hn_wizard as wz


class EndToEndPolicySimulationTests(unittest.TestCase):
    def test_full_24h_multi_wan_lifecycle(self):
        # 1) First-run wizard: WAN stays closed until valid commit.
        wizard = wz.FirstRunWizard()
        self.assertFalse(wizard.wan_open)
        init = wizard.commit(
            admin_password='StrongLabPass#2026',
            salt='synthetic-salt',
            utc_offset_minutes=210,
            wan_mode='failover',
        )
        self.assertTrue(init['wanOpen'])

        # 2) Legacy config migration -> schema v2.
        migrated = wz.migrate_chain({'wanMode': 'failover', 'devices': []})
        self.assertEqual(migrated['schema_version'], 2)

        # 3) Time trust & IPv6 mode check before scheduling/accounting.
        self.assertEqual(ti.validate_ipv6_mode('slaac_ula'), 'slaac_ula')
        floor_ts = int(datetime(2026, 12, 26, 12, 0, tzinfo=timezone.utc).timestamp())
        self.assertTrue(ti.assess_clock_trust(floor_ts, min_valid_epoch_s=floor_ts - 3600)['trusted'])

        # 4) Unified Device -> Egress policy table.
        table = pol.validate_policy_table([
            {'deviceId': 1, 'egress': 'vpn', 'tunnels': [1, 2], 'onFailure': 'next_tunnel', 'qosKbit': 0},
            {'deviceId': 2, 'egress': 'wan', 'wanId': 1, 'onFailure': 'fallback_wan'},
        ])

        # 5) Multi-WAN health monitors: WAN1 flaps once (no switch), then drops -> WAN2 wins.
        m1 = wh.WanHealthMonitor(window=5, up_threshold=4, down_threshold=3, cooldown_rounds=2)
        m2 = wh.WanHealthMonitor(window=5, up_threshold=4, down_threshold=3, cooldown_rounds=2)
        for _ in range(5):
            m1.observe(True, True, 20.0)
            m2.observe(True, True, 35.0)
        self.assertEqual(wh.select_active_wan([1, 2], {1: m1, 2: m2}), 1)
        m1.observe(True, False, None)
        self.assertEqual(wh.select_active_wan([1, 2], {1: m1, 2: m2}), 1)  # anti-flap
        for _ in range(3):
            m1.observe(True, False, None)
        self.assertEqual(wh.select_active_wan([1, 2], {1: m1, 2: m2}), 2)

        # Resolve device egress after WAN1 loss & tunnel 1 loss.
        self.assertEqual(pol.resolve_device_egress(2, table, healthy_wans=[2])['target'], 2)
        self.assertEqual(pol.resolve_device_egress(1, table, healthy_wans=[2], healthy_tunnels=[2])['target'], 2)
        self.assertEqual(pol.resolve_device_egress(1, table, healthy_wans=[2], healthy_tunnels=[])['action'], 'block')

        # 6) Cellular bufferbloat autorate reacts under load.
        ctrl = ar.CakeAutorate(min_kbit=5000, max_kbit=40000, initial_kbit=20000, delay_threshold_ms=20.0)
        ctrl.step(rtt_ms=24.0, load_kbit=1000)
        shrunk = ctrl.step(rtt_ms=95.0, load_kbit=15000)
        self.assertEqual(shrunk['action'], 'shrink')
        self.assertLess(shrunk['rateKbit'], 20000)

        # 7) Split-DNS classification & poison detection.
        self.assertEqual(dp.classify_dns_query('portal.bank.example.ir', bank=('bank.example.ir',))[0], 'direct_ir')
        self.assertFalse(dp.assess_dns_answers(['10.10.34.35'])['ok'])
        self.assertFalse(dp.assess_dns_answers(['fe80::1'])['ok'])

        # 8) Parental schedule enforcement.
        p_pol = {'paused': False, 'quarantineUnknown': False, 'sleep': None, 'weeklyAllowed': {}}
        self.assertEqual(pr.evaluate_access(p_pol, now_epoch_s=floor_ts, utc_offset_minutes=210)[0], 'allow')
        self.assertEqual(pr.evaluate_access({**p_pol, 'paused': True}, now_epoch_s=floor_ts, utc_offset_minutes=210)[0], 'block')

        # 9) Band lock remains Auto by default and rolls back cleanly on transaction abort.
        caps = {'lte': ['B3', 'B7'], 'nr': ['N78'], 'cellLock': True}
        tx = bl.BandLockTransaction(sim=1)
        self.assertEqual(bl.default_profile(1)['mode'], 'auto')
        tx.stage({'sim': 1, 'mode': 'manual', 'lte': ['B3', 'B7'], 'nr': [], 'cell': None}, caps)
        self.assertEqual(tx.rollback()['mode'], 'auto')

        # 10) A/B slot state machine rolls back cleanly on failed candidate boot.
        sm = ab.ABSlotStateMachine(active='a', state_a='good', state_b='unverified', max_tries=2)
        sm.stage_candidate('b')
        sm.boot_candidate('b')
        self.assertEqual(sm.mark_failed_and_rollback()['active'], 'a')

        # 11) Final release gate report rejects fake hardware claim and passes clean LAB_ONLY report.
        report = {
            'mode': 'LAB_ONLY',
            'target': 'd5h-ea62',
            'hardwareVerified': False,
            'overall': 'PASS',
            'claims': [{'text': '24h multi-WAN lifecycle simulation passed offline', 'label': 'CONFIRMED'}],
            'gates': {
                'evidence_register': 'PASS',
                'hygiene_check': 'PASS',
                'recovery_readiness': 'PASS',
                'unit_tests': 'PASS',
            },
        }
        self.assertEqual(crr.validate_report(report), [])
        self.assertTrue(crr.validate_report({**report, 'hardwareVerified': True}))


if __name__ == '__main__':
    unittest.main()
