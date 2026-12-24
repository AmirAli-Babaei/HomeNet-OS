# یادداشت شواهد اولیه دستگاه‌ها — بازبینی 2026-12-06

## ZLT X28
مخزن جامعه‌محور `mralinp/zlt-x28-openwrt` گزارش می‌کند که روی واحدهای آزمایش‌شده X28/X28 Pro، OpenWrt 23.05.5 userspace روی Kernel اختصاصی Vendor نسخه 4.19.205 اجرا شده و modem backend اصلی حفظ شده است.
منبع: https://github.com/mralinp/zlt-x28-openwrt

صفحه مستندات پروژه مشخصات گزارش‌شده‌ای مانند MediaTek MT6890/T750، چهار Cortex-A55، Quectel RG500L-EU، Wi-Fi MT7915، حدود 1 GiB RAM و 1 GiB NAND، A/B slot و partition layout را ذکر می‌کند.
منبع: https://mralinp.github.io/zlt-x28-openwrt/

**سطح اطمینان برای دستگاه مالک: REPORTED، نه CONFIRMED.** این‌ها مشخصات گزارش‌شده در واحدهای تست‌شده جامعه هستند. باید revision دقیق مودم مالک و اختلاف احتمالی X28/X28 Pro بررسی شود.

مخزن `gaglians/zlt-x28-openwrt2305` توضیح می‌دهد که رویکرد آن حفظ Kernel Vendor 4.19 و modem stack/CCCI است و فقط userspace جدیدتر OpenWrt را روی آن می‌آورد. علت اصلی، وابستگی مودم به شاخه اختصاصی Kernel و درایورهای Vendor است.
منبع: https://github.com/gaglians/zlt-x28-openwrt2305

مستندات وضعیت و تست پروژه X28 نشان می‌دهند برخی قابلیت‌ها فقط روی یک واحد تست شده‌اند و برخی محدودیت‌های Kernel وجود دارد؛ از جمله نبود بعضی قابلیت‌های Kernel جدیدتر. بنابراین حتی برای X28 هم ادعای «همه‌چیز کار می‌کند» قابل قبول نیست.
منابع:
- https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/STATUS.md
- https://github.com/mralinp/zlt-x28-openwrt/blob/main/docs/TESTING.md

## ابزارهای Recovery مربوط به X28
- X28 Flasher: https://github.com/mralinp/x28-flasher
- X28 Unbrick: https://github.com/safuapy/zlt-x28-unbrick

این پروژه‌ها برای مطالعه معماری Backup/Recovery و شناخت محدودیت‌های ابزارهای عمومی MediaTek مفیدند؛ اما حاوی عملیات نوشتن Flash و/یا فایل‌های باینری اختصاصی و firmware dumps هستند.

**قانون HomeNet OS:** در وضعیت LAB_ONLY این مخازن فقط از نظر مستندات و سورس قابل بررسی‌اند. فایل اجرایی، Download Agent، firmware dump یا patch را اجرا/اعمال نکن. هیچ محتوای proprietary را بدون مجوز وارد محصول نکن.

## GreenPacket D5H-EA62
مخزن `Troll338cz/GreenPacket-Jailbreak` یک سرنخ برای تحقیق خانواده GreenPacket است:
https://github.com/Troll338cz/GreenPacket-Jailbreak

این منبع به‌تنهایی سازگاری D5H-EA62 را اثبات نمی‌کند. تا وقتی مدرک دقیق برای مدل و revision خود D5H نداریم، SoC، Flash، Boot chain، partition map و Recovery آن `UNKNOWN` باقی می‌ماند.

## نتیجه معماری
1. X28 و D5H دو target مستقل هستند.
2. حفظ Vendor Kernel/Modem stack تا زمان اثبات امکان جایگزینی، گزینه کم‌ریسک‌تر است.
3. Shared Core باید در سطح userspace و ماژول‌های مستقل طراحی شود.
4. قابلیت‌های Kernel، درایور و radio باید device-specific باقی بمانند.
5. هیچ Firmware عمومی X28 برای D5H قابل استفاده فرض نمی‌شود.
