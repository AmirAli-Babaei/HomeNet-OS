# LAB_ONLY · V4

## v4-compat · exit 0

`lab/d5h-ui-v4-e41c`

```powershell
node --permission --allow-fs-read=. compat.test.js
```

```text
PASS C29 defaults and invalid patches
```

## v4-policy · exit 0

`lab/d5h-ui-v4-e41c`

```powershell
node --permission --allow-fs-read=. policy.test.js
```

```text
✔ N038 separate status values, PPP before Internet, tunnel independent (2.2391ms)
✔ C14 C15 N039 quorum, interrupted recovery and inclusive 30 seconds (11.7959ms)
✔ C01 C02 C03 N042 strict vs limited backup, retained session and generation change (2.8675ms)
✔ C04 C05 C06 label ranking, degraded path, unknown label and hard constraints (1.5535ms)
✔ C07 C08 equal, weighted, dynamic distributions within best priority tier (303.4248ms)
✔ Each remaining selector distinguishes its score or preference (2.0231ms)
✔ C19 C20 C21 C22 C27 tunnel outage, DNS, IPv6, permitted WAN and local isolation (3.5517ms)
✔ N081 N082 specific, group failover, preferred direct and private destination (1.5351ms)
✔ C23 C24 C25 quota, permission, counters and clock override previous path (4.1007ms)
✔ C26 N032 conflict rejected, last good state preserved, successful snapshot isolated (2.9806ms)
✔ C28 N034 unknown identity, overnight interval, explicit block and IPv6 opt-out (1.9514ms)
✔ Invalid fields never produce a route or replace the last valid model (3.6249ms)
✔ N040 quality deadband retains only eligible fresh-flow incumbents (1.4048ms)
✔ Stale/future samples, full utilization and total loss recheck before retention (1.9214ms)
✔ Accessors, undeclared data, missing fields and incompatible guarantees rejected (3.6284ms)
✔ Group ceilings, pinned tunnel mismatch and incompatible group cross-product (1.6366ms)
✔ C26 REQUIRED tunnel group intersects a pinned tunnel in either direction (3.0771ms)
ℹ tests 17
ℹ suites 0
ℹ pass 17
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 363.2971
```

## v4-limits · exit 0

`lab/d5h-ui-v4-e41c`

```powershell
node --permission --allow-fs-read=. limits.test.js
```

```text
✔ shared ceiling in state survives simultaneous looser per-member overrides (9.4771ms)
✔ N062 equal hosts despite forty flows versus one (8.6138ms)
✔ N063 constrained minimum and graceful overload, residual priority (1.0728ms)
✔ N064 burst exhausted across windows, no rate above maximum (2.5051ms)
✔ N068 N069 quota constrains both directions, no reset, schedule across midnight (2.547ms)
✔ allocation invariants under asymmetric capacity, shared bottlenecks and quotas (7.5126ms)
✔ C23 denied WAN cannot reappear in plan, independent check for every mode (105.5554ms)
✔ capacity: seven unique combinations, limiting stages, no double-counting or fabricated rates (2.9691ms)
✔ negative controls reject malformed allocation, capacity, and forged allow (8.2433ms)
ℹ tests 9
ℹ suites 0
ℹ pass 9
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 155.7999
```

## v4-cases · exit 0

`lab/d5h-ui-v4-e41c`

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
{"id":"C09","pass":true,"result":{"single":1000,"multi":1300,"viaPeerSingle":1000,"viaPeerMulti":1300,"directBottleneck":"مسیرها","bound":1300,"estimate":1194.245,"redundancy":285,"contributions":{"FIBER":918.65,"CELLULAR":275.59499999999997},"bottleneck":"مسیرها","penalty":3.3000000000000003,"measured":null},"applied":false}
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

## v4-replay · exit 0

`lab/d5h-ui-v4-e41c`

```powershell
node --permission --allow-fs-read=. replay.test.js
```

```text
{"eventLog":[[101,"HEALTHY","DEGRADED","MISSED"],[103,"DEGRADED","DOWN","MISSED"],[104,"DOWN","RECOVERING","QUORUM"],[134,"RECOVERING","HEALTHY","QUORUM"]],"ttlSeconds":10,"applied":false}
{"simulatedWarmFailoverMs":{"min":2084,"p95":2980,"max":3012},"applied":false}
```

## v4-classifier · exit 0

`lab/d5h-ui-v4-e41c`

```powershell
node --permission --allow-fs-read=. classifier.test.js
```

```text
PASS R034 R036 prefix precedence, transport, explicit deny, mandatory VPN and untrusted labels
```

## v4-preview · exit 0

`lab/d5h-ui-v4-e41c`

```powershell
node --permission --allow-fs-read=. preview.test.js
```

```text
PASS isolated draft, expiry, stale changes, candidate schema only
```

## v4-clock · exit 0

`lab/d5h-ui-v4-e41c`

```powershell
node --permission --allow-fs-read=. clock.test.js
```

```text
✔ decimal rate cannot postpone fallback by a second, tiny debits accumulate at 1e12 MB (213.1678ms)
✔ A05 deterministic half-open start, end, whole-hour stop, immutable preview (30.3916ms)
✔ C25 one valid midnight and month transition, no grant on replay, rewind or clock failure (6.1877ms)
✔ both directions, price per GB, local exception and no duplicate debit (2.9321ms)
✔ expiry of health sample, sticky invalidation, shared rates and mandatory tunnel across fallback (43.051ms)
✔ malformed clocks, overflow and bad durations fail before advancing (1.1822ms)
ℹ tests 6
ℹ suites 0
ℹ pass 6
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 306.6672
```

## v4-policy4 · exit 0

`lab/d5h-ui-v4-e41c`

```powershell
node --permission --allow-fs-read=. policy4.test.js
```

```text
✔ A01 same-generation consumption rejects stale proposals, tickets and direct budget edits (20.7493ms)
✔ A01 cap edits only restrict remaining MB, telemetry cannot edit policy (4.2534ms)
✔ A02 both pre-begin and pending tickets fail after revocation, sticky route interrupted (2.7592ms)
✔ one-use local confirmation, snapshot isolation, concurrent tickets and terminal expiry (2.3704ms)
ℹ tests 4
ℹ suites 0
ℹ pass 4
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 36.2967
```

## v4-capacity4 · exit 0

`lab/d5h-ui-v4-e41c`

```powershell
node --permission --allow-fs-read=. capacity4.test.js
```

```text
✔ A03 valid upper boundaries survive proposal, allocation and capacity (18.9748ms)
✔ A03 reject malformed values before adoption and retain the good snapshot (47.6063ms)
✔ A03 capacity options, demand, overrides and duration enforce numeric domains (9.1314ms)
✔ A04 direct rates remain independent of peer and compatibility across all link sets (1.4155ms)
✔ A04 destination applies to both directions and eligible paths are directional (1.8938ms)
ℹ tests 5
ℹ suites 0
ℹ pass 5
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 86.7907
```

## v4-python · exit 0

`D:/HomeNet OS`

```powershell
& "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe" -I -B -X utf8 lab/d5h-ui-v4-e41c/mock-memory.test.py
```

```text
....
----------------------------------------------------------------------
Ran 4 tests in 0.001s

OK
[mock-api] "GET /health HTTP/1.0" 200 -
[mock-api] "POST /api/status HTTP/1.0" 405 -
[mock-api] "GET /api/status HTTP/1.0" 200 -
[mock-api] "GET /missing HTTP/1.0" 404 -
```

## v4-browser · exit 0

`lab/d5h-ui-v4-e41c`

```powershell
$env:NODE_PATH="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"; node browser.test.js
```

```text
Edge 159.0.4402.55
{"width":360,"pages":11,"ledger":true,"stale":true,"hour":true,"errors":[],"keyboard":true,"rtl":true,"reset":true}
{"width":390,"pages":11,"ledger":true,"stale":true,"hour":true,"errors":[],"keyboard":true,"rtl":true,"reset":true}
{"width":768,"pages":11,"ledger":true,"stale":true,"hour":true,"errors":[],"keyboard":true,"rtl":true,"reset":true}
{"width":1280,"pages":11,"ledger":true,"stale":true,"hour":true,"errors":[],"keyboard":true,"rtl":true,"reset":true}
{"width":1920,"pages":11,"ledger":true,"stale":true,"hour":true,"errors":[],"keyboard":true,"rtl":true,"reset":true}
PASS browser 5/5
```
