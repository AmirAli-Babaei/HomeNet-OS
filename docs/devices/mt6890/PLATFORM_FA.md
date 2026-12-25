# پلتفرم مشترک D5H و X28 — بررسی 2026-12-25

برچسب‌ها طبق AGENTS.md هستند. هیچ دستگاهی در این بررسی لمس نشده است.

## آیا سخت‌افزار یکی است؟

پلتفرم به احتمال زیاد مشترک است (`INFERRED`: از مقایسهٔ لاگ مالک برای D5H با مستندات جامعه برای X28؛ منبع مستقل دیگری برای همین نسخهٔ سخت‌افزار نداریم). یکی بودن برد ثابت نشده است (`UNKNOWN`).

| مورد | D5H-EA62 (لاگ و پشتیبان مالک، 2026-12-21) | ZLT X28 (مستندات mralinp/zlt-x28-openwrt) |
|---|---|---|
| هسته | 4.19.205 | 4.19.205 |
| پیکربندی هسته (nftables، namespace، MPTCP) | UNKNOWN؛ فقط نسخهٔ هسته معلوم است | هر سه غایب (`REPORTED`) |
| SoC | نام درایور MT6880؛ مدل دقیق UNKNOWN | MT6890 / T750 |
| سوئیچ | MT7531AE | MT7531AE |
| Wi-Fi | MT7915 | MT7915D |
| جمع فلش | 1022.5 MiB | 1022.5 MiB |
| هر اسلات | 198 MiB | 198 MiB |
| کالیبراسیون، `mcf`، `expdb` | 112، 32، 20 MiB | 112، 32، 20 MiB |
| `user_data` | 441.5 MiB | 427.5 MiB |
| شبکه | `br-lan` و `ccmni` | `br-lan` و `ccmni` |

14 MiB اختلاف `user_data` برابر جمع `user_config` و `productinfo` در X28 است.
برای D5H رم، سیم‌کشی پورت و RF، قفل بوت و بازیابی USB هنوز UNKNOWN هستند. نقشهٔ یکسان فلش مجوز نصب تصویر X28 روی D5H نیست.

## پروژه‌های بررسی‌شده و درسی که گرفتیم

| پروژه | وضعیت گزارش‌شده | استفاده در HomeNet |
|---|---|---|
| [mralinp/zlt-x28-openwrt](https://github.com/mralinp/zlt-x28-openwrt) (GPL-3.0) | OpenWrt 23.05.5 روی X28، هستهٔ سازنده | پایهٔ X28؛ بدون nftables و namespace |
| [mralinp/x28-flasher](https://github.com/mralinp/x28-flasher) (GPL-3.0) | بکاپ، فلش و بازگردانی X28 | مسیر بازیابی X28 |
| [Mr-JoE1/openwrt-mt6890](https://github.com/Mr-JoE1/openwrt-mt6890) (MIT) | OpenWrt 24.10 روی D-Link DWR-2000M A3 با هستهٔ سازنده | الگوی D5H: فقط اسلات غیرفعال، بازخوانی، سپس تغییر بوت |
| [dpusta/telstra-5g-modem-2](https://github.com/dpusta/telstra-5g-modem-2) (GPL-2.0) | Linux 6.12 روی T750 با eMMC | نشان می‌دهد هستهٔ نو ممکن است؛ `hw_nat` صف‌بندی را دور می‌زند |
| [12123ads/rg500l-openwrt](https://github.com/12123ads/rg500l-openwrt) | Linux 6.18 روی RG500L-EU با NAND | نامزد آیندهٔ nftables و MPTCP |
| [mt6890-cpe-recovery](https://github.com/mt6890-cpe-recovery/mt6890-cpe-recovery) | تصویرهای Zyxel و X28 | فقط مرجع؛ نسخه‌های `rooted` درِ پشتی باز دارند و استفاده نمی‌شوند |
| [GreenPacket-Jailbreak](https://github.com/Troll338cz/GreenPacket-Jailbreak) | روی H5 و O5A آزمایش شده، نه D5H | استفاده نمی‌شود؛ طبق AGENTS.md دورزدن احراز هویت ممنوع است |
| mwan3، pbr، sqm-scripts، Passwall2 | بسته‌های OpenWrt | الگوی علامت‌گذاری اتصال، ipset، HTB/fq_codel و TPROXY |
| [OpenMPTCProuter](https://github.com/Ysurac/openmptcprouter) | تجمیع با سرور واسط | روی هستهٔ سازندهٔ X28 در دسترس نیست (`REPORTED`)؛ برای D5H `UNKNOWN` |

[صفحهٔ D5H-EA62 در انجمن OpenWrt](https://forum.openwrt.org/t/green-packet-d5h-ea62-developer-hardware-openwrt-porting-profile/253161) خوانده نشد، چون سایت خواندن خودکار را رد می‌کند. یک نفر باید آن را بخواند.

## نتیجه برای طراحی

1. هستهٔ مشترک حفظ می‌شود و دو dataplane دارد: `nftables` برای هستهٔ نو و `xtables` برای 4.19. برای D5H این انتخاب محتاطانه است، چون پیکربندی هستهٔ آن UNKNOWN است.
2. نبود MPTCP در هستهٔ سازنده برای X28 `REPORTED` و برای D5H `UNKNOWN` است؛ در هر دو پروفایل درخواست bond با `BOND_UNSUPPORTED` رد می‌شود.
3. `hw_nat` و `mtk_warp` باید برای سهمیه، محدودیت سرعت و قفل VPN خاموش باشند. اثر آن بر سرعت اندازه‌گیری نشده است.
4. جدول raw برای IPv6 در فهرست هستهٔ X28 دیده نشد و استفاده نمی‌شود.

## مسیر موازی

| گام | X28 | D5H |
|---|---|---|
| 1 | اجرای `hn-preflight.sh` (فقط خواندن؛ پس از تأیید مالک و تغییر AGENTS.md) | دریافت رم، SoC و وضعیت بوت از لاگ خام موجود |
| 2 | بکاپ کامل و نسخهٔ دوم آن | یافتن راه رسمی Shell یا USB و بکاپ کامل |
| 3 | نصب هسته به‌صورت بسته روی OpenWrt موجود | اثبات بازیابی، سپس image اختصاصی برای اسلات غیرفعال |
| 4 | آزمون سرعت، حرارت و قطعی خط | همان آزمون‌ها |

اجرای هر اسکریپت روی مودم، از جمله گام 1 برای X28، و همهٔ گام‌های بعدی به تأیید مالک و تغییر AGENTS.md نیاز دارند. خواندن لاگ موجود D5H کاری روی دستگاه نیست.
