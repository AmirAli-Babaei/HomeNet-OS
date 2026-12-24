# Lab Runbook

## Mock modem API
سرور فقط روی `127.0.0.1:8765` گوش می‌دهد.

```bash
python lab/mock_modem_api.py
curl http://127.0.0.1:8765/health
curl http://127.0.0.1:8765/api/status
```
با Ctrl+C متوقف کن.

## تست‌های محلی
```bash
python -m unittest discover -s tests -v
```

## بررسی محیط
```bash
python scripts/lab_preflight.py
```

## موجودی فایل Firmware (فقط خواندن)
```bash
python scripts/firmware_inventory.py /path/to/authorized-firmware.bin
```
این اسکریپت فقط metadata و SHA-256 می‌خواند؛ استخراج یا اجرا نمی‌کند.

## QEMU/OpenWrt
از VM یا QEMU با شبکه مجازی ایزوله استفاده کن. به LAN خانگی Bridge نکن. برای تست عمومی User Space از OpenWrt x86-64 شروع کن. Hash ایمیج و نسخه QEMU را ثبت کن.

## یادآوری
Mock/QEMU تست RF، مودم Vendor، Calibration، NVRAM، درایور برد، Boot chain، Flash layout یا Recovery واقعی نیست.
