# خروجی واقعی آزمون‌های آزمایشگاهی

ثبت 2026-12-13T10:13:56Z از پوشهٔ lab/d5h-ui-6ce9 با PowerShell و Node 24.24.0. مدل SIMULATED و تعبیر INFERRED است. اجرای سخت‌افزار NOT RUN. هر فرمان یک اجرای مستقل است. زمان‌های درج‌شده در stdout به سیستم میزبان وابسته‌اند.

## engine.test.js • exit 0

```powershell
node --permission --allow-fs-read=. --allow-fs-read=../../reports/d5h/20261213T044703Z-night-8bd71f/LAB_CASES.json engine.test.js
```

```text
✔ X05 cold sync at 0 does not imply PPP readiness before 8 (4.768ms)
✔ X06 two consecutive losses retain DSL (0.9144ms)
✔ X07 quorum, transitions and inclusive recovery time (0.5109ms)
✔ X08 healthy established fiber and new flow at 36 and 38 (0.4371ms)
✔ X09 symbolic routes (0.3164ms)
✔ X10 symbolic routes (0.1878ms)
✔ X12 symbolic routes (0.1755ms)
✔ X13 symbolic routes (0.1834ms)
✔ X16 10,000 independent SHA-256 references, allocation and synthetic byte shares (168.5646ms)
✔ UTF-8, block padding boundaries and sums exceeding Number safe integer range (4.3726ms)
✔ weights never promote lower priority paths. Carrier and failed members filter immediately (5.0305ms)
✔ sticky flow, exclusive expiry, generation change, lost path and fresh retry (0.7931ms)
✔ T13 untagged sessions and affinity apply only to legacy generation 7 (0.3496ms)
✔ weight change within a group preserves a current session but rejects stale generation (0.2406ms)
✔ mandatory DNS and tunnel are checked before established sessions (0.3167ms)
✔ revoked cost permission interrupts cellular session (0.2619ms)
✔ explicit deny wins. Equal-ranked conflicts and identical actions are order independent (0.7107ms)
✔ numeric rank, specificity, symbolic realm depth, client, transport and service (0.4523ms)
✔ group VPN policy and global tunnel requirement override direct preference (0.2981ms)
✔ failed recovery resets stability even after five successes (0.2002ms)
✔ malformed paths, weights, flags, session, rule, clock, and response counts fail closed (1.5447ms)
ℹ tests 21
ℹ suites 0
ℹ pass 21
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 201.7101
```

## regression.test.js • exit 0

```powershell
node --permission --allow-fs-read=. regression.test.js
```

```text
PASS T01–T16 16/16, sensitivity 16/16, 15 decisions changed
PASS negative control rejected the deliberately wrong T01 expectation deny
PASS GRID 64/64 unique rows
PASS game 8192/8192, counts match {"fiber":1344,"dsl":384,"cell":84,"vpn@fiber":0,"vpn@dsl":0,"deny":6380}
PASS download-A 8192/8192, counts match {"fiber":1536,"dsl":192,"cell":84,"vpn@fiber":0,"vpn@dsl":0,"deny":6380}
PASS download-B 8192/8192, counts match {"fiber":1536,"dsl":180,"cell":96,"vpn@fiber":0,"vpn@dsl":0,"deny":6380}
PASS vpn-required 8192/8192, counts match {"fiber":0,"dsl":0,"cell":0,"vpn@fiber":640,"vpn@dsl":80,"deny":7472}
PASS X16 10000/10000, flows {"fiber":7493,"dsl":2507} bytes 7493000 22563000
SIMULATED action comparisons only, firstMismatch=null, failures=0, skipped=0, hardware=NOT RUN
```

## capacity.test.js • exit 0

```powershell
node --permission --allow-fs-read=. capacity.test.js
```

```text
PASS capacity model, including 64 invariant cases
```

## device.test.js • exit 0

```powershell
node --permission --allow-fs-read=. device.test.js
```

```text
✔ owner-manual pair, order invariant, exact export and internal labels (8.1932ms)
✔ atomic rejection schema (0.7037ms)
✔ atomic rejection source (0.7012ms)
✔ atomic rejection time (0.8568ms)
✔ atomic rejection claimed (2.0158ms)
✔ atomic rejection extra (0.5583ms)
✔ atomic rejection nested (0.5658ms)
✔ atomic rejection missing (0.5499ms)
✔ atomic rejection duplicate (0.6618ms)
✔ atomic rejection id (0.7133ms)
✔ atomic rejection invalid (0.4227ms)
✔ atomic rejection array (0.3341ms)
✔ atomic rejection html (0.7281ms)
✔ atomic rejection effect (0.4553ms)
✔ byte limit and duplicate object keys (1.2139ms)
✔ R010 R087 R088 R089 sample-only, missing, zero, stale and unknown (0.2986ms)
ℹ tests 16
ℹ suites 0
ℹ pass 16
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 29.4896
```

## simulation.test.js • exit 0

```powershell
node --permission --allow-fs-read=. simulation.test.js
```

```text
✔ X16 dashboard input, independent SHA-256 reference (199.5712ms)
✔ availability mask 0 and return (0.4144ms)
✔ availability mask 1 and return (0.2221ms)
✔ availability mask 2 and return (0.1417ms)
✔ availability mask 3 and return (0.1217ms)
✔ availability mask 4 and return (0.1152ms)
✔ availability mask 5 and return (0.0929ms)
✔ availability mask 6 and return (0.0927ms)
✔ availability mask 7 and return (0.1463ms)
✔ independent priorities, consent and counter (0.3961ms)
✔ cold sync vs recovery and surviving session (0.6958ms)
✔ new user policy, generation, no tunnel or DNS fallback (0.4947ms)
✔ weighted deterministic failover and bad settings (0.5823ms)
ℹ tests 13
ℹ suites 0
ℹ pass 13
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 215.2198
```

## timeline.test.js • exit 0

```powershell
node --permission --allow-fs-read=. timeline.test.js
```

```text
20 timeline rows matched, including three profiles and health.
```

## scenarios.test.js • exit 0

```powershell
node --permission --allow-fs-read=. scenarios.test.js
```

```text
JSON converted to CAPACITY_CASES.csv (7) and DECISIONS.csv (16).
```

## browser.test.js • exit 0

```powershell
$env:NODE_PATH="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"; node browser.test.js
```

```text
159.0.4402.55
{"width":360,"views":4,"menus":["R001","R003","R005","R006","R007","R013","R015","R020","R023","R027","R065","R066","R103","R104","B05"],"exportedRows":3,"problems":[]}
{"width":390,"views":4,"menus":["R001","R003","R005","R006","R007","R013","R015","R020","R023","R027","R065","R066","R103","R104","B05"],"exportedRows":3,"problems":[]}
{"width":1280,"views":4,"menus":["R001","R003","R005","R006","R007","R013","R015","R020","R023","R027","R065","R066","R103","R104","B05"],"exportedRows":3,"problems":[]}
PASS browser 3/3
```
