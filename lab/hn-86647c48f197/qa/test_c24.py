import sys
import unittest

sys.path.insert(0, 'src')

import c24


class C24(unittest.TestCase):
    def test_bidirectional_5mb(self):
        rep = c24.run()
        c24.check(rep)
        for fam in ('v4', 'v6'):
            tv, ph = rep[fam]['tv'], rep[fam]['phone']
            # TV phase 1: T1 healthy -> full 5MB path proof.
            self.assertEqual(tv['sent'], tv['input'])
            self.assertEqual(tv['sent'], tv['accept'] + tv['denied'])
            self.assertEqual(tv['tx'], tv['peer'])
            self.assertEqual(tv['sink_delta'], tv['tx'] + tv['peer'])
            self.assertEqual(tv['duplicates'], 0)
            # TV phase 2: T1 logically absent -> deny, no leak.
            self.assertGreater(tv['sent2'], 0)
            self.assertEqual(tv['input2'], tv['sent2'])
            self.assertEqual(tv['denied2'], tv['sent2'])
            self.assertEqual(tv['accept2'], 0)
            self.assertEqual(tv['tx2'], 0)
            self.assertEqual(tv['peer2'], 0)
            self.assertEqual(tv['sink_delta2'], 0)
            self.assertEqual(tv['duplicates2'], 0)
            # Phone stays strict DSL throughout.
            self.assertEqual(ph['sent'], ph['input'])
            self.assertEqual(ph['sink_delta'], ph['tx'] + ph['peer'])
            self.assertEqual(ph['tx2'], ph['tx'])
            self.assertEqual(ph['sink_delta2'], ph['sink_delta'])
            self.assertEqual(ph['duplicates'], 0)
        self.assertTrue(rep['cleanup'])


if __name__ == '__main__':
    unittest.main()
