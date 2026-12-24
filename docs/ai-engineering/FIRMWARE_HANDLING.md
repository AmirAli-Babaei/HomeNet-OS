# سیاست نگهداری و تحلیل Firmware

## ورودی
فقط فایل مجاز از مالک یا منبع عمومی معتبر. نام، منبع، تاریخ، مدل/revision ادعایی و SHA-256 ثبت شود. فایل اصلی read-only بماند.

## فرآیند امن
1. Hash اولیه.
2. کپی به پوشه analysis input.
3. تشخیص file type و signature.
4. Scan با Binwalk/unblob.
5. Extract فقط در VM/container disposable و user عادی.
6. بررسی filesystem، ELFها و configها.
7. Ghidra برای binaryهای منتخب.
8. EMBA/FACT در VM اختصاصی.
9. Hash خروجی‌ها و ثبت نسخه ابزار.
10. Hash ورودی را دوباره کنترل کن.

## ممنوع
اجرای init scripts یا binaryهای استخراج‌شده، vendor updater، flasher/unbrick، تغییر فایل اصلی، انتشار Firmware یا فایل‌های NVRAM/Calibration، و نتیجه‌گیری سازگاری از filename یا SoC family.
