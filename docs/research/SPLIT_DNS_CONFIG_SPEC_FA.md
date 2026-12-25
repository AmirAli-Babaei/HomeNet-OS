# مشخصات پیکربندی Split-DNS ضد-مسموم‌سازی (dnsmasq-full + SmartDNS اختیاری)

> **وضعیت:** `LAB_ONLY` — هیچ تغییری روی مودم واقعی اعمال نشده است.  
> **پیاده‌سازی مرتبط:** [hn_dns_policy.py](../../product/gateway/core/hn_dns_policy.py) · [geo-profile.cjs](../../product/subscription/geo-profile.cjs) · [hn_render.py](../../product/gateway/core/hn_render.py).

## ۱. سیاست سه‌طبقهٔ DNS (`INFERRED` / `CONFIRMED` در تست‌های واحد)
اولویت بررسی دامنه مطابق `hn_dns_policy.classify_dns_query()`:
1. **`block`:** فهرست مسدودسازی و تبلیغات/بدافزار (بالاترین اولویت — حتی اگر زیر-دامنهٔ بانک/دولت باشد).
2. **`direct_ir`:** دسته‌های `bank` ← `gov` ← `geosite-ir` (از طریق DNS مستقیم/تأییدشدهٔ خط محلی).
3. **`tunnel`:** سایر دامنه‌ها (پیش‌فرض امن؛ از طریق تونل فعال با `DNS_TUNNEL`، و در صورت قطع تونل **Fail-Closed**).

## ۲. دفاع در برابر نشت IPv6 و Link-Local (`fe80::`)
- تمام کوئری‌های DNS از مبدأ `fe80::/10` و `::` در زنجیرهٔ `admit` رندرر `hn_render.py` مسدود می‌شوند (`AUDIT F4`).
- پاسخ‌های DNS با IPهای زیر توسط `assess_dns_answers()` رد می‌شوند:
  - IPهای شناخته‌شدهٔ مسموم‌سازی (نظیر `10.10.34.34`–`10.10.34.36`)
  - Loopback (`127.0.0.0/8`, `::1`), Unspecified (`0.0.0.0`, `::`), Link-Local (`169.254.0.0/16`, `fe80::/10`)
  - Private/CGNAT Rebinding (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `100.64.0.0/10`, `fc00::/7`) مگر در حالت مجاز صریح (`allow_private=True`).

## ۳. قالب مفهومی `dnsmasq-full` (آزمایشگاهی)
```ini
no-resolv
bogus-priv
domain-needed
stop-dns-rebind
rebind-localhost-ok
cache-size=2048
# هرگز روی تمام اینترفیس‌ها گوش ندهد؛ فقط ULA/LAN:
bind-interfaces
interface=hnlan
interface=hnguest
# مثال ارجاع دامنه‌های مستقیم/تونل (مقداردهی پویا از خروجی geo-profile.cjs):
# server=/example.ir/<LOCAL_ISP_DNS>
# server=/#/127.0.0.1#5301
```

## ۴. به‌روزرسانی اتمی لیست‌های جغرافیایی (`B4`)
1. دریافت کاندید در حافظه/فایل موقت (خارج از مسیر فعال).
2. اعتبارسنجی ساختار و ۴ دستهٔ اجباری (`geosite-ir`, `geoip-ir`, `bank`, `gov`) و چک‌سام `SHA-256` توسط `validateGeoProfile()`.
3. جایگزینی اتمی (`rename` + `fsync`)؛ در صورت هر خطا، نسخهٔ قبلی (`previous`/`current`) دست‌نخورده باقی می‌ماند.
4. نکتهٔ هم‌ترازی برای Track A: در `hn_xtables.py` (`HN_IN`) فعلاً پذیرش DNS روی `hnlan`/`hnguest` فاقد محدودیت مبدأ ULA است (`GAP 1` در [test_renderer_parity.py](../../product/gateway/core/tests/test_renderer_parity.py)).
