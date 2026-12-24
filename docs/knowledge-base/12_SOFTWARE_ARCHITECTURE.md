# 12 · معماری نرم‌افزار

HomeNet OS　|　2026-12-12　|　LAB_ONLY

## معماری پیشنهادی • F002 §۵، F034:311 تا پایان، F033 §§۲۷–۳۳

```mermaid
flowchart TD
 UI["رابط فارسی و انگلیسی"] --> API["API نسخه‌دار و ACL"]
 API --> V["اعتبارسنجی و پیش‌نمایش"]
 V --> P["سیاست مشترک و وضعیت مطلوب"]
 P --> N["مالک واحد مسیر و فایروال"]
 P --> C["قرارداد قابلیت دستگاه"]
 C --> D["D5H"]
 C --> X["X28"]
 C --> Y["X28 Pro"]
 C --> M["Mock"]
 N --> S["وضعیت واقعی و رویداد"]
 C --> S
 S --> API
```

| گزینه | ارزش | هزینه و مانع | موضع |
|---|---|---|---|
| Overlay کنار Stock | امکان حفظ رابط و کالیبراسیون | متوسط تا زیاد، اجرای مجاز، تداخل daemon و حذف‌پذیری نامعلوم | ابتدا امکان‌سنجی D5H |
| OpenWrt userspace و Kernel سازنده | استفاده از اکوسیستم با حفظ stack رادیو | زیاد، ABI و بسته‌های محدود و نگهداری Kernel قدیمی | مرجع X28 |
| OpenWrt رسمی روی برد | ابزار و feed استاندارد در صورت پشتیبانی رسمی | تعریف برد، DT و driver دقیق لازم | هدف عمومی x86 در Lab |
| ImmortalWrt | بسته‌ها و گزینه‌های جایگزین | تطبیق feed، نگهداری و ABI مستقل | نامزد ثانویه |
| Image سفارشی با اجزای vendor | مالکیت rootfs و سرویس‌ها | زنجیره امضا و مجوز بازتوزیع | بلندمدت مشروط |
| تعویض کل Kernel | کنترل بالقوه چرخه پشتیبانی | بسیار زیاد، از دست‌رفتن modem، Wi-Fi، offload یا boot | اولویت پایین |
| Gateway جدا | تست سیاست بدون ریسک firmware مودم | هزینه سخت‌افزار، NAT بیشتر و کنترل محدود رادیو | گزینه پشتیبان بدون تعهد خرید |

**تصمیم طراحی پیشنهادی** هسته سیاست مستقل از OpenWrt باشد. ابتدا مدل مرجع Python روی میزبان. انتخاب زبان runtime دستگاه بعد از اندازه‌گیری. روی OpenWrt، netifd مدیر interface، ubus مسیر تبادل، rpcd مرز ACL، UCI نمایش تنظیمات محلی و procd ناظر سرویس است. دسترسی مستقیم مرورگر به فرمان سیستم تعبیه نشود. UI اولیه می‌تواند LuCI باشد. وب‌اپ مستقل فقط پس از تثبیت قرارداد و سنجش حجم و RAM توجیه دارد.

## قرارداد قابل آزمون

```json
{"schemaVersion":1,"generation":7,"target":"lab-mock","capabilities":{"cellLock":"unknown","vlan":"simulated"},"wan":[{"id":"dsl","cost":"fixed"},{"id":"fiber","cost":"fixed"},{"id":"cell","cost":"metered"}],"policies":[{"id":"game","priority":20,"match":{"deviceGroup":"console"},"paths":["dsl","fiber"],"egress":"direct","otherwise":"deny"}]}
```

این نمونه مستقل از API مودم است. قابلیت یکی از unknown، unavailable، simulated یا verified همراه evidenceRef و دامنه نسخه است. simulated نباید به پروفایل واقعی صادر شود. Adapter داده مدل، منابع، سلامت، وضعیت فعلی، قابلیت و دلیل عدم امکان را ارائه کند. نتیجه هر تصمیم شامل ruleId، wanId، egress، reason و generation باشد. کلید و رمز فقط با ارجاع به محل امن نگهداری شوند.

| قرارداد داخلی پیشنهادی | ورودی و خروجی | رفتار شکست |
|---|---|---|
| status / capabilities | شناسه هدف و تازگی نمونه، واحد و منبع | مقدار غایب null با دلیل |
| validate / plan | نسخه پایه و تغییر، diff، تعارض، warning | نسخه ناشناخته یا rule تکراری رد |
| simulate | داده مصنوعی flow و health | خروجی explain بدون side effect |
| apply / confirm | نسل مورد انتظار، طرح تأییدشده و مهلت | رد تعارض، برگشت خودکار به آخرین نسل سالم |
| events | cursor، scope و سقف | حذف راز، چرخش و گزارش شکاف |

apply برای برد واقعی غیرفعال است. تغییرات مرحله‌ای به جای فرض تراکنش اتمی بین همه سرویس‌ها طراحی شوند. هنگام شکست، مدیر تغییر ابتدا مسیر مدیریت را حفظ کند، از اعمال ناقص خارج شود و اختلاف observed و desired را گزارش کند. دو درخواست هم‌زمان با یک generation نباید هر دو commit شوند.

## Build و درایور

در نسخه ثابت، معماری CPU، endian، libc، ABI و symbol CRC، vermagic، MODVERSIONS، dependency، DT، calibration، backend فایروال و offload تطبیق داده شوند. یکسانی uname کافی نیست. Kernel بدون nf_tables نباید مسیر fw4 را به‌طور پیش‌فرض فعال کند. خروجی CI شامل commit و feeds قفل‌شده، toolchain، ورودی‌های مجاز با هش، SBOM، دو build تمیز، گزارش diff و امضای جداست. اگر بخش vendor در دسترس نبود فقط قابلیت بازتولید بخش باز گزارش شود.

---

[00 · راهنمای ورود](00_MASTER_README.md) · [18 · دفتر شواهد](18_EVIDENCE_LEDGER.md) · [26 · تعارض‌ها و اصلاحات](26_CONFLICTS.md) · [27 · گزارش نهایی و کنترل کیفیت](27_QA_AND_FINAL_REPORT.md) · [13 · شبکه و Multi-WAN](13_NETWORK_AND_MULTIWAN_SPEC.md)
