# LAB_ONLY · V3

## v3-negative · exit 1

`lab/d5h-ui-v3-a31f`

```powershell
node --permission --allow-fs-read=. --allow-fs-read=../d5h-ui-6ce9 compat.test.js --baseline
```

```text
node:assert:152
  throw new AssertionError(obj);
  ^

AssertionError [ERR_ASSERTION]: C29 invalid patches must fail
+ actual - expected

+ [
+   null,
+   false,
+   []
+ ]
- []

    at Object.<anonymous> (D:\HomeNet OS\lab\d5h-ui-v3-a31f\compat.test.js:9:8)
    at Module._compile (node:internal/modules/cjs/loader:1941:14)
    at Object..js (node:internal/modules/cjs/loader:2072:10)
    at Module.load (node:internal/modules/cjs/loader:1663:32)
    at Module._load (node:internal/modules/cjs/loader:1453:12)
    at wrapModuleLoad (node:internal/modules/cjs/loader:261:19)
    at Module.executeUserEntryPoint [as runMain] (node:internal/modules/run_main:154:5)
    at node:internal/main/run_main_module:33:47 {
  generatedMessage: false,
  code: 'ERR_ASSERTION',
  actual: [ null, false, [] ],
  expected: [],
  operator: 'deepStrictEqual',
  diff: 'simple'
}

Node.js v24.24.0
```

## v3-compat · exit 0

`lab/d5h-ui-v3-a31f`

```powershell
node --permission --allow-fs-read=. compat.test.js
```

```text
PASS C29 defaults and invalid patches
```

## v3-policy · exit 0

`lab/d5h-ui-v3-a31f`

```powershell
node --permission --allow-fs-read=. policy.test.js
```

```text
✔ N038 separate status values, PPP before Internet, tunnel independent (1.598ms)
✔ C14 C15 N039 quorum, interrupted recovery and inclusive 30 seconds (7.542ms)
✔ C01 C02 C03 N042 strict vs limited backup, retained session and generation change (1.5523ms)
✔ C04 C05 C06 label ranking, degraded path, unknown label and hard constraints (0.7159ms)
✔ C07 C08 equal, weighted, dynamic distributions within best priority tier (246.5062ms)
✔ Each remaining selector distinguishes its score or preference (1.9561ms)
✔ C19 C20 C21 C22 C27 tunnel outage, DNS, IPv6, permitted WAN and local isolation (2.2098ms)
✔ N081 N082 specific, group failover, preferred direct and private destination (1.5404ms)
✔ C23 C24 C25 quota, permission, counters and clock override previous path (4.0981ms)
✔ C26 N032 conflict rejected, last good state preserved, successful snapshot isolated (2.1087ms)
✔ C28 N034 unknown identity, overnight interval, explicit block and IPv6 opt-out (0.9775ms)
✔ Invalid fields never produce a route or replace the last valid model (2.0736ms)
✔ N040 quality deadband retains only eligible fresh-flow incumbents (0.9092ms)
✔ Stale/future samples, full utilization and total loss recheck before retention (1.6709ms)
✔ Accessors, undeclared data, missing fields and incompatible guarantees rejected (3.1725ms)
✔ Group ceilings, pinned tunnel mismatch and incompatible group cross-product (0.7143ms)
✔ C26 REQUIRED tunnel group intersects a pinned tunnel in either direction (1.3371ms)
ℹ tests 17
ℹ suites 0
ℹ pass 17
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 288.105
```

## v3-limits · exit 0

`lab/d5h-ui-v3-a31f`

```powershell
node --permission --allow-fs-read=. limits.test.js
```

```text
✔ shared ceiling in state survives simultaneous looser per-member overrides (4.8929ms)
✔ N062 equal hosts despite forty flows versus one (6.5192ms)
✔ N063 constrained minimum and graceful overload, residual priority (1.0545ms)
✔ N064 burst exhausted across windows, no rate above maximum (0.9644ms)
✔ N068 N069 quota constrains both directions, no reset, schedule across midnight (1.015ms)
✔ allocation invariants under asymmetric capacity, shared bottlenecks and quotas (5.3076ms)
✔ C23 denied WAN cannot reappear in plan, independent check for every mode (75.1015ms)
✔ capacity: seven unique combinations, limiting stages, no double-counting or fabricated rates (1.7962ms)
✔ negative controls reject malformed allocation, capacity, and forged allow (7.4709ms)
ℹ tests 9
ℹ suites 0
ℹ pass 9
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 111.1576
```

## v3-cases · exit 0

`lab/d5h-ui-v3-a31f`

```powershell
node --permission --allow-fs-read=. cases.test.js
```

```text
{"id":"C01","pass":true,"result":"DSL only, v4/v6","applied":false}
{"id":"C02","pass":true,"result":{"FIBER":0,"DSL":0,"CELLULAR":0},"applied":false}
{"id":"C03","pass":true,"result":[[0,"FIBER"],[29,"FIBER"],[30,"DSL"]],"applied":false}
{"id":"C04","pass":true,"result":[[100,12,0,1,"DSL","امتیاز بازی بر اساس تأخیر، نوسان و اتلاف • خروج مستقیم"],[101,13,0,1,"DSL","امتیاز بازی بر اساس تأخیر، نوسان و اتلاف • خروج مستقیم"],[102,35,5,21,"FIBER","امتیاز بازی بر اساس تأخیر، نوسان و اتلاف • خروج مستقیم"]],"applied":false}
{"id":"C05","pass":true,"result":["DSL","FIBER"],"applied":false}
{"id":"C06","pass":true,"result":"unknown label, hard VPN preserved","applied":false}
{"id":"C07","pass":true,"result":{"flows":{"FIBER":7493,"DSL":2507},"bytes":{"FIBER":7493000,"DSL":22563000}},"applied":false}
{"id":"C08","pass":true,"result":"FIBER","applied":false}
{"id":"C09","pass":true,"result":{"single":1000,"multi":1300,"bound":1300,"estimate":1194.245,"redundancy":285,"contributions":{"FIBER":918.65,"CELLULAR":275.59499999999997},"bottleneck":"مسیرها","penalty":3.3000000000000003,"measured":null},"applied":false}
{"id":"C10","pass":true,"result":[[120,1194.245,1125.18],[140,1194.245,1100.1760000000002],[130,1194.245,1112.678],[110,1194.245,1137.682],[180,1194.245,1050.168]],"applied":false}
{"id":"C11","pass":true,"result":["DENY","q"],"applied":false}
{"id":"C12","pass":true,"result":{"healthy":["DSL","CELLULAR"],"applied":false,"peer":"p","wan":"DSL","pauseMs":3040,"firstMs":4040,"survived":true,"reconnect":false,"measured":null,"decision":"PEER"},"applied":false}
{"id":"C13","pass":true,"result":{"wan":"DSL","session":"RECONNECT","externalAddress":"UNKNOWN"},"applied":false}
{"id":"C14","pass":true,"result":[null,null,null,null,null,null,null,null,"DSL"],"applied":false}
{"id":"C15","pass":true,"result":[[3,"DSL"],[39,"FIBER"]],"applied":false}
{"id":"C16","pass":true,"result":{"down":20,"up":5},"applied":false}
{"id":"C17","pass":true,"result":[{"down":10,"up":2.5},{"down":10,"up":2.5}],"applied":false}
{"id":"C18","pass":true,"result":[{"down":20,"up":5},{"down":20,"up":5}],"applied":false}
{"id":"C19","pass":true,"result":"blocked T1 failure or DNS, phone unaffected","applied":false}
{"id":"C20","pass":true,"result":"T3","applied":false}
{"id":"C21","pass":true,"result":"no charge without explicit tunnel WAN","applied":false}
{"id":"C22","pass":true,"result":"print exception only","applied":false}
{"id":"C23","pass":true,"result":"no cellular allocation, no active probes","applied":false}
{"id":"C24","pass":true,"result":[5,0],"applied":false}
{"id":"C25","pass":true,"result":"زمان نامعتبر است. سهمیهٔ جدیدی اعطا نشد.","applied":false}
{"id":"C26","pass":true,"result":"الزام خروج مستقیم یا تونل دستگاه با گروه سازگار نیست.","applied":false}
{"id":"C27","pass":true,"result":"v4 tunneled, v6 blocked","applied":false}
{"id":"C28","pass":true,"result":"unknown identity isolated","applied":false}
{"id":"C29","pass":true,"result":"defaults preserved, invalid inputs rejected","applied":false}
{"id":"C30","pass":true,"result":"metadata only, no installation","applied":false}
```

## v3-replay · exit 0

`lab/d5h-ui-v3-a31f`

```powershell
node --permission --allow-fs-read=. replay.test.js
```

```text
{"eventLog":[[101,"HEALTHY","DEGRADED","MISSED"],[103,"DEGRADED","DOWN","MISSED"],[104,"DOWN","RECOVERING","QUORUM"],[134,"RECOVERING","HEALTHY","QUORUM"]],"ttlSeconds":10,"applied":false}
{"simulatedWarmFailoverMs":{"min":2084,"p95":2980,"max":3012},"applied":false}
```

## v3-classifier · exit 0

`lab/d5h-ui-v3-a31f`

```powershell
node --permission --allow-fs-read=. classifier.test.js
```

```text
PASS R034 R036 prefix precedence, transport, explicit deny, mandatory VPN and untrusted labels
```

## v3-preview · exit 0

`lab/d5h-ui-v3-a31f`

```powershell
node --permission --allow-fs-read=. preview.test.js
```

```text
PASS isolated draft, expiry, stale changes, candidate schema only
```

## v3-python · exit 0

`D:/HomeNet OS`

```powershell
& "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe" -I -B -X utf8 lab/d5h-ui-v3-a31f/mock-memory.test.py
```

```text
....
----------------------------------------------------------------------
Ran 4 tests in 0.003s

OK
[mock-api] "GET /health HTTP/1.0" 200 -
[mock-api] "POST /api/status HTTP/1.0" 405 -
[mock-api] "GET /api/status HTTP/1.0" 200 -
[mock-api] "GET /missing HTTP/1.0" 404 -
```

## v3-browser · exit 0

`lab/d5h-ui-v3-a31f`

```powershell
$env:NODE_PATH="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"; node browser.test.js
```

```text
Edge 159.0.4402.55
{"width":360,"pages":10,"errors":[],"keyboard":true,"rtl":true,"reset":true}
{"width":390,"pages":10,"errors":[],"keyboard":true,"rtl":true,"reset":true}
{"width":768,"pages":10,"errors":[],"keyboard":true,"rtl":true,"reset":true}
{"width":1280,"pages":10,"errors":[],"keyboard":true,"rtl":true,"reset":true}
{"width":1920,"pages":10,"errors":[],"keyboard":true,"rtl":true,"reset":true}
PASS browser 5/5
```
