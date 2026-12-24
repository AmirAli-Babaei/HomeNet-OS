# LAB_ONLY · RED

## clockred · exit 1

`lab/d5h-ui-v4-e41c`

```powershell
node --permission --allow-fs-read=. clock.test.js
```

```text
✖ decimal rate cannot postpone fallback by a second, tiny debits accumulate at 1e12 MB (151.0676ms)
✔ A05 deterministic half-open start, end, whole-hour stop, immutable preview (41.7045ms)
✔ C25 one valid midnight and month transition, no grant on replay, rewind or clock failure (338.4283ms)
✔ both directions, price per GB, local exception and no duplicate debit (4.5867ms)
✖ expiry of health sample, sticky invalidation, shared rates and mandatory tunnel across fallback (35.9317ms)
✔ malformed clocks, overflow and bad durations fail before advancing (1.1624ms)
ℹ tests 6
ℹ suites 0
ℹ pass 4
ℹ fail 2
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 580.9409

✖ failing tests:

test at clock.test.js:29:1
✖ decimal rate cannot postpone fallback by a second, tiny debits accumulate at 1e12 MB (151.0676ms)
  AssertionError [ERR_ASSERTION]: 50000 vs 49962.5
      at close (D:\HomeNet OS\lab\d5h-ui-v4-e41c\clock.test.js:5:31)
      at compare (D:\HomeNet OS\lab\d5h-ui-v4-e41c\clock.test.js:18:5)
      at TestContext.<anonymous> (D:\HomeNet OS\lab\d5h-ui-v4-e41c\clock.test.js:33:11)
      at Test.runInAsyncScope (node:internal/test_runner/test:882:14)
      at Test.run (node:internal/test_runner/test:1432:25)
      at Test.start (node:internal/test_runner/test:1292:17)
      at startSubtestAfterBootstrap (node:internal/test_runner/harness:358:17) {
    generatedMessage: false,
    code: 'ERR_ASSERTION',
    actual: false,
    expected: true,
    operator: '==',
    diff: 'simple'
  }

test at clock.test.js:95:1
✖ expiry of health sample, sticky invalidation, shared rates and mandatory tunnel across fallback (35.9317ms)
  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
  + actual - expected
  
  + 1666666.6666666665
  - 2500000
  
      at TestContext.<anonymous> (D:\HomeNet OS\lab\d5h-ui-v4-e41c\clock.test.js:105:5)
      at Test.runInAsyncScope (node:internal/test_runner/test:882:14)
      at Test.run (node:internal/test_runner/test:1432:25)
      at Test.processPendingSubtests (node:internal/test_runner/test:1004:18)
      at Test.postRun (node:internal/test_runner/test:1572:19)
      at Test.run (node:internal/test_runner/test:1497:12)
      at async Test.processPendingSubtests (node:internal/test_runner/test:1004:7) {
    generatedMessage: true,
    code: 'ERR_ASSERTION',
    actual: 1666666.6666666665,
    expected: 2500000,
    operator: 'strictEqual',
    diff: 'simple'
  }
```

## highred · exit 1

`lab/d5h-ui-v4-e41c`

```powershell
node --permission --allow-fs-read=. clock.test.js
```

```text
✖ decimal rate cannot postpone fallback by a second, tiny debits accumulate at 1e12 MB (141.7627ms)
✔ A05 deterministic half-open start, end, whole-hour stop, immutable preview (43.6291ms)
✔ C25 one valid midnight and month transition, no grant on replay, rewind or clock failure (6.3551ms)
✔ both directions, price per GB, local exception and no duplicate debit (4.3701ms)
✔ expiry of health sample, sticky invalidation, shared rates and mandatory tunnel across fallback (47.8875ms)
✔ malformed clocks, overflow and bad durations fail before advancing (2.0768ms)
ℹ tests 6
ℹ suites 0
ℹ pass 5
ℹ fail 1
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 258.3224

✖ failing tests:

test at clock.test.js:29:1
✖ decimal rate cannot postpone fallback by a second, tiny debits accumulate at 1e12 MB (141.7627ms)
  AssertionError [ERR_ASSERTION]: 50000 vs 49962.5
      at close (D:\HomeNet OS\lab\d5h-ui-v4-e41c\clock.test.js:5:31)
      at compare (D:\HomeNet OS\lab\d5h-ui-v4-e41c\clock.test.js:18:5)
      at TestContext.<anonymous> (D:\HomeNet OS\lab\d5h-ui-v4-e41c\clock.test.js:40:18)
      at Test.runInAsyncScope (node:internal/test_runner/test:882:14)
      at Test.run (node:internal/test_runner/test:1432:25)
      at Test.start (node:internal/test_runner/test:1292:17)
      at startSubtestAfterBootstrap (node:internal/test_runner/harness:358:17) {
    generatedMessage: false,
    code: 'ERR_ASSERTION',
    actual: false,
    expected: true,
    operator: '==',
    diff: 'simple'
  }
```
