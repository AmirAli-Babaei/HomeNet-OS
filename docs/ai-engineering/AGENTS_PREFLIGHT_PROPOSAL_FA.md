# پیشنهاد تغییر AGENTS.md برای خواندن مشخصات مودم (HN-N4B / WP22)

این فقط پیشنهاد است. `AGENTS.md` در این شاخه تغییر نکرده و تا تصمیم مالک، قانون فعلی اجرا می‌شود.

## کدام بند مانع است

1. «Default: `LAB_ONLY`. One standing exception: `D5H_WEBUI_READ_ONLY` … X28 and all other equipment remain out of scope.» یعنی X28 هیچ مجوزی ندارد، حتی خواندن.
2. «Do not run SSH, ADB, AT, serial … against a device.» یعنی `hn-preflight.sh` روی D5H هم قابل اجرا نیست، چون به شل نیاز دارد.
3. بند اول همان فایل، بررسی فقط‌خواندنی D5H را مجاز می‌داند ولی shell commands را صریحاً منع می‌کند. پس این دو بند تعارض ندارند؛ هر دو مانع‌اند.

## تعارض موجود

`docs/SCOPE_FA.md` هر دو مودم را هدف پروژه می‌داند، ولی `AGENTS.md` X28 را از هر دسترسی بیرون می‌گذارد. نتیجه: WP15 برای X28 راه قانونی ندارد.

## متن پیشنهادی

زیر «Mandatory safety boundary» اضافه شود:

```diff
+### PREFLIGHT_READ_ONLY (one script, run by a human)
+The owner of a D5H-EA62 or a ZLT X28 may personally run `product/gateway/core/hn-preflight.sh` on their own device,
+at the commit and SHA-256 written in the task, and hand over its text output. No agent connects to the device.
+The script must stay read-only: no write outside its own process, no module loading, no network access, and no serial,
+IMEI, MAC address, IP address, user name or password in its output. Any change to the script ends this permission until
+an independent reviewer has approved the new version. Everything else in this section stays prohibited.
```

## چرا این شکل

- انسان دستور را اجرا می‌کند، نه Agent؛ پس بند 2 برای Agentها دست‌نخورده می‌ماند.
- فقط یک فایل با هش مشخص مجاز می‌شود، نه «شل فقط‌خواندنی» به‌طور کلی.

## ریسک

| ریسک | کاهش |
|---|---|
| اسکریپت اشتباهی چیزی بنویسد | ShellCheck در CI، بازبین مستقل، و اجرای قبلی در مهمان QEMU |
| اطلاعات خصوصی در خروجی | خروجی پیش از ارسال دیده شود؛ `scripts/check_device_evidence.py` فایل شواهد را می‌سنجد |
| باز شدن شل، خودش نیاز به دور زدن قفل داشته باشد | مجاز نیست. اگر مالک از قبل دسترسی رسمی ندارد، کار همان‌جا متوقف می‌شود |
| گسترش بی‌سروصدای مجوز | متن فقط همین اسکریپت را نام می‌برد |

## اگر مالک نپذیرد

همه‌چیز همین‌طور می‌ماند: WP15 و WP14 (سازگاری واقعی) BLOCKED، و هیچ ادعایی دربارهٔ مودم واقعی ممکن نیست.
