# 10 · ماتریس سازگاری

HomeNet OS　|　2026-12-12　|　LAB_ONLY

تمام ردیف‌ها درباره بالاترین شاهد موجودند. «نمونه» یعنی REPORTED از آزمون جامعه، «پنل» یعنی SOURCE-VERIFIED فقط در رابط، «خانواده» یعنی RELATED-MODEL، علامت ؟ برابر UNKNOWN و «مسدود» برابر BLOCKED است. هیچ‌یک به سطح CONFIRMED-EXACT روی برد پروژه نرسیده‌اند.

| قابلیت | D5H | X28 | X28 Pro | شاهد |
|---|---|---|---|---|
| OpenWrt | ؟ | نمونه 23.05.5 | بوت نمونه | W1–4 |
| Kernel | ؟ | vendor 4.19.205 نمونه | همان چارچوب گزارش شده | W2 |
| 5G Backend | ؟ | x28_mipc نمونه | دیتا در نمونه | W2، W3/51 |
| APN | منو و سابقه MCI | مستند | ؟ | F356، F220، W1 |
| Band Lock | لیست پنل | مستند | ؟ | F339، F359، W2 |
| Cell Lock و PCI | Auto Select پنل | مستند | ؟ | F358، W2 |
| PLMN | پاسخ تصویر | مستند | ؟ | F370، W2 |
| SMS | route در JS | بسته عمومی | ؟ | F222، W1 |
| Wi-Fi | پنل دو باند | نمونه MT7915D | نمونه دو تراشه | F347، F033، W3 |
| Ethernet | خانواده | ۴ سوکت گزارش‌شده | ؟ | W5، F033 |
| WAN Reassignment | ؟ | ؟ | ؟ | نیاز به topology |
| سرویس DHCP | منو | نمونه | نمونه با caveat | F356، W3/43 |
| WireGuard | ؟ | نمونه | ؟ | W3/37 |
| Xray و TPROXY | ؟ | نمونه، دو آزمون متمایز | ؟ | W3/31 و 39 |
| Multi-WAN سه لینک | ؟ | ؟ | ؟ | F033 §۳۵ |
| True Bonding | ؟ | ؟ | ؟ | ADR-B01 |
| به‌روزرسانی A/B | ؟ | چرخه نمونه | فقط جابه‌جایی گزارش‌شده | W3 |
| Recovery کامل | مسدود | مسدود | مسدود | F013، W2 |
| Thermal Monitoring | پیام تاریخی | دمای نمونه | دمای رادیوی نمونه | F220، W2، W3/44 |
| توان و پایداری | خاموشی گزارش شده | افت MemAvailable در soak | ؟ | F220، W2 |

---

[00 · راهنمای ورود](00_MASTER_README.md) · [18 · دفتر شواهد](18_EVIDENCE_LEDGER.md) · [26 · تعارض‌ها و اصلاحات](26_CONFLICTS.md) · [27 · گزارش نهایی و کنترل کیفیت](27_QA_AND_FINAL_REPORT.md) · [11 · امکان‌سنجی Firmware و Recovery](11_FIRMWARE_REVERSE_ENGINEERING.md)
