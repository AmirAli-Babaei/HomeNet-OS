# گزارش اجرای نهایی • LAB_ONLY

تاریخ ۱۳ دسامبر ۲۰۲۶. آزمون‌ها روی دادهٔ مصنوعی انجام شدند. ستون‌های خروجی [جدول ۳۰ سناریو](TEST_RESULTS.csv) فقط محدودهٔ assertionهای مدل را پوشش می‌دهند. موارد عملی و آزمون سخت‌افزار NOT RUN هستند. ورودی‌ها در هر آزمون از نو ساخته می‌شوند. اجرای مستقل و بستن زمینهٔ موقت مرورگر پاک‌سازی مورد نیاز است. نمونهٔ قبلی با هش معتبر محلی اجرا شد. هیچ کد مخزن خارجی دریافت یا اجرا نشد.

## مبنای نسخهٔ دوم

از پوشهٔ lab/d5h-ui-6ce9 هشت فرمان زیر قبل و بعد از توسعه اجرا شدند. هر دو بار کد خروج هر هشت فرمان صفر بود. مرورگر موقت با Playwright موجود در هر دو نوبت PASS browser 3/3 داد. جزئیات ثابت و نام آزمون‌ها در [گزارش اصلی نسخه دوم](../20261213T092329Z-wifi-6ce9/TEST_OUTPUT.md) است.

```powershell
node --permission --allow-fs-read=. --allow-fs-read=../../reports/d5h/20261213T044703Z-night-8bd71f/LAB_CASES.json engine.test.js
node --permission --allow-fs-read=. regression.test.js
node --permission --allow-fs-read=. capacity.test.js
node --permission --allow-fs-read=. device.test.js
node --permission --allow-fs-read=. simulation.test.js
node --permission --allow-fs-read=. timeline.test.js
node --permission --allow-fs-read=. scenarios.test.js
$env:NODE_PATH="$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules"; node browser.test.js
```

خلاصهٔ خروجی نهایی رگرسیون مبنا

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

## آزمون قرمز پیش از اصلاح

از lab/d5h-ui-v3-a31f فرمان زیر عمداً ایراد نسخهٔ دوم را بررسی می‌کند.

```powershell
node --permission --allow-fs-read=. --allow-fs-read=../d5h-ui-6ce9 compat.test.js --baseline
```

خروج با کد ۱ و ERR_ASSERTION. فهرست ورودی‌های نامعتبر پذیرفته‌شده برابر [null, false, []] و انتظار [] بود. آزمایش مستقیم هر سه را با خروجی dsl بازتولید کرد. در نسخه سوم فرمان بدون --baseline اجرا شد.

## نسخهٔ سوم

فرمان‌ها با PowerShell از lab/d5h-ui-v3-a31f اجرا شدند. فقط فرمان پایتون از ریشهٔ پروژه است. Node 24.24.0 با مجوز محدود برای منطق و Python 3.12.14 همراه Codex برای mock حافظه‌ای استفاده شد. چهار assertion قبلی mock با انتقال حافظه‌ای اجرا شدند. قید دسترسی شبکهٔ واقعی علت جایگزینی لایه HTTP است. اجرای عادی سرور انجام نشد. آزمون browser از نمایهٔ جدید و موقت Edge با زمینهٔ آفلاین استفاده می‌کند و فقط فایل‌های صفحه را مجاز می‌داند. NODE_PATH زیر صرفاً برای فرایند آزمون است و تنظیم ماندگار ایجاد نمی‌کند. مرورگر به مجوز محیط مستقل نیاز داشت.

### compat • exit 0

```powershell
node --permission --allow-fs-read=. compat.test.js
```

```text
PASS C29 defaults and invalid patches
```

### policy • exit 0

```powershell
node --permission --allow-fs-read=. policy.test.js
```

```text
✔ N038 separate status values, PPP before Internet, tunnel independent (1.2958ms)
✔ C14 C15 N039 quorum, interrupted recovery and inclusive 30 seconds (6.9582ms)
✔ C01 C02 C03 N042 strict vs limited backup, retained session and generation change (2.1755ms)
✔ C04 C05 C06 label ranking, degraded path, unknown label and hard constraints (0.7243ms)
✔ C07 C08 equal, weighted, dynamic distributions within best priority tier (202.7566ms)
✔ Each remaining selector distinguishes its score or preference (1.8151ms)
✔ C19 C20 C21 C22 C27 tunnel outage, DNS, IPv6, permitted WAN and local isolation (2.3336ms)
✔ N081 N082 specific, group failover, preferred direct and private destination (0.746ms)
✔ C23 C24 C25 quota, permission, counters and clock override previous path (2.7476ms)
✔ C26 N032 conflict rejected, last good state preserved, successful snapshot isolated (1.4528ms)
✔ C28 N034 unknown identity, overnight interval, explicit block and IPv6 opt-out (0.9464ms)
✔ Invalid fields never produce a route or replace the last valid model (2.4441ms)
✔ N040 quality deadband retains only eligible fresh-flow incumbents (0.8709ms)
✔ Stale/future samples, full utilization and total loss recheck before retention (1.0904ms)
✔ Accessors, undeclared data, missing fields and incompatible guarantees rejected (1.8624ms)
✔ Group ceilings, pinned tunnel mismatch and incompatible group cross-product (0.6051ms)
✔ C26 REQUIRED tunnel group intersects a pinned tunnel in either direction (1.174ms)
ℹ tests 17
ℹ suites 0
ℹ pass 17
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 239.2404
```

### limits • exit 0

```powershell
node --permission --allow-fs-read=. limits.test.js
```

```text
✔ shared ceiling in state survives simultaneous looser per-member overrides (4.7853ms)
✔ N062 equal hosts despite forty flows versus one (5.5198ms)
✔ N063 constrained minimum and graceful overload, residual priority (0.6892ms)
✔ N064 burst exhausted across windows, no rate above maximum (0.7933ms)
✔ N068 N069 quota constrains both directions, no reset, schedule across midnight (0.9374ms)
✔ allocation invariants under asymmetric capacity, shared bottlenecks and quotas (5.7353ms)
✔ C23 denied WAN cannot reappear in plan, independent check for every mode (71.179ms)
✔ capacity: seven unique combinations, limiting stages, no double-counting or fabricated rates (1.4046ms)
✔ negative controls reject malformed allocation, capacity, and forged allow (5.2473ms)
ℹ tests 9
ℹ suites 0
ℹ pass 9
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 103.0062
```

### cases • exit 0

```powershell
node --permission --allow-fs-read=. cases.test.js
```

هر ۳۰ شناسه با pass=true و applied=false بازگشتند. خروجی ساخت‌یافته در [TEST_RESULTS.csv](TEST_RESULTS.csv) آمده است.

### replay • exit 0

```powershell
node --permission --allow-fs-read=. replay.test.js
```

```text
{"eventLog":[[101,"HEALTHY","DEGRADED","MISSED"],[103,"DEGRADED","DOWN","MISSED"],[104,"DOWN","RECOVERING","QUORUM"],[134,"RECOVERING","HEALTHY","QUORUM"]],"ttlSeconds":10,"applied":false}
{"simulatedWarmFailoverMs":{"min":2084,"p95":2980,"max":3012},"applied":false}
```

### classifier • exit 0

```powershell
node --permission --allow-fs-read=. classifier.test.js
```

```text
PASS R034 R036 prefix precedence, transport, explicit deny, mandatory VPN and untrusted labels
```

### preview • exit 0

```powershell
node --permission --allow-fs-read=. preview.test.js
```

```text
PASS isolated draft, expiry, stale changes, candidate schema only
```

### mock-memory • exit 0

```powershell
& "$HOME/.cache/codex-runtimes/codex-primary-runtime/dependencies/python/python.exe" -I -B -X utf8 lab/d5h-ui-v3-a31f/mock-memory.test.py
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

### browser • exit 0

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
