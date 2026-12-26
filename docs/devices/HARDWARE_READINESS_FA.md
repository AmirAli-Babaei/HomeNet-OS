# آمادگی سخت‌افزار: D5H و X28 (HN-N4B / WP15)

LAB_ONLY. این جدول فقط چیزی را می‌گوید که در مخزن سند دارد. هیچ خانه‌ای از یک مودم به دیگری کپی نشده است. هیچ دستوری روی هیچ دستگاهی اجرا نشده است.

| موضوع | GreenPacket D5H-EA62 | ZLT X28 | نیاز HomeNet |
|---|---|---|---|
| پردازنده | UNKNOWN (D5H-F20)؛ خانوادهٔ T750/MT6890 فقط REPORTED (D5H-F16) | REPORTED: چهار Cortex-A55، aarch64، MT6890 (پروفایل 08، W4) | aarch64 |
| حافظه | UNKNOWN (D5H-F19) | REPORTED: حدود 1 GiB، حدود 628 MiB برای لینوکس | 160 MiB آزاد |
| فلش و پارتیشن | STRONGLY_SUPPORTED: 50 پارتیشن MTK-NAND، جفت A/B، `user_data` حدود 441 MiB (D5H-F09 تا F11). نوع و هندسهٔ فلش UNKNOWN | REPORTED: A/B امضاشده در پروژهٔ عمومی؛ روی دستگاه ما UNKNOWN | 4 MiB به‌علاوهٔ دو برابر بسته |
| نسخهٔ هسته | STRONGLY_SUPPORTED: 4.19.205 از لاگ (D5H-F06) | REPORTED: 4.19.205 | 4.19.205 |
| تنظیمات هسته | UNKNOWN (D5H-F20) | REPORTED: بدون NF_TABLES و DSA، MODVERSIONS روشن | جدول پایین |
| شبکهٔ سلولی | CONFIRMED: `ccmni1` و `br-lan` در پنل (D5H-F28) | UNKNOWN روی دستگاه ما | یک رابط netifd |
| پشتیبان و بازگشت | REPORTED: پشتیبان تنظیمات یک بار گرفته شد، بازگردانی آزموده نشده (F13، F23) | UNKNOWN | بازگشت اثبات‌شده |

## گزینه‌هایی که هسته باید داشته باشد

برای هر دو مودم **UNKNOWN** است، چون خروجی `hn-preflight.sh` هیچ‌کدام در دست نیست.

| گزینه | برای چه | اگر نباشد |
|---|---|---|
| iptables-legacy، ipset، CONNMARK، statistic، `ip rule` با uidrange | خود هسته | هسته اجرا نمی‌شود |
| IFB، matchall، mirred، HTB، FQ-CoDel | محدودیت سرعت و صف کوتاه دانلود | بدون QoS |
| CAKE | صف بهتر | HTB با FQ-CoDel جایش را می‌گیرد |
| TUN | تونل Xray و آزمایش `hn_tun` | فقط WireGuard |
| WireGuard | تونل WireGuard | فقط Xray |
| TPROXY | نیاز نیست؛ هسته از REDIRECT و TUN استفاده می‌کند | — |
| MPTCP | ترکیب واقعی سرعت در هسته | در 4.19 اصلی وجود ندارد؛ فقط راه فضای کاربر (`lab/multipath`) |

## چه چیزی کار را باز می‌کند

1. خروجی فقط‌خواندنی `hn-preflight.sh` از هر مودم. اسکریپت چیزی نمی‌نویسد و سریال، IMEI، MAC، آدرس یا رمز چاپ نمی‌کند. اجرای آن طبق `AGENTS.md` الان مجاز نیست؛ پیشنهاد تغییر در [AGENTS_PREFLIGHT_PROPOSAL_FA.md](../ai-engineering/AGENTS_PREFLIGHT_PROPOSAL_FA.md) است و تصمیم با مالک است.
2. راه بازیابی اثبات‌شده برای هر مودم (`RECOVERY_GATES_FA.md`).

تا آن زمان WP15 در وضعیت **BLOCKED** می‌ماند و `installable` در هر دو پروفایل `False` است.
