# ماتریس جامع تحقیق و ترکیب فریمورها و ابزارهای مشابه برای HomeNet OS

- **تاریخ دسترسی به منابع وب:** `2026-12-26`
- **محدودهٔ سخت‌افزاری هدف (`CONFIRMED` طبق `docs/SCOPE_FA.md`):** فقط **GreenPacket D5H-EA62** و **ZLT X28**. سایر مدل‌ها، سیستم‌عامل‌ها و محصولات صرفاً **مرجع تحقیق** هستند.
- **حالت پروژه:** `LAB_ONLY` (هیچ ادعای سازگاری سخت‌افزاری بدون شاهد روی دقیقاً همان revision انجام نمی‌شود).
- **هدف سند:** پاسخ یکپارچه به این پرسش که «کدام قابلیت از کدام فریمور/پروژهٔ باز یا تجاری را باید **برداریم، بازطراحی کنیم، کنار هم ترکیب کنیم، یا رد کنیم** تا HomeNet OS بهترین ترکیب VPN + Multi-WAN/Failover/Load-Balance + مودم 5G + QoS/Quota + DNS/امنیت + پنل را روی سقف کرنل `4.19` داشته باشد.»

---

## ۱. واقعیت‌سنجی سخت‌افزار هدف و تله‌های تحقیقاتی

| موضوع | وضعیت | برچسب | شاهد / منبع و محدودیت |
|---|---|---|---|
| **GreenPacket D5H-EA62** چیپست | **MediaTek T750 / MT6890** + رابط سلولی `ccmni` (نه Qualcomm!) | `STRONGLY_SUPPORTED` | [GreenPacket D5H](https://www.greenpacket.com/) + [MediaTek T750](https://www.mediatek.com/) + لاگ محلی مالک (`ccmni1` و کرنل `4.19.205`). *هشدار تعارض:* برخی جستجوهای عمومی به اشتباه خانوادهٔ D5H را با مدل‌های Qualcomm (`sdxlemur` در `GreenPacket-Jailbreak`) یکی می‌گیرند — آن پروژه نباید مبنای سخت‌افزار D5H-EA62 قرار گیرد. |
| **ZLT X28** پشتیبانی OpenWrt جامعه | `mralinp/zlt-x28-openwrt` روی userspace OpenWrt 23.05 با **کرنل vendor `4.19.205`** (`aarch64 musl`)، ~628 MiB RAM در دسترس لینوکس و ~288 MiB فضای overlay | `REPORTED` | https://github.com/mralinp/zlt-x28-openwrt (دسترسی `2026-12-26`). فقط برای X28 گزارش شده؛ به D5H تعمیم داده نمی‌شود. |
| **D5H-EA62** OpenWrt آماده | تصویر رسمی OpenWrt برای D5H-EA62 وجود ندارد؛ وضعیت قفل بوت، SoC دقیق برد محلی و بازیابی همچنان نیازمند شاهد سخت‌افزاری است | `UNKNOWN` | بررسی عمومی GitHub/OpenWrt (`2026-12-26`)؛ در انتظار `early_system.log` محلی. |
| تداخل **HNAT / `hw_nat` / `mtk_warp`** با SQM و سهمیه | روی پلتفرم MediaTek (4.19 + MT7531 + MT7915)، شتاب سخت‌افزاری NAT/WED بسته‌های established را از netfilter و `tc` عبور می‌دهد و SQM، accounting و سهمیه را بی‌اثر می‌کند | `STRONGLY_SUPPORTED` | [OpenWrt SQM/Offload Docs](https://openwrt.org/) و بحث‌های GL.iNet/MediaTek (`2026-12-26`). |
| گذار **OpenWrt 25.12** از `opkg` به `apk` v3 و `ucode` | OpenWrt 25.12 رسماً `apk` را جایگزین `opkg` کرد (هشدار صریح ضد `apk upgrade` کور روی روتر زنده)؛ `firewall4` و اسکریپت‌های شبکه به `ucode` مهاجرت کرده‌اند | `STRONGLY_SUPPORTED` | [OpenWrt 25.12 docs](https://openwrt.org/) و گزارش Help Net Security (`2026-12-26`). *محدودیت:* این روی کرنل `4.19` هدف، نیازمند سازگاری کامل `xtables`/`legacy` است. |

---

## ۲. ماتریس کامل پروژه‌های مرجع (۹ لایهٔ معماری)

### لایهٔ ۱: سیستم‌عامل و فریمور پایه (OS / Base Firmware)
| پروژه | منبع / ریپو | مجوز | وضعیت و قوت اصلی | تصمیم برای HomeNet OS | برچسب |
|---|---|---|---|---|---|
| **OpenWrt (24.10 / 25.12)** | https://openwrt.org | `GPL-2.0` | استاندارد اصلی، `firewall4`/`ucode`، `apk` v3، `ASU`/`owut` | **پایهٔ معماری** (روی کرنل `4.19` هدف فقط با لایهٔ `xtables` و بدون اتکا به `nftables` تا تأیید `hn-preflight.sh`) | `STRONGLY_SUPPORTED` |
| **ImmortalWrt** | https://github.com/immortalwrt/immortalwrt | `GPL-2.0` | بستهٔ غنی، پشتیبانی گستردهٔ درایور و پروکسی | **مرجع بسته‌سازی** و پکیج‌های کاربران | `REPORTED` |
| **ROOter / GoldenOrb** | https://github.com/ROOterDairyman/Goldenorb | `GPL-2.0` | بهترین تمرکز تاریخی OpenWrt روی مودم‌های 4G/5G (APN، SMS، signal، lock) | **الگوبرداری از UX سلولی** (بدون ادغام مستقیم درایور نامتناسب) | `REPORTED` |
| **iStoreOS / Kwrt** | https://github.com/kiddin9/Kwrt | `GPL-2.0` | اپ‌استور ساده، build خودکار با GitHub Actions | **الگوبرداری از تجربهٔ نصب ساده و CI build** | `REPORTED` |
| **Gargoyle** | https://www.gargoyle-router.com/ | `GPL-2.0` | بهترین مدل بومی سهمیه/سقف مصرف (hard/soft cap) با فرانت‌اند متن‌باز | **الگوبرداری در `product/quota/ledger.cjs` (PR #70)** | `STRONGLY_SUPPORTED` |
| **FreshTomato / DD-WRT** | https://freshtomato.org/ | `GPL` / ترکیبی | مانیتورینگ تاریخی مصرف و محدودکنندهٔ سرعت IP/MAC | فقط مرجع UX؛ **DD-WRT** به‌دلیل محدودیت‌های بازتوزیع رد می‌شود | `REPORTED` |

### لایهٔ ۲: VPN / Proxy / Anti-DPI
| پروژه | ریپو | مجوز | قوت اصلی (2025–2026) | تصمیم برای HomeNet OS | برچسب |
|---|---|---|---|---|---|
| **Xray-core** | https://github.com/XTLS/Xray-core | `MPL-2.0` | مرجع اصلی **XHTTP** و **VLESS+REALITY+ML-KEM (`X25519MLKEM768`)** | **موتور اول (Aggregation)** — سازگار با `hn_vpn.py` و `config-render.cjs` | `STRONGLY_SUPPORTED` |
| **sing-box** | https://github.com/SagerNet/sing-box | `GPL-3.0` | پشتیبانی بومی **Hysteria2 / TUIC** و طراحی ماژولار؛ *تعارض 2026:* Xray v26.9.8+ کلید هیبریدی ML-KEM را در REALITY سفت‌تر کرد و روی `sing-box` استاندارد خطای `reality verification failed` داد | **موتور دوم (فقط با ایزوله‌سازی مجوز GPLv3)** + routing آگاه از نسخه در **`engine-router.cjs` (PR #67)** | `STRONGLY_SUPPORTED` |
| **PassWall / PassWall2** | https://github.com/Openwrt-Passwall/openwrt-passwall و `openwrt-passwall2` | `GPL-3.0` | محبوب‌ترین UI چندموتورهٔ OpenWrt (~10k استار، رلیز `26.x`، پشتیبانی `opkg` و `apk`) | **الگوبرداری ازUX اشتراک و مدیریت نود** (کد مستقیم کپی نمی‌شود) | `REPORTED` |
| **OpenClash / Mihomo** | https://github.com/vernesong/OpenClash | `MIT` (~28k استار) | Rule-set بسیار قدرتمند و داشبوردهای مدرن (`metacubexd`/`YACD`) | **الگوبرداری از UX داشبورد و rule-set**؛ هسته سنگین‌تر برای RAM محدود | `REPORTED` |
| **HomeProxy (`Re:HomeProxy`)** | https://github.com/VIKINGYFY/HomeProxy | `GPL-2.0` | رابط تمیز `sing-box` + TPROXY و فورک‌های دارای ByeDPI/Zapret2 | **الگوبرداری از تفکیک ACL و قوانین ساده** | `REPORTED` |
| **Nikki** | https://github.com/nikkinikki-org/OpenWrt-nikki | `GPL-3.0` *(تأییدشده از `LICENSE` مخزن)* | طراحی مینیمال برای روترهای 256MB روی `firewall4` (Redirect/TPROXY/TUN) | **الگوبرداری از ردپای کم RAM** (در صورت استفاده، ایزوله‌سازی GPLv3 لازم است) | `STRONGLY_SUPPORTED` |
| **Podkop** | https://github.com/itdoginfo/podkop | `GPL-2.0` *(تأییدشده از مستندات مخزن)* | تفکیک هدفمند سرویس‌ها و fallback ساده بر پایهٔ `ash` | **الگوبرداری از UX تفکیک اپلیکیشن/دامنه** | `STRONGLY_SUPPORTED` |
| **WRTPro** | https://wrtpro.ir/ | **بسته/تجاری** | UX آمادهٔ ایرانی (PassWall2، جداسازی بانک/ایران، چندWAN) | **فقط مرجع قابلیت‌های موردنیاز کاربر ایرانی**؛ هیچ کد یا قفل لایسنس کپی نمی‌شود | `REPORTED` |
| **AmneziaWG** | https://github.com/amnezia-vpn/amneziawg-openwrt | `GPL-2.0` | WireGuard مبهم‌شده ضد DPI (نیازمند `kmod` هماهنگ با کرنل) | **افزونهٔ آینده** — تا تأیید کرنل `4.19` هدف، `UNKNOWN` | `REPORTED` |
| **Zapret / ByeDPI** | https://github.com/bol-van/zapret و `hufrea/byedpi` | `MIT` | دورزدن DPI در سطح بسته/پروکسی سبک بدون تونل کامل | **ماژول اختیاری سبک** (مستقل از ترافیک بانک/حساس) | `STRONGLY_SUPPORTED` |

### لایهٔ ۳: Multi-WAN / Failover / Load Balancing / Bonding
| پروژه | منبع | مجوز | بهترین ایده برای ترکیب | تصمیم برای HomeNet OS | برچسب |
|---|---|---|---|---|---|
| **MikroTik RouterOS 7** | https://mikrotik.com/ | تجاری | **PCC** (پایداری اتصال برای بانک/SSL) + **Recursive Routing** (پایش IP عمومی واقعی نه فقط gateway ISP) | **الگوبرداری کامل در منطق `hn_wan_health.py` (PR #72) و `ct mark` پایدار** | `STRONGLY_SUPPORTED` |
| **OPNsense Gateway Groups** | https://docs.opnsense.org/ | `BSD-2-Clause` | ترکیب هم‌زمان Load-Balance و Failover با **Tier 1 / Tier 2** | **الگوبرداری در مدل اولویت خط‌ها** (به‌جای دوحالتهٔ خشک) | `STRONGLY_SUPPORTED` |
| **Teltonika RutOS / GL.iNet 4.x** | https://teltonika-networks.com/ · https://www.gl-inet.com/ | تجاری / OpenWrt-based | سادگی UX برای کاربر خانگی/صنعتی و sticky sessions خودکار | **الگوبرداری در طراحی پنل فارسی** | `REPORTED` |
| **`mwan3-nft` (`dl12345/mwan3`)** | https://github.com/dl12345/mwan3 | `GPL-2.0` | جدول مستقل `inet mwan3` (مصون از reload `fw4`) + ابزار **`mwan3ct`** (باینری سبک C برای flush اتمیک conntrack بر اساس mark) + daemon با `ucode` + **Traffic Path Simulator** در UI | **الگوبرداری از `mwan3ct` و شبیه‌ساز مسیر در پنل** | `STRONGLY_SUPPORTED` |
| **`mwan4`** | https://github.com/mossdef-org/mwan4 | `AGPL-3.0` *(تأییدشده از `LICENSE` مخزن)* | بازنویسی ماژولار با `ucode` و فایل `nft` اتمیک | **مرجع طراحی API** (*توجه:* مجوز `AGPL-3.0` محدودیت شدیدتر برای خدمات شبکه‌ای/توزیع دارد!) | `STRONGLY_SUPPORTED` |
| **OpenMPTCProuter** | https://github.com/Ysurac/openmptcprouter | `GPL-3.0` | ترکیب چند خط با **MPTCP + VPS** (Shadowsocks/Glorytun) | **محدودیت حیاتی:** نیازمند کرنل MPTCP و VPS اختصاصی؛ روی کرنل `4.19` هدف `UNKNOWN`/`UNSUPPORTED` تا تأیید preflight | `STRONGLY_SUPPORTED` |
| **SmoothWAN** | https://github.com/SmoothWAN/SmoothWAN | `BSD-3-Clause` | ترکیب bonding/failover کاربرپسند (TinyFEC / Engarde / Speedify) | **مرجع لایهٔ bonding اختیاری userspace روی VPS** | `REPORTED` |
| **Glorytun** | https://github.com/angt/glorytun | `BSD-2-Clause` | تونل UDP چندمسیرهٔ سبک (بدیل غیر-MPTCP) | **گزینهٔ کاندیدای R&D** برای bonding در سطح userspace | `REPORTED` |

### لایهٔ ۴: مدیریت مودم 5G/LTE (Cellular Layer)
| پروژه | ریپو | مجوز | قوت اصلی | تصمیم | برچسب |
|---|---|---|---|---|---|
| **`modemdata` / `luci-app-modemdata`** | https://github.com/obsy/modemdata و `4IceG/modemdata` | `GPL-2.0` | جانشین مدرن `3ginfo-lite` برای نمایش RSRP/RSRQ/SINR/NSA/SA | **الگوبرداری در مدل نرمال سیگنال (B19)** | `REPORTED` |
| **`modemband` / `luci-app-modemband`** | https://github.com/4IceG/luci-app-modemband | `GPL-2.0` | قفل باند 4G/5G کاربرمحور | **الگوبرداری مستقیم UX در `hn_band_lock.py` (PR #78 — Auto پیش‌فرض!)** | `STRONGLY_SUPPORTED` |
| **`sms-tool` / `luci-app-sms-tool`** | اکوسystem `4IceG` / `obsy` | `GPL-2.0` | ارسال/دریافت SMS و USSD روی پورت AT | **گزینهٔ آینده** (تا تأیید کانال AT و گیت‌های HNET-05 در دسترس نیست) | `REPORTED` |

### لایهٔ ۵: Split DNS، مسدودسازی و حریم خصوصی
| پروژه | ریپو | مجوز | قوت اصلی | تصمیم | برچسب |
|---|---|---|---|---|---|
| **SmartDNS** | https://github.com/pymumu/smartdns | `GPL-3.0` | پرس‌وجوی موازی، انتخاب سریع‌ترین IP و تفکیک گروهی دامنه‌ها | **الگوبرداری برای سیاست DNS سه‌کلاسه (`hn_dns_policy.py` PR #76)** | `STRONGLY_SUPPORTED` |
| **AdGuard Home** | https://github.com/AdguardTeam/AdGuardHome | `GPL-3.0` | پنل بسیار قوی مسدودسازی تبلیغات/آمار کلاینت | **افزونهٔ اختیاری** (مصرف RAM/Flash بیشتر روی مودم کلاس T750) | `STRONGLY_SUPPORTED` |
| **Unbound / DNSCrypt-Proxy** | `NLnetLabs/unbound` · `DNSCrypt/dnscrypt-proxy` | `BSD-3-Clause` / `ISC` | حل بازگشتی و رمزنگاری DoH/DoT سبک | **گزینه‌های مجوز-دوستانه برای لایهٔ DNS** | `STRONGLY_SUPPORTED` |
| **dnsmasq-full** | OpenWrt core | `GPL-2.0+` | بسیار سبک، بومی DHCP + DNS + `ipset`/`nftset` | **پیش‌فرض سبک روی کرنل `4.19`** | `STRONGLY_SUPPORTED` |

### لایهٔ ۶: QoS / SQM / Accounting / Parental
| پروژه | ریپو | مجوز | وضعیت و نکتهٔ مهم | تصمیم | برچسب |
|---|---|---|---|---|---|
| **sqm-scripts (CAKE / fq_codel)** | https://github.com/tohojo/sqm-scripts | `GPL-2.0` | استاندارد طلایی حذف bufferbloat | **پیش‌فرض زمانی که `hw_nat`/`mtk_warp` خاموش است** | `STRONGLY_SUPPORTED` |
| **qosify** | https://github.com/openwrt/qosify | `GPL-2.0+` | طبقه‌بندی هوشمند با eBPF | نیازمند کرنل جدیدتر از `4.19`؛ **فعلاً رد می‌شود** | `STRONGLY_SUPPORTED` |
| **nlbwmon** | https://github.com/jow-/nlbwmon | `ISC` | حسابداری بسیار سبک conntrack | **کاندیدای عالی برای ورودی `ledger.cjs`** | `STRONGLY_SUPPORTED` |
| **bandix (`openwrt-bandix`)** | https://github.com/timsaya/openwrt-bandix | `Apache-2.0` | مانیتورینگ زندهٔ مدرن سرعت و مصرف با مجوز باز | **الگوبرداری از UX نمودار سرعت زنده** | `REPORTED` |
| **`hudra0/qosmate`** | https://github.com/hudra0/qosmate | `GPL-3.0` | مدیریت QoS مبتنی بر `nftables` با CAKE/HFSC/HTB و `tc-ctinfo` برای بازیابی DSCP در ingress | **مرجع معماری QoS/DSCP** (برتر از `nft-qos` رهاشده) | `STRONGLY_SUPPORTED` |
| **OpenAppFilter (`luci-app-oaf`)** | https://github.com/destan19/OpenAppFilter | `GPL-2.0` *(قید محدودیت تجاری توسط نویسنده)* | فیلتر DPI اپلیکیشن‌ها | **به‌دلیل بار CPU و قید تجاری، فقط مرجع؛** از `hn_parental.py` (PR #80) استفاده می‌شود | `REPORTED` |
| **nft-qos** | https://github.com/rosywrt/nft-qos | `Apache-2.0` | رهاشده از ۲۰۲۲ و **حذف‌شده از feed رسمی OpenWrt 25.12** | **رد می‌شود** (استفاده از `tc` + `ledger.cjs`) | `STRONGLY_SUPPORTED` |

### لایهٔ ۷: Mesh / دسترسی از راه دور (Remote Access)
| پروژه | ریپو | مجوز | وضعیت | تصمیم | برچسب |
|---|---|---|---|---|---|
| **Tailscale + Headscale** | `tailscale/tailscale` · `juanfont/headscale` | `BSD-3-Clause` | WireGuard + کنترل‌پلین خودمیزبان | **افزونهٔ اختیاری تمیز از نظر مجوز** | `STRONGLY_SUPPORTED` |
| **NetBird** | https://github.com/netbirdio/netbird | `BSD-3-Clause` (کلاینت) / `AGPLv3` (سرور) | پکیج رسمی در feed OpenWrt | گزینهٔ اختیاری (مراقب AGPLv3 بخش سرور باشید) | `STRONGLY_SUPPORTED` |
| **ZeroTier** | https://github.com/zerotier/ZeroTierOne | `BSL-1.1` | امولیشن L2 | **رد از هسته** به‌دلیل مجوز BSL و حجم باینری | `STRONGLY_SUPPORTED` |

---

## ۳. معماری پیشنهادی ترکیبی HomeNet OS (Best-of-Breed)

```text
[پنل فارسی ساده — الهام از GL.iNet + Gargoyle + Traffic Path Simulator (mwan3-nft)]
        │
[هستهٔ تراکنشی HomeNet OS — confirm / auto-rollback (PR #7, #12, #73)]
   ├── VPN/Proxy Layer   : Xray-core (MPL-2.0: XHTTP + REALITY ML-KEM) + sing-box اختیاری ایزوله (GPL-3.0: Hysteria2/TUIC)
   │                       مدیریت‌شده توسط engine-router.cjs (PR #67) + config-render.cjs + geo-profile.cjs (B4)
   ├── Anti-DPI (اختیاری): Zapret / ByeDPI (MIT) — خاموش به‌صورت پیش‌فرض، مستقل از بانک/دولت
   ├── Multi-WAN Engine  : مدل Tier (OPNsense) + Sticky PCC (MikroTik) + Recursive Health k-of-n (hn_wan_health.py PR #72)
   ├── DNS Split Layer   : dnsmasq-full (GPL-2.0+) + سیاست سه‌کلاسه + ضد poisoning/rebinding (hn_dns_policy.py PR #76)
   ├── QoS & Quota Layer : tc (CAKE/HTB) با آگاهی از تداخل HNAT + ledger.cjs ضد ریبوت (الهام از Gargoyle/nlbwmon)
   ├── Parental/Guest    : hn_parental.py (PR #80) + ایزوله‌سازی VLAN/مهمان بدون وابستگی به MAC
   ├── Cellular UX Layer : hn_band_lock.py (PR #78 — Auto پیش‌فرض) + مدل نرمال سیگنال (الهام از modemdata/modemband)
   └── Backup & Recovery : backup.cjs ضد راز و path-traversal + گیت‌های G1..G9 (HNET-05)
```

## ۴. یافته‌های تکمیلی دور دوم (`2026-12-26`)

### لایهٔ ۸: Autorate برای 5G/LTE، جایگزین‌های OS، Observability، Captive Portal و ارتقای امن
| پروژه | ریپو / منبع | مجوز | ویژگی کلیدی | تصمیم برای HomeNet OS | برچسب |
|---|---|---|---|---|---|
| **`cake-autorate`** | https://github.com/lynxthecat/cake-autorate | `GPL-2.0` | تنظیم زندهٔ پهنای‌باند **CAKE** بر اساس RTT/OWD برای لینک‌های **5G/LTE** با سرعت متغیر | **کاندیدای کلیدی QoS سلولی** (در کنار خاموش‌بودن `hw_nat`/`mtk_warp`) | `STRONGLY_SUPPORTED` |
| **`sqm-autorate` / `unRAVEL`** | https://github.com/sqm-autorate/sqm-autorate · https://github.com/Lochnair/unravel | `MPL-2.0` | پیاده‌سازی مدرن (شامل پورت Rust) برای کنترل تطبیقی bufferbloat | **گزینهٔ کم‌مصرف CPU/RAM** با مجوز `MPL-2.0` سازگارتر | `STRONGLY_SUPPORTED` |
| **Asuswrt-Merlin** | https://github.com/RMerl/asuswrt-merlin.ng | `GPL-2.0` *(+ blob وندور)* | **VPN Director**، **DNS Director** و هوک‌های رویداد `wan-event` | **الگوبرداری ازUX سیاست per-device VPN/DNS** | `STRONGLY_SUPPORTED` |
| **FriendlyWrt** | https://github.com/friendlyarm/friendlywrt | `GPL-2.0` | ساخت خودکار Image با GitHub Actions و پارتیشن‌بندی تمیز | **الگوبرداری از پایپ‌لاین build** | `REPORTED` |
| **VyOS** | https://github.com/vyos/vyos-1x | `GPL-2.0` | **تغییر تراکنشی (`commit` / `rollback`)** و فایروال مبتنی بر zone | **الگوی هم‌ارز هستهٔ تراکنشی `confirm`/`revert` ما** | `STRONGLY_SUPPORTED` |
| **pfSense CE** | https://github.com/pfsense/pfsense | `Apache-2.0` | فایروال سازمانی FreeBSD `pf` و multi-WAN | **مرجع UX فایروال و لاگینگ** | `STRONGLY_SUPPORTED` |
| **openNDS** | https://github.com/openNDS/openNDS | `GPL-2.0` | Captive Portal سبک برای شبکهٔ مهمان/VLAN جدا | **گزینهٔ اختیاری شبکهٔ مهمان** | `STRONGLY_SUPPORTED` |
| **`prometheus-node-exporter-lua`** | feed رسمی OpenWrt | مجوز باز OpenWrt | متریک فوق‌سبک بدون نوشتن مداوم RRD روی حافظهٔ NAND/Flash | **برتر از `collectd` برای دوام Flash** (هم‌راستا با `STORAGE_FLASH_LOG_FA.md`) | `STRONGLY_SUPPORTED` |
| **`owut` / Attended Sysupgrade (ASU)** | feed رسمی OpenWrt | مجوز باز OpenWrt | ارتقای امن فریمور همراه با حفظ پکیج‌ها (جایگزین `apk upgrade` کور) | **الگوی رسمی ارتقای امن OpenWrt 25.12** | `STRONGLY_SUPPORTED` |
| **`luci-app-atinout` / `sms-tool-js`** | `4IceG/luci-app-atinout` · `4IceG/luci-app-sms-tool-js` | `GPL-3.0` / `MIT` *(نیازمند بررسی هر ریپو)* | رابط مدرن JS برای AT/SMS/USSD — *هشدار:* با **`ModemManager`** تداخل قفل پورت سریال دارد | **فقط بعد از عبور از گیت‌های HNET-05** و تأیید کانال AT بومی | `REPORTED` |
| **`luci-app-lite-watchdog`** | اکوسystem OpenWrt | `GPL-2.0` *(گزارش‌شده)* | پایش پینگ و بازیابی پلکانی (`ifup` → ریست نرم مودم) در قطعی‌های 5G/ModemManager | **الگوبرداری در watchdog سلولی** | `REPORTED` |

### تکمیل جزئیات پروتکل `XHTTP` و ابزارهای همراه VPS
- **حالت‌های `XHTTP` در `Xray-core` (`MPL-2.0`):** `packet-up`، `stream-up`، `stream-one` و `auto` برای عبور بهینه از CDN و DPI (`STRONGLY_SUPPORTED` از مستندات و کد `XTLS/Xray-core`، دسترسی `2026-12-26`).
- **پنل‌های سمت سرور (`3x-ui`، `Marzban`، `Hiddify`):** صرفاً به‌عنوان مرجع ساخت لینک اشتراک و تست سازگاری؛ بخشی از فریمور مودم نیستند (`REPORTED`).

---

## ۵. موارد نیازمند تصمیم مالک یا شاهد واقعی (باز)
1. **تأیید کرنل و پارتیشن واقعی (`X28`: خروجی `hn-preflight.sh`، `D5H`: خطوط `Memory:` و `Kernel command line:` از `early_system.log`)** — تا آن لحظه وضعیت `hw_nat`، `nftables`، `MPTCP`، `namespaces` و `AmneziaWG` روی سخت‌افزار واقعی **`UNKNOWN`** می‌ماند.
2. **سیاست مجوز تجاری/توزیع:** تفکیک شفاف بخش‌های `GPL-3.0` (`sing-box`، `SmartDNS`، `AdGuardHome`، `PassWall2`) به‌صورت باینری‌های مستقل (aggregation) در برابر هستهٔ خود پروژه.
3. **پشتیبانی از bonding تک‌جریان:** تصمیم مالک دربارهٔ اینکه آیا نیاز به راه‌اندازی VPS خارجی برای `Glorytun`/`MPTCP` در نسخهٔ اول وجود دارد یا خیر.
