import pathlib
import sys
import unittest

sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from hn_n1_lab import assess_recovery,parse_ss


class RecoveryEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.events=[{'event':'down','mono':4,'paths':[1]},{'event':'up','mono':8,'paths':[1]}]
        self.progress=[{'at':3,'bytes':100},{'at':6,'bytes':200}]
        self.samples=[{'mono':8,'counters':{'hnn1c1':100},'sockets':{'paths':{}}},{'mono':9,'counters':{'hnn1c1':40000},'sockets':{'paths':{'1':{'localPort':123,'acked':20000}}}},{'mono':10,'counters':{'hnn1c1':80000},'sockets':{'paths':{'1':{'localPort':123,'acked':50000}}}}]

    def test_requires_progress_and_restored_path_bytes(self):
        self.assertEqual(assess_recovery(self.progress,self.samples,self.events,1)['outageBytesReceived'],100)
        with self.assertRaisesRegex(RuntimeError,'OUTAGE_PROGRESS_NOT_PROVEN'):
            assess_recovery(self.progress[:1],self.samples,self.events,1)
        with self.assertRaisesRegex(RuntimeError,'PATH_RECOVERY_NOT_PROVEN'):
            assess_recovery(self.progress,self.samples[:1]+[{'mono':10,'counters':{'hnn1c1':110}}],self.events,1)
        no_acks=[self.samples[0],self.samples[1],{'mono':10,'counters':{'hnn1c1':80000},'sockets':{'paths':{'1':{'localPort':123,'acked':20001}}}}]
        with self.assertRaisesRegex(RuntimeError,'RECOVERED_SUBFLOW_ACK_NOT_PROVEN'):
            assess_recovery(self.progress,no_acks,self.events,1)

    def test_ss_parses_only_identified_mptcp_subflow(self):
        out='tcp ESTAB 0 0 10.253.2.1:1234 10.253.2.2:49001\n cubic bytes_acked:30000 tcp-ulp-mptcp\nmptcp ESTAB 0 0 10.253.1.1:1234 10.253.1.2:49001\n subflows_total:2\n'
        self.assertEqual(parse_ss(out),{'subflowsTotal':2,'paths':{'2':{'localPort':1234,'acked':30000,'rttMs':None,'retransmittedBytes':0}}})


if __name__=='__main__':unittest.main()
