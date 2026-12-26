# HN-N3 Integration — کلاستر F: راه‌اندازی، انتشار و E2E — تحویل

> LAB_ONLY. هیچ تماس با مودم واقعی، هیچ فلش/ریبوت/تغییر تنظیمات، هیچ تغییر شبکه میزبان.
> محدوده سخت‌افزاری فقط GreenPacket D5H-EA62 و ZLT X28 است و هر دو روی سخت‌افزار واقعی `UNKNOWN`‌اند.

## فایل‌ها

- `product/gateway/startup.cjs` — ماژول خالص و آفلاین تطبیق راه‌اندازی و دروازه انتشار؛ هیچ `require` ندارد، هیچ دستوری اجرا نمی‌کند، سوکت باز نمی‌کند.
- `product/gateway/startup.test.cjs` — ۱۵ تست واحد/شبیه‌سازی E2E با `node:test`.
- همین سند: `docs/ai-engineering/HN_N3_INTEGRATION_HANDOFF_FA.md`

این ماژول هنوز به `core-host.cjs`/پنل سیم‌کشی نشده است؛ تحویل کلاستر F همین ماژول + تست + سند است و اتصال API کار گام یکپارچه‌سازی بعدی است (پیشنهاد پایین سند).

## تطبیق راه‌اندازی: مطلوب در برابر واقعی (Desired vs Actual)

`reconcileStartup({desired, actual, capabilities})`

- `desired`: آرایه سرویس‌ها `{id, titleFa?, desired: active|inactive|disabled, requires?: [capability], dependsOn?: [id], priority?}`. پیش‌فرض: `defaultDesiredState()` (۱۱ سرویس آزمایشگاهی؛ `wifi-cellular` به‌صورت `disabled` و موتورهای Multi-WAN/DNS/Firewall/QoS/VPN پشت دروازه قابلیت).
- `actual`: آرایه `{id, state}` یا نقشه `{id: state}` با `state: active|inactive|failed|unknown|unavailable`. ورودیِ غایب یعنی `unknown`؛ هرگز حدس زده نمی‌شود.
- خروجی هر سرویس: `status` و `action` و `active` و `blockedBy` و دلیل فارسی:

| وضعیت | معنی | اقدام |
|---|---|---|
| `IN_SYNC` | مطلوب و واقعی هم‌خوان | `none` |
| `DRIFT` | مطلوب فعال/واقعی غیرفعال یا خطاداده، یا برعکس | `start` / `restart` / `stop` |
| `BLOCKED` | قابلیت لازم تأیید نشده یا وابستگی آماده نیست | `none` (گام اعمال ساخته نمی‌شود) |
| `UNKNOWN` / `UNAVAILABLE` | وضعیت واقعی معلوم/در دسترس نیست | `investigate` |
| `DISABLED` | در وضعیت مطلوب غیرفعال است | `none` (اگر فعال باشد `stop`) |

- ترتیب خروجی توپولوژیک است (وابستگی قبل از وابسته، بعد priority و id). چرخه وابستگی، id تکراری، وضعیت نامعتبر و وابستگی ناشناخته خطای صریح‌اند و پلن حدسی ساخته نمی‌شود.
- فقط فیلدهای مجاز از ورودی کپی می‌شوند؛ رازِ داخل ورودی (password/token و…) در گزارش برنمی‌گردد.
- `converged:true` فقط وقتی است که هیچ drift/blocked/unknown نباشد؛ یعنی همگرایی فقط روی وضعیت واقعی تأییدشده.

## بررسی قابلیت (Capability Check)

`checkCapabilities(desired, capabilities)` و همان منطق داخل تطبیق:

- فقط مقدار صریح `true` یعنی قابلیت موجود است. `false` یعنی `unsupported` و مقدار غایب/`UNKNOWN`/هر مقدار دیگر یعنی `unknown`.
- هر دو حالت غیر-`true` راه‌اندازی سرویسِ نیازمند را مسدود می‌کنند (`BLOCKED`)؛ «نامشخص» مجوز نیست.
- سرویس مطلوب-غیرفعال به قابلیت نیاز ندارد و مسدود نمی‌شود.

## صداقت Restart: غیرفعال هرگز «فعال» گزارش نمی‌شود

- در کل ماژول `active:true` فقط و فقط وقتی است که وضعیت واقعی مشاهده‌شده دقیقاً `active` باشد. مطلوب-فعال + واقعی-غیرفعال یعنی `DRIFT` با `active:false`.
- `assessRestart({id, before, after})` دروازه صداقت راه‌اندازی مجدد است: فقط `after:'active'` نتیجه `ACTIVE_VERIFIED` و `claim:'active'` می‌دهد. `inactive` ← `RESTART_NOT_ACTIVE`، `failed` ← `RESTART_FAILED`، `unknown`/غایب ← `RESTART_UNKNOWN`، `unavailable` ← `RESTART_UNAVAILABLE`؛ در همه این‌ها `active:false` و `claim:'not-active'` است، هرچقدر هم که درخواست restart ثبت شده باشد.
- شمارنده `summary.active` هم فقط سرویس‌های واقعاً فعال را می‌شمارد.

## پلن یکپارچه راه‌اندازی (بدون تغییر شبکه میزبان)

`buildStartupPlan(input)` یک پلن واحد و مرتب برای کل Gateway می‌سازد — داده خشک (dry-run)، نه دستور اجرایی:

1. `preflight`: بررسی قابلیت/محیط (`node product/gateway/lab-start.cjs --check`)، مانیفست نسخه، و گام `investigate` برای هر سرویس با وضعیت نامشخص.
2. `apply`: فقط برای سرویس‌های `start`/`restart`/`stop` و به ترتیب وابستگی، با فرمان قصدیِ مهمان آزمایشگاهی (`lab-guest service start <id>`) و `requiresApproval:true`. سرویس `BLOCKED`/`DISABLED`/`IN_SYNC` هیچ گام اعمال ندارد.
3. `verify`: بازخوانی وضعیت واقعی و تطبیق دوباره.
4. `report`: گزارش راه‌اندازی.

هر گام `executes:false`، `dryRun:true` و `mutatesHostNetwork:false` دارد و خود ماژول هیچ‌کدام را اجرا نمی‌کند. `validatePlanCommands(steps)` هر فرمان تغییردهنده شبکه/میزبان را رد می‌کند (`ip`، `route`، `iptables`، `nft`، `netsh`، `systemctl`، `reboot` و…، حتی بعد از `;`)؛ پلن تولیدشده همیشه از این اعتبارسنجی رد می‌شود و تست آن را ثابت می‌کند.

## مانیفست نسخه v0.1.0-alpha

`buildVersionManifest()`:

- `version:'0.1.0-alpha'`، `channel:'alpha'`، `candidate:true`، **`installable:false`**، `labOnly:true`.
- `installable` اجباری است: اگر فراخواننده `installable:true` بدهد، نادیده گرفته و با پرچم `installableOverridden:true` افشا می‌شود؛ نسخه هم قابل جعل نیست.
- `targets: ['GreenPacket D5H-EA62', 'ZLT X28']` و وضعیت سخت‌افزار هر دو `UNKNOWN`؛ `artifacts: []` چون نصاب/ایمیجی وجود ندارد.
- CLI فقط-خواندنی: `node product/gateway/startup.cjs --manifest|--checklist|--plan` (بدون آرگومان = `--plan` با وضعیت واقعی نامشخص و گزارش صادقانه `active:0`). گزینه ناشناخته ← exit 2. هیچ گزینه نصب/اعمالی وجود ندارد.

## چک‌لیست انتشار (Release Checklist)

`evaluateReleaseChecklist(evidence)` — ۱۰ مورد اجباری: تست‌ها و Smoke سبز، تطبیق راه‌اندازی و صداقت restart، رجیستری قابلیت صادقانه، پشتیبان/بازگردانی و LKG، E2E مرورگر، دروازه‌های بازیابی و ایمیج بازیابی مستقل، تأیید سخت‌افزار واقعی D5H-EA62، تأیید سخت‌افزار واقعی ZLT X28، آرتیفکت امضاشده و نصاب/مسیر ارتقا، تأیید انسانی Owner.

- فقط `evidence[id] === true` یعنی انجام‌شده؛ مقدار truthy دیگر حساب نمی‌شود.
- خروجی `blockers` را صریح می‌دهد و تا وقتی مانیفست `installable:false` است، حتی با چک‌لیست کامل `readyForInstall:false` می‌ماند و `manifest-not-installable` در blockers هست. یعنی این کاندید با هیچ مدرکی «قابل نصب» اعلام نمی‌شود؛ باز شدن دروازه نصب تصمیم انسانی و تغییر آگاهانه مانیفست در نسخه بعدی است.

## محدودیت‌های شناخته‌شده (Known Limitations)

`KNOWN_LIMITATIONS` در کد و خلاصه‌اش:

- فقط آزمایشگاهی (LAB_ONLY)؛ هیچ فلش/ریبوت/تغییر تنظیمات/تماس با مودم واقعی نیست.
- سازگاری با D5H-EA62 و ZLT X28 روی سخت‌افزار واقعی `UNKNOWN` است.
- v0.1.0-alpha قابل نصب نیست؛ نصاب، ایمیج و مسیر ارتقا وجود ندارد.
- ایمیج بازیابی مستقل و دروازه‌های بازیابی D5H تأیید نشده‌اند.
- موتورهای Multi-WAN/DNS/Firewall/QoS/VPN در حد اعتبارسنجی/پیش‌نمایش‌اند؛ اعمال روی شبکه واقعی تأیید نشده است.
- پشتیبان تنظیمات بدون راز است و بازیابی کامل نیست؛ امضای بسته هنوز نیست.
- E2E مرورگر اجرا نشده؛ تست واحد و شبیه‌سازی E2E جای آن را گرفته‌اند (PARTIAL).

## شبیه‌سازی E2E

`simulateStartupE2E({desired, actualBefore, actualAfter, capabilities, evidence})` کل مسیر را خالص شبیه‌سازی می‌کند: تطبیق ← پلن یکپارچه ← ارزیابی restart هر گام start/restart با وضعیت پسین ← تطبیق نهایی با `actualAfter` ← مانیفست و چک‌لیست. `activeServices` و `converged` فقط از وضعیت پسین واقعی می‌آیند؛ restartای که سرویس را غیرفعال بگذارد در گزارش نهایی هم فعال نیست. `applied:false` و `hostNetworkChange:false` همیشه برقرارند.

## گزارش اجرای تست‌ها

اجرا در همین درخت تحویل (`hn-n3-integration/startup/`)، Node v24.22.1:

```text
$ node --test product/gateway/startup.test.cjs
ℹ tests 15
ℹ pass 15
ℹ fail 0
```

پوشش تست‌ها: تطبیق in-sync/drift و فعال‌بودن فقط از actual، failed←restart و unknown/unavailable/غایب، دروازه قابلیت (false/UNKNOWN/غایب/مقدار جعلی)، ترتیب و مسدودشدن وابستگی و چرخه و ورودی خراب، disabled، صداقت `assessRestart` برای همه وضعیت‌های پسین، پلن یکپارچه مرتب و dry-run و بدون گام برای blocked، رد فرمان‌های تغییردهنده شبکه میزبان، مانیفست و اجبار `installable:false`، چک‌لیست انتشار و بسته‌ماندن دروازه نصب، وضعیت مطلوب پیش‌فرض، شبیه‌سازی E2E (همگرا و ناهمگرا و restart ناموفق)، نشت‌نکردن راز ورودی، نبود import اجرایی/شبکه در سورس، و CLI.

همچنین `node product/gateway/startup.cjs --manifest` و `--plan` دستی اجرا شدند: مانیفست `installable:false` و پلن پیش‌فرض با `summary.active:0` و ۱۰ سرویس `UNKNOWN` و ۱ سرویس `DISABLED` برگشت — بدون مشاهده واقعی، هیچ سرویسی فعال ادعا نشد.

تست مرورگر E2E و تست روی سخت‌افزار واقعی اجرا نشده‌اند (LAB_ONLY)؛ این‌ها در چک‌لیست انتشار به‌صورت pending مانده‌اند.

## پیشنهاد گام یکپارچه‌سازی بعدی (انجام نشده)

- API فقط-خواندنی در core-host: `GET /api/startup/reconcile|plan|manifest|checklist` (viewer+) با actual گرفته‌شده از وضعیت مهمان آزمایشگاهی، نه از کلاینت؛ اعمال پلن همچنان نیازمند مسیر تراکنش و تأیید انسانی است و در این کلاستر ساخته نشده.
- نمایش پلن و blockers در پنل فارسی/RTL با همان برچسب‌های صادقانه `UNKNOWN`/`BLOCKED`.
- Merge و انتشار فقط با تأیید انسانی.
