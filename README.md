<p align="center"><img src="docs/assets/banner.svg" alt="HomeNet OS" width="100%"></p>

<h1 align="center">HomeNet OS</h1>
<p align="center"><b>سیستم‌عامل گیت‌وی چنداینترنتی برای مودم‌های D5H و X28</b><br>
<i>A multi-WAN gateway firmware project for the GreenPacket D5H and ZLT X28 — Persian-first, open, and lab-safe.</i></p>

<p align="center">
  <img alt="Status" src="https://img.shields.io/badge/status-lab%20prototype-orange">
  <img alt="Hardware" src="https://img.shields.io/badge/hardware-D5H%20%2B%20X28%20only-blue">
  <img alt="Safety" src="https://img.shields.io/badge/safety-LAB_ONLY-red">
  <img alt="Panel" src="https://img.shields.io/badge/panel-Persian%20RTL%20%2F%20English-green">
  <img alt="Base" src="https://img.shields.io/badge/base-OpenWrt%20userspace-lightgrey">
</p>

> **محدوده سخت‌افزاری: فقط D5H و X28.** هیچ مدل دیگری هدف پروژه نیست؛ بقیه فقط مرجع تحقیق‌اند. جزئیات: [docs/SCOPE_FA.md](docs/SCOPE_FA.md)

---

## این پروژه چیست؟

HomeNet OS یک سیستم مدیریت شبکه و گیت‌وی چنداینترنتی (multi-WAN) است که برای دو مودم سلولی مشخص ساخته می‌شود: **GreenPacket D5H-EA62** و **ZLT X28**. هدف، ترکیب بهترین قابلیت‌های فریمورهای موجود — پنل فارسی، VPN و پروکسی، load balance و failover، QoS و سهمیه، کنترل والدین و مدیریت سلولی — در یک فریمور یکپارچه، متن‌باز و بدون قفل لایسنس است.

> ⚠️ **وضعیت صادقانه:** پروژه امروز یک **نمونه آزمایشگاهی (lab prototype)** است. هسته گیت‌وی در محیط Debian/QEMU با تست‌های واقعی بسته‌ای اثبات شده، اما فریمور نهایی روی سخت‌افزار واقعی D5H/X28 هنوز اعتبارسنجی نشده و گیت‌های ریکاوری و روت بازند. هیچ ادعای محصول آماده‌ای در کار نیست.

## 🎯 دامنه سخت‌افزاری

| دستگاه | نقش | وضعیت |
|---|---|---|
| **GreenPacket D5H-EA62** | هدف اصلی | هویت تقریباً بسته (خانواده MediaTek T750)، بدون روت/ریکاوری عمومی — LAB_ONLY |
| **ZLT X28** | هدف دوم و مرجع معماری | پروژه عمومی OpenWrt userspace روی کرنل فروشنده 4.19 |
| هر دستگاه دیگر | ❌ خارج از دامنه | فقط مرجع تحقیق (WRTPro، GL.iNet، Peplink، MikroTik و…) |

## ✨ قابلیت‌ها

| دسته | قابلیت | وضعیت |
|---|---|---|
| 🌐 Multi-WAN | Failover، Load-Balance، Bonding اختیاری با Hub کاربر | هسته در QEMU اثبات‌شده |
| 🔐 VPN/پروکسی | اشتراک یک‌پیست، انتخاب خودکار سریع‌ترین سرور، sing-box + Xray (XHTTP/REALITY)، کیل‌سوییچ | پارسر/انتخاب/پروب ساخته‌شده |
| 🇮🇷 مسیریابی ایران | سایت‌های ایرانی مستقیم، لیست بانکی/دولتی fail-closed | تحقیق و طراحی کامل |
| 📶 سلولی | قفل باند و قفل دکل **قابل انتخاب کاربر**، SMS/USSD، سیگنال و تجمیع فرکانس | الزامات UX ثبت‌شده |
| 👨‍👩‍👧 والدین | پروفایل هر فرزند، زمان‌بندی خواب/تکلیف، SafeSearch، SSID جدا | تحقیق کامل |
| ⚖️ QoS/سهمیه | CAKE روی هر WAN، سهمیه هر دستگاه، گزارش مصرف | هسته و قرارداد سهمیه |
| 🛡️ امنیت | فایروال، DNS امن، ضد نشت IPv6/DNS، بکاپ رمزنگاری‌شده، OTA امضاشده | طراحی و بازبینی |
| 🖥️ پنل | فارسی RTL کامل + انگلیسی، تقویم جلالی، داشبورد زنده | نمونه اولیه |

## 🏗️ معماری

```mermaid
flowchart TB
    subgraph WAN["اینترنت‌ها"]
        S1["سیم‌کارت ۱<br/>D5H / X28"]
        S2["سیم‌کارت ۲ / WAN دوم"]
    end
    subgraph CORE["هسته HomeNet"]
        MW["Multi-WAN<br/>Failover · Load-Balance · Bonding"]
        POL["موتور سیاست یکپارچه<br/>دستگاه × WAN × VPN"]
        QOS["QoS / سهمیه<br/>CAKE + nft counters"]
        FW["فایروال + DNS<br/>ضد نشت"]
    end
    subgraph VPN["لایه VPN — فقط یکی فعال"]
        SB["sing-box<br/>پیش‌فرض"]
        XR["Xray<br/>XHTTP / REALITY"]
    end
    LAN["شبکه خانه<br/>اصلی · مهمان · IoT · بچه‌ها"]
    PANEL["پنل فارسی RTL"]
    S1 --> MW; S2 --> MW
    MW --> POL --> QOS --> FW --> LAN
    POL -.-> SB; POL -.-> XR
    PANEL -.-> POL
```

## 🧩 ترکیب فریمور نهایی

بهترینِ هر دسته، کنار هم — نقشه کامل در [FIRMWARE_BLUEPRINT_FA.md](docs/knowledge-base/research/FIRMWARE_BLUEPRINT_FA.md):

| لایه | انتخاب | الهام از |
|---|---|---|
| بیس | OpenWrt با feed اختصاصی و ImageBuilder (نه فورک) | OpenWrt |
| VPN | دو هسته، فقط یکی فعال: sing-box پیش‌فرض، Xray برای XHTTP | PassWall · HomeProxy · WRTPro |
| Multi-WAN | سه حالت جدا؛ پیش‌فرض بدون VPS | mwan3 · Peplink · MikroTik |
| QoS/والدین | CAKE روی هر WAN، UX مدل Firewalla | Firewalla · ASUS |
| سلولی | دیمن سبک خودمان روی بک‌اند بومی T750 | X28 userspace |
| Wi-Fi | usteer، سه SSID جدا، k+v روشن | OpenWrt · AiMesh |
| آپدیت | OTA امضاشده Ed25519 با ضد rollback | RAUC |

## 📊 وضعیت و نقشه راه

| مرحله | وضعیت |
|---|---|
| تحقیق نمونه‌های مشابه و بازار ایران (۶ دور) | ✅ انجام‌شده |
| هسته گیت‌وی در QEMU (فوروارد، NAT، failover، QoS، VPN) | ✅ اثبات آزمایشگاهی |
| اشتراک VPN: پارسر، انتخاب سریع‌ترین، پروب، پل به هسته | ✅ ساخته‌شده |
| پنل فارسی و اتصال subscription | 🔄 در حال انجام |
| شناسنامه ریویژن و گیت‌های ریکاوری D5H/X28 | ⛔ باز — مانع فریمور واقعی |
| فریمور روی سخت‌افزار واقعی | ⏳ بعد از عبور از گیت‌های انتشار |
| Bonding با Hub و eSIM | 📅 فاز بعد |

## 📚 پایگاه دانش تحقیق

**نقطهٔ ورود واحد برای همهٔ تحقیقات (۷۷+ سند) و همهٔ ایجنت‌ها:** [`docs/research/ALL_RESEARCH_HUB_FA.md`](docs/research/ALL_RESEARCH_HUB_FA.md) · [ماتریس جامع ترکیب ۳۰+ پروژه (۲۰۲۶)](docs/research/MASTER_COMPOSITION_MATRIX_2026_FA.md)

شش دور تحقیق با منبع در [`docs/knowledge-base/research/`](docs/knowledge-base/research/) — از جمله:

- [نقشه ترکیب فریمور](docs/knowledge-base/research/FIRMWARE_BLUEPRINT_FA.md) · [نمونه‌های مشابه](docs/knowledge-base/research/SIMILAR3_INDEX_FA.md) · [هویت D5H](docs/knowledge-base/research/D5H_IDENTITY_FA.md)
- [OpenWrt و PassWall](docs/knowledge-base/research/OPENWRT_PASSWALL_FA.md) · [sing-box و Xray](docs/knowledge-base/research/SINGBOX_XRAY_FA.md) · [Multi-WAN عمیق](docs/knowledge-base/research/MULTIWAN_DEEP_FA.md)
- [اکوسیستم ایران](docs/knowledge-base/research/IRAN_ECOSYSTEM_FA.md) · [سلولی ایران](docs/knowledge-base/research/IRAN_CELLULAR_FA.md) · [امنیت و حریم خصوصی](docs/knowledge-base/research/SECURITY_PRIVACY_FA.md)
- [قفل باند قابل انتخاب کاربر](docs/knowledge-base/research/BAND_LOCK_UX_FA.md) · [دامنه پروژه](docs/SCOPE_FA.md)

## 🚀 شروع سریع

- قوانین مهندسی: [AGENTS.md](AGENTS.md) · نمای کلی: [START_HERE_FA.md](START_HERE_FA.md)
- نیازمندی‌ها و معماری: [docs/knowledge-base](docs/knowledge-base/00_MASTER_README.md) · نرم‌افزار موجود: [product](product/README_FA.md)
- آخرین اعتبارسنجی آزمایشگاهی: [Phase 6C](reports/gateway/phase6c/PHASE6C_FINAL_FA.md) · خط مبنای قبلی: [Phase 6B](reports/gateway/phase6b/PHASE6B_FINAL_FA.md)

## 🔒 ایمنی — LAB_ONLY

هیچ فلش، تغییر تنظیمات، ریبوت، SSH یا exploit روی مودم واقعی انجام نمی‌شود؛ فقط بازرسی read-only مجازِ ثبت‌شده در [AGENTS.md](AGENTS.md). یافته‌های سخت‌افزار واقعی از نتایج آزمایشگاه مجازی جدا گزارش می‌شوند و تا عبور از گیت‌های انتشار، پروژه LAB_ONLY می‌ماند.

## 👥 تیم و همکاری

پروژه با همکاری انسان‌ها و ایجنت‌های AI پیش می‌رود (Codex، Claude، Antigravity و بقیه). هر تغییر در شاخه جدا، با تست قابل بازتولید و PR ثبت می‌شود. قبل از مشارکت [CONTRIBUTING.md](CONTRIBUTING.md) و [AGENTS.md](AGENTS.md) را بخوانید؛ کاری که مدل دیگری غیر از D5H/X28 را هدف بگیرد خارج از دامنه است.

## 📄 لایسنس

کد و اسناد این مخزن خصوصی‌اند و لایسنس عمومی برایشان اعلام نشده است. کامپوننت‌های شخص ثالث (OpenWrt، sing-box، Xray و…) لایسنس‌های خودشان را دارند؛ جزئیات و انطباق در اسناد تحقیق لایسنس و `docs/ai-engineering/` ثبت شده است.

---

<p align="center"><i>HomeNet OS — ساخته‌شده برای D5H و X28، با پنل فارسی و بدون قفل لایسنس.</i></p>
