# بسته مهندسی هوش مصنوعی HomeNet OS — نسخه 1.0

این بسته برای راه‌اندازی تیم چندایجنتی Codex و آماده‌سازی آزمایشگاه نرم‌افزاری HomeNet OS است.

## وضعیت پروژه
- دستگاه‌ها: GreenPacket D5H-EA62 و ZLT X28
- Super Admin هر دو: طبق اعلام مالک تأیید شده است.
- دسترسی فیزیکی فعلی به مودم‌ها: **وجود ندارد**
- وضعیت اجباری: `LAB_ONLY`
- هدف فعلی: تحقیق، بررسی شواهد، تحلیل ایستای فایل‌های مجاز، Mock API، QEMU و شبیه‌سازی شبکه.
- ممنوع: اتصال به مودم واقعی، اسکن شبکه برای یافتن مودم، فلش، نوشتن Flash، تغییر پارتیشن/Bootloader و اجرای ابزارهای Unbrick/Flasher.

## نصب ساده در ویندوز
1. ZIP را Extract کن.
2. پوشه `HomeNetOS-AI-Engineering-Kit-v1.0` را داخل پوشه اصلی پروژه قرار بده.
3. PowerShell را در پوشه اصلی پروژه باز کن.
4. اجرا کن:

```powershell
powershell -ExecutionPolicy Bypass -File .\HomeNetOS-AI-Engineering-Kit-v1.0\install_kit.ps1
```

نصب‌کننده فقط فایل‌های بسته را کپی می‌کند؛ نرم‌افزار نصب نمی‌کند، اینترنت را صدا نمی‌زند و به مودم وصل نمی‌شود. فایل موجود را بازنویسی نمی‌کند. اگر `AGENTS.md` یا `.codex/config.toml` موجود باشد، نسخه پیشنهادی در `docs/ai-engineering/templates/` ذخیره می‌شود تا بعداً ادغام شود.

در WSL/Linux:

```bash
bash ./HomeNetOS-AI-Engineering-Kit-v1.0/install_kit.sh
```

5. پوشه اصلی پروژه را در Codex باز کن.
6. برای اولین جلسه، Permission را روی **Read-only** قرار بده.
7. این متن را به Codex بده:

```text
Read docs/ai-engineering/START_HERE_CODEX.md and follow it exactly.
The project is LAB_ONLY. Do not connect to physical devices, install tools,
download repositories, run external scripts, or modify firmware.
First perform a read-only project intake and propose the Phase 0 research plan.
Use custom agents only for independent read-only research tasks.
```

بعد از بررسی گزارش، برای ساخت فایل‌های محلی آزمایشگاه، جلسه جداگانه با `workspace-write` باز کن و فقط همان کار را تأیید کن.

## Codex CLI (اختیاری)
بررسی فقط‌خواندنی:

```bash
codex --sandbox read-only --ask-for-approval on-request
```

تغییر فایل‌های محلی فقط پس از تأیید:

```bash
codex --sandbox workspace-write --ask-for-approval on-request
```

در Codex App همین سطح دسترسی را از انتخابگر Permission زیر کادر پیام انتخاب کن.

## داخل بسته
- 11 نقش تخصصی Codex در `.codex/agents/`
- 14 Skill پروژه‌ای در `.agents/skills/`
- دستورالعمل‌های اصلی پروژه
- تنظیمات نمونه Codex و OpenAI Developer Docs MCP
- مستندات معماری، ریسک، امنیت، شواهد و آزمایشگاه
- Mock API محلی برای وضعیت ساختگی مودم
- اسکریپت‌های فقط‌خواندنی برای بررسی محیط و SHA-256 فایل Firmware
- فهرست ابزارها، Skillها، Agentها و منابع چند اکوسیستم

## چه چیزهایی نصب نمی‌شوند؟
Binwalk، EMBA، Ghidra، MTKClient، QEMU، Docker، Graphify و سایر ابزارهای خارجی داخل ZIP کپی نشده‌اند. این‌ها باید جداگانه از منبع رسمی، با نسخه و مجوز مشخص نصب شوند. نصب‌کننده هیچ‌کدام را خودکار نصب نمی‌کند.

## محدودیت شبیه‌سازی
QEMU و ابزارهای شبیه‌سازی می‌توانند Linux/OpenWrt عمومی، شبکه، API و User Space را آزمایش کنند؛ اما به‌تنهایی مودم 5G، درایور اختصاصی، RF، کالیبراسیون، NV data، CCCI، شتاب‌دهنده سخت‌افزاری یا سازگاری برد D5H/X28 را اثبات نمی‌کنند.

**موفقیت تست در QEMU به معنی سازگاری Firmware با مودم واقعی نیست.**

نسخه: 1.0 — تاریخ گردآوری منابع: 2026-12-06
