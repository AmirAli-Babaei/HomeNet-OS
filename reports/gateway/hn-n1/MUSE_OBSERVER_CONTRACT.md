# HN-N1: قرارداد پیشنهادی برای Muse

`product/gateway/core/hn_mptcp_observer.py` فقط یک socket متصل متعلق به فرایند فراخوان را می‌خواند: `observe_socket(sock, resolve_wan)`. از `TCP_IS_MPTCP`، شناسه داخلی socket و `MPTCP_SUBFLOW_ADDRS` همان fd استفاده می‌کند. نگاشت IP محلی به شناسه WAN باید توسط فراخوان فراهم و یکتا باشد. IP، پورت و cookie در خروجی نیستند. خطا، ABI ناسازگار، نقشه نامعلوم یا داده ناقص به عدم تأیید منجر می‌شود.

نمونه خروجی پاک‌سازی‌شده از آزمایش QEMU، نه داده شبکه واقعی:

```json
{"status":"UNVERIFIED","mptcp":true,"subflowCount":3,"paths":[{"wanId":"wan1"},{"wanId":"wan2"},{"wanId":"wan3"}],"reason":"NO_PER_PATH_PAYLOAD_PROOF"}
```

`mptcp: false` با `reason: TCP_FALLBACK` مسیر معمولی TCP را مشخص می‌کند. چند اتصال جدا هر کدام باید مستقل مشاهده شوند و تعدادشان جمع نشود. این داده، اطلاعات پیکربندی یا شمارنده عمومی کارت شبکه نیست.

محدودیت ادغام: Xray یک فرآیند جداست و backend فعلی fd آن را ندارد؛ نباید این تابع را به‌عنوان telemetry زنده Xray معرفی کرد. مشاهده انتقال کل socket یا آدرس subflow به تنهایی اثبات payload هر مسیر نیست؛ تا افزودن شاهد قابل اعتماد هر مسیر، `verifiedTrueBonding` باید false و نرخ اختصاصی نامعلوم بماند. قرارداد کنونی داشبورد را تغییر نداده‌ایم و هیچ API موازی ساخته نشده است. diff شماره ۱۴۲ بررسی شد؛ فایل‌های آن تغییر داده نشده‌اند.
