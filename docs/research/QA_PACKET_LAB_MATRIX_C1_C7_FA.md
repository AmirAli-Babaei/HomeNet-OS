# ماتریس تضمین کیفیت (QA) و سناریوهای آزمایشگاه بسته (`C1..C7`)

> **وضعیت:** `LAB_ONLY` — مرجع پذیرش تست‌های بسته‌ای پیش از پیشنهاد هر تصویر برای سخت‌افزار.  
> **پیاده‌سازی مرتبط:** [test_e2e_policy_simulation.py](../../product/gateway/core/tests/test_e2e_policy_simulation.py) · [test_renderer_parity.py](../../product/gateway/core/tests/test_renderer_parity.py) · [check_release_report.py](../../scripts/check_release_report.py).

## ۱. جدول نگاشت سناریوهای `C1..C7` به گیت‌های قبولی/رد
| شناسه | سناریو | شرط قبولی (Pass Gate) | پوشش فعلی در مخزن |
|---|---|---|---|
| `C1` | **Failover و Anti-Flap** | قطعی کوتاه (۱ نمونه) باعث سوئیچ نشود؛ قطعی پایدار دقیقاً ۱ سوئیچ ایجاد کند و بازگشت به `k-of-n` + `cooldown` وابسته باشد | تست واحد `test_wan_health_b8.py` + `test_e2e_policy_simulation.py` (مقایسهٔ بسته‌ای نهایی در QEMU: `TODO`) |
| `C2` | **VPN Fail-Closed (IPv4/IPv6/DNS)** | با قطع تونل، هیچ بستهٔ مستقیمی از WAN عبور نکند (صفر نشت IPv4، IPv6 و DNS) | `test_render_security.py` + `test_renderer_parity.py` (هر دو رندرر) + `vpn_lab.py` (شبیه‌سازی‌شده) |
| `C3` | **ایزوله‌سازی مهمان و IoT (`B11`)** | صفر دسترسی Guest/IoT → LAN و پورت‌های مدیریتی روتر (`22,80,443,8080,8443`)؛ فقط DHCP و DNS مجاز | `test_guest_policy_b11.py` (تست بسته‌ای در netns: `TODO`) |
| `C4` | **برابری سهمیه IPv4/IPv6 و ری‌بوت (`B9`)** | مصرف IPv6 هم‌وزن IPv4 شمرده شود؛ بعد از صفر شدن شمارندهٔ کرنل (ریبوت) مجموع مصرف از دست نرود؛ عقب‌رفتن ساعت (قبل از NTP) جدول را پاک نکند | `product/quota/ledger.test.cjs` (تکمیل‌شده در PR #104!) |
| `C5` | **QoS و Bufferbloat سلولی** | با افت `rtt` یا بالا رفتن `delta > threshold` نرخ دانلود به‌صورت خودکار کاهش یابد؛ در صورت فعال بودن `offload` صریحاً رد شود | `test_autorate.py` + `test_e2e_policy_simulation.py` |
| `C6` | **هم‌ترازی امنیتی `nft` ↔ `xtables`** | هر ۳ گپ فعلی (`GAP 1`: مبدأ ULA برای DNS در `HN_IN`، `GAP 2`: محدودیت WAN برای ICMPv6 `134`، `GAP 3`: اسکوپ‌کردن `DNAT` در `HN_FWD`) در `hn_xtables.py` بسته شوند | `test_renderer_parity.py` (گزارش‌شده برای Track A) |
| `C7` | **چرخهٔ آپدیت، بکاپ و بازیابی (`B15/B20/B24`)** | بکاپ ساده فاقد رمز/کلید و دارای SHA-256 معتبر باشد؛ مانیفست آپدیت دارای امضای Ed25519 معتبر، قفل تارگت و ضد-Rollback باشد؛ A/B پس از خطا خودکار به اسلات سالم برگردد | `backup.test.cjs` + `update-manifest.test.cjs` + `test_ab_state_b24.py` |

## ۲. دروازهٔ رهاسازی (`release-gate`)
پیش از هر تگ، بسته‌بندی یا پیشنهاد تست روی D5H یا X28:
1. خروجی ۵ شغل GitHub Actions (`Python`, `Node.js`, `nft -c`, `iptables-legacy-restore --test`, `ShellCheck`) همگی سبز باشد.
2. `scripts/check_release_report.py` گزارش JSON را بدون خطا بپذیرد (`hardwareVerified: false` تا تأیید واقعی روی دستگاه).
3. مسیر بازیابی غیرمخرب برای دقیقاً همان ریویژن سخت‌افزار اثبات شده باشد (`recovery-readiness-gate`).
4. تأیید صریح انسانی مالک پروژه ثبت شده باشد.
