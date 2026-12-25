# مشخصات فنی Multi-WAN Bonding فضای کاربری و محاسبات دقیق MTU/MSS

> **وضعیت:** `LAB_ONLY` — تکمیل‌کنندهٔ [USERSPACE_BONDING_VPS_FA.md](USERSPACE_BONDING_VPS_FA.md) و [MPTCP_V0_V1_KERNEL419_VS_OPENWRT_FA.md](MPTCP_V0_V1_KERNEL419_VS_OPENWRT_FA.md).

## ۱. چرا Bonding فضای کاربری روی کرنل 4.19؟ (`STRONGLY_SUPPORTED` / `INFERRED`)
- کرنل `4.19.205` فاقد **MPTCP v1** (ادغام‌شده در کرنل 5.6+) است؛ بنابراین تجمیع واقعی سرعت چند خط (مثل `5G + فیبر + DSL`) روی سخت‌افزار هدف بدون تغییر کرنل، نیازمند لایهٔ فضای کاربری (نظیر `Glorytun` یا تونل دوگانه به VPS Hub) است.
- در حالت بدون VPS اختصاصی، **Failover + Load-Balance بر مبنای نشست (`sticky`)** کم‌ریسک‌ترین و پایدارترین حالت است.

## ۲. جدول محاسبهٔ دقیق MTU و TCP MSS (`INFERRED` از استانداردهای RFC)
| لایه / مسیر | سربار (Overhead) | MTU پیشنهادی | TCP MSS (IPv4) | TCP MSS (IPv6) |
|---|---|---|---|---|
| Ethernet استاندارد LAN/WAN | 0 B | `1500` | `1460` | `1440` |
| PPPoE (فیبر/ADSL برخی ISPها) | 8 B | `1492` | `1452` | `1432` |
| WireGuard روی Ethernet (IPv4) | 60 B (20 IP + 8 UDP + 32 WG) | `1440` (`1420` امن) | `1380` | `1360` |
| WireGuard روی PPPoE (IPv4) | 68 B | `1424` (`1420` امن) | `1380` | `1360` |
| تونل تودرتو (WireGuard + Xray/VLESS یا IPv6 Outer) | ~80–120 B | **`1360`–`1380`** | **`1320`** | **`1300`** |

> **قاعدهٔ طلایی (`CONFIRMED` در رندررها):** هر دو رندرر `hn_render.py` (`tcp flags syn tcp option maxseg size set rt mtu`) و `hn_xtables.py` (`TCPMSS --clamp-mss-to-pmtu`) تنظیم خودکار MSS را فعال نگه می‌دارند. در مسیرهای Double-Encap باید MTU صریح روی `1360` قفل شود تا از Blackhole ناشی از مسدودبودن ICMP Fragmentation Needed جلوگیری شود.

## ۳. حالت‌های شکست رایج در ترکیب خطوط نامتقارن سلولی
1. **اختلاف تأخیر (Jitter):** ترکیب خط `20 ms` (فیبر) با خط `180 ms` (سلولی تحت بار) باعث Reordering شدید TCP می‌شود؛ راهکار: `hn_autorate.py` روی خط سلولی و جداسازی جریان‌های حساس (VoIP/Gaming) با قاعدهٔ `forced` روی خط کم‌تأخیر.
2. **سهمیهٔ نامتقارن:** خط سلولی ممکن است سقف حجمی داشته باشد؛ قبل از فعال‌سازی Bonding باید سقف سهمیه (`ledger.cjs`) با اولویت `soft_throttle` تعریف شود تا خط حجیم ناخواسته روی خط کم‌حجم تخلیه نشود.
3. **قطع یکی از لینک‌ها در Bonding:** اگر سلامت‌سنجی `hn_wan_health.py` خط قطع‌شده را با تاخیر خارج کند، بسته‌های گمشده کل نرخ تونل ترکیبی را زمین می‌زنند؛ بنابراین پنجرهٔ سلامت‌سنجی خط‌های عضو Bonding باید مستقل از TTL طولانی باشد.
