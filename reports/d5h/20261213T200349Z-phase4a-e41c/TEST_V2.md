# LAB_ONLY · V2

## v2-engine · exit 0

`lab/d5h-ui-6ce9`

```powershell
node --permission --allow-fs-read=. --allow-fs-read=../../reports/d5h/20261213T044703Z-night-8bd71f/LAB_CASES.json engine.test.js
```

```text
✔ X05 cold sync at 0 does not imply PPP readiness before 8 (3.719ms)
✔ X06 two consecutive losses retain DSL (0.6939ms)
✔ X07 quorum, transitions and inclusive recovery time (0.3793ms)
✔ X08 healthy established fiber and new flow at 36 and 38 (0.3374ms)
✔ X09 symbolic routes (0.2701ms)
✔ X10 symbolic routes (0.2021ms)
✔ X12 symbolic routes (0.1873ms)
✔ X13 symbolic routes (0.1703ms)
✔ X16 10,000 independent SHA-256 references, allocation and synthetic byte shares (134.5562ms)
✔ UTF-8, block padding boundaries and sums exceeding Number safe integer range (2.8645ms)
✔ weights never promote lower priority paths. Carrier and failed members filter immediately (4.5219ms)
✔ sticky flow, exclusive expiry, generation change, lost path and fresh retry (0.5251ms)
✔ T13 untagged sessions and affinity apply only to legacy generation 7 (0.2866ms)
✔ weight change within a group preserves a current session but rejects stale generation (0.3513ms)
✔ mandatory DNS and tunnel are checked before established sessions (0.2525ms)
✔ revoked cost permission interrupts cellular session (0.2214ms)
✔ explicit deny wins. Equal-ranked conflicts and identical actions are order independent (0.4101ms)
✔ numeric rank, specificity, symbolic realm depth, client, transport and service (0.2375ms)
✔ group VPN policy and global tunnel requirement override direct preference (0.1687ms)
✔ failed recovery resets stability even after five successes (0.1979ms)
✔ malformed paths, weights, flags, session, rule, clock, and response counts fail closed (1.3113ms)
ℹ tests 21
ℹ suites 0
ℹ pass 21
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 158.9177
```

## v2-regression · exit 0

`lab/d5h-ui-6ce9`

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

## v2-capacity · exit 0

`lab/d5h-ui-6ce9`

```powershell
node --permission --allow-fs-read=. capacity.test.js
```

```text
PASS capacity model, including 64 invariant cases
```

## v2-device · exit 0

`lab/d5h-ui-6ce9`

```powershell
node --permission --allow-fs-read=. device.test.js
```

```text
✔ owner-manual pair, order invariant, exact export and internal labels (6.0977ms)
✔ atomic rejection schema (0.5501ms)
✔ atomic rejection source (0.3772ms)
✔ atomic rejection time (0.3776ms)
✔ atomic rejection claimed (1.0286ms)
✔ atomic rejection extra (0.3786ms)
✔ atomic rejection nested (0.4064ms)
✔ atomic rejection missing (0.3387ms)
✔ atomic rejection duplicate (0.4593ms)
✔ atomic rejection id (0.5061ms)
✔ atomic rejection invalid (0.3571ms)
✔ atomic rejection array (0.3223ms)
✔ atomic rejection html (0.3284ms)
✔ atomic rejection effect (0.2926ms)
✔ byte limit and duplicate object keys (1.0222ms)
✔ R010 R087 R088 R089 sample-only, missing, zero, stale and unknown (0.2541ms)
ℹ tests 16
ℹ suites 0
ℹ pass 16
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 21.3919
```

## v2-simulation · exit 0

`lab/d5h-ui-6ce9`

```powershell
node --permission --allow-fs-read=. simulation.test.js
```

```text
✔ X16 dashboard input, independent SHA-256 reference (146.2826ms)
✔ availability mask 0 and return (0.3592ms)
✔ availability mask 1 and return (0.1978ms)
✔ availability mask 2 and return (0.1614ms)
✔ availability mask 3 and return (0.1246ms)
✔ availability mask 4 and return (0.1199ms)
✔ availability mask 5 and return (0.1014ms)
✔ availability mask 6 and return (0.1226ms)
✔ availability mask 7 and return (0.2279ms)
✔ independent priorities, consent and counter (0.5017ms)
✔ cold sync vs recovery and surviving session (0.2709ms)
✔ new user policy, generation, no tunnel or DNS fallback (0.1864ms)
✔ weighted deterministic failover and bad settings (0.237ms)
ℹ tests 13
ℹ suites 0
ℹ pass 13
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 155.9712
```

## v2-timeline · exit 0

`lab/d5h-ui-6ce9`

```powershell
node --permission --allow-fs-read=. timeline.test.js
```

```text
20 timeline rows matched, including three profiles and health.
```

## v2-scenarios · exit 0

`lab/d5h-ui-6ce9`

```powershell
node --permission --allow-fs-read=. scenarios.test.js
```

```text
{"rows":[["base","{}",80,100,100,25,132,13,3],["R083-high-rtt","{\"rtt\":450}",80,100,100,465,132,13,3],["R085-jitter","{\"jitter\":95}",80,100,100,115,132,13,3],["R084-loss","{\"loss\":25}",60,80,80,25,132,12,4],["rate-drop","{\"degradation\":50}",40,60,60,35,132,11,5],["queue","{\"queue\":1000}",80,100,100,115,132,13,3],["link-down","{\"up\":false}",20,20,20,null,132,0,16]],"decisions":[["cold-6","{\"cold\":true,\"second\":6}","fiber","fiber","اولین مسیر مجاز بر پایهٔ اولویت."],["cold-8","{\"cold\":true,\"second\":8}","dsl","dsl","اولین مسیر مجاز بر پایهٔ اولویت."],["recover-8","{\"second\":8}","fiber","fiber","اولین مسیر مجاز بر پایهٔ اولویت."],["recover-38","{\"second\":38}","dsl","dsl","اولین مسیر مجاز بر پایهٔ اولویت."],["existing-38","{\"session\":true}","fiber","fiber","مسیر نشست معتبر حفظ شد."],["new-policy","{\"session\":true,\"changed\":true}","interrupt","interrupt","نسل سیاست تغییر کرده است. اتصال تازه لازم است."],["new-user-block","{\"restricted\":true}","deny","deny","منع صریح عبور."],["vpn-drop","{\"vpn\":true,\"tunnel\":false}","deny","deny","تونل اجباری قطع است."],["dns-required","{\"dns\":true,\"resolver\":false}","deny","deny","DNS اجباری در دسترس نیست."],["dns-optional","{\"resolver\":false}","dsl","dsl","اولین مسیر مجاز بر پایهٔ اولویت."],["download-A","{\"profile\":\"A\",\"fiber\":false,\"permit\":true}","dsl","dsl","اولین مسیر مجاز بر پایهٔ اولویت."],["download-B","{\"profile\":\"B\",\"fiber\":false,\"permit\":true}","cell","cell","اولین مسیر مجاز بر پایهٔ اولویت."],["budget-zero","{\"profile\":\"B\",\"fiber\":false,\"permit\":true,\"quota\":false}","dsl","dsl","اولین مسیر مجاز بر پایهٔ اولویت."],["bad-meter","{\"profile\":\"B\",\"fiber\":false,\"permit\":true,\"counter\":false}","dsl","dsl","اولین مسیر مجاز بر پایهٔ اولویت."],["no-consent","{\"fiber\":false,\"dsl\":false}","deny","deny","مسیر سالم و مجازی باقی نمانده است."],["total-loss","{\"fiber\":false,\"dsl\":false,\"cell\":false}","deny","deny","مسیر سالم و مجازی باقی نمانده است."]]}
```

## v2-browser · exit 0

`lab/d5h-ui-6ce9`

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
