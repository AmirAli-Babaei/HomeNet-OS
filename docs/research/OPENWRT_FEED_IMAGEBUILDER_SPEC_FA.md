# مشخصات معماری Feed و ImageBuilder در OpenWrt (D5H-EA62 و ZLT X28)

> **وضعیت:** `LAB_ONLY` — هیچ بیلد/فلش روی سخت‌افزار انجام نشده است.  
> **تاریخ تنظیم:** 2026-12-26  
> **محدوده سخت‌افزاری (`CONFIRMED`):** فقط **GreenPacket D5H-EA62** و **ZLT X28** ([SCOPE_FA.md](../SCOPE_FA.md)).

## ۱. اصل تفکیک پلتفرم (`CONFIRMED` / `INFERRED`)
- دو تارگت کاملاً مستقل تعریف می‌شوند و هیچ فریمور/پکیج کرنلی بین آن‌ها مشترک نیست:
  - `zlt-x28`: گزارش‌شده بر پایهٔ فضای کاربری OpenWrt 23.05 روی کرنل فروشنده `4.19.205` (`REPORTED`, حدود ۶۲۸ MiB RAM و ۲۸۸ MiB overlay).
  - `d5h-ea62`: مبتنی بر MediaTek T750 / MT6890 (`ccmni1`، کرنل `4.19.205`، `STRONGLY_SUPPORTED`). تا دریافت خروجی‌های `early_system.log`، حافظه/پارتیشن/بازیابی `UNKNOWN` است.

## ۲. نقشهٔ مدیریت بسته (`opkg` در برابر `apk` v3)
| مؤلفه | OpenWrt 23.05/24.10 (`opkg`) | OpenWrt 25.12+ (`apk` v3، `STRONGLY_SUPPORTED`) | وضعیت HomeNet OS |
|---|---|---|---|
| هستهٔ فایروال (کرنل 4.19) | `iptables-legacy`, `ipset`, `kmod-ipt-conntrack-extra` | در کرنل جدید: `nftables`, `kmod-nft-core` | هر دو رندرر (`hn_xtables.py` و `hn_render.py`) نگه داشته می‌شوند |
| مسیریابی چندخط | `ip-full`, `conntrack` | `ip-full`, `conntrack` | هستهٔ اختصاصی `HomeNet OS` (بدون کپی از `mwan4` AGPL-3.0) |
| DNS | `dnsmasq-full` (با ipset/nftset) | `dnsmasq-full` | اختیاری: `smartdns` |
| QoS | `tc-full`, `kmod-sched-cake`, `kmod-ifb` | `tc-full`, `kmod-sched-cake`, `kmod-ifb` | `hn_autorate.py` |
| موتور VPN | باینری مستقل `xray-core` / `sing-box` | باینری مستقل `xray-core` / `sing-box` | روتینگ توسط `engine-router.cjs` |
| ارتقا | `sysupgrade` با چک‌لیست `homenet.keep` | `owut`/ASU (هرگز `apk upgrade` کور اجرا نشود) | تأیید امضای Ed25519 توسط `update-manifest.cjs` |

## ۳. مرز مجوز و جداسازی توزیع (`SBOM`)
- تمام مؤلفه‌های ثالث و مرز توزیع آن‌ها به‌صورت ماشینی در [generate_sbom.py](../../scripts/generate_sbom.py) ثبت شده است:
  - **`AGPL-3.0-only` (`mwan4`):** `strict-isolation-no-copy` — هیچ کدی کپی یا لینک نمی‌شود.
  - **`GPL-3.0` (`sing-box`, `OpenWrt-nikki`, `qosmate`):** `sing-box` صرفاً به‌عنوان باینری مستقل (aggregate) بدون تغییر هستهٔ HomeNet OS.
  - **`MPL-2.0` (`Xray-core`):** باینری مستقل؛ تغییرات در خود فایل‌های MPL باید تحت MPL بازنشر شوند.
  - **`GPL-2.0` (`OpenWrt`, `podkop`, `mwan3-nft`, `cake-autorate`):** صرفاً مرجع تحقیق یا پیاده‌سازی مستقل clean-room.
  - **`BSL-1.1` (`ZeroTier`):** نیازمند بازبینی حقوقی قبل از هرگونه توزیع تجاری.

## ۴. چک‌لیست آماده‌سازی ImageBuilder (پیش‌شرط ورود به فاز بیلد)
1. خروجی `hn-preflight.sh` روی X28 دریافت و با `hn_ab_state.parse_preflight_output()` و `check_required_options()` اعتبارسنجی شود (`BLOCKED`).
2. نقشهٔ حافظه و خط فرمان کرنل از `early_system.log` روی D5H استخراج شود (`BLOCKED`).
3. فایل SBOM خروجی `python -B scripts/generate_sbom.py` ضمیمهٔ هر بستهٔ کاندید شود.
4. بدون امضای Ed25519 معتبر و قفل تارگت (`d5h-ea62` یا `zlt-x28`) هیچ تصویری برای تست سخت‌افزاری پیشنهاد نمی‌شود.
