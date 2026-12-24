# ترتیب نصب ابزارها — راهنمای کاربر تازه‌کار

این راهنما فهرست نصب است، نه مجوز اجرای خودکار. قبل از نصب هر ابزار، Release، مجوز و نیازمندی رسمی را بررسی کن.

## مرحله 1 — محیط اصلی
روی Windows 11 پیشنهاد می‌شود WSL2 + Ubuntu برای ابزارهای Linux باشد. Codex App می‌تواند پروژه را باز کند؛ Codex CLI اختیاری است.

بررسی:
```bash
git --version
python3 --version
codex --version
```

پیشنهاد:
- Git
- Python 3.11+
- VS Code
- WSL2 Ubuntu
- Codex

## مرحله 2 — کد و مستندات
### Graphify (اختیاری، اولویت بالا)
نسخه محلی را ترجیح بده تا سورس پروژه برای index ابری ارسال نشود:
```bash
uv tool install graphifyy
graphify install --project --platform codex
```
در Codex از `$graphify` استفاده کن. پیش از اجرا، خروجی و فایل‌هایی که می‌سازد را بررسی کن.

### OpenAI Docs MCP
در صورت نیاز:
```bash
codex mcp add openaiDeveloperDocs --url https://developers.openai.com/mcp
codex mcp list
```
این MCP مستندات OpenAI را می‌خواند.

### Context7
فقط در صورت نیاز به مستندات نسخه‌محور: https://context7.com/

## مرحله 3 — آزمایشگاه عمومی
- Docker Desktop با WSL2 integration یا Podman
- QEMU
- OpenWrt x86-64 QEMU image
- Wireshark و iperf3

شبکه QEMU را در حالت user-mode یا isolated نگه دار؛ به LAN خانگی Bridge نکن.

## مرحله 4 — تحلیل Firmware
در VM یک‌بارمصرف Kali/Ubuntu:
- Binwalk v3
- unblob
- Ghidra
- ابزارهای file/binutils/strings

فقط فایل مجاز و کپی Hash شده. فایل‌های استخراج‌شده اجرا نشوند.

## مرحله 5 — امنیت Firmware
EMBA را فقط در VM اختصاصی و حالت Docker/Classic مطابق راهنمای رسمی نصب کن:
https://github.com/e-m-b-a/emba/wiki/Installation

راهنمای EMBA هشدار می‌دهد Developer Mode می‌تواند کد مخرب را روی میزبان اجرا کند؛ از آن روی میزبان استفاده نکن.

## مرحله 6 — بعداً و فقط در صورت نیاز
FACT، FirmAE، Firmadyne، OFRAK و labgrid ممکن است به منابع و پیکربندی بیشتری نیاز داشته باشند. ابتدا با یک نمونه آزمایشگاهی بی‌خطر قابلیت و سازگاری را بسنج.

## ابزارهایی که فعلاً نصب/اجرا نمی‌شوند
MTKClient در حالت عملیاتی، X28 Flasher، X28 Unbrick، Download Agent، BootROM/Preloader tools و هر ابزار نوشتن Flash. این‌ها فقط برای مطالعه مستندات/سورس هستند تا زمانی که Hardware Lab جداگانه تأیید شود.
