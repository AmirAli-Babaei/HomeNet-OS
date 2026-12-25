# ماتریس تصمیم‌گیری خروجی‌های `hn-preflight.sh` (X28) و `early_system.log` (D5H)

> **وضعیت:** `BLOCKED` تا زمان دریافت خروجی‌های پاک‌سازی‌شده (بدون IMEI/سریال/رمز) از مالک پروژه.  
> **قانون ایمنی (`CONFIRMED`):** این سند هیچ دستور SSH/ADB/AT/فلش را خودکار اجرا نمی‌کند.

## ۱. جدول تصمیم خط‌به‌خط برای `ZLT X28` (`hn-preflight.sh`)
| کلید / ماژول | نتیجهٔ مورد نیاز | تصمیم مهندسی در صورت `y` / `m` | تصمیم در صورت `off` / `unknown` |
|---|---|---|---|
| `kernel` | `4.19.205 aarch64` (گزارش‌شده) | قفل‌کردن پروفایل بیلد روی کرنل 4.19 | بررسی مجدد ABI و درایورها پیش از هر بسته‌بندی |
| `NF_TABLES` | `y` یا `m` | فعال‌سازی مسیر `hn_render.py` (`nftables`) | استفاده از مسیر `hn_xtables.py` (`iptables-legacy`) |
| `IP_NF_MANGLE` / `IP6_NF_MANGLE` | `y` یا `m` | مجوز علامت‌گذاری بسته (`CONNMARK`) برای Multi-WAN | **توقف:** هستهٔ Multi-WAN قابل اجرا نیست |
| `NETFILTER_XT_CONNMARK` | `y` یا `m` | پایداری اتصال (`sticky`) در Load-Balance | **توقف:** ریسک قطع نشست‌های بانکی/TLS |
| `NETFILTER_XT_SET` / `IP_SET_BITMAP_PORT` | `y` یا `m` | قواعد پورت و سهمیه با کارایی بالا | جایگزینی با قواعد خطی با سقف پایین‌تر |
| `IFB` / `NET_SCH_HTB` / `NET_SCH_FQ_CODEL` | `y` یا `m` | فعال‌سازی شکل‌دهی دانلود/آپلود و `hn_autorate.py` | غیرفعال‌سازی موقت QoS پیشرفته و اعلام وضعیت |
| `WIREGUARD` | `y` یا `m` | تونل هستهٔ سریع (Kernel WG) | بررسی `wireguard-go` یا `Xray`/`sing-box` userspace |
| `hw_nat` / `mtk_warp` | بررسی بارگذاری (`loaded`) | **اقدام الزامی:** ثبت هشدار تعارض با `tc`/QoS/سهمیه؛ غیرفعال‌سازی انتخابی مسیر مدیریت‌شده | عدم تداخل Offload سخت‌افزاری با accounting |

> **ابزار خودکار آماده در مخزن:** خروجی پاک‌سازی‌شده مستقیماً با `hn_ab_state.parse_preflight_output()` و `check_required_options()` ارزیابی می‌شود.

## ۲. جدول تصمیم برای `GreenPacket D5H-EA62` (`early_system.log`)
| خط مورد نیاز | چرا حیاتی است؟ | خروجی تصمیم |
|---|---|---|
| `Memory:` | تعیین سقف ایمن RAM برای `sing-box` در برابر `Xray` و اندازهٔ `cache-size` در `dnsmasq` | اگر `< 256 MiB` در دسترس: حالت سبک تک‌موتوره و سقف کم cache |
| `Kernel command line:` | تشخیص چیدمان پارتیشن‌های بوت (`A/B` در برابر تک‌اسلات)، ریشه‌فایل‌سیستم (`squashfs`/`ubifs`) و `mtdparts` | مبنای طراحی `hn_ab_state` و امکان‌پذیری Rollback واقعی |
| وضعیت `ccmni*` و Offload | تأیید اینترفیس WAN سلولی و تعارض `hw_nat`/`mtk_warp` | نگاشت دقیق نام اینترفیس در `router.json` |

## ۳. موارد غیرمرتبط که هرگز نباید به D5H نسبت داده شوند (`CONFIRMED`)
- پروژه‌های مبتنی بر **Qualcomm `sdxlemur`** / `GreenPacket-Jailbreak` به `D5H-EA62` (MediaTek T750 / MT6890، `STRONGLY_SUPPORTED`) تعلق ندارند و نباید روی آن فرض شوند.
